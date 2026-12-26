"use client";

import {
  AlertCircle,
  Box,
  CheckCircle2,
  Compass,
  CopyPlus,
  LayoutGrid,
  Loader2,
  Palette,
  Plus,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  ProjectState,
  ProjectSummary,
  PublicApiSettings,
  RenderItem,
} from "@/lib/types";
import { AnnotateEditDialog } from "./AnnotateEditDialog";
import { BrandLogoMark } from "./BrandLogo";
import { CompareDialog, type CompareOption } from "./CompareDialog";
import { FloorPlanCanvas } from "./FloorPlanCanvas";
import { ImageLightbox, type LightboxItem } from "./ImageLightbox";
import { OverviewStudio } from "./OverviewStudio";
import { SettingsDialog } from "./SettingsDialog";
import { StyleDnaDrawer } from "./StyleDnaDrawer";
import { SummaryBoard } from "./SummaryBoard";
import { ViewpointWorkspace } from "./ViewpointWorkspace";

type TabKey = "plan" | "overview" | "summary";

interface ToastState {
  message: string;
  tone: "ok" | "err";
}

export function StudioApp() {
  const [project, setProject] = useState<ProjectState | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("default");
  const [settings, setSettings] = useState<PublicApiSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>("plan");
  const [selectedViewpointId, setSelectedViewpointId] = useState<string | null>(
    null,
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [styleDnaOpen, setStyleDnaOpen] = useState(false);
  const [annotateRender, setAnnotateRender] = useState<RenderItem | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    items: LightboxItem[];
    index: number;
  }>({ open: false, items: [], index: 0 });
  const [compareState, setCompareState] = useState<{
    open: boolean;
    title: string;
    options: CompareOption[];
    leftId?: string;
    rightId?: string;
  }>({ open: false, title: "", options: [] });
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: "ok" | "err" = "ok") => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/project").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
      fetch("/api/projects").then((r) => r.json()),
    ])
      .then(([proj, cfg, list]) => {
        if (!active) return;
        setProject(proj);
        setSettings(cfg);
        if (list?.activeId) setActiveProjectId(list.activeId);
        if (Array.isArray(list?.projects)) setProjects(list.projects);
        if (proj?.viewpoints?.length > 0) {
          setSelectedViewpointId(proj.viewpoints[0].id);
        }
      })
      .catch(() => {
        if (active) showToast("读取本地数据失败，请刷新重试", "err");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleProjectChange = useCallback((next: ProjectState) => {
    setProject(next);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
              ...p,
              name: next.name,
              updatedAt: next.updatedAt,
              viewpointCount: next.viewpoints.length,
              finalizedCount: next.viewpoints.filter((v) => Boolean(v.finalRenderId)).length,
            }
          : p,
      ),
    );
    setSelectedViewpointId((prev) => {
      if (prev && next.viewpoints.some((v) => v.id === prev)) return prev;
      return next.viewpoints[0]?.id ?? null;
    });
  }, [activeProjectId]);

  async function handleSwitchScheme(nextId: string) {
    if (nextId === activeProjectId) return;
    const res = await fetch("/api/projects/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: nextId }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "切换方案失败", "err");
      return;
    }
    setActiveProjectId(data.activeId);
    setProjects(data.projects);
    setProject(data.project);
    setSelectedViewpointId(data.project.viewpoints[0]?.id ?? null);
    showToast(`已切换到方案「${data.project.name}」`, "ok");
  }

  async function handleCreateScheme(cloneFromActive: boolean) {
    const defaultName = cloneFromActive
      ? `${project?.name || "方案"}（副本）`
      : "新装修方案";
    const name = window.prompt(
      cloneFromActive
        ? "输入克隆后的新方案名称（例如：暖木原木对比版）："
        : "输入新方案名称：",
      defaultName,
    );
    if (!name || !name.trim()) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), cloneFromActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "创建方案失败", "err");
      return;
    }
    setActiveProjectId(data.activeId);
    setProjects(data.projects);
    setProject(data.project);
    setSelectedViewpointId(data.project.viewpoints[0]?.id ?? null);
    showToast(
      cloneFromActive
        ? `已克隆为新方案「${data.project.name}」，可去「风格基因」改主调对比`
        : `已新建空白方案「${data.project.name}」`,
      "ok",
    );
  }

  async function handleDeleteCurrentScheme() {
    if (projects.length <= 1 || !project) return;
    if (!window.confirm(`确定删除当前方案「${project.name}」吗？共用图片不会被误删。`)) {
      return;
    }
    const res = await fetch(`/api/projects/${encodeURIComponent(activeProjectId)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "删除方案失败", "err");
      return;
    }
    setActiveProjectId(data.activeId);
    setProjects(data.projects);
    setProject(data.project);
    setSelectedViewpointId(data.project.viewpoints[0]?.id ?? null);
    showToast(`已删除方案，当前切换为「${data.project.name}」`, "ok");
  }

  const openLightbox = useCallback((items: LightboxItem[], index: number) => {
    setLightboxState({ open: true, items, index });
  }, []);

  const selectedViewpoint =
    project?.viewpoints.find((v) => v.id === selectedViewpointId) ?? null;

  const isApiReady = Boolean(settings?.baseUrl && settings?.hasApiKey);
  const finalizedCount =
    project?.viewpoints.filter((v) => v.finalRenderId).length ?? 0;

  if (loading || !project) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--canvas)] text-sm text-[var(--ink-muted)]">
        <BrandLogoMark className="size-12" />
        <div className="flex items-center gap-2">
          <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
          <span>正在载入栖境 · HomeVision 工作台…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--canvas)]">
      {/* Top navigation bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <BrandLogoMark className="size-10 transition-transform duration-200 hover:scale-[1.03]" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold tracking-wide text-[var(--ink)]">
                  栖境
                </span>
                <span className="h-3 w-px bg-[var(--border)]" aria-hidden="true" />
                <span className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
                  HOMEVISION
                </span>
                <span className="hidden rounded-full border border-[var(--border)] bg-[var(--surface-subtle)]/80 px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)] sm:inline">
                  本地自用版
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1">
                <select
                  aria-label="切换装修方案"
                  value={activeProjectId}
                  onChange={(e) => handleSwitchScheme(e.target.value)}
                  className="max-w-[160px] truncate rounded-md border border-[var(--border)] bg-[var(--canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] sm:max-w-[210px]"
                >
                  {projects.length > 0 ? (
                    projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  ) : (
                    <option value="default">{project.name}</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => handleCreateScheme(true)}
                  title="克隆当前方案（对比不同风格）"
                  aria-label="克隆当前方案"
                  className="inline-flex size-5 items-center justify-center rounded border border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <CopyPlus className="size-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateScheme(false)}
                  title="新建空白方案"
                  aria-label="新建空白方案"
                  className="inline-flex size-5 items-center justify-center rounded border border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Plus className="size-3" />
                </button>
                {projects.length > 1 ? (
                  <button
                    type="button"
                    onClick={handleDeleteCurrentScheme}
                    title="删除当前方案"
                    aria-label="删除当前方案"
                    className="inline-flex size-5 items-center justify-center rounded border border-[var(--border)] text-[var(--ink-muted)] hover:border-red-300 hover:text-red-600"
                  >
                    <Trash2 className="size-3" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Primary Tabs */}
          <nav
            aria-label="主工作区切换"
            className="order-3 flex w-full items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-1 sm:order-2 sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setActiveTab("plan")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:flex-none ${
                activeTab === "plan"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Compass className="size-3.5" />
              平面结构 &amp; 机位
              {project.viewpoints.length > 0 ? (
                <span className="rounded-full bg-[var(--surface-subtle)] px-1.5 text-[10px]">
                  {project.viewpoints.length}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:flex-none ${
                activeTab === "overview"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Box className="size-3.5" />
              全屋 3D 鸟瞰
              {project.overviewRenders.length > 0 ? (
                <span className="rounded-full bg-[var(--surface-subtle)] px-1.5 text-[10px]">
                  {project.overviewRenders.length}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("summary")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:flex-none ${
                activeTab === "summary"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              <LayoutGrid className="size-3.5" />
              全屋定稿总览
              {finalizedCount > 0 ? (
                <span className="rounded-full bg-[var(--gold-soft)] px-1.5 text-[10px] font-semibold text-[var(--gold)]">
                  {finalizedCount}
                </span>
              ) : null}
            </button>
          </nav>

          {/* Right controls */}
          <div className="order-2 flex items-center gap-2 sm:order-3">
            <button
              type="button"
              onClick={() => setStyleDnaOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Palette className="size-3.5 text-[var(--accent)]" />
              <span className="hidden md:inline">风格基因</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                isApiReady
                  ? "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]"
                  : "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  isApiReady ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <Settings className="size-3.5" />
              <span>{isApiReady ? "API 设置" : "配置 API"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {activeTab === "plan" ? (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_430px]">
            <FloorPlanCanvas
              project={project}
              selectedViewpointId={selectedViewpointId}
              onSelectViewpoint={setSelectedViewpointId}
              onProjectChange={handleProjectChange}
              onToast={showToast}
            />
            <ViewpointWorkspace
              project={project}
              settings={settings}
              viewpoint={selectedViewpoint}
              onProjectChange={handleProjectChange}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenStyleDna={() => setStyleDnaOpen(true)}
              onOpenCompare={(title, options, leftId, rightId) =>
                setCompareState({ open: true, title, options, leftId, rightId })
              }
              onOpenAnnotate={(r) => setAnnotateRender(r)}
              onOpenLightbox={openLightbox}
              onToast={showToast}
            />
          </div>
        ) : activeTab === "overview" ? (
          <OverviewStudio
            project={project}
            settings={settings}
            onProjectChange={handleProjectChange}
            onGoToFloorPlan={() => setActiveTab("plan")}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenStyleDna={() => setStyleDnaOpen(true)}
            onOpenCompare={(title, options, leftId, rightId) =>
              setCompareState({ open: true, title, options, leftId, rightId })
            }
            onOpenAnnotate={(r) => setAnnotateRender(r)}
            onOpenLightbox={openLightbox}
            onToast={showToast}
          />
        ) : (
          <SummaryBoard
            project={project}
            settings={settings}
            onProjectChange={handleProjectChange}
            onSelectViewpointAndJump={(vpId) => {
              setSelectedViewpointId(vpId);
              setActiveTab("plan");
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenLightbox={openLightbox}
            onToast={showToast}
          />
        )}
      </main>

      {/* Native <dialog> Modals */}
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaved={(next) => {
          setSettings(next);
          showToast("API 设置已保存到本地", "ok");
        }}
      />

      <StyleDnaDrawer
        open={styleDnaOpen}
        onClose={() => setStyleDnaOpen(false)}
        project={project}
        onProjectChange={handleProjectChange}
        onToast={showToast}
      />

      <CompareDialog
        open={compareState.open}
        onClose={() => setCompareState((prev) => ({ ...prev, open: false }))}
        title={compareState.title}
        options={compareState.options}
        initialLeftId={compareState.leftId}
        initialRightId={compareState.rightId}
      />

      <AnnotateEditDialog
        open={Boolean(annotateRender)}
        onClose={() => setAnnotateRender(null)}
        render={annotateRender}
        settings={settings}
        onGenerated={handleProjectChange}
        onOpenSettings={() => setSettingsOpen(true)}
        onToast={showToast}
      />

      <ImageLightbox
        open={lightboxState.open}
        items={lightboxState.items}
        index={lightboxState.index}
        onIndexChange={(next) =>
          setLightboxState((prev) => ({ ...prev, index: next }))
        }
        onClose={() => setLightboxState((prev) => ({ ...prev, open: false }))}
      />

      {/* Toast Notification */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-medium shadow-lg ${
            toast.tone === "err"
              ? "border-red-200 bg-red-950 text-red-50"
              : "border-[var(--border)] bg-[var(--ink)] text-white"
          }`}
        >
          {toast.tone === "err" ? (
            <AlertCircle className="size-4 shrink-0 text-red-300" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          )}
          <span className="max-w-[75dvw] truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="关闭提示"
            className="ml-1 opacity-70 hover:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
