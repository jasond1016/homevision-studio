import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_STYLE_DNA } from "./presets";
import type {
  ApiProtocol,
  ApiSettings,
  ModelKey,
  ProjectState,
  PublicApiSettings,
} from "./types";

const DATA_ROOT = path.join(process.cwd(), "data");
const FILES_ROOT = path.join(DATA_ROOT, "files");
const PROJECT_PATH = path.join(DATA_ROOT, "project.json");
const SETTINGS_PATH = path.join(DATA_ROOT, "settings.json");

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => undefined);
  return next;
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(tmpPath, filePath);
}

async function readJsonOrNull<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export function createInitialProject(): ProjectState {
  return {
    name: "我的新家装修风格方案",
    updatedAt: new Date().toISOString(),
    floorPlan: null,
    styleDna: { ...DEFAULT_STYLE_DNA, styles: [...DEFAULT_STYLE_DNA.styles], exclusions: [...DEFAULT_STYLE_DNA.exclusions] },
    references: [],
    masterOverviewRenderId: null,
    overviewRenders: [],
    viewpoints: [],
    viewpointRenders: [],
  };
}

export async function getProject(): Promise<ProjectState> {
  const loaded = await readJsonOrNull<Partial<ProjectState>>(PROJECT_PATH);
  if (!loaded) {
    return createInitialProject();
  }
  const base = createInitialProject();
  return {
    ...base,
    ...loaded,
    styleDna: {
      ...base.styleDna,
      ...(loaded.styleDna ?? {}),
    },
    references: Array.isArray(loaded.references) ? loaded.references : [],
    overviewRenders: Array.isArray(loaded.overviewRenders)
      ? loaded.overviewRenders
      : [],
    viewpoints: Array.isArray(loaded.viewpoints) ? loaded.viewpoints : [],
    viewpointRenders: Array.isArray(loaded.viewpointRenders)
      ? loaded.viewpointRenders
      : [],
  };
}

export async function updateProject(
  updater: (draft: ProjectState) => ProjectState | void | Promise<ProjectState | void>,
): Promise<ProjectState> {
  return enqueue(async () => {
    const current = await getProject();
    const draft = structuredClone(current);
    const result = await updater(draft);
    const nextState = result ?? draft;
    nextState.updatedAt = new Date().toISOString();
    await atomicWriteJson(PROJECT_PATH, nextState);
    return nextState;
  });
}

function normalizeProtocol(
  value: string | undefined,
  fallback: ApiProtocol,
): ApiProtocol {
  if (
    value === "gemini-native" ||
    value === "openai-images" ||
    value === "openai-chat"
  ) {
    return value;
  }
  return fallback;
}

export function getEnvFallbackSettings(): ApiSettings {
  return {
    baseUrl: (process.env.RELAY_BASE_URL ?? "").trim(),
    apiKey: (process.env.RELAY_API_KEY ?? "").trim(),
    defaultModel: "gemini",
    models: {
      gemini: {
        label: "Gemini Nano Banana 3",
        modelId: (process.env.GEMINI_MODEL_ID ?? "gemini-nano-banana-3").trim(),
        protocol: normalizeProtocol(
          process.env.GEMINI_PROTOCOL,
          "gemini-native",
        ),
        baseUrlOverride: (process.env.GEMINI_BASE_URL ?? "").trim() || undefined,
        apiKeyOverride: (process.env.GEMINI_API_KEY ?? "").trim() || undefined,
      },
      gpt: {
        label: "GPT-Image-2.6 Flare",
        modelId: (process.env.GPT_MODEL_ID ?? "gpt-image-2.6-flare").trim(),
        protocol: normalizeProtocol(
          process.env.GPT_PROTOCOL,
          "openai-images",
        ),
        baseUrlOverride: (process.env.GPT_BASE_URL ?? "").trim() || undefined,
        apiKeyOverride: (process.env.GPT_API_KEY ?? "").trim() || undefined,
      },
    },
  };
}

