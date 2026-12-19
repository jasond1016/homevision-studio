import { NextResponse } from "next/server";
import { deleteImageFile, updateProject } from "@/lib/storage";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const filesToDelete: string[] = [];

    const project = await updateProject((draft) => {
      const ov = draft.overviewRenders.find((r) => r.id === id);
      if (ov) {
        filesToDelete.push(ov.imagePath);
        if (ov.annotatedPlanPath) filesToDelete.push(ov.annotatedPlanPath);
        draft.overviewRenders = draft.overviewRenders.filter((r) => r.id !== id);
        if (draft.masterOverviewRenderId === id) {
          draft.masterOverviewRenderId = draft.overviewRenders[0]?.id ?? null;
        }
      }

      const vpRender = draft.viewpointRenders.find((r) => r.id === id);
      if (vpRender) {
        filesToDelete.push(vpRender.imagePath);
        if (vpRender.annotatedPlanPath)
          filesToDelete.push(vpRender.annotatedPlanPath);
        draft.viewpointRenders = draft.viewpointRenders.filter((r) => r.id !== id);
        for (const vp of draft.viewpoints) {
          if (vp.finalRenderId === id) {
            vp.finalRenderId = undefined;
          }
        }
      }
    });

    await Promise.all(filesToDelete.map((f) => deleteImageFile(f)));
    return NextResponse.json(project);
  } catch (err) {
    console.error("DELETE /api/renders/[id] error:", err);
    return NextResponse.json({ error: "删除效果图失败" }, { status: 500 });
  }
}
