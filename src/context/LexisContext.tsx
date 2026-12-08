import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  NoteImportEpisode,
  NoteMagazineEpisodeSummary,
  NoteMagazineSummary,
  RelatedProjectContextPayload,
} from '../lib/api';
import { deleteImageAsset, loadAllImageAssets, saveImageAsset } from '../lib/imageDb';
import type { ImagePromptSource } from '../lib/imagePromptBuilder';
import { storage } from '../lib/storage';
import {
  DEFAULT_DESK_CATEGORY_COLORS,
  type AnalysisRecord,
  type ChatMessage,
  type DeskCategoryColors,
  type DeskColorGroup,
  type DeskColorToken,
  type DeskSplitMode,
  type DictionaryCategory,
  type DictionaryEntry,
  type DraftDictionaryPayload,
  type ExternalService,
  type ForeshadowingItem,
  type LayoutMode,
  type ManuscriptDoc,
  type Project,
  type ProjectSourceLink,
  type ProjectStatus,
  type PromptTemplate,
  type ResearchRecord,
  type SeriesGroup,
  type TopView,
  type VisualRecord,
  type WorkbenchKind,
} from '../types/lexis';

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface CreateProjectInput {
  name: string;
  description: string;
  continuityBible: string;
  seriesName?: string;
  episodeNumber?: number;
  status?: ProjectStatus;
  storySummary?: string;
  linkedProjectIds?: string[];
}

interface LexisContextValue {
  // Top-level Writer's Desk navigation + legacy workbench flags
  topView: TopView;
  setTopView: (view: TopView) => void;
  deskSplitMode: DeskSplitMode;
  setDeskSplitMode: (mode: DeskSplitMode) => void;
  exitFocusMode: () => void;
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  primaryTool: WorkbenchKind;
  setPrimaryTool: (tool: WorkbenchKind) => void;
  secondaryTool: WorkbenchKind;
  setSecondaryTool: (tool: WorkbenchKind) => void;
  dockOpen: boolean;
  setDockOpen: (open: boolean) => void;

