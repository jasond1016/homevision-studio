import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  deleteImageFileIfUnreferenced,
  saveImageBuffer,
  updateProject,
} from "@/lib/storage";

export const runtime = "nodejs";

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const note = String(formData.get("note") ?? "").trim().slice(0, 200);

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请选择要上传的参考图" }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: "仅支持 PNG / JPG / WebP 格式的参考图" },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "单张参考图不能超过 15MB" },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const savedPath = await saveImageBuffer("references", buffer, file.type);
    const refId = crypto.randomUUID();

    const updated = await updateProject((draft) => {
      draft.references.unshift({
        id: refId,
        path: savedPath,
        originalName: file.name || "参考图",
        note,
        createdAt: new Date().toISOString(),
      });
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("POST /api/references error:", err);
    return NextResponse.json({ error: "上传参考图失败" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "缺少参考图 id" }, { status: 400 });
    }

    let removedPath: string | undefined;
    const updated = await updateProject((draft) => {
      const target = draft.references.find((r) => r.id === id);
      removedPath = target?.path;
      draft.references = draft.references.filter((r) => r.id !== id);
    });
    await deleteImageFileIfUnreferenced(removedPath);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("DELETE /api/references error:", err);
    return NextResponse.json({ error: "删除参考图失败" }, { status: 500 });
  }
}
