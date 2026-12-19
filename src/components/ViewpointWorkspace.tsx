"use client";

import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  ImagePlus,
  Loader2,
  Moon,
  PenTool,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Wand2,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { renderAnnotatedFloorPlan } from "@/lib/annotate-floorplan";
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
  ROOM_TYPE_PRESETS,
  VIEWPOINT_QUICK_CHIPS,
} from "@/lib/presets";
import { buildViewpointPrompt } from "@/lib/prompts";
import type {
  AspectRatio,
  LightingMood,
  ModelKey,
  ProjectState,
  PublicApiSettings,
  RenderItem,
  Viewpoint,
} from "@/lib/types";
import type { CompareOption } from "./CompareDialog";
import type { LightboxItem } from "./ImageLightbox";

interface ViewpointWorkspaceProps {
  project: ProjectState;
  settings: PublicApiSettings | null;
  viewpoint: Viewpoint | null;
  onProjectChange: (next: ProjectState) => void;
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

export function ViewpointWorkspace({
  project,
  settings,
  viewpoint,
  onProjectChange,
  onOpenSettings,
  onOpenStyleDna,
  onOpenCompare,
  onOpenAnnotate,
  onOpenLightbox,
  onToast,
}: ViewpointWorkspaceProps) {
  const [label, setLabel] = useState("");
  const [roomType, setRoomType] = useState("客厅");
  const [dimensions, setDimensions] = useState("");
  const [notes, setNotes] = useState("");
  const [showPhotoSlot, setShowPhotoSlot] = useState(false);

  const [modelKey, setModelKey] = useState<ModelKey>("gemini");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [lighting, setLighting] = useState<LightingMood>("daylight");
  const [useMasterOverview, setUseMasterOverview] = useState(true);
  const [selectedRefIds, setSelectedRefIds] = useState<string[]>([]);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);
  const [instruction, setInstruction] = useState("");
  const [generating, setGenerating] = useState(false);
  const [errorBox, setErrorBox] = useState<ApiErrorPayload | null>(null);

  // Inline iteration state
  const [iteratingRenderId, setIteratingRenderId] = useState<string | null>(null);
  const [iterateText, setIterateText] = useState("");
  const [iterateModelKey, setIterateModelKey] = useState<ModelKey>("gemini");
  const [iterateLighting, setIterateLighting] = useState<LightingMood>("daylight");
  const [iterateFile, setIterateFile] = useState<File | null>(null);
  const [iterating, setIterating] = useState(false);
  const [rerunningId, setRerunningId] = useState<string | null>(null);
  const [lightingSwitchId, setLightingSwitchId] = useState<string | null>(null);

