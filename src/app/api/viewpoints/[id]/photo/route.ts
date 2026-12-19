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

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请选择毛坯实拍图" }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: "仅支持 PNG / JPG / WebP 格式的照片" },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "照片体积不能超过 15MB" },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const savedPath = await saveImageBuffer("photos", buffer, file.type);

    let found = false;
    let oldPath: string | undefined;
    const project = await updateProject((draft) => {
      const vp = draft.viewpoints.find((item) => item.id === id);
      if (!vp) return;
      found = true;
      oldPath = vp.sitePhotoPath;
      vp.sitePhotoPath = savedPath;
    });

    if (!found) {
      await deleteImageFileIfUnreferenced(savedPath);
      return NextResponse.json({ error: "未找到对应机位" }, { status: 404 });
    }
    await deleteImageFileIfUnreferenced(oldPath);
    return NextResponse.json(project);
  } catch (err) {
    console.error("POST /api/viewpoints/[id]/photo error:", err);
    return NextResponse.json({ error: "上传实拍图失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    let oldPath: string | undefined;
    const project = await updateProject((draft) => {
      const vp = draft.viewpoints.find((item) => item.id === id);
      if (!vp) return;
      oldPath = vp.sitePhotoPath;
      vp.sitePhotoPath = undefined;
    });
    await deleteImageFileIfUnreferenced(oldPath);
    return NextResponse.json(project);
  } catch (err) {
    console.error("DELETE /api/viewpoints/[id]/photo error:", err);
    return NextResponse.json({ error: "移除实拍图失败" }, { status: 500 });
  }
}
