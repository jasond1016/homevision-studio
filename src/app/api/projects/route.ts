import { NextResponse } from "next/server";
import { z } from "zod";
import { createProject, listProjects } from "@/lib/storage";

export const runtime = "nodejs";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  cloneFromActive: z.boolean().optional(),
});

export async function GET() {
  try {
    const data = await listProjects();
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/projects error:", err);
    return NextResponse.json({ error: "读取方案列表失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "方案名称无效", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const result = await createProject(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/projects error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "创建方案失败" },
      { status: 500 },
    );
  }
}
