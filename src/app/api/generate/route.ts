import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  generateImageWithRelay,
  ProviderError,
  type InputImage,
} from "@/lib/ai-provider";
import { compressReferenceImage } from "@/lib/image-compress";
import { MAX_OVERVIEW_VIEWPOINT_REFS } from "@/lib/presets";
import {
  buildIteratePrompt,
  buildOverviewPrompt,
  buildViewpointPrompt,
  summarizePrompt,
} from "@/lib/prompts";
import {
  getProject,
  getSettings,
  readImageFile,
  saveImageBuffer,
  updateProject,
} from "@/lib/storage";
import type { AspectRatio, LightingMood, ModelKey, RenderItem } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 200;

function parseAspectRatio(raw: FormDataEntryValue | null): AspectRatio {
  const val = String(raw ?? "16:9");
  if (val === "4:3" || val === "3:4" || val === "1:1" || val === "16:9") {
    return val;
  }
  return "16:9";
}

function parseLighting(raw: FormDataEntryValue | null): LightingMood {
  const val = String(raw ?? "daylight");
  if (val === "warm-night" || val === "soft-overcast" || val === "daylight") {
    return val;
  }
  return "daylight";
}

function parseModelKey(raw: FormDataEntryValue | null, fallback: ModelKey): ModelKey {
  const val = String(raw ?? "");
  if (val === "gemini" || val === "gpt") return val;
  return fallback;
}

async function fileToInputImage(file: File, fallbackName: string): Promise<InputImage> {
  const arr = await file.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    mimeType: file.type || "image/png",
    fileName: file.name || fallbackName,
  };
}

