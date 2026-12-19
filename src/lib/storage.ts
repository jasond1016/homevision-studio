import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_STYLE_DNA } from "./presets";
import type {
  AnalysisProtocol,
  ApiProtocol,
  ApiSettings,
  ModelKey,
  ProjectState,
  ProjectSummary,
  PublicApiSettings,
} from "./types";

const DATA_ROOT = path.join(process.cwd(), "data");
const FILES_ROOT = path.join(DATA_ROOT, "files");
const PROJECTS_DIR = path.join(DATA_ROOT, "projects");
const PROJECT_PATH = path.join(DATA_ROOT, "project.json");
const PROJECTS_INDEX_PATH = path.join(DATA_ROOT, "projects-index.json");
const SETTINGS_PATH = path.join(DATA_ROOT, "settings.json");

const DEFAULT_PROJECT_ID = "default";

interface ProjectsIndexEntry {
  id: string;
  name: string;
  createdAt: string;
}

interface ProjectsIndex {
  activeId: string;
  projects: ProjectsIndexEntry[];
}

function projectPathForId(id: string): string {
  if (id === DEFAULT_PROJECT_ID) return PROJECT_PATH;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId || safeId !== id) {
    throw new Error(`非法方案 ID: ${id}`);
  }
  return path.join(PROJECTS_DIR, `${safeId}.json`);
}

function hydrateProject(loaded: Partial<ProjectState> | null): ProjectState {
  const base = createInitialProject();
  if (!loaded) return base;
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
    designBrief: loaded.designBrief ?? null,
  };
}

async function readProjectsIndex(): Promise<ProjectsIndex> {
  const saved = await readJsonOrNull<Partial<ProjectsIndex>>(PROJECTS_INDEX_PATH);
  if (saved && Array.isArray(saved.projects) && saved.projects.length > 0) {
    const activeValid = saved.projects.some((p) => p.id === saved.activeId);
    return {
      activeId: activeValid && saved.activeId ? saved.activeId : saved.projects[0].id,
      projects: saved.projects,
    };
  }
  const defaultProj = await readJsonOrNull<Partial<ProjectState>>(PROJECT_PATH);
  return {
    activeId: DEFAULT_PROJECT_ID,
    projects: [
      {
        id: DEFAULT_PROJECT_ID,
        name: defaultProj?.name?.trim() || "我的新家装修风格方案",
        createdAt: defaultProj?.updatedAt || new Date().toISOString(),
      },
    ],
  };
}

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
    designBrief: null,
  };
}

export async function getActiveProjectId(): Promise<string> {
  const index = await readProjectsIndex();
  return index.activeId;
}

export async function getProjectById(id: string): Promise<ProjectState> {
  const loaded = await readJsonOrNull<Partial<ProjectState>>(projectPathForId(id));
  return hydrateProject(loaded);
}

export async function getProject(): Promise<ProjectState> {
  const activeId = await getActiveProjectId();
  return getProjectById(activeId);
}

export async function listProjects(): Promise<{
  activeId: string;
  projects: ProjectSummary[];
}> {
  const index = await readProjectsIndex();
  const summaries: ProjectSummary[] = [];
  for (const entry of index.projects) {
    const proj = await getProjectById(entry.id);
    summaries.push({
      id: entry.id,
      name: proj.name || entry.name,
      updatedAt: proj.updatedAt,
      viewpointCount: proj.viewpoints.length,
      finalizedCount: proj.viewpoints.filter((v) => Boolean(v.finalRenderId)).length,
    });
  }
  return { activeId: index.activeId, projects: summaries };
}

export async function switchProject(id: string): Promise<{
  activeId: string;
  projects: ProjectSummary[];
  project: ProjectState;
}> {
  return enqueue(async () => {
    const index = await readProjectsIndex();
    if (!index.projects.some((p) => p.id === id)) {
      throw new Error("未找到指定方案");
    }
    index.activeId = id;
    await atomicWriteJson(PROJECTS_INDEX_PATH, index);
    const project = await getProjectById(id);
    const list = await listProjects();
    return { ...list, project };
  });
}

