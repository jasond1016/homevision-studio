import type {
  AnalysisProtocol,
  ApiProtocol,
  ApiSettings,
  ModelKey,
} from "./types";

export interface InputImage {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

export interface GeneratedImageResult {
  buffer: Buffer;
  mimeType: string;
  text?: string;
  endpoint: string;
  protocolUsed: ApiProtocol;
  modelId: string;
}

export interface RelayTestResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  endpoint: string;
  protocol: ApiProtocol;
  modelId: string;
  message: string;
  rawSnippet?: string;
}

export class ProviderError extends Error {
  status: number;
  rawSnippet?: string;
  suggestion?: string;
  endpoint?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      rawSnippet?: string;
      suggestion?: string;
      endpoint?: string;
    } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.status = options.status ?? 502;
    this.rawSnippet = options.rawSnippet;
    this.suggestion = options.suggestion;
    this.endpoint = options.endpoint;
  }
}

export function normalizeBaseUrl(raw: string): string {
  let trimmed = raw.trim();
  if (!trimmed) return "";
  // Strip trailing slashes first
  trimmed = trimmed.replace(/\/+$/, "");
  // Strip common pasted API version suffixes to prevent /v1/v1 or /v1beta/v1beta doubling
  trimmed = trimmed.replace(/\/(v1beta|v1alpha|v1)$/i, "");
  return trimmed.replace(/\/+$/, "");
}

function resolveModelAuth(settings: ApiSettings, modelKey: ModelKey) {
  const cfg = settings.models[modelKey];
  const baseUrl = normalizeBaseUrl(cfg.baseUrlOverride || settings.baseUrl);
  const apiKey = (cfg.apiKeyOverride || settings.apiKey || "").trim();
  return {
    baseUrl,
    apiKey,
    modelId: cfg.modelId.trim(),
    protocol: cfg.protocol,
    label: cfg.label,
  };
}

function snippet(input: string, max = 360): string {
  const compact = input.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

function mapAspectRatioToOpenAISize(aspectRatio: string): string {
  switch (aspectRatio) {
    case "16:9":
    case "4:3":
      return "1536x1024";
    case "3:4":
      return "1024x1536";
    case "1:1":
    default:
      return "1024x1024";
  }
}

function parseDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (buffer.length === 0) return null;
  return { buffer, mimeType };
}

async function downloadImageUrl(
  url: string,
  timeoutMs = 45000,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new ProviderError(`下载中转站返回的图片 URL 失败 (HTTP ${res.status})`, {
        status: res.status,
        rawSnippet: snippet(url),
      });
    }
    const contentType = res.headers.get("content-type") ?? "image/png";
    const mimeType = contentType.split(";")[0]?.trim().toLowerCase() || "image/png";
    const arr = await res.arrayBuffer();
    return { buffer: Buffer.from(arr), mimeType: mimeType.startsWith("image/") ? mimeType : "image/png" };
  } finally {
    clearTimeout(timer);
  }
}

async function extractImageFromText(
  text: string,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  // 1. Data URI embedded directly or inside markdown image ![](data:image/...;base64,...)
  const dataUriMatch =
    /data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]{100,})/.exec(text);
  if (dataUriMatch) {
    const parsed = parseDataUrl(dataUriMatch[0]);
    if (parsed) return parsed;
  }

  // 2. Markdown image URL ![alt](https://...)
  const mdUrlMatch = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/.exec(text);
  if (mdUrlMatch?.[1]) {
    return downloadImageUrl(mdUrlMatch[1]);
  }

  // 3. Bare image URL ending with image extension or containing common image CDN paths
  const bareUrlMatch = /(https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp)(?:\?[^\s"'<>]*)?)/i.exec(
    text,
  );
  if (bareUrlMatch?.[1]) {
    return downloadImageUrl(bareUrlMatch[1]);
  }

  return null;
}

