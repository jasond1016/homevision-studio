"use client";

import {
  Anchor,
  Camera,
  Check,
  Copy,
  Printer,
  Star,
} from "lucide-react";
import { useState } from "react";
import { fileUrl, modelShortName } from "@/lib/client-utils";
import type { ProjectState } from "@/lib/types";

interface SummaryBoardProps {
  project: ProjectState;
  onSelectViewpointAndJump: (viewpointId: string) => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

export function SummaryBoard({
  project,
  onSelectViewpointAndJump,
  onToast,
}: SummaryBoardProps) {
  const [copied, setCopied] = useState(false);

  const masterOverview = project.masterOverviewRenderId
    ? project.overviewRenders.find((r) => r.id === project.masterOverviewRenderId)
    : undefined;

  const finalizedCount = project.viewpoints.filter((vp) => vp.finalRenderId).length;

  function buildMarkdownBrief(): string {
    const lines: string[] = [
      `# ${project.name} — 装修风格沟通需求书`,
      "",
      `- 更新时间：${new Date(project.updatedAt).toLocaleString("zh-CN")}`,
      `- 已定稿视角：${finalizedCount} / ${project.viewpoints.length}`,
      "",
      "## 一、全屋风格基因",
      `- 主风格：${project.styleDna.styles.join(" + ") || "待补充"}`,
      `- 地面通铺：${project.styleDna.flooring || "待补充"}`,
      `- 墙面与柜体：${project.styleDna.wallsAndCabinets || "待补充"}`,
      `- 灯光与吊顶：${project.styleDna.lightingPreference || "待补充"}`,
      `- 明确避坑项：${project.styleDna.exclusions.join("、") || "无"}`,
      `- 个人补充说明：${project.styleDna.notes || "无"}`,
      "",
      "## 二、各空间视角定稿清单",
    ];

    if (project.viewpoints.length === 0) {
      lines.push("- 暂未添加机位视角");
    } else {
      project.viewpoints.forEach((vp, idx) => {
        const render = vp.finalRenderId
          ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
          : undefined;
        lines.push(`### ${idx + 1}. ${vp.label}（${vp.roomType}）`);
        if (vp.dimensions) lines.push(`- 尺寸：${vp.dimensions}`);
        if (vp.notes) lines.push(`- 视角说明：${vp.notes}`);
        if (render) {
          lines.push(`- 状态：已定稿（${modelShortName(render.modelKey)}）`);
          if (render.userInstruction) {
            lines.push(`- 关键要求：${render.userInstruction}`);
          }
        } else {
          lines.push("- 状态：待定稿");
        }
        lines.push("");
      });
    }
    return lines.join("\n");
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(buildMarkdownBrief());
      setCopied(true);
      onToast("已复制 Markdown 需求书，可直接粘贴发给设计师或家人", "ok");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("复制失败，请检查浏览器剪贴板权限", "err");
    }
  }

  return (
    <div className="print-reset space-y-6">
      {/* Header banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            {project.name}
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            全屋视觉一致性看板 · 已定稿 {finalizedCount} /{" "}
            {project.viewpoints.length} 个视角
            {masterOverview ? " · 已选定全屋 3D 鸟瞰锚点" : ""}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-600" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copied ? "已复制需求书" : "复制需求书 Markdown"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent)]"
          >
            <Printer className="size-3.5" />
            打印 / 导出 PDF
          </button>
        </div>
      </section>

      {/* Style DNA summary */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-[var(--ink)]">全屋风格基因</h3>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {project.styleDna.styles.map((s) => (
            <span
              key={s}
              className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]"
            >
              {s}
            </span>
          ))}
          {project.styleDna.exclusions.map((ex) => (
            <span
              key={ex}
              className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-700"
            >
              避坑：{ex}
            </span>
          ))}
        </div>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--canvas)] p-3">
            <dt className="text-[11px] text-[var(--ink-muted)]">地面通铺</dt>
            <dd className="mt-1 font-medium text-[var(--ink)]">
              {project.styleDna.flooring || "—"}
            </dd>
          </div>
          <div className="rounded-xl bg-[var(--canvas)] p-3">
            <dt className="text-[11px] text-[var(--ink-muted)]">墙面与柜体</dt>
            <dd className="mt-1 font-medium text-[var(--ink)]">
              {project.styleDna.wallsAndCabinets || "—"}
            </dd>
          </div>
          <div className="rounded-xl bg-[var(--canvas)] p-3">
            <dt className="text-[11px] text-[var(--ink-muted)]">灯光与吊顶</dt>
            <dd className="mt-1 font-medium text-[var(--ink)]">
              {project.styleDna.lightingPreference || "—"}
            </dd>
          </div>
        </dl>
      </section>

      {/* Floor Plan + Master 3D Overview side by side */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          <div className="border-b border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)]">
            户型结构与机位编号
          </div>
          {project.floorPlan ? (
            <div className="relative bg-white p-3">
              <div className="relative">
                <img
                  src={fileUrl(project.floorPlan.path)}
                  alt="户型结构图"
                  className="h-auto w-full rounded-lg"
                />
                {project.viewpoints.map((vp, idx) => (
                  <span
                    key={vp.id}
                    style={{ left: `${vp.x * 100}%`, top: `${vp.y * 100}%` }}
                    className={`absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold shadow ${
                      vp.finalRenderId
                        ? "bg-[var(--gold)] text-white"
                        : "bg-[var(--ink)] text-white"
                    }`}
                  >
                    {idx + 1}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-[var(--ink-muted)]">
              暂未上传户型图
            </div>
          )}
        </div>

        <div className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          <div className="flex items-center gap-1.5 border-b border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)]">
            <Anchor className="size-3.5 text-[var(--gold)]" />
            全屋 3D 鸟瞰视觉锚点
          </div>
          {masterOverview ? (
            <div className="p-3">
              <img
                src={fileUrl(masterOverview.imagePath)}
                alt="全屋 3D 鸟瞰锚点"
                className="aspect-[16/10] w-full rounded-lg object-cover"
              />
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-[var(--ink-muted)]">
              暂未选定全屋 3D 鸟瞰锚点
            </div>
          )}
        </div>
      </section>

      {/* Grid of finalized rooms */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--ink)]">
          各空间定稿拼图（一眼检查全屋搭不搭）
        </h3>
        {project.viewpoints.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] py-12 text-center text-xs text-[var(--ink-muted)]">
            还没有放置机位视角，先去「平面结构 &amp; 机位」页添加客厅、主卧等机位
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {project.viewpoints.map((vp, idx) => {
              const finalRender = vp.finalRenderId
                ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
                : undefined;

              return (
                <article
                  key={vp.id}
                  onClick={() => onSelectViewpointAndJump(vp.id)}
                  className="group cursor-pointer overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs transition hover:border-[var(--accent)]"
                >
                  <div className="aspect-[16/10] bg-[var(--canvas)]">
                    {finalRender ? (
                      <img
                        src={fileUrl(finalRender.imagePath)}
                        alt={vp.label}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-1.5 text-[var(--ink-muted)]">
                        <Camera className="size-5 opacity-50" />
                        <span className="text-xs">尚未标星定稿 · 点击前往</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">
                        {idx + 1}. {vp.label}
                      </p>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        {vp.roomType}
                        {vp.dimensions ? ` · ${vp.dimensions}` : ""}
                      </p>
                    </div>
                    {finalRender ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--gold)]">
                        <Star className="size-3 fill-[var(--gold)]" />
                        已定稿
                      </span>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
