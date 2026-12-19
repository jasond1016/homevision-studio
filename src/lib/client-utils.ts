import type { LightingMood, ModelKey, RenderItem } from "./types";

export function fileUrl(relPath: string | undefined | null): string {
  if (!relPath) return "";
  return `/api/files/${relPath.replaceAll("\\", "/").replace(/^\/+/, "")}`;
}

export function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

export function modelShortName(key: ModelKey): string {
  return key === "gemini" ? "Nano Banana 3" : "GPT-Image-2.6 Flare";
}

export function lightingLabel(mood: LightingMood): string {
  switch (mood) {
    case "warm-night":
      return "温馨夜灯";
    case "soft-overcast":
      return "柔和阴天";
    case "daylight":
    default:
      return "自然日光";
  }
}

export function buildVersionMap(renders: RenderItem[]): Map<string, string> {
  const ordered = [...renders].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const map = new Map<string, string>();
  ordered.forEach((item, index) => {
    map.set(item.id, `v${index + 1}`);
  });
  return map;
}

export function triggerDownload(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function readImageDimensions(
  file: File,
): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || undefined, height: img.naturalHeight || undefined });
      URL.revokeObjectURL(objectUrl);
    };
    img.onerror = () => {
      resolve({});
      URL.revokeObjectURL(objectUrl);
    };
    img.src = objectUrl;
  });
}

export interface ApiErrorPayload {
  error?: string;
  detail?: string;
  rawSnippet?: string;
  suggestion?: string;
  sentPrompt?: string;
}
