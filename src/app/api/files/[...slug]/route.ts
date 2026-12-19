import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { extToMimeType, resolveSafeFilePath } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  try {
    const { slug } = await context.params;
    const relPath = slug.join("/");
    const safePath = resolveSafeFilePath(relPath);
    if (!safePath) {
      return NextResponse.json({ error: "非法路径" }, { status: 403 });
    }

    const buffer = await fs.readFile(safePath);
    const mimeType = extToMimeType(safePath);

    const headers: Record<string, string> = {
      "Content-Type": mimeType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    };
    if (mimeType === "image/svg+xml") {
      headers["Content-Security-Policy"] =
        "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers,
    });
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return NextResponse.json({ error: "文件不存在" }, { status: 404 });
    }
    console.error("GET /api/files error:", err);
    return NextResponse.json({ error: "读取文件失败" }, { status: 500 });
  }
}
