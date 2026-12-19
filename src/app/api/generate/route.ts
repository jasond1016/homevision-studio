import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  generateImageWithRelay,
  ProviderError,
  type InputImage,
} from "@/lib/ai-provider";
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
      | "iterate";
    const modelKey = parseModelKey(formData.get("modelKey"), settings.defaultModel);
    const aspectRatio = parseAspectRatio(formData.get("aspectRatio"));
    const lighting = parseLighting(formData.get("lighting"));
    const instruction = String(formData.get("instruction") ?? "").trim();
    const customPromptOverride = String(
      formData.get("customPromptOverride") ?? "",
    ).trim();
    const viewpointId = String(formData.get("viewpointId") ?? "").trim() || undefined;
    const parentRenderId =
      String(formData.get("parentRenderId") ?? "").trim() || undefined;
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

      let styleRefCount = 0;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        const img = await readImageFile(ref.path);
        inputImages.push(img);
        styleRefCount++;
      }
      for (const extra of extraFiles) {
        inputImages.push(extra);
        styleRefCount++;
      }

      fullPrompt =
        customPromptOverride ||
        buildOverviewPrompt({
          styleDna: project.styleDna,
          layoutNotes: instruction,
          styleRefCount,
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
          inputImages.push(await readImageFile(master.imagePath));
          hasMasterOverview = true;
        }
      }

      let hasSitePhoto = false;
      if (viewpoint.sitePhotoPath) {
        inputImages.push(await readImageFile(viewpoint.sitePhotoPath));
        hasSitePhoto = true;
      }

      let styleRefCount = 0;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        inputImages.push(await readImageFile(ref.path));
        styleRefCount++;
      }
      for (const extra of extraFiles) {
        inputImages.push(extra);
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
      inputImages.push(await readImageFile(parent.imagePath));
      let hasExtraRef = false;
      for (const refId of referenceIds) {
        const ref = project.references.find((r) => r.id === refId);
        if (!ref) continue;
        inputImages.push(await readImageFile(ref.path));
        hasExtraRef = true;
      }
      for (const extra of extraFiles) {
        inputImages.push(extra);
        hasExtraRef = true;
      }

      fullPrompt =
        customPromptOverride ||
        buildIteratePrompt({
          styleDna: project.styleDna,
          editInstruction: instruction,
          hasExtraRef,
          lighting: formData.has("lighting") ? lighting : undefined,
        });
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
      viewpointId:
        mode === "iterate"
          ? (project.viewpointRenders.find((r) => r.id === parentRenderId)
              ?.viewpointId ?? viewpointId)
          : kind === "viewpoint"
            ? viewpointId
            : undefined,
      parentId: mode === "iterate" ? parentRenderId : undefined,
      imagePath,
      annotatedPlanPath,
      modelKey,
      modelId: result.modelId,
      protocol: result.protocolUsed,
      promptSummary: summarizePrompt(instruction || `${kind === "overview" ? "全屋 3D 鸟瞰生成" : "第一人称机位生成"}`),
      fullPrompt,
      userInstruction: instruction,
      aspectRatio,
      lighting,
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
