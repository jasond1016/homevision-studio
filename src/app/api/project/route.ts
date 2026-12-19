import { NextResponse } from "next/server";
import { z } from "zod";
import { getProject, updateProject } from "@/lib/storage";

export const runtime = "nodejs";

const styleDnaSchema = z.object({
  styles: z.array(z.string()).max(12),
  flooring: z.string().max(400),
  wallsAndCabinets: z.string().max(400),
  lightingPreference: z.string().max(400),
  exclusions: z.array(z.string()).max(20),
  notes: z.string().max(1000),
});

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  styleDna: styleDnaSchema.optional(),
  masterOverviewRenderId: z.string().nullable().optional(),
  designBrief: z
    .object({
      content: z.string().max(40000),
    })
    .nullable()
    .optional(),
});

export async function GET() {
  try {
    const project = await getProject();
    return NextResponse.json(project);
  } catch (err) {
    console.error("GET /api/project error:", err);
    return NextResponse.json(
      { error: "读取项目数据失败" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "请求参数格式不正确", detail: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const updated = await updateProject((draft) => {
      if (parsed.data.name !== undefined) {
        draft.name = parsed.data.name.trim();
      }
      if (parsed.data.styleDna !== undefined) {
        draft.styleDna = parsed.data.styleDna;
      }
      if (parsed.data.masterOverviewRenderId !== undefined) {
        const targetId = parsed.data.masterOverviewRenderId;
        if (
          targetId === null ||
          draft.overviewRenders.some((r) => r.id === targetId)
        ) {
          draft.masterOverviewRenderId = targetId;
        }
      }
      if (parsed.data.designBrief !== undefined) {
        if (parsed.data.designBrief === null) {
          draft.designBrief = null;
        } else {
          draft.designBrief = {
            content: parsed.data.designBrief.content,
            modelId: draft.designBrief?.modelId || "手动编辑",
            generatedAt: new Date().toISOString(),
          };
        }
      }
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PATCH /api/project error:", err);
    return NextResponse.json(
      { error: "保存项目数据失败" },
      { status: 500 },
    );
  }
}
