import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicSettings, saveSettings } from "@/lib/storage";

export const runtime = "nodejs";

const protocolEnum = z.enum(["gemini-native", "openai-images", "openai-chat"]);

const modelPatchSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  modelId: z.string().min(1).max(160).optional(),
  protocol: protocolEnum.optional(),
  baseUrlOverride: z.string().max(400).optional(),
  apiKeyOverride: z.string().max(400).optional(),
  clearApiKeyOverride: z.boolean().optional(),
});

const analysisProtocolEnum = z.enum(["openai-chat", "gemini-native"]);

const analysisPatchSchema = z.object({
  modelId: z.string().min(1).max(160).optional(),
  protocol: analysisProtocolEnum.optional(),
  baseUrlOverride: z.string().max(400).optional(),
  apiKeyOverride: z.string().max(400).optional(),
  clearApiKeyOverride: z.boolean().optional(),
});

const settingsPatchSchema = z.object({
  baseUrl: z.string().max(400).optional(),
  apiKey: z.string().max(400).optional(),
  clearApiKey: z.boolean().optional(),
  defaultModel: z.enum(["gemini", "gpt"]).optional(),
  models: z
    .object({
      gemini: modelPatchSchema.optional(),
      gpt: modelPatchSchema.optional(),
    })
    .optional(),
  analysisModel: analysisPatchSchema.optional(),
});

export async function GET() {
  try {
    const publicSettings = await getPublicSettings();
    return NextResponse.json(publicSettings);
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({ error: "读取 API 设置失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = settingsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "API 设置参数无效", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const updated = await saveSettings(parsed.data);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("PUT /api/settings error:", err);
    return NextResponse.json({ error: "保存 API 设置失败" }, { status: 500 });
  }
}
