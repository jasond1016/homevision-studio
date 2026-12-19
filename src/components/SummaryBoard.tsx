"use client";

import {
  Anchor,
  Camera,
  Check,
  Copy,
  FileDown,
  FileText,
  Loader2,
  Pencil,
  Printer,
  Save,
  Sparkles,
  Star,
  ZoomIn,
} from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { rasterizeImageToPng } from "@/lib/annotate-floorplan";
import { fileUrl, modelShortName } from "@/lib/client-utils";
import type {
  AnalysisProtocol,
  ProjectState,
  PublicApiSettings,
} from "@/lib/types";
import type { LightboxItem } from "./ImageLightbox";

interface SummaryBoardProps {
  project: ProjectState;
  settings: PublicApiSettings | null;
  onProjectChange: (next: ProjectState) => void;
  onSelectViewpointAndJump: (viewpointId: string) => void;
  onOpenSettings: () => void;
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[var(--ink)]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-[var(--surface-subtle)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink)]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={i}>{tok}</Fragment>;
  });
}

function MarkdownPreview({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: { text: string; checkbox?: boolean; ordered?: boolean }[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const isCheck = listItems[0].checkbox !== undefined;
    if (isOrdered) {
      blocks.push(
        <ol key={`ol-${keyBase}`} className="my-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-[var(--ink)]">
          {listItems.map((it, i) => (
            <li key={i}>{renderInline(it.text)}</li>
          ))}
        </ol>,
      );
    } else if (isCheck) {
      blocks.push(
        <ul key={`cb-${keyBase}`} className="my-2 space-y-1.5 text-xs leading-relaxed text-[var(--ink)]">
          {listItems.map((it, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-0.5 text-sm leading-none text-[var(--accent)]">
                {it.checkbox ? "☑" : "☐"}
              </span>
              <span>{renderInline(it.text)}</span>
            </li>
          ))}
        </ul>,
      );
    } else {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="my-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--ink)]">
          {listItems.map((it, i) => (
            <li key={i}>{renderInline(it.text)}</li>
          ))}
        </ul>,
      );
    }
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }
    if (/^---+$/.test(trimmed)) {
      flushList(idx);
      blocks.push(<hr key={`hr-${idx}`} className="my-3 border-[var(--border)]" />);
      return;
    }
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      flushList(idx);
      const level = hMatch[1].length;
      if (level <= 2) {
        blocks.push(
          <h4
            key={`h-${idx}`}
            className="mt-4 mb-1.5 text-sm font-semibold text-[var(--accent)] first:mt-0"
          >
            {renderInline(hMatch[2])}
          </h4>,
        );
      } else {
        blocks.push(
          <h5 key={`h-${idx}`} className="mt-3 mb-1 text-xs font-semibold text-[var(--ink)]">
            {renderInline(hMatch[2])}
          </h5>,
        );
      }
      return;
    }
    const cbMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(trimmed);
    if (cbMatch) {
      if (listItems.length > 0 && listItems[0].checkbox === undefined) flushList(idx);
      listItems.push({
        text: cbMatch[2],
        checkbox: cbMatch[1].toLowerCase() === "x",
      });
      return;
    }
    const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      if (listItems.length > 0 && (listItems[0].ordered || listItems[0].checkbox !== undefined)) {
        flushList(idx);
      }
      listItems.push({ text: ulMatch[1] });
      return;
    }
    const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ text: olMatch[1], ordered: true });
      return;
    }
    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="my-1.5 text-xs leading-relaxed text-[var(--ink)]">
        {renderInline(trimmed)}
      </p>,
    );
  });
  flushList(lines.length);
  return <div>{blocks}</div>;
}