export async function extractImageFromGeminiPayload(
  payload: unknown,
): Promise<{ buffer: Buffer; mimeType: string; text?: string } | null> {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown[] }).candidates;
  if (!Array.isArray(candidates)) return null;

  const texts: string[] = [];
  for (const cand of candidates) {
    const parts = (cand as { content?: { parts?: unknown[] } })?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      const p = part as Record<string, unknown>;
      const inline = (p.inlineData ?? p.inline_data) as
        | { data?: string; mimeType?: string; mime_type?: string }
        | undefined;
      if (inline?.data && typeof inline.data === "string") {
        const mimeType =
          inline.mimeType || inline.mime_type || "image/png";
        return {
          buffer: Buffer.from(inline.data, "base64"),
          mimeType,
          text: texts.join("\n").trim() || undefined,
        };
      }
      if (typeof p.text === "string" && p.text.trim()) {
        texts.push(p.text);
        const extracted = await extractImageFromText(p.text);
        if (extracted) {
          return { ...extracted, text: p.text.trim() };
        }
      }
    }
  }
  return null;
}

export async function extractImageFromChatPayload(
  payload: unknown,
): Promise<{ buffer: Buffer; mimeType: string; text?: string } | null> {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown[] }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;

  const message = (choices[0] as { message?: Record<string, unknown> })?.message;
  if (!message) return null;

  // Shape 1: message.images (used by OpenRouter / several Gemini relays)
  if (Array.isArray(message.images)) {
    for (const item of message.images) {
      if (typeof item === "string") {
        const parsed = parseDataUrl(item);
        if (parsed) return parsed;
        if (item.startsWith("http")) return downloadImageUrl(item);
      } else if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        const imgUrl =
          (obj.image_url as { url?: string } | undefined)?.url ??
          (typeof obj.url === "string" ? obj.url : undefined) ??
          (typeof obj.b64_json === "string" ? `data:image/png;base64,${obj.b64_json}` : undefined);
        if (imgUrl) {
          const parsed = parseDataUrl(imgUrl);
          if (parsed) return parsed;
          if (imgUrl.startsWith("http")) return downloadImageUrl(imgUrl);
        }
      }
    }
  }

  // Shape 2: message.content as array of multimodal parts
  if (Array.isArray(message.content)) {
    const texts: string[] = [];
    for (const part of message.content) {
      if (!part || typeof part !== "object") continue;
      const p = part as Record<string, unknown>;
      const urlCandidate =
        (p.image_url as { url?: string } | undefined)?.url ??
        (typeof p.url === "string" && p.type === "image" ? p.url : undefined);
      if (urlCandidate) {
        const parsed = parseDataUrl(urlCandidate);
        if (parsed) return { ...parsed, text: texts.join("\n").trim() || undefined };
        if (urlCandidate.startsWith("http")) {
          const dl = await downloadImageUrl(urlCandidate);
          return { ...dl, text: texts.join("\n").trim() || undefined };
        }
      }
      if (typeof p.b64_json === "string") {
        return { buffer: Buffer.from(p.b64_json, "base64"), mimeType: "image/png" };
      }
      if (typeof p.text === "string") {
        texts.push(p.text);
        const extracted = await extractImageFromText(p.text);
        if (extracted) return { ...extracted, text: p.text.trim() };
      }
    }
  }

  // Shape 3: message.content as plain string (markdown image / data URI / URL)
  if (typeof message.content === "string") {
    const extracted = await extractImageFromText(message.content);
    if (extracted) return { ...extracted, text: message.content.trim() };
  }

  return null;
}

export async function extractImageFromOpenAIImagesPayload(
  payload: unknown,
): Promise<{ buffer: Buffer; mimeType: string; text?: string } | null> {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown[] }).data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0] as Record<string, unknown>;
  if (typeof first.b64_json === "string" && first.b64_json.length > 0) {
    return {
      buffer: Buffer.from(first.b64_json, "base64"),
      mimeType: "image/png",
      text: typeof first.revised_prompt === "string" ? first.revised_prompt : undefined,
    };
  }
  if (typeof first.url === "string" && first.url.startsWith("http")) {
    const dl = await downloadImageUrl(first.url);
    return {
      ...dl,
      text: typeof first.revised_prompt === "string" ? first.revised_prompt : undefined,
    };
  }
  return null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 180000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: unknown) {
    if ((err as Error)?.name === "AbortError") {
      throw new ProviderError(`请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`, {
        status: 504,
        endpoint: url,
        suggestion: "生图模型较慢或中转站排队中，可稍后重试，或切换为 gpt-image-2.6-flare 对比速度。",
      });
    }
    throw new ProviderError(
      `无法连接中转站：${err instanceof Error ? err.message : String(err)}`,
      {
        status: 502,
        endpoint: url,
        suggestion: "请检查 Base URL 是否正确（如 https://your-relay.com），以及本地网络是否能访问该域名。",
      },
    );
  } finally {
    clearTimeout(timer);
  }
}

