"use client";

import {
  Anchor,
  Download,
  Loader2,
  Moon,
  PenTool,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { rasterizeImageToPng } from "@/lib/annotate-floorplan";
import {
  type ApiErrorPayload,
  buildVersionMap,
  fileUrl,
  formatTime,
  lightingLabel,
  modelShortName,
  triggerDownload,
} from "@/lib/client-utils";
import {
  ASPECT_RATIO_OPTIONS,
  LIGHTING_MOOD_OPTIONS,
  MAX_OVERVIEW_VIEWPOINT_REFS,
  OVERVIEW_QUICK_CHIPS,
} from "@/lib/presets";
import { buildOverviewPrompt } from "@/lib/prompts";
import type {
  AspectRatio,
  LightingMood,
  ModelKey,
  ProjectState,
  PublicApiSettings,
  RenderItem,
} from "@/lib/types";
import type { CompareOption } from "./CompareDialog";
import type { LightboxItem } from "./ImageLightbox";

interface OverviewStudioProps {
  project: ProjectState;
  settings: PublicApiSettings | null;
  onProjectChange: (next: ProjectState) => void;
  onGoToFloorPlan: () => void;
  onOpenSettings: () => void;
  onOpenStyleDna: () => void;
  onOpenCompare: (
    title: string,
    options: CompareOption[],
    leftId?: string,
    rightId?: string,
  ) => void;
  onOpenAnnotate: (render: RenderItem) => void;
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

export function OverviewStudio({
  project,
  settings,
  onProjectChange,
  onGoToFloorPlan,
  onOpenSettings,
  onOpenStyleDna,
  onOpenCompare,
  onOpenAnnotate,
  onOpenLightbox,
  onToast,
}: OverviewStudioProps) {
  const [modelKey, setModelKey] = useState<ModelKey>("gemini");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [lighting, setLighting] = useState<LightingMood>("daylight");
  const [selectedRefIds, setSelectedRefIds] = useState<string[]>([]);
  const [selectedVpRenderIds, setSelectedVpRenderIds] = useState<string[]>([]);
  const [layoutNotes, setLayoutNotes] = useState("");
  const [generating, setGenerating] = useState(false);
  const [errorBox, setErrorBox] = useState<ApiErrorPayload | null>(null);

  const [iteratingId, setIteratingId] = useState<string | null>(null);
  const [iterateText, setIterateText] = useState("");
  const [iterating, setIterating] = useState(false);
  const [rerunningId, setRerunningId] = useState<string | null>(null);
  const [lightingSwitchId, setLightingSwitchId] = useState<string | null>(null);
  const composerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (settings?.defaultModel) setModelKey(settings.defaultModel);
  }, [settings?.defaultModel]);

  const orderedRenders = useMemo(
    () =>
      [...project.overviewRenders].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    [project.overviewRenders],
  );

  const versionMap = useMemo(
    () => buildVersionMap(project.overviewRenders),
    [project.overviewRenders],
  );

  const finalizedViewpointItems = useMemo(() => {
    return project.viewpoints
      .map((vp) => {
        const render = vp.finalRenderId
          ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
          : undefined;
        if (!render) return null;
        return { vp, render };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [project.viewpoints, project.viewpointRenders]);

  const selectedVpLabels = useMemo(() => {
    return selectedVpRenderIds
      .map((rId) => {
        const match = finalizedViewpointItems.find(
          (item) => item.render.id === rId,
        );
        return match ? `${match.vp.label}（${match.vp.roomType}）` : null;
      })
      .filter((v): v is string => Boolean(v));
  }, [selectedVpRenderIds, finalizedViewpointItems]);

  const previewPrompt = useMemo(
    () =>
      buildOverviewPrompt({
        styleDna: project.styleDna,
        layoutNotes,
        styleRefCount: selectedRefIds.length,
        viewpointRefLabels: selectedVpLabels,
        lighting,
      }),
    [
      project.styleDna,
      layoutNotes,
      selectedRefIds.length,
      selectedVpLabels,
      lighting,
    ],
  );

  function toggleRef(id: string) {
    setSelectedRefIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleVpRender(renderId: string) {
    setSelectedVpRenderIds((prev) => {
      if (prev.includes(renderId)) return prev.filter((id) => id !== renderId);
      if (prev.length >= MAX_OVERVIEW_VIEWPOINT_REFS) {
        onToast(
          `最多同时附带 ${MAX_OVERVIEW_VIEWPOINT_REFS} 张已定稿房间图（保持中转站稳定）`,
          "err",
        );
        return prev;
      }
      return [...prev, renderId];
    });
  }

  function handleSyncFromViewpoints() {
    const lines: string[] = [];
    for (const vp of project.viewpoints) {
      const target =
        (vp.finalRenderId
          ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
          : undefined) ??
        [...project.viewpointRenders]
          .filter((r) => r.viewpointId === vp.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const parts: string[] = [];
      if (vp.dimensions.trim()) parts.push(`尺寸 ${vp.dimensions.trim()}`);
      if (vp.notes.trim()) parts.push(vp.notes.trim());
      if (target?.userInstruction.trim())
        parts.push(target.userInstruction.trim());
      if (parts.length > 0) {
        lines.push(`- ${vp.roomType}（${vp.label}）：${parts.join("；")}`);
      }
    }
    if (lines.length === 0) {
      onToast("各机位还没有填写空间说明或用户要求", "err");
      return;
    }
    setLayoutNotes(lines.join("\n"));
    if (finalizedViewpointItems.length > 0 && selectedVpRenderIds.length === 0) {
      setSelectedVpRenderIds(
        finalizedViewpointItems
          .slice(0, MAX_OVERVIEW_VIEWPOINT_REFS)
          .map((item) => item.render.id),
      );
    }
    onToast(
      `已汇总 ${lines.length} 个机位布局说明${finalizedViewpointItems.length > 0 ? `并勾选最多 ${MAX_OVERVIEW_VIEWPOINT_REFS} 张定稿图` : ""}`,
      "ok",
    );
  }

  async function handleQuickLightingSwitch(render: RenderItem) {
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中配置中转站", "err");
      onOpenSettings();
      return;
    }
    const targetLighting: LightingMood =
      render.lighting === "warm-night" ? "daylight" : "warm-night";
    const instructionText =
      targetLighting === "warm-night"
        ? "Convert the lighting of this exact 3D isometric apartment cutaway to cozy evening architectural lighting: turn on 3000K-3500K recessed spotlights, concealed LED strips, and soft warm lamps in every room."
        : "Convert the lighting of this exact 3D isometric apartment cutaway to bright natural daylight entering from the window openings with soft natural shadows.";

    setLightingSwitchId(render.id);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "iterate");
      fd.append("parentRenderId", render.id);
      fd.append("modelKey", render.modelKey);
      fd.append("aspectRatio", render.aspectRatio);
      fd.append("lighting", targetLighting);
      fd.append("instruction", instructionText);
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "光照切换失败", "err");
        return;
      }
      onProjectChange(data.project);
      onToast(
        targetLighting === "warm-night"
          ? "已生成全屋夜晚开灯鸟瞰版"
          : "已生成全屋白天日光鸟瞰版",
        "ok",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "光照切换异常";
      setErrorBox({ error: msg });
      onToast(msg, "err");
    } finally {
      setLightingSwitchId(null);
    }
  }

  async function handleGenerateOverview() {
    if (!project.floorPlan) {
      onGoToFloorPlan();
      return;
    }
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中填写中转站地址与 API Key", "err");
      onOpenSettings();
      return;
    }

    setGenerating(true);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "overview");
      fd.append("modelKey", modelKey);
      fd.append("aspectRatio", aspectRatio);
      fd.append("lighting", lighting);
      fd.append("instruction", layoutNotes.trim());
      fd.append("referenceIds", JSON.stringify(selectedRefIds));
      if (selectedVpRenderIds.length > 0) {
        fd.append(
          "finalizedViewpointRenderIds",
          JSON.stringify(selectedVpRenderIds),
        );
      }

      // Rasterize SVG floor plans to PNG on the client for maximum relay compatibility
      if (project.floorPlan.path.toLowerCase().endsWith(".svg")) {
        const pngBlob = await rasterizeImageToPng(fileUrl(project.floorPlan.path));
        fd.append("overviewFloorPlan", pngBlob, "floorplan.png");
      }

      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "生成 3D 鸟瞰图失败", "err");
        return;
      }
      onProjectChange(data.project);
      onToast("已生成全屋 3D 鸟瞰效果图", "ok");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "生成异常";
      setErrorBox({ error: msg });
      onToast(msg, "err");
    } finally {
      setGenerating(false);
    }
  }

  async function handleIterate(render: RenderItem) {
    if (!iterateText.trim()) {
      onToast("请输入想微调的布局或配色指令", "err");
      return;
    }
    setIterating(true);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "iterate");
      fd.append("parentRenderId", render.id);
      fd.append("modelKey", modelKey);
      fd.append("aspectRatio", render.aspectRatio);
      fd.append("lighting", render.lighting);
      fd.append("instruction", iterateText.trim());
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "微调失败", "err");
        return;
      }
      onProjectChange(data.project);
      setIteratingId(null);
      setIterateText("");
      onToast("已生成微调后的鸟瞰图新版本", "ok");
    } finally {
      setIterating(false);
    }
  }

  async function handleRerunWithOtherModel(render: RenderItem) {
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中填写中转站地址与 API Key", "err");
      onOpenSettings();
      return;
    }
    const targetModel: ModelKey = render.modelKey === "gemini" ? "gpt" : "gemini";
    setRerunningId(render.id);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "rerun");
      fd.append("sourceRenderId", render.id);
      fd.append("modelKey", targetModel);
      if (
        !render.parentId &&
        project.floorPlan &&
        project.floorPlan.path.toLowerCase().endsWith(".svg")
      ) {
        const pngBlob = await rasterizeImageToPng(fileUrl(project.floorPlan.path));
        fd.append("overviewFloorPlan", pngBlob, "floorplan.png");
      }
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "换模型重跑失败", "err");
        return;
      }
      onProjectChange(data.project);
      onToast(
        `已用 ${modelShortName(targetModel)} 按相同输入重跑鸟瞰图，点「对比」可拉滑块看差异`,
        "ok",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "重跑异常";
      setErrorBox({ error: msg });
      onToast(msg, "err");
    } finally {
      setRerunningId(null);
    }
  }

  function handleRefillFromRender(render: RenderItem) {
    const otherModel: ModelKey = render.modelKey === "gemini" ? "gpt" : "gemini";
    setLayoutNotes(render.userInstruction);
    setAspectRatio(render.aspectRatio);
    setLighting(render.lighting);
    setModelKey(otherModel);
    if (render.referenceIds) {
      setSelectedRefIds(
        render.referenceIds.filter((id) =>
          project.references.some((ref) => ref.id === id),
        ),
      );
    }
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    onToast(
      `已回填该版参数并切换为 ${modelShortName(otherModel)}，可直接修改或点生成`,
      "ok",
    );
  }

  async function handleSetMaster(renderId: string) {
    const res = await fetch("/api/project", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ masterOverviewRenderId: renderId }),
    });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast("已设为全屋视觉锚点，单机位生成时将自动附带它以统一全屋风格", "ok");
    }
  }

  async function handleDelete(renderId: string) {
    if (!window.confirm("删除这张 3D 鸟瞰图？")) return;
    const res = await fetch(`/api/renders/${renderId}`, { method: "DELETE" });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast("已删除鸟瞰图", "ok");
    }
  }

  function openCompare(render: RenderItem) {
    const options: CompareOption[] = [];
    if (project.floorPlan) {
      options.push({
        id: "raw-plan",
        label: "原始结构平面图",
        url: fileUrl(project.floorPlan.path),
      });
    }
    for (const r of orderedRenders) {
      options.push({
        id: r.id,
        label: `${versionMap.get(r.id) ?? "v?"} · ${modelShortName(r.modelKey)}`,
        url: fileUrl(r.imagePath),
      });
    }
    const leftId =
      render.rerunFromId && options.some((o) => o.id === render.rerunFromId)
        ? render.rerunFromId
        : render.parentId && options.some((o) => o.id === render.parentId)
          ? render.parentId
          : project.floorPlan
            ? "raw-plan"
            : render.id;
    onOpenCompare("对比 · 全屋 3D 鸟瞰", options, leftId, render.id);
  }

  if (!project.floorPlan) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
        <h2 className="text-base font-semibold text-[var(--ink)]">
          尚未上传原始户型结构图
        </h2>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          先去「平面结构 &amp; 机位」页上传户型图或加载示例结构图，再回来生成全屋 3D 鸟瞰图。
        </p>
        <button
          type="button"
          onClick={onGoToFloorPlan}
          className="mt-5 rounded-xl bg-[var(--ink)] px-5 py-2 text-xs font-medium text-white hover:bg-[var(--accent)]"
        >
          去上传户型图
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[390px_minmax(0,1fr)]">
      {/* Left composer */}
      <section
        ref={composerRef}
        className="h-fit rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs"
      >
        <h2 className="text-base font-semibold text-[var(--ink)]">
          纯结构图 → 全屋 3D 鸟瞰总控图
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
          AI 会保留原始承重墙与门窗位置，为你提案合理的全屋家具动线并应用统一材质。挑出最满意的一张设为<strong>全屋视觉锚点</strong>，后面生各房间第一人称视角时会自动参考它。
        </p>

        <div className="mt-4 overflow-clip rounded-xl border border-[var(--border)] bg-[var(--canvas)]">
          <img
            src={fileUrl(project.floorPlan.path)}
            alt={project.floorPlan.originalName}
            className="max-h-48 w-full object-contain bg-white"
          />
        </div>

        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--canvas)]/70 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--ink)]">当前全屋风格基因</span>
            <button
              type="button"
              onClick={onOpenStyleDna}
              className="text-[11px] text-[var(--accent)] hover:underline"
            >
              编辑
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {project.styleDna.styles.map((s) => (
              <span
                key={s}
                className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
              >
                {s}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-[var(--ink-muted)] leading-relaxed">
            地面：{project.styleDna.flooring}
            <br />
            柜墙：{project.styleDna.wallsAndCabinets}
          </p>
        </div>

        {project.references.length > 0 ? (
          <div className="mt-4">
            <div className="mb-2 text-[11px] font-semibold text-[var(--ink)]">
              附加参考图（可选，仅学习配色材质）
            </div>
            <div className="flex flex-wrap gap-2">
              {project.references.map((ref) => {
                const active = selectedRefIds.includes(ref.id);
                return (
                  <button
                    key={ref.id}
                    type="button"
                    onClick={() => toggleRef(ref.id)}
                    className={`size-11 overflow-clip rounded-lg border-2 transition ${
                      active
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                        : "border-[var(--border)] opacity-65 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={fileUrl(ref.path)}
                      alt={ref.originalName}
                      className="size-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-4 space-y-2.5">
          <div className="grid gap-2 grid-cols-2">
            <select
              value={modelKey}
              onChange={(e) => setModelKey(e.target.value as ModelKey)}
              className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs font-medium outline-none focus:border-[var(--accent)]"
            >
              <option value="gemini">Nano Banana 3</option>
              <option value="gpt">GPT-Image-2.6 Flare</option>
            </select>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
            >
              {ASPECT_RATIO_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <select
            value={lighting}
            onChange={(e) => setLighting(e.target.value as LightingMood)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
          >
            {LIGHTING_MOOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                光照：{opt.label}（{opt.desc}）
              </option>
            ))}
          </select>

          <div className="rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)]/45 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--ink)]">
                反向同步各机位定稿布局
              </span>
              <button
                type="button"
                onClick={handleSyncFromViewpoints}
                className="rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] border border-[var(--accent)]/30 hover:bg-[var(--accent)] hover:text-white transition"
              >
                一键汇总各机位定稿说明
              </button>
            </div>
            {finalizedViewpointItems.length > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                <p className="text-[11px] text-[var(--ink-muted)]">
                  勾选定稿图一并喂给 AI（已选 {selectedVpRenderIds.length}/{MAX_OVERVIEW_VIEWPOINT_REFS} 张，发送前自动轻量压缩，让鸟瞰对齐单房间细节）：
                </p>
                <div className="flex flex-wrap gap-2">
                  {finalizedViewpointItems.map(({ vp, render }) => {
                    const active = selectedVpRenderIds.includes(render.id);
                    return (
                      <button
                        key={render.id}
                        type="button"
                        onClick={() => toggleVpRender(render.id)}
                        title={`${vp.label}（${vp.roomType}）`}
                        className={`relative h-12 w-16 overflow-clip rounded-lg border-2 transition ${
                          active
                            ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                            : "border-[var(--border)] opacity-60 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={fileUrl(render.imagePath)}
                          alt={vp.label}
                          className="size-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[9px] text-white">
                          {vp.roomType}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <textarea
            rows={4}
            value={layoutNotes}
            onChange={(e) => setLayoutNotes(e.target.value)}
            placeholder="告诉 AI 你的初步功能布局想法，或点上方「一键汇总各机位定稿说明」自动填充"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
          />

          <div className="flex flex-wrap gap-1.5">
            {OVERVIEW_QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setLayoutNotes((prev) =>
                    prev.trim() ? `${prev.trim()}，${chip}` : chip,
                  )
                }
                className="rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                + {chip}
              </button>
            ))}
          </div>

          <details className="rounded-xl border border-[var(--border)] bg-[var(--canvas)]/60 text-xs">
            <summary className="cursor-pointer select-none px-3 py-2 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
              查看本次将发送的完整提示词
            </summary>
            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words border-t border-[var(--border)] px-3 py-2.5 font-mono text-[11px] leading-relaxed text-[var(--ink-muted)]">
              {previewPrompt}
            </pre>
          </details>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateOverview}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-65"
          >
            {generating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                正在生成全屋 3D 鸟瞰图…
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                生成全屋 3D 鸟瞰效果图
              </>
            )}
          </button>

          {errorBox ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              <p className="font-semibold">{errorBox.error}</p>
              {errorBox.suggestion ? (
                <p className="mt-1 text-red-800">{errorBox.suggestion}</p>
              ) : null}
              {errorBox.rawSnippet ? (
                <p className="mt-1.5 break-all font-mono text-[11px] text-red-700/80">
                  {errorBox.rawSnippet}
                </p>
              ) : null}
              {errorBox.sentPrompt ? (
                <details className="mt-2 rounded-lg border border-red-200/80 bg-white/70">
                  <summary className="cursor-pointer select-none px-2.5 py-1.5 text-[11px] font-medium text-red-900">
                    查看本次实际发送的完整提示词
                  </summary>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words border-t border-red-200/70 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-red-950">
                    {errorBox.sentPrompt}
                  </pre>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* Right gallery */}
      <section className="min-w-0 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--ink)]">
            已生成的 3D 鸟瞰方案（{orderedRenders.length}）
          </h3>
          {orderedRenders.length > 0 ? (
            <span className="text-xs text-[var(--ink-muted)]">
              标金色的方案将作为全屋风格锚点
            </span>
          ) : null}
        </div>

        {orderedRenders.length === 0 ? (
          <div className="arch-grid-bg flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] p-8 text-center">
            <Anchor className="mb-3 size-8 text-[var(--accent)] opacity-75" />
            <p className="text-sm font-medium text-[var(--ink)]">
              还没有 3D 鸟瞰效果图
            </p>
            <p className="mt-1.5 max-w-sm text-xs text-[var(--ink-muted)]">
              点击左侧生成 2~3 张不同模型或布局思路的鸟瞰图对比，挑出最顺眼的一张设为锚点，后续各房间视角才能风格完全统一。
            </p>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {orderedRenders.map((render) => {
              const isMaster = project.masterOverviewRenderId === render.id;
              const ver = versionMap.get(render.id) ?? "v?";
              const parentVer = render.parentId
                ? versionMap.get(render.parentId)
                : undefined;
              const rerunVer = render.rerunFromId
                ? versionMap.get(render.rerunFromId)
                : undefined;
              const otherModel: ModelKey =
                render.modelKey === "gemini" ? "gpt" : "gemini";
              const isRerunning = rerunningId === render.id;
              const isSwitchingLight = lightingSwitchId === render.id;
              const isNight = render.lighting === "warm-night";
              const isIterOpen = iteratingId === render.id;
              const lightboxItems: LightboxItem[] = orderedRenders.map((r) => {
                const rv = versionMap.get(r.id) ?? "v?";
                return {
                  id: r.id,
                  url: fileUrl(r.imagePath),
                  title: `全屋 3D 鸟瞰 · ${rv}`,
                  subtitle: `${modelShortName(r.modelKey)} · ${lightingLabel(r.lighting)} · ${r.promptSummary}`,
                  downloadName: `全屋3D鸟瞰_${rv}.png`,
                };
              });
              const renderIdx = orderedRenders.findIndex((r) => r.id === render.id);

              return (
                <article
                  key={render.id}
                  className={`overflow-clip rounded-2xl border bg-[var(--surface)] shadow-xs ${
                    isMaster
                      ? "border-[var(--gold)] ring-2 ring-[var(--gold)]/20"
                      : "border-[var(--border)]"
                  }`}
                >
                  <div
                    onClick={() =>
                      onOpenLightbox(lightboxItems, Math.max(0, renderIdx))
                    }
                    className="group relative cursor-zoom-in bg-[#1f1d1a]/5"
                  >
                    <img
                      src={fileUrl(render.imagePath)}
                      alt={`3D 鸟瞰 ${ver}`}
                      className="h-auto w-full object-cover"
                    />
                    <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                      <ZoomIn className="size-3" />
                      放大查看
                    </span>
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        {ver}
                        {rerunVer
                          ? ` · 同 ${rerunVer} 重跑`
                          : parentVer
                            ? ` · 基于 ${parentVer}`
                            : ""}
                      </span>
                      <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                        {modelShortName(render.modelKey)}
                      </span>
                      {isMaster ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <Anchor className="size-3" />
                          全屋锚点
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                      <span className="truncate">
                        {lightingLabel(render.lighting)} · {render.promptSummary}
                      </span>
                      <span className="shrink-0">{formatTime(render.createdAt)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSetMaster(render.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          isMaster
                            ? "border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]"
                            : "border-[var(--border)] text-[var(--ink)] hover:border-[var(--gold)]"
                        }`}
                      >
                        <Anchor className="size-3" />
                        {isMaster ? "当前全屋锚点" : "设为全屋锚点"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIteratingId(isIterOpen ? null : render.id);
                          setIterateText("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <Wand2 className="size-3" />
                        微调
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenAnnotate(render)}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1 text-xs font-medium text-orange-800 transition hover:border-orange-400 hover:bg-orange-100"
                      >
                        <PenTool className="size-3" />
                        圈画改图
                      </button>

                      <button
                        type="button"
                        disabled={isSwitchingLight || generating}
                        onClick={() => handleQuickLightingSwitch(render)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                      >
                        {isSwitchingLight ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : isNight ? (
                          <Sun className="size-3 text-amber-500" />
                        ) : (
                          <Moon className="size-3 text-indigo-500" />
                        )}
                        {isSwitchingLight
                          ? "切换中…"
                          : isNight
                            ? "日光版"
                            : "夜灯版"}
                      </button>

                      <button
                        type="button"
                        disabled={isRerunning || generating}
                        onClick={() => handleRerunWithOtherModel(render)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                      >
                        {isRerunning ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <RefreshCw className="size-3" />
                        )}
                        {isRerunning
                          ? "重跑中…"
                          : `用 ${modelShortName(otherModel)} 重跑`}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRefillFromRender(render)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                      >
                        <RotateCcw className="size-3" />
                        回填参数
                      </button>

                      <button
                        type="button"
                        onClick={() => openCompare(render)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                      >
                        <SlidersHorizontal className="size-3" />
                        对比
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            fileUrl(render.imagePath),
                            `全屋3D鸟瞰_${ver}.png`,
                          )
                        }
                        aria-label="下载"
                        className="ml-auto inline-flex size-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      >
                        <Download className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(render.id)}
                        aria-label="删除"
                        className="inline-flex size-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:border-red-300 hover:text-red-600"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>

                    <details className="rounded-xl border border-[var(--border)] bg-[var(--canvas)]/60 text-[11px]">
                      <summary className="cursor-pointer select-none px-2.5 py-1.5 font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
                        查看当时输入与完整提示词
                      </summary>
                      <div className="space-y-1.5 border-t border-[var(--border)] px-2.5 py-2 text-[var(--ink-muted)]">
                        <p>
                          <strong className="text-[var(--ink)]">用户输入：</strong>
                          {render.userInstruction || "（未填额外布局想法，仅按全屋风格基因生成）"}
                        </p>
                        <p>
                          <strong className="text-[var(--ink)]">参数快照：</strong>
                          {render.modelId} · {render.aspectRatio} ·{" "}
                          {lightingLabel(render.lighting)}
                          {render.referenceIds?.length
                            ? ` · 参考图 ${render.referenceIds.length} 张`
                            : ""}
                        </p>
                        <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-[10.5px] leading-relaxed text-[var(--ink-muted)]">
                          {render.fullPrompt}
                        </pre>
                      </div>
                    </details>

                    {isIterOpen ? (
                      <div className="space-y-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/40 p-3">
                        <textarea
                          rows={2}
                          value={iterateText}
                          onChange={(e) => setIterateText(e.target.value)}
                          placeholder="如：把木地板换成浅灰柔光砖，次卧改成纯书房不要放床"
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={iterating}
                            onClick={() => handleIterate(render)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                          >
                            {iterating ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : null}
                            生成微调版本
                          </button>
                        </div>
                      </div>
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
