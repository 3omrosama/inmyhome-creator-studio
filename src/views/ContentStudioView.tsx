import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  PackageCheck,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  ContentStudioAssembly,
  ContentStudioBrief,
  ContentStudioGenerationJob,
  ContentStudioOutlineItem,
  ContentStudioProject,
  ContentStudioSection,
  ContentStudioSectionType,
  ContentStudioSourceRef,
  ContentStudioStatus,
  ContentStudioTaskType,
  ContentStudioUsageSummary,
  ContentStudioVariant,
  Locale,
  ModuleId,
} from '../types/studio';

interface ContentStudioViewProps {
  locale: Locale;
  initialProjectId?: string | null;
  onNavigate?: (
    moduleId: ModuleId,
    arg?: { draftId?: string; packageId?: string; studioProjectId?: string },
  ) => void;
}

type StudioTab =
  | 'brief'
  | 'outline'
  | 'script'
  | 'hooks'
  | 'titles'
  | 'thumbnails'
  | 'seo'
  | 'assembly'
  | 'sources'
  | 'jobs'
  | 'usage';

interface ValidationIssue {
  field?: string;
  code: string;
  message: string;
  blocking?: boolean;
}

const SECTION_TAB_MAP: Partial<Record<StudioTab, { sectionType: ContentStudioSectionType; taskType: ContentStudioTaskType }>> = {
  script: { sectionType: 'SCRIPT', taskType: 'script' },
  hooks: { sectionType: 'HOOKS', taskType: 'hooks' },
  titles: { sectionType: 'TITLES', taskType: 'titles' },
  thumbnails: { sectionType: 'THUMBNAIL_CONCEPTS', taskType: 'thumbnail_concepts' },
  seo: { sectionType: 'SEO', taskType: 'seo' },
};

const ALL_STATUSES: ContentStudioStatus[] = [
  'IDEA',
  'BRIEF_READY',
  'GENERATING',
  'DRAFT_READY',
  'REFINING',
  'CONTENT_REVIEW',
  'SAVED',
  'READY_FOR_PUBLISHING',
  'ARCHIVED',
];

