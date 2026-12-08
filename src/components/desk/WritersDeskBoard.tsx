import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  GitBranchPlus,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  Palette,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callExtractBriefApi,
  callImportSharedUrlApi,
  callTranscribeApi,
  classifyExternalUrl,
} from '../../lib/api';
import { entryToImagePromptSource } from '../../lib/imagePromptBuilder';
import { svgToDataUrl } from '../../lib/svgUrl';
import {
  DESK_COLOR_GROUP_LABELS,
  getDeskColorGroup,
  type DeskColorGroup,
  type DeskColorToken,
  type DictionaryCategory,
  type DictionaryEntry,
  type ProjectSourceLink,
} from '../../types/lexis';

type DeskCategoryFilter = 'all' | 'visual' | 'audio' | 'text' | 'file';
type DeskOriginFilter = 'all' | 'current' | 'linked';

const DESK_COLOR_TOKENS: DeskColorToken[] = [
  'red',
  'amber',
  'sky',
  'emerald',
  'violet',
  'rose',
  'slate',
];

const DESK_COLOR_GROUPS: DeskColorGroup[] = ['visual', 'audio', 'text', 'file'];

const DESK_COLOR_STYLES: Record<
  DeskColorToken,
  { label: string; topBar: string; text: string; swatch: string }
> = {
  red: {
    label: '赤',
    topBar: 'bg-[#EF4444]',
    text: 'text-[#F87171]',
    swatch: 'bg-[#EF4444]',
  },
  amber: {
    label: '琥珀',
    topBar: 'bg-[#F59E0B]',
    text: 'text-[#FBBF24]',
    swatch: 'bg-[#F59E0B]',
  },
  sky: {
    label: '青',
    topBar: 'bg-[#38BDF8]',
    text: 'text-[#38BDF8]',
    swatch: 'bg-[#38BDF8]',
  },
  emerald: {
    label: '緑',
    topBar: 'bg-[#10B981]',
    text: 'text-[#34D399]',
    swatch: 'bg-[#10B981]',
  },
  violet: {
    label: '紫',
    topBar: 'bg-[#8B5CF6]',
    text: 'text-[#A78BFA]',
    swatch: 'bg-[#8B5CF6]',
  },
  rose: {
    label: '桃',
    topBar: 'bg-[#F43F5E]',
    text: 'text-[#FB7185]',
    swatch: 'bg-[#F43F5E]',
  },
  slate: {
    label: '灰',
    topBar: 'bg-[#64748B]',
    text: 'text-[#94A3B8]',
    swatch: 'bg-[#64748B]',
  },
};

function matchesCategoryFilter(entry: DictionaryEntry, filter: DeskCategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'visual') return entry.category === 'visual';
  if (filter === 'audio') return entry.category === 'audio';
  if (filter === 'text') return ['text', 'research', 'analysis', 'external', 'code'].includes(entry.category);
  if (filter === 'file') return ['file', 'chatlog'].includes(entry.category);
  return true;
}

function buildInsertSnippet(entry: DictionaryEntry): string {
  if (entry.category === 'visual') {
    return `![${entry.title}](@${entry.key})`;
  }
  if (entry.category === 'audio') {
    const parts: string[] = [];
    const moodSuffix = entry.musicMood ? `（${entry.musicMood}）` : '';
    parts.push(`### 🎵 ${entry.title}${moodSuffix}`);

    const safeUrl = entry.externalUrl?.trim();
    if (safeUrl && /^https?:\/\//i.test(safeUrl)) {
      parts.push(safeUrl);
    }

    const body = (entry.transcript || entry.content).trim();
    if (body) {
      const lines = body
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .slice(0, 16)
        .map((line) => `> ${line}`);
      if (lines.length > 0) {
        parts.push(lines.join('\n'));
      }
    }
    return parts.join('\n\n');
  }
  return entry.content.trim().slice(0, 1200);
}

