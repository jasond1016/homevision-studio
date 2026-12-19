import { NextResponse } from "next/server";
import { z } from "zod";
import { switchProject } from "@/lib/storage";

export const runtime = "nodejs";

const switchSchema = z.object({
  id: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "缺少方案 ID" }, { status: 400 });
    }
    const result = await switchProject(parsed.data.id);
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/projects/switch error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "切换方案失败" },
      { status: 400 },
    );
  }
}
