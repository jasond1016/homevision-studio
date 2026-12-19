"use client";

import {
  Camera,
  Crosshair,
  Loader2,
  MousePointer2,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { fileUrl, readImageDimensions } from "@/lib/client-utils";
import { ROOM_TYPE_PRESETS } from "@/lib/presets";
import type { ProjectState, Viewpoint } from "@/lib/types";

interface FloorPlanCanvasProps {
  project: ProjectState;
  selectedViewpointId: string | null;
  onSelectViewpoint: (id: string) => void;
  onProjectChange: (next: ProjectState) => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

type ToolMode = "select" | "place";

interface DragState {
  id: string;
  kind: "move" | "rotate";
  x: number;
  y: number;
  angle: number;
}

export function FloorPlanCanvas({
  project,
  selectedViewpointId,
  onSelectViewpoint,
  onProjectChange,
  onToast,
}: FloorPlanCanvasProps) {
  const [toolMode, setToolMode] = useState<ToolMode>("select");
  const [placeRoomType, setPlaceRoomType] = useState<string>("客厅");
  const [uploading, setUploading] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const plan = project.floorPlan;

  async function uploadFloorPlan(file: File) {
    setUploading(true);
    try {
      const dims = await readImageDimensions(file);
      const fd = new FormData();
      fd.append("file", file);
      if (dims.width) fd.append("width", String(dims.width));
      if (dims.height) fd.append("height", String(dims.height));
      const res = await fetch("/api/floorplan", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "上传户型图失败", "err");
        return;
      }
      onProjectChange(data);
      onToast("户型结构图已载入，点击「放置机位」开始打视角钉", "ok");
    } catch {
      onToast("上传户型图失败，请检查网络", "err");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function loadSamplePlan() {
    setUploading(true);
    try {
      const res = await fetch("/api/floorplan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useSample: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "加载示例图失败", "err");
        return;
      }
      onProjectChange(data);
      onToast("已载入示例 115㎡ 纯原始结构图，可直接打机位或生成 3D 鸟瞰", "ok");
    } catch {
      onToast("加载示例图失败", "err");
    } finally {
      setUploading(false);
    }
  }

  async function removeFloorPlan() {
    const res = await fetch("/api/floorplan", { method: "DELETE" });
    if (res.ok) {
      onProjectChange(await res.json());
      onToast("已移除当前结构图", "ok");
    }
  }

  function clientToNormalized(clientX: number, clientY: number) {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    const y = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height));
    return { x, y, width: rect.width, height: rect.height };
  }

  async function handleCanvasClick(e: React.MouseEvent<HTMLDivElement>) {
    if (toolMode !== "place" || !plan || dragState) return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;

    const nextIdx = project.viewpoints.length + 1;
    const chosenRoom = placeRoomType.trim() || "客厅";
    const res = await fetch("/api/viewpoints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: `${chosenRoom} · 机位 ${nextIdx}`,
        roomType: chosenRoom,
        x: pt.x,
        y: pt.y,
        angle: 0,
        dimensions: "",
        notes: "",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "放置机位失败", "err");
      return;
    }
    onProjectChange(data.project);
    onSelectViewpoint(data.viewpoint.id);
    setToolMode("select");
    onToast(`已放置「${data.viewpoint.label}」，拖动箭头尖端圆点调整朝向`, "ok");
  }

  function startPinDrag(
    e: React.PointerEvent,
    vp: Viewpoint,
    kind: "move" | "rotate",
  ) {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    onSelectViewpoint(vp.id);
    setDragState({
      id: vp.id,
      kind,
      x: vp.x,
      y: vp.y,
      angle: vp.angle,
    });
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragState) return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;

    if (dragState.kind === "move") {
      setDragState((prev) => (prev ? { ...prev, x: pt.x, y: pt.y } : null));
    } else {
      const dx = (pt.x - dragState.x) * pt.width;
      const dy = (pt.y - dragState.y) * pt.height;
      const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      setDragState((prev) => (prev ? { ...prev, angle: Math.round(deg) } : null));
    }
  }

  async function endPinDrag() {
    if (!dragState) return;
    const finalDrag = dragState;
    setDragState(null);

    const res = await fetch(`/api/viewpoints/${finalDrag.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        x: finalDrag.x,
        y: finalDrag.y,
        angle: finalDrag.angle,
      }),
    });
    if (res.ok) {
      onProjectChange(await res.json());
    }
  }

  const getEffectiveVp = (vp: Viewpoint) =>
    dragState && dragState.id === vp.id
      ? { ...vp, x: dragState.x, y: dragState.y, angle: dragState.angle }
      : vp;

  if (!plan) {
    return (
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const f = e.dataTransfer.files?.[0];
          if (f) uploadFloorPlan(f);
        }}
        className={`arch-grid-bg flex min-h-[540px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
          isDraggingFile
            ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
            : "border-[var(--border)]"
        }`}
      >
        <div className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          <Upload className="size-6 text-[var(--accent)]" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          先上传你的原始户型结构图
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
          支持纯结构图（无家具）、开发商彩平图或设计师 CAD 导出的 PNG / JPG / WebP / SVG。上传后即可在图上放置机位钉，直出第一人称效果图或全屋 3D 鸟瞰图。
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[var(--accent)] disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            上传户型结构图
          </button>

          <button
            type="button"
            disabled={uploading}
            onClick={loadSamplePlan}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            <Sparkles className="size-4 text-[var(--accent)]" />
            加载示例结构图体验
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadFloorPlan(f);
          }}
        />
      </section>
    );
  }

  return (
    <section className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setToolMode("select")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              toolMode === "select"
                ? "bg-[var(--ink)] text-white"
                : "bg-[var(--canvas)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <MousePointer2 className="size-3.5" />
            选中 / 拖拽调整
          </button>
          <button
            type="button"
            onClick={() => setToolMode("place")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              toolMode === "place"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
            }`}
          >
            <Plus className="size-3.5" />
            放置机位
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden truncate max-w-[160px] text-[11px] text-[var(--ink-muted)] sm:inline">
            {plan.originalName}
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            {uploading ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Upload className="size-3" />
            )}
            替换
          </button>
          <button
            type="button"
            onClick={removeFloorPlan}
            title="移除户型图"
            aria-label="移除户型图"
            className="inline-flex size-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:border-red-300 hover:text-red-600"
          >
            <Trash2 className="size-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadFloorPlan(f);
            }}
          />
        </div>
      </div>

      {/* Interactive Canvas */}
      <div className="arch-grid-bg relative p-4 sm:p-6">
        {toolMode === "place" ? (
          <div className="mb-3 space-y-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/60 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--accent)]">
              <Crosshair className="size-3.5" />
              先选要放置的空间类型，再点击户型图对应位置：
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {ROOM_TYPE_PRESETS.slice(0, 11).map((rt) => (
                <button
                  key={rt}
                  type="button"
                  onClick={() => setPlaceRoomType(rt)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    placeRoomType === rt
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {rt}
                </button>
              ))}
              <input
                type="text"
                value={placeRoomType}
                onChange={(e) => setPlaceRoomType(e.target.value)}
                placeholder="或输入自定义"
                className="w-28 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        ) : null}

        <div
          ref={containerRef}
          onClick={handleCanvasClick}
          onPointerMove={handlePointerMove}
          onPointerUp={endPinDrag}
          onPointerCancel={endPinDrag}
          className={`relative mx-auto w-full select-none overflow-visible rounded-xl border border-[var(--border)] bg-white shadow-sm ${
            toolMode === "place" ? "cursor-crosshair" : "cursor-default"
          }`}
        >
          <img
            src={fileUrl(plan.path)}
            alt={plan.originalName}
            draggable={false}
            className="pointer-events-none h-auto w-full rounded-xl"
          />

          {/* Interactive SVG Overlay */}
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            {project.viewpoints.map((rawVp) => {
              const vp = getEffectiveVp(rawVp);
              const selected = vp.id === selectedViewpointId;
              const cx = vp.x * 1000;
              const cy = vp.y * 1000;
              const rad = (vp.angle * Math.PI) / 180;
              const half = (32.5 * Math.PI) / 180;
              const coneR = selected ? 145 : 100;

              const x1 = cx + Math.cos(rad - half) * coneR;
              const y1 = cy + Math.sin(rad - half) * coneR;
              const x2 = cx + Math.cos(rad + half) * coneR;
              const y2 = cy + Math.sin(rad + half) * coneR;

              return (
                <g key={vp.id}>
                  <path
                    d={`M ${cx} ${cy} L ${x1} ${y1} A ${coneR} ${coneR} 0 0 1 ${x2} ${y2} Z`}
                    fill={
                      selected
                        ? "rgba(184, 107, 75, 0.28)"
                        : "rgba(31, 29, 26, 0.1)"
                    }
                    stroke={
                      selected
                        ? "rgba(184, 107, 75, 0.85)"
                        : "rgba(31, 29, 26, 0.3)"
                    }
                    strokeWidth={selected ? 2 : 1.2}
                    strokeDasharray={selected ? "6 4" : undefined}
                  />
                  <line
                    x1={cx}
                    y1={cy}
                    x2={cx + Math.cos(rad) * coneR}
                    y2={cy + Math.sin(rad) * coneR}
                    stroke={selected ? "#B86B4B" : "#5A534B"}
                    strokeWidth={selected ? 2.5 : 1.5}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>

          {/* HTML Camera Pins & Rotate Handles (un-distorted circles regardless of aspect ratio) */}
          {project.viewpoints.map((rawVp, idx) => {
            const vp = getEffectiveVp(rawVp);
            const selected = vp.id === selectedViewpointId;
            const finalizedRender = vp.finalRenderId
              ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
              : undefined;
            const rad = (vp.angle * Math.PI) / 180;
            const handleDistPct = selected ? 13 : 9.5;
            const handleLeft = Math.max(
              2,
              Math.min(98, vp.x * 100 + Math.cos(rad) * handleDistPct),
            );
            const handleTop = Math.max(
              2,
              Math.min(98, vp.y * 100 + Math.sin(rad) * handleDistPct),
            );

            return (
              <div key={vp.id}>
                {/* Hover preview thumbnail */}
                {hoveredId === vp.id && finalizedRender && !dragState ? (
                  <div
                    className="pointer-events-none absolute z-30 w-44 -translate-x-1/2 -translate-y-full overflow-clip rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl"
                    style={{
                      left: `${vp.x * 100}%`,
                      top: `calc(${vp.y * 100}% - 22px)`,
                    }}
                  >
                    <img
                      src={fileUrl(finalizedRender.imagePath)}
                      alt={vp.label}
                      className="aspect-[16/10] w-full object-cover"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                      <span className="truncate font-medium">{vp.label}</span>
                      <span className="shrink-0 text-[var(--gold)]">已定稿</span>
                    </div>
                  </div>
                ) : null}

                {/* Rotation handle */}
                {selected ? (
                  <button
                    type="button"
                    aria-label={`旋转${vp.label}朝向`}
                    title="拖拽旋转朝向"
                    onPointerDown={(e) => startPinDrag(e, vp, "rotate")}
                    className="absolute z-20 flex size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 border-white bg-[var(--accent)] text-[10px] font-bold text-white shadow-md active:cursor-grabbing touch-none"
                    style={{ left: `${handleLeft}%`, top: `${handleTop}%` }}
                  >
                    ↻
                  </button>
                ) : null}

                {/* Pin body */}
                <button
                  type="button"
                  onPointerDown={(e) => startPinDrag(e, vp, "move")}
                  onPointerEnter={() => setHoveredId(vp.id)}
                  onPointerLeave={() => setHoveredId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectViewpoint(vp.id);
                  }}
                  style={{ left: `${vp.x * 100}%`, top: `${vp.y * 100}%` }}
                  className={`absolute z-10 flex -translate-x-1/2 -translate-y-1/2 cursor-move items-center gap-1 rounded-full border-2 px-2 py-1 text-xs font-semibold shadow-md transition touch-none ${
                    selected
                      ? "scale-105 border-white bg-[var(--accent)] text-white"
                      : finalizedRender
                        ? "border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--ink)] hover:scale-105"
                        : "border-white bg-[var(--ink)] text-white hover:scale-105"
                  }`}
                >
                  {finalizedRender ? (
                    <Star className="size-3 fill-[var(--gold)] text-[var(--gold)]" />
                  ) : (
                    <Camera className="size-3" />
                  )}
                  <span className="whitespace-nowrap">{idx + 1}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom quick viewpoint strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {project.viewpoints.length === 0 ? (
              <span>提示：点击上方「放置机位」，在客厅、主卧或玄关标记你的观察视角</span>
            ) : (
              project.viewpoints.map((vp, idx) => {
                const selected = vp.id === selectedViewpointId;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => onSelectViewpoint(vp.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>
                      {idx + 1}. {vp.label}
                    </span>
                    {vp.finalRenderId ? (
                      <Star className="size-3 fill-[var(--gold)] text-[var(--gold)]" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
          <span className="text-[11px] opacity-80">
            拖动圆点改位置 · 拖动「↻」改朝向
          </span>
        </div>
      </div>
    </section>
  );
}
