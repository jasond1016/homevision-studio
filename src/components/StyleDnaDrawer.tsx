"use client";

import { ImagePlus, Loader2, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fileUrl } from "@/lib/client-utils";
import {
  EXCLUSION_CHIPS,
  FLOORING_CHIPS,
  LIGHTING_PREF_CHIPS,
  STYLE_PRESETS,
  WALL_CABINET_CHIPS,
} from "@/lib/presets";
import type { ProjectState, StyleDNA } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";

interface StyleDnaDrawerProps {
  open: boolean;
  onClose: () => void;
  project: ProjectState;
  onProjectChange: (next: ProjectState) => void;
  onToast: (msg: string, tone?: "ok" | "err") => void;
}

export function StyleDnaDrawer({
  open,
  onClose,
  project,
  onProjectChange,
  onToast,
}: StyleDnaDrawerProps) {
  const [draft, setDraft] = useState<StyleDNA>(project.styleDna);
  const [projectName, setProjectName] = useState(project.name);
  const [customExclusion, setCustomExclusion] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(structuredClone(project.styleDna));
    setProjectName(project.name);
    setCustomExclusion("");
  }, [open, project]);

  const toggleStyle = (style: string) => {
    setDraft((prev) => ({
      ...prev,
      styles: prev.styles.includes(style)
        ? prev.styles.filter((s) => s !== style)
        : [...prev.styles, style],
    }));
  };

  const toggleExclusion = (item: string) => {
    setDraft((prev) => ({
      ...prev,
      exclusions: prev.exclusions.includes(item)
        ? prev.exclusions.filter((s) => s !== item)
        : [...prev.exclusions, item],
    }));
  };

  const addCustomExclusion = () => {
    const val = customExclusion.trim();
    if (!val) return;
    if (!draft.exclusions.includes(val)) {
      setDraft((prev) => ({ ...prev, exclusions: [...prev.exclusions, val] }));
    }
    setCustomExclusion("");
  };

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/project", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim() || project.name,
          styleDna: draft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "保存风格基因失败", "err");
        return;
      }
      onProjectChange(data);
      onToast("已保存全屋风格基因，后续生成将自动注入", "ok");
      onClose();
    } catch {
      onToast("保存失败，请检查本地服务", "err");
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    let latest = project;
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/references", {
          method: "POST",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) {
          onToast(data.error || `上传 ${file.name} 失败`, "err");
          continue;
        }
        latest = data;
      }
      onProjectChange(latest);
      onToast("参考图已加入全屋素材库", "ok");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDeleteRef(id: string) {
    try {
      const res = await fetch(`/api/references?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        onProjectChange(data);
        onToast("已移除参考图", "ok");
      }
    } catch {
      onToast("删除失败", "err");
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="drawer"
      titleId="style-dna-title"
      title="全屋风格基因 & 参考图库"
      subtitle="每次生成 3D 鸟瞰图或单机位视角图时，自动带入以下全屋统一审美约束"
    >
      <div className="space-y-6 p-6">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
            方案名称
          </label>
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-[var(--ink)]">
            主风格倾向（可多选组合）
          </div>
          <div className="flex flex-wrap gap-2">
            {STYLE_PRESETS.map((style) => {
              const active = draft.styles.includes(style);
              return (
                <button
                  key={style}
                  type="button"
                  onClick={() => toggleStyle(style)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  }`}
                >
                  {style}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
            地面通铺方案
          </label>
          <input
            type="text"
            value={draft.flooring}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, flooring: e.target.value }))
            }
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FLOORING_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, flooring: chip }))}
                className="rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
            墙面与全屋定制柜体
          </label>
          <input
            type="text"
            value={draft.wallsAndCabinets}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, wallsAndCabinets: e.target.value }))
            }
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {WALL_CABINET_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, wallsAndCabinets: chip }))
                }
                className="rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
            灯光与吊顶偏好
          </label>
          <input
            type="text"
            value={draft.lightingPreference}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                lightingPreference: e.target.value,
              }))
            }
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {LIGHTING_PREF_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, lightingPreference: chip }))
                }
                className="rounded-md bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-[var(--ink)]">
            明确避坑项（不要出现的元素）
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXCLUSION_CHIPS.map((item) => {
              const active = draft.exclusions.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleExclusion(item)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                    active
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {active ? "× " : "+ "}
                  {item}
                </button>
              );
            })}
            {draft.exclusions
              .filter((ex) => !EXCLUSION_CHIPS.includes(ex))
              .map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => toggleExclusion(ex)}
                  className="rounded-full border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] text-red-700"
                >
                  × {ex}
                </button>
              ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={customExclusion}
              onChange={(e) => setCustomExclusion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomExclusion();
                }
              }}
              placeholder="添加自定义避坑项，如：不要开放式玻璃酒柜"
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={addCustomExclusion}
              className="shrink-0 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              添加
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
            个人补充说明
          </label>
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, notes: e.target.value }))
            }
            placeholder="例如：家里有猫，沙发优先防抓布艺，全屋尽量少开放格方便清洁"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="border-t border-[var(--border)] pt-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold text-[var(--ink)]">
                全屋灵感参考图库（{project.references.length}）
              </h2>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                上传小红书或喜欢的效果图，生图时可按需勾选喂给 AI 学习配色与质感
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              上传参考图
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => handleUploadFiles(e.target.files)}
            />
          </div>

          {project.references.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--canvas)] py-8 text-xs text-[var(--ink-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <UploadCloud className="size-6 opacity-70" />
              <span>点击上传心仪的装修参考图（支持多选）</span>
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {project.references.map((ref) => (
                <div
                  key={ref.id}
                  className="group relative aspect-square overflow-clip rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]"
                >
                  <img
                    src={fileUrl(ref.path)}
                    alt={ref.originalName}
                    className="size-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteRef(ref.id)}
                    aria-label="删除参考图"
                    className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100 hover:bg-red-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 -mx-6 -mb-6 flex items-center justify-end gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink)] px-5 py-2 text-xs font-medium text-white transition hover:bg-[var(--accent)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            保存全屋风格基因
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