function splitComma(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function statusBadgeClass(status: ContentStudioStatus): string {
  switch (status) {
    case 'READY_FOR_PUBLISHING':
    case 'SAVED':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20';
    case 'DRAFT_READY':
    case 'BRIEF_READY':
    case 'CONTENT_REVIEW':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20';
    case 'GENERATING':
    case 'REFINING':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20';
    case 'ARCHIVED':
      return 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function ContentStudioView({
  locale,
  initialProjectId,
  onNavigate,
}: ContentStudioViewProps) {
  const t = TRANSLATIONS[locale].phase7;
  const isRtl = locale === 'ar';

  const [projects, setProjects] = useState<ContentStudioProject[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(initialProjectId ?? null);
  const [project, setProject] = useState<ContentStudioProject | null>(null);
  const [sections, setSections] = useState<ContentStudioSection[]>([]);
  const [sources, setSources] = useState<ContentStudioSourceRef[]>([]);
  const [jobs, setJobs] = useState<ContentStudioGenerationJob[]>([]);
  const [assembly, setAssembly] = useState<ContentStudioAssembly | null>(null);
  const [assemblyValidation, setAssemblyValidation] = useState<{
    ready: boolean;
    issues: ValidationIssue[];
  } | null>(null);
  const [usage, setUsage] = useState<ContentStudioUsageSummary | null>(null);
  const [variantsBySection, setVariantsBySection] = useState<Record<string, ContentStudioVariant[]>>({});

  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('brief');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Brief editor state
  const [briefDraft, setBriefDraft] = useState<ContentStudioBrief | null>(null);
  const [briefTitleDraft, setBriefTitleDraft] = useState('');
  const [briefValidationIssues, setBriefValidationIssues] = useState<ValidationIssue[]>([]);

  // Outline editor state
  const [outlineDraft, setOutlineDraft] = useState<ContentStudioOutlineItem[]>([]);

  // Section JSON editor state
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionEditorText, setSectionEditorText] = useState('');

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newIdea, setNewIdea] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newFormat, setNewFormat] = useState('educational');
  const [newLang, setNewLang] = useState<Locale>(locale);

  useEffect(() => {
    setSelectedId(initialProjectId ?? null);
  }, [initialProjectId]);

  const loadProjects = useCallback(async () => {
    setListLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (includeArchived) params.set('includeArchived', 'true');
      const res = await apiRequest<{ projects: ContentStudioProject[]; total: number }>(
        `/api/v1/studio/projects?${params.toString()}`,
      );
      setProjects(res.projects);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Content Studio projects.',
      });
    } finally {
      setListLoading(false);
    }
  }, [search, statusFilter, includeArchived]);

  const loadProjectDetail = useCallback(async (projectId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<{
        project: ContentStudioProject;
        sections: ContentStudioSection[];
        sources: ContentStudioSourceRef[];
        jobs: ContentStudioGenerationJob[];
      }>(`/api/v1/studio/projects/${encodeURIComponent(projectId)}`);
      setProject(res.project);
      setSections(res.sections);
      setSources(res.sources);
      setJobs(res.jobs);
      setBriefDraft(res.project.brief);
      setBriefTitleDraft(res.project.title);
      setOutlineDraft(res.project.outline ?? []);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load project.',
      });
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadAssemblyAndValidation = useCallback(async (projectId: string) => {
    try {
      const [asmRes, valRes] = await Promise.all([
        apiRequest<{ assembly: ContentStudioAssembly }>(
          `/api/v1/studio/projects/${encodeURIComponent(projectId)}/assembly`,
        ),
        apiRequest<{ ready: boolean; issues: ValidationIssue[] }>(
          `/api/v1/studio/projects/${encodeURIComponent(projectId)}/assembly/validate`,
          { method: 'POST' },
        ),
      ]);
      setAssembly(asmRes.assembly);
      setAssemblyValidation(valRes);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load assembly preview.',
      });
    }
  }, []);

  const loadUsage = useCallback(async (projectId: string) => {
    try {
      const res = await apiRequest<{ usage: ContentStudioUsageSummary }>(
        `/api/v1/studio/projects/${encodeURIComponent(projectId)}/usage`,
      );
      setUsage(res.usage);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load AI usage summary.',
      });
    }
  }, []);

  const loadVariants = useCallback(async (projectId: string, sectionId: string) => {
    try {
      const res = await apiRequest<{ variants: ContentStudioVariant[] }>(
        `/api/v1/studio/projects/${encodeURIComponent(projectId)}/sections/${encodeURIComponent(sectionId)}/variants`,
      );
      setVariantsBySection((prev) => ({ ...prev, [sectionId]: res.variants }));
    } catch {
      // Keep UI quiet on secondary variant fetch error
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      void loadProjects();
    } else {
      void loadProjectDetail(selectedId);
    }
  }, [selectedId, loadProjects, loadProjectDetail]);

  useEffect(() => {
    if (!project) return;
    if (activeTab === 'assembly') {
      void loadAssemblyAndValidation(project.id);
    } else if (activeTab === 'usage') {
      void loadUsage(project.id);
    } else if (activeTab === 'brief') {
      const analysisSec = sections.find((s) => s.sectionType === 'BRIEF_ANALYSIS');
      if (analysisSec) void loadVariants(project.id, analysisSec.id);
    } else {
      const mapped = SECTION_TAB_MAP[activeTab];
      if (mapped) {
        const sec = sections.find((s) => s.sectionType === mapped.sectionType);
        if (sec) void loadVariants(project.id, sec.id);
      }
    }
  }, [activeTab, project, sections, loadAssemblyAndValidation, loadUsage, loadVariants]);

  const handleOpenProject = (id: string) => {
    setSelectedId(id);
    setActiveTab('brief');
    setNotice(null);
    setConfirmDeleteOpen(false);
    setEditingSectionId(null);
    onNavigate?.('ai-content-studio', { studioProjectId: id });
  };

  const handleBackToList = () => {
    setSelectedId(null);
    setProject(null);
    setNotice(null);
    setConfirmDeleteOpen(false);
    setEditingSectionId(null);
    onNavigate?.('ai-content-studio');
  };

  const handleCreateProject = async () => {
    if (!newTitle.trim() && !newIdea.trim() && !newTopic.trim()) return;
    setBusyAction('create');
    setNotice(null);
    try {
      const res = await apiRequest<{ project: ContentStudioProject }>('/api/v1/studio/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim() || undefined,
          contentIdea: newIdea.trim(),
          mainTopic: newTopic.trim(),
          contentFormat: newFormat,
          language: newLang,
        }),
      });
      setCreateOpen(false);
      setNewTitle('');
      setNewIdea('');
      setNewTopic('');
      handleOpenProject(res.project.id);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to create project.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveBrief = async () => {
    if (!project || !briefDraft) return;
    setBusyAction('save-brief');
    setNotice(null);
    try {
      const res = await apiRequest<{ project: ContentStudioProject }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/brief`,
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: project.version,
            title: briefTitleDraft.trim() || project.title,
            brief: briefDraft,
          }),
        },
      );
      setProject(res.project);
      setBriefDraft(res.project.brief);
      setBriefTitleDraft(res.project.title);
      setBriefValidationIssues([]);
      setNotice({ kind: 'success', text: 'Brief saved.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save brief.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleValidateBrief = async () => {
    if (!project || !briefDraft) return;
    setBusyAction('validate-brief');
    try {
      const res = await apiRequest<{ valid: boolean; issues: ValidationIssue[] }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/brief/validate`,
        {
          method: 'POST',
          body: JSON.stringify({ brief: briefDraft }),
        },
      );
      setBriefValidationIssues(res.issues);
      setNotice({
        kind: res.valid ? 'success' : 'error',
        text: res.valid ? 'Brief is valid and ready for generation.' : 'Fix brief validation issues.',
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Validation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunTask = async (
    endpointSuffix: string,
    body: Record<string, unknown> | undefined,
    actionKey: string,
  ) => {
    if (!project) return;
    setBusyAction(actionKey);
    setNotice(null);
    try {
      const res = await apiRequest<{ job: ContentStudioGenerationJob }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}${endpointSuffix}`,
        {
          method: 'POST',
          body: body ? JSON.stringify(body) : JSON.stringify({}),
        },
      );
      await loadProjectDetail(project.id);
      if (res.job.status === 'COMPLETED') {
        setNotice({ kind: 'success', text: `Generation job completed (${res.job.steps.length} step(s)).` });
      } else if (res.job.status === 'PARTIAL') {
        setNotice({
          kind: 'error',
          text: 'Partial completion: completed steps were saved. Open the Jobs tab to retry failed steps.',
        });
      } else {
        setNotice({
          kind: 'error',
          text: res.job.errorMessageSafe || `Generation ended with status ${res.job.status}.`,
        });
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Generation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveOutline = async () => {
    if (!project) return;
    setBusyAction('save-outline');
    setNotice(null);
    try {
      const res = await apiRequest<{ project: ContentStudioProject }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/outline`,
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: project.version,
            outline: outlineDraft,
          }),
        },
      );
      setProject(res.project);
      setOutlineDraft(res.project.outline ?? []);
      setNotice({ kind: 'success', text: 'Outline saved.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save outline.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSectionEdit = async (sec: ContentStudioSection) => {
    if (!project) return;
    let parsed: Record<string, unknown>;
    try {
      const val = JSON.parse(sectionEditorText);
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        throw new Error('Section content must be a JSON object.');
      }
      parsed = val as Record<string, unknown>;
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Invalid JSON format.',
      });
      return;
    }
    setBusyAction(`save-sec-${sec.id}`);
    setNotice(null);
    try {
      await apiRequest(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/sections/${encodeURIComponent(sec.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: sec.version,
            contentJson: parsed,
            changeSummary: 'Edited in AI Content Studio UI',
          }),
        },
      );
      setEditingSectionId(null);
      await loadProjectDetail(project.id);
      await loadVariants(project.id, sec.id);
      setNotice({ kind: 'success', text: 'Section updated and protected as user-edited.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save section edit.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectVariant = async (sectionId: string, variantId: string) => {
    if (!project) return;
    setBusyAction(`sel-var-${variantId}`);
    setNotice(null);
    try {
      await apiRequest(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/sections/${encodeURIComponent(sectionId)}/variants/${encodeURIComponent(variantId)}/select`,
        { method: 'POST' },
      );
      await loadProjectDetail(project.id);
      await loadVariants(project.id, sectionId);
      setNotice({ kind: 'success', text: 'Variant activated.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to activate variant.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    if (!project) return;
    setBusyAction(`retry-${jobId}`);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/studio/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      await loadProjectDetail(project.id);
      setNotice({ kind: 'success', text: 'Retry executed.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Retry failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    if (!project) return;
    setBusyAction(`cancel-${jobId}`);
    try {
      await apiRequest(`/api/v1/studio/jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      });
      await loadProjectDetail(project.id);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Cancel failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!project) return;
    setBusyAction('save-draft');
    setNotice(null);
    try {
      const res = await apiRequest<{ draft: { id: string }; versionNumber: number }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/save-draft`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
      );
      await loadProjectDetail(project.id);
      await loadAssemblyAndValidation(project.id);
      setNotice({
        kind: 'success',
        text: `${t.labels.draftSavedSuccess} (v${res.versionNumber})`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save draft.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreparePublishing = async () => {
    if (!project) return;
    setBusyAction('prepare-publishing');
    setNotice(null);
    try {
      await apiRequest<{ package: { id: string } }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}/prepare-publishing`,
        { method: 'POST' },
      );
      await loadProjectDetail(project.id);
      await loadAssemblyAndValidation(project.id);
      setNotice({ kind: 'success', text: t.labels.publishingPreparedSuccess });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to prepare publishing package.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleArchiveProject = async () => {
    if (!project) return;
    setBusyAction('archive');
    try {
      const res = await apiRequest<{ project: ContentStudioProject }>(
        `/api/v1/studio/projects/${encodeURIComponent(project.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: project.version,
            status: 'ARCHIVED',
          }),
        },
      );
      setProject(res.project);
      setNotice({ kind: 'success', text: 'Project archived.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Archive failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    setBusyAction('delete');
    try {
      await apiRequest(`/api/v1/studio/projects/${encodeURIComponent(project.id)}`, {
        method: 'DELETE',
      });
      handleBackToList();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setBusyAction(null);
      setConfirmDeleteOpen(false);
    }
  };

  const renderSectionTab = (sectionType: ContentStudioSectionType, taskType: ContentStudioTaskType) => {
    const sec = sections.find((s) => s.sectionType === sectionType) ?? null;
    const vars = sec ? (variantsBySection[sec.id] ?? []) : [];
    const isEditing = sec !== null && editingSectionId === sec.id;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span>{sectionType.replace(/_/g, ' ')}</span>
              {sec && (
                <>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                    {t.origin[sec.origin]}
                  </span>
                  <span className="text-xs text-slate-500">v{sec.version}</span>
                </>
              )}
            </div>
            {sec && (sec.origin === 'USER_EDITED' || sec.origin === 'USER_SELECTED') && (
              <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                {t.labels.userEditedProtectedNote}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sec && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setEditingSectionId(sec.id);
                  setSectionEditorText(JSON.stringify(sec.contentJson, null, 2));
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Edit Content
              </button>
            )}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void handleRunTask(
                  sec ? `/sections/${encodeURIComponent(sec.id)}/regenerate` : `/generate/${taskType}`,
                  undefined,
                  `gen-${taskType}`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {busyAction === `gen-${taskType}` ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {t.actions.regenerateSection}
            </button>
          </div>
        </div>

        {!sec ? (
          <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center text-sm text-slate-500">
            {t.labels.noSectionYet}
          </div>
        ) : isEditing ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <textarea
              dir="ltr"
              rows={16}
              value={sectionEditorText}
              onChange={(e) => setSectionEditorText(e.target.value)}
              className="w-full font-mono text-xs p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditingSectionId(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                {t.actions.cancel}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSaveSectionEdit(sec)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {t.actions.saveSectionEdit}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <pre
              dir="auto"
              className="text-xs whitespace-pre-wrap break-words font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4 max-h-[420px] overflow-auto"
            >
              {JSON.stringify(sec.contentJson, null, 2)}
            </pre>
          </div>
        )}

        {sec && vars.length > 0 && (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t.labels.variants} ({vars.length})
            </h3>
            <div className="space-y-2">
              {vars.map((v) => {
                const isActive = v.id === sec.selectedVariantId;
                return (
                  <div
                    key={v.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border ${
                      isActive
                        ? 'border-[#2563EB] bg-blue-500/5'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-0.5 text-xs">
                      <div className="flex items-center gap-2 font-medium">
                        <span>#{v.variantNumber}</span>
                        <span>{t.origin[v.origin]}</span>
                        {v.providerId && (
                          <span className="text-slate-500">
                            {v.providerId}
                            {v.model ? ` / ${v.model}` : ''}
                          </span>
                        )}
                        {isActive && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2563EB] text-white">
                            {t.labels.activeVariant}
                          </span>
                        )}
                      </div>
                      {v.changeSummary && (
                        <p className="text-slate-500">{v.changeSummary}</p>
                      )}
                    </div>
                    {!isActive && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSelectVariant(sec.id, v.id)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.actions.selectVariant}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // Project List View
  // ============================================================================
  if (!selectedId) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{t.pageTitle}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {t.pageSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewLang(locale);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.newProjectBtn}
          </button>
        </div>

        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.externalPublishingDisabledBanner}</span>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              notice.kind === 'error'
                ? 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-300'
                : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800"
          >
            <option value="">{t.allStatuses}</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t.status[st]}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            {t.includeArchived}
          </label>
          <button
            type="button"
            onClick={() => void loadProjects()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {listLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading...</span>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
            <Sparkles className="w-8 h-8 text-slate-400 mx-auto" />
            <h2 className="text-base font-semibold">{t.emptyProjectsTitle}</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">{t.emptyProjectsBody}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleOpenProject(p.id)}
                className="text-start bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-[#2563EB] rounded-xl p-4 space-y-3 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-sm line-clamp-2">{p.title}</h3>
                  <span
                    className={`shrink-0 text-[11px] font-medium px-2 py-0.5 rounded border ${statusBadgeClass(p.status)}`}
                  >
                    {t.status[p.status]}
                  </span>
                </div>
                {p.brief.mainTopic && (
                  <p className="text-xs text-slate-500 line-clamp-2">{p.brief.mainTopic}</p>
                )}
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span>
                    {p.language.toUpperCase()} · {p.contentFormat} · v{p.version}
                  </span>
                  <span>
                    {p.sectionCount ?? 0} sections · {p.sourceCount ?? 0} sources
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-semibold">{t.modalCreateTitle}</h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1">{t.labels.projectTitle}</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t.labels.mainTopic}</label>
                  <input
                    type="text"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t.labels.contentIdea}</label>
                  <textarea
                    rows={3}
                    value={newIdea}
                    onChange={(e) => setNewIdea(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">{t.labels.language}</label>
                    <select
                      value={newLang}
                      onChange={(e) => setNewLang(e.target.value === 'ar' ? 'ar' : 'en')}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="en">English</option>
                      <option value="ar">العربية</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">{t.labels.contentFormat}</label>
                    <select
                      value={newFormat}
                      onChange={(e) => setNewFormat(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="educational">Educational</option>
                      <option value="tutorial">Tutorial</option>
                      <option value="review">Review</option>
                      <option value="commentary">Commentary</option>
                      <option value="storytelling">Storytelling</option>
                      <option value="short">Short</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'create' || (!newTitle.trim() && !newIdea.trim() && !newTopic.trim())}
                  onClick={() => void handleCreateProject()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busyAction === 'create' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t.actions.createProject}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // Project Workspace View
  // ============================================================================
  if (detailLoading && !project) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={handleBackToList}
          className="inline-flex items-center gap-1.5 text-sm text-[#2563EB] hover:underline cursor-pointer"
        >
          <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          {t.backToList}
        </button>
        <div className="p-6 rounded-xl border border-red-500/20 bg-red-500/10 text-sm text-red-700 dark:text-red-300">
          {notice?.text || 'Project not found.'}
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: StudioTab; label: string; icon: typeof Sparkles }> = [
    { id: 'brief', label: t.tabs.brief, icon: BookOpen },
    { id: 'outline', label: t.tabs.outline, icon: ListChecks },
    { id: 'script', label: t.tabs.script, icon: FileText },
    { id: 'hooks', label: t.tabs.hooks, icon: Sparkles },
    { id: 'titles', label: t.tabs.titles, icon: Layers },
    { id: 'thumbnails', label: t.tabs.thumbnails, icon: Layers },
    { id: 'seo', label: t.tabs.seo, icon: Search },
    { id: 'assembly', label: t.tabs.assembly, icon: PackageCheck },
    { id: 'sources', label: t.tabs.sources, icon: Link2 },
    { id: 'jobs', label: t.tabs.jobs, icon: Play },
    { id: 'usage', label: t.tabs.usage, icon: BarChart3 },
  ];

  const briefAnalysisSec = sections.find((s) => s.sectionType === 'BRIEF_ANALYSIS') ?? null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#2563EB] cursor-pointer"
          >
            <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            {t.backToList}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">{project.title}</h1>
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded border ${statusBadgeClass(project.status)}`}
            >
              {t.status[project.status]}
            </span>
            <span className="text-xs text-slate-500">
              v{project.version} · {project.language.toUpperCase()} · {project.contentFormat}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleRunTask('/generate', undefined, 'full-pipeline')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            {busyAction === 'full-pipeline' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {t.actions.runFullPipeline}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleSaveDraft()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {t.actions.saveToDraftLibrary}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handlePreparePublishing()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            {t.actions.preparePublishing}
          </button>
          {project.status !== 'ARCHIVED' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleArchiveProject()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              title={t.actions.archiveProject}
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
            title={t.actions.deleteProject}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {confirmDeleteOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300">
          <span>{t.confirmDeleteProject}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-3 py-1 rounded border border-red-500/30 cursor-pointer"
            >
              {t.actions.cancel}
            </button>
            <button
              type="button"
              disabled={busyAction === 'delete'}
              onClick={() => void handleDeleteProject()}
              className="px-3 py-1 rounded bg-red-600 text-white cursor-pointer"
            >
              {t.actions.deleteProject}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{t.externalPublishingDisabledBanner}</span>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 p-3 rounded-lg text-xs border ${
            notice.kind === 'error'
              ? 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-300'
              : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'brief' && briefDraft && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.projectTitle}</label>
                <input
                  type="text"
                  value={briefTitleDraft}
                  onChange={(e) => setBriefTitleDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.workingTitle}</label>
                <input
                  type="text"
                  value={briefDraft.workingTitle}
                  onChange={(e) => setBriefDraft({ ...briefDraft, workingTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.mainTopic}</label>
                <input
                  type="text"
                  value={briefDraft.mainTopic}
                  onChange={(e) => setBriefDraft({ ...briefDraft, mainTopic: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.intendedAudience}</label>
                <input
                  type="text"
                  value={briefDraft.intendedAudience}
                  onChange={(e) => setBriefDraft({ ...briefDraft, intendedAudience: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium mb-1">{t.labels.contentIdea}</label>
                <textarea
                  rows={3}
                  value={briefDraft.contentIdea}
                  onChange={(e) => setBriefDraft({ ...briefDraft, contentIdea: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.audienceLevel}</label>
                <select
                  value={briefDraft.audienceLevel}
                  onChange={(e) =>
                    setBriefDraft({
                      ...briefDraft,
                      audienceLevel: e.target.value as ContentStudioBrief['audienceLevel'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="all">All Levels</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">{t.labels.contentFormat}</label>
                  <input
                    type="text"
                    value={briefDraft.contentFormat}
                    onChange={(e) => setBriefDraft({ ...briefDraft, contentFormat: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t.labels.estimatedDuration}</label>
                  <input
                    type="text"
                    value={briefDraft.estimatedDuration}
                    onChange={(e) => setBriefDraft({ ...briefDraft, estimatedDuration: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.primaryObjective}</label>
                <input
                  type="text"
                  value={briefDraft.primaryObjective}
                  onChange={(e) => setBriefDraft({ ...briefDraft, primaryObjective: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.tone}</label>
                <input
                  type="text"
                  value={briefDraft.tone}
                  onChange={(e) => setBriefDraft({ ...briefDraft, tone: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.keyMessage}</label>
                <textarea
                  rows={2}
                  value={briefDraft.keyMessage}
                  onChange={(e) => setBriefDraft({ ...briefDraft, keyMessage: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.desiredOutcome}</label>
                <textarea
                  rows={2}
                  value={briefDraft.desiredOutcome}
                  onChange={(e) => setBriefDraft({ ...briefDraft, desiredOutcome: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t.labels.primaryKeywords}{' '}
                  <span className="text-slate-400">({t.labels.commaSeparatedHint})</span>
                </label>
                <input
                  type="text"
                  value={briefDraft.primaryKeywords.join(', ')}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, primaryKeywords: splitComma(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t.labels.secondaryKeywords}{' '}
                  <span className="text-slate-400">({t.labels.commaSeparatedHint})</span>
                </label>
                <input
                  type="text"
                  value={briefDraft.secondaryKeywords.join(', ')}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, secondaryKeywords: splitComma(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t.labels.supportingPoints}{' '}
                  <span className="text-slate-400">({t.labels.lineSeparatedHint})</span>
                </label>
                <textarea
                  rows={3}
                  value={briefDraft.supportingPoints.join('\n')}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, supportingPoints: splitLines(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t.labels.excludedTopics}{' '}
                  <span className="text-slate-400">({t.labels.lineSeparatedHint})</span>
                </label>
                <textarea
                  rows={3}
                  value={briefDraft.excludedTopics.join('\n')}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, excludedTopics: splitLines(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.referenceMaterial}</label>
                <textarea
                  rows={2}
                  value={briefDraft.referenceNotes}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, referenceNotes: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t.labels.userInstructions}</label>
                <textarea
                  rows={2}
                  value={briefDraft.userInstructions}
                  onChange={(e) =>
                    setBriefDraft({ ...briefDraft, userInstructions: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            {briefValidationIssues.length > 0 && (
              <div className="space-y-1.5 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-700 dark:text-red-300">
                {briefValidationIssues.map((issue, i) => (
                  <div key={`${issue.code}-${i}`} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleValidateBrief()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                {t.actions.validateBrief}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSaveBrief()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {t.actions.saveBrief}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRunTask('/analyze', undefined, 'analyze-brief')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {busyAction === 'analyze-brief' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {t.actions.analyzeBrief}
              </button>
            </div>
          </div>

          {briefAnalysisSec && renderSectionTab('BRIEF_ANALYSIS', 'brief_analysis')}
        </div>
      )}

      {activeTab === 'outline' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t.tabs.outline}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setOutlineDraft((prev) => [
                    ...prev,
                    {
                      id: `item-${Date.now()}`,
                      kind: 'section',
                      heading: '',
                      summary: '',
                      supportingPoints: [],
                      estimatedSeconds: 120,
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t.actions.addOutlineItem}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRunTask('/outline/generate', undefined, 'gen-outline')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 cursor-pointer"
              >
                {busyAction === 'gen-outline' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {t.actions.generateOutline}
              </button>
              <button
                type="button"
                disabled={busyAction !== null || outlineDraft.length === 0}
                onClick={() => void handleSaveOutline()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {t.actions.saveOutline}
              </button>
            </div>
          </div>

          {outlineDraft.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">{t.labels.noSectionYet}</p>
          ) : (
            <div className="space-y-3">
              {outlineDraft.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">#{idx + 1}</span>
                    <input
                      type="text"
                      value={item.heading}
                      onChange={(e) => {
                        const next = [...outlineDraft];
                        next[idx] = { ...item, heading: e.target.value };
                        setOutlineDraft(next);
                      }}
                      placeholder="Section heading"
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 text-sm rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827]"
                    />
                    <input
                      type="number"
                      min={0}
                      max={14400}
                      step={15}
                      value={item.estimatedSeconds ?? ''}
                      onChange={(e) => {
                        const next = [...outlineDraft];
                        next[idx] = {
                          ...item,
                          estimatedSeconds: e.target.value ? Number(e.target.value) : null,
                        };
                        setOutlineDraft(next);
                      }}
                      placeholder="sec"
                      className="w-20 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827]"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...outlineDraft];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        setOutlineDraft(next);
                      }}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      title={t.actions.moveUp}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === outlineDraft.length - 1}
                      onClick={() => {
                        const next = [...outlineDraft];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        setOutlineDraft(next);
                      }}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      title={t.actions.moveDown}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutlineDraft(outlineDraft.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded border border-red-500/30 text-red-600 dark:text-red-400 cursor-pointer"
                      title={t.actions.removeItem}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={item.summary}
                    onChange={(e) => {
                      const next = [...outlineDraft];
                      next[idx] = { ...item, summary: e.target.value };
                      setOutlineDraft(next);
                    }}
                    placeholder="Section summary"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827]"
                  />
                  <textarea
                    rows={2}
                    value={item.supportingPoints.join('\n')}
                    onChange={(e) => {
                      const next = [...outlineDraft];
                      next[idx] = { ...item, supportingPoints: splitLines(e.target.value) };
                      setOutlineDraft(next);
                    }}
                    placeholder={t.labels.lineSeparatedHint}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827]"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'script' && renderSectionTab('SCRIPT', 'script')}
      {activeTab === 'hooks' && renderSectionTab('HOOKS', 'hooks')}
      {activeTab === 'titles' && renderSectionTab('TITLES', 'titles')}
      {activeTab === 'thumbnails' && renderSectionTab('THUMBNAIL_CONCEPTS', 'thumbnail_concepts')}
      {activeTab === 'seo' && renderSectionTab('SEO', 'seo')}

      {activeTab === 'assembly' && (
        <div className="space-y-4">
          {assemblyValidation && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  {assemblyValidation.ready ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  )}
                  {t.labels.readinessChecks}
                </h2>
                <span className="text-xs text-slate-500">
                  {assemblyValidation.ready ? t.labels.readyForHandoff : t.labels.notReadyYet}
                </span>
              </div>
              {assemblyValidation.issues.length > 0 && (
                <div className="space-y-1.5">
                  {assemblyValidation.issues.map((issue, idx) => (
                    <div
                      key={`${issue.code}-${idx}`}
                      className={`flex items-center gap-2 text-xs p-2 rounded-lg border ${
                        issue.blocking
                          ? 'border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300'
                          : 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <span className="font-semibold uppercase text-[10px]">
                        {issue.blocking ? t.labels.blockingIssue : t.labels.warningIssue}
                      </span>
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {assembly && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Selected Title</div>
                  <div className="font-medium mt-0.5">{assembly.selectedTitle}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Selected Hook</div>
                  <div className="mt-0.5">{assembly.selectedHook || '—'}</div>
                </div>
                <div className="md:col-span-2">
                  <div className="text-xs text-slate-500">SEO Description</div>
                  <div className="mt-0.5 whitespace-pre-wrap text-xs">{assembly.description || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Tags</div>
                  <div className="mt-0.5 text-xs">{assembly.tags.length > 0 ? assembly.tags.join(', ') : '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Hashtags</div>
                  <div className="mt-0.5 text-xs">
                    {assembly.hashtags.length > 0 ? assembly.hashtags.join(' ') : '—'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleSaveDraft()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {t.actions.saveToDraftLibrary}
                </button>
                {assembly.linkedDraftId && (
                  <button
                    type="button"
                    onClick={() => onNavigate?.('draft-library', { draftId: assembly.linkedDraftId! })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {t.actions.openDraft}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handlePreparePublishing()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  {t.actions.preparePublishing}
                </button>
                {assembly.linkedPublishingPackageId && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate?.('publishing-workflow', {
                        packageId: assembly.linkedPublishingPackageId!,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    {t.actions.openPublishingPackage}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'sources' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          {sources.length === 0 ? (
            <div className="text-center py-8 space-y-2">
              <Link2 className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="text-sm font-semibold">{t.labels.noSourcesTitle}</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">{t.labels.noSourcesBody}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <div>
                    <div className="font-semibold">{src.label}</div>
                    <div className="text-slate-500">
                      {src.sourceType}
                      {src.refId ? ` · ${src.refId}` : ''}
                    </div>
                  </div>
                  <span className="text-slate-400">{new Date(src.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'jobs' && (
        <div className="space-y-3">
          {jobs.length === 0 ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Play className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="text-sm font-semibold">{t.labels.noJobsTitle}</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">{t.labels.noJobsBody}</p>
            </div>
          ) : (
            jobs.map((job) => (
              <div
                key={job.id}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span>{t.jobStatus[job.status]}</span>
                    <span className="text-slate-500">{job.progressPct}%</span>
                    <span className="text-slate-400">{new Date(job.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(job.status === 'FAILED' || job.status === 'PARTIAL' || job.status === 'CANCELLED') && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleRetryJob(job.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-blue-500/30 text-blue-700 dark:text-blue-300 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {t.actions.retryJob}
                      </button>
                    )}
                    {(job.status === 'QUEUED' || job.status === 'PROCESSING') && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleCancelJob(job.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-red-500/30 text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        {t.actions.cancelJob}
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {job.steps.map((s) => (
                    <div
                      key={s.taskType}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{s.taskType}</span>
                        <span className="text-slate-500">{s.status}</span>
                        {s.providerId && (
                          <span className="text-slate-400">
                            {s.providerId}
                            {s.model ? ` / ${s.model}` : ''}
                          </span>
                        )}
                      </div>
                      {s.errorMessageSafe && (
                        <span className="text-red-600 dark:text-red-400">{s.errorMessageSafe}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'usage' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {!usage || usage.totalRuns === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">{t.labels.noUsageData}</p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">{t.labels.totalRuns}</div>
                  <div className="text-xl font-semibold mt-1">{usage.totalRuns}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">{t.labels.totalTokens}</div>
                  <div className="text-xl font-semibold mt-1">
                    {usage.totalTokens !== null ? usage.totalTokens.toLocaleString() : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">{t.labels.estimatedCost}</div>
                  <div className="text-xl font-semibold mt-1">
                    {usage.estimatedCostUsd !== null ? `$${usage.estimatedCostUsd.toFixed(6)}` : '—'}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 text-start">Section</th>
                      <th className="py-2 text-start">Variants</th>
                      <th className="py-2 text-start">Providers / Models</th>
                      <th className="py-2 text-start">Tokens</th>
                      <th className="py-2 text-start">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.byTask.map((row) => (
                      <tr
                        key={row.sectionType}
                        className="border-b border-slate-100 dark:border-slate-800/60"
                      >
                        <td className="py-2 font-medium">{row.sectionType}</td>
                        <td className="py-2">{row.variantCount}</td>
                        <td className="py-2">
                          {row.providers.join(', ') || '—'}
                          {row.models.length > 0 ? ` (${row.models.join(', ')})` : ''}
                        </td>
                        <td className="py-2">
                          {row.totalTokens !== null ? row.totalTokens.toLocaleString() : '—'}
                        </td>
                        <td className="py-2">
                          {row.estimatedCostUsd !== null ? `$${row.estimatedCostUsd.toFixed(6)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">{usage.costNotice}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