function buildHttpError(
  status: number,
  rawBody: string,
  endpoint: string,
  protocol: ApiProtocol,
): ProviderError {
  let suggestion = "请检查中转站文档及「API 设置」中的协议与 Model ID。";
  if (status === 401 || status === 403) {
    suggestion = "API Key 无效或权限不足，请检查密钥是否包含多余空格或已到期。";
  } else if (status === 404) {
    suggestion =
      protocol === "gemini-native"
        ? "中转站可能不支持 Gemini 原生 /v1beta 路径，可在「API 设置」中尝试切换为 OpenAI Chat 兼容或 OpenAI Images。"
        : protocol === "openai-images"
          ? "中转站可能不支持 /v1/images/edits，可在「API 设置」中尝试切换为 OpenAI Chat 兼容。"
          : "请确认 Base URL 和 Model ID 是否与中转站后台一致。";
  } else if (status === 429) {
    suggestion = "触发了中转站限流或余额不足，请稍后重试或检查账户额度。";
  } else if (status === 400) {
    suggestion =
      "参数不被中转站接受，可尝试切换协议或精简参考图数量/尺寸。";
  }

  return new ProviderError(`中转站返回错误 (HTTP ${status})`, {
    status,
    rawSnippet: snippet(rawBody),
    suggestion,
    endpoint,
  });
}

async function callGeminiNative(
  baseUrl: string,
  apiKey: string,
  modelId: string,
  prompt: string,
  images: InputImage[],
  aspectRatio: string,
): Promise<GeneratedImageResult> {
  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
  const isOfficialGoogle = baseUrl.includes("generativelanguage.googleapis.com");

  const parts: Record<string, unknown>[] = [{ text: prompt }];
  for (const img of images) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.buffer.toString("base64"),
      },
    });
  }

  const makePayload = (includeImageConfig: boolean) => ({
    contents: [{ role: "user", parts }],
    generationConfig: includeImageConfig
      ? {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio },
        }
      : {
          responseModalities: ["TEXT", "IMAGE"],
        },
  });

  const makeHeaders = (useBearer: boolean): Record<string, string> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (useBearer) {
      headers.Authorization = `Bearer ${apiKey}`;
    } else {
      headers["x-goog-api-key"] = apiKey;
    }
    return headers;
  };

  let useBearer = false;
  let includeImageConfig = true;
  let res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: makeHeaders(useBearer),
    body: JSON.stringify(makePayload(includeImageConfig)),
  });

  // Fallback 1: non-official relays often expect Authorization: Bearer
  if (res.status === 401 && !isOfficialGoogle) {
    useBearer = true;
    res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: makeHeaders(useBearer),
      body: JSON.stringify(makePayload(includeImageConfig)),
    });
  }

  // Fallback 2: some relays reject imageConfig field with 400
  if (res.status === 400 && includeImageConfig) {
    const firstErr = await res.text();
    if (/imageConfig|aspectRatio|Unknown name/i.test(firstErr)) {
      includeImageConfig = false;
      res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: makeHeaders(useBearer),
        body: JSON.stringify(makePayload(false)),
      });
    } else {
      throw buildHttpError(res.status, firstErr, endpoint, "gemini-native");
    }
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw buildHttpError(res.status, rawText, endpoint, "gemini-native");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ProviderError("中转站返回的不是有效 JSON", {
      status: 502,
      rawSnippet: snippet(rawText),
      endpoint,
    });
  }

  const extracted = await extractImageFromGeminiPayload(parsed);
  if (!extracted) {
    throw new ProviderError("响应成功但未在 Gemini 结果中找到图片数据", {
      status: 502,
      rawSnippet: snippet(rawText),
      suggestion:
        "可能是提示词触发安全过滤，或中转站未透传 inlineData。请尝试调整描述或切换协议。",
      endpoint,
    });
  }

  return {
    ...extracted,
    endpoint,
    protocolUsed: "gemini-native",
    modelId,
  };
}

