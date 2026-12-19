"use client";

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PROTOCOL_OPTIONS } from "@/lib/presets";
import type {
  AnalysisProtocol,
  ApiProtocol,
  ModelKey,
  PublicApiSettings,
} from "@/lib/types";
import { ModalDialog } from "./ModalDialog";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: PublicApiSettings | null;
  onSaved: (next: PublicApiSettings) => void;
}

interface TestState {
  loading: boolean;
  ok?: boolean;
  message?: string;
  endpoint?: string;
  rawSnippet?: string;
}

interface ModelDraft {
  label: string;
  modelId: string;
  protocol: ApiProtocol;
  baseUrlOverride: string;
  apiKeyOverride: string;
  clearApiKeyOverride: boolean;
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  onSaved,
}: SettingsDialogProps) {
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [defaultModel, setDefaultModel] = useState<ModelKey>("gemini");
  const [models, setModels] = useState<Record<ModelKey, ModelDraft>>({
    gemini: {
      label: "Gemini Nano Banana 3",
      modelId: "gemini-nano-banana-3",
      protocol: "gemini-native",
      baseUrlOverride: "",
      apiKeyOverride: "",
      clearApiKeyOverride: false,
    },
    gpt: {
      label: "GPT-Image-2.6 Flare",
      modelId: "gpt-image-2.6-flare",
      protocol: "openai-images",
      baseUrlOverride: "",
      apiKeyOverride: "",
      clearApiKeyOverride: false,
    },
  });
  const [expandedOverride, setExpandedOverride] = useState<
    Record<ModelKey, boolean>
  >({ gemini: false, gpt: false });
  const [testState, setTestState] = useState<
    Record<ModelKey | "analysis", TestState>
  >({
    gemini: { loading: false },
    gpt: { loading: false },
    analysis: { loading: false },
  });
  const [analysisDraft, setAnalysisDraft] = useState<{
    modelId: string;
    protocol: AnalysisProtocol;
    baseUrlOverride: string;
    apiKeyOverride: string;
    clearApiKeyOverride: boolean;
  }>({
    modelId: "gemini-2.5-flash",
    protocol: "openai-chat",
    baseUrlOverride: "",
    apiKeyOverride: "",
    clearApiKeyOverride: false,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!open || !settings) return;
    setBaseUrl(settings.baseUrl);
    setApiKey("");
    setClearApiKey(false);
    setDefaultModel(settings.defaultModel);
    setModels({
      gemini: {
        label: settings.models.gemini.label,
        modelId: settings.models.gemini.modelId,
        protocol: settings.models.gemini.protocol,
        baseUrlOverride: settings.models.gemini.baseUrlOverride,
        apiKeyOverride: "",
        clearApiKeyOverride: false,
      },
      gpt: {
        label: settings.models.gpt.label,
        modelId: settings.models.gpt.modelId,
        protocol: settings.models.gpt.protocol,
        baseUrlOverride: settings.models.gpt.baseUrlOverride,
        apiKeyOverride: "",
        clearApiKeyOverride: false,
      },
    });
    setExpandedOverride({
      gemini: Boolean(
        settings.models.gemini.baseUrlOverride ||
          settings.models.gemini.hasApiKeyOverride,
      ),
      gpt: Boolean(
        settings.models.gpt.baseUrlOverride ||
          settings.models.gpt.hasApiKeyOverride,
      ),
    });
    setAnalysisDraft({
      modelId: settings.analysisModel.modelId,
      protocol: settings.analysisModel.protocol,
      baseUrlOverride: settings.analysisModel.baseUrlOverride,
      apiKeyOverride: "",
      clearApiKeyOverride: false,
    });
    setTestState({
      gemini: { loading: false },
      gpt: { loading: false },
      analysis: { loading: false },
    });
    setSaveError("");
  }, [open, settings]);

  function buildPayload() {
    return {
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim() || undefined,
      clearApiKey,
      defaultModel,
      models: {
        gemini: {
          label: models.gemini.label.trim() || "Gemini Nano Banana 3",
          modelId: models.gemini.modelId.trim() || "gemini-nano-banana-3",
          protocol: models.gemini.protocol,
          baseUrlOverride: models.gemini.baseUrlOverride.trim(),
          apiKeyOverride: models.gemini.apiKeyOverride.trim() || undefined,
          clearApiKeyOverride: models.gemini.clearApiKeyOverride,
        },
        gpt: {
          label: models.gpt.label.trim() || "GPT-Image-2.6 Flare",
          modelId: models.gpt.modelId.trim() || "gpt-image-2.6-flare",
          protocol: models.gpt.protocol,
          baseUrlOverride: models.gpt.baseUrlOverride.trim(),
          apiKeyOverride: models.gpt.apiKeyOverride.trim() || undefined,
          clearApiKeyOverride: models.gpt.clearApiKeyOverride,
        },
      },
      analysisModel: {
        modelId: analysisDraft.modelId.trim() || "gemini-2.5-flash",
        protocol: analysisDraft.protocol,
        baseUrlOverride: analysisDraft.baseUrlOverride.trim(),
        apiKeyOverride: analysisDraft.apiKeyOverride.trim() || undefined,
        clearApiKeyOverride: analysisDraft.clearApiKeyOverride,
      },
    };
  }

  async function handleTest(key: ModelKey | "analysis") {
    setTestState((prev) => ({ ...prev, [key]: { loading: true } }));
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelKey: key,
          draftSettings: buildPayload(),
        }),
      });
      const data = await res.json();
      setTestState((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          ok: Boolean(data.ok),
          message: data.message ?? "测试结束",
          endpoint: data.endpoint,
          rawSnippet: data.rawSnippet,
        },
      }));
    } catch (err) {
      setTestState((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          ok: false,
          message: err instanceof Error ? err.message : "测试请求失败",
        },
      }));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.error || "保存失败");
        return;
      }
      onSaved(data);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "网络请求失败");
    } finally {
      setSaving(false);
    }
  }

  const renderModelCard = (key: ModelKey) => {
    const draft = models[key];
    const pub = settings?.models[key];
    const test = testState[key];
    const isExpanded = expandedOverride[key];
    const isDefault = defaultModel === key;

    return (
      <div
        key={key}
        className="rounded-xl border border-[var(--border)] bg-[var(--canvas)]/60 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-2 rounded-full bg-[var(--accent)]" />
            <span className="text-sm font-semibold text-[var(--ink)]">
              {key === "gemini" ? "模型槽 A · 主力多图编辑" : "模型槽 B · 快速灵感对比"}
            </span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--ink-muted)]">
            <input
              type="radio"
              name="defaultModel"
              checked={isDefault}
              onChange={() => setDefaultModel(key)}
              className="accent-[var(--accent)]"
            />
            设为默认模型
          </label>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
              Model ID（与中转站后台一致）
            </label>
            <input
              type="text"
              value={draft.modelId}
              onChange={(e) =>
                setModels((prev) => ({
                  ...prev,
                  [key]: { ...prev[key], modelId: e.target.value },
                }))
              }
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
              调用协议
            </label>
            <select
              value={draft.protocol}
              onChange={(e) =>
                setModels((prev) => ({
                  ...prev,
                  [key]: {
                    ...prev[key],
                    protocol: e.target.value as ApiProtocol,
                  },
                }))
              }
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            >
              {PROTOCOL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
          {PROTOCOL_OPTIONS.find((p) => p.value === draft.protocol)?.hint}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setExpandedOverride((prev) => ({ ...prev, [key]: !prev[key] }))
            }
            className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            {isExpanded ? (
              <ChevronUp className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
            单独覆盖此模型的地址 / Key（可选）
          </button>

          <button
            type="button"
            onClick={() => handleTest(key)}
            disabled={test.loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            {test.loading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : null}
            测试连接
          </button>
        </div>

        {isExpanded ? (
          <div className="mt-3 grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[var(--ink-muted)]">
                单独 Base URL（留空使用全局地址）
              </label>
              <input
                type="text"
                value={draft.baseUrlOverride}
                placeholder="https://other-relay.example.com"
                onChange={(e) =>
                  setModels((prev) => ({
                    ...prev,
                    [key]: { ...prev[key], baseUrlOverride: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--ink-muted)]">
                单独 API Key（
                {pub?.hasApiKeyOverride && !draft.clearApiKeyOverride
                  ? `已保存 ${pub.apiKeyOverrideMasked}`
                  : "留空使用全局 Key"}
                ）
              </label>
              <div className="flex gap-1.5">
                <input
                  type="password"
                  value={draft.apiKeyOverride}
                  placeholder={
                    pub?.hasApiKeyOverride
                      ? "输入新 Key 以替换"
                      : "可选单独密钥"
                  }
                  onChange={(e) =>
                    setModels((prev) => ({
                      ...prev,
                      [key]: {
                        ...prev[key],
                        apiKeyOverride: e.target.value,
                        clearApiKeyOverride: false,
                      },
                    }))
                  }
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
                />
                {pub?.hasApiKeyOverride && !draft.clearApiKeyOverride ? (
                  <button
                    type="button"
                    onClick={() =>
                      setModels((prev) => ({
                        ...prev,
                        [key]: {
                          ...prev[key],
                          apiKeyOverride: "",
                          clearApiKeyOverride: true,
                        },
                      }))
                    }
                    className="shrink-0 rounded-lg border border-[var(--border)] px-2 text-[11px] text-[var(--ink-muted)] hover:text-red-600"
                  >
                    清除
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {test.message ? (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              test.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex items-start gap-2">
              {test.ok ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium leading-relaxed">{test.message}</p>
                {test.endpoint ? (
                  <p className="break-all font-mono text-[11px] opacity-75">
                    探测地址：{test.endpoint}
                  </p>
                ) : null}
                {test.rawSnippet ? (
                  <p className="break-all font-mono text-[11px] opacity-70">
                    响应摘要：{test.rawSnippet}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="settings-dialog-title"
      title="中转站 API 设置"
      subtitle="配置仅保存在本机 data/settings.json，密钥不会回传明文至浏览器"
    >
      <form onSubmit={handleSave} className="space-y-5 p-6">
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--accent-soft)]/55 px-4 py-3 text-xs leading-relaxed text-[var(--ink)]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
          <div>
            填写中转站根域名即可（例如{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">
              https://api.example.com
            </code>
            ），即使粘贴带{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">
              /v1
            </code>{" "}
            或{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">
              /v1beta
            </code>{" "}
            的地址也会自动去重。若某个协议报错 404，切换下方的调用协议再试即可。
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--ink)]">
              全局中转站 Base URL
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://your-relay.example.com"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
            {settings?.sources.baseUrlFromEnv ? (
              <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                当前读取自 .env.local
              </p>
            ) : null}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--ink)]">
              全局 API Key（
              {settings?.hasApiKey && !clearApiKey
                ? `已配置 ${settings.apiKeyMasked}`
                : "未配置"}
              ）
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setClearApiKey(false);
                }}
                placeholder={
                  settings?.hasApiKey
                    ? "留空保持原密钥不变，输入新 Key 替换"
                    : "sk-..."
                }
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
              {settings?.hasApiKey && !clearApiKey ? (
                <button
                  type="button"
                  onClick={() => {
                    setApiKey("");
                    setClearApiKey(true);
                  }}
                  className="shrink-0 rounded-lg border border-[var(--border)] px-3 text-xs text-[var(--ink-muted)] hover:border-red-300 hover:text-red-600"
                >
                  清除
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {renderModelCard("gemini")}
          {renderModelCard("gpt")}

          {/* Model Slot C: Multimodal Text Analysis for Construction Brief */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--canvas)]/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-2 rounded-full bg-indigo-500" />
                <span className="text-sm font-semibold text-[var(--ink)]">
                  模型槽 C · 交底书与尺寸避坑分析（多模态文字）
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleTest("analysis")}
                disabled={testState.analysis.loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
              >
                {testState.analysis.loading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : null}
                测试连接
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                  分析模型 ID
                </label>
                <input
                  type="text"
                  value={analysisDraft.modelId}
                  onChange={(e) =>
                    setAnalysisDraft((prev) => ({
                      ...prev,
                      modelId: e.target.value,
                    }))
                  }
                  placeholder="gemini-2.5-flash / gpt-4o"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                  调用协议
                </label>
                <select
                  value={analysisDraft.protocol}
                  onChange={(e) =>
                    setAnalysisDraft((prev) => ({
                      ...prev,
                      protocol: e.target.value as AnalysisProtocol,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                >
                  <option value="openai-chat">OpenAI Chat 兼容 (/v1/chat/completions)</option>
                  <option value="gemini-native">Gemini 原生 (/v1beta generateContent)</option>
                </select>
              </div>
            </div>
            {testState.analysis.message ? (
              <div
                className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                  testState.analysis.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <p className="font-medium leading-relaxed">
                  {testState.analysis.message}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        {saveError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {saveError}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--ink-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink)] px-5 py-2 text-xs font-medium text-white transition hover:bg-[var(--accent)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            保存设置
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
