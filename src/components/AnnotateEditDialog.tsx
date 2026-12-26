"use client";

import {
  Brush,
  Eraser,
  ImagePlus,
  Loader2,
  Square,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fileUrl } from "@/lib/client-utils";
import { LIGHTING_MOOD_OPTIONS } from "@/lib/presets";
import type {
  LightingMood,
  ModelKey,
  ProjectState,
  PublicApiSettings,
  RenderItem,
} from "@/lib/types";
import { ModalDialog } from "./ModalDialog";

type DrawTool = "rect" | "brush";

interface Point {
  x: number;
  y: number;
}

type Stroke =
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "brush"; points: Point[]; size: number };

interface AnnotateEditDialogProps {
  open: boolean;
  onClose: () => void;
  render: RenderItem | null;
  settings: PublicApiSettings | null;
  onGenerated: (nextProject: ProjectState) => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

export function AnnotateEditDialog({
  open,
  onClose,
  render,
  settings,
  onGenerated,
  onOpenSettings,
  onToast,
}: AnnotateEditDialogProps) {
  const [tool, setTool] = useState<DrawTool>("rect");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<Stroke | null>(null);
  const [instruction, setInstruction] = useState("");
  const [modelKey, setModelKey] = useState<ModelKey>("gemini");
  const [lightingMode, setLightingMode] = useState<"keep" | LightingMood>("keep");
  const [materialFile, setMaterialFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [imgDims, setImgDims] = useState({ w: 1200, h: 750 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<Point | null>(null);

  useEffect(() => {
    if (!open || !render) return;
    setStrokes([]);
    setActiveStroke(null);
    setInstruction("");
    setModelKey(render.modelKey || settings?.defaultModel || "gemini");
    setLightingMode("keep");
    setMaterialFile(null);
    setErrorMsg("");

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      setImgDims({ w: img.naturalWidth || 1200, h: img.naturalHeight || 750 });
    };
    img.src = fileUrl(render.imagePath);
  }, [open, render, settings?.defaultModel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = imgDims.w;
    canvas.height = imgDims.h;
    ctx.clearRect(0, 0, imgDims.w, imgDims.h);

    const all = activeStroke ? [...strokes, activeStroke] : strokes;
    const unit = Math.min(imgDims.w, imgDims.h);
    const strokeW = Math.max(4, unit * 0.006);

    for (const s of all) {
      if (s.kind === "rect") {
        ctx.save();
        ctx.fillStyle = "rgba(249, 115, 22, 0.22)";
        ctx.strokeStyle = "#F97316";
        ctx.lineWidth = strokeW;
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        ctx.restore();
      } else if (s.points.length > 0) {
        ctx.save();
        ctx.strokeStyle = "rgba(249, 115, 22, 0.72)";
        ctx.lineWidth = s.size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        if (s.points.length === 1) {
          ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [strokes, activeStroke, imgDims]);

  function pointerToCanvas(e: React.PointerEvent<HTMLCanvasElement>): Point | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = pointerToCanvas(e);
    if (!pt) return;
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    if (tool === "rect") {
      dragStartRef.current = pt;
      setActiveStroke({ kind: "rect", x: pt.x, y: pt.y, w: 0, h: 0 });
    } else {
      const size = Math.max(18, Math.min(imgDims.w, imgDims.h) * 0.036);
      setActiveStroke({ kind: "brush", points: [pt], size });
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!activeStroke) return;
    const pt = pointerToCanvas(e);
    if (!pt) return;
    if (activeStroke.kind === "rect" && dragStartRef.current) {
      const sx = dragStartRef.current.x;
      const sy = dragStartRef.current.y;
      setActiveStroke({
        kind: "rect",
        x: Math.min(sx, pt.x),
        y: Math.min(sy, pt.y),
        w: Math.abs(pt.x - sx),
        h: Math.abs(pt.y - sy),
      });
    } else if (activeStroke.kind === "brush") {
      setActiveStroke({
        ...activeStroke,
        points: [...activeStroke.points, pt],
      });
    }
  }

  function handlePointerUp() {
    if (!activeStroke) return;
    dragStartRef.current = null;
    if (
      activeStroke.kind === "rect" &&
      (activeStroke.w < 12 || activeStroke.h < 12)
    ) {
      setActiveStroke(null);
      return;
    }
    setStrokes((prev) => [...prev, activeStroke]);
    setActiveStroke(null);
  }

  async function exportCompositedMarkupBlob(): Promise<Blob | null> {
    if (!render || !imgRef.current || strokes.length === 0) return null;
    const overlay = canvasRef.current;
    if (!overlay) return null;

    const maxDim = 2560;
    const scale = Math.min(1, maxDim / Math.max(imgDims.w, imgDims.h));
    const outW = Math.round(imgDims.w * scale);
    const outH = Math.round(imgDims.h * scale);

    const merged = document.createElement("canvas");
    merged.width = outW;
    merged.height = outH;
    const ctx = merged.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(imgRef.current, 0, 0, outW, outH);
    ctx.drawImage(overlay, 0, 0, outW, outH);

    return new Promise((resolve) => {
      merged.toBlob((blob) => resolve(blob), "image/jpeg", 0.94);
    });
  }

  async function handleSubmit() {
    if (!render) return;
    if (!settings?.hasApiKey || !settings?.baseUrl) {
      onToast("请先在右上角「API 设置」中配置中转站", "err");
      onOpenSettings();
      return;
    }
    if (!instruction.trim()) {
      setErrorMsg("请先写一句话描述要把圈选区域改成什么");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");
    try {
      const markupBlob = await exportCompositedMarkupBlob();
      const fd = new FormData();
      fd.append("mode", "iterate");
      fd.append("parentRenderId", render.id);
      fd.append("viewpointId", render.viewpointId ?? "");
      fd.append("modelKey", modelKey);
      fd.append("aspectRatio", render.aspectRatio);
      if (lightingMode !== "keep") {
        fd.append("lighting", lightingMode);
      }
      fd.append("instruction", instruction.trim());
      if (markupBlob) {
        fd.append("markupImage", markupBlob, "markup-guide.jpg");
      }
      if (materialFile) {
        fd.append("extraRefFiles", materialFile);
      }

      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          [data.error, data.suggestion].filter(Boolean).join(" — ") || "修改失败",
        );
        return;
      }
      onGenerated(data.project);
      onToast("局部圈画修改已完成，已生成新版本", "ok");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "请求失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="wide"
      titleId="annotate-edit-title"
      title="圈画批注局部改图"
      subtitle="用橙色框或画笔圈出要改的位置，AI 会同时参考原图与批注图，只改动橙色标记区域"
      headerActions={
        <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTool("rect")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
              tool === "rect"
                ? "bg-orange-500 text-white"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Square className="size-3.5" />
            框选
          </button>
          <button
            type="button"
            onClick={() => setTool("brush")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
              tool === "brush"
                ? "bg-orange-500 text-white"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Brush className="size-3.5" />
            涂抹
          </button>
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => setStrokes((prev) => prev.slice(0, -1))}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
            title="撤销上一笔"
          >
            <Undo2 className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => setStrokes([])}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[var(--ink-muted)] hover:text-red-600 disabled:opacity-40"
            title="清空标注"
          >
            <Eraser className="size-3.5" />
          </button>
        </div>
      }
    >
      {render ? (
        <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex items-center justify-center rounded-2xl border border-[var(--border)] bg-[#1f1d1a]/5 p-3">
            <div className="relative inline-block max-h-[66dvh] overflow-clip rounded-xl shadow-sm">
              <img
                src={fileUrl(render.imagePath)}
                alt="待圈画修改效果图"
                draggable={false}
                className="max-h-[66dvh] w-auto select-none object-contain"
              />
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="absolute inset-0 size-full cursor-crosshair touch-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-orange-200 bg-orange-50/75 px-3 py-2 text-[11px] leading-relaxed text-orange-950">
              {strokes.length > 0
                ? `已标记 ${strokes.length} 处橙色修改区域。生成时会自动把干净原图作为底图，橙色线不会出现在结果图中。`
                : "在左侧图上拖拽框选或涂抹需要调整的区域（不画标记也可以直接输入全局修改指令）。"}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                要把标记处改成什么？
              </label>
              <textarea
                rows={4}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="例如：把橙色框内的木格栅背景墙改成纯白哑光留白墙面；或把这里改成半透明长虹玻璃推拉门"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                  模型
                </label>
                <select
                  value={modelKey}
                  onChange={(e) => setModelKey(e.target.value as ModelKey)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs"
                >
                  <option value="gemini">Nano Banana 3</option>
                  <option value="gpt">GPT-Image-2.6 Flare</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                  光照
                </label>
                <select
                  value={lightingMode}
                  onChange={(e) =>
                    setLightingMode(e.target.value as "keep" | LightingMood)
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-2 text-xs"
                >
                  <option value="keep">保持原光照</option>
                  {LIGHTING_MOOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <ImagePlus className="size-3.5" />
              {materialFile
                ? `已附参考图：${materialFile.name.slice(0, 18)}`
                : "附加参考材质/家具图（选填）"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => setMaterialFile(e.target.files?.[0] ?? null)}
            />

            {errorMsg ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {errorMsg}
              </div>
            ) : null}

            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-orange-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  正在按圈画区域重绘…
                </>
              ) : (
                "生成局部修改新版本"
              )}
            </button>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
