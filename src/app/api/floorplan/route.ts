import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  deleteImageFileIfUnreferenced,
  getProject,
  saveImageBuffer,
  updateProject,
} from "@/lib/storage";

export const runtime = "nodejs";

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/svg+xml",
]);

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    const previous = await getProject();
    const oldPath = previous.floorPlan?.path;

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { useSample?: boolean };
      if (!body.useSample) {
        return NextResponse.json({ error: "不支持的请求内容" }, { status: 400 });
      }
      const sampleFile = path.join(process.cwd(), "public", "sample-floorplan.svg");
      const buffer = await fs.readFile(sampleFile);
      const savedPath = await saveImageBuffer("floorplans", buffer, "image/svg+xml");

      const updated = await updateProject((draft) => {
        draft.floorPlan = {
          path: savedPath,
          originalName: "示例户型_原始结构图_115㎡.svg",
          width: 1200,
          height: 840,
          isSample: true,
          uploadedAt: new Date().toISOString(),
        };
      });
      await deleteImageFileIfUnreferenced(oldPath);
      return NextResponse.json(updated);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请上传户型图文件" }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: "仅支持 PNG / JPG / WebP / SVG 格式的图片" },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "图片体积不能超过 20MB" },
        { status: 400 },
      );
    }

    const widthRaw = Number(formData.get("width"));
    const heightRaw = Number(formData.get("height"));
    const arrayBuffer = await file.arrayBuffer();
    const savedPath = await saveImageBuffer(
      "floorplans",
      Buffer.from(arrayBuffer),
      file.type,
    );

    const updated = await updateProject((draft) => {
      draft.floorPlan = {
        path: savedPath,
        originalName: file.name || "户型结构图",
        width: Number.isFinite(widthRaw) && widthRaw > 0 ? widthRaw : undefined,
        height: Number.isFinite(heightRaw) && heightRaw > 0 ? heightRaw : undefined,
        isSample: false,
        uploadedAt: new Date().toISOString(),
      };
    });
    await deleteImageFileIfUnreferenced(oldPath);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("POST /api/floorplan error:", err);
    return NextResponse.json(
      { error: "保存户型结构图失败" },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  try {
    const previous = await getProject();
    const oldPath = previous.floorPlan?.path;
    const updated = await updateProject((draft) => {
      draft.floorPlan = null;
    });
    await deleteImageFileIfUnreferenced(oldPath);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("DELETE /api/floorplan error:", err);
    return NextResponse.json(
      { error: "移除户型结构图失败" },
      { status: 500 },
    );
  }
}