export async function createProject(options: {
  name: string;
  cloneFromActive?: boolean;
}): Promise<{
  activeId: string;
  projects: ProjectSummary[];
  project: ProjectState;
}> {
  return enqueue(async () => {
    const index = await readProjectsIndex();
    const newId = `scheme-${crypto.randomUUID().slice(0, 8)}`;
    const trimmedName = options.name.trim() || "新方案";
    let nextProject: ProjectState;

    if (options.cloneFromActive) {
      const active = await getProjectById(index.activeId);
      nextProject = structuredClone(active);
      nextProject.name = trimmedName;
      nextProject.updatedAt = new Date().toISOString();
    } else {
      nextProject = createInitialProject();
      nextProject.name = trimmedName;
    }

    await atomicWriteJson(projectPathForId(newId), nextProject);
    index.projects.push({
      id: newId,
      name: nextProject.name,
      createdAt: nextProject.updatedAt,
    });
    index.activeId = newId;
    await atomicWriteJson(PROJECTS_INDEX_PATH, index);

    const list = await listProjects();
    return { ...list, project: nextProject };
  });
}

export async function deleteProject(id: string): Promise<{
  activeId: string;
  projects: ProjectSummary[];
  project: ProjectState;
}> {
  const orphanCandidates: string[] = [];
  const result = await enqueue(async () => {
    const index = await readProjectsIndex();
    if (index.projects.length <= 1) {
      throw new Error("至少保留一个装修方案");
    }
    if (!index.projects.some((p) => p.id === id)) {
      throw new Error("未找到要删除的方案");
    }

    const dying = await getProjectById(id);
    orphanCandidates.push(...collectProjectFilePaths(dying));

    index.projects = index.projects.filter((p) => p.id !== id);
    if (index.activeId === id) {
      index.activeId = index.projects[0].id;
    }
    await atomicWriteJson(PROJECTS_INDEX_PATH, index);
    try {
      await fs.unlink(projectPathForId(id));
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }

    const project = await getProjectById(index.activeId);
    const list = await listProjects();
    return { ...list, project };
  });

  await Promise.all(
    [...new Set(orphanCandidates)].map((p) => deleteImageFileIfUnreferenced(p)),
  );
  return result;
}

