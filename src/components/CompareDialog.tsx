"use client";

import { Columns2, MoveHorizontal, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ModalDialog } from "./ModalDialog";

export interface CompareOption {
  id: string;
  label: string;
  url: string;
}

interface CompareDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  options: CompareOption[];
  initialLeftId?: string;
  initialRightId?: string;
}

export function CompareDialog({
  open,
  onClose,
  title,
  options,
  initialLeftId,
  initialRightId,
}: CompareDialogProps) {
  const [mode, setMode] = useState<"slider" | "side">("slider");
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [pos, setPos] = useState(50);
  const stageRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!open || options.length === 0) return;
    setLeftId(initialLeftId || options[0]?.id || "");
    setRightId(initialRightId || options[1]?.id || options[0]?.id || "");
    setPos(50);
  }, [open, options, initialLeftId, initialRightId]);

  const leftOpt = options.find((o) => o.id === leftId) ?? options[0];
  const rightOpt = options.find((o) => o.id === rightId) ?? options[0];

  const updateSliderFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.max(0, Math.min(100, next)));
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="wide"
      titleId="compare-dialog-title"
      title={title}
      subtitle="左右拖动滑块或切换并排视图，检查墙体结构、门窗位置与风格细节差异"
      headerActions={
        <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("slider")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
              mode === "slider"
                ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                : "text-[var(--ink-muted)]"
            }`}
          >
            <SlidersHorizontal className="size-3.5" />
            滑块
          </button>
          <button
            type="button"
            onClick={() => setMode("side")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
              mode === "side"
                ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                : "text-[var(--ink-muted)]"
            }`}
          >
            <Columns2 className="size-3.5" />
            并排
          </button>
        </div>
      }
    >
      <div className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <span className="shrink-0 font-medium text-[var(--ink)]">左侧 / 底图</span>
            <select
              value={leftOpt?.id ?? ""}
              onChange={(e) => setLeftId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <span className="shrink-0 font-medium text-[var(--ink)]">右侧 / 对比图</span>
            <select
              value={rightOpt?.id ?? ""}
              onChange={(e) => setRightId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {leftOpt && rightOpt ? (
          mode === "slider" ? (
            <div
              ref={stageRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                updateSliderFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                updateSliderFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              className="relative mx-auto aspect-[16/10] max-h-[68dvh] w-full cursor-ew-resize select-none overflow-clip rounded-2xl border border-[var(--border)] bg-[#1f1d1a]/5 touch-none"
            >
              <img
                src={rightOpt.url}
                alt={rightOpt.label}
                draggable={false}
                className="pointer-events-none size-full object-contain"
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
              >
                <img
                  src={leftOpt.url}
                  alt={leftOpt.label}
                  draggable={false}
                  className="size-full object-contain bg-[var(--canvas)]"
                />
              </div>

              <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white">
                {leftOpt.label}
              </span>
              <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white">
                {rightOpt.label}
              </span>

              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)]"
                style={{ left: `${pos}%` }}
              >
                <div className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white bg-[var(--accent)] text-white shadow-lg">
                  <MoveHorizontal className="size-4" />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {[leftOpt, rightOpt].map((opt, idx) => (
                <figure
                  key={`${opt.id}-${idx}`}
                  className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--canvas)]"
                >
                  <div className="aspect-[16/10] w-full bg-[#1f1d1a]/5">
                    <img
                      src={opt.url}
                      alt={opt.label}
                      className="size-full object-contain"
                    />
                  </div>
                  <figcaption className="border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)]">
                    {opt.label}
                  </figcaption>
                </figure>
              ))}
            </div>
          )
        ) : null}
      </div>
    </ModalDialog>
  );
}
