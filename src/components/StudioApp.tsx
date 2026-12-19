"use client";

import {
  AlertCircle,
  Box,
  CheckCircle2,
  Compass,
  LayoutGrid,
  Loader2,
  Palette,
  Settings,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { ProjectState, PublicApiSettings } from "@/lib/types";
import { CompareDialog, type CompareOption } from "./CompareDialog";
import { FloorPlanCanvas } from "./FloorPlanCanvas";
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
  const [settings, setSettings] = useState<PublicApiSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>("plan");
  const [selectedViewpointId, setSelectedViewpointId] = useState<string | null>(
    null,
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [styleDnaOpen, setStyleDnaOpen] = useState(false);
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
    ])
      .then(([proj, cfg]) => {
        if (!active) return;
        setProject(proj);
        setSettings(cfg);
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
    setSelectedViewpointId((prev) => {
      if (prev && next.viewpoints.some((v) => v.id === prev)) return prev;
      return next.viewpoints[0]?.id ?? null;
    });
  }, []);

  const selectedViewpoint =
    project?.viewpoints.find((v) => v.id === selectedViewpointId) ?? null;

  const isApiReady = Boolean(settings?.baseUrl && settings?.hasApiKey);
  const finalizedCount =
    project?.viewpoints.filter((v) => v.finalRenderId).length ?? 0;

  if (loading || !project) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--canvas)] text-sm text-[var(--ink-muted)]">
        <Loader2 className="size-6 animate-spin text-[var(--accent)]" />
        <span>正在载入栖境 · HomeVision 工作台…</span>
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
            <div className="flex size-9 items-center justify-center rounded-xl bg-[var(--ink)] text-sm font-bold text-white">
              栖
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-[var(--ink)]">
                  栖境 · HomeVision
                </span>
                <span className="hidden rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)] sm:inline">
                  本地自用版
                </span>
              </div>
              <p className="truncate max-w-[180px] text-[11px] text-[var(--ink-muted)] sm:max-w-[260px]">
                {project.name}
              </p>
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
            onToast={showToast}
          />
        ) : (
          <SummaryBoard
            project={project}
            onSelectViewpointAndJump={(vpId) => {
              setSelectedViewpointId(vpId);
              setActiveTab("plan");
            }}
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