export async function updateProject(
  updater: (draft: ProjectState) => ProjectState | void | Promise<ProjectState | void>,
): Promise<ProjectState> {
  return enqueue(async () => {
    const index = await readProjectsIndex();
    const activeId = index.activeId;
    const current = await getProjectById(activeId);
    const draft = structuredClone(current);
    const result = await updater(draft);
    const nextState = result ?? draft;
    nextState.updatedAt = new Date().toISOString();
    await atomicWriteJson(projectPathForId(activeId), nextState);

    // Sync renamed project title if index file already exists
    const existingIndex = await readJsonOrNull<Partial<ProjectsIndex>>(
      PROJECTS_INDEX_PATH,
    );
    if (existingIndex && Array.isArray(existingIndex.projects)) {
      const target = existingIndex.projects.find((p) => p.id === activeId);
      if (target && target.name !== nextState.name) {
        target.name = nextState.name;
        await atomicWriteJson(PROJECTS_INDEX_PATH, existingIndex);
      }
    }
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

function normalizeAnalysisProtocol(
  value: string | undefined,
  fallback: AnalysisProtocol,
): AnalysisProtocol {
  if (value === "gemini-native" || value === "openai-chat") {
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
    analysisModel: {
      modelId: (process.env.ANALYSIS_MODEL_ID ?? "gemini-2.5-flash").trim(),
      protocol: normalizeAnalysisProtocol(
        process.env.ANALYSIS_PROTOCOL,
        "openai-chat",
      ),
      baseUrlOverride: (process.env.ANALYSIS_BASE_URL ?? "").trim() || undefined,
      apiKeyOverride: (process.env.ANALYSIS_API_KEY ?? "").trim() || undefined,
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

  const savedAnalysis = saved.analysisModel;
  const defAnalysis = envDefaults.analysisModel;

  return {
    baseUrl: saved.baseUrl?.trim() || envDefaults.baseUrl,
    apiKey: saved.apiKey?.trim() || envDefaults.apiKey,
    defaultModel: saved.defaultModel === "gpt" ? "gpt" : "gemini",
    models: {
      gemini: pickModel("gemini"),
      gpt: pickModel("gpt"),
    },
    analysisModel: {
      modelId: savedAnalysis?.modelId?.trim() || defAnalysis.modelId,
      protocol: normalizeAnalysisProtocol(
        savedAnalysis?.protocol,
        defAnalysis.protocol,
      ),
      baseUrlOverride:
        savedAnalysis?.baseUrlOverride !== undefined
          ? savedAnalysis.baseUrlOverride.trim() || undefined
          : defAnalysis.baseUrlOverride,
      apiKeyOverride:
        savedAnalysis?.apiKeyOverride !== undefined
          ? savedAnalysis.apiKeyOverride.trim() || undefined
          : defAnalysis.apiKeyOverride,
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
    analysisModel: {
      modelId: settings.analysisModel.modelId,
      protocol: settings.analysisModel.protocol,
      baseUrlOverride: settings.analysisModel.baseUrlOverride ?? "",
      hasApiKeyOverride: Boolean(settings.analysisModel.apiKeyOverride),
      apiKeyOverrideMasked: maskSecret(
        settings.analysisModel.apiKeyOverride ?? "",
      ),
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
  analysisModel?: {
    modelId?: string;
    protocol?: AnalysisProtocol;
    baseUrlOverride?: string;
    apiKeyOverride?: string;
    clearApiKeyOverride?: boolean;
  };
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

  const curAnalysis = existing.analysisModel;
  const incAnalysis = patch.analysisModel;
  const nextAnalysisKey = incAnalysis
    ? resolveSecret(
        curAnalysis.apiKeyOverride,
        incAnalysis.apiKeyOverride,
        incAnalysis.clearApiKeyOverride,
      )
    : curAnalysis.apiKeyOverride;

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
    analysisModel: incAnalysis
      ? {
          modelId: incAnalysis.modelId?.trim() || curAnalysis.modelId,
          protocol: normalizeAnalysisProtocol(
            incAnalysis.protocol,
            curAnalysis.protocol,
          ),
          baseUrlOverride:
            incAnalysis.baseUrlOverride !== undefined
              ? incAnalysis.baseUrlOverride.trim() || undefined
              : curAnalysis.baseUrlOverride,
          apiKeyOverride: nextAnalysisKey || undefined,
        }
      : curAnalysis,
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

export function collectProjectFilePaths(project: ProjectState): string[] {
  const paths: string[] = [];
  if (project.floorPlan?.path) paths.push(project.floorPlan.path);
  for (const ref of project.references) {
    if (ref.path) paths.push(ref.path);
  }
  for (const vp of project.viewpoints) {
    if (vp.sitePhotoPath) paths.push(vp.sitePhotoPath);
  }
  for (const r of [...project.overviewRenders, ...project.viewpointRenders]) {
    if (r.imagePath) paths.push(r.imagePath);
    if (r.annotatedPlanPath) paths.push(r.annotatedPlanPath);
    if (r.markupImagePath) paths.push(r.markupImagePath);
    if (r.masterOverviewPath) paths.push(r.masterOverviewPath);
    if (r.sitePhotoPath) paths.push(r.sitePhotoPath);
    if (r.extraRefPaths) paths.push(...r.extraRefPaths);
  }
  return paths;
}

/**
 * Deletes an uploaded/generated file only if no project scheme references it.
 * Ensures deleting an image in a cloned scheme never breaks sibling schemes.
 */
export async function deleteImageFileIfUnreferenced(
  relPath: string | undefined | null,
): Promise<void> {
  if (!relPath) return;
  const normalizedTarget = relPath.replaceAll("\\", "/").replace(/^\/+/, "");
  const index = await readProjectsIndex();
  for (const entry of index.projects) {
    try {
      const proj = await getProjectById(entry.id);
      const refs = collectProjectFilePaths(proj);
      if (
        refs.some(
          (p) => p.replaceAll("\\", "/").replace(/^\/+/, "") === normalizedTarget,
        )
      ) {
        return;
      }
    } catch {
      // Be conservative: avoid deleting on read error
      return;
    }
  }
  await deleteImageFile(normalizedTarget);
}

export function getFileUrl(relPath: string | undefined | null): string {
  if (!relPath) return "";
  return `/api/files/${relPath.replaceAll("\\", "/").replace(/^\/+/, "")}`;
}
