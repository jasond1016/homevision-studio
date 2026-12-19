import { NextResponse } from "next/server";
import { deleteProject } from "@/lib/storage";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await deleteProject(id);
    return NextResponse.json(result);
  } catch (err) {
    console.error("DELETE /api/projects/[id] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "删除方案失败" },
      { status: 400 },
    );
  }
}
