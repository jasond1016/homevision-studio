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
      const candidateSharedFiles: string[] = [];

      const ov = draft.overviewRenders.find((r) => r.id === id);
      if (ov) {
        filesToDelete.push(ov.imagePath);
        if (ov.annotatedPlanPath) candidateSharedFiles.push(ov.annotatedPlanPath);
        if (ov.extraRefPaths) candidateSharedFiles.push(...ov.extraRefPaths);
        draft.overviewRenders = draft.overviewRenders.filter((r) => r.id !== id);
        if (draft.masterOverviewRenderId === id) {
          draft.masterOverviewRenderId = draft.overviewRenders[0]?.id ?? null;
        }
      }

      const vpRender = draft.viewpointRenders.find((r) => r.id === id);
      if (vpRender) {
        filesToDelete.push(vpRender.imagePath);
        if (vpRender.annotatedPlanPath)
          candidateSharedFiles.push(vpRender.annotatedPlanPath);
        if (vpRender.extraRefPaths)
          candidateSharedFiles.push(...vpRender.extraRefPaths);
        draft.viewpointRenders = draft.viewpointRenders.filter((r) => r.id !== id);
        for (const vp of draft.viewpoints) {
          if (vp.finalRenderId === id) {
            vp.finalRenderId = undefined;
          }
        }
      }

      // Only delete annotated plan / extra ref snapshots if no remaining render references them
      if (candidateSharedFiles.length > 0) {
        const stillReferenced = new Set<string>();
        for (const r of [...draft.overviewRenders, ...draft.viewpointRenders]) {
          if (r.annotatedPlanPath) stillReferenced.add(r.annotatedPlanPath);
          if (r.extraRefPaths) {
            for (const p of r.extraRefPaths) stillReferenced.add(p);
          }
        }
        for (const f of candidateSharedFiles) {
          if (!stillReferenced.has(f)) {
            filesToDelete.push(f);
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
