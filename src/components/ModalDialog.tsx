"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleId: string;
  variant?: "default" | "wide" | "drawer";
  headerActions?: ReactNode;
  children: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  variant = "default",
  headerActions,
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for browsers without `closedby` attribute support
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    const handleCancel = () => {
      onClose();
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    if ("closedBy" in HTMLDialogElement.prototype) {
      return () => {
        dialog.removeEventListener("close", handleClose);
        dialog.removeEventListener("cancel", handleCancel);
      };
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose]);

  const variantClass =
    variant === "wide"
      ? "dialog-wide"
      : variant === "drawer"
        ? "dialog-drawer"
        : "";

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={variantClass}
      // React passes custom HTML attributes cleanly in lowercase
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)] px-6 py-4">
        <div className="min-w-0">
          <h1
            id={titleId}
            className="truncate text-lg font-semibold tracking-tight text-[var(--ink)]"
          >
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {headerActions}
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="关闭窗口"
            className="inline-flex size-8 items-center justify-center rounded-full border border-transparent text-[var(--ink-muted)] transition hover:border-[var(--border)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
      <div className="scroll-panel min-h-0 flex-1">{children}</div>
    </dialog>
  );
}
