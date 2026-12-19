"use client";

import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { useEffect } from "react";
import { triggerDownload } from "@/lib/client-utils";
import { ModalDialog } from "./ModalDialog";

export interface LightboxItem {
  id: string;
  url: string;
  title: string;
  subtitle?: string;
  downloadName?: string;
}

interface ImageLightboxProps {
  open: boolean;
  items: LightboxItem[];
  index: number;
  onIndexChange: (next: number) => void;
  onClose: () => void;
}

export function ImageLightbox({
  open,
  items,
  index,
  onIndexChange,
  onClose,
}: ImageLightboxProps) {
  const safeIndex =
    items.length > 0 ? Math.max(0, Math.min(items.length - 1, index)) : 0;
  const current = items[safeIndex];

  useEffect(() => {
    if (!open || items.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        onIndexChange((safeIndex - 1 + items.length) % items.length);
      } else if (e.key === "ArrowRight") {
        onIndexChange((safeIndex + 1) % items.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items.length, safeIndex, onIndexChange]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="wide"
      titleId="image-lightbox-title"
      title={current ? current.title : "大图预览"}
      subtitle={
        current
          ? `${items.length > 1 ? `${safeIndex + 1} / ${items.length} · ` : ""}${current.subtitle ?? ""}`
          : undefined
      }
      headerActions={
        current ? (
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                current.url,
                current.downloadName || `${current.title}.png`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <Download className="size-3.5" />
            下载原图
          </button>
        ) : null
      }
    >
      {current ? (
        <div className="relative flex min-h-[58dvh] items-center justify-center bg-[#181614] p-4 sm:p-6">
          <img
            src={current.url}
            alt={current.title}
            className="max-h-[78dvh] w-auto max-w-full rounded-lg object-contain shadow-2xl"
          />
          {items.length > 1 ? (
            <>
              <button
                type="button"
                aria-label="上一张"
                onClick={() =>
                  onIndexChange((safeIndex - 1 + items.length) % items.length)
                }
                className="absolute top-1/2 left-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                type="button"
                aria-label="下一张"
                onClick={() => onIndexChange((safeIndex + 1) % items.length)}
                className="absolute top-1/2 right-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30"
              >
                <ChevronRight className="size-5" />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </ModalDialog>
  );
}
