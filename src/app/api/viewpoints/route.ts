import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { updateProject } from "@/lib/storage";

export const runtime = "nodejs";

const createViewpointSchema = z.object({
  label: z.string().min(1).max(60),
  roomType: z.string().min(1).max(30),
  x: z.number().min(0.02).max(0.98),
  y: z.number().min(0.02).max(0.98),
  angle: z.number().default(0),
  dimensions: z.string().max(80).default(""),
  notes: z.string().max(500).default(""),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createViewpointSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "机位参数无效", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const id = crypto.randomUUID();
    const normalizedAngle = ((parsed.data.angle % 360) + 360) % 360;

    const project = await updateProject((draft) => {
      draft.viewpoints.push({
        id,
        label: parsed.data.label.trim(),
        roomType: parsed.data.roomType.trim(),
        x: parsed.data.x,
        y: parsed.data.y,
        angle: Math.round(normalizedAngle),
        dimensions: parsed.data.dimensions.trim(),
        notes: parsed.data.notes.trim(),
        createdAt: new Date().toISOString(),
      });
    });

    const viewpoint = project.viewpoints.find((v) => v.id === id);
    return NextResponse.json({ viewpoint, project });
  } catch (err) {
    console.error("POST /api/viewpoints error:", err);
    return NextResponse.json({ error: "创建机位失败" }, { status: 500 });
  }
}