export function SummaryBoard({
  project,
  settings,
  onProjectChange,
  onSelectViewpointAndJump,
  onOpenSettings,
  onOpenLightbox,
  onToast,
}: SummaryBoardProps) {
  const [copied, setCopied] = useState(false);
  const [analysisModelId, setAnalysisModelId] = useState(
    settings?.analysisModel.modelId || "gemini-2.5-flash",
  );
  const [analysisProtocol, setAnalysisProtocol] = useState<AnalysisProtocol>(
    settings?.analysisModel.protocol || "openai-chat",
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<{
    error?: string;
    suggestion?: string;
    rawSnippet?: string;
  } | null>(null);
  const [editingBrief, setEditingBrief] = useState(false);
  const [briefDraft, setBriefDraft] = useState("");
  const [savingBrief, setSavingBrief] = useState(false);

  useEffect(() => {
    if (settings?.analysisModel) {
      setAnalysisModelId(settings.analysisModel.modelId);
      setAnalysisProtocol(settings.analysisModel.protocol);
    }
  }, [settings?.analysisModel]);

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

    if (project.designBrief?.content) {
      lines.push("", "---", "", "# AI 落地深化 & 尺寸避坑报告", "", project.designBrief.content);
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

  async function handleAnalyzeBrief() {
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中配置中转站", "err");
      onOpenSettings();
      return;
    }
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const fd = new FormData();
      fd.append("modelId", analysisModelId.trim());
      fd.append("protocol", analysisProtocol);
      if (project.floorPlan?.path.toLowerCase().endsWith(".svg")) {
        const png = await rasterizeImageToPng(fileUrl(project.floorPlan.path));
        fd.append("floorPlanPng", png, "floorplan.png");
      }
      const res = await fetch("/api/analyze-brief", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setAnalyzeError(data);
        onToast(data.error || "生成交底报告失败", "err");
        return;
      }
      onProjectChange(data.project);
      setEditingBrief(false);
      onToast("AI 落地深化 & 尺寸避坑交底书已生成并保存", "ok");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "请求失败";
      setAnalyzeError({ error: msg });
      onToast(msg, "err");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveBriefDraft() {
    setSavingBrief(true);
    try {
      const res = await fetch("/api/project", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designBrief: { content: briefDraft } }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "保存失败", "err");
        return;
      }
      onProjectChange(data);
      setEditingBrief(false);
      onToast("交底书修改已保存", "ok");
    } finally {
      setSavingBrief(false);
    }
  }

  const finalizedLightboxItems: LightboxItem[] = project.viewpoints
    .map((vp, idx) => {
      const r = vp.finalRenderId
        ? project.viewpointRenders.find((item) => item.id === vp.finalRenderId)
        : undefined;
      if (!r) return null;
      return {
        id: r.id,
        url: fileUrl(r.imagePath),
        title: `${idx + 1}. ${vp.label}（${vp.roomType}）`,
        subtitle: `${modelShortName(r.modelKey)}${vp.dimensions ? ` · ${vp.dimensions}` : ""}`,
        downloadName: `${vp.label}_定稿.png`,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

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
            {project.designBrief ? " · 已生成 AI 交底书" : ""}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <a
            href="/api/export-brief"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 px-4 py-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition"
          >
            <FileDown className="size-3.5" />
            导出带图交底包 (.html)
          </a>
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

      {/* AI Construction Brief & Clearance Audit */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <FileText className="size-4 text-[var(--accent)]" />
              AI 落地深化 &amp; 尺寸避坑交底书
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              把户型图 + 已定稿图（最多 6 张）+ 所有空间要求发给多模态文字模型，自动核查通道净宽、水电插座、防水下沉区、主材清单与开工交底确认项
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={analysisModelId}
              onChange={(e) => setAnalysisModelId(e.target.value)}
              placeholder="分析模型 ID（如 gemini-2.5-flash）"
              className="w-44 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-[var(--accent)]"
            />
            <select
              value={analysisProtocol}
              onChange={(e) =>
                setAnalysisProtocol(e.target.value as AnalysisProtocol)
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-[11px] outline-none focus:border-[var(--accent)]"
            >
              <option value="openai-chat">OpenAI Chat 兼容</option>
              <option value="gemini-native">Gemini 原生</option>
            </select>
            <button
              type="button"
              disabled={analyzing}
              onClick={handleAnalyzeBrief}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {analyzing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              {analyzing
                ? "正在分析图纸与定稿…"
                : project.designBrief
                  ? "重新生成交底书"
                  : "一键 AI 生成交底分析"}
            </button>
          </div>
        </div>

        {analyzeError ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <p className="font-semibold">{analyzeError.error}</p>
            {analyzeError.suggestion ? (
              <p className="mt-1 text-red-800">{analyzeError.suggestion}</p>
            ) : null}
            {analyzeError.rawSnippet ? (
              <p className="mt-1.5 break-all font-mono text-[11px] text-red-700/80">
                {analyzeError.rawSnippet}
              </p>
            ) : null}
          </div>
        ) : null}

        {project.designBrief ? (
          <div className="mt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
              <span>
                模型：{project.designBrief.modelId} · 更新于{" "}
                {new Date(project.designBrief.generatedAt).toLocaleString("zh-CN")}
              </span>
              <div className="no-print flex items-center gap-2">
                {editingBrief ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingBrief(false)}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-1 hover:bg-[var(--surface-subtle)]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={savingBrief}
                      onClick={handleSaveBriefDraft}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--ink)] px-3 py-1 font-medium text-white hover:bg-[var(--accent)]"
                    >
                      <Save className="size-3" />
                      保存修改
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setBriefDraft(project.designBrief?.content ?? "");
                      setEditingBrief(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Pencil className="size-3" />
                    编辑 Markdown
                  </button>
                )}
              </div>
            </div>

            {editingBrief ? (
              <textarea
                rows={16}
                value={briefDraft}
                onChange={(e) => setBriefDraft(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-3 font-mono text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--canvas)]/55 p-4 sm:p-5">
                <MarkdownPreview content={project.designBrief.content} />
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--canvas)]/50 py-8 text-center text-xs text-[var(--ink-muted)]">
            还没有生成落地交底书。在上方填入中转站支持的多模态文字模型 ID（如{" "}
            <code className="rounded bg-[var(--surface)] px-1 py-0.5 font-mono">
              gemini-2.5-flash
            </code>{" "}
            或{" "}
            <code className="rounded bg-[var(--surface)] px-1 py-0.5 font-mono">
              gpt-4o
            </code>
            ），点「一键 AI 生成交底分析」即可。
          </div>
        )}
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
            <div
              className="group relative cursor-zoom-in p-3"
              onClick={() =>
                onOpenLightbox(
                  [
                    {
                      id: masterOverview.id,
                      url: fileUrl(masterOverview.imagePath),
                      title: "全屋 3D 鸟瞰视觉锚点",
                      subtitle: modelShortName(masterOverview.modelKey),
                      downloadName: "全屋3D鸟瞰_锚点.png",
                    },
                  ],
                  0,
                )
              }
            >
              <img
                src={fileUrl(masterOverview.imagePath)}
                alt="全屋 3D 鸟瞰锚点"
                className="aspect-[16/10] w-full rounded-lg object-cover"
              />
              <span className="pointer-events-none absolute right-5 bottom-5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                <ZoomIn className="size-3" />
                放大查看
              </span>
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
              const lbIndex = finalRender
                ? finalizedLightboxItems.findIndex(
                    (it) => it.id === finalRender.id,
                  )
                : -1;

              return (
                <article
                  key={vp.id}
                  className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs transition hover:border-[var(--accent)]"
                >
                  <div
                    onClick={() => {
                      if (finalRender && lbIndex >= 0) {
                        onOpenLightbox(finalizedLightboxItems, lbIndex);
                      } else {
                        onSelectViewpointAndJump(vp.id);
                      }
                    }}
                    className={`group relative aspect-[16/10] bg-[var(--canvas)] ${
                      finalRender ? "cursor-zoom-in" : "cursor-pointer"
                    }`}
                  >
                    {finalRender ? (
                      <>
                        <img
                          src={fileUrl(finalRender.imagePath)}
                          alt={vp.label}
                          className="size-full object-cover"
                        />
                        <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                          <ZoomIn className="size-3" />
                          放大
                        </span>
                      </>
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-1.5 text-[var(--ink-muted)]">
                        <Camera className="size-5 opacity-50" />
                        <span className="text-xs">尚未标星定稿 · 点击前往</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectViewpointAndJump(vp.id)}
                      className="min-w-0 text-left hover:text-[var(--accent)]"
                    >
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">
                        {idx + 1}. {vp.label}
                      </p>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        {vp.roomType}
                        {vp.dimensions ? ` · ${vp.dimensions}` : ""}
                      </p>
                    </button>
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
