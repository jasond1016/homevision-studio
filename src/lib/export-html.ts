import { readImageFile } from "./storage";
import type { ProjectState } from "./types";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

export function renderSimpleMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let inList = false;
  let listTag: "ul" | "ol" = "ul";

  const closeList = () => {
    if (inList) {
      html.push(`</${listTag}>`);
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeList();
      html.push("<hr />");
      continue;
    }
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      closeList();
      const level = Math.min(4, Math.max(2, hMatch[1].length));
      html.push(`<h${level}>${formatInlineMarkdown(hMatch[2])}</h${level}>`);
      continue;
    }
    const checkMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(trimmed);
    if (checkMatch) {
      if (!inList || listTag !== "ul") {
        closeList();
        listTag = "ul";
        html.push('<ul class="checklist">');
        inList = true;
      }
      const checked = checkMatch[1].toLowerCase() === "x";
      html.push(
        `<li><span class="cb">${checked ? "☑" : "☐"}</span> ${formatInlineMarkdown(checkMatch[2])}</li>`,
      );
      continue;
    }
    const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      if (!inList || listTag !== "ul") {
        closeList();
        listTag = "ul";
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      if (!inList || listTag !== "ol") {
        closeList();
        listTag = "ol";
        html.push("<ol>");
        inList = true;
      }
      html.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }
    closeList();
    html.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
  }
  closeList();
  return html.join("\n");
}