  const composerRef = useRef<HTMLDivElement>(null);
  const extraInputRef = useRef<HTMLInputElement>(null);
  const sitePhotoRef = useRef<HTMLInputElement>(null);
  const iterateFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings?.defaultModel) {
      setModelKey(settings.defaultModel);
      setIterateModelKey(settings.defaultModel);
    }
  }, [settings?.defaultModel]);

  useEffect(() => {
    if (!viewpoint) return;
    setLabel(viewpoint.label);
    setRoomType(viewpoint.roomType);
    setDimensions(viewpoint.dimensions);
    setNotes(viewpoint.notes);
    setShowPhotoSlot(Boolean(viewpoint.sitePhotoPath));
    setErrorBox(null);
    setIteratingRenderId(null);
  }, [viewpoint?.id]);

  const viewpointRenders = useMemo(() => {
    if (!viewpoint) return [];
    return project.viewpointRenders
      .filter((r) => r.viewpointId === viewpoint.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [project.viewpointRenders, viewpoint]);

  const versionMap = useMemo(
    () => buildVersionMap(viewpointRenders),
    [viewpointRenders],
  );

  const masterOverview = useMemo(
    () =>
      project.masterOverviewRenderId
        ? project.overviewRenders.find(
            (r) => r.id === project.masterOverviewRenderId,
          )
        : undefined,
    [project.masterOverviewRenderId, project.overviewRenders],
  );

  const previewPrompt = useMemo(() => {
    if (!viewpoint) return "";
    return buildViewpointPrompt({
      styleDna: project.styleDna,
      viewpoint: {
        ...viewpoint,
        label: label.trim() || viewpoint.label,
        roomType: roomType.trim() || viewpoint.roomType,
        dimensions,
        notes,
      },
      hasMasterOverview: Boolean(useMasterOverview && masterOverview),
      hasSitePhoto: Boolean(viewpoint.sitePhotoPath),
      styleRefCount: selectedRefIds.length + extraFiles.length,
      lighting,
      customInstruction: instruction,
    });
  }, [
    project.styleDna,
    viewpoint,
    label,
    roomType,
    dimensions,
    notes,
    useMasterOverview,
    masterOverview,
    selectedRefIds.length,
    extraFiles.length,
    lighting,
    instruction,
  ]);

  async function persistMeta(patch: Partial<Viewpoint>) {
    if (!viewpoint) return;
    const res = await fetch(`/api/viewpoints/${viewpoint.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      onProjectChange(await res.json());
    }
  }

  async function handleDeleteViewpoint() {
    if (!viewpoint) return;
    if (!window.confirm(`确定删除机位「${viewpoint.label}」及其全部效果图吗？`)) {
      return;
    }
    const res = await fetch(`/api/viewpoints/${viewpoint.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast(`已删除机位「${viewpoint.label}」`, "ok");
    }
  }

  async function handleUploadSitePhoto(file: File) {
    if (!viewpoint) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/viewpoints/${viewpoint.id}/photo`, {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "上传实拍图失败", "err");
      return;
    }
    onProjectChange(data);
    onToast("已绑定该机位毛坯实拍图，后续生成将锁定真实硬装结构", "ok");
  }

  async function handleDeleteSitePhoto() {
    if (!viewpoint) return;
    const res = await fetch(`/api/viewpoints/${viewpoint.id}/photo`, {
      method: "DELETE",
    });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast("已移除实拍图", "ok");
    }
  }

  function toggleRef(id: string) {
    setSelectedRefIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleGenerate() {
    if (!viewpoint || !project.floorPlan) return;
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中填写中转站地址与 API Key", "err");
      onOpenSettings();
      return;
    }

    setGenerating(true);
    setErrorBox(null);
    try {
      const annotatedBlob = await renderAnnotatedFloorPlan(
        fileUrl(project.floorPlan.path),
        {
          ...viewpoint,
          label: label.trim() || viewpoint.label,
          roomType: roomType.trim() || viewpoint.roomType,
          dimensions,
          notes,
        },
      );

      const fd = new FormData();
      fd.append("mode", "viewpoint");
      fd.append("viewpointId", viewpoint.id);
      fd.append("modelKey", modelKey);
      fd.append("aspectRatio", aspectRatio);
      fd.append("lighting", lighting);
      fd.append("instruction", instruction.trim());
      fd.append("useMasterOverview", String(useMasterOverview));
      fd.append("referenceIds", JSON.stringify(selectedRefIds));
      fd.append("annotatedFloorPlan", annotatedBlob, "annotated-floorplan.png");
      for (const f of extraFiles) {
        fd.append("extraRefFiles", f);
      }

      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "生成失败，请查看下方错误详情", "err");
        return;
      }

      onProjectChange(data.project);
      setExtraFiles([]);
      onToast(`已生成「${viewpoint.label}」第一人称效果图`, "ok");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "生成请求异常";
      setErrorBox({ error: msg });
      onToast(msg, "err");
    } finally {
      setGenerating(false);
    }
  }

  async function handleIterate(parent: RenderItem) {
    if (!iterateText.trim()) {
      onToast("请先输入微调修改指令", "err");
      return;
    }
    setIterating(true);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "iterate");
      fd.append("parentRenderId", parent.id);
      fd.append("viewpointId", parent.viewpointId ?? "");
      fd.append("modelKey", iterateModelKey);
      fd.append("aspectRatio", parent.aspectRatio);
      fd.append("lighting", iterateLighting);
      fd.append("instruction", iterateText.trim());
      if (iterateFile) {
        fd.append("extraRefFiles", iterateFile);
      }

      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "微调失败", "err");
        return;
      }
      onProjectChange(data.project);
      setIteratingRenderId(null);
      setIterateText("");
      setIterateFile(null);
      onToast("微调完成，已生成新版本", "ok");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "微调异常";
      setErrorBox({ error: msg });
      onToast(msg, "err");
    } finally {
      setIterating(false);
    }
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
        ? "Convert the lighting of this exact interior to cozy evening architectural lighting: turn on 3000K-3500K recessed spotlights, concealed curtain-cove and under-cabinet LED strips, and soft warm floor/table lamps, with a serene blue-hour dusk sky visible outside windows."
        : "Convert the lighting of this exact interior to bright natural morning/afternoon daylight streaming through the existing window openings, with artificial ceiling spotlights turned off and soft natural shadows across the floor and walls.";

    setLightingSwitchId(render.id);
    setErrorBox(null);
    try {
      const fd = new FormData();
      fd.append("mode", "iterate");
      fd.append("parentRenderId", render.id);
      fd.append("viewpointId", render.viewpointId ?? "");
      fd.append("modelKey", render.modelKey);
      fd.append("aspectRatio", render.aspectRatio);
      fd.append("lighting", targetLighting);
      fd.append("instruction", instructionText);
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "光照版本生成失败", "err");
        return;
      }
      onProjectChange(data.project);
      onToast(
        targetLighting === "warm-night"
          ? "已生成夜晚开灯版，点「对比」可与白天效果拉滑块对比"
          : "已生成白天日光版",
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
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorBox(data);
        onToast(data.error || "换模型重跑失败", "err");
        return;
      }
      onProjectChange(data.project);
      onToast(
        `已用 ${modelShortName(targetModel)} 按相同输入重跑完成，点「对比」可直接拉滑块看差异`,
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
    setInstruction(render.userInstruction);
    setAspectRatio(render.aspectRatio);
    setLighting(render.lighting);
    setModelKey(otherModel);
    const inferredMaster =
      render.usedMasterOverview ??
      render.fullPrompt.includes("Whole-Home 3D Isometric Overview anchor");
    setUseMasterOverview(inferredMaster);
    if (render.referenceIds) {
      const validIds = render.referenceIds.filter((id) =>
        project.references.some((ref) => ref.id === id),
      );
      setSelectedRefIds(validIds);
    }
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    onToast(
      `已回填该版参数并切换为 ${modelShortName(otherModel)}，可直接修改或点生成`,
      "ok",
    );
  }

  async function handleToggleFinal(renderId: string) {
    if (!viewpoint) return;
    const nextFinal = viewpoint.finalRenderId === renderId ? null : renderId;
    const res = await fetch(`/api/viewpoints/${viewpoint.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ finalRenderId: nextFinal }),
    });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast(
        nextFinal ? `已设为「${viewpoint.label}」定稿图` : "已取消定稿标记",
        "ok",
      );
    }
  }

  async function handleDeleteRender(renderId: string) {
    if (!window.confirm("删除这张效果图？")) return;
    const res = await fetch(`/api/renders/${renderId}`, { method: "DELETE" });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast("已删除效果图", "ok");
    }
  }

  function openCompareFor(render: RenderItem) {
    if (!viewpoint) return;
    const options: CompareOption[] = [];
    if (render.annotatedPlanPath) {
      options.push({
        id: `annotated-${render.id}`,
        label: "机位标注结构图",
        url: fileUrl(render.annotatedPlanPath),
      });
    }
    if (viewpoint.sitePhotoPath) {
      options.push({
        id: `site-${viewpoint.id}`,
        label: "毛坯实拍原图",
        url: fileUrl(viewpoint.sitePhotoPath),
      });
    }
    for (const r of viewpointRenders) {
      const v = versionMap.get(r.id) ?? "v?";
      options.push({
        id: r.id,
        label: `${v} · ${modelShortName(r.modelKey)} (${lightingLabel(r.lighting)})`,
        url: fileUrl(r.imagePath),
      });
    }
    const leftId =
      render.rerunFromId && options.some((o) => o.id === render.rerunFromId)
        ? render.rerunFromId
        : render.parentId && options.some((o) => o.id === render.parentId)
          ? render.parentId
          : render.annotatedPlanPath
            ? `annotated-${render.id}`
            : options.find((o) => o.id !== render.id)?.id ?? render.id;

    onOpenCompare(`对比 · ${viewpoint.label}`, options, leftId, render.id);
  }

  if (!viewpoint) {
    return (
      <aside className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs">
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Camera className="size-5" />
        </div>
        <h2 className="text-base font-semibold text-[var(--ink)]">
          在左侧户型图上放置或选择一个机位
        </h2>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--ink-muted)]">
          没有毛坯实拍图也没关系：只需在纯结构图上标记「站哪里 + 朝哪看」，AI 会按你的全屋风格基因直接生成第一人称效果图。
        </p>
        <div className="mt-5 w-full max-w-xs space-y-2 rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-3.5 text-left text-[11px] leading-relaxed text-[var(--ink-muted)]">
          <p className="font-semibold text-[var(--ink)]">推荐上手流程：</p>
          <p>1. 先去顶部「全屋 3D 鸟瞰」生成 1 张满意的俯视锚点图</p>
          <p>2. 回到本页点击「放置机位」，拖动圆点与「↻」对准房间</p>
          <p>3. 分别用 Nano Banana 3 与 GPT-Image-2.6 Flare 出图对比</p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex flex-col gap-4">
      {/* Viewpoint Meta + Composer */}
      <div
        ref={composerRef}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 grid gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--ink-muted)]">
                机位名称
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onBlur={() => {
                  if (label.trim() && label.trim() !== viewpoint.label) {
                    persistMeta({ label: label.trim() });
                  }
                }}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--ink-muted)]">
                所在空间（可选或自定义）
              </label>
              <input
                type="text"
                list="room-type-options"
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                onBlur={() => {
                  const trimmed = roomType.trim();
                  if (trimmed && trimmed !== viewpoint.roomType) {
                    persistMeta({ roomType: trimmed });
                  }
                }}
                placeholder="如：衣帽间 / 儿童房"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)]"
              />
              <datalist id="room-type-options">
                {ROOM_TYPE_PRESETS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDeleteViewpoint}
            title="删除此机位"
            aria-label="删除此机位"
            className="mt-5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:border-red-300 hover:text-red-600"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
              空间大致尺寸（防 AI 画成豪宅）
            </label>
            <input
              type="text"
              value={dimensions}
              placeholder="如：4.2m × 4.6m，层高 2.75m"
              onChange={(e) => setDimensions(e.target.value)}
              onBlur={() => {
                if (dimensions.trim() !== viewpoint.dimensions) {
                  persistMeta({ dimensions: dimensions.trim() });
                }
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
              视角朝向说明（选填）
            </label>
            <input
              type="text"
              value={notes}
              placeholder="如：正对南向落地窗，左侧电视墙"
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes.trim() !== viewpoint.notes) {
                  persistMeta({ notes: notes.trim() });
                }
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* Optional future site photo */}
        <div className="mt-3 border-t border-[var(--border)] pt-2.5">
          <button
            type="button"
            onClick={() => setShowPhotoSlot((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            {showPhotoSlot ? (
              <ChevronUp className="size-3" />
            ) : (
              <ChevronDown className="size-3" />
            )}
            未来交房补传：该机位毛坯实拍图（选填，当前仅靠结构图也能生图）
          </button>
          {showPhotoSlot ? (
            <div className="mt-2 flex items-center gap-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--canvas)] p-2.5">
              {viewpoint.sitePhotoPath ? (
                <>
                  <img
                    src={fileUrl(viewpoint.sitePhotoPath)}
                    alt="毛坯实拍图"
                    className="h-14 w-20 rounded-md object-cover border border-[var(--border)]"
                  />
                  <div className="min-w-0 flex-1 text-[11px]">
                    <p className="font-medium text-[var(--ink)]">已绑定实拍图</p>
                    <p className="text-[var(--ink-muted)]">
                      生成时将严格锁定实拍层高、梁柱与窗户位置
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDeleteSitePhoto}
                    className="rounded-md border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:text-red-600"
                  >
                    移除
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => sitePhotoRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    <ImagePlus className="size-3.5" />
                    上传毛坯实拍图
                  </button>
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    目前没有也没关系，拿到房后再补
                  </span>
                </>
              )}
              <input
                ref={sitePhotoRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadSitePhoto(f);
                  if (sitePhotoRef.current) sitePhotoRef.current.value = "";
                }}
              />
            </div>
          ) : null}
        </div>

        {/* Inputs fed to AI */}
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[var(--ink)]">
              本次喂给 AI 的锚点与参考
            </span>
            <button
              type="button"
              onClick={onOpenStyleDna}
              className="text-[var(--accent)] hover:underline"
            >
              管理全屋参考图库
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">
              ✓ 机位标注结构图 ({viewpoint.angle}°)
            </span>
            {masterOverview ? (
              <button
                type="button"
                onClick={() => setUseMasterOverview((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  useMasterOverview
                    ? "border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--ink)]"
                    : "border-[var(--border)] bg-[var(--canvas)] text-[var(--ink-muted)] line-through"
                }`}
              >
                {useMasterOverview ? "✓" : "+"} 全屋 3D 鸟瞰锚点
              </button>
            ) : (
              <span className="rounded-full border border-dashed border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
                暂无 3D 鸟瞰锚点（推荐先生成）
              </span>
            )}
            <button
              type="button"
              onClick={() => extraInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <ImagePlus className="size-3" />
              临时喂参考图
            </button>
            <input
              ref={extraInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) setExtraFiles((prev) => [...prev, ...files]);
                if (extraInputRef.current) extraInputRef.current.value = "";
              }}
            />
          </div>

          {project.references.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {project.references.map((ref) => {
                const active = selectedRefIds.includes(ref.id);
                return (
                  <button
                    key={ref.id}
                    type="button"
                    onClick={() => toggleRef(ref.id)}
                    className={`relative size-11 overflow-clip rounded-lg border-2 transition ${
                      active
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                        : "border-[var(--border)] opacity-65 hover:opacity-100"
                    }`}
                    title={ref.originalName}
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
          ) : null}

          {extraFiles.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {extraFiles.map((f, i) => (
                <span
                  key={`${f.name}-${i}`}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--ink)]"
                >
                  {f.name}
                  <button
                    type="button"
                    onClick={() =>
                      setExtraFiles((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="text-[var(--ink-muted)] hover:text-red-600"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* Prompt + controls */}
        <div className="mt-3 space-y-2.5 border-t border-[var(--border)] pt-3">
          <div className="grid gap-2 sm:grid-cols-3">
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

            <select
              value={lighting}
              onChange={(e) => setLighting(e.target.value as LightingMood)}
              className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
            >
              {LIGHTING_MOOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="补充这个视角的想法（留空也会自动按全屋风格基因出图）：如 浅米色直排布艺沙发，右侧通顶白色玄关柜"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
          />

          <div className="flex flex-wrap gap-1.5">
            {VIEWPOINT_QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setInstruction((prev) =>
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
            onClick={handleGenerate}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-65"
          >
            {generating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                正在渲染「{viewpoint.label}」效果图…
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                生成第一人称效果图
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
      </div>

      {/* Render History */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold text-[var(--ink)]">
            此机位方案记录（{viewpointRenders.length}）
          </h3>
          {viewpointRenders.length >= 2 ? (
            <button
              type="button"
              onClick={() => openCompareFor(viewpointRenders[0])}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              <SlidersHorizontal className="size-3" />
              对比方案
            </button>
          ) : null}
        </div>

        {viewpointRenders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/70 py-10 text-center text-xs text-[var(--ink-muted)]">
            点击上方「生成第一人称效果图」，生成后可并排对比、滑块检查并多轮微调
          </div>
        ) : (
          viewpointRenders.map((render) => {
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
            const usedMaster =
              render.usedMasterOverview ??
              render.fullPrompt.includes("Whole-Home 3D Isometric Overview anchor");
            const isFinal = viewpoint.finalRenderId === render.id;
            const isIterOpen = iteratingRenderId === render.id;

            const lightboxItems: LightboxItem[] = viewpointRenders.map((r) => {
              const rv = versionMap.get(r.id) ?? "v?";
              return {
                id: r.id,
                url: fileUrl(r.imagePath),
                title: `${viewpoint.label} · ${rv}`,
                subtitle: `${modelShortName(r.modelKey)} · ${lightingLabel(r.lighting)} · ${r.promptSummary}`,
                downloadName: `${viewpoint.label}_${rv}.png`,
              };
            });
            const renderIdx = viewpointRenders.findIndex((r) => r.id === render.id);

            return (
              <article
                key={render.id}
                className={`overflow-clip rounded-2xl border bg-[var(--surface)] shadow-xs transition ${
                  isFinal
                    ? "border-[var(--gold)] ring-1 ring-[var(--gold)]/30"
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
                    alt={`${viewpoint.label} ${ver}`}
                    className="h-auto w-full object-cover"
                  />
                  <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                    <ZoomIn className="size-3" />
                    放大查看
                  </span>
                  <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {ver}
                      {rerunVer
                        ? ` · 同 ${rerunVer} 重跑`
                        : parentVer
                          ? ` · 基于 ${parentVer}`
                          : ""}
                    </span>
                    <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                      {modelShortName(render.modelKey)}
                    </span>
                    {isFinal ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[11px] font-semibold text-white">
                        <Star className="size-3 fill-white" />
                        定稿
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2.5 p-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                    <span className="truncate">
                      {lightingLabel(render.lighting)} · {render.promptSummary}
                    </span>
                    <span className="shrink-0">{formatTime(render.createdAt)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIteratingRenderId(isIterOpen ? null : render.id);
                        setIterateLighting(render.lighting);
                        setIterateText("");
                        setIterateFile(null);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        isIterOpen
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border)] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      }`}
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
                      onClick={() => openCompareFor(render)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                    >
                      <SlidersHorizontal className="size-3" />
                      对比
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFinal(render.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        isFinal
                          ? "border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]"
                          : "border-[var(--border)] text-[var(--ink)] hover:border-[var(--gold)]"
                      }`}
                    >
                      <Star
                        className={`size-3 ${isFinal ? "fill-[var(--gold)]" : ""}`}
                      />
                      {isFinal ? "已定稿" : "设为定稿"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          fileUrl(render.imagePath),
                          `${viewpoint.label}_${ver}.png`,
                        )
                      }
                      aria-label="下载效果图"
                      className="ml-auto inline-flex size-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      <Download className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRender(render.id)}
                      aria-label="删除效果图"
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
                        {render.userInstruction || "（未填额外补充，仅按全屋风格基因生成）"}
                      </p>
                      <p>
                        <strong className="text-[var(--ink)]">参数快照：</strong>
                        {render.modelId} · {render.aspectRatio} ·{" "}
                        {lightingLabel(render.lighting)} ·{" "}
                        {usedMaster ? "含全屋 3D 鸟瞰锚点" : "未含 3D 鸟瞰锚点"}
                        {render.referenceIds?.length
                          ? ` · 参考图 ${render.referenceIds.length} 张`
                          : ""}
                        {render.extraRefPaths?.length
                          ? ` · 临时图 ${render.extraRefPaths.length} 张`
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
                        placeholder="告诉 AI 保持构图不变，只改哪里：如 把沙发换成燕麦色布艺，电视墙取消木格栅，改成晚上开暖光灯"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={iterateModelKey}
                          onChange={(e) =>
                            setIterateModelKey(e.target.value as ModelKey)
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
                        >
                          <option value="gemini">Nano Banana 3</option>
                          <option value="gpt">GPT-Image-2.6 Flare</option>
                        </select>
                        <select
                          value={iterateLighting}
                          onChange={(e) =>
                            setIterateLighting(e.target.value as LightingMood)
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
                        >
                          {LIGHTING_MOOD_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => iterateFileRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--ink-muted)]"
                        >
                          <ImagePlus className="size-3" />
                          {iterateFile ? iterateFile.name.slice(0, 12) : "附材质图"}
                        </button>
                        <input
                          ref={iterateFileRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) =>
                            setIterateFile(e.target.files?.[0] ?? null)
                          }
                        />
                        <button
                          type="button"
                          disabled={iterating}
                          onClick={() => handleIterate(render)}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                        >
                          {iterating ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : null}
                          生成新版本
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>
    </aside>
  );
}
