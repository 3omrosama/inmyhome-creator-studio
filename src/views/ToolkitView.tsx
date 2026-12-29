import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Terminal,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { ApiError, apiRequest } from '../lib/api';
import type { AiProviderInfo, Locale, ModuleId } from '../types/studio';

type ToolkitFlagType = 'boolean' | 'integer' | 'number' | 'string';

interface ToolkitFlagDefinition {
  key: string;
  cliFlag: string;
  label: string;
  type: ToolkitFlagType;
  defaultValue?: boolean | number | string;
  min?: number;
  max?: number;
  maxLength?: number;
  allowedValues?: string[];
}

interface ToolkitToolDefinition {
  id: string;
  skillId: string;
  label: string;
  description: string;
  scriptPath: string;
  inputMode: 'file' | 'text' | 'text_or_flags';
  acceptedExtensions: string[];
  defaultExtension: string;
  inputLabel: string;
  inputHint: string;
  supportsJson: boolean;
  flags: ToolkitFlagDefinition[];
  example: string;
}

interface ToolkitToolsResponse {
  available: boolean;
  tools: ToolkitToolDefinition[];
}

interface ToolkitRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  json: unknown;
}

interface ToolkitSkillSummary {
  id: string;
  name: string;
  description: string;
  hasTool: boolean;
  toolId: string | null;
  runnable: boolean;
}

interface ToolkitSkillDetail extends ToolkitSkillSummary {
  body: string;
}

interface SkillRunResult {
  skillId: string;
  text: string;
  providerId: string;
  model: string;
  latencyMs: number;
}

interface SkillRunState {
  input: string;
  running: boolean;
  error: string | null;
  result: SkillRunResult | null;
}

interface ToolRunState {
  text: string;
  filename: string | null;
  flags: Record<string, string | boolean>;
  running: boolean;
  error: string | null;
  result: ToolkitRunResult | null;
}

const MAX_CLIENT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SKILL_INPUT_CHARS = 20_000;

function buildInitialFlagState(tool: ToolkitToolDefinition): Record<string, string | boolean> {
  const initial: Record<string, string | boolean> = {};
  for (const flag of tool.flags) {
    if (flag.type === 'boolean') {
      initial[flag.key] = typeof flag.defaultValue === 'boolean' ? flag.defaultValue : false;
    } else if (flag.defaultValue !== undefined) {
      initial[flag.key] = String(flag.defaultValue);
    } else {
      initial[flag.key] = '';
    }
  }
  return initial;
}

function serializeFlags(
  tool: ToolkitToolDefinition,
  raw: Record<string, string | boolean>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const flag of tool.flags) {
    const val = raw[flag.key];
    if (flag.type === 'boolean') {
      payload[flag.key] = Boolean(val);
      continue;
    }
    const str = typeof val === 'string' ? val.trim() : '';
    if (!str) continue;
    if (flag.type === 'integer') {
      payload[flag.key] = Number.parseInt(str, 10);
    } else if (flag.type === 'number') {
      payload[flag.key] = Number.parseFloat(str);
    } else {
      payload[flag.key] = str;
    }
  }
  return payload;
}