async function callOpenAIImages(
  baseUrl: string,
  apiKey: string,
  modelId: string,
  prompt: string,
  images: InputImage[],
  aspectRatio: string,
): Promise<GeneratedImageResult> {
  const size = mapAspectRatioToOpenAISize(aspectRatio);
  let endpoint: string;
  let res: Response;

  if (images.length > 0) {
    endpoint = `${baseUrl}/v1/images/edits`;
    const form = new FormData();
    form.append("model", modelId);
    form.append("prompt", prompt);
    form.append("size", size);
    form.append("n", "1");

    const fieldName = images.length === 1 ? "image" : "image[]";
    for (const img of images) {
      const uint8 = new Uint8Array(img.buffer);
      const blob = new Blob([uint8], { type: img.mimeType });
      form.append(fieldName, blob, img.fileName);
    }

    res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });
  } else {
    endpoint = `${baseUrl}/v1/images/generations`;
    res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        prompt,
        size,
        n: 1,
      }),
    });
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw buildHttpError(res.status, rawText, endpoint, "openai-images");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ProviderError("中转站返回的不是有效 JSON", {
      status: 502,
      rawSnippet: snippet(rawText),
      endpoint,
    });
  }

  const extracted = await extractImageFromOpenAIImagesPayload(parsed);
  if (!extracted) {
    throw new ProviderError("响应成功但未在 OpenAI Images 结果中找到图片", {
      status: 502,
      rawSnippet: snippet(rawText),
      suggestion: "请确认该模型支持 /v1/images/edits 并返回 b64_json 或 url。",
      endpoint,
    });
  }

  return {
    ...extracted,
    endpoint,
    protocolUsed: "openai-images",
    modelId,
  };
}

async function callOpenAIChat(
  baseUrl: string,
  apiKey: string,
  modelId: string,
  prompt: string,
  images: InputImage[],
): Promise<GeneratedImageResult> {
  const endpoint = `${baseUrl}/v1/chat/completions`;
  const content: Record<string, unknown>[] = [{ type: "text", text: prompt }];
  for (const img of images) {
    const dataUri = `data:${img.mimeType};base64,${img.buffer.toString("base64")}`;
    content.push({
      type: "image_url",
      image_url: { url: dataUri },
    });
  }

  const makeBody = (includeModalities: boolean) => ({
    model: modelId,
    messages: [{ role: "user", content }],
    ...(includeModalities ? { modalities: ["image", "text"] } : {}),
  });

  let res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(makeBody(true)),
  });

  // Fallback: many OpenAI-compatible relays reject the `modalities` field with 400
  if (res.status === 400) {
    const firstErr = await res.text();
    if (/modalities|invalid|unknown/i.test(firstErr)) {
      res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(makeBody(false)),
      });
    } else {
      throw buildHttpError(res.status, firstErr, endpoint, "openai-chat");
    }
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw buildHttpError(res.status, rawText, endpoint, "openai-chat");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ProviderError("中转站返回的不是有效 JSON", {
      status: 502,
      rawSnippet: snippet(rawText),
      endpoint,
    });
  }

  const extracted = await extractImageFromChatPayload(parsed);
  if (!extracted) {
    throw new ProviderError("响应成功但未在 Chat 返回中找到图片", {
      status: 502,
      rawSnippet: snippet(rawText),
      suggestion:
        "部分中转站生图需要走 OpenAI Images 或 Gemini 原生协议，可在「API 设置」切换重试。",
      endpoint,
    });
  }

  return {
    ...extracted,
    endpoint,
    protocolUsed: "openai-chat",
    modelId,
  };
}