export async function POST(request: Request) {
  let fullPrompt = "";
  try {
    const formData = await request.formData();
    const settings = await getSettings();
    const project = await getProject();

    const mode = String(formData.get("mode") ?? "viewpoint") as
      | "overview"
      | "viewpoint"
      | "iterate"
      | "rerun";
    const modelKey = parseModelKey(formData.get("modelKey"), settings.defaultModel);
    let aspectRatio = parseAspectRatio(formData.get("aspectRatio"));
    let lighting = parseLighting(formData.get("lighting"));
    let instruction = String(formData.get("instruction") ?? "").trim();
    const customPromptOverride = String(
      formData.get("customPromptOverride") ?? "",
    ).trim();
    let viewpointId = String(formData.get("viewpointId") ?? "").trim() || undefined;
    let parentRenderId =
      String(formData.get("parentRenderId") ?? "").trim() || undefined;
    const sourceRenderId =
      String(formData.get("sourceRenderId") ?? "").trim() || undefined;
    const useMasterOverview =
      String(formData.get("useMasterOverview") ?? "true") !== "false";

    let referenceIds: string[] = [];
    const refRaw = formData.get("referenceIds");
    if (typeof refRaw === "string" && refRaw.trim()) {
      try {
        const parsed = JSON.parse(refRaw);
        if (Array.isArray(parsed)) {
          referenceIds = parsed.filter((id): id is string => typeof id === "string");
        }
      } catch {
        referenceIds = [];
      }
    }

    const extraFiles: InputImage[] = [];
    const extraEntries = formData.getAll("extraRefFiles");
    for (let i = 0; i < extraEntries.length; i++) {
      const entry = extraEntries[i];
      if (entry instanceof File && entry.size > 0) {
        extraFiles.push(await fileToInputImage(entry, `extra-ref-${i + 1}.png`));
      }
    }

    const inputImages: InputImage[] = [];
    let kind: "overview" | "viewpoint" = "viewpoint";
    let annotatedPlanPath: string | undefined;
    let usedMasterOverviewSnap: boolean | undefined;
    let masterOverviewPathSnap: string | undefined;
    let sitePhotoPathSnap: string | undefined;
    let referenceIdsSnap: string[] = [];
    let extraRefPathsSnap: string[] = [];
    let markupImagePathSnap: string | undefined;
    let sourceViewpointRenderIdsSnap: string[] = [];
    let rerunFromIdSnap: string | undefined;
    let promptSummaryText = "";

    const saveExtraFiles = async () => {
      const saved: string[] = [];
      for (const extra of extraFiles) {
        saved.push(
          await saveImageBuffer("inputs", extra.buffer, extra.mimeType),
        );
      }
      return saved;
    };

    const readImageIfExists = async (relPath: string | undefined) => {
      if (!relPath) return null;
      try {
        return await readImageFile(relPath);
      } catch {
        return null;
      }
    };

    if (mode === "overview") {
      kind = "overview";
      if (!project.floorPlan) {
        return NextResponse.json(
          { error: "请先上传原始户型结构图" },
          { status: 400 },
        );
      }

      // Accept client-rasterized PNG for SVG floor plans
      const overviewPlanFile = formData.get("overviewFloorPlan");
      if (overviewPlanFile instanceof File && overviewPlanFile.size > 0) {
        inputImages.push(await fileToInputImage(overviewPlanFile, "floorplan.png"));
      } else {
        const planData = await readImageFile(project.floorPlan.path);
        inputImages.push(planData);
      }

      // Accept optional finalized viewpoint renders to sync room designs into the 3D overview
      const vpRenderIdsRaw = formData.get("finalizedViewpointRenderIds");
      let requestedVpRenderIds: string[] = [];
      if (typeof vpRenderIdsRaw === "string" && vpRenderIdsRaw.trim()) {
        try {
          const parsed = JSON.parse(vpRenderIdsRaw);
          if (Array.isArray(parsed)) {
            requestedVpRenderIds = parsed
              .filter((id): id is string => typeof id === "string")
              .slice(0, MAX_OVERVIEW_VIEWPOINT_REFS);
          }
        } catch {
          requestedVpRenderIds = [];
        }
      }
      const viewpointRefLabels: string[] = [];
      for (const rId of requestedVpRenderIds) {
        const vpRender = project.viewpointRenders.find((r) => r.id === rId);
        if (!vpRender) continue;
        const vpImg = await readImageIfExists(vpRender.imagePath);
        if (!vpImg) continue;
        const vp = project.viewpoints.find((v) => v.id === vpRender.viewpointId);
        inputImages.push(await compressReferenceImage(vpImg));
        sourceViewpointRenderIdsSnap.push(vpRender.id);
        viewpointRefLabels.push(vp ? `${vp.label}（${vp.roomType}）` : "已定稿房间");
      }

      let styleRefCount = 0;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        const img = await readImageFile(ref.path);
        inputImages.push(await compressReferenceImage(img));
        referenceIdsSnap.push(ref.id);
        styleRefCount++;
      }
      if (extraFiles.length > 0) {
        extraRefPathsSnap = await saveExtraFiles();
      }
      for (const extra of extraFiles) {
        inputImages.push(await compressReferenceImage(extra));
        styleRefCount++;
      }

      fullPrompt =
        customPromptOverride ||
        buildOverviewPrompt({
          styleDna: project.styleDna,
          layoutNotes: instruction,
          styleRefCount,
          viewpointRefLabels,
          lighting,
        });
    } else if (mode === "viewpoint") {
      kind = "viewpoint";
      if (!project.floorPlan) {
        return NextResponse.json(
          { error: "请先上传原始户型结构图" },
          { status: 400 },
        );
      }
      const viewpoint = project.viewpoints.find((v) => v.id === viewpointId);
      if (!viewpoint) {
        return NextResponse.json(
          { error: "未找到对应的机位，请先在户型图上放置或选择机位" },
          { status: 400 },
        );
      }

      const annotatedFile = formData.get("annotatedFloorPlan");
      if (annotatedFile instanceof File && annotatedFile.size > 0) {
        const annotatedInput = await fileToInputImage(
          annotatedFile,
          "annotated-floorplan.png",
        );
        inputImages.push(annotatedInput);
        annotatedPlanPath = await saveImageBuffer(
          "annotated",
          annotatedInput.buffer,
          annotatedInput.mimeType,
        );
      } else {
        const fallbackPlan = await readImageFile(project.floorPlan.path);
        inputImages.push(fallbackPlan);
      }

      let hasMasterOverview = false;
      if (useMasterOverview && project.masterOverviewRenderId) {
        const master = project.overviewRenders.find(
          (r) => r.id === project.masterOverviewRenderId,
        );
        if (master) {
          inputImages.push(
            await compressReferenceImage(await readImageFile(master.imagePath)),
          );
          hasMasterOverview = true;
          masterOverviewPathSnap = master.imagePath;
        }
      }
      usedMasterOverviewSnap = hasMasterOverview;

      let hasSitePhoto = false;
      if (viewpoint.sitePhotoPath) {
        inputImages.push(
          await compressReferenceImage(
            await readImageFile(viewpoint.sitePhotoPath),
          ),
        );
        hasSitePhoto = true;
        sitePhotoPathSnap = viewpoint.sitePhotoPath;
      }

      let styleRefCount = 0;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        inputImages.push(
          await compressReferenceImage(await readImageFile(ref.path)),
        );
        referenceIdsSnap.push(ref.id);
        styleRefCount++;
      }
      if (extraFiles.length > 0) {
        extraRefPathsSnap = await saveExtraFiles();
      }
      for (const extra of extraFiles) {
        inputImages.push(await compressReferenceImage(extra));
        styleRefCount++;
      }

      fullPrompt =
        customPromptOverride ||
        buildViewpointPrompt({
          styleDna: project.styleDna,
          viewpoint,
          hasMasterOverview,
          hasSitePhoto,
          styleRefCount,
          lighting,
          customInstruction: instruction,
        });
    } else if (mode === "iterate") {
      if (!instruction) {
        return NextResponse.json(
          { error: "请输入想要微调修改的指令" },
          { status: 400 },
        );
      }
      const parentOverview = project.overviewRenders.find(
        (r) => r.id === parentRenderId,
      );
      const parentViewpoint = project.viewpointRenders.find(
        (r) => r.id === parentRenderId,
      );
      const parent = parentOverview ?? parentViewpoint;
      if (!parent) {
        return NextResponse.json(
          { error: "未找到要微调的基准效果图" },
          { status: 404 },
        );
      }

      kind = parent.kind;
      viewpointId =
        project.viewpointRenders.find((r) => r.id === parentRenderId)
          ?.viewpointId ?? viewpointId;
      inputImages.push(await readImageFile(parent.imagePath));

      const markupFile = formData.get("markupImage");
      let hasMarkupGuide = false;
      if (markupFile instanceof File && markupFile.size > 0) {
        const markupInput = await fileToInputImage(markupFile, "markup-guide.png");
        markupImagePathSnap = await saveImageBuffer(
          "inputs",
          markupInput.buffer,
          markupInput.mimeType,
        );
        inputImages.push(markupInput);
        hasMarkupGuide = true;
      }

      let hasExtraRef = false;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        inputImages.push(
          await compressReferenceImage(await readImageFile(ref.path)),
        );
        referenceIdsSnap.push(ref.id);
        hasExtraRef = true;
      }
      if (extraFiles.length > 0) {
        extraRefPathsSnap = await saveExtraFiles();
      }
      for (const extra of extraFiles) {
        inputImages.push(await compressReferenceImage(extra));
        hasExtraRef = true;
      }

      fullPrompt =
        customPromptOverride ||
        buildIteratePrompt({
          styleDna: project.styleDna,
          editInstruction: instruction,
          hasExtraRef,
          hasMarkupGuide,
          lighting: formData.has("lighting") ? lighting : undefined,
        });
    } else if (mode === "rerun") {
      if (!sourceRenderId) {
        return NextResponse.json(
          { error: "缺少要重跑的历史方案 ID" },
          { status: 400 },
        );
      }
      const source =
        project.overviewRenders.find((r) => r.id === sourceRenderId) ??
        project.viewpointRenders.find((r) => r.id === sourceRenderId);
      if (!source) {
        return NextResponse.json(
          { error: "未找到对应的历史方案记录" },
          { status: 404 },
        );
      }

      kind = source.kind;
      viewpointId = source.viewpointId;
      parentRenderId = source.parentId;
      aspectRatio = source.aspectRatio;
      lighting = source.lighting;
      instruction = source.userInstruction;
      fullPrompt = source.fullPrompt;
      promptSummaryText = source.promptSummary;
      annotatedPlanPath = source.annotatedPlanPath;
      usedMasterOverviewSnap = source.usedMasterOverview;
      masterOverviewPathSnap = source.masterOverviewPath;
      sitePhotoPathSnap = source.sitePhotoPath;
      referenceIdsSnap = [...(source.referenceIds ?? [])];
      extraRefPathsSnap = [...(source.extraRefPaths ?? [])];
      markupImagePathSnap = source.markupImagePath;
      sourceViewpointRenderIdsSnap = [...(source.sourceViewpointRenderIds ?? [])];
      rerunFromIdSnap = source.id;

      if (source.parentId) {
        const parent =
          project.overviewRenders.find((r) => r.id === source.parentId) ??
          project.viewpointRenders.find((r) => r.id === source.parentId);
        if (!parent) {
          return NextResponse.json(
            { error: "该微调版本的基准父图已被删除，无法按原输入重跑" },
            { status: 400 },
          );
        }
        inputImages.push(await readImageFile(parent.imagePath));
        if (source.markupImagePath) {
          const markupImg = await readImageIfExists(source.markupImagePath);
          if (markupImg) inputImages.push(markupImg);
        }
      } else if (source.kind === "overview") {
        const overviewPlanFile = formData.get("overviewFloorPlan");
        if (overviewPlanFile instanceof File && overviewPlanFile.size > 0) {
          inputImages.push(await fileToInputImage(overviewPlanFile, "floorplan.png"));
        } else if (project.floorPlan) {
          inputImages.push(await readImageFile(project.floorPlan.path));
        } else {
          return NextResponse.json(
            { error: "未找到原始户型结构图，无法重跑鸟瞰图" },
            { status: 400 },
          );
        }
        for (const rId of sourceViewpointRenderIdsSnap) {
          const vpRender = project.viewpointRenders.find((r) => r.id === rId);
          if (!vpRender) continue;
          const vpImg = await readImageIfExists(vpRender.imagePath);
          if (vpImg) inputImages.push(await compressReferenceImage(vpImg));
        }
      } else {
        const annotatedImg = await readImageIfExists(source.annotatedPlanPath);
        if (annotatedImg) {
          inputImages.push(annotatedImg);
        } else if (project.floorPlan) {
          inputImages.push(await readImageFile(project.floorPlan.path));
        } else {
          return NextResponse.json(
            { error: "未找到机位标注图或原始结构图，无法重跑" },
            { status: 400 },
          );
        }

        // Backward compatibility: infer whether legacy renders included Master 3D Overview / site photo
        const legacyUsedMaster =
          source.usedMasterOverview === undefined &&
          source.fullPrompt.includes("Whole-Home 3D Isometric Overview anchor");
        if (source.usedMasterOverview === true || legacyUsedMaster) {
          const fallbackMaster = project.masterOverviewRenderId
            ? project.overviewRenders.find(
                (r) => r.id === project.masterOverviewRenderId,
              )?.imagePath
            : undefined;
          const masterImg = await readImageIfExists(
            source.masterOverviewPath ?? fallbackMaster,
          );
          if (masterImg) {
            inputImages.push(await compressReferenceImage(masterImg));
            usedMasterOverviewSnap = true;
            masterOverviewPathSnap =
              source.masterOverviewPath ?? fallbackMaster;
          }
        }

        const vp = project.viewpoints.find((v) => v.id === source.viewpointId);
        const legacyUsedSite =
          source.sitePhotoPath === undefined &&
          source.fullPrompt.includes("Actual unfinished site photo");
        if (source.sitePhotoPath || legacyUsedSite) {
          const photoPath = source.sitePhotoPath ?? vp?.sitePhotoPath;
          const siteImg = await readImageIfExists(photoPath);
          if (siteImg) {
            inputImages.push(await compressReferenceImage(siteImg));
            sitePhotoPathSnap = photoPath;
          }
        }
      }

      for (const refId of referenceIdsSnap) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        const refImg = await readImageIfExists(ref.path);
        if (refImg) inputImages.push(await compressReferenceImage(refImg));
      }
      for (const extraPath of extraRefPathsSnap) {
        const extraImg = await readImageIfExists(extraPath);
        if (extraImg) inputImages.push(await compressReferenceImage(extraImg));
      }
    } else {
      return NextResponse.json({ error: `未知生成模式: ${mode}` }, { status: 400 });
    }

    const result = await generateImageWithRelay(settings, modelKey, {
      prompt: fullPrompt,
      images: inputImages,
      aspectRatio,
    });

    const imagePath = await saveImageBuffer(
      "renders",
      result.buffer,
      result.mimeType,
    );

    const newRender: RenderItem = {
      id: crypto.randomUUID(),
      kind,
      viewpointId: kind === "viewpoint" ? viewpointId : undefined,
      parentId: parentRenderId,
      imagePath,
      annotatedPlanPath,
      modelKey,
      modelId: result.modelId,
      protocol: result.protocolUsed,
      promptSummary:
        promptSummaryText ||
        summarizePrompt(
          instruction ||
            `${kind === "overview" ? "全屋 3D 鸟瞰生成" : "第一人称机位生成"}`,
        ),
      fullPrompt,
      userInstruction: instruction,
      aspectRatio,
      lighting,
      usedMasterOverview: usedMasterOverviewSnap,
      masterOverviewPath: masterOverviewPathSnap,
      sitePhotoPath: sitePhotoPathSnap,
      referenceIds: referenceIdsSnap.length > 0 ? referenceIdsSnap : undefined,
      extraRefPaths: extraRefPathsSnap.length > 0 ? extraRefPathsSnap : undefined,
      markupImagePath: markupImagePathSnap,
      sourceViewpointRenderIds:
        sourceViewpointRenderIdsSnap.length > 0
          ? sourceViewpointRenderIdsSnap
          : undefined,
      rerunFromId: rerunFromIdSnap,
      createdAt: new Date().toISOString(),
    };

    const updatedProject = await updateProject((draft) => {
      if (kind === "overview") {
        draft.overviewRenders.push(newRender);
        if (!draft.masterOverviewRenderId) {
          draft.masterOverviewRenderId = newRender.id;
        }
      } else {
        draft.viewpointRenders.push(newRender);
      }
    });

    return NextResponse.json({ render: newRender, project: updatedProject });
  } catch (err) {
    if (err instanceof ProviderError) {
      return NextResponse.json(
        {
          error: err.message,
          detail: err.endpoint,
          rawSnippet: err.rawSnippet,
          suggestion: err.suggestion,
          ...(fullPrompt ? { sentPrompt: fullPrompt } : {}),
        },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 },
      );
    }
    console.error("POST /api/generate error:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "生成效果图时出现未知错误",
        ...(fullPrompt ? { sentPrompt: fullPrompt } : {}),
      },
      { status: 500 },
    );
  }
}