export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••" + trimmed.slice(-2);
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function isMaskedPlaceholder(value: string): boolean {
  return value.includes("••••");
}

export async function getSettings(): Promise<ApiSettings> {
  const envDefaults = getEnvFallbackSettings();
  const saved = await readJsonOrNull<Partial<ApiSettings>>(SETTINGS_PATH);
  if (!saved) {
    return envDefaults;
  }

  const pickModel = (key: ModelKey) => {
    const def = envDefaults.models[key];
    const s = saved.models?.[key];
    return {
      label: s?.label?.trim() || def.label,
      modelId: s?.modelId?.trim() || def.modelId,
      protocol: normalizeProtocol(s?.protocol, def.protocol),
      baseUrlOverride:
        s?.baseUrlOverride !== undefined
          ? s.baseUrlOverride.trim() || undefined
          : def.baseUrlOverride,
      apiKeyOverride:
        s?.apiKeyOverride !== undefined
          ? s.apiKeyOverride.trim() || undefined
          : def.apiKeyOverride,
    };
  };

  return {
    baseUrl: saved.baseUrl?.trim() || envDefaults.baseUrl,
    apiKey: saved.apiKey?.trim() || envDefaults.apiKey,
    defaultModel: saved.defaultModel === "gpt" ? "gpt" : "gemini",
    models: {
      gemini: pickModel("gemini"),
      gpt: pickModel("gpt"),
    },
  };
}

export async function getPublicSettings(): Promise<PublicApiSettings> {
  const settings = await getSettings();
  const saved = await readJsonOrNull<Partial<ApiSettings>>(SETTINGS_PATH);
  const envDefaults = getEnvFallbackSettings();

  return {
    baseUrl: settings.baseUrl,
    hasApiKey: Boolean(settings.apiKey),
    apiKeyMasked: maskSecret(settings.apiKey),
    defaultModel: settings.defaultModel,
    models: {
      gemini: {
        label: settings.models.gemini.label,
        modelId: settings.models.gemini.modelId,
        protocol: settings.models.gemini.protocol,
        baseUrlOverride: settings.models.gemini.baseUrlOverride ?? "",
        hasApiKeyOverride: Boolean(settings.models.gemini.apiKeyOverride),
        apiKeyOverrideMasked: maskSecret(
          settings.models.gemini.apiKeyOverride ?? "",
        ),
      },
      gpt: {
        label: settings.models.gpt.label,
        modelId: settings.models.gpt.modelId,
        protocol: settings.models.gpt.protocol,
        baseUrlOverride: settings.models.gpt.baseUrlOverride ?? "",
        hasApiKeyOverride: Boolean(settings.models.gpt.apiKeyOverride),
        apiKeyOverrideMasked: maskSecret(
          settings.models.gpt.apiKeyOverride ?? "",
        ),
      },
    },
    sources: {
      baseUrlFromEnv: !saved?.baseUrl?.trim() && Boolean(envDefaults.baseUrl),
      apiKeyFromEnv: !saved?.apiKey?.trim() && Boolean(envDefaults.apiKey),
    },
  };
}

export interface SettingsPatchInput {
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  defaultModel?: ModelKey;
  models?: Partial<
    Record<
      ModelKey,
      {
        label?: string;
        modelId?: string;
        protocol?: ApiProtocol;
        baseUrlOverride?: string;
        apiKeyOverride?: string;
        clearApiKeyOverride?: boolean;
      }
    >
  >;
}