export async function generateImageWithRelay(
  settings: ApiSettings,
  modelKey: ModelKey,
  input: {
    prompt: string;
    images: InputImage[];
    aspectRatio: string;
  },
): Promise<GeneratedImageResult> {
  const { baseUrl, apiKey, modelId, protocol } = resolveModelAuth(
    settings,
    modelKey,
  );

  if (!baseUrl) {
    throw new ProviderError("尚未配置中转站 Base URL", {
      status: 400,
      suggestion: "请点击右上角「API 设置」，填写中转站地址与 API Key。",
    });
  }
  if (!apiKey) {
    throw new ProviderError("尚未配置 API Key", {
      status: 400,
      suggestion: "请点击右上角「API 设置」，填写 API Key 后保存。",
    });
  }
  if (!modelId) {
    throw new ProviderError("尚未填写 Model ID", {
      status: 400,
      suggestion: "请检查「API 设置」中的模型 ID 是否为空。",
    });
  }

  if (protocol === "gemini-native") {
    return callGeminiNative(
      baseUrl,
      apiKey,
      modelId,
      input.prompt,
      input.images,
      input.aspectRatio,
    );
  }
  if (protocol === "openai-images") {
    return callOpenAIImages(
      baseUrl,
      apiKey,
      modelId,
      input.prompt,
      input.images,
      input.aspectRatio,
    );
  }
  return callOpenAIChat(
    baseUrl,
    apiKey,
    modelId,
    input.prompt,
    input.images,
  );
}

function resolveTargetAuth(
  settings: ApiSettings,
  modelKey: ModelKey | "analysis",
) {
  if (modelKey === "analysis") {
    const cfg = settings.analysisModel;
    return {
      baseUrl: normalizeBaseUrl(cfg.baseUrlOverride || settings.baseUrl),
      apiKey: (cfg.apiKeyOverride || settings.apiKey || "").trim(),
      modelId: cfg.modelId.trim(),
      protocol: cfg.protocol as ApiProtocol,
      label: "交底分析模型",
    };
  }
  return resolveModelAuth(settings, modelKey);
}

export async function generateTextWithRelay(
  settings: ApiSettings,
  input: {
    prompt: string;
    images: InputImage[];
    modelIdOverride?: string;
    protocolOverride?: AnalysisProtocol;
  },
): Promise<{ text: string; modelId: string; endpoint: string }> {
  const cfg = settings.analysisModel;
  const baseUrl = normalizeBaseUrl(cfg.baseUrlOverride || settings.baseUrl);
  const apiKey = (cfg.apiKeyOverride || settings.apiKey || "").trim();
  const modelId = (input.modelIdOverride?.trim() || cfg.modelId).trim();
  const protocol: AnalysisProtocol = input.protocolOverride || cfg.protocol;

  if (!baseUrl || !apiKey || !modelId) {
    throw new ProviderError("尚未配置交底分析模型参数", {
      status: 400,
      suggestion: "请在「API 设置」中填写中转站地址、API Key 和交底分析模型 ID。",
    });
  }

  if (protocol === "gemini-native") {
    const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    const isOfficialGoogle = baseUrl.includes("generativelanguage.googleapis.com");
    const parts: Record<string, unknown>[] = [{ text: input.prompt }];
    for (const img of input.images) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.buffer.toString("base64"),
        },
      });
    }
    const body = JSON.stringify({ contents: [{ role: "user", parts }] });
    let res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body,
    });
    if (res.status === 401 && !isOfficialGoogle) {
      res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body,
      });
    }
    const rawText = await res.text();
    if (!res.ok) {
      throw buildHttpError(res.status, rawText, endpoint, "gemini-native");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new ProviderError("中转站返回的不是有效 JSON", {
        status: 502,
        rawSnippet: snippet(rawText),
        endpoint,
      });
    }
    const candidates = (parsed as { candidates?: unknown[] }).candidates;
    const textParts: string[] = [];
    if (Array.isArray(candidates)) {
      for (const cand of candidates) {
        const cParts = (cand as { content?: { parts?: unknown[] } })?.content
          ?.parts;
        if (!Array.isArray(cParts)) continue;
        for (const p of cParts) {
          const t = (p as { text?: unknown }).text;
          if (typeof t === "string" && t.trim()) textParts.push(t);
        }
      }
    }
    const text = textParts.join("\n").trim();
    if (!text) {
      throw new ProviderError("分析模型未返回有效文本内容", {
        status: 502,
        rawSnippet: snippet(rawText),
        endpoint,
      });
    }
    return { text, modelId, endpoint };
  }

  // OpenAI Chat compatible multimodal endpoint
  const endpoint = `${baseUrl}/v1/chat/completions`;
  const content: Record<string, unknown>[] = [{ type: "text", text: input.prompt }];
  for (const img of input.images) {
    content.push({
      type: "image_url",
      image_url: {
        url: `data:${img.mimeType};base64,${img.buffer.toString("base64")}`,
      },
    });
  }
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: "user", content }],
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw buildHttpError(res.status, rawText, endpoint, "openai-chat");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ProviderError("中转站返回的不是有效 JSON", {
      status: 502,
      rawSnippet: snippet(rawText),
      endpoint,
    });
  }
  const msgContent = (
    parsed as {
      choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[];
    }
  )?.choices?.[0]?.message?.content;
  const text =
    typeof msgContent === "string"
      ? msgContent.trim()
      : Array.isArray(msgContent)
        ? msgContent
            .map((p) => (typeof p?.text === "string" ? p.text : ""))
            .join("\n")
            .trim()
        : "";
  if (!text) {
    throw new ProviderError("分析模型未返回有效文本内容", {
      status: 502,
      rawSnippet: snippet(rawText),
      endpoint,
    });
  }
  return { text, modelId, endpoint };
}

