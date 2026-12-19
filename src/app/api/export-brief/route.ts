import { NextResponse } from "next/server";
import { buildStandaloneDossierHtml } from "@/lib/export-html";
import { getProject } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET() {
  try {
    const project = await getProject();
    const html = await buildStandaloneDossierHtml(project);
    const safeName =
      project.name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "homevision-brief";
    const asciiFallback = "homevision-design-brief.html";
    const utf8Name = encodeURIComponent(`${safeName}_交底包.html`);

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Name}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/export-brief error:", err);
    return NextResponse.json({ error: "导出交底包失败" }, { status: 500 });
  }
}