export function mergeSettingsPatch(
  existing: ApiSettings,
  patch: SettingsPatchInput,
): ApiSettings {
  const resolveSecret = (
    current: string | undefined,
    incoming: string | undefined,
    clear?: boolean,
  ): string => {
    if (clear) return "";
    if (incoming === undefined) return current ?? "";
    const trimmed = incoming.trim();
    if (!trimmed || isMaskedPlaceholder(trimmed)) return current ?? "";
    return trimmed;
  };

  const mergeModel = (key: ModelKey) => {
    const cur = existing.models[key];
    const inc = patch.models?.[key];
    if (!inc) return cur;
    const nextOverrideKey = resolveSecret(
      cur.apiKeyOverride,
      inc.apiKeyOverride,
      inc.clearApiKeyOverride,
    );
    return {
      label: inc.label?.trim() || cur.label,
      modelId: inc.modelId?.trim() || cur.modelId,
      protocol: normalizeProtocol(inc.protocol, cur.protocol),
      baseUrlOverride:
        inc.baseUrlOverride !== undefined
          ? inc.baseUrlOverride.trim() || undefined
          : cur.baseUrlOverride,
      apiKeyOverride: nextOverrideKey || undefined,
    };
  };

  return {
    baseUrl:
      patch.baseUrl !== undefined ? patch.baseUrl.trim() : existing.baseUrl,
    apiKey: resolveSecret(existing.apiKey, patch.apiKey, patch.clearApiKey),
    defaultModel:
      patch.defaultModel === "gpt"
        ? "gpt"
        : patch.defaultModel === "gemini"
          ? "gemini"
          : existing.defaultModel,
    models: {
      gemini: mergeModel("gemini"),
      gpt: mergeModel("gpt"),
    },
  };
}

export async function saveSettings(
  patch: SettingsPatchInput,
): Promise<PublicApiSettings> {
  await enqueue(async () => {
    const current = await getSettings();
    const merged = mergeSettingsPatch(current, patch);
    await atomicWriteJson(SETTINGS_PATH, merged);
  });
  return getPublicSettings();
}

export function mimeTypeToExt(mimeType: string): string {
  const clean = mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  switch (clean) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/svg+xml":
      return "svg";
    case "image/gif":
      return "gif";
    case "image/png":
    default:
      return "png";
  }
}

export function extToMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".svg":
      return "image/svg+xml";
    case ".gif":
      return "image/gif";
    case ".png":
    default:
      return "image/png";
  }
}

export type FileCategory =
  | "floorplans"
  | "references"
  | "renders"
  | "annotated"
  | "photos"
  | "inputs";

export async function saveImageBuffer(
  category: FileCategory,
  buffer: Buffer,
  mimeType: string,
): Promise<string> {
  const ext = mimeTypeToExt(mimeType);
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const dir = path.join(FILES_ROOT, category);
  await ensureDir(dir);
  await fs.writeFile(path.join(dir, fileName), buffer);
  return `${category}/${fileName}`;
}

export function resolveSafeFilePath(relPath: string): string | null {
  const normalized = path.posix
    .normalize(relPath.replaceAll("\\", "/"))
    .replace(/^\/+/, "");
  if (!normalized || normalized.startsWith("..") || normalized.includes("\0")) {
    return null;
  }
  const resolvedRoot = path.resolve(FILES_ROOT);
  const resolvedTarget = path.resolve(resolvedRoot, normalized);
  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(resolvedRoot + path.sep)
  ) {
    return null;
  }
  return resolvedTarget;
}

export async function readImageFile(
  relPath: string,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const safePath = resolveSafeFilePath(relPath);
  if (!safePath) {
    throw new Error(`非法文件路径: ${relPath}`);
  }
  const buffer = await fs.readFile(safePath);
  return {
    buffer,
    mimeType: extToMimeType(safePath),
    fileName: path.basename(safePath),
  };
}

export async function readImageAsBase64(
  relPath: string,
): Promise<{ base64: string; mimeType: string }> {
  const { buffer, mimeType } = await readImageFile(relPath);
  return { base64: buffer.toString("base64"), mimeType };
}

export async function deleteImageFile(relPath: string | undefined | null): Promise<void> {
  if (!relPath) return;
  const safePath = resolveSafeFilePath(relPath);
  if (!safePath) return;
  try {
    await fs.unlink(safePath);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.warn("删除本地文件失败:", safePath, err);
    }
  }
}

export function getFileUrl(relPath: string | undefined | null): string {
  if (!relPath) return "";
  return `/api/files/${relPath.replaceAll("\\", "/").replace(/^\/+/, "")}`;
}