  // Projects (= Series), Episodes & Cross-Series Foreshadowings
  projects: Project[];
  seriesGroups: SeriesGroup[];
  activeSeriesGroup: SeriesGroup | null;
  selectSeries: (seriesKey: string) => void;
  activeProjectId: string; // 'all' or project/episode id
  setActiveProjectId: (id: string) => void;
  activeProject: Project | null;
  linkedProjects: Project[];
  activeLinkedStoryIds: string[];
  toggleLinkedStoryContext: (projectId: string) => void;
  activeLinkedStoriesPayload: RelatedProjectContextPayload[];
  foreshadowings: ForeshadowingItem[];
  addForeshadowing: (input: {
    title: string;
    detail: string;
    originSeriesName?: string;
    originEpisodeLabel?: string;
    targetSeriesName?: string;
  }) => void;
  toggleForeshadowingIncluded: (id: string) => void;
  toggleForeshadowingStatus: (id: string) => void;
  deleteForeshadowing: (id: string) => void;
  createProject: (input: CreateProjectInput) => Project;
  createNextEpisode: (fromProjectId: string) => Project | null;
  updateProject: (id: string, patch: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  addProjectSourceLink: (projectId: string, link: Omit<ProjectSourceLink, 'id'>) => void;
  removeProjectSourceLink: (projectId: string, linkId: string) => void;
  commitImportedNoteSeries: (input: {
    seriesName: string;
    nextEpisodeTitle: string;
    continuityBible: string;
    episodes: NoteImportEpisode[];
    sourceLinks: Array<Omit<ProjectSourceLink, 'id'>>;
    createNextDraft?: boolean;
    magazineUrl?: string;
  }) => Promise<Project>;
  commitBatchNoteMagazines: (input: {
    items: Array<{
      magazine: NoteMagazineSummary;
      episodes: NoteMagazineEpisodeSummary[];
    }>;
    linkSequential?: boolean;
    createNextDraftOnLast?: boolean;
  }) => Project | null;
  projectModalMode: 'create' | 'edit' | null;
  setProjectModalMode: (mode: 'create' | 'edit' | null) => void;
  noteImportModalOpen: boolean;
  setNoteImportModalOpen: (open: boolean) => void;

  // Per-project Manuscripts (Writer's Desk right studio)
  manuscripts: Record<string, ManuscriptDoc>;
  currentManuscript: ManuscriptDoc;
  updateCurrentManuscript: (patch: Partial<ManuscriptDoc>) => void;
  applyGeminiManuscript: (title: string, body: string, editorNote?: string) => void;
  undoManuscript: () => void;
  insertSnippetToManuscript: (snippet: string, label?: string) => void;
  registerManuscriptInserter: (fn: ((snippet: string) => boolean) | null) => void;

  // Desk Category Color Preferences
  deskCategoryColors: DeskCategoryColors;
  setDeskCategoryColor: (group: DeskColorGroup, token: DeskColorToken) => void;
  resetDeskCategoryColors: () => void;

  // Shared Dictionary & Multimodal Assets
  entries: DictionaryEntry[];
  scopedEntries: DictionaryEntry[];
  linkedProjectEntries: DictionaryEntry[];
  deskEntries: DictionaryEntry[];
  imageAssets: Record<string, string>;
  registerImageAsset: (dataUrl: string) => Promise<string>;
  createEntry: (input: {
    key: string;
    title: string;
    category: DictionaryCategory;
    projectId?: string;
    content: string;
    summary: string;
    sourceService: string;
    promptUsed?: string;
    citations?: DictionaryEntry['citations'];
    svgMarkup?: string;
    imageDataUrl?: string;
    imageAssetId?: string;
    mediaDataUrl?: string;
    mediaAssetId?: string;
    mediaMimeType?: string;
    fileName?: string;
    fileSize?: number;
    continuityNotes?: string;
    transcript?: string;
    externalUrl?: string;
    musicMood?: string;
    chatTurns?: ChatMessage[];
    tags: string[];
    relatedIds?: string[];
    pinned?: boolean;
  }) => Promise<DictionaryEntry>;
  duplicateEntryToActiveProject: (entryId: string) => Promise<DictionaryEntry | null>;
  updateEntry: (id: string, patch: Partial<DictionaryEntry>) => void;
  replaceEntryVisual: (id: string, file: File) => Promise<boolean>;
  deleteEntry: (id: string) => void;
  togglePinEntry: (id: string) => void;
  ingestFiles: (
    files: FileList | File[],
    options?: { sourceService?: string; projectId?: string; externalUrl?: string; autoAttach?: boolean }
  ) => Promise<DictionaryEntry[]>;
  archiveChatThread: (customTitle?: string) => Promise<DictionaryEntry | null>;
  exportDictionaryJson: () => void;
  importDictionaryJson: (rawJson: string) => { added: number; updated: number };

  // Dictionary Reference Injection, Compare & Cross-Model Handoff
  attachedEntryIds: string[];
  attachedEntries: DictionaryEntry[];
  toggleAttachEntry: (id: string) => void;
  attachEntry: (id: string) => void;
  detachEntry: (id: string) => void;
  selectAllDeskEntries: () => void;
  clearAttachedEntries: () => void;
  compareEntryIds: string[];
  setCompareEntryIds: React.Dispatch<React.SetStateAction<string[]>>;
  sendEntriesToAnalyze: (ids: string[]) => void;

  handoffEntryIds: string[] | null;
  openHandoffModal: (ids: string[]) => void;
  closeHandoffModal: () => void;

  // Modals / Drawers
  saveModalDraft: DraftDictionaryPayload | null;
  openSaveModal: (draft: DraftDictionaryPayload) => void;
  closeSaveModal: () => void;
  inspectedEntryId: string | null;
  setInspectedEntryId: (id: string | null) => void;
  previewVisualEntryId: string | null;
  setPreviewVisualEntryId: (id: string | null) => void;
  illustrationDraftModalOpen: boolean;
  setIllustrationDraftModalOpen: (open: boolean) => void;
  imagePromptExportSource: ImagePromptSource | null;
  setImagePromptExportSource: (source: ImagePromptSource | null) => void;

  // Auxiliary Workbench states
  chatMessages: ChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  pendingChatPrompt: string | null;
  consumePendingChatPrompt: () => string | null;
  launchPromptInChat: (prompt: string) => void;

  researchHistory: ResearchRecord[];
  setResearchHistory: React.Dispatch<React.SetStateAction<ResearchRecord[]>>;

  visualHistory: VisualRecord[];
  setVisualHistory: React.Dispatch<React.SetStateAction<VisualRecord[]>>;

  analysisHistory: AnalysisRecord[];
  setAnalysisHistory: React.Dispatch<React.SetStateAction<AnalysisRecord[]>>;

  externalServices: ExternalService[];
  addExternalService: (service: Omit<ExternalService, 'id'>) => void;
  removeExternalService: (id: string) => void;

  promptTemplates: PromptTemplate[];
  addPromptTemplate: (tpl: Omit<PromptTemplate, 'id'>) => void;
  removePromptTemplate: (id: string) => void;

  // Toast
  toast: ToastNotice | null;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
}

const LexisContext = createContext<LexisContextValue | null>(null);

const MAX_ATTACHED_ENTRIES = 10;

function normalizeSlug(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || `item-${Date.now().toString(36).slice(-4)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('ファイルの読み込みに失敗しました'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('テキスト読み込みに失敗しました'));
    reader.readAsText(file);
  });
}

function isTextLikeFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (['application/json', 'application/xml', 'application/javascript'].includes(file.type)) return true;
  return /\.(txt|md|markdown|csv|json|ts|tsx|js|jsx|py|html|css|yml|yaml|xml|sql|log)$/i.test(file.name);
}

function computeDefaultAttachments(
  projectId: string,
  projects: Project[],
  entries: DictionaryEntry[]
): string[] {
  if (projectId === 'all') {
    return entries.slice(0, 4).map((e) => e.id);
  }
  const project = projects.find((p) => p.id === projectId);
  const own = entries.filter((e) => e.projectId === projectId);
  const linkedIds = new Set(project?.linkedProjectIds ?? []);
  const linkedPinned = entries.filter(
    (e) => e.projectId && linkedIds.has(e.projectId) && (e.pinned || e.category === 'visual')
  );
  const merged: string[] = [];
  for (const item of [...own, ...linkedPinned]) {
    if (!merged.includes(item.id) && merged.length < 6) {
      merged.push(item.id);
    }
  }
  return merged;
}

export function LexisProvider({ children }: { children: React.ReactNode }) {
  const [topView, setTopView] = useState<TopView>('desk');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('single');
  const [primaryTool, setPrimaryTool] = useState<WorkbenchKind>('chat');
  const [secondaryTool, setSecondaryTool] = useState<WorkbenchKind>('research');
  const [dockOpen, setDockOpen] = useState<boolean>(true);

  const [projects, setProjects] = useState<Project[]>(() => storage.loadProjects());
  const [activeProjectId, setActiveProjectIdState] = useState<string>(() => {
    const initialProjects = storage.loadProjects();
    return initialProjects[0]?.id ?? 'all';
  });
  const [projectModalMode, setProjectModalMode] = useState<'create' | 'edit' | null>(null);
  const [noteImportModalOpen, setNoteImportModalOpen] = useState<boolean>(false);

  const [entries, setEntries] = useState<DictionaryEntry[]>(() => storage.loadEntries());
  const [manuscripts, setManuscripts] = useState<Record<string, ManuscriptDoc>>(() =>
    storage.loadManuscripts()
  );
  const [imageAssets, setImageAssets] = useState<Record<string, string>>({});

  const [activeLinkedStoryIds, setActiveLinkedStoryIds] = useState<string[]>(() => {
    const initialProjects = storage.loadProjects();
    return initialProjects[0]?.linkedProjectIds ?? [];
  });

  const [attachedEntryIds, setAttachedEntryIds] = useState<string[]>(() => {
    const initialProjects = storage.loadProjects();
    const initialEntries = storage.loadEntries();
    const firstId = initialProjects[0]?.id ?? 'all';
    return computeDefaultAttachments(firstId, initialProjects, initialEntries);
  });

  const [compareEntryIds, setCompareEntryIds] = useState<string[]>(() => {
    const initial = storage.loadEntries();
    return initial.slice(0, 2).map((e) => e.id);
  });

  const [handoffEntryIds, setHandoffEntryIds] = useState<string[] | null>(null);
  const [saveModalDraft, setSaveModalDraft] = useState<DraftDictionaryPayload | null>(null);
  const [inspectedEntryId, setInspectedEntryId] = useState<string | null>(null);
  const [previewVisualEntryId, setPreviewVisualEntryId] = useState<string | null>(null);
  const [illustrationDraftModalOpen, setIllustrationDraftModalOpen] = useState(false);
  const [imagePromptExportSource, setImagePromptExportSource] = useState<ImagePromptSource | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => storage.loadChat());
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [researchHistory, setResearchHistory] = useState<ResearchRecord[]>(() => storage.loadResearch());
  const [visualHistory, setVisualHistory] = useState<VisualRecord[]>(() => storage.loadVisual());
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisRecord[]>(() => storage.loadAnalysis());
  const [externalServices, setExternalServices] = useState<ExternalService[]>(() => storage.loadServices());
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>(() => storage.loadPrompts());
  const [deskCategoryColors, setDeskCategoryColors] = useState<DeskCategoryColors>(() =>
    storage.loadDeskCategoryColors()
  );
  const [deskSplitMode, setDeskSplitModeState] = useState<DeskSplitMode>(() =>
    storage.loadDeskSplitMode()
  );
  const [foreshadowings, setForeshadowings] = useState<ForeshadowingItem[]>(() =>
    storage.loadForeshadowings()
  );
  const lastNonFocusSplitRef = useRef<'balanced' | 'writer-wide'>(
    deskSplitMode === 'writer-wide' ? 'writer-wide' : 'balanced'
  );

  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  // Hydrate IndexedDB media blobs on boot
  useEffect(() => {
    let active = true;
    loadAllImageAssets().then((map) => {
      if (active) setImageAssets(map);
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync structured workspace data to localStorage
  useEffect(() => storage.saveProjects(projects), [projects]);
  useEffect(() => storage.saveEntries(entries), [entries]);
  useEffect(() => storage.saveManuscripts(manuscripts), [manuscripts]);
  useEffect(() => storage.saveChat(chatMessages), [chatMessages]);
  useEffect(() => storage.saveResearch(researchHistory), [researchHistory]);
  useEffect(() => storage.saveVisual(visualHistory), [visualHistory]);
  useEffect(() => storage.saveAnalysis(analysisHistory), [analysisHistory]);
  useEffect(() => storage.saveServices(externalServices), [externalServices]);
  useEffect(() => storage.savePrompts(promptTemplates), [promptTemplates]);
  useEffect(() => storage.saveDeskCategoryColors(deskCategoryColors), [deskCategoryColors]);
  useEffect(() => storage.saveDeskSplitMode(deskSplitMode), [deskSplitMode]);
  useEffect(() => storage.saveForeshadowings(foreshadowings), [foreshadowings]);

  const setDeskSplitMode = useCallback((mode: DeskSplitMode) => {
    if (mode !== 'focus') {
      lastNonFocusSplitRef.current = mode;
    }
    setDeskSplitModeState(mode);
  }, []);

  const exitFocusMode = useCallback(() => {
    setDeskSplitModeState(lastNonFocusSplitRef.current);
  }, []);

  const setDeskCategoryColor = useCallback((group: DeskColorGroup, token: DeskColorToken) => {
    setDeskCategoryColors((prev) => ({ ...prev, [group]: token }));
  }, []);

  const resetDeskCategoryColors = useCallback(() => {
    setDeskCategoryColors({ ...DEFAULT_DESK_CATEGORY_COLORS });
    showToast('カテゴリ配色を初期設定（画像＝赤・BGM＝琥珀・メモ＝青・書類＝緑）に戻しました', 'info');
  }, [showToast]);

  const setActiveProjectId = useCallback(
    (nextId: string) => {
      setActiveProjectIdState(nextId);
      const nextProj = nextId === 'all' ? null : projects.find((p) => p.id === nextId) ?? null;
      setActiveLinkedStoryIds(nextProj?.linkedProjectIds ?? []);
      setAttachedEntryIds(computeDefaultAttachments(nextId, projects, entries));
    },
    [projects, entries]
  );

  const activeProject = useMemo(
    () => (activeProjectId === 'all' ? null : projects.find((p) => p.id === activeProjectId) ?? null),
    [activeProjectId, projects]
  );

  // Group individual episodes into Series (= Project in the user's mental model)
  const seriesGroups = useMemo<SeriesGroup[]>(() => {
    const byKey = new Map<string, Project[]>();
    const keyById = new Map<string, string>();

    for (const p of projects) {
      const seriesKey = p.seriesName?.trim() || p.name;
      keyById.set(p.id, seriesKey);
      const list = byKey.get(seriesKey) ?? [];
      list.push(p);
      byKey.set(seriesKey, list);
    }

    const groups: SeriesGroup[] = [];
    for (const [seriesKey, rawList] of byKey.entries()) {
      const episodes = [...rawList].sort((a, b) => {
        const epA = a.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        const epB = b.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        if (epA !== epB) return epA - epB;
        return a.createdAt.localeCompare(b.createdAt);
      });
      const activeEpisode =
        [...episodes].reverse().find((ep) => ep.status !== 'completed') ??
        episodes[episodes.length - 1];
      const status: ProjectStatus = episodes.some((ep) => ep.status !== 'completed')
        ? 'active'
        : 'completed';
      const linkedKeysSet = new Set<string>();
      for (const ep of episodes) {
        for (const lid of ep.linkedProjectIds ?? []) {
          const targetKey = keyById.get(lid);
          if (targetKey && targetKey !== seriesKey) {
            linkedKeysSet.add(targetKey);
          }
        }
      }
      groups.push({
        seriesKey,
        label: seriesKey,
        episodes,
        activeEpisode,
        status,
        linkedSeriesKeys: Array.from(linkedKeysSet),
      });
    }

    // Order series: active ones first, then by most recently updated episode
    return groups.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      const aLatest = a.episodes.reduce((acc, ep) => (ep.updatedAt > acc ? ep.updatedAt : acc), '');
      const bLatest = b.episodes.reduce((acc, ep) => (ep.updatedAt > acc ? ep.updatedAt : acc), '');
      return bLatest.localeCompare(aLatest);
    });
  }, [projects]);

  const activeSeriesGroup = useMemo(() => {
    if (activeProject) {
      const key = activeProject.seriesName?.trim() || activeProject.name;
      return seriesGroups.find((g) => g.seriesKey === key) ?? null;
    }
    return null;
  }, [activeProject, seriesGroups]);

  const selectSeries = useCallback(
    (seriesKey: string) => {
      if (seriesKey === 'all') {
        setActiveProjectId('all');
        return;
      }
      const group = seriesGroups.find((g) => g.seriesKey === seriesKey);
      if (group) {
        setActiveProjectId(group.activeEpisode.id);
      }
    },
    [seriesGroups, setActiveProjectId]
  );

  const addForeshadowing = useCallback(
    (input: {
      title: string;
      detail: string;
      originSeriesName?: string;
      originEpisodeLabel?: string;
      targetSeriesName?: string;
    }) => {
      const title = input.title.trim();
      if (!title) return;
      const now = new Date().toISOString();
      const item: ForeshadowingItem = {
        id: `fsh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title,
        detail: input.detail.trim(),
        originSeriesName: input.originSeriesName?.trim() || undefined,
        originEpisodeLabel: input.originEpisodeLabel?.trim() || undefined,
        targetSeriesName:
          input.targetSeriesName?.trim() ||
          activeSeriesGroup?.seriesKey ||
          activeProject?.seriesName ||
          undefined,
        status: 'open',
        included: true,
        createdAt: now,
        updatedAt: now,
      };
      setForeshadowings((prev) => [item, ...prev]);
      showToast(`過去のふくせん「${title}」を追加しました`, 'success');
    },
    [activeSeriesGroup?.seriesKey, activeProject?.seriesName, showToast]
  );

  const toggleForeshadowingIncluded = useCallback((id: string) => {
    setForeshadowings((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, included: !item.included, updatedAt: new Date().toISOString() } : item
      )
    );
  }, []);

  const toggleForeshadowingStatus = useCallback((id: string) => {
    setForeshadowings((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: item.status === 'open' ? 'resolved' : 'open',
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
  }, []);

  const deleteForeshadowing = useCallback(
    (id: string) => {
      setForeshadowings((prev) => prev.filter((item) => item.id !== id));
      showToast('伏線メモを削除しました', 'info');
    },
    [showToast]
  );

  const linkedProjects = useMemo(() => {
    if (!activeProject?.linkedProjectIds?.length) return [];
    const byId = new Map(projects.map((p) => [p.id, p]));
    return activeProject.linkedProjectIds
      .filter((id) => id !== activeProject.id)
      .map((id) => byId.get(id))
      .filter((p): p is Project => Boolean(p));
  }, [activeProject, projects]);

  const scopedEntries = useMemo(() => {
    if (activeProjectId === 'all') return entries;
    return entries.filter((e) => e.projectId === activeProjectId);
  }, [entries, activeProjectId]);

  const linkedProjectEntries = useMemo(() => {
    if (linkedProjects.length === 0) return [];
    const linkedSet = new Set(linkedProjects.map((p) => p.id));
    return entries.filter((e) => e.projectId && linkedSet.has(e.projectId));
  }, [entries, linkedProjects]);

  const deskEntries = useMemo(() => {
    if (activeProjectId === 'all') return entries;
    const seen = new Set<string>();
    const combined: DictionaryEntry[] = [];
    for (const item of [...scopedEntries, ...linkedProjectEntries]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [activeProjectId, entries, scopedEntries, linkedProjectEntries]);

  const toggleLinkedStoryContext = useCallback(
    (projectId: string) => {
      setActiveLinkedStoryIds((prev) =>
        prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
      );
    },
    []
  );

  const activeLinkedStoriesPayload = useMemo<RelatedProjectContextPayload[]>(() => {
    const activeSet = new Set(activeLinkedStoryIds);
    const items: RelatedProjectContextPayload[] = linkedProjects
      .filter((p) => activeSet.has(p.id))
      .map((p) => {
        const doc = manuscripts[p.id];
        return {
          name: p.name,
          seriesName: p.seriesName,
          episodeNumber: p.episodeNumber,
          status: p.status,
          storySummary: p.storySummary || p.description,
          continuityBible: p.continuityBible,
          manuscriptExcerpt: doc?.body ? doc.body.slice(0, 2600) : undefined,
        };
      });

    const activeSeriesName = activeSeriesGroup?.seriesKey || activeProject?.seriesName;
    const activeForeshadowings = foreshadowings.filter(
      (f) =>
        f.included &&
        (!f.targetSeriesName || !activeSeriesName || f.targetSeriesName === activeSeriesName)
    );
    if (activeForeshadowings.length > 0) {
      items.push({
        name: '過去のふくせん（シリーズ横断で回収・意識する伏線一覧）',
        seriesName: activeSeriesName || 'シリーズ横断',
        status: 'open',
        storySummary: activeForeshadowings
          .map(
            (f) =>
              `・[${f.status === 'resolved' ? '回収済' : '未回収'}] ${f.title}${
                f.originSeriesName ? `（出典: ${f.originSeriesName}${f.originEpisodeLabel ? ` ${f.originEpisodeLabel}` : ''}）` : ''
              }: ${f.detail}`
          )
          .join('\n'),
      });
    }

    return items;
  }, [
    linkedProjects,
    activeLinkedStoryIds,
    manuscripts,
    foreshadowings,
    activeSeriesGroup?.seriesKey,
    activeProject?.seriesName,
  ]);

  // Current manuscript for activeProjectId (falls back to clean blank doc)
  const currentManuscript = useMemo<ManuscriptDoc>(() => {
    const existing = manuscripts[activeProjectId];
    if (existing) return existing;
    return {
      projectId: activeProjectId,
      title: activeProject?.name ?? '',
      format: 'note',
      body: '',
      updatedAt: new Date().toISOString(),
    };
  }, [manuscripts, activeProjectId, activeProject]);

  const updateCurrentManuscript = useCallback(
    (patch: Partial<ManuscriptDoc>) => {
      setManuscripts((prev) => {
        const existing = prev[activeProjectId] ?? {
          projectId: activeProjectId,
          title: activeProject?.name ?? '',
          format: 'note' as const,
          body: '',
          updatedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          [activeProjectId]: {
            ...existing,
            ...patch,
            projectId: activeProjectId,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [activeProjectId, activeProject]
  );

  const applyGeminiManuscript = useCallback(
    (title: string, body: string, editorNote?: string) => {
      setManuscripts((prev) => {
        const existing = prev[activeProjectId];
        return {
          ...prev,
          [activeProjectId]: {
            projectId: activeProjectId,
            title: title || existing?.title || activeProject?.name || '無題の記事',
            format: existing?.format ?? 'note',
            body,
            previousBody: existing?.body,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      showToast(editorNote ? `Gemini統合完了: ${editorNote}` : 'Geminiが原稿を更新しました', 'success');
    },
    [activeProjectId, activeProject, showToast]
  );

  const undoManuscript = useCallback(() => {
    setManuscripts((prev) => {
      const existing = prev[activeProjectId];
      if (!existing || existing.previousBody === undefined) return prev;
      return {
        ...prev,
        [activeProjectId]: {
          ...existing,
          body: existing.previousBody,
          previousBody: undefined,
          updatedAt: new Date().toISOString(),
        },
      };
    });
    showToast('直前の原稿状態に戻しました', 'info');
  }, [activeProjectId, showToast]);

  const manuscriptInserterRef = useRef<((snippet: string) => boolean) | null>(null);

  const registerManuscriptInserter = useCallback(
    (fn: ((snippet: string) => boolean) | null) => {
      manuscriptInserterRef.current = fn;
    },
    []
  );

  const insertSnippetToManuscript = useCallback(
    (snippet: string, label?: string) => {
      const cleanSnippet = snippet.trim();
      if (!cleanSnippet) return;
      if (manuscriptInserterRef.current && manuscriptInserterRef.current(cleanSnippet)) {
        showToast(label ? `${label} をカーソル位置へ挿入しました` : 'カーソル位置へ挿入しました', 'success');
        return;
      }
      setManuscripts((prev) => {
        const existing = prev[activeProjectId] ?? {
          projectId: activeProjectId,
          title: activeProject?.name ?? '',
          format: 'note' as const,
          body: '',
          updatedAt: new Date().toISOString(),
        };
        const sep = existing.body.trim().length > 0 ? '\n\n' : '';
        return {
          ...prev,
          [activeProjectId]: {
            ...existing,
            previousBody: existing.body,
            body: `${existing.body.trimEnd()}${sep}${cleanSnippet}`,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      showToast(label ? `${label} を原稿へ挿入しました` : '素材を原稿へ挿入しました', 'success');
    },
    [activeProjectId, activeProject, showToast]
  );

  const createProject = useCallback(
    (input: CreateProjectInput) => {
      const now = new Date().toISOString();
      const linked = Array.from(new Set(input.linkedProjectIds ?? []));
      const proj: Project = {
        id: `proj-${Date.now().toString(36)}`,
        name: input.name.trim() || '新規プロジェクト',
        description: input.description.trim(),
        continuityBible: input.continuityBible.trim(),
        seriesName: input.seriesName?.trim() || undefined,
        episodeNumber: input.episodeNumber,
        status: input.status ?? 'active',
        storySummary: input.storySummary?.trim() || undefined,
        linkedProjectIds: linked,
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [proj, ...prev]);
      setActiveProjectIdState(proj.id);
      setActiveLinkedStoryIds(linked);
      setAttachedEntryIds(computeDefaultAttachments(proj.id, [proj, ...projects], entries));
      showToast(`プロジェクト「${proj.name}」を作成しました`, 'success');
      return proj;
    },
    [projects, entries, showToast]
  );

  const createNextEpisode = useCallback(
    (fromProjectId: string): Project | null => {
      const base = projects.find((p) => p.id === fromProjectId);
      if (!base) return null;

      const seriesName = base.seriesName?.trim() || base.name.replace(/^第\d+話[：:\s]*/, '').slice(0, 20);
      const sameSeries = projects.filter((p) => p.seriesName === seriesName);
      const maxEp = sameSeries.reduce((acc, p) => Math.max(acc, p.episodeNumber ?? 0), base.episodeNumber ?? 1);
      const nextEp = maxEp + 1;

      const inheritedLinks = Array.from(
        new Set([base.id, ...(base.linkedProjectIds ?? [])].filter((id) => id !== ''))
      );

      const newProj = createProject({
        name: `第${nextEp}話：${seriesName}（続編）`,
        seriesName,
        episodeNumber: nextEp,
        status: 'active',
        description: `${base.name} の続きとして作成。前話および関連シリーズの流れ・素材を引き継ぎます。`,
        storySummary: `前話（${base.name}）の流れを受けて展開する第${nextEp}話。`,
        continuityBible: base.continuityBible,
        linkedProjectIds: inheritedLinks,
      });

      return newProj;
    },
    [projects, createProject]
  );

  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p))
      );
      if (id === activeProjectId && patch.linkedProjectIds) {
        setActiveLinkedStoryIds(patch.linkedProjectIds);
      }
      showToast('プロジェクト設定・関連リンクを更新しました', 'success');
    },
    [activeProjectId, showToast]
  );

  const deleteProject = useCallback(
    (id: string) => {
      setProjects((prev) =>
        prev
          .filter((p) => p.id !== id)
          .map((p) => ({
            ...p,
            linkedProjectIds: (p.linkedProjectIds ?? []).filter((lid) => lid !== id),
          }))
      );
      setEntries((prev) => prev.map((e) => (e.projectId === id ? { ...e, projectId: undefined } : e)));
      setActiveProjectIdState((prev) => (prev === id ? 'all' : prev));
      showToast('プロジェクトを削除しました（素材は「すべての案件」に残ります）', 'info');
    },
    [showToast]
  );

  const registerImageAsset = useCallback(async (dataUrl: string) => {
    const assetId = `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await saveImageAsset(assetId, dataUrl);
    setImageAssets((prev) => ({ ...prev, [assetId]: dataUrl }));
    return assetId;
  }, []);

  const addProjectSourceLink = useCallback(
    (projectId: string, link: Omit<ProjectSourceLink, 'id'>) => {
      const cleanUrl = link.url.trim();
      if (!/^https?:\/\//i.test(cleanUrl)) {
        showToast('有効なURL（https://...）を入力してください', 'error');
        return;
      }
      const newLink: ProjectSourceLink = {
        ...link,
        url: cleanUrl,
        id: `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      };
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const existing = p.sourceLinks ?? [];
          if (existing.some((item) => item.url === cleanUrl)) return p;
          return {
            ...p,
            sourceLinks: [...existing, newLink],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      showToast(`参照リンク「${newLink.label}」を保存しました`, 'success');
    },
    [showToast]
  );

  const removeProjectSourceLink = useCallback(
    (projectId: string, linkId: string) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                sourceLinks: (p.sourceLinks ?? []).filter((l) => l.id !== linkId),
                updatedAt: new Date().toISOString(),
              }
            : p
        )
      );
      showToast('参照リンクを削除しました', 'info');
    },
    [showToast]
  );

  const commitImportedNoteSeries = useCallback(
    async (input: {
      seriesName: string;
      nextEpisodeTitle: string;
      continuityBible: string;
      episodes: NoteImportEpisode[];
      sourceLinks: Array<Omit<ProjectSourceLink, 'id'>>;
      createNextDraft?: boolean;
      magazineUrl?: string;
    }): Promise<Project> => {
      const now = new Date().toISOString();
      const seriesName = input.seriesName.trim() || 'note連載シリーズ';
      const shouldCreateNext = input.createNextDraft !== false;
      const createdPastProjects: Project[] = [];
      const createdPastProjectIds: string[] = [];
      const newManuscripts: Record<string, ManuscriptDoc> = {};
      const newEntries: DictionaryEntry[] = [];
      const existingKeySet = new Set(entries.map((e) => e.key));

      const nextUniqueKey = (raw: string) => {
        const base = normalizeSlug(raw);
        let key = base;
        let idx = 2;
        while (existingKeySet.has(key)) {
          key = `${base}-${idx}`;
          idx += 1;
        }
        existingKeySet.add(key);
        return key;
      };

      const safeMagazineUrl =
        input.magazineUrl && /^https:\/\/(www\.)?note\.com\//i.test(input.magazineUrl)
          ? input.magazineUrl
          : undefined;

      for (const ep of input.episodes) {
        const projId = `proj-note-${Date.now().toString(36)}-${ep.episodeNumber}-${Math.random().toString(36).slice(2, 5)}`;
        const epTitle = ep.title.trim() || `第${ep.episodeNumber}話`;
        const epLinks: ProjectSourceLink[] = [
          {
            id: `link-note-${ep.episodeNumber}-${Date.now().toString(36)}`,
            label: `note公開記事（第${ep.episodeNumber}話）`,
            service: 'note',
            kind: 'note',
            url: ep.sourceUrl,
          },
        ];
        if (safeMagazineUrl) {
          epLinks.push({
            id: `link-mag-${ep.episodeNumber}-${Date.now().toString(36)}`,
            label: `noteマガジン：${seriesName}`,
            service: 'note',
            kind: 'other',
            url: safeMagazineUrl,
          });
        }

        const pastProj: Project = {
          id: projId,
          name: epTitle.startsWith(`第${ep.episodeNumber}話`) ? epTitle : `第${ep.episodeNumber}話：${epTitle}`,
          seriesName,
          episodeNumber: ep.episodeNumber,
          status: 'completed',
          description: `note.com から取り込んだ公開済み記事（${ep.sourceUrl}）`,
          storySummary: ep.storySummary,
          continuityBible: input.continuityBible,
          linkedProjectIds: [...createdPastProjectIds],
          sourceUrl: ep.sourceUrl,
          sourceLinks: epLinks,
          createdAt: now,
          updatedAt: now,
        };
        createdPastProjects.push(pastProj);
        createdPastProjectIds.push(projId);

        newManuscripts[projId] = {
          projectId: projId,
          title: epTitle,
          format: 'note',
          body: ep.body,
          updatedAt: now,
        };

        for (let imgIdx = 0; imgIdx < ep.images.length; imgIdx += 1) {
          const img = ep.images[imgIdx];
          const assetId = await registerImageAsset(img.dataUrl);
          const key = nextUniqueKey(`ep${ep.episodeNumber}-${img.isEyecatch ? 'cover' : `art-${imgIdx}`}`);
          newEntries.push({
            id: `dict-${Date.now().toString(36)}-${ep.episodeNumber}-${imgIdx}-${Math.random().toString(36).slice(2, 5)}`,
            key,
            title: img.title || `第${ep.episodeNumber}話の挿絵${imgIdx + 1}`,
            category: 'visual',
            projectId: projId,
            content: `note記事（第${ep.episodeNumber}話: ${epTitle}）から自動取り込みした挿絵画像。\n出典URL: ${ep.sourceUrl}`,
            summary: `第${ep.episodeNumber}話より取り込んだ挿絵（画風・キャラクター造形参照用）`,
            sourceService: `note第${ep.episodeNumber}話（挿絵）`,
            imageAssetId: assetId,
            mediaAssetId: assetId,
            mediaMimeType: img.mimeType,
            fileName: img.fileName,
            continuityNotes: `第${ep.episodeNumber}話「${epTitle}」の公式挿絵。カード上の「AI画風抽出」を押すと続編向けの画風プロットを詳細抽出できます。`,
            tags: ['note挿絵', `第${ep.episodeNumber}話`, seriesName],
            relatedIds: [],
            pinned: img.isEyecatch,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      if (!shouldCreateNext && createdPastProjects.length > 0) {
        const lastPast = createdPastProjects[createdPastProjects.length - 1];
        setProjects((prev) => [...createdPastProjects.reverse(), ...prev]);
        setManuscripts((prev) => ({ ...prev, ...newManuscripts }));
        if (newEntries.length > 0) {
          setEntries((prev) => [...newEntries, ...prev]);
        }
        setActiveProjectIdState(lastPast.id);
        setActiveLinkedStoryIds(lastPast.linkedProjectIds ?? []);
        setAttachedEntryIds(newEntries.slice(0, 6).map((e) => e.id));
        setTopView('desk');
        showToast(
          `マガジン「${seriesName}」（全${input.episodes.length}話・挿絵${newEntries.length}点）を完結シリーズとして取り込みました`,
          'success'
        );
        return lastPast;
      }

      const nextEpNum = input.episodes.length + 1;
      const nextProjId = `proj-next-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const normalizedSourceLinks: ProjectSourceLink[] = input.sourceLinks
        .filter((l) => /^https?:\/\//i.test(l.url.trim()))
        .map((l, idx) => ({
          ...l,
          url: l.url.trim(),
          id: `link-src-${idx}-${Date.now().toString(36)}`,
        }));
      if (safeMagazineUrl && !normalizedSourceLinks.some((l) => l.url === safeMagazineUrl)) {
        normalizedSourceLinks.unshift({
          id: `link-mag-next-${Date.now().toString(36)}`,
          label: `noteマガジン：${seriesName}`,
          service: 'note',
          kind: 'other',
          url: safeMagazineUrl,
        });
      }

      const nextProject: Project = {
        id: nextProjId,
        name: input.nextEpisodeTitle.trim() || `第${nextEpNum}話：${seriesName}（作成中）`,
        seriesName,
        episodeNumber: nextEpNum,
        status: 'active',
        description: `第1〜${input.episodes.length}話のnote公開記事から流れ・共通設定・挿絵を引き継いで執筆する最新話。`,
        storySummary: `第${input.episodes.length}話までの展開を引き継ぐ第${nextEpNum}話。`,
        continuityBible: input.continuityBible.trim(),
        linkedProjectIds: createdPastProjectIds,
        sourceLinks: normalizedSourceLinks,
        createdAt: now,
        updatedAt: now,
      };

      newManuscripts[nextProjId] = {
        projectId: nextProjId,
        title: nextProject.name,
        format: 'note',
        body: '',
        updatedAt: now,
      };

      setProjects((prev) => [nextProject, ...createdPastProjects.reverse(), ...prev]);
      setManuscripts((prev) => ({ ...prev, ...newManuscripts }));
      if (newEntries.length > 0) {
        setEntries((prev) => [...newEntries, ...prev]);
      }

      setActiveProjectIdState(nextProjId);
      setActiveLinkedStoryIds(createdPastProjectIds);
      setAttachedEntryIds(newEntries.slice(0, 6).map((e) => e.id));
      setTopView('desk');

      showToast(
        `note過去${input.episodes.length}話（挿絵${newEntries.length}点）を取り込み、第${nextEpNum}話の書斎デスクを準備しました`,
        'success'
      );
      return nextProject;
    },
    [entries, registerImageAsset, showToast]
  );

  const commitBatchNoteMagazines = useCallback(
    (input: {
      items: Array<{
        magazine: NoteMagazineSummary;
        episodes: NoteMagazineEpisodeSummary[];
      }>;
      linkSequential?: boolean;
      createNextDraftOnLast?: boolean;
    }): Project | null => {
      if (input.items.length === 0) return null;
      const now = new Date().toISOString();
      const existingBySourceUrl = new Map<string, Project>();
      for (const p of projects) {
        if (p.sourceUrl) existingBySourceUrl.set(p.sourceUrl, p);
      }

      const newlyCreatedProjects: Project[] = [];
      const newManuscripts: Record<string, ManuscriptDoc> = {};
      let prevSeriesTailIds: string[] = [];
      let lastFocusProject: Project | null = null;
      let totalEpisodesAdded = 0;

      input.items.forEach((item, magIdx) => {
        const seriesName = item.magazine.name.trim() || `noteマガジン ${magIdx + 1}`;
        const seriesBible = item.magazine.description.trim()
          ? `【noteマガジン概要】\n${item.magazine.description.trim()}`
          : '';
        const currentSeriesIds: string[] = [];
        const baseLinkedFromPrev = input.linkSequential !== false ? [...prevSeriesTailIds] : [];

        item.episodes.forEach((ep, epIdx) => {
          const epNumber = epIdx + 1;
          const existing = existingBySourceUrl.get(ep.sourceUrl);
          if (existing) {
            currentSeriesIds.push(existing.id);
            lastFocusProject = existing;
            return;
          }

          const projId = `proj-mag-${Date.now().toString(36)}-${magIdx}-${epNumber}-${Math.random().toString(36).slice(2, 5)}`;
          const epTitle = ep.title.trim() || `第${epNumber}話`;
          const linkedIds = Array.from(new Set([...baseLinkedFromPrev, ...currentSeriesIds]));

          const proj: Project = {
            id: projId,
            name: epTitle,
            seriesName,
            episodeNumber: epNumber,
            status: 'completed',
            description: `noteマガジン「${seriesName}」より連携（${ep.sourceUrl}）`,
            storySummary: ep.excerpt || `${seriesName} 第${epNumber}話`,
            continuityBible: seriesBible,
            linkedProjectIds: linkedIds,
            sourceUrl: ep.sourceUrl,
            sourceLinks: [
              {
                id: `link-ep-${magIdx}-${epNumber}-${Date.now().toString(36)}`,
                label: `note記事（第${epNumber}話）`,
                service: 'note',
                kind: 'note',
                url: ep.sourceUrl,
              },
              {
                id: `link-mag-${magIdx}-${epNumber}-${Date.now().toString(36)}`,
                label: `マガジン：${seriesName}`,
                service: 'note',
                kind: 'other',
                url: item.magazine.magazineUrl,
              },
            ],
            createdAt: ep.publishAt || now,
            updatedAt: now,
          };

          newlyCreatedProjects.push(proj);
          currentSeriesIds.push(projId);
          lastFocusProject = proj;
          totalEpisodesAdded += 1;

          newManuscripts[projId] = {
            projectId: projId,
            title: epTitle,
            format: 'note',
            body: ep.excerpt
              ? `${ep.excerpt}\n\n（公開記事URL: ${ep.sourceUrl}）`
              : `（公開記事URL: ${ep.sourceUrl}）`,
            updatedAt: now,
          };
        });

        // Optionally append a dashed in-progress next episode to the last magazine
        const isLastMag = magIdx === input.items.length - 1;
        if (isLastMag && input.createNextDraftOnLast) {
          const nextNum = item.episodes.length + 1;
          const nextId = `proj-mag-next-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          const nextLinked = Array.from(new Set([...baseLinkedFromPrev, ...currentSeriesIds]));
          const nextProj: Project = {
            id: nextId,
            name: `第${nextNum}話：${seriesName}（作成中）`,
            seriesName,
            episodeNumber: nextNum,
            status: 'active',
            description: `マガジン「${seriesName}」の続きとして作成中。`,
            storySummary: `${seriesName} 第${item.episodes.length}話の続き。`,
            continuityBible: seriesBible,
            linkedProjectIds: nextLinked,
            sourceLinks: [
              {
                id: `link-mag-draft-${Date.now().toString(36)}`,
                label: `マガジン：${seriesName}`,
                service: 'note',
                kind: 'other',
                url: item.magazine.magazineUrl,
              },
            ],
            createdAt: now,
            updatedAt: now,
          };
          newlyCreatedProjects.push(nextProj);
          currentSeriesIds.push(nextId);
          lastFocusProject = nextProj;
          newManuscripts[nextId] = {
            projectId: nextId,
            title: nextProj.name,
            format: 'note',
            body: '',
            updatedAt: now,
          };
        }

        if (currentSeriesIds.length > 0) {
          // Carry forward the latest episode of this magazine so the next magazine connects with an arrow
          prevSeriesTailIds = [currentSeriesIds[currentSeriesIds.length - 1]];
        }
      });

      if (newlyCreatedProjects.length > 0) {
        setProjects((prev) => [...newlyCreatedProjects.reverse(), ...prev]);
        setManuscripts((prev) => ({ ...prev, ...newManuscripts }));
      }

      if (lastFocusProject) {
        const focus = lastFocusProject as Project;
        setActiveProjectIdState(focus.id);
        setActiveLinkedStoryIds(focus.linkedProjectIds ?? []);
        setTopView('desk');
      }

      showToast(
        `${input.items.length}件のマガジン（${totalEpisodesAdded}話）をシリーズとして連携しました`,
        'success'
      );
      return lastFocusProject;
    },
    [projects, showToast]
  );

  const createEntry = useCallback(
    async (input: {
      key: string;
      title: string;
      category: DictionaryCategory;
      projectId?: string;
      content: string;
      summary: string;
      sourceService: string;
      promptUsed?: string;
      citations?: DictionaryEntry['citations'];
      svgMarkup?: string;
      imageDataUrl?: string;
      imageAssetId?: string;
      mediaDataUrl?: string;
      mediaAssetId?: string;
      mediaMimeType?: string;
      fileName?: string;
      fileSize?: number;
      continuityNotes?: string;
      transcript?: string;
      externalUrl?: string;
      musicMood?: string;
      chatTurns?: ChatMessage[];
      tags: string[];
      relatedIds?: string[];
      pinned?: boolean;
    }): Promise<DictionaryEntry> => {
      let mediaAssetId = input.mediaAssetId || input.imageAssetId;
      const rawDataUrl = input.mediaDataUrl || input.imageDataUrl;
      if (rawDataUrl && !mediaAssetId) {
        mediaAssetId = await registerImageAsset(rawDataUrl);
      }

      const resolvedProjectId =
        input.projectId !== undefined
          ? input.projectId || undefined
          : activeProjectId !== 'all'
            ? activeProjectId
            : undefined;

      const now = new Date().toISOString();
      const baseSlug = normalizeSlug(input.key || input.title);

      let createdEntry!: DictionaryEntry;
      setEntries((prev) => {
        const existingKeys = new Set(prev.map((e) => e.key));
        let uniqueKey = baseSlug;
        let suffix = 2;
        while (existingKeys.has(uniqueKey)) {
          uniqueKey = `${baseSlug}-${suffix}`;
          suffix += 1;
        }
        const safeExtUrl =
          input.externalUrl && /^https?:\/\//i.test(input.externalUrl.trim())
            ? input.externalUrl.trim()
            : undefined;
        createdEntry = {
          id: `dict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          key: uniqueKey,
          title: input.title.trim() || '無題の素材',
          category: input.category,
          projectId: resolvedProjectId,
          content: input.content,
          summary:
            input.summary.trim() ||
            input.continuityNotes?.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 88) ||
            input.content.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 88),
          sourceService: input.sourceService.trim() || 'LexisDesk',
          promptUsed: input.promptUsed,
          citations: input.citations,
          svgMarkup: input.svgMarkup,
          imageAssetId:
            input.mediaMimeType?.startsWith('image/') || input.imageDataUrl ? mediaAssetId : input.imageAssetId,
          mediaAssetId,
          mediaMimeType: input.mediaMimeType,
          fileName: input.fileName,
          fileSize: input.fileSize,
          continuityNotes: input.continuityNotes,
          transcript: input.transcript,
          externalUrl: safeExtUrl,
          musicMood: input.musicMood?.trim() || undefined,
          chatTurns: input.chatTurns,
          tags: input.tags.filter(Boolean).slice(0, 8),
          relatedIds: input.relatedIds ?? [],
          pinned: Boolean(input.pinned),
          createdAt: now,
          updatedAt: now,
        };
        return [createdEntry, ...prev];
      });

      // Auto-enable new desk material for immediate Gemini synthesis
      setAttachedEntryIds((prev) =>
        prev.length < MAX_ATTACHED_ENTRIES && !prev.includes(createdEntry.id)
          ? [...prev, createdEntry.id]
          : prev
      );

      showToast(`@${createdEntry.key} を書斎デスクへ追加しました`, 'success');
      return createdEntry;
    },
    [activeProjectId, registerImageAsset, showToast]
  );

  const duplicateEntryToActiveProject = useCallback(
    async (entryId: string): Promise<DictionaryEntry | null> => {
      if (activeProjectId === 'all') {
        showToast('複製先のプロジェクトを選択してください', 'info');
        return null;
      }
      const source = entries.find((e) => e.id === entryId);
      if (!source) return null;

      const existingAssetId = source.mediaAssetId || source.imageAssetId;
      const rawDataUrl = existingAssetId ? imageAssets[existingAssetId] : undefined;

      const copy = await createEntry({
        key: `${source.key}-copy`,
        title: `${source.title}（今話用コピー）`,
        category: source.category,
        projectId: activeProjectId,
        content: source.content,
        summary: source.summary,
        sourceService: source.sourceService,
        promptUsed: source.promptUsed,
        citations: source.citations,
        svgMarkup: source.svgMarkup,
        mediaDataUrl: rawDataUrl,
        mediaMimeType: source.mediaMimeType,
        fileName: source.fileName,
        fileSize: source.fileSize,
        continuityNotes: source.continuityNotes,
        transcript: source.transcript,
        externalUrl: source.externalUrl,
        musicMood: source.musicMood,
        tags: source.tags,
        relatedIds: Array.from(new Set([...source.relatedIds, source.id])),
        pinned: source.pinned,
      });
      return copy;
    },
    [activeProjectId, entries, imageAssets, createEntry, showToast]
  );

  const ingestFiles = useCallback(
    async (
      fileList: FileList | File[],
      options?: { sourceService?: string; projectId?: string; externalUrl?: string; autoAttach?: boolean }
    ): Promise<DictionaryEntry[]> => {
      const files = Array.from(fileList);
      if (files.length === 0) return [];

      const created: DictionaryEntry[] = [];
      const sourceLabel = options?.sourceService || 'ファイル取り込み';

      for (const file of files) {
        if (file.size > 20 * 1024 * 1024) {
          showToast(`${file.name} は20MBを超えるためスキップしました`, 'error');
          continue;
        }

        const baseName = file.name.replace(/\.[^.]+$/, '') || 'uploaded-asset';
        const dataUrl = await readFileAsDataUrl(file);
        const mimeType = file.type || (file.name.endsWith('.md') ? 'text/markdown' : 'application/octet-stream');

        let category: DictionaryCategory = 'file';
        let content = `アップロードファイル: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
        let tags: string[] = ['アップロード'];

        if (mimeType.startsWith('image/')) {
          category = 'visual';
          content = `挿絵・ベース画像: ${file.name}\nカード上の「AI画風抽出」を押すと、他モデル引き継ぎ用の画風・造形メモを自動作成できます。`;
          tags = ['挿絵', '画像'];
        } else if (mimeType.startsWith('audio/')) {
          category = 'audio';
          content = `音声・BGMファイル: ${file.name}\nカード上の「AI文字起こし」を押すと、歌詞や音声内容をテキスト化できます。`;
          tags = ['BGM・音声', 'メディア'];
        } else if (mimeType === 'application/pdf') {
          category = 'file';
          content = `PDF書類: ${file.name}\n執筆参照ONにするとGeminiがPDF内容を直接読み取って統合執筆に活かします。`;
          tags = ['PDF', '書類'];
        } else if (isTextLikeFile(file)) {
          category = /\.(ts|tsx|js|jsx|py|sql|html|css|json)$/i.test(file.name) ? 'code' : 'file';
          try {
            const textBody = await readFileAsText(file);
            content = textBody.slice(0, 40000);
          } catch {
            // fallback to metadata text
          }
          tags = ['テキスト書類'];
        }

        const entry = await createEntry({
          key: baseName,
          title: baseName,
          category,
          projectId: options?.projectId,
          content,
          summary: `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
          sourceService: sourceLabel,
          mediaDataUrl: dataUrl,
          mediaMimeType: mimeType,
          fileName: file.name,
          fileSize: file.size,
          externalUrl: options?.externalUrl,
          tags,
        });
        created.push(entry);
      }

      if (options?.autoAttach && created.length > 0) {
        setAttachedEntryIds((prev) => {
          const next = [...prev];
          for (const item of created) {
            if (!next.includes(item.id) && next.length < MAX_ATTACHED_ENTRIES) {
              next.push(item.id);
            }
          }
          return next;
        });
      }

      if (created.length > 1) {
        showToast(`${created.length}件の素材をデスクへ一括配置しました`, 'success');
      }
      return created;
    },
    [createEntry, showToast]
  );

  const archiveChatThread = useCallback(
    async (customTitle?: string): Promise<DictionaryEntry | null> => {
      if (chatMessages.length === 0) {
        showToast('保存できる会話ログがありません', 'info');
        return null;
      }

      const firstUser = chatMessages.find((m) => m.role === 'user')?.content ?? '会話スレッド';
      const title =
        customTitle?.trim() || `会話ログ: ${firstUser.replace(/\s+/g, ' ').slice(0, 28)}`;

      const markdownLog = chatMessages
        .map((m, idx) => {
          const who = m.role === 'user' ? 'ユーザー' : 'AI応答';
          const time = new Date(m.createdAt).toLocaleTimeString('ja-JP', {
            hour: '2-digit',
            minute: '2-digit',
          });
          const refs =
            m.referencedKeys && m.referencedKeys.length > 0
              ? ` (参照: ${m.referencedKeys.map((k) => `@${k}`).join(', ')})`
              : '';
          return `### ${idx + 1}. ${who} [${time}]${refs}\n${m.content}`;
        })
        .join('\n\n---\n\n');

      const entry = await createEntry({
        key: `chatlog-${new Date().toISOString().slice(5, 10)}`,
        title,
        category: 'chatlog',
        content: markdownLog,
        summary: `${chatMessages.length}ターンの会話ログ（冒頭: ${firstUser.slice(0, 44)}）`,
        sourceService: 'LexisDesk 対話スレッド',
        chatTurns: chatMessages,
        tags: ['会話ログ', 'スレッド保存'],
      });

      return entry;
    },
    [chatMessages, createEntry, showToast]
  );

  const updateEntry = useCallback(
    (id: string, patch: Partial<DictionaryEntry>) => {
      setEntries((prev) =>
        prev.map((entry) => {
          if (entry.id !== id) return entry;
          const nextKey = patch.key ? normalizeSlug(patch.key) : entry.key;
          return {
            ...entry,
            ...patch,
            key: nextKey,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      showToast('素材エントリを更新しました', 'success');
    },
    [showToast]
  );

  const replaceEntryVisual = useCallback(
    async (id: string, file: File): Promise<boolean> => {
      if (!file.type.startsWith('image/')) {
        showToast('画像ファイル（PNG / JPEG / WebPなど）を選択してください', 'error');
        return false;
      }
      if (file.size > 20 * 1024 * 1024) {
        showToast('画像サイズは20MB以下にしてください', 'error');
        return false;
      }
      const dataUrl = await readFileAsDataUrl(file);
      const newAssetId = await registerImageAsset(dataUrl);

      setEntries((prev) =>
        prev.map((entry) => {
          if (entry.id !== id) return entry;
          const oldAssetId = entry.mediaAssetId || entry.imageAssetId;
          if (oldAssetId && oldAssetId !== newAssetId) {
            void deleteImageAsset(oldAssetId);
          }
          return {
            ...entry,
            category: 'visual',
            svgMarkup: undefined,
            imageAssetId: newAssetId,
            mediaAssetId: newAssetId,
            mediaMimeType: file.type,
            fileName: file.name,
            fileSize: file.size,
            sourceService:
              entry.sourceService === 'Gemini 挿絵仮案' ? '挿絵（本番差替）' : entry.sourceService,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      showToast('本番画像へ差し替えました（原稿内の参照も自動反映）', 'success');
      return true;
    },
    [registerImageAsset, showToast]
  );

  const deleteEntry = useCallback(
    (id: string) => {
      setEntries((prev) => {
        const target = prev.find((e) => e.id === id);
        const assetId = target?.mediaAssetId || target?.imageAssetId;
        if (assetId) {
          void deleteImageAsset(assetId);
        }
        return prev.filter((e) => e.id !== id);
      });
      setAttachedEntryIds((prev) => prev.filter((item) => item !== id));
      setCompareEntryIds((prev) => prev.filter((item) => item !== id));
      setInspectedEntryId((prev) => (prev === id ? null : prev));
      showToast('素材を削除しました', 'info');
    },
    [showToast]
  );

  const togglePinEntry = useCallback((id: string) => {
    setEntries((prev) =>
      prev.map((entry) =>
        entry.id === id ? { ...entry, pinned: !entry.pinned, updatedAt: new Date().toISOString() } : entry
      )
    );
  }, []);

  const exportDictionaryJson = useCallback(() => {
    const payload = {
      app: 'LexisDesk',
      exportedAt: new Date().toISOString(),
      projects,
      entries,
      manuscripts,
      externalServices,
      promptTemplates,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexisdesk-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`案件(${projects.length})・素材(${entries.length}件)・原稿をJSON出力しました`, 'success');
  }, [projects, entries, manuscripts, externalServices, promptTemplates, showToast]);

  const importDictionaryJson = useCallback(
    (rawJson: string) => {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed?.projects)) {
        setProjects((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const p of parsed.projects as Project[]) {
            if (p?.id && p?.name) map.set(p.id, p);
          }
          return Array.from(map.values());
        });
      }
      if (parsed?.manuscripts && typeof parsed.manuscripts === 'object') {
        setManuscripts((prev) => ({ ...prev, ...(parsed.manuscripts as Record<string, ManuscriptDoc>) }));
      }

      const incoming: DictionaryEntry[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.entries)
          ? parsed.entries
          : [];

      if (incoming.length === 0) {
        throw new Error('有効な辞書エントリが見つかりませんでした。');
      }

      let added = 0;
      let updated = 0;

      setEntries((prev) => {
        const map = new Map(prev.map((e) => [e.key, e]));
        for (const item of incoming) {
          if (!item || typeof item.content !== 'string' || typeof item.title !== 'string') continue;
          const cleanKey = normalizeSlug(item.key || item.title);
          const now = new Date().toISOString();
          if (map.has(cleanKey)) {
            const existing = map.get(cleanKey)!;
            map.set(cleanKey, {
              ...existing,
              ...item,
              id: existing.id,
              key: cleanKey,
              updatedAt: now,
            });
            updated += 1;
          } else {
            map.set(cleanKey, {
              id: item.id || `dict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              key: cleanKey,
              title: item.title,
              category: item.category || 'text',
              projectId: item.projectId,
              content: item.content,
              summary: item.summary || item.content.slice(0, 80),
              sourceService: item.sourceService || 'インポート',
              promptUsed: item.promptUsed,
              citations: item.citations,
              svgMarkup: item.svgMarkup,
              continuityNotes: item.continuityNotes,
              transcript: item.transcript,
              chatTurns: item.chatTurns,
              tags: Array.isArray(item.tags) ? item.tags : [],
              relatedIds: Array.isArray(item.relatedIds) ? item.relatedIds : [],
              pinned: Boolean(item.pinned),
              createdAt: item.createdAt || now,
              updatedAt: now,
            });
            added += 1;
          }
        }
        return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });

      showToast(`インポート完了: 新規 ${added}件 / 更新 ${updated}件`, 'success');
      return { added, updated };
    },
    [showToast]
  );

  const attachedEntries = useMemo(
    () =>
      attachedEntryIds
        .map((id) => entries.find((e) => e.id === id))
        .filter((e): e is DictionaryEntry => Boolean(e)),
    [attachedEntryIds, entries]
  );

  const toggleAttachEntry = useCallback(
    (id: string) => {
      const target = entries.find((e) => e.id === id);
      setAttachedEntryIds((prev) => {
        if (prev.includes(id)) {
          return prev.filter((item) => item !== id);
        }
        if (prev.length >= MAX_ATTACHED_ENTRIES) {
          showToast(`同時に執筆参照できる素材は最大${MAX_ATTACHED_ENTRIES}件までです`, 'error');
          return prev;
        }
        if (target) {
          showToast(`@${target.key} を執筆参照ONにしました`, 'info');
        }
        return [...prev, id];
      });
    },
    [entries, showToast]
  );

  const attachEntry = useCallback(
    (id: string) => {
      const target = entries.find((e) => e.id === id);
      setAttachedEntryIds((prev) => {
        if (prev.includes(id)) return prev;
        if (prev.length >= MAX_ATTACHED_ENTRIES) {
          showToast(`同時に執筆参照できる素材は最大${MAX_ATTACHED_ENTRIES}件までです`, 'error');
          return prev;
        }
        if (target) {
          showToast(`@${target.key} を執筆参照ONにしました`, 'info');
        }
        return [...prev, id];
      });
    },
    [entries, showToast]
  );

  const detachEntry = useCallback((id: string) => {
    setAttachedEntryIds((prev) => prev.filter((item) => item !== id));
  }, []);

  const selectAllDeskEntries = useCallback(() => {
    const ids = deskEntries.slice(0, MAX_ATTACHED_ENTRIES).map((e) => e.id);
    setAttachedEntryIds(ids);
    showToast(`デスク上の素材 ${ids.length}件をすべて執筆参照ONにしました`, 'info');
  }, [deskEntries, showToast]);

  const clearAttachedEntries = useCallback(() => {
    setAttachedEntryIds([]);
  }, []);

  const sendEntriesToAnalyze = useCallback(
    (ids: string[]) => {
      const validIds = ids.filter((id) => entries.some((e) => e.id === id)).slice(0, 6);
      if (validIds.length === 0) return;
      setCompareEntryIds(validIds);
      setTopView('analyze');
      showToast(`${validIds.length}件の素材を比較・分析スタジオへセットしました`, 'info');
    },
    [entries, showToast]
  );

  const openHandoffModal = useCallback((ids: string[]) => {
    setHandoffEntryIds(ids);
  }, []);

  const closeHandoffModal = useCallback(() => {
    setHandoffEntryIds(null);
  }, []);

  const launchPromptInChat = useCallback(
    (prompt: string) => {
      setPendingChatPrompt(prompt);
      setTopView('desk');
      showToast('指示文を書斎デスクのGemini執筆スタジオへセットしました', 'info');
    },
    [showToast]
  );

  const consumePendingChatPrompt = useCallback(() => {
    const val = pendingChatPrompt;
    setPendingChatPrompt(null);
    return val;
  }, [pendingChatPrompt]);

  const addExternalService = useCallback(
    (service: Omit<ExternalService, 'id'>) => {
      const newItem: ExternalService = {
        ...service,
        id: `ext-${Date.now().toString(36)}`,
      };
      setExternalServices((prev) => [newItem, ...prev]);
      showToast(`${newItem.name} を外部AI連携に追加しました`, 'success');
    },
    [showToast]
  );

  const removeExternalService = useCallback(
    (id: string) => {
      setExternalServices((prev) => prev.filter((s) => s.id !== id));
      showToast('外部AIサービスを削除しました', 'info');
    },
    [showToast]
  );

  const addPromptTemplate = useCallback(
    (tpl: Omit<PromptTemplate, 'id'>) => {
      const newItem: PromptTemplate = {
        ...tpl,
        id: `tpl-${Date.now().toString(36)}`,
      };
      setPromptTemplates((prev) => [newItem, ...prev]);
      showToast(`プロンプト「${newItem.title}」を保存しました`, 'success');
    },
    [showToast]
  );

  const removePromptTemplate = useCallback(
    (id: string) => {
      setPromptTemplates((prev) => prev.filter((p) => p.id !== id));
      showToast('プロンプトテンプレートを削除しました', 'info');
    },
    [showToast]
  );

  const openSaveModal = useCallback((draft: DraftDictionaryPayload) => {
    setSaveModalDraft(draft);
  }, []);

  const closeSaveModal = useCallback(() => {
    setSaveModalDraft(null);
  }, []);

  const value = useMemo<LexisContextValue>(
    () => ({
      topView,
      setTopView,
      deskSplitMode,
      setDeskSplitMode,
      exitFocusMode,
      layoutMode,
      setLayoutMode,
      primaryTool,
      setPrimaryTool,
      secondaryTool,
      setSecondaryTool,
      dockOpen,
      setDockOpen,
      projects,
      seriesGroups,
      activeSeriesGroup,
      selectSeries,
      activeProjectId,
      setActiveProjectId,
      activeProject,
      linkedProjects,
      activeLinkedStoryIds,
      toggleLinkedStoryContext,
      activeLinkedStoriesPayload,
      foreshadowings,
      addForeshadowing,
      toggleForeshadowingIncluded,
      toggleForeshadowingStatus,
      deleteForeshadowing,
      createProject,
      createNextEpisode,
      updateProject,
      deleteProject,
      addProjectSourceLink,
      removeProjectSourceLink,
      commitImportedNoteSeries,
      commitBatchNoteMagazines,
      projectModalMode,
      setProjectModalMode,
      noteImportModalOpen,
      setNoteImportModalOpen,
      manuscripts,
      currentManuscript,
      updateCurrentManuscript,
      applyGeminiManuscript,
      undoManuscript,
      insertSnippetToManuscript,
      registerManuscriptInserter,
      deskCategoryColors,
      setDeskCategoryColor,
      resetDeskCategoryColors,
      entries,
      scopedEntries,
      linkedProjectEntries,
      deskEntries,
      imageAssets,
      registerImageAsset,
      createEntry,
      duplicateEntryToActiveProject,
      updateEntry,
      replaceEntryVisual,
      deleteEntry,
      togglePinEntry,
      ingestFiles,
      archiveChatThread,
      exportDictionaryJson,
      importDictionaryJson,
      attachedEntryIds,
      attachedEntries,
      toggleAttachEntry,
      attachEntry,
      detachEntry,
      selectAllDeskEntries,
      clearAttachedEntries,
      compareEntryIds,
      setCompareEntryIds,
      sendEntriesToAnalyze,
      handoffEntryIds,
      openHandoffModal,
      closeHandoffModal,
      saveModalDraft,
      openSaveModal,
      closeSaveModal,
      inspectedEntryId,
      setInspectedEntryId,
      previewVisualEntryId,
      setPreviewVisualEntryId,
      illustrationDraftModalOpen,
      setIllustrationDraftModalOpen,
      imagePromptExportSource,
      setImagePromptExportSource,
      chatMessages,
      setChatMessages,
      pendingChatPrompt,
      consumePendingChatPrompt,
      launchPromptInChat,
      researchHistory,
      setResearchHistory,
      visualHistory,
      setVisualHistory,
      analysisHistory,
      setAnalysisHistory,
      externalServices,
      addExternalService,
      removeExternalService,
      promptTemplates,
      addPromptTemplate,
      removePromptTemplate,
      toast,
      showToast,
    }),
    [
      topView,
      deskSplitMode,
      setDeskSplitMode,
      exitFocusMode,
      layoutMode,
      primaryTool,
      secondaryTool,
      dockOpen,
      projects,
      seriesGroups,
      activeSeriesGroup,
      selectSeries,
      activeProjectId,
      setActiveProjectId,
      activeProject,
      linkedProjects,
      activeLinkedStoryIds,
      toggleLinkedStoryContext,
      activeLinkedStoriesPayload,
      foreshadowings,
      addForeshadowing,
      toggleForeshadowingIncluded,
      toggleForeshadowingStatus,
      deleteForeshadowing,
      createProject,
      createNextEpisode,
      updateProject,
      deleteProject,
      addProjectSourceLink,
      removeProjectSourceLink,
      commitImportedNoteSeries,
      commitBatchNoteMagazines,
      projectModalMode,
      noteImportModalOpen,
      manuscripts,
      currentManuscript,
      updateCurrentManuscript,
      applyGeminiManuscript,
      undoManuscript,
      insertSnippetToManuscript,
      registerManuscriptInserter,
      deskCategoryColors,
      setDeskCategoryColor,
      resetDeskCategoryColors,
      entries,
      scopedEntries,
      linkedProjectEntries,
      deskEntries,
      imageAssets,
      registerImageAsset,
      createEntry,
      duplicateEntryToActiveProject,
      updateEntry,
      replaceEntryVisual,
      deleteEntry,
      togglePinEntry,
      ingestFiles,
      archiveChatThread,
      exportDictionaryJson,
      importDictionaryJson,
      attachedEntryIds,
      attachedEntries,
      toggleAttachEntry,
      attachEntry,
      detachEntry,
      selectAllDeskEntries,
      clearAttachedEntries,
      compareEntryIds,
      sendEntriesToAnalyze,
      handoffEntryIds,
      openHandoffModal,
      closeHandoffModal,
      saveModalDraft,
      openSaveModal,
      closeSaveModal,
      inspectedEntryId,
      previewVisualEntryId,
      illustrationDraftModalOpen,
      imagePromptExportSource,
      chatMessages,
      pendingChatPrompt,
      consumePendingChatPrompt,
      launchPromptInChat,
      researchHistory,
      visualHistory,
      analysisHistory,
      externalServices,
      addExternalService,
      removeExternalService,
      promptTemplates,
      addPromptTemplate,
      removePromptTemplate,
      toast,
      showToast,
    ]
  );

  return <LexisContext.Provider value={value}>{children}</LexisContext.Provider>;
}

export function useLexis(): LexisContextValue {
  const ctx = useContext(LexisContext);
  if (!ctx) {
    throw new Error('useLexis must be used inside LexisProvider');
  }
  return ctx;
}