export function WritersDeskBoard() {
  const {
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
    foreshadowings,
    addForeshadowing,
    toggleForeshadowingIncluded,
    toggleForeshadowingStatus,
    deleteForeshadowing,
    createNextEpisode,
    addProjectSourceLink,
    removeProjectSourceLink,
    setProjectModalMode,
    setNoteImportModalOpen,
    setTopView,
    scopedEntries,
    linkedProjectEntries,
    deskEntries,
    imageAssets,
    attachedEntryIds,
    toggleAttachEntry,
    selectAllDeskEntries,
    createEntry,
    duplicateEntryToActiveProject,
    updateEntry,
    replaceEntryVisual,
    ingestFiles,
    insertSnippetToManuscript,
    deskCategoryColors,
    setDeskCategoryColor,
    resetDeskCategoryColors,
    deskSplitMode,
    setInspectedEntryId,
    setPreviewVisualEntryId,
    setImagePromptExportSource,
    openHandoffModal,
    showToast,
  } = useLexis();

  const [originFilter, setOriginFilter] = useState<DeskOriginFilter>('all');
  const [catFilter, setCatFilter] = useState<DeskCategoryFilter>('all');
  const [colorSettingsOpen, setColorSettingsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [showLinkedDetails, setShowLinkedDetails] = useState(false);
  const [showSeriesMap, setShowSeriesMap] = useState(true);
  const [showForeshadowingForm, setShowForeshadowingForm] = useState(false);
  const [fshTitle, setFshTitle] = useState('');
  const [fshDetail, setFshDetail] = useState('');
  const [fshOriginSeries, setFshOriginSeries] = useState('');

  // Source AI chat / reference link bar state
  const [linkComposerOpen, setLinkComposerOpen] = useState(false);
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [importingLinkId, setImportingLinkId] = useState<string | null>(null);
  const [activeClipSourceLinkId, setActiveClipSourceLinkId] = useState<string | null>(null);

  // Quick paste composer for Musicful songs / lyrics / memos / external AI outputs
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickSource, setQuickSource] = useState('Musicful（BGM作曲・歌詞）');
  const [quickCategory, setQuickCategory] = useState<DictionaryCategory>('audio');
  const [quickExternalUrl, setQuickExternalUrl] = useState('');
  const [quickMusicMood, setQuickMusicMood] = useState('');
  const [quickContent, setQuickContent] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceVisualInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  const activeClipSourceLink = useMemo(
    () => activeProject?.sourceLinks?.find((l) => l.id === activeClipSourceLinkId) ?? null,
    [activeProject?.sourceLinks, activeClipSourceLinkId]
  );

  const linkedSeriesGroups = useMemo(() => {
    if (!activeSeriesGroup) return [];
    const byKey = new Map(seriesGroups.map((g) => [g.seriesKey, g]));
    return activeSeriesGroup.linkedSeriesKeys
      .map((k) => byKey.get(k))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
  }, [activeSeriesGroup, seriesGroups]);

  const visibleForeshadowings = useMemo(() => {
    const activeKey = activeSeriesGroup?.seriesKey;
    return foreshadowings.filter(
      (f) => !activeKey || !f.targetSeriesName || f.targetSeriesName === activeKey
    );
  }, [foreshadowings, activeSeriesGroup?.seriesKey]);

  const activeForeshadowingsCount = useMemo(
    () => visibleForeshadowings.filter((f) => f.included).length,
    [visibleForeshadowings]
  );

  const handleAddForeshadowing = () => {
    if (!fshTitle.trim()) return;
    addForeshadowing({
      title: fshTitle.trim(),
      detail: fshDetail.trim() || fshTitle.trim(),
      originSeriesName:
        fshOriginSeries.trim() ||
        linkedSeriesGroups[0]?.label ||
        activeSeriesGroup?.label,
      targetSeriesName: activeSeriesGroup?.seriesKey,
    });
    setFshTitle('');
    setFshDetail('');
    setFshOriginSeries('');
    setShowForeshadowingForm(false);
  };

  useEffect(() => {
    setActiveClipSourceLinkId(null);
  }, [activeProject?.id]);

  const handleSaveSourceLink = async (alsoImportContent: boolean) => {
    if (!activeProject || !newLinkUrl.trim()) return;
    const classified = classifyExternalUrl(newLinkUrl);
    if (!classified.valid) {
      showToast('https:// から始まる正しいURLを入力してください', 'error');
      return;
    }

    const label = newLinkLabel.trim() || classified.defaultLabel;
    addProjectSourceLink(activeProject.id, {
      label,
      service: classified.service,
      kind: classified.kind,
      url: classified.safeUrl,
    });

    const targetUrl = classified.safeUrl;
    setNewLinkUrl('');
    setNewLinkLabel('');
    setLinkComposerOpen(false);

    if (alsoImportContent && (classified.kind === 'public-share' || classified.kind === 'note')) {
      await handleImportFromSourceLink({
        id: 'just-added',
        label,
        service: classified.service,
        kind: classified.kind,
        url: targetUrl,
      });
    }
  };

  const handleImportFromSourceLink = async (link: ProjectSourceLink) => {
    if (importingLinkId) return;
    setImportingLinkId(link.id);
    try {
      const res = await callImportSharedUrlApi(link.url);
      if (res.isPrivateThread || res.needsManualPaste) {
        showToast(
          res.message || '非公開または動的ページのため自動取得できませんでした。リンクから開いて貼付してください。',
          'info'
        );
        return;
      }

      const serviceLabel =
        res.service === 'chatgpt'
          ? 'ChatGPT 公開共有'
          : res.service === 'gemini'
            ? 'Gemini 公開共有'
            : res.service === 'note'
              ? 'note記事'
              : '外部URL取込';

      if (res.content) {
        await createEntry({
          key: res.title || link.label,
          title: res.title || link.label,
          category: res.service === 'note' ? 'text' : 'chatlog',
          content: `${res.content}\n\n出典URL: ${link.url}`,
          summary: res.summary || res.content.slice(0, 88),
          sourceService: serviceLabel,
          tags: [serviceLabel, 'URL取込'],
        });
      }

      if (Array.isArray(res.images) && res.images.length > 0) {
        for (const img of res.images) {
          await createEntry({
            key: img.fileName.replace(/\.[^.]+$/, ''),
            title: img.title,
            category: 'visual',
            content: `公開URL（${link.url}）から自動取り込みした挿絵画像。`,
            summary: `${res.title || link.label} の挿絵`,
            sourceService: serviceLabel,
            mediaDataUrl: img.dataUrl,
            mediaMimeType: img.mimeType,
            fileName: img.fileName,
            tags: ['URL挿絵', serviceLabel],
          });
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '共有URLの取り込みに失敗しました', 'error');
    } finally {
      setImportingLinkId(null);
    }
  };

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.name);
    }
    return map;
  }, [projects]);

  const visibleEntries = useMemo(() => {
    let base: DictionaryEntry[] = deskEntries;
    if (activeProjectId !== 'all') {
      if (originFilter === 'current') base = scopedEntries;
      else if (originFilter === 'linked') base = linkedProjectEntries;
    }
    return base.filter((e) => matchesCategoryFilter(e, catFilter));
  }, [deskEntries, scopedEntries, linkedProjectEntries, activeProjectId, originFilter, catFilter]);

  const handleDropFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setIngesting(true);
    try {
      await ingestFiles(files, {
        sourceService: activeClipSourceLink ? activeClipSourceLink.label : '外部AI・ローカル素材',
        externalUrl: activeClipSourceLink?.url,
        autoAttach: true,
      });
    } finally {
      setIngesting(false);
    }
  };

  // Instant Ctrl+V / Cmd+V capture on Writer's Desk (guarded so text editors & modals are untouched)
  useEffect(() => {
    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable || Boolean(el.closest('[contenteditable="true"]'))) return true;
      return false;
    };

    const handleDeskPaste = (event: ClipboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) return;
      const clipboard = event.clipboardData;
      if (!clipboard) return;

      // 1) Check for pasted image(s) (e.g. copied ChatGPT illustration or screenshot)
      const imageFiles: File[] = [];
      for (const item of Array.from(clipboard.items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            const namedFile =
              file.name && file.name !== 'image.png'
                ? file
                : new File([file], `clip-${Date.now().toString(36)}.${ext}`, { type: file.type });
            imageFiles.push(namedFile);
          }
        }
      }

      if (imageFiles.length > 0) {
        event.preventDefault();
        void (async () => {
          setIngesting(true);
          try {
            const created = await ingestFiles(imageFiles, {
              sourceService: activeClipSourceLink ? activeClipSourceLink.label : 'クイック貼付クリップ',
              externalUrl: activeClipSourceLink?.url,
              autoAttach: true,
            });
            if (created.length > 0) {
              const originSuffix = activeClipSourceLink
                ? ` · ${activeClipSourceLink.label}紐づけ`
                : '';
              showToast(
                `画像をメモカード化しました（執筆参照ON${originSuffix}）`,
                'success'
              );
            }
          } finally {
            setIngesting(false);
          }
        })();
        return;
      }

      // 2) Check for pasted text excerpt
      const pastedText = clipboard.getData('text/plain').trim();
      if (!pastedText) return;

      event.preventDefault();
      void (async () => {
        const isStandaloneMusicfulUrl =
          /^https?:\/\/[^\s]+$/i.test(pastedText) && pastedText.toLowerCase().includes('musicful');

        if (isStandaloneMusicfulUrl) {
          await createEntry({
            key: 'musicful-track',
            title: 'Musicful 楽曲トラック',
            category: 'audio',
            content: `Musicful 試聴リンク: ${pastedText}`,
            summary: pastedText,
            sourceService: 'Musicful（BGM作曲・歌詞）',
            externalUrl: pastedText,
            tags: ['Musicful', 'Ctrl+V切出'],
          });
          showToast('Musicfulリンクを楽曲カード化しました（執筆参照ON）', 'success');
          return;
        }

        const firstLine =
          pastedText
            .split('\n')
            .map((l) => l.trim())
            .find((l) => l.length > 0) || pastedText;
        const derivedTitle =
          firstLine
            .replace(/^[#>*\-\s・]+/, '')
            .replace(/\s+/g, ' ')
            .slice(0, 32) || 'クイック切り出しメモ';

        const sourceLabel = activeClipSourceLink
          ? activeClipSourceLink.label
          : 'クイック貼付メモ';
        const category: DictionaryCategory =
          activeClipSourceLink?.service === 'musicful' ? 'audio' : 'text';

        await createEntry({
          key: derivedTitle,
          title: derivedTitle,
          category,
          content: pastedText,
          summary: pastedText.replace(/\s+/g, ' ').slice(0, 88),
          sourceService: sourceLabel,
          externalUrl: activeClipSourceLink?.url,
          tags: [sourceLabel, 'Ctrl+V切出'],
        });

        const originSuffix = activeClipSourceLink ? ` · ${activeClipSourceLink.label}紐づけ` : '';
        showToast(
          `「${derivedTitle}」をメモカード化しました（執筆参照ON${originSuffix}）`,
          'success'
        );
      })();
    };

    window.addEventListener('paste', handleDeskPaste);
    return () => window.removeEventListener('paste', handleDeskPaste);
  }, [activeClipSourceLink, createEntry, ingestFiles, showToast]);

  const handleQuickAdd = async () => {
    const trimmedContent = quickContent.trim();
    const trimmedUrl = quickExternalUrl.trim();
    const trimmedMood = quickMusicMood.trim();
    if (!trimmedContent && !trimmedUrl) return;

    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      showToast('試聴リンクURLは https:// から始まる正しいURLを入力してください', 'error');
      return;
    }

    const derivedTitle =
      quickTitle.trim() ||
      (trimmedContent
        ? trimmedContent
            .split('\n')[0]
            .replace(/^#+\s*/, '')
            .slice(0, 32)
        : 'Musicful楽曲トラック');

    const summaryBase = trimmedContent
      ? trimmedContent.replace(/\s+/g, ' ').slice(0, 88)
      : trimmedMood || trimmedUrl;

    await createEntry({
      key: derivedTitle,
      title: derivedTitle,
      category: quickCategory,
      content: trimmedContent || `試聴リンク: ${trimmedUrl}`,
      summary: summaryBase,
      sourceService: quickSource,
      externalUrl: trimmedUrl || undefined,
      musicMood: trimmedMood || undefined,
      tags: [
        quickSource.split('（')[0],
        quickCategory === 'audio' ? 'Musicful・BGM' : 'デスクメモ',
      ],
    });
    setQuickTitle('');
    setQuickExternalUrl('');
    setQuickMusicMood('');
    setQuickContent('');
    setQuickOpen(false);
  };

  const handleExtractVisualBrief = async (entry: DictionaryEntry) => {
    const assetId = entry.mediaAssetId || entry.imageAssetId;
    const dataUrl = assetId ? imageAssets[assetId] : undefined;
    if (!dataUrl || busyEntryId) return;
    setBusyEntryId(entry.id);
    try {
      const res = await callExtractBriefApi({
        mimeType: entry.mediaMimeType || 'image/png',
        dataBase64: dataUrl,
        fileName: entry.fileName || entry.title,
        sourceService: entry.sourceService,
      });
      updateEntry(entry.id, {
        summary: res.summary || entry.summary,
        continuityNotes: res.continuityNotes,
        tags: Array.from(new Set([...entry.tags, ...res.tags])).slice(0, 6),
      });
      showToast(`@${entry.key} の画風・造形プロットを抽出しました`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '画風抽出に失敗しました', 'error');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleTranscribeAudio = async (entry: DictionaryEntry) => {
    const assetId = entry.mediaAssetId || entry.imageAssetId;
    const dataUrl = assetId ? imageAssets[assetId] : undefined;
    if (!dataUrl || busyEntryId) return;
    setBusyEntryId(entry.id);
    try {
      const res = await callTranscribeApi({
        mimeType: entry.mediaMimeType || 'audio/mpeg',
        dataBase64: dataUrl,
        fileName: entry.fileName || entry.title,
      });
      updateEntry(entry.id, {
        transcript: res.transcript,
        content: res.transcript || entry.content,
      });
      showToast(`@${entry.key} の音声文字起こしが完了しました`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '文字起こしに失敗しました', 'error');
    } finally {
      setBusyEntryId(null);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeCountInDesk = deskEntries.filter((e) => attachedEntryIds.includes(e.id)).length;

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleDropFiles(e.dataTransfer.files);
      }}
      className="relative flex flex-col h-full min-w-0 bg-[#0B111E]"
      aria-label="書斎デスクボード"
    >
      {/* Full-pane drop overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-30 bg-[#0B111E]/90 border-2 border-dashed border-[#38BDF8] flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-8 h-8 text-[#38BDF8]" />
          <p className="text-sm font-semibold text-[#F8FAFC]">
            ここにドロップして書斎デスクへ並べる
          </p>
          <p className="text-xs text-[#94A3B8]">
            ChatGPTの挿絵（PNG/JPG）・BGM音声（MP3/WAV）・PDF・テキストメモに対応
          </p>
        </div>
      )}

      {/* Desk Header: Series (= Project) Switcher + Foreshadowing + Episode Flow */}
      <div className="px-4 py-3 border-b border-[#243045] bg-[#0F172A] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <select
              value={activeSeriesGroup ? activeSeriesGroup.seriesKey : 'all'}
              onChange={(e) => {
                selectSeries(e.target.value);
                setOriginFilter('all');
              }}
              aria-label="作業中のプロジェクト（シリーズ）を選択"
              className="min-w-0 max-w-[340px] flex-1 bg-[#111827] border border-[#33435E] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs font-semibold text-[#F8FAFC] truncate"
            >
              {seriesGroups.map((sg) => {
                const inProgress = sg.episodes.filter((ep) => ep.status !== 'completed');
                const statusTag =
                  inProgress.length > 0
                    ? `作成中${inProgress[inProgress.length - 1].episodeNumber != null ? ` 第${inProgress[inProgress.length - 1].episodeNumber}話` : ''}`
                    : '完結';
                return (
                  <option key={sg.seriesKey} value={sg.seriesKey}>
                    {sg.label}（全{sg.episodes.length}話 · {statusTag}）
                  </option>
                );
              })}
              <option value="all">すべてのシリーズ（横断表示）</option>
            </select>

            <button
              type="button"
              onClick={() => setNoteImportModalOpen(true)}
              title="note.comのマガジン一覧URLから過去作をシリーズとして一括連携・または個別記事URLを取り込みます"
              className="px-2.5 py-1.5 bg-[#0F1C2E] hover:bg-[#172A45] border border-[#38BDF8]/60 text-[#38BDF8] rounded text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span>noteマガジン連携</span>
            </button>

            <button
              type="button"
              onClick={() => setProjectModalMode('create')}
              title="新規シリーズ・新規話を追加"
              className="px-2 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#243045] text-[#CBD5E1] hover:text-[#F8FAFC] rounded text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>新規</span>
            </button>

            {activeProject && (
              <>
                <button
                  type="button"
                  onClick={() => setProjectModalMode('edit')}
                  title="シリーズ設定・この話のあらすじ・関連話の紐づけ"
                  className="px-2 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#243045] text-[#CBD5E1] hover:text-[#F8FAFC] rounded text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Settings2 className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <span>設定</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSeriesMap((v) => !v)}
                  title="プロジェクト（シリーズ）・各話・過去のふくせん関係図の表示を切り替え"
                  className={`px-2 py-1.5 border rounded text-xs flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    showSeriesMap
                      ? 'bg-[#0F1C2E] border-[#38BDF8]/60 text-[#38BDF8]'
                      : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <GitBranchPlus className="w-3.5 h-3.5" />
                  <span>構成図</span>
                  {showSeriesMap ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setTopView('dictionary')}
            className="text-xs text-[#94A3B8] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            <span>全辞書</span>
          </button>
        </div>

        {/* Series (= Project) Flow & Cross-Series Foreshadowings */}
        {activeProject && activeSeriesGroup && (
          <div className="bg-[#0B111E] border border-[#243045] rounded px-3 py-2.5 space-y-2.5">
            {showSeriesMap && (
              <>
                {/* Top Layer: 過去のふくせん (Cross-Series Foreshadowing Threads) */}
                <div className="bg-[#111827] border border-[#F59E0B]/40 rounded-md px-2.5 py-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Sparkles className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                      <span className="font-semibold text-[#FDE68A]">過去のふくせん</span>
                      <span className="text-[#94A3B8] hidden sm:inline">
                        （シリーズを跨いで次話へ繋ぐ伏線・謎）
                      </span>
                      <span className="text-[#64748B] tabular-nums">
                        · {activeForeshadowingsCount}/{visibleForeshadowings.length}件 執筆へ反映ON
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowForeshadowingForm((v) => !v)}
                      className="text-[11px] text-[#FBBF24] hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showForeshadowingForm ? '閉じる' : 'ふくせんを追加'}</span>
                    </button>
                  </div>

                  {showForeshadowingForm && (
                    <div className="bg-[#0B111E] border border-[#33435E] rounded p-2 space-y-1.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <input
                          type="text"
                          value={fshTitle}
                          onChange={(e) => setFshTitle(e.target.value)}
                          placeholder="伏線名（例: 真鍮コンパスの秘密）"
                          className="sm:col-span-2 bg-[#111827] border border-[#243045] focus:border-[#FBBF24] focus:outline-none rounded px-2 py-1 text-xs text-[#F8FAFC]"
                        />
                        <input
                          type="text"
                          value={fshOriginSeries}
                          onChange={(e) => setFshOriginSeries(e.target.value)}
                          placeholder={`出典（例: ${linkedSeriesGroups[0]?.label || activeSeriesGroup.label}）`}
                          className="bg-[#111827] border border-[#243045] focus:border-[#FBBF24] focus:outline-none rounded px-2 py-1 text-xs text-[#CBD5E1]"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={fshDetail}
                          onChange={(e) => setFshDetail(e.target.value)}
                          placeholder="詳細メモ（何が未回収か・どう回収したいか）"
                          className="flex-1 bg-[#111827] border border-[#243045] focus:border-[#FBBF24] focus:outline-none rounded px-2 py-1 text-xs text-[#CBD5E1]"
                        />
                        <button
                          type="button"
                          disabled={!fshTitle.trim()}
                          onClick={handleAddForeshadowing}
                          className="px-2.5 py-1 bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0B111E] font-semibold text-[11px] rounded shrink-0"
                        >
                          追加
                        </button>
                      </div>
                    </div>
                  )}

                  {visibleForeshadowings.length === 0 ? (
                    <p className="text-[11px] text-[#64748B]">
                      過去シリーズや前話から残っている伏線を登録すると、シリーズをまたいでGemini執筆へ引き継がれます。
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {visibleForeshadowings.map((f) => (
                        <div
                          key={f.id}
                          title={f.detail}
                          className={`group rounded border px-2 py-1 text-[11px] flex items-center gap-1.5 transition-colors ${
                            f.included
                              ? 'bg-[#1B1710] border-[#F59E0B]/60 text-[#FDE68A]'
                              : 'bg-[#0E1525] border-[#243045] text-[#64748B]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleForeshadowingIncluded(f.id)}
                            title="執筆AIへの伏線引き継ぎ ON/OFF"
                            className={`w-3 h-3 rounded-sm flex items-center justify-center shrink-0 ${
                              f.included
                                ? 'bg-[#F59E0B] text-[#0B111E]'
                                : 'border border-[#475569]'
                            }`}
                          >
                            {f.included && <Check className="w-2.5 h-2.5" />}
                          </button>
                          <span className="font-medium max-w-[190px] truncate">{f.title}</span>
                          {f.originSeriesName && (
                            <span className="text-[10px] text-[#94A3B8] max-w-[110px] truncate hidden md:inline">
                              ← {f.originSeriesName}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleForeshadowingStatus(f.id)}
                            title="クリックで 未回収 / 回収済 を切り替え"
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                              f.status === 'resolved'
                                ? 'bg-[#064E3B] text-[#6EE7B7]'
                                : 'bg-[#451A03] text-[#FCD34D]'
                            }`}
                          >
                            {f.status === 'resolved' ? '回収済' : '未回収'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteForeshadowing(f.id)}
                            aria-label={`${f.title}を削除`}
                            className="text-[#64748B] hover:text-[#FCA5A5] opacity-60 group-hover:opacity-100 shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Flow Layer: [前プロジェクト＝シリーズ] → [現プロジェクト＝シリーズ: [話][話][点線: 作成中の話] →] */}
                <div className="flex flex-wrap items-stretch gap-2 overflow-x-auto pb-0.5">
                  {linkedSeriesGroups.map((prevSeries) => (
                    <div key={prevSeries.seriesKey} className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          selectSeries(prevSeries.seriesKey);
                          setOriginFilter('all');
                        }}
                        title={`${prevSeries.label} を開く`}
                        className="text-left bg-[#111827] hover:bg-[#162033] border border-[#33435E] hover:border-[#38BDF8]/60 rounded-md px-2.5 py-2 space-y-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                          <span className="font-semibold text-[#CBD5E1] max-w-[130px] truncate">
                            {prevSeries.label}
                          </span>
                          <span className="shrink-0 text-[#64748B]">
                            {prevSeries.status === 'completed' ? '完結' : '進行中'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {prevSeries.episodes.slice(0, 4).map((ep) => (
                            <span
                              key={ep.id}
                              className="px-1.5 py-0.5 rounded border border-[#243045] bg-[#0B111E] text-[10px] text-[#94A3B8] tabular-nums"
                            >
                              {ep.episodeNumber != null ? `${ep.episodeNumber}話` : '話'}
                            </span>
                          ))}
                          {prevSeries.episodes.length > 4 && (
                            <span className="text-[10px] text-[#64748B]">
                              +{prevSeries.episodes.length - 4}
                            </span>
                          )}
                        </div>
                      </button>
                      <ArrowRight className="w-4 h-4 text-[#64748B] shrink-0" />
                    </div>
                  ))}

                  {/* Active Series (= Project) Container Box */}
                  <div className="flex-1 min-w-[260px] bg-[#111827] border border-[#38BDF8]/55 rounded-md px-3 py-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] bg-[#0F1C2E] px-1.5 py-0.5 rounded shrink-0">
                          プロジェクト＝シリーズ
                        </span>
                        <span className="font-semibold text-[#F8FAFC] truncate">
                          {activeSeriesGroup.label}
                        </span>
                      </div>
                      <span className="text-[10px] text-[#94A3B8] tabular-nums shrink-0">
                        全{activeSeriesGroup.episodes.length}話
                      </span>
                    </div>

                    {/* Episodes Chain Inside Active Series */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeSeriesGroup.episodes.map((ep, idx) => {
                        const isSelected = ep.id === activeProjectId;
                        const isDraft = ep.status !== 'completed';
                        const shortSub = ep.name.replace(/^第\d+話[：:\s]*/, '').slice(0, 14);
                        const epLabel =
                          ep.episodeNumber != null ? `第${ep.episodeNumber}話` : `話${idx + 1}`;

                        return (
                          <button
                            key={ep.id}
                            type="button"
                            onClick={() => {
                              setActiveProjectId(ep.id);
                              setOriginFilter('all');
                            }}
                            title={`${ep.name}（${isDraft ? '作成中' : '完結・公開済'}）`}
                            className={`px-2.5 py-1.5 rounded text-left transition-all flex flex-col min-w-[78px] max-w-[140px] ${
                              isDraft
                                ? 'border-2 border-dashed border-[#38BDF8]'
                                : 'border border-[#33435E]'
                            } ${
                              isSelected
                                ? 'bg-[#0F2438] ring-1 ring-[#38BDF8] text-[#F8FAFC]'
                                : 'bg-[#0B111E] hover:bg-[#141E30] text-[#CBD5E1]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 w-full">
                              <span className="text-[11px] font-bold tabular-nums">{epLabel}</span>
                              <span
                                className={`text-[9px] px-1 rounded shrink-0 ${
                                  isDraft
                                    ? 'bg-[#0F1C2E] text-[#38BDF8]'
                                    : 'bg-[#1E293B] text-[#94A3B8]'
                                }`}
                              >
                                {isDraft ? '作成中' : '話'}
                              </span>
                            </div>
                            {shortSub && (
                              <span className="text-[10px] text-[#94A3B8] truncate w-full mt-0.5">
                                {shortSub}
                              </span>
                            )}
                          </button>
                        );
                      })}

                      <ArrowRight className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />

                      <button
                        type="button"
                        onClick={() => createNextEpisode(activeProject.id)}
                        title="このシリーズの続きとなる新しい「作成中の話」を追加します"
                        className="px-2.5 py-1.5 rounded border border-dashed border-[#475569] hover:border-[#38BDF8] bg-[#0B111E] hover:bg-[#0F1C2E] text-[11px] text-[#94A3B8] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>次の話</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Compact Context Strip: Linked Episodes Toggle + Summary Drawer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span className="text-[#94A3B8]">前話・関連話の引き継ぎ:</span>
                {linkedProjects.length === 0 ? (
                  <span className="text-[#64748B]">未リンク</span>
                ) : (
                  linkedProjects.map((lp) => {
                    const isOn = activeLinkedStoryIds.includes(lp.id);
                    const count = linkedProjectEntries.filter((e) => e.projectId === lp.id).length;
                    return (
                      <button
                        key={lp.id}
                        type="button"
                        onClick={() => toggleLinkedStoryContext(lp.id)}
                        title="クリックで前話・関連作のストーリーと設定をGemini執筆へ引き継ぐON/OFFを切り替え"
                        className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 transition-colors ${
                          isOn
                            ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#F8FAFC]'
                            : 'bg-[#111827] border-[#243045] text-[#64748B] hover:text-[#CBD5E1]'
                        }`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-sm flex items-center justify-center ${
                            isOn ? 'bg-[#38BDF8] text-[#0B111E]' : 'border border-[#475569]'
                          }`}
                        >
                          {isOn && <Check className="w-2 h-2" />}
                        </span>
                        <span className="max-w-[160px] truncate">{lp.name}</span>
                        <span className="text-[#94A3B8] tabular-nums">· {count}</span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {linkedProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowLinkedDetails((v) => !v)}
                    className="text-[#94A3B8] hover:text-[#F8FAFC]"
                  >
                    {showLinkedDetails ? 'あらすじを閉じる' : 'あらすじ確認'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProjectModalMode('edit')}
                  className="text-[#38BDF8] hover:underline"
                >
                  + 関連話・設定
                </button>
              </div>
            </div>

            {showLinkedDetails && linkedProjects.length > 0 && (
              <div className="pt-1.5 mt-1 border-t border-[#1E293B] space-y-1.5">
                {linkedProjects.map((lp) => (
                  <div key={lp.id} className="text-[11px] flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#E6EDF7]">{lp.name}</span>
                      <span className="text-[#64748B] ml-1.5">
                        {lp.status === 'completed' ? '完結' : '作成中'}
                      </span>
                      <p className="text-[#94A3B8] leading-relaxed mt-0.5">
                        {lp.storySummary || lp.description || 'あらすじ未入力'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveProjectId(lp.id)}
                      className="text-[#38BDF8] hover:underline shrink-0 whitespace-nowrap"
                    >
                      開く
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* External AI Chat & Reference Source Links Bar */}
            <div className="pt-2 mt-1.5 border-t border-[#1E293B] space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span className="font-semibold text-[#E6EDF7]">元チャット・参照URL</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    {(activeProject.sourceLinks?.length ?? 0) > 0
                      ? `${activeProject.sourceLinks?.length}件保存中`
                      : 'Gemini・ChatGPT・Musicful・noteのURLを固定可能'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLinkComposerOpen((v) => !v)}
                  className="text-[11px] text-[#38BDF8] hover:underline"
                >
                  {linkComposerOpen ? '閉じる' : '+ チャットURL追加'}
                </button>
              </div>

              {linkComposerOpen && (() => {
                const preview = newLinkUrl.trim() ? classifyExternalUrl(newLinkUrl) : null;
                const canAutoImport = Boolean(
                  preview && preview.valid && (preview.kind === 'public-share' || preview.kind === 'note')
                );
                return (
                  <div className="bg-[#111827] border border-[#33435E] rounded p-2.5 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      <input
                        type="url"
                        value={newLinkUrl}
                        onChange={(e) => setNewLinkUrl(e.target.value)}
                        placeholder="https://gemini.google.com/app/... や ChatGPT / Musicful / note のURL"
                        className="sm:col-span-3 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                      />
                      <input
                        type="text"
                        value={newLinkLabel}
                        onChange={(e) => setNewLinkLabel(e.target.value)}
                        placeholder="表示名（省略可）"
                        className="sm:col-span-2 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                      />
                    </div>
                    {preview && (
                      <p className="text-[11px] text-[#94A3B8]">
                        {!preview.valid
                          ? 'https:// から始まる正しいURLを入力してください。'
                          : preview.kind === 'private-chat'
                            ? `${preview.defaultLabel}（非公開チャット）：デスクから1クリックで開く固定リンクとして保存されます。`
                            : canAutoImport
                              ? `${preview.defaultLabel}（公開URL）：リンク保存と同時に本文もデスクへ取り込めます。`
                              : `${preview.defaultLabel}：参照リンクとして保存されます。`}
                      </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={!newLinkUrl.trim()}
                        onClick={() => void handleSaveSourceLink(false)}
                        className="px-2.5 py-1 bg-[#182234] hover:bg-[#243045] border border-[#33435E] disabled:opacity-40 text-[#E6EDF7] text-[11px] rounded"
                      >
                        リンク保存
                      </button>
                      {canAutoImport && (
                        <button
                          type="button"
                          disabled={!newLinkUrl.trim()}
                          onClick={() => void handleSaveSourceLink(true)}
                          className="px-2.5 py-1 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-[11px] rounded"
                        >
                          保存して本文取込
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {activeProject.sourceLinks && activeProject.sourceLinks.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeProject.sourceLinks.map((link) => {
                      const safeHref = /^https?:\/\//i.test(link.url) ? link.url : '#';
                      const isImportable = link.kind === 'public-share' || link.kind === 'note';
                      const isImportingThis = importingLinkId === link.id;
                      const isArmed = activeClipSourceLinkId === link.id;
                      return (
                        <div
                          key={link.id}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] transition-colors ${
                            isArmed
                              ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#F8FAFC]'
                              : 'bg-[#111827] border-[#243045] text-[#CBD5E1]'
                          }`}
                        >
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setActiveClipSourceLinkId(link.id)}
                            title={`${link.url}（開くと自動でCtrl+V切り出し元にセットされます）`}
                            className="inline-flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8] max-w-[190px]"
                          >
                            <ExternalLink className="w-3 h-3 text-[#38BDF8] shrink-0" />
                            <span className="truncate">{link.label}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveClipSourceLinkId((prev) => (prev === link.id ? null : link.id))
                            }
                            title={
                              isArmed
                                ? 'Ctrl+V貼り付け時の自動紐づけを解除'
                                : 'このURLをCtrl+V貼り付け時の自動紐づけ先に指定'
                            }
                            className={`pl-1 border-l border-[#243045] text-[10px] whitespace-nowrap ${
                              isArmed ? 'text-[#38BDF8] font-medium' : 'text-[#64748B] hover:text-[#CBD5E1]'
                            }`}
                          >
                            {isArmed ? '紐づけ中' : '紐づけ'}
                          </button>
                          {isImportable && (
                            <button
                              type="button"
                              disabled={Boolean(importingLinkId)}
                              onClick={() => void handleImportFromSourceLink(link)}
                              title="公開URLから本文と画像をデスクへ取り込みます"
                              className="text-[#38BDF8] hover:underline inline-flex items-center gap-0.5 disabled:opacity-40 pl-1 border-l border-[#243045]"
                            >
                              {isImportingThis ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              <span>本文取込</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isArmed) setActiveClipSourceLinkId(null);
                              removeProjectSourceLink(activeProject.id, link.id);
                            }}
                            aria-label={`${link.label} を削除`}
                            className="text-[#64748B] hover:text-[#FCA5A5] pl-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Subtle Ctrl+V Instant Clip Cue */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    {activeClipSourceLink ? (
                      <span>
                        この画面で <span className="font-mono text-[#CBD5E1]">Ctrl+V</span> すると即メモカード化
                        <span className="mx-1.5">·</span>
                        自動紐づけ先: <span className="text-[#38BDF8]">{activeClipSourceLink.label}</span>
                      </span>
                    ) : (
                      <span>
                        直リンク先でコピー後、この画面で <span className="font-mono text-[#94A3B8]">Ctrl+V</span> するだけで即メモカード化（執筆参照ON）
                      </span>
                    )}
                    {activeClipSourceLink && (
                      <button
                        type="button"
                        onClick={() => setActiveClipSourceLinkId(null)}
                        className="text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                      >
                        紐づけ解除
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Quick Material Actions + Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,audio/*,application/pdf,.txt,.md,.json,.csv"
              className="hidden"
              onChange={(e) => {
                void handleDropFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={replaceVisualInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                const targetId = replaceTargetIdRef.current;
                if (file && targetId) {
                  void replaceEntryVisual(targetId, file);
                }
                replaceTargetIdRef.current = null;
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={ingesting}
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#33435E] text-[#E6EDF7] rounded text-xs flex items-center gap-1.5"
            >
              {ingesting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
              )}
              <span>画像・音声・書類を追加</span>
            </button>

            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              className={`px-2.5 py-1.5 rounded text-xs border flex items-center gap-1.5 ${
                quickOpen
                  ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#38BDF8]'
                  : 'bg-[#111827] hover:bg-[#182234] border-[#33435E] text-[#E6EDF7]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>楽曲・歌詞・メモを追加</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-[#94A3B8] tabular-nums">
              執筆参照ON <strong className="text-[#38BDF8]">{activeCountInDesk}</strong>/{deskEntries.length}
            </span>
            <button
              type="button"
              onClick={selectAllDeskEntries}
              className="text-[#CBD5E1] hover:text-[#38BDF8]"
            >
              全選択
            </button>
            <button
              type="button"
              disabled={deskEntries.length === 0}
              onClick={() =>
                openHandoffModal(
                  attachedEntryIds.length > 0
                    ? attachedEntryIds
                    : deskEntries.slice(0, 6).map((e) => e.id)
                )
              }
              className="text-[#CBD5E1] hover:text-[#38BDF8] disabled:opacity-40"
            >
              他AI共有パック
            </button>
          </div>
        </div>

        {/* Inline Quick Paste Drawer (for Musicful songs, Copilot lyrics, ChatGPT text, Gemini memos) */}
        {quickOpen && (
          <div className="bg-[#111827] border border-[#38BDF8]/60 rounded p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8FAFC]">
                Musicful楽曲・歌詞・外部AIメモを書斎デスクへ即配置
              </span>
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                className="text-[#94A3B8] hover:text-[#F8FAFC]"
                aria-label="閉じる"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="曲名・素材タイトル（例: 雨上がりの星図）"
                className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
              />
              <select
                value={quickSource}
                onChange={(e) => setQuickSource(e.target.value)}
                className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1.5 text-xs text-[#E6EDF7]"
              >
                <option value="Musicful（BGM作曲・歌詞）">Musicful（BGM作曲・歌詞）</option>
                <option value="Copilot（BGM作詞）">Copilot（BGM作詞）</option>
                <option value="ChatGPT（アイデア・挿絵設定）">ChatGPT（アイデア・挿絵設定）</option>
                <option value="Claude（文章案・レビュー）">Claude（文章案・レビュー）</option>
                <option value="Gemini（取材・構成メモ）">Gemini（取材・構成メモ）</option>
                <option value="Perplexity（取材情報）">Perplexity（取材情報）</option>
                <option value="自作メモ">自作メモ</option>
              </select>
              <select
                value={quickCategory}
                onChange={(e) => setQuickCategory(e.target.value as DictionaryCategory)}
                className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1.5 text-xs text-[#E6EDF7]"
              >
                <option value="audio">BGM・楽曲・歌詞</option>
                <option value="text">メモ・構成・文章</option>
                <option value="external">外部AIクリップ</option>
                <option value="research">Web取材メモ</option>
              </select>
            </div>

            {quickCategory === 'audio' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="url"
                  value={quickExternalUrl}
                  onChange={(e) => setQuickExternalUrl(e.target.value)}
                  placeholder="Musicful試聴リンクURL（https://www.musicful.ai/...）"
                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                />
                <input
                  type="text"
                  value={quickMusicMood}
                  onChange={(e) => setQuickMusicMood(e.target.value)}
                  placeholder="曲調・雰囲気メモ（例: スローピアノ・BPM 68・余韻）"
                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                />
              </div>
            )}

            <textarea
              rows={4}
              value={quickContent}
              onChange={(e) => setQuickContent(e.target.value)}
              placeholder="Musicfulで作曲した曲の歌詞や、Copilot・ChatGPTからコピーした設定・取材メモをそのまま貼り付け..."
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7] leading-relaxed"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                className="px-3 py-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={!quickContent.trim() && !quickExternalUrl.trim()}
                onClick={() => void handleQuickAdd()}
                className="px-3.5 py-1 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded"
              >
                デスクへ並べる
              </button>
            </div>
          </div>
        )}

        {/* Origin & Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', 'すべて'],
                ['visual', '挿絵・画像'],
                ['audio', 'BGM・楽曲'],
                ['text', 'メモ・構成'],
                ['file', '書類・ログ'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCatFilter(id)}
                className={`px-2 py-1 text-[11px] rounded transition-colors ${
                  catFilter === id
                    ? 'bg-[#182234] text-[#38BDF8] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeProjectId !== 'all' && linkedProjectEntries.length > 0 && (
              <div className="flex items-center gap-1 text-[11px]">
                {(
                  [
                    ['all', `今話+関連(${deskEntries.length})`],
                    ['current', `今話(${scopedEntries.length})`],
                    ['linked', `関連作(${linkedProjectEntries.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOriginFilter(id)}
                    className={`px-2 py-0.5 rounded tabular-nums transition-colors ${
                      originFilter === id
                        ? 'bg-[#0F1C2E] text-[#38BDF8] font-medium'
                        : 'text-[#64748B] hover:text-[#CBD5E1]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setColorSettingsOpen((v) => !v)}
              aria-expanded={colorSettingsOpen}
              title="カテゴリごとのカード標準色を変更します"
              className={`px-2 py-1 rounded text-[11px] border flex items-center gap-1 whitespace-nowrap transition-colors ${
                colorSettingsOpen
                  ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#38BDF8]'
                  : 'bg-[#111827] hover:bg-[#182234] border-[#243045] text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <Palette className="w-3 h-3" />
              <span>色設定</span>
            </button>
          </div>
        </div>

        {/* Inline Category Color Customizer Panel */}
        {colorSettingsOpen && (
          <div className="bg-[#111827] border border-[#243045] rounded p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8FAFC]">
                カテゴリごとのカード標準色（上部ライン・カテゴリ文字）
              </span>
              <div className="flex items-center gap-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={resetDeskCategoryColors}
                  className="text-[#94A3B8] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>初期配色に戻す</span>
                </button>
                <button
                  type="button"
                  onClick={() => setColorSettingsOpen(false)}
                  aria-label="色設定を閉じる"
                  className="text-[#94A3B8] hover:text-[#F8FAFC]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#1E293B]">
              {DESK_COLOR_GROUPS.map((group) => {
                const currentToken = deskCategoryColors[group];
                const currentStyle = DESK_COLOR_STYLES[currentToken];
                return (
                  <div
                    key={group}
                    className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-[112px]">
                      <span className={`font-medium ${currentStyle.text}`}>
                        {DESK_COLOR_GROUP_LABELS[group]}
                      </span>
                      <span className="text-[#64748B]">({currentStyle.label})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {DESK_COLOR_TOKENS.map((token) => {
                        const style = DESK_COLOR_STYLES[token];
                        const selected = currentToken === token;
                        return (
                          <button
                            key={token}
                            type="button"
                            onClick={() => setDeskCategoryColor(group, token)}
                            title={`${DESK_COLOR_GROUP_LABELS[group]}を「${style.label}」にする`}
                            aria-label={`${DESK_COLOR_GROUP_LABELS[group]}の色を${style.label}に変更`}
                            aria-pressed={selected}
                            className={`w-5 h-5 rounded-sm flex items-center justify-center transition-transform ${
                              style.swatch
                            } ${
                              selected
                                ? 'ring-2 ring-[#F8FAFC] ring-offset-1 ring-offset-[#111827] scale-105'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3 text-[#0B111E] stroke-[3]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Parallel 2-Column Writer's Desk Card Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {visibleEntries.length === 0 ? (
          <div className="h-full min-h-[260px] border border-dashed border-[#243045] rounded-lg flex flex-col items-center justify-center text-center p-6 gap-2.5">
            <BookOpen className="w-7 h-7 text-[#475569]" />
            <p className="text-sm font-medium text-[#E6EDF7]">
              このフィルターに該当する素材がありません
            </p>
            <p className="text-xs text-[#94A3B8] max-w-sm leading-relaxed">
              ChatGPTの挿絵画像やBGM音声をここへドラッグ＆ドロップするか、「歌詞・メモを貼付」から机の上へ広げてください。
            </p>
          </div>
        ) : (
          <div
            className={
              deskSplitMode === 'writer-wide'
                ? 'grid grid-cols-1 gap-3.5 items-start'
                : 'grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start'
            }
          >
            {visibleEntries.map((entry) => {
              const isAttached = attachedEntryIds.includes(entry.id);
              const isFromLinked =
                activeProjectId !== 'all' && Boolean(entry.projectId && entry.projectId !== activeProjectId);
              const originProjectName = entry.projectId ? projectNameById.get(entry.projectId) : undefined;
              const assetId = entry.mediaAssetId || entry.imageAssetId;
              const dataUrl = assetId ? imageAssets[assetId] : undefined;
              const svgUrl = entry.svgMarkup ? svgToDataUrl(entry.svgMarkup) : undefined;
              const previewImageUrl =
                dataUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId)
                  ? dataUrl
                  : svgUrl;
              const isAudioBinary = Boolean(dataUrl && entry.mediaMimeType?.startsWith('audio/'));
              const isRasterImage = Boolean(
                dataUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId)
              );
              const expanded = Boolean(expandedIds[entry.id]);
              const isBusy = busyEntryId === entry.id;
              const colorGroup = getDeskColorGroup(entry.category);
              const colorStyle = DESK_COLOR_STYLES[deskCategoryColors[colorGroup]];

              return (
                <article
                  key={entry.id}
                  className={`rounded-lg border transition-colors flex flex-col overflow-hidden ${
                    isAttached
                      ? 'bg-[#111827] border-[#38BDF8]/70'
                      : 'bg-[#111827]/70 border-[#243045] hover:border-[#33435E]'
                  }`}
                >
                  {/* 2px Category Top Color Accent Line */}
                  <div className={`h-[2px] w-full shrink-0 ${colorStyle.topBar}`} aria-hidden="true" />

                  {/* Visual Preview Area */}
                  {previewImageUrl && (
                    <div className="relative bg-[#090F1A] border-b border-[#1E293B] group">
                      <button
                        type="button"
                        onClick={() => setPreviewVisualEntryId(entry.id)}
                        aria-label={`${entry.title}を拡大プレビュー`}
                        className="w-full block text-left cursor-zoom-in focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#38BDF8]"
                      >
                        <img
                          src={previewImageUrl}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-40 object-cover block transition-opacity group-hover:opacity-90"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 bg-[#0B111E]/85 border border-[#33435E] rounded text-[10px] text-[#E6EDF7] flex items-center gap-1 opacity-85 group-hover:opacity-100 group-hover:border-[#38BDF8]/70 group-hover:text-[#38BDF8] transition-colors">
                          <ZoomIn className="w-3 h-3" />
                          <span>プレビュー</span>
                        </span>
                      </button>
                      {isRasterImage ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleExtractVisualBrief(entry);
                          }}
                          className="absolute bottom-2 right-2 px-2 py-1 bg-[#0B111E]/90 hover:bg-[#0F172A] border border-[#33435E] rounded text-[11px] text-[#E6EDF7] flex items-center gap-1"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin text-[#38BDF8]" />
                          ) : (
                            <Sparkles className="w-3 h-3 text-[#38BDF8]" />
                          )}
                          <span>AI画風抽出</span>
                        </button>
                      ) : (
                        entry.svgMarkup && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              replaceTargetIdRef.current = entry.id;
                              replaceVisualInputRef.current?.click();
                            }}
                            title="生成した本番画像ファイルでこの仮ラフを差し替えます（@キーと原稿内の参照を維持）"
                            className="absolute bottom-2 right-2 px-2 py-1 bg-[#0B111E]/90 hover:bg-[#0F172A] border border-[#38BDF8]/60 rounded text-[11px] text-[#38BDF8] flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            <span>本番画像に差し替え</span>
                          </button>
                        )
                      )}
                    </div>
                  )}

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                    {/* Unboxed Metadata Line with Category Color */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        {colorGroup === 'visual' ? (
                          <ImageIcon className={`w-3.5 h-3.5 shrink-0 ${colorStyle.text}`} />
                        ) : colorGroup === 'audio' ? (
                          <AudioLines className={`w-3.5 h-3.5 shrink-0 ${colorStyle.text}`} />
                        ) : (
                          <FileText className={`w-3.5 h-3.5 shrink-0 ${colorStyle.text}`} />
                        )}
                        <span className={`font-medium shrink-0 ${colorStyle.text}`}>
                          {DESK_COLOR_GROUP_LABELS[colorGroup]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{entry.sourceService}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#64748B] shrink-0">@{entry.key}</span>
                      </div>
                      {isFromLinked && originProjectName && (
                        <span
                          title={`関連プロジェクト「${originProjectName}」の素材`}
                          className="text-[11px] text-[#38BDF8] shrink-0 max-w-[130px] truncate"
                        >
                          継承: {originProjectName.replace(/（.*?）/g, '')}
                        </span>
                      )}
                    </div>

                    {/* Title */}
                    <div className="space-y-1">
                      <h3 className="text-[13px] font-semibold text-[#F8FAFC] leading-snug">
                        {entry.title}
                      </h3>
                      {entry.musicMood && (
                        <p className="text-[11px] text-[#94A3B8]">曲調: {entry.musicMood}</p>
                      )}
                      {entry.externalUrl && /^https?:\/\//i.test(entry.externalUrl) && (
                        <a
                          href={entry.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:underline max-w-full"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {(() => {
                              const lower = entry.externalUrl.toLowerCase();
                              if (lower.includes('musicful')) return `Musicfulで試聴 · ${entry.externalUrl}`;
                              if (
                                lower.includes('gemini.google.com') ||
                                lower.includes('chatgpt.com') ||
                                lower.includes('copilot.microsoft.com') ||
                                lower.includes('claude.ai')
                              ) {
                                return `元チャットを開く · ${entry.externalUrl}`;
                              }
                              if (lower.includes('note.com')) return `元note記事を開く · ${entry.externalUrl}`;
                              return entry.externalUrl;
                            })()}
                          </span>
                        </a>
                      )}
                    </div>

                    {/* Audio Player if binary audio */}
                    {isAudioBinary && dataUrl && (
                      <div className="space-y-1.5">
                        <audio controls src={dataUrl} className="w-full h-8" />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTranscribeAudio(entry)}
                          className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-1"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>AI文字起こし</span>
                        </button>
                      </div>
                    )}

                    {/* Readable Content / Lyrics / Continuity Notes directly on the desk */}
                    <div className="text-xs text-[#CBD5E1] leading-relaxed whitespace-pre-wrap break-words">
                      {(() => {
                        const displayBody =
                          entry.category === 'visual' && entry.continuityNotes
                            ? entry.continuityNotes
                            : entry.transcript || entry.content;
                        const isLong = displayBody.length > 220;
                        const shown = expanded || !isLong ? displayBody : `${displayBody.slice(0, 220)}…`;
                        return (
                          <>
                            <p className={entry.category === 'audio' ? 'font-sans text-[#E2E8F0]' : ''}>
                              {shown}
                            </p>
                            {isLong && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(entry.id)}
                                className="mt-1 text-[11px] text-[#38BDF8] hover:underline"
                              >
                                {expanded ? '折りたたむ' : '全文を表示'}
                              </button>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    {/* Card Action Footer */}
                    <div className="pt-2.5 mt-auto border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAttachEntry(entry.id)}
                        className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
                          isAttached
                            ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                            : 'bg-[#0B111E] text-[#94A3B8] border border-[#243045] hover:text-[#E6EDF7]'
                        }`}
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{isAttached ? '執筆参照 ON' : '執筆参照 OFF'}</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                        {entry.category === 'visual' && (
                          <button
                            type="button"
                            onClick={() =>
                              setImagePromptExportSource(
                                entryToImagePromptSource(entry, previewImageUrl)
                              )
                            }
                            title="構図・光・比率を調整して各画像生成AI向けプロンプトを書き出します"
                            className="text-[#38BDF8] hover:text-[#7DD3FC] flex items-center gap-1"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>各AIプロンプト</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            insertSnippetToManuscript(buildInsertSnippet(entry), `@${entry.key}`)
                          }
                          title={
                            entry.category === 'audio'
                              ? '曲名・Musicful埋め込みURL（独立1行）・歌詞を原稿のカーソル位置へ挿入します'
                              : 'この素材を原稿のカーソル位置へ挿入します'
                          }
                          className="text-[#E6EDF7] hover:text-[#38BDF8] flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          <span>原稿へ挿入</span>
                        </button>

                        {entry.externalUrl && /^https?:\/\//i.test(entry.externalUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              insertSnippetToManuscript(
                                entry.externalUrl!.trim(),
                                'Musicful埋め込みURL'
                              )
                            }
                            title="noteでカード埋め込みされるよう試聴URLのみを独立した1行で挿入します"
                            className="text-[#94A3B8] hover:text-[#38BDF8]"
                          >
                            URLのみ挿入
                          </button>
                        )}

                        {isFromLinked && (
                          <button
                            type="button"
                            onClick={() => void duplicateEntryToActiveProject(entry.id)}
                            title="この素材を今話専用にコピーして編集可能にします"
                            className="text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1"
                          >
                            <CopyPlus className="w-3 h-3" />
                            <span>今話へ複製</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setInspectedEntryId(entry.id)}
                          className="text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>詳細</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