export async function testRelayConnection(
  settings: ApiSettings,
  modelKey: ModelKey | "analysis",
): Promise<RelayTestResult> {
  const { baseUrl, apiKey, modelId, protocol } = resolveTargetAuth(
    settings,
    modelKey,
  );
  const start = Date.now();

  if (!baseUrl || !apiKey || !modelId) {
    return {
      ok: false,
      status: 400,
      latencyMs: 0,
      endpoint: baseUrl || "(未填写)",
      protocol,
      modelId,
      message: "请先完整填写 Base URL、API Key 与 Model ID。",
    };
  }

  const probeEndpoint =
    protocol === "gemini-native"
      ? `${baseUrl}/v1beta/models/${encodeURIComponent(modelId)}`
      : `${baseUrl}/v1/models`;

  const headers: Record<string, string> =
    protocol === "gemini-native"
      ? { "x-goog-api-key": apiKey }
      : { Authorization: `Bearer ${apiKey}` };

  try {
    let res = await fetchWithTimeout(probeEndpoint, { method: "GET", headers }, 15000);
    // Retry gemini probe with Bearer if relay rejects x-goog-api-key
    if (
      protocol === "gemini-native" &&
      res.status === 401 &&
      !baseUrl.includes("generativelanguage.googleapis.com")
    ) {
      res = await fetchWithTimeout(
        probeEndpoint,
        { method: "GET", headers: { Authorization: `Bearer ${apiKey}` } },
        15000,
      );
    }

    const raw = await res.text();
    const latencyMs = Date.now() - start;

    if (res.ok) {
      const hasModel =
        protocol === "gemini-native" || raw.includes(modelId);
      return {
        ok: true,
        status: res.status,
        latencyMs,
        endpoint: probeEndpoint,
        protocol,
        modelId,
        message: hasModel
          ? `连接成功（${latencyMs}ms），已确认模型 ${modelId} 可达。`
          : `中转站鉴权通过（${latencyMs}ms），但 /v1/models 列表中未直接看到 ${modelId}（部分中转站会隐藏自定义模型，仍可直接试跑一次生图）。`,
        rawSnippet: snippet(raw, 240),
      };
    }

    // Fallback note for relays that disable GET /models but allow POST generate
    if (res.status === 404 || res.status === 405) {
      return {
        ok: false,
        status: res.status,
        latencyMs,
        endpoint: probeEndpoint,
        protocol,
        modelId,
        message: `探测端点返回 HTTP ${res.status}：该中转站可能未开放查询接口或不支持当前协议（${protocol}），可切换协议重试或直接发起一次生图验证。`,
        rawSnippet: snippet(raw, 240),
      };
    }

    return {
      ok: false,
      status: res.status,
      latencyMs,
      endpoint: probeEndpoint,
      protocol,
      modelId,
      message: `连接失败（HTTP ${res.status}），请检查 API Key 或协议选择。`,
      rawSnippet: snippet(raw, 240),
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - start;
    const message =
      err instanceof Error ? err.message : "连接异常，请检查网络或地址。";
    return {
      ok: false,
      status: 0,
      latencyMs,
      endpoint: probeEndpoint,
      protocol,
      modelId,
      message,
    };
  }
}