async function toDataUri(relPath: string | undefined | null): Promise<string> {
  if (!relPath) return "";
  try {
    const { buffer, mimeType } = await readImageFile(relPath);
    return `data:${mimeType};base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
}

export async function buildStandaloneDossierHtml(
  project: ProjectState,
): Promise<string> {
  const floorPlanUri = await toDataUri(project.floorPlan?.path);
  const masterOverview = project.masterOverviewRenderId
    ? project.overviewRenders.find((r) => r.id === project.masterOverviewRenderId)
    : undefined;
  const masterUri = await toDataUri(masterOverview?.imagePath);

  const roomCards: string[] = [];
  for (let i = 0; i < project.viewpoints.length; i++) {
    const vp = project.viewpoints[i];
    const finalRender = vp.finalRenderId
      ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
      : undefined;
    const renderUri = await toDataUri(finalRender?.imagePath);
    roomCards.push(`
      <article class="room-card">
        ${
          renderUri
            ? `<img src="${renderUri}" alt="${escapeHtml(vp.label)}" class="room-img" />`
            : `<div class="room-empty">暂未标星定稿</div>`
        }
        <div class="room-meta">
          <div class="room-head">
            <h3>${i + 1}. ${escapeHtml(vp.label)} <span class="badge">${escapeHtml(vp.roomType)}</span></h3>
            ${finalRender ? `<span class="gold-pill">已定稿</span>` : `<span class="muted-pill">待定稿</span>`}
          </div>
          ${vp.dimensions ? `<p class="sub">尺寸：${escapeHtml(vp.dimensions)}</p>` : ""}
          ${vp.notes ? `<p class="sub">视角说明：${escapeHtml(vp.notes)}</p>` : ""}
          ${
            finalRender?.userInstruction
              ? `<p class="note"><strong>设计要求：</strong>${escapeHtml(finalRender.userInstruction)}</p>`
              : ""
          }
        </div>
      </article>
    `);
  }

  const pinsHtml = project.viewpoints
    .map(
      (vp, idx) =>
        `<span class="pin ${vp.finalRenderId ? "pin-gold" : ""}" style="left:${(vp.x * 100).toFixed(2)}%;top:${(vp.y * 100).toFixed(2)}%">${idx + 1}</span>`,
    )
    .join("");

  const briefHtml = project.designBrief?.content
    ? `
      <section class="card brief-card">
        <div class="section-head">
          <h2>AI 落地深化 &amp; 尺寸避坑交底书</h2>
          <span class="sub">生成时间：${escapeHtml(new Date(project.designBrief.generatedAt).toLocaleString("zh-CN"))} · ${escapeHtml(project.designBrief.modelId)}</span>
        </div>
        <div class="md-body">
          ${renderSimpleMarkdownToHtml(project.designBrief.content)}
        </div>
      </section>
    `
    : "";

  const stylePills = project.styleDna.styles
    .map((s) => `<span class="pill">${escapeHtml(s)}</span>`)
    .join("");
  const exclusionPills = project.styleDna.exclusions
    .map((ex) => `<span class="pill pill-red">避坑：${escapeHtml(ex)}</span>`)
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(project.name)} · 装修视觉与施工交底包</title>
  <style>
    :root { --canvas:#f7f5f2; --surface:#fff; --ink:#1f1d1a; --muted:#6e675f; --border:#e5dfd7; --accent:#b86b4b; --accent-soft:#f5ebe6; --gold:#b3872e; --gold-soft:#fbf4e3; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 32px 20px; background: var(--canvas); color: var(--ink); font-family: "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif; line-height: 1.6; }
    .wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 24px; }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    h3 { margin: 0; font-size: 15px; }
    p { margin: 0; }
    .sub { font-size: 12px; color: var(--muted); }
    .header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .pill { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--accent-soft); color: var(--accent); }
    .pill-red { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; font-weight: 500; }
    .dna-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 16px; }
    .dna-item { background: var(--canvas); border-radius: 12px; padding: 12px 14px; font-size: 13px; }
    .dna-item span { display: block; font-size: 11px; color: var(--muted); margin-bottom: 4px; }
    .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; }
    .plan-wrap { position: relative; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: #fff; }
    .plan-wrap img, .overview-img { display: block; width: 100%; height: auto; }
    .pin { position: absolute; width: 24px; height: 24px; border-radius: 999px; background: var(--ink); color: #fff; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; transform: translate(-50%, -50%); border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.28); }
    .pin-gold { background: var(--gold); }
    .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; }
    .room-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; overflow: hidden; break-inside: avoid; }
    .room-img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; }
    .room-empty { aspect-ratio: 16 / 10; display: flex; align-items: center; justify-content: center; background: var(--canvas); color: var(--muted); font-size: 13px; }
    .room-meta { padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
    .room-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .badge { font-size: 11px; font-weight: 500; color: var(--muted); background: var(--canvas); padding: 2px 8px; border-radius: 6px; margin-left: 6px; }
    .gold-pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--gold-soft); color: var(--gold); font-weight: 600; white-space: nowrap; }
    .muted-pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--canvas); color: var(--muted); white-space: nowrap; }
    .note { font-size: 12.5px; color: var(--ink); background: var(--canvas); border-radius: 8px; padding: 8px 10px; margin-top: 4px; }
    .section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 16px; }
    .md-body h2 { font-size: 16px; margin: 18px 0 8px; color: var(--accent); }
    .md-body h3 { font-size: 14px; margin: 12px 0 6px; }
    .md-body p { font-size: 13.5px; margin: 6px 0; }
    .md-body ul, .md-body ol { margin: 6px 0 12px 20px; padding: 0; font-size: 13.5px; }
    .md-body ul.checklist { list-style: none; margin-left: 4px; }
    .md-body li { margin: 5px 0; }
    .md-body code { background: var(--canvas); padding: 1px 5px; border-radius: 4px; font-size: 12px; }
    .md-body hr { border: 0; border-top: 1px solid var(--border); margin: 14px 0; }
    .cb { margin-right: 6px; font-size: 14px; }
    @media print { body { background: #fff; padding: 0; } .card { border-color: #d6d0c7; } }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="card header">
      <div>
        <h1>${escapeHtml(project.name)}</h1>
        <p class="sub" style="margin-top:4px">栖境 · HomeVision 装修视觉与施工交底包 · 导出时间：${escapeHtml(new Date().toLocaleString("zh-CN"))}</p>
      </div>
      <div class="sub">共 ${project.viewpoints.length} 个机位 · 已定稿 ${project.viewpoints.filter((v) => v.finalRenderId).length} 个</div>
    </header>

    <section class="card">
      <h2>全屋风格基因</h2>
      <div class="pills">${stylePills}${exclusionPills}</div>
      <div class="dna-grid">
        <div class="dna-item"><span>地面通铺</span>${escapeHtml(project.styleDna.flooring || "—")}</div>
        <div class="dna-item"><span>墙面与柜体</span>${escapeHtml(project.styleDna.wallsAndCabinets || "—")}</div>
        <div class="dna-item"><span>灯光与吊顶</span>${escapeHtml(project.styleDna.lightingPreference || "—")}</div>
      </div>
      ${project.styleDna.notes ? `<p class="sub" style="margin-top:12px">补充说明：${escapeHtml(project.styleDna.notes)}</p>` : ""}
    </section>

    <section class="two-col">
      <div class="card">
        <h2>户型结构与机位编号</h2>
        ${
          floorPlanUri
            ? `<div class="plan-wrap"><img src="${floorPlanUri}" alt="户型结构图" />${pinsHtml}</div>`
            : `<p class="sub">暂未上传户型图</p>`
        }
      </div>
      <div class="card">
        <h2>全屋 3D 鸟瞰视觉锚点</h2>
        ${
          masterUri
            ? `<div class="plan-wrap"><img src="${masterUri}" alt="全屋 3D 鸟瞰锚点" class="overview-img" /></div>`
            : `<p class="sub">暂未选定 3D 鸟瞰锚点</p>`
        }
      </div>
    </section>

    <section>
      <h2 style="margin-bottom:14px">各空间定稿视觉总览</h2>
      <div class="room-grid">${roomCards.join("\n")}</div>
    </section>

    ${briefHtml}
  </div>
</body>
</html>`;
}
