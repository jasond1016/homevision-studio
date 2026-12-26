import sharp from "sharp";
import type { InputImage } from "./ai-provider";

export interface CompressReferenceOptions {
  maxEdge?: number;
  quality?: number;
  skipIfUnderBytes?: number;
}

const DEFAULT_MAX_EDGE = 1280;
const DEFAULT_JPEG_QUALITY = 84;
const DEFAULT_SKIP_UNDER_BYTES = 220 * 1024;

function replaceExtWithJpg(fileName: string): string {
  const trimmed = fileName.trim() || "reference.jpg";
  if (/\.[a-z0-9]+$/i.test(trimmed)) {
    return trimmed.replace(/\.[a-z0-9]+$/i, ".jpg");
  }
  return `${trimmed}.jpg`;
}

/**
 * Compresses reference images in-memory before sending them to AI relays.
 * Never mutates files stored on disk, skips SVGs and already-compact images,
 * and falls back to the original image on any decoding/encoding error.
 */
export async function compressReferenceImage(
  input: InputImage,
  options: CompressReferenceOptions = {},
): Promise<InputImage> {
  if (
    input.buffer.length === 0 ||
    input.mimeType.toLowerCase().includes("svg")
  ) {
    return input;
  }

  const maxEdge = options.maxEdge ?? DEFAULT_MAX_EDGE;
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  const skipIfUnderBytes =
    options.skipIfUnderBytes ?? DEFAULT_SKIP_UNDER_BYTES;

  try {
    const metadata = await sharp(input.buffer).metadata();
    const maxDim = Math.max(metadata.width ?? 0, metadata.height ?? 0);
    const needsRotate = Boolean(
      metadata.orientation && metadata.orientation > 1,
    );
    const needsResize = maxDim > maxEdge;

    if (
      !needsResize &&
      !needsRotate &&
      input.buffer.length <= skipIfUnderBytes &&
      (metadata.format === "jpeg" ||
        metadata.format === "png" ||
        metadata.format === "webp")
    ) {
      return input;
    }

    const compressed = await sharp(input.buffer)
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();

    if (!needsResize && !needsRotate && compressed.length >= input.buffer.length) {
      return input;
    }

    return {
      buffer: compressed,
      mimeType: "image/jpeg",
      fileName: replaceExtWithJpg(input.fileName),
    };
  } catch (err) {
    console.warn("参考图轻量压缩失败，回退原图:", input.fileName, err);
    return input;
  }
}
