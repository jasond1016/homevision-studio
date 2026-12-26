import { NextResponse } from "next/server";
import { z } from "zod";
import {
  generateTextWithRelay,
  ProviderError,
  type InputImage,
} from "@/lib/ai-provider";
import { compressReferenceImage } from "@/lib/image-compress";
import { buildAnalysisBriefPrompt } from "@/lib/prompts";
import {
  getProject,
  getSettings,
  readImageFile,
  updateProject,
} from "@/lib/storage";
import type { AnalysisProtocol } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 180;

const jsonOptionsSchema = z.object({
  modelId: z.string().max(160).optional(),
  protocol: z.enum(["openai-chat", "gemini-native"]).optional(),
});

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let modelIdOverride: string | undefined;
    let protocolOverride: AnalysisProtocol | undefined;
    let floorPlanPngFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawModel = String(formData.get("modelId") ?? "").trim();
      const rawProtocol = String(formData.get("protocol") ?? "").trim();
      if (rawModel) modelIdOverride = rawModel;
      if (rawProtocol === "openai-chat" || rawProtocol === "gemini-native") {
        protocolOverride = rawProtocol;
      }
      const fp = formData.get("floorPlanPng");
      if (fp instanceof File && fp.size > 0) {
        floorPlanPngFile = fp;
      }
    } else {
      const body = await request.json().catch(() => ({}));
      const parsed = jsonOptionsSchema.safeParse(body);
      if (parsed.success) {
        modelIdOverride = parsed.data.modelId?.trim() || undefined;
        protocolOverride = parsed.data.protocol;
      }
    }

    const project = await getProject();
    const settings = await getSettings();
    const images: InputImage[] = [];

    if (floorPlanPngFile) {
      const arr = await floorPlanPngFile.arrayBuffer();
      images.push({
        buffer: Buffer.from(arr),
        mimeType: floorPlanPngFile.type || "image/png",
        fileName: "floorplan.png",
      });
    } else if (project.floorPlan) {
      try {
        images.push(await readImageFile(project.floorPlan.path));
      } catch {
        // Skip unreadable floor plan
      }
    }

    // Attach up to 6 finalized viewpoint renders so the model can audit layout & details visually
    const finalizedRenders = project.viewpoints
      .map((vp) =>
        vp.finalRenderId
          ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
          : undefined,
      )
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .slice(0, 6);

    for (const r of finalizedRenders) {
      try {
        images.push(
          await compressReferenceImage(await readImageFile(r.imagePath)),
        );
      } catch {
        // Skip missing image
      }
    }

    const prompt = buildAnalysisBriefPrompt(project);
    const result = await generateTextWithRelay(settings, {
      prompt,
      images,
      modelIdOverride,
      protocolOverride,
    });

    const brief = {
      content: result.text,
      modelId: result.modelId,
      generatedAt: new Date().toISOString(),
    };

    const updatedProject = await updateProject((draft) => {
      draft.designBrief = brief;
    });

    return NextResponse.json({ brief, project: updatedProject });
  } catch (err) {
    if (err instanceof ProviderError) {
      return NextResponse.json(
        {
          error: err.message,
          detail: err.endpoint,
          rawSnippet: err.rawSnippet,
          suggestion: err.suggestion,
        },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 },
      );
    }
    console.error("POST /api/analyze-brief error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "生成交底分析失败" },
      { status: 500 },
    );
  }
}