export function ToolkitView({
  locale,
  onNavigate,
}: {
  locale: Locale;
  onNavigate?: (moduleId: ModuleId) => void;
}) {
  const t = TRANSLATIONS[locale].toolkit;

  const [available, setAvailable] = useState<boolean>(true);
  const [tools, setTools] = useState<ToolkitToolDefinition[]>([]);
  const [toolStates, setToolStates] = useState<Record<string, ToolRunState>>({});
  const [loadingTools, setLoadingTools] = useState(true);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [highlightedToolId, setHighlightedToolId] = useState<string | null>(null);

  const [skills, setSkills] = useState<ToolkitSkillSummary[]>([]);
  const [loadingSkills, setLoadingSkills] = useState(true);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [skillsMissing, setSkillsMissing] = useState(false);

  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<ToolkitSkillDetail | null>(null);
  const [loadingSkillDetail, setLoadingSkillDetail] = useState(false);
  const [skillDetailError, setSkillDetailError] = useState<string | null>(null);
  const [copiedSkillId, setCopiedSkillId] = useState<string | null>(null);

  const [hasConfiguredProvider, setHasConfiguredProvider] = useState<boolean>(true);
  const [loadingProviders, setLoadingProviders] = useState<boolean>(true);
  const [skillRunStates, setSkillRunStates] = useState<Record<string, SkillRunState>>({});

  const loadTools = useCallback(async () => {
    setLoadingTools(true);
    setToolsError(null);
    try {
      const data = await apiRequest<ToolkitToolsResponse>('/api/v1/toolkit/tools');
      setAvailable(Boolean(data.available));
      setTools(data.tools);
      setToolStates((prev) => {
        const next: Record<string, ToolRunState> = {};
        for (const tool of data.tools) {
          next[tool.id] = prev[tool.id] ?? {
            text: '',
            filename: null,
            flags: buildInitialFlagState(tool),
            running: false,
            error: null,
            result: null,
          };
        }
        return next;
      });
    } catch (err) {
      setToolsError(err instanceof Error ? err.message : t.skillsLoadError);
    } finally {
      setLoadingTools(false);
    }
  }, [t.skillsLoadError]);

  const loadSkills = useCallback(async () => {
    setLoadingSkills(true);
    setSkillsError(null);
    setSkillsMissing(false);
    try {
      const data = await apiRequest<{ available: boolean; skills: ToolkitSkillSummary[] }>(
        '/api/v1/toolkit/skills',
      );
      setSkills(data.skills);
      if (data.skills.length > 0) {
        setSelectedSkillId((prev) => prev ?? data.skills[0].id);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TOOLKIT_NOT_INSTALLED') {
        setSkillsMissing(true);
        setAvailable(false);
        setSkills([]);
      } else {
        setSkillsError(err instanceof Error ? err.message : t.skillsLoadError);
      }
    } finally {
      setLoadingSkills(false);
    }
  }, [t.skillsLoadError]);

  const loadProviderAvailability = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const data = await apiRequest<{ providers: AiProviderInfo[] }>('/api/v1/ai/providers');
      const ready = data.providers.some(
        (p) => p.implementationStatus === 'implemented' && p.configuredInEnv && p.enabled,
      );
      setHasConfiguredProvider(ready);
    } catch {
      // If provider lookup fails, let server-side validation report the exact error on submit.
      setHasConfiguredProvider(true);
    } finally {
      setLoadingProviders(false);
    }
  }, []);

  useEffect(() => {
    void loadTools();
    void loadSkills();
    void loadProviderAvailability();
  }, [loadTools, loadSkills, loadProviderAvailability]);

  useEffect(() => {
    if (!selectedSkillId || skillsMissing) {
      setSelectedSkill(null);
      return;
    }
    let cancelled = false;
    setLoadingSkillDetail(true);
    setSkillDetailError(null);
    apiRequest<{ skill: ToolkitSkillDetail }>(
      `/api/v1/toolkit/skills/${encodeURIComponent(selectedSkillId)}`,
    )
      .then((data) => {
        if (!cancelled) setSelectedSkill(data.skill);
      })
      .catch((err) => {
        if (!cancelled) {
          setSelectedSkill(null);
          setSkillDetailError(err instanceof Error ? err.message : t.skillDetailError);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSkillDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSkillId, skillsMissing, t.skillDetailError]);

  const updateToolState = (
    toolId: string,
    updater: (prev: ToolRunState) => ToolRunState,
  ) => {
    setToolStates((prev) => {
      const current = prev[toolId];
      if (!current) return prev;
      return { ...prev, [toolId]: updater(current) };
    });
  };

  const handleFileChange = async (
    tool: ToolkitToolDefinition,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > MAX_CLIENT_FILE_BYTES) {
      updateToolState(tool.id, (prev) => ({
        ...prev,
        error: t.fileTooLarge,
        filename: null,
        text: '',
      }));
      return;
    }

    try {
      const content = await file.text();
      updateToolState(tool.id, (prev) => ({
        ...prev,
        text: content,
        filename: file.name,
        error: null,
      }));
    } catch {
      updateToolState(tool.id, (prev) => ({
        ...prev,
        error: t.fileReadError,
        filename: null,
        text: '',
      }));
    }
  };

  const handleRunTool = async (tool: ToolkitToolDefinition) => {
    const state = toolStates[tool.id];
    if (!state || state.running) return;

    updateToolState(tool.id, (prev) => ({
      ...prev,
      running: true,
      error: null,
      result: null,
    }));

    try {
      const result = await apiRequest<ToolkitRunResult>('/api/v1/toolkit/run', {
        method: 'POST',
        body: {
          toolId: tool.id,
          text: state.text.length > 0 ? state.text : undefined,
          filename: state.filename ?? undefined,
          flags: serializeFlags(tool, state.flags),
        },
      });
      updateToolState(tool.id, (prev) => ({
        ...prev,
        running: false,
        result,
        error: null,
      }));
    } catch (err) {
      updateToolState(tool.id, (prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : t.runFailed,
        result: null,
      }));
    }
  };

  const handleCopyPrompt = async (skill: ToolkitSkillDetail) => {
    try {
      await navigator.clipboard.writeText(skill.body);
      setCopiedSkillId(skill.id);
      window.setTimeout(() => {
        setCopiedSkillId((prev) => (prev === skill.id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API may be blocked in restricted iframes
    }
  };

  const updateSkillRunState = (
    skillId: string,
    updater: (prev: SkillRunState) => SkillRunState,
  ) => {
    setSkillRunStates((prev) => {
      const current = prev[skillId] ?? {
        input: '',
        running: false,
        error: null,
        result: null,
      };
      return { ...prev, [skillId]: updater(current) };
    });
  };

  const handleRunSkill = async (skill: ToolkitSkillDetail) => {
    const current = skillRunStates[skill.id] ?? {
      input: '',
      running: false,
      error: null,
      result: null,
    };
    const trimmed = current.input.trim();
    if (!trimmed || current.running || !hasConfiguredProvider) return;

    updateSkillRunState(skill.id, (prev) => ({
      ...prev,
      running: true,
      error: null,
      result: null,
    }));

    try {
      const result = await apiRequest<SkillRunResult>(
        `/api/v1/toolkit/skills/${encodeURIComponent(skill.id)}/run`,
        {
          method: 'POST',
          body: { input: trimmed, locale },
        },
      );
      updateSkillRunState(skill.id, (prev) => ({
        ...prev,
        running: false,
        error: null,
        result,
      }));
    } catch (err) {
      updateSkillRunState(skill.id, (prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : t.runWithAiFailed,
        result: null,
      }));
    }
  };

  const handleJumpToTool = (toolId: string) => {
    setHighlightedToolId(toolId);
    const el = document.getElementById(`tool-${toolId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    window.setTimeout(() => {
      setHighlightedToolId((prev) => (prev === toolId ? null : prev));
    }, 2000);
  };

  const handleRefreshAll = () => {
    void loadTools();
    void loadSkills();
    void loadProviderAvailability();
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 flex items-center justify-center text-[#2563EB] dark:text-[#60A5FA]">
              <Terminal className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {t.heading}
            </h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">{t.subheading}</p>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{TRANSLATIONS[locale].common.refresh}</span>
        </button>
      </div>

      {/* Toolkit Not Installed Banner */}
      {(!available || skillsMissing) && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">{t.notInstalledTitle}</h2>
            <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              {t.notInstalledBody}
            </p>
          </div>
        </div>
      )}

      {/* Section 1: Python Tools */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.tabTools}
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tools.length}
          </span>
        </div>

        {loadingTools ? (
          <div className="flex items-center gap-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t.loadingTools}</span>
          </div>
        ) : toolsError ? (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {toolsError}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {tools.map((tool) => {
              const state = toolStates[tool.id];
              if (!state) return null;
              const copy = t.toolLabels[tool.id];
              const displayLabel = copy?.label ?? tool.label;
              const displayDescription = copy?.description ?? tool.description;
              const displayInputLabel = copy?.inputLabel ?? tool.inputLabel;
              const displayInputHint = copy?.inputHint ?? tool.inputHint;
              const resultFailed =
                state.result !== null && (state.result.timedOut || state.result.exitCode !== 0);

              return (
                <div
                  key={tool.id}
                  id={`tool-${tool.id}`}
                  className={`flex flex-col rounded-xl border bg-white dark:bg-[#111827] p-5 space-y-4 transition-colors ${
                    highlightedToolId === tool.id
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {/* Card Header */}
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {displayLabel}
                        </h3>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                          {tool.scriptPath}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                        {tool.id}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {displayDescription}
                    </p>
                  </div>

                  {/* Input */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {displayInputLabel}
                      </label>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                        {tool.acceptedExtensions.join(', ')}
                      </span>
                    </div>

                    {tool.inputMode === 'file' ? (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{t.selectFile}</span>
                          <input
                            type="file"
                            className="hidden"
                            accept={tool.acceptedExtensions.join(',')}
                            onChange={(e) => void handleFileChange(tool, e)}
                          />
                        </label>
                        {state.filename ? (
                          <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-800 dark:text-blue-200">
                            <span className="font-mono truncate max-w-[200px]" dir="ltr">
                              {state.filename}
                            </span>
                            <button
                              type="button"
                              aria-label={t.clearFile}
                              onClick={() =>
                                updateToolState(tool.id, (prev) => ({
                                  ...prev,
                                  text: '',
                                  filename: null,
                                }))
                              }
                              className="hover:text-blue-600 dark:hover:text-blue-100 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {displayInputHint}
                          </span>
                        )}
                      </div>
                    ) : (
                      <textarea
                        rows={4}
                        value={state.text}
                        placeholder={displayInputHint || t.textInputPlaceholder}
                        onChange={(e) =>
                          updateToolState(tool.id, (prev) => ({
                            ...prev,
                            text: e.target.value,
                            filename: null,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
                      />
                    )}
                  </div>

                  {/* Flags */}
                  {tool.flags.length > 0 && (
                    <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {t.flagsLabel}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {tool.flags.map((flag) => {
                          const flagLabel = t.flagLabels[flag.key] ?? `${flag.label} (${flag.cliFlag})`;
                          const value = state.flags[flag.key];

                          if (flag.type === 'boolean') {
                            return (
                              <label
                                key={flag.key}
                                className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none sm:col-span-2"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(value)}
                                  onChange={(e) =>
                                    updateToolState(tool.id, (prev) => ({
                                      ...prev,
                                      flags: { ...prev.flags, [flag.key]: e.target.checked },
                                    }))
                                  }
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#2563EB] focus:ring-[#2563EB]"
                                />
                                <span>{flagLabel}</span>
                              </label>
                            );
                          }

                          if (flag.type === 'integer' || flag.type === 'number') {
                            return (
                              <div key={flag.key} className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                  {flagLabel}
                                </label>
                                <input
                                  type="number"
                                  step={flag.type === 'integer' ? 1 : 'any'}
                                  min={flag.min}
                                  max={flag.max}
                                  value={typeof value === 'string' ? value : ''}
                                  onChange={(e) =>
                                    updateToolState(tool.id, (prev) => ({
                                      ...prev,
                                      flags: { ...prev.flags, [flag.key]: e.target.value },
                                    }))
                                  }
                                  dir="ltr"
                                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
                                />
                              </div>
                            );
                          }

                          return (
                            <div key={flag.key} className="space-y-1 sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                {flagLabel}
                              </label>
                              <input
                                type="text"
                                maxLength={flag.maxLength}
                                value={typeof value === 'string' ? value : ''}
                                onChange={(e) =>
                                  updateToolState(tool.id, (prev) => ({
                                    ...prev,
                                    flags: { ...prev.flags, [flag.key]: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <span className="text-[11px] font-mono text-slate-400 truncate max-w-[260px]" dir="ltr">
                      {tool.example}
                    </span>
                    <button
                      type="button"
                      disabled={state.running || !available}
                      onClick={() => void handleRunTool(tool)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 disabled:cursor-not-allowed text-white cursor-pointer"
                    >
                      {state.running ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>{state.running ? t.runningBtn : t.runBtn}</span>
                    </button>
                  </div>

                  {/* Error */}
                  {state.error && (
                    <div className="flex items-start gap-2 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                      <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{state.error}</span>
                    </div>
                  )}

                  {/* Ordered Output: 1) Parsed JSON, 2) Raw stdout, 3) stderr + exit code on failure */}
                  {state.result && (
                    <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {t.outputTitle}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                            resultFailed
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {resultFailed ? (
                            <XCircle className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>{resultFailed ? t.runFailed : t.runSucceeded}</span>
                          {state.result.exitCode !== null && (
                            <span className="font-mono" dir="ltr">
                              ({t.exitCodeLabel}: {state.result.exitCode})
                            </span>
                          )}
                        </span>
                      </div>

                      {state.result.timedOut && (
                        <div className="p-2.5 rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                          {t.timedOutBanner}
                        </div>
                      )}

                      {state.result.json !== null && (
                        <div className="space-y-1">
                          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {t.parsedJsonLabel}
                          </span>
                          <pre
                            dir="ltr"
                            className="max-h-64 overflow-auto rounded-lg bg-slate-950 text-emerald-300 p-3 text-xs font-mono leading-relaxed"
                          >
                            {JSON.stringify(state.result.json, null, 2)}
                          </pre>
                        </div>
                      )}

                      {state.result.stdout.length > 0 && (
                        <div className="space-y-1">
                          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {t.rawStdoutLabel}
                          </span>
                          <pre
                            dir="ltr"
                            className="max-h-56 overflow-auto rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 p-3 text-xs font-mono whitespace-pre-wrap"
                          >
                            {state.result.stdout}
                          </pre>
                        </div>
                      )}

                      {(resultFailed || state.result.stderr.length > 0) && (
                        <div className="space-y-1">
                          <span className="block text-[11px] font-medium text-red-600 dark:text-red-400">
                            {t.stderrLabel}
                            {state.result.exitCode !== null
                              ? ` (${t.exitCodeLabel}: ${state.result.exitCode})`
                              : ''}
                          </span>
                          <pre
                            dir="ltr"
                            className="max-h-48 overflow-auto rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200 p-3 text-xs font-mono whitespace-pre-wrap"
                          >
                            {state.result.stderr || '(no stderr output)'}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: SKILL.md Prompts */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.tabSkills}
            </h2>
          </div>
          {!loadingSkills && !skillsMissing && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {skills.length} {t.skillsCountLabel}
            </span>
          )}
        </div>

        {loadingSkills ? (
          <div className="flex items-center gap-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t.loadingSkills}</span>
          </div>
        ) : skillsMissing ? (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm text-slate-600 dark:text-slate-400">
            {t.notInstalledBody}
          </div>
        ) : skillsError ? (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {skillsError}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Skill list */}
            <div className="lg:col-span-4 space-y-2">
              {skills.map((skill) => {
                const active = selectedSkillId === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => setSelectedSkillId(skill.id)}
                    className={`w-full text-start p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      active
                        ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30 dark:border-[#3B82F6]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                        {skill.name}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                          skill.hasTool
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : skill.runnable
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {skill.hasTool
                          ? t.hasToolBadge
                          : skill.runnable
                            ? t.runnableBadge
                            : t.promptOnlyBadge}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                      {skill.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Skill prompt panel */}
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col min-h-[420px]">
              {loadingSkillDetail ? (
                <div className="flex-1 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.loadingSkills}</span>
                </div>
              ) : skillDetailError ? (
                <div className="p-6 text-sm text-red-600 dark:text-red-400">{skillDetailError}</div>
              ) : !selectedSkill ? (
                <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
                  {t.skillDetailPlaceholder}
                </div>
              ) : (() => {
                const runState: SkillRunState = skillRunStates[selectedSkill.id] ?? {
                  input: '',
                  running: false,
                  error: null,
                  result: null,
                };
                const canRun =
                  selectedSkill.runnable &&
                  !loadingProviders &&
                  hasConfiguredProvider &&
                  runState.input.trim().length > 0 &&
                  !runState.running;

                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 p-5 border-b border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                          {selectedSkill.name}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {selectedSkill.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t.promptDisplayNote}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(selectedSkill)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                      >
                        {copiedSkillId === selectedSkill.id ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedSkillId === selectedSkill.id ? t.copiedPrompt : t.copyPrompt}
                        </span>
                      </button>
                    </div>

                    {/* Action Area: tool-backed jump link OR Run with AI panel */}
                    {selectedSkill.hasTool && selectedSkill.toolId ? (
                      <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-emerald-900 dark:text-emerald-200">
                          {t.runWithAiToolBackedNote}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleJumpToTool(selectedSkill.toolId!)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shrink-0"
                        >
                          <span>{t.goToToolCardBtn}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : selectedSkill.runnable ? (
                      <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {t.runWithAiTitle}
                            </h4>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                            {runState.input.length.toLocaleString()} / {MAX_SKILL_INPUT_CHARS.toLocaleString()} {t.charsLabel}
                          </span>
                        </div>

                        {!loadingProviders && !hasConfiguredProvider && (
                          <div
                            role="alert"
                            className="flex flex-wrap items-start justify-between gap-3 p-3 rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
                          >
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                              <div className="space-y-0.5">
                                <p className="text-xs font-semibold">{t.runWithAiNoProviderTitle}</p>
                                <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                                  {t.runWithAiNoProviderBody}
                                </p>
                              </div>
                            </div>
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={() => onNavigate('ai-provider-settings')}
                                className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer shrink-0"
                              >
                                {t.openAiSettingsLink}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            {t.runWithAiInputLabel}
                          </label>
                          <textarea
                            rows={5}
                            maxLength={MAX_SKILL_INPUT_CHARS}
                            value={runState.input}
                            placeholder={t.runWithAiPlaceholder}
                            onChange={(e) =>
                              updateSkillRunState(selectedSkill.id, (prev) => ({
                                ...prev,
                                input: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
                          />
                        </div>

                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            disabled={!canRun}
                            onClick={() => void handleRunSkill(selectedSkill)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 disabled:cursor-not-allowed text-white cursor-pointer"
                          >
                            {runState.running ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            <span>{runState.running ? t.runningWithAiBtn : t.runWithAiBtn}</span>
                          </button>
                        </div>

                        {runState.error && (
                          <div
                            role="alert"
                            className="flex items-start gap-2 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
                          >
                            <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>{runState.error}</span>
                          </div>
                        )}

                        {runState.result && (
                          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                {t.runWithAiResultTitle}
                              </span>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                                <span>
                                  {t.runWithAiProviderLabel}: {runState.result.providerId}
                                </span>
                                <span>
                                  {t.runWithAiModelLabel}: {runState.result.model}
                                </span>
                                <span>
                                  {t.runWithAiLatencyLabel}: {runState.result.latencyMs}ms
                                </span>
                              </div>
                            </div>
                            <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                              {runState.result.text}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}

                    <pre
                      dir="ltr"
                      className="flex-1 max-h-[520px] overflow-auto p-5 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap bg-slate-50/60 dark:bg-[#0B1120]/60 rounded-b-xl"
                    >
                      {selectedSkill.body}
                    </pre>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
