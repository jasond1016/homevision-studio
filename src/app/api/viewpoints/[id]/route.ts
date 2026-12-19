import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteImageFileIfUnreferenced, updateProject } from "@/lib/storage";

export const runtime = "nodejs";

const patchViewpointSchema = z.object({
  label: z.string().min(1).max(60).optional(),
  roomType: z.string().min(1).max(30).optional(),
  x: z.number().min(0.02).max(0.98).optional(),
  y: z.number().min(0.02).max(0.98).optional(),
  angle: z.number().optional(),
  dimensions: z.string().max(80).optional(),
  notes: z.string().max(500).optional(),
  finalRenderId: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchViewpointSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "机位更新参数无效", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }

    let found = false;
    const project = await updateProject((draft) => {
      const vp = draft.viewpoints.find((item) => item.id === id);
      if (!vp) return;
      found = true;
      if (parsed.data.label !== undefined) vp.label = parsed.data.label.trim();
      if (parsed.data.roomType !== undefined)
        vp.roomType = parsed.data.roomType.trim();
      if (parsed.data.x !== undefined) vp.x = parsed.data.x;
      if (parsed.data.y !== undefined) vp.y = parsed.data.y;
      if (parsed.data.angle !== undefined) {
        vp.angle = Math.round(((parsed.data.angle % 360) + 360) % 360);
      }
      if (parsed.data.dimensions !== undefined)
        vp.dimensions = parsed.data.dimensions.trim();
      if (parsed.data.notes !== undefined) vp.notes = parsed.data.notes.trim();
      if (parsed.data.finalRenderId !== undefined) {
        const targetRenderId = parsed.data.finalRenderId;
        if (targetRenderId === null) {
          vp.finalRenderId = undefined;
        } else if (
          draft.viewpointRenders.some(
            (r) => r.id === targetRenderId && r.viewpointId === id,
          )
        ) {
          vp.finalRenderId = targetRenderId;
        }
      }
    });

    if (!found) {
      return NextResponse.json({ error: "未找到对应机位" }, { status: 404 });
    }
    return NextResponse.json(project);
  } catch (err) {
    console.error("PATCH /api/viewpoints/[id] error:", err);
    return NextResponse.json({ error: "更新机位失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const filesToDelete: string[] = [];

    const project = await updateProject((draft) => {
      const target = draft.viewpoints.find((item) => item.id === id);
      if (target?.sitePhotoPath) {
        filesToDelete.push(target.sitePhotoPath);
      }
      draft.viewpoints = draft.viewpoints.filter((item) => item.id !== id);
      const remaining = [];
      for (const render of draft.viewpointRenders) {
        if (render.viewpointId === id) {
          filesToDelete.push(render.imagePath);
          if (render.annotatedPlanPath) {
            filesToDelete.push(render.annotatedPlanPath);
          }
          if (render.markupImagePath) {
            filesToDelete.push(render.markupImagePath);
          }
          if (render.extraRefPaths) {
            filesToDelete.push(...render.extraRefPaths);
          }
        } else {
          remaining.push(render);
        }
      }
      draft.viewpointRenders = remaining;
    });

    await Promise.all(
      [...new Set(filesToDelete)].map((f) => deleteImageFileIfUnreferenced(f)),
    );
    return NextResponse.json(project);
  } catch (err) {
    console.error("DELETE /api/viewpoints/[id] error:", err);
    return NextResponse.json({ error: "删除机位失败" }, { status: 500 });
  }
}
