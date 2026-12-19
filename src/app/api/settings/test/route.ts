import { NextResponse } from "next/server";
import { z } from "zod";
import { testRelayConnection } from "@/lib/ai-provider";
import { getSettings, mergeSettingsPatch } from "@/lib/storage";

export const runtime = "nodejs";

const protocolEnum = z.enum(["gemini-native", "openai-images", "openai-chat"]);

const modelPatchSchema = z.object({
  label: z.string().optional(),
  modelId: z.string().optional(),
  protocol: protocolEnum.optional(),
  baseUrlOverride: z.string().optional(),
  apiKeyOverride: z.string().optional(),
  clearApiKeyOverride: z.boolean().optional(),
});

const analysisProtocolEnum = z.enum(["openai-chat", "gemini-native"]);

const testSchema = z.object({
  modelKey: z.enum(["gemini", "gpt", "analysis"]),
  draftSettings: z
    .object({
      baseUrl: z.string().optional(),
      apiKey: z.string().optional(),
      clearApiKey: z.boolean().optional(),
      defaultModel: z.enum(["gemini", "gpt"]).optional(),
      models: z
        .object({
          gemini: modelPatchSchema.optional(),
          gpt: modelPatchSchema.optional(),
        })
        .optional(),
      analysisModel: z
        .object({
          modelId: z.string().optional(),
          protocol: analysisProtocolEnum.optional(),
          baseUrlOverride: z.string().optional(),
          apiKeyOverride: z.string().optional(),
          clearApiKeyOverride: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "测试参数无效", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const stored = await getSettings();
    const effective = parsed.data.draftSettings
      ? mergeSettingsPatch(stored, parsed.data.draftSettings)
      : stored;

    const result = await testRelayConnection(effective, parsed.data.modelKey);
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/settings/test error:", err);
    return NextResponse.json(
      { ok: false, message: "连接测试异常" },
      { status: 500 },
    );
  }
}
