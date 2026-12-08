import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  GripVertical,
  Hash,
  Image as ImageIcon,
  ImagePlus,
  Moon,
  Music,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  buildDefaultNotePublishLayout,
  createPublishBlockId,
  isSafeHttpUrl,
  normalizeHashtag,
  parseHashtagInput,
  serializePublishLayoutForNote,
  serializePublishLayoutToManuscriptBody,
  splitStoryBlockAtParagraph,
} from '../../lib/notePublishBuilder';
import { svgToDataUrl } from '../../lib/svgUrl';
import type {
  DictionaryEntry,
  NotePublishBlock,
  NotePublishBlockType,
  NotePublishLayout,
} from '../../types/lexis';

const BLOCK_META: Record<
  NotePublishBlockType,
  { label: string; accent: string; badgeBg: string; border: string }
> = {
  recap: {
    label: '① 前回のあらすじ',
    accent: 'text-[#38BDF8]',
    badgeBg: 'bg-[#0F2438] text-[#7DD3FC] border-[#0369A1]/60',
    border: 'border-l-[#38BDF8]',
  },
  story: {
    label: '② 本編',
    accent: 'text-[#E6EDF7]',
    badgeBg: 'bg-[#182234] text-[#E6EDF7] border-[#33435E]',
    border: 'border-l-[#94A3B8]',
  },
  illustration: {
    label: '挿絵',
    accent: 'text-[#F87171]',
    badgeBg: 'bg-[#2A1519] text-[#FCA5A5] border-[#991B1B]/60',
    border: 'border-l-[#EF4444]',
  },
  musicful: {
    label: '③ Musicful曲＋歌詞',
    accent: 'text-[#FBBF24]',
    badgeBg: 'bg-[#2B1F0E] text-[#FDE68A] border-[#B45309]/60',
    border: 'border-l-[#F59E0B]',
  },
  hashtags: {
    label: '④ 関連ハッシュタグ',
    accent: 'text-[#34D399]',
    badgeBg: 'bg-[#0D281E] text-[#6EE7B7] border-[#047857]/60',
    border: 'border-l-[#10B981]',
  },
  note: {
    label: '予告・メモ',
    accent: 'text-[#A78BFA]',
    badgeBg: 'bg-[#1F1735] text-[#C4B5FD] border-[#6D28D9]/60',
    border: 'border-l-[#8B5CF6]',
  },
};

type DragPayload =
  | { kind: 'block'; blockId: string }
  | { kind: 'desk-visual'; entryKey: string }
  | { kind: 'desk-audio'; entryKey: string };

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('画像の読み込みに失敗しました'));
    reader.readAsDataURL(file);
  });
}

function triggerDownloadUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

export function NotePublishStudio() {
  const {
    activeProject,
    linkedProjects,
    entries,
    deskEntries,
    imageAssets,
    currentManuscript,
    updateCurrentManuscript,
    setTopView,
    setPreviewVisualEntryId,
    createEntry,
    showToast,
  } = useLexis();

  const [previewPaper, setPreviewPaper] = useState<'note-light' | 'dark'>('note-light');
  const [expandedBlockIds, setExpandedBlockIds] = useState<Record<string, boolean>>({});
  const [splittingBlockId, setSplittingBlockId] = useState<string | null>(null);
  const [tagDraftByBlock, setTagDraftByBlock] = useState<Record<string, string>>({});
  const [showRawCopyDrawer, setShowRawCopyDrawer] = useState(false);

  const [copiedMode, setCopiedMode] = useState<'full' | 'title' | 'tags' | null>(null);
  const [dragState, setDragState] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<{ index: number; position: 'before' | 'after' } | null>(null);
  const [fileDragActive, setFileDragActive] = useState(false);

  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetBlockIdRef = useRef<string | null>(null);

  const entryByKey = useMemo(() => {
    const map = new Map<string, DictionaryEntry>();
    for (const e of entries) map.set(e.key, e);
    return map;
  }, [entries]);

  const visualDeskEntries = useMemo(
    () => deskEntries.filter((e) => e.category === 'visual'),
    [deskEntries]
  );

  const audioDeskEntries = useMemo(
    () => deskEntries.filter((e) => e.category === 'audio'),
    [deskEntries]
  );

  const resolveVisualSrc = useCallback(
    (entry?: DictionaryEntry, inlineDataUrl?: string): string | undefined => {
      if (inlineDataUrl) return inlineDataUrl;
      if (!entry) return undefined;
      const assetId = entry.mediaAssetId || entry.imageAssetId;
      const dataUrl = assetId ? imageAssets[assetId] : undefined;
      if (dataUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId)) {
        return dataUrl;
      }
      if (entry.svgMarkup) return svgToDataUrl(entry.svgMarkup);
      return undefined;
    },
    [imageAssets]
  );

  // Lazily build and persist initial publishLayout for the current episode if not yet present
  const layout: NotePublishLayout = useMemo(() => {
    if (currentManuscript.publishLayout && currentManuscript.publishLayout.blocks.length > 0) {
      return currentManuscript.publishLayout;
    }
    return buildDefaultNotePublishLayout({
      activeProject,
      linkedProjects,
      deskEntries,
      allEntries: entries,
      manuscript: currentManuscript,
    });
  }, [currentManuscript, activeProject, linkedProjects, deskEntries, entries]);

  // Persist initial auto-generated layout once per project so edits immediately stick
  useEffect(() => {
    if (!currentManuscript.publishLayout) {
      updateCurrentManuscript({ publishLayout: layout });
    }
  }, [currentManuscript.projectId, currentManuscript.publishLayout, layout, updateCurrentManuscript]);

  const commitLayout = useCallback(
    (updater: (prev: NotePublishLayout) => NotePublishLayout) => {
      const next = updater(layout);
      updateCurrentManuscript({
        publishLayout: {
          ...next,
          updatedAt: new Date().toISOString(),
        },
      });
    },
    [layout, updateCurrentManuscript]
  );

  const serialized = useMemo(
    () => serializePublishLayoutForNote(layout, entryByKey),
    [layout, entryByKey]
  );

  const handleRebuildFromTemplate = () => {
    const fresh = buildDefaultNotePublishLayout({
      activeProject,
      linkedProjects,
      deskEntries,
      allEntries: entries,
      manuscript: currentManuscript,
    });
    updateCurrentManuscript({ publishLayout: fresh });
    setSplittingBlockId(null);
    showToast('①あらすじ→②本編→③Musicful→④タグ＋挿絵の基本構成で再組立しました', 'success');
  };

  const handleSyncToManuscript = () => {
    const nextBody = serializePublishLayoutToManuscriptBody(layout, entryByKey);
    updateCurrentManuscript({
      title: layout.title || currentManuscript.title,
      previousBody: currentManuscript.body,
      body: nextBody,
    });
    showToast('並べ替えた構成を執筆エディタの原稿へ反映しました', 'success');
  };

  const updateBlock = (blockId: string, patch: Partial<NotePublishBlock>) => {
    commitLayout((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    }));
  };

  const removeBlock = (blockId: string) => {
    commitLayout((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== blockId),
    }));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    commitLayout((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.blocks.length) return prev;
      const nextBlocks = [...prev.blocks];
      const [moved] = nextBlocks.splice(index, 1);
      nextBlocks.splice(target, 0, moved);
      return { ...prev, blocks: nextBlocks };
    });
  };

  const insertBlockAt = useCallback(
    (newBlock: NotePublishBlock, insertIndex?: number) => {
      commitLayout((prev) => {
        const nextBlocks = [...prev.blocks];
        const idx =
          insertIndex !== undefined
            ? Math.max(0, Math.min(insertIndex, nextBlocks.length))
            : nextBlocks.length;
        nextBlocks.splice(idx, 0, newBlock);
        return { ...prev, blocks: nextBlocks };
      });
      setExpandedBlockIds((prev) => ({ ...prev, [newBlock.id]: true }));
    },
    [commitLayout]
  );

  const createBlockByType = (type: NotePublishBlockType): NotePublishBlock => {
    if (type === 'recap') {
      return {
        id: createPublishBlockId('recap'),
        type: 'recap',
        enabled: true,
        heading: '【前回までのあらすじ】',
        text: linkedProjects[0]?.storySummary || '',
        linkLabel: linkedProjects[0] ? `${linkedProjects[0].name} はこちら` : '',
        linkUrl: linkedProjects[0]?.sourceUrl || '',
      };
    }
    if (type === 'illustration') {
      const firstVis = visualDeskEntries[0];
      return {
        id: createPublishBlockId('img'),
        type: 'illustration',
        enabled: true,
        text: '',
        entryKey: firstVis?.key,
        caption: firstVis?.title || '挿絵キャプション',
      };
    }
    if (type === 'musicful') {
      const firstAudio = audioDeskEntries[0];
      return {
        id: createPublishBlockId('music'),
        type: 'musicful',
        enabled: true,
        heading: '★本話の一曲★',
        linkLabel: firstAudio?.title || '',
        introNote: firstAudio?.musicMood ? `※${firstAudio.musicMood}` : '',
        linkUrl: firstAudio?.externalUrl || '',
        entryKey: firstAudio?.key,
        text: (firstAudio?.transcript || firstAudio?.content || '').trim(),
      };
    }
    if (type === 'hashtags') {
      return {
        id: createPublishBlockId('tags'),
        type: 'hashtags',
        enabled: true,
        heading: '関連ハッシュタグ',
        text: '#小説 #短編小説 #AI音楽',
        hashtags: ['#小説', '#短編小説', '#AI音楽'],
      };
    }
    if (type === 'note') {
      return {
        id: createPublishBlockId('note'),
        type: 'note',
        enabled: true,
        heading: '',
        text: '（次回へつづく）',
      };
    }
    return {
      id: createPublishBlockId('story'),
      type: 'story',
      enabled: true,
      heading: '',
      text: '',
    };
  };

  // Ingest dropped or pasted image file straight into Desk & insert/replace an illustration block
  const ingestImageIntoLayout = useCallback(
    async (file: File, targetIndex?: number, replaceBlockId?: string | null) => {
      if (!file.type.startsWith('image/')) return;
      try {
        const dataUrl = await readFileAsDataUrl(file);
        if (!dataUrl) return;
        const baseName = file.name.replace(/\.[^.]+$/, '') || `挿絵-${new Date().toLocaleTimeString('ja-JP')}`;
        const created = await createEntry({
          key: `img-${Date.now().toString(36).slice(-4)}`,
          title: baseName,
          category: 'visual',
          projectId: activeProject?.id,
          content: `公開準備画面から追加した挿絵（${file.name}）`,
          summary: `${baseName}（挿絵）`,
          sourceService: '公開準備ドロップ',
          mediaDataUrl: dataUrl,
          mediaMimeType: file.type,
          fileName: file.name,
          fileSize: file.size,
          tags: ['挿絵', '公開準備'],
        });

        if (replaceBlockId) {
          updateBlock(replaceBlockId, {
            entryKey: created.key,
            caption: baseName,
            imageDataUrl: undefined,
          });
          showToast(`挿絵を「${baseName}」に差し替えました`, 'success');
        } else {
          insertBlockAt(
            {
              id: createPublishBlockId('img'),
              type: 'illustration',
              enabled: true,
              text: '',
              entryKey: created.key,
              caption: baseName,
            },
            targetIndex
          );
          showToast(`挿絵「${baseName}」をレイアウトへ配置しました`, 'success');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '画像の取り込みに失敗しました', 'error');
      }
    },
    [activeProject?.id, createEntry, insertBlockAt, showToast]
  );

  // Global paste handler on Publish Studio: paste image from clipboard -> instant illustration block!
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void ingestImageIntoLayout(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [ingestImageIntoLayout]);

  const handleDropOnIndex = (targetIdx: number, position: 'before' | 'after', e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    setFileDragActive(false);

    const insertPos = position === 'before' ? targetIdx : targetIdx + 1;

    // 1) Dropped local image file from OS
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      void ingestImageIntoLayout(files[0], insertPos);
      setDragState(null);
      return;
    }

    // 2) Internal drag payload
    let payload: DragPayload | null = dragState;
    if (!payload) {
      try {
        const raw = e.dataTransfer.getData('application/x-lexis-publish');
        if (raw) payload = JSON.parse(raw) as DragPayload;
      } catch {
        // ignore invalid payload
      }
    }
    setDragState(null);
    if (!payload) return;

    if (payload.kind === 'block') {
      commitLayout((prev) => {
        const fromIdx = prev.blocks.findIndex((b) => b.id === payload!.blockId);
        if (fromIdx < 0) return prev;
        const nextBlocks = [...prev.blocks];
        const [moved] = nextBlocks.splice(fromIdx, 1);
        const adjustedTarget = fromIdx < insertPos ? insertPos - 1 : insertPos;
        nextBlocks.splice(Math.max(0, Math.min(adjustedTarget, nextBlocks.length)), 0, moved);
        return { ...prev, blocks: nextBlocks };
      });
      return;
    }

    if (payload.kind === 'desk-visual') {
      const entry = entryByKey.get(payload.entryKey);
      insertBlockAt(
        {
          id: createPublishBlockId('img'),
          type: 'illustration',
          enabled: true,
          text: '',
          entryKey: payload.entryKey,
          caption: entry?.title || payload.entryKey,
        },
        insertPos
      );
      showToast(`挿絵「${entry?.title || payload.entryKey}」を配置しました`, 'success');
      return;
    }

    if (payload.kind === 'desk-audio') {
      const entry = entryByKey.get(payload.entryKey);
      if (!entry) return;
      insertBlockAt(
        {
          id: createPublishBlockId('music'),
          type: 'musicful',
          enabled: true,
          heading: '★本話の一曲★',
          linkLabel: entry.title,
          introNote: entry.musicMood ? `※${entry.musicMood}` : '',
          linkUrl: entry.externalUrl || '',
          entryKey: entry.key,
          text: (entry.transcript || entry.content || '').trim(),
        },
        insertPos
      );
      showToast(`楽曲「${entry.title}」を配置しました`, 'success');
    }
  };

  const handleCopyFullForNote = async () => {
    if (!serialized.plainText.trim()) {
      showToast('コピーする本文がまだありません', 'error');
      return;
    }
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const item = new ClipboardItem({
          'text/plain': new Blob([serialized.plainText], { type: 'text/plain' }),
          'text/html': new Blob([serialized.html], { type: 'text/html' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(serialized.plainText);
      }
      setCopiedMode('full');
      showToast(
        serialized.illustrationCount > 0
          ? `note用にコピーしました（本文貼付後、挿絵${serialized.illustrationCount}枚をドロップしてください）`
          : 'noteエディタ用にそのまま貼り付けできる形式でコピーしました',
        'success'
      );
      window.setTimeout(() => setCopiedMode((prev) => (prev === 'full' ? null : prev)), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(serialized.plainText);
        setCopiedMode('full');
        showToast('プレーンテキスト形式でコピーしました', 'success');
        window.setTimeout(() => setCopiedMode((prev) => (prev === 'full' ? null : prev)), 2200);
      } catch {
        showToast('クリップボードへのコピーに失敗しました', 'error');
      }
    }
  };

  const handleCopySimple = async (mode: 'title' | 'tags', value: string, label: string) => {
    if (!value.trim()) {
      showToast(`${label}が入力されていません`, 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(value.trim());
      setCopiedMode(mode);
      showToast(`${label}をコピーしました`, 'success');
      window.setTimeout(() => setCopiedMode((prev) => (prev === mode ? null : prev)), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const handleDownloadOrderedIllustrations = () => {
    const placedIllustrations = layout.blocks.filter(
      (b) => b.enabled && b.type === 'illustration'
    );
    let count = 0;
    placedIllustrations.forEach((blk, idx) => {
      const entry = blk.entryKey ? entryByKey.get(blk.entryKey) : undefined;
      const src = resolveVisualSrc(entry, blk.imageDataUrl);
      if (!src) return;
      const isSvg = src.startsWith('data:image/svg+xml');
      const mimeMatch = src.match(/^data:image\/([a-z0-9+.-]+);/i);
      const ext = isSvg ? 'svg' : (mimeMatch?.[1] || 'png').replace('jpeg', 'jpg');
      const safeCap = (blk.caption || entry?.key || `illustration-${idx + 1}`)
        .replace(/[\\/:*?"<>|\s]+/g, '_')
        .slice(0, 32);
      const num = String(idx + 1).padStart(2, '0');
      window.setTimeout(() => {
        triggerDownloadUrl(src, `${num}_${safeCap}.${ext}`);
      }, idx * 240);
      count += 1;
    });

    if (count === 0) {
      showToast('配置済みの挿絵画像が見つかりませんでした', 'info');
    } else {
      showToast(`配置順に連番付きで挿絵${count}枚をダウンロードします（01_〜）`, 'success');
    }
  };

  const coverEntry = layout.coverEntryKey ? entryByKey.get(layout.coverEntryKey) : undefined;
  const coverSrc = resolveVisualSrc(coverEntry);

  const isLight = previewPaper === 'note-light';

  // Compute sequential illustration numbers for badges
  const illustrationNumberByBlockId = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const blk of layout.blocks) {
      if (blk.enabled && blk.type === 'illustration') {
        n += 1;
        map.set(blk.id, n);
      }
    }
    return map;
  }, [layout.blocks]);

  return (
    <div className="h-full flex flex-col bg-[#0B111E] text-[#E6EDF7] overflow-hidden">
      {/* Compact Publish Studio Header Strip */}
      <div className="px-4 md:px-5 py-2.5 border-b border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setTopView('desk')}
            className="text-xs font-medium text-[#38BDF8] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>書斎デスク</span>
          </button>
          <span className="text-[#33435E]">·</span>
          <button
            type="button"
            onClick={() => setTopView('timeline')}
            className="text-xs font-medium text-[#CBD5E1] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Film className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>タイムライン</span>
          </button>
          <span className="text-[#33435E]">|</span>
          <div className="min-w-0">
            <h2 className="text-xs md:text-sm font-semibold text-[#F8FAFC] truncate">
              note 公開準備＆ファイナルプレビュー
            </h2>
          </div>
          {activeProject && (
            <span className="hidden xl:inline text-[11px] text-[#94A3B8] truncate max-w-xs">
              案件: {activeProject.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleRebuildFromTemplate}
            title="現在の原稿・前話あらすじ・書斎デスクの挿絵とMusicful曲から基本4構成へ自動組立"
            className="px-2.5 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>基本テンプレで自動組立</span>
          </button>

          <button
            type="button"
            onClick={handleSyncToManuscript}
            title="ここで並べ替え・編集した内容を執筆エディタの原稿へ反映します"
            className="px-2.5 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#10B981]" />
            <span>原稿へ反映</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyFullForNote()}
            className="px-3.5 py-1.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {copiedMode === 'full' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMode === 'full' ? 'コピーしました' : 'note用にそのままコピー'}</span>
          </button>
        </div>
      </div>

      {/* Hidden File Input for adding or replacing illustration images */}
      <input
        ref={fileUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void ingestImageIntoLayout(file, undefined, replaceTargetBlockIdRef.current);
          }
          replaceTargetBlockIdRef.current = null;
          e.target.value = '';
        }}
      />

      {/* Main 2-Pane Split: Left Drag-and-Paste Layout Editor | Right note Final Preview */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-y lg:divide-y-0 divide-[#243045] min-h-0 overflow-hidden">
        {/* LEFT PANE: Drag & Paste Layout Builder */}
        <section
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setFileDragActive(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setFileDragActive(false);
          }}
          onDrop={(e) => {
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              setFileDragActive(false);
              const imgFile = Array.from(e.dataTransfer.files).find((f) =>
                f.type.startsWith('image/')
              );
              if (imgFile) void ingestImageIntoLayout(imgFile);
            }
          }}
          className={`lg:col-span-5 flex flex-col min-h-0 overflow-hidden bg-[#0E1525] transition-colors ${
            fileDragActive ? 'ring-2 ring-inset ring-[#38BDF8] bg-[#0F1E33]' : ''
          }`}
        >
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Article Title & Cover Header Image */}
            <div className="bg-[#111827] border border-[#243045] rounded-lg p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#94A3B8]">
                  記事タイトル・見出し画像
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySimple('title', layout.title, 'タイトル')}
                  className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-1"
                >
                  {copiedMode === 'title' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedMode === 'title' ? 'コピー済' : 'タイトルコピー'}</span>
                </button>
              </div>
              <input
                type="text"
                value={layout.title}
                onChange={(e) => commitLayout((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="例: 【AI音楽×短編】作品タイトル 第○話"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm font-semibold text-[#F8FAFC] placeholder:text-[#475569]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-2 text-[#94A3B8] min-w-0 flex-1">
                  <span className="whitespace-nowrap">見出し画像:</span>
                  <select
                    value={layout.coverEntryKey || ''}
                    onChange={(e) =>
                      commitLayout((prev) => ({
                        ...prev,
                        coverEntryKey: e.target.value || undefined,
                      }))
                    }
                    className="flex-1 min-w-0 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1 text-xs text-[#E6EDF7]"
                  >
                    <option value="">なし（本文のみ）</option>
                    {visualDeskEntries.map((v) => (
                      <option key={v.id} value={v.key}>
                        {v.title} (@{v.key})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Draggable Desk Material Tray + Paste/Drop Hint */}
            <div className="bg-[#111827] border border-[#243045] rounded-lg p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]">
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>素材パレット（下のブロック間へドラッグ＆ドロップ / Ctrl+Vで画像貼付）</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    replaceTargetBlockIdRef.current = null;
                    fileUploadRef.current?.click();
                  }}
                  className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-1 whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>画像ファイル追加</span>
                </button>
              </div>

              {visualDeskEntries.length === 0 && audioDeskEntries.length === 0 ? (
                <p className="text-[11px] text-[#64748B]">
                  書斎デスクに挿絵やMusicful曲を追加するか、ここに画像を直接ドロップ・貼り付け（Ctrl+V）できます。
                </p>
              ) : (
                <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                  {visualDeskEntries.map((entry) => {
                    const src = resolveVisualSrc(entry);
                    return (
                      <div
                        key={entry.id}
                        draggable
                        onDragStart={(e) => {
                          const payload: DragPayload = { kind: 'desk-visual', entryKey: entry.key };
                          setDragState(payload);
                          e.dataTransfer.setData('application/x-lexis-publish', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDropTarget(null);
                        }}
                        className="w-32 shrink-0 rounded border border-[#243045] hover:border-[#EF4444]/70 bg-[#0B111E] overflow-hidden cursor-grab active:cursor-grabbing flex flex-col"
                      >
                        <div className="h-16 bg-[#090F1A] relative">
                          {src ? (
                            <img
                              src={src}
                              alt={entry.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover block pointer-events-none"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#64748B]">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                          <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-[#0B111E]/85 text-[9px] text-[#FCA5A5] border border-[#991B1B]/60">
                            挿絵
                          </span>
                        </div>
                        <div className="px-2 py-1 flex items-center justify-between gap-1">
                          <span title={entry.title} className="text-[10px] text-[#E6EDF7] truncate">
                            {entry.title}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              insertBlockAt({
                                id: createPublishBlockId('img'),
                                type: 'illustration',
                                enabled: true,
                                text: '',
                                entryKey: entry.key,
                                caption: entry.title,
                              })
                            }
                            title="末尾へ追加"
                            className="text-[10px] text-[#38BDF8] hover:text-[#7DD3FC] shrink-0"
                          >
                            +追加
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {audioDeskEntries.map((entry) => (
                    <div
                      key={entry.id}
                      draggable
                      onDragStart={(e) => {
                        const payload: DragPayload = { kind: 'desk-audio', entryKey: entry.key };
                        setDragState(payload);
                        e.dataTransfer.setData('application/x-lexis-publish', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => {
                        setDragState(null);
                        setDropTarget(null);
                      }}
                      className="w-40 shrink-0 rounded border border-[#243045] hover:border-[#F59E0B]/70 bg-[#0B111E] p-2 cursor-grab active:cursor-grabbing flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-[#FDE68A]">
                        <Music className="w-3 h-3 text-[#F59E0B] shrink-0" />
                        <span className="truncate font-medium">Musicful / BGM</span>
                      </div>
                      <div title={entry.title} className="text-[11px] text-[#F8FAFC] line-clamp-2 leading-snug">
                        {entry.title}
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#64748B] truncate">ドラッグ可</span>
                        <button
                          type="button"
                          onClick={() =>
                            insertBlockAt({
                              id: createPublishBlockId('music'),
                              type: 'musicful',
                              enabled: true,
                              heading: '★本話の一曲★',
                              linkLabel: entry.title,
                              introNote: entry.musicMood ? `※${entry.musicMood}` : '',
                              linkUrl: entry.externalUrl || '',
                              entryKey: entry.key,
                              text: (entry.transcript || entry.content || '').trim(),
                            })
                          }
                          className="text-[#FBBF24] hover:underline shrink-0"
                        >
                          +配置
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Draggable Block List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#94A3B8] px-0.5">
                <span className="font-semibold text-[#CBD5E1]">
                  公開レイアウト構成（ドラッグで上下並べ替え・クリックで編集）
                </span>
                <span className="tabular-nums">{layout.blocks.length}ブロック</span>
              </div>

              {layout.blocks.map((block, idx) => {
                const meta = BLOCK_META[block.type];
                const isExpanded =
                  expandedBlockIds[block.id] ??
                  (block.type === 'illustration' || block.type === 'hashtags' || layout.blocks.length <= 5);
                const isDropBefore = dropTarget?.index === idx && dropTarget.position === 'before';
                const isDropAfter = dropTarget?.index === idx && dropTarget.position === 'after';
                const isDraggingThis = dragState?.kind === 'block' && dragState.blockId === block.id;
                const matchedEntry = block.entryKey ? entryByKey.get(block.entryKey) : undefined;
                const imgSrc =
                  block.type === 'illustration'
                    ? resolveVisualSrc(matchedEntry, block.imageDataUrl)
                    : undefined;
                const illNum = illustrationNumberByBlockId.get(block.id);

                const storyParagraphs =
                  block.type === 'story'
                    ? block.text
                        .split(/\n{2,}/)
                        .map((p) => p.trim())
                        .filter(Boolean)
                    : [];

                return (
                  <div
                    key={block.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const mid = rect.top + rect.height / 2;
                      const pos: 'before' | 'after' = e.clientY < mid ? 'before' : 'after';
                      if (dropTarget?.index !== idx || dropTarget?.position !== pos) {
                        setDropTarget({ index: idx, position: pos });
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDropTarget((prev) => (prev?.index === idx ? null : prev));
                      }
                    }}
                    onDrop={(e) => {
                      const pos = dropTarget?.index === idx ? dropTarget.position : 'after';
                      handleDropOnIndex(idx, pos, e);
                    }}
                    className="relative"
                  >
                    {isDropBefore && (
                      <div className="h-1 bg-[#38BDF8] rounded-full mb-1.5 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                    )}

                    <div
                      draggable
                      onDragStart={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (
                          target &&
                          ['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(target.tagName)
                        ) {
                          e.preventDefault();
                          return;
                        }
                        const payload: DragPayload = { kind: 'block', blockId: block.id };
                        setDragState(payload);
                        e.dataTransfer.setData('application/x-lexis-publish', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDragState(null);
                        setDropTarget(null);
                      }}
                      className={`rounded-lg border border-[#243045] border-l-4 ${meta.border} bg-[#111827] transition-opacity ${
                        isDraggingThis ? 'opacity-40' : !block.enabled ? 'opacity-55' : 'opacity-100'
                      }`}
                    >
                      {/* Block Header Row */}
                      <div className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            title="ドラッグして並べ替え"
                            className="cursor-grab active:cursor-grabbing text-[#64748B] hover:text-[#CBD5E1] shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${meta.badgeBg}`}
                          >
                            {block.type === 'illustration' && illNum
                              ? `挿絵 #${illNum}`
                              : meta.label}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBlockIds((prev) => ({
                                ...prev,
                                [block.id]: !isExpanded,
                              }))
                            }
                            className="text-xs text-[#E6EDF7] hover:text-[#38BDF8] truncate text-left min-w-0"
                          >
                            {block.type === 'illustration'
                              ? block.caption || matchedEntry?.title || '（挿絵を選択）'
                              : block.type === 'musicful'
                                ? block.linkLabel || block.heading || 'Musicful 楽曲ブロック'
                                : block.type === 'hashtags'
                                  ? `${(block.hashtags ?? parseHashtagInput(block.text)).length}件のタグ`
                                  : block.heading?.trim() ||
                                    block.text.replace(/\s+/g, ' ').slice(0, 36) ||
                                    '（空のブロック）'}
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveBlock(idx, -1)}
                            title="上へ移動"
                            className="p-1 rounded hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === layout.blocks.length - 1}
                            onClick={() => moveBlock(idx, 1)}
                            title="下へ移動"
                            className="p-1 rounded hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateBlock(block.id, { enabled: !block.enabled })}
                            title={block.enabled ? 'プレビュー・コピーから一時除外' : '再表示する'}
                            className={`p-1 rounded hover:bg-[#182234] ${
                              block.enabled ? 'text-[#94A3B8] hover:text-[#F8FAFC]' : 'text-[#F59E0B]'
                            }`}
                          >
                            {block.enabled ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBlockIds((prev) => ({
                                ...prev,
                                [block.id]: !isExpanded,
                              }))
                            }
                            title={isExpanded ? 'たたむ' : '編集を開く'}
                            className="p-1 rounded hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC]"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeBlock(block.id)}
                            title="このブロックを削除"
                            className="p-1 rounded hover:bg-[#2A1519] text-[#64748B] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Inline Block Editor */}
                      {isExpanded && (
                        <div className="px-3 pb-3 pt-1.5 border-t border-[#1E293B] space-y-2.5 text-xs">
                          {block.type === 'recap' && (
                            <>
                              <input
                                type="text"
                                value={block.heading || ''}
                                onChange={(e) => updateBlock(block.id, { heading: e.target.value })}
                                placeholder="見出し（例: 【前回までのあらすじ】）"
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs font-semibold text-[#F8FAFC]"
                              />
                              <textarea
                                rows={3}
                                value={block.text}
                                onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                                placeholder="前回のあらすじを入力..."
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7] leading-relaxed"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={block.linkLabel || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, { linkLabel: e.target.value })
                                  }
                                  placeholder="前話リンク文言（例: 第2話『...』はこちら）"
                                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                                />
                                <input
                                  type="url"
                                  value={block.linkUrl || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, { linkUrl: e.target.value })
                                  }
                                  placeholder="前話のnote URL（https://note.com/...）"
                                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#CBD5E1] font-mono"
                                />
                              </div>
                            </>
                          )}

                          {(block.type === 'story' || block.type === 'note') && (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="text"
                                  value={block.heading || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, { heading: e.target.value })
                                  }
                                  placeholder={
                                    block.type === 'story'
                                      ? '章・小見出し（任意：例 第3話：大きなつづらと…）'
                                      : '見出し（任意）'
                                  }
                                  className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                                />
                                {block.type === 'story' && storyParagraphs.length >= 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSplittingBlockId((prev) =>
                                        prev === block.id ? null : block.id
                                      )
                                    }
                                    title="本文を好きな段落で2つに分け、その間に挿絵をドラッグ配置できます"
                                    className={`px-2 py-1.5 rounded border text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                                      splittingBlockId === block.id
                                        ? 'border-[#38BDF8] bg-[#0F2438] text-[#7DD3FC]'
                                        : 'border-[#243045] bg-[#0B111E] hover:bg-[#182234] text-[#CBD5E1]'
                                    }`}
                                  >
                                    <Scissors className="w-3 h-3 text-[#38BDF8]" />
                                    <span>段落で分割</span>
                                  </button>
                                )}
                              </div>

                              {splittingBlockId === block.id && storyParagraphs.length >= 2 && (
                                <div className="rounded border border-[#38BDF8]/50 bg-[#0B1829] p-2.5 space-y-1.5">
                                  <div className="text-[11px] font-medium text-[#7DD3FC]">
                                    どこで分割して挿絵を挟みますか？（クリックした段落の直後で2ブロックに分かれます）
                                  </div>
                                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                                    {storyParagraphs.slice(0, -1).map((para, pIdx) => (
                                      <button
                                        key={pIdx}
                                        type="button"
                                        onClick={() => {
                                          const pair = splitStoryBlockAtParagraph(block, pIdx);
                                          if (!pair) return;
                                          commitLayout((prev) => {
                                            const pos = prev.blocks.findIndex(
                                              (b) => b.id === block.id
                                            );
                                            if (pos < 0) return prev;
                                            const nextBlocks = [...prev.blocks];
                                            nextBlocks.splice(pos, 1, pair[0], pair[1]);
                                            return { ...prev, blocks: nextBlocks };
                                          });
                                          setSplittingBlockId(null);
                                          setExpandedBlockIds((prev) => ({
                                            ...prev,
                                            [pair[1].id]: true,
                                          }));
                                          showToast(
                                            '本編を2つに分割しました。間に挿絵をドラッグして配置できます',
                                            'success'
                                          );
                                        }}
                                        className="w-full text-left px-2 py-1 rounded bg-[#111827] hover:bg-[#182234] border border-[#243045] hover:border-[#38BDF8]/60 text-[11px] text-[#CBD5E1] truncate"
                                      >
                                        <span className="text-[#38BDF8] font-mono mr-1.5">
                                          段落{pIdx + 1}の後:
                                        </span>
                                        {para.replace(/\s+/g, ' ').slice(0, 64)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <textarea
                                rows={block.type === 'story' ? 6 : 2}
                                value={block.text}
                                onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                                placeholder={
                                  block.type === 'story'
                                    ? '本編の文章...'
                                    : '次回予告やあとがきメモ...'
                                }
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7] leading-relaxed"
                              />
                            </>
                          )}

                          {block.type === 'illustration' && (
                            <div className="space-y-2.5">
                              <div className="flex items-start gap-3">
                                <div className="w-28 h-20 rounded border border-[#243045] bg-[#090F1A] overflow-hidden shrink-0 relative">
                                  {imgSrc ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (matchedEntry) setPreviewVisualEntryId(matchedEntry.id);
                                      }}
                                      className="w-full h-full block cursor-zoom-in group"
                                    >
                                      <img
                                        src={imgSrc}
                                        alt={block.caption || ''}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                                        <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" />
                                      </span>
                                    </button>
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-[#64748B]">
                                      <ImageIcon className="w-5 h-5" />
                                    </div>
                                  )}
                                </div>

                                <div className="flex-1 min-w-0 space-y-2">
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={block.entryKey || ''}
                                      onChange={(e) => {
                                        const nextKey = e.target.value;
                                        const found = entryByKey.get(nextKey);
                                        updateBlock(block.id, {
                                          entryKey: nextKey || undefined,
                                          caption: found?.title || block.caption,
                                          imageDataUrl: undefined,
                                        });
                                      }}
                                      className="flex-1 min-w-0 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1.5 text-xs text-[#E6EDF7]"
                                    >
                                      <option value="">書斎デスクの挿絵を選択...</option>
                                      {visualDeskEntries.map((v) => (
                                        <option key={v.id} value={v.key}>
                                          {v.title} (@{v.key})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        replaceTargetBlockIdRef.current = block.id;
                                        fileUploadRef.current?.click();
                                      }}
                                      title="PCから画像ファイルを選択して差し替え"
                                      className="px-2 py-1.5 rounded border border-[#243045] bg-[#0B111E] hover:bg-[#182234] text-[#CBD5E1] flex items-center gap-1 whitespace-nowrap shrink-0"
                                    >
                                      <Upload className="w-3 h-3 text-[#38BDF8]" />
                                      <span>変更</span>
                                    </button>
                                  </div>

                                  <input
                                    type="text"
                                    value={block.caption || ''}
                                    onChange={(e) =>
                                      updateBlock(block.id, { caption: e.target.value })
                                    }
                                    placeholder="noteに表示するキャプション（例: 地獄の門番 大奥課長代理）"
                                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {block.type === 'musicful' && (
                            <div className="space-y-2">
                              {audioDeskEntries.length > 0 && (
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="text-[#94A3B8] whitespace-nowrap">
                                    デスク曲から読込:
                                  </span>
                                  <select
                                    value={block.entryKey || ''}
                                    onChange={(e) => {
                                      const found = entryByKey.get(e.target.value);
                                      if (!found) return;
                                      updateBlock(block.id, {
                                        entryKey: found.key,
                                        linkLabel: found.title,
                                        introNote: found.musicMood ? `※${found.musicMood}` : block.introNote,
                                        linkUrl: found.externalUrl || block.linkUrl,
                                        text: (found.transcript || found.content || '').trim(),
                                      });
                                    }}
                                    className="flex-1 min-w-0 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1 text-xs text-[#E6EDF7]"
                                  >
                                    <option value="">書斎デスクのMusicful曲を選択...</option>
                                    {audioDeskEntries.map((a) => (
                                      <option key={a.id} value={a.key}>
                                        {a.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={block.heading || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, { heading: e.target.value })
                                  }
                                  placeholder="見出し（例: ★本話の一曲★）"
                                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs font-semibold text-[#FDE68A]"
                                />
                                <input
                                  type="text"
                                  value={block.linkLabel || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, { linkLabel: e.target.value })
                                  }
                                  placeholder="曲名（例: The Sealed Chest in the Cellar）"
                                  className="bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                                />
                              </div>
                              <input
                                type="text"
                                value={block.introNote || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, { introNote: e.target.value })
                                }
                                placeholder="一言紹介コメント（例: ※禁断のつづらを開けたイヤミへの…）"
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                              />
                              <input
                                type="url"
                                value={block.linkUrl || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, { linkUrl: e.target.value })
                                }
                                placeholder="Musicful 楽曲URL（https://www.musicful.ai/song/...）"
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs font-mono text-[#7DD3FC]"
                              />
                              <textarea
                                rows={5}
                                value={block.text}
                                onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                                placeholder="歌詞・和訳テキスト..."
                                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7] leading-relaxed"
                              />
                            </div>
                          )}

                          {block.type === 'hashtags' && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {(block.hashtags ?? parseHashtagInput(block.text)).map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0D281E] border border-[#047857]/60 text-[11px] text-[#6EE7B7]"
                                  >
                                    <span>{tag}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextTags = (
                                          block.hashtags ?? parseHashtagInput(block.text)
                                        ).filter((t) => t !== tag);
                                        updateBlock(block.id, {
                                          hashtags: nextTags,
                                          text: nextTags.join(' '),
                                        });
                                      }}
                                      className="text-[#6EE7B7]/70 hover:text-white"
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={tagDraftByBlock[block.id] || ''}
                                  onChange={(e) =>
                                    setTagDraftByBlock((prev) => ({
                                      ...prev,
                                      [block.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ',') {
                                      e.preventDefault();
                                      const raw = (tagDraftByBlock[block.id] || '').trim();
                                      if (!raw) return;
                                      const existing =
                                        block.hashtags ?? parseHashtagInput(block.text);
                                      const added = parseHashtagInput(raw);
                                      const merged = Array.from(new Set([...existing, ...added]));
                                      updateBlock(block.id, {
                                        hashtags: merged,
                                        text: merged.join(' '),
                                      });
                                      setTagDraftByBlock((prev) => ({ ...prev, [block.id]: '' }));
                                    }
                                  }}
                                  placeholder="タグを追加（例: お仕事小説 コメディ → Enterで追加）"
                                  className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const raw = (tagDraftByBlock[block.id] || '').trim();
                                    if (!raw) return;
                                    const existing =
                                      block.hashtags ?? parseHashtagInput(block.text);
                                    const added = parseHashtagInput(raw)
                                      .map(normalizeHashtag)
                                      .filter(Boolean);
                                    const merged = Array.from(new Set([...existing, ...added]));
                                    updateBlock(block.id, {
                                      hashtags: merged,
                                      text: merged.join(' '),
                                    });
                                    setTagDraftByBlock((prev) => ({ ...prev, [block.id]: '' }));
                                  }}
                                  className="px-2.5 py-1.5 rounded bg-[#182234] hover:bg-[#243045] border border-[#33435E] text-xs text-[#F8FAFC] whitespace-nowrap"
                                >
                                  追加
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {isDropAfter && (
                      <div className="h-1 bg-[#38BDF8] rounded-full mt-1.5 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                    )}
                  </div>
                );
              })}

              {/* Add Block Bar */}
              <div className="pt-2 border-t border-[#1E293B]">
                <div className="text-[11px] text-[#94A3B8] mb-2">ブロックを追加:</div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { type: 'illustration', label: '+ 挿絵', icon: ImageIcon },
                      { type: 'story', label: '+ 本編パート', icon: FileText },
                      { type: 'recap', label: '+ 前回のあらすじ', icon: Sparkles },
                      { type: 'musicful', label: '+ Musicful曲＋歌詞', icon: Music },
                      { type: 'hashtags', label: '+ ハッシュタグ', icon: Hash },
                      { type: 'note', label: '+ 次回予告・メモ', icon: Plus },
                    ] as Array<{ type: NotePublishBlockType; label: string; icon: React.ComponentType<{ className?: string }> }>
                  ).map(({ type, label, icon: Icon }) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => insertBlockAt(createBlockByType(type))}
                      className="px-2.5 py-1 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] hover:border-[#38BDF8]/60 text-[11px] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1 transition-colors"
                    >
                      <Icon className="w-3 h-3 text-[#38BDF8]" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Authentic note.com Final Preview & Paste Ready Area */}
        <section className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden bg-[#0B111E]">
          {/* Preview Controls & Copy Bar */}
          <div className="px-4 py-2.5 border-b border-[#243045] bg-[#111827] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="inline-flex rounded border border-[#243045] bg-[#0B111E] p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewPaper('note-light')}
                  className={`px-2 py-1 text-[11px] rounded flex items-center gap-1 ${
                    isLight
                      ? 'bg-[#182234] text-[#F8FAFC] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                  }`}
                >
                  <Sun className="w-3 h-3 text-[#FBBF24]" />
                  <span>note白表示</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPaper('dark')}
                  className={`px-2 py-1 text-[11px] rounded flex items-center gap-1 ${
                    !isLight
                      ? 'bg-[#182234] text-[#F8FAFC] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                  }`}
                >
                  <Moon className="w-3 h-3 text-[#38BDF8]" />
                  <span>ダーク</span>
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={layout.includeImageGuidesInCopy}
                  onChange={(e) =>
                    commitLayout((prev) => ({
                      ...prev,
                      includeImageGuidesInCopy: e.target.checked,
                    }))
                  }
                  className="rounded border-[#33435E] bg-[#0B111E] accent-[#38BDF8]"
                />
                <span>コピー時に挿絵位置ガイドを含める</span>
              </label>

              <span className="text-[11px] text-[#94A3B8] tabular-nums">
                約{serialized.charCount.toLocaleString()}文字 · 挿絵{serialized.illustrationCount}枚
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() =>
                  void handleCopySimple('tags', serialized.hashtagsLine, 'ハッシュタグ')
                }
                disabled={!serialized.hashtagsLine}
                className="px-2.5 py-1 rounded border border-[#243045] bg-[#0B111E] hover:bg-[#182234] disabled:opacity-40 text-[11px] text-[#CBD5E1] flex items-center gap-1"
              >
                {copiedMode === 'tags' ? (
                  <Check className="w-3 h-3 text-[#34D399]" />
                ) : (
                  <Hash className="w-3 h-3 text-[#34D399]" />
                )}
                <span>{copiedMode === 'tags' ? 'コピー済' : 'タグのみコピー'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadOrderedIllustrations}
                disabled={serialized.illustrationCount === 0}
                className="px-2.5 py-1 rounded border border-[#243045] bg-[#0B111E] hover:bg-[#182234] disabled:opacity-40 text-[11px] text-[#CBD5E1] flex items-center gap-1"
              >
                <Download className="w-3 h-3 text-[#F87171]" />
                <span>挿絵を順番にDL</span>
              </button>
            </div>
          </div>

          {/* Scrollable Final Preview Stage */}
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-5">
            {/* Authentic note Article Paper */}
            <article
              className={`max-w-[680px] mx-auto rounded-xl border shadow-xl overflow-hidden select-text ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#222222]'
                  : 'bg-[#111827] border-[#243045] text-[#E6EDF7]'
              }`}
            >
              {/* Optional Cover Image */}
              {coverSrc && (
                <div className={isLight ? 'bg-[#F8FAFC] border-b border-[#E2E8F0]' : 'bg-[#090F1A] border-b border-[#1E293B]'}>
                  <img
                    src={coverSrc}
                    alt={layout.title || '見出し画像'}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[340px] object-cover block"
                  />
                </div>
              )}

              <div className="px-6 sm:px-10 py-8 space-y-6">
                {/* Article Header */}
                <header className="space-y-2">
                  {activeProject?.seriesName && (
                    <div
                      className={`text-xs font-medium ${
                        isLight ? 'text-[#0284C7]' : 'text-[#38BDF8]'
                      }`}
                    >
                      {activeProject.seriesName}
                      {activeProject.episodeNumber != null
                        ? ` · 第${activeProject.episodeNumber}話`
                        : ''}
                    </div>
                  )}
                  <h1
                    className={`text-2xl sm:text-[26px] font-bold leading-snug tracking-tight ${
                      isLight ? 'text-[#111827]' : 'text-[#F8FAFC]'
                    }`}
                  >
                    {layout.title || '（タイトル未設定）'}
                  </h1>
                </header>

                {/* Live Rendered Blocks */}
                <div className="space-y-6">
                  {layout.blocks
                    .filter((b) => b.enabled)
                    .map((block) => {
                      if (block.type === 'recap') {
                        const hasContent =
                          block.text.trim() || (block.linkUrl && isSafeHttpUrl(block.linkUrl));
                        if (!hasContent) return null;
                        return (
                          <section
                            key={block.id}
                            className={`rounded-lg px-4 py-3.5 space-y-2.5 text-[14.5px] leading-[1.85] ${
                              isLight
                                ? 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155]'
                                : 'bg-[#0B111E] border border-[#243045] text-[#CBD5E1]'
                            }`}
                          >
                            {block.heading?.trim() && (
                              <p
                                className={`font-bold ${
                                  isLight ? 'text-[#0F172A]' : 'text-[#F8FAFC]'
                                }`}
                              >
                                {block.heading.trim()}
                              </p>
                            )}
                            {block.text
                              .split(/\n{2,}/)
                              .filter((p) => p.trim())
                              .map((para, i) => (
                                <p key={i} className="whitespace-pre-wrap">
                                  {para.trim()}
                                </p>
                              ))}
                            {block.linkUrl && isSafeHttpUrl(block.linkUrl) && (
                              <p className="pt-0.5">
                                👉{' '}
                                <a
                                  href={block.linkUrl.trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`font-semibold underline underline-offset-2 ${
                                    isLight
                                      ? 'text-[#0284C7] hover:text-[#0369A1]'
                                      : 'text-[#38BDF8] hover:text-[#7DD3FC]'
                                  }`}
                                >
                                  {block.linkLabel?.trim() || block.linkUrl.trim()}
                                </a>
                              </p>
                            )}
                          </section>
                        );
                      }

                      if (block.type === 'story' || block.type === 'note') {
                        if (!block.heading?.trim() && !block.text.trim()) return null;
                        return (
                          <section
                            key={block.id}
                            className="space-y-4 text-[15.5px] leading-[1.95] tracking-[0.01em]"
                          >
                            {block.heading?.trim() && (
                              <h2
                                className={`text-lg font-bold pt-1 ${
                                  isLight ? 'text-[#0F172A]' : 'text-[#F8FAFC]'
                                }`}
                              >
                                {block.heading.trim()}
                              </h2>
                            )}
                            {block.text
                              .split(/\n{2,}/)
                              .filter((p) => p.trim())
                              .map((para, i) => {
                                const trimmed = para.trim();
                                if (/^---+$/.test(trimmed)) {
                                  return (
                                    <hr
                                      key={i}
                                      className={
                                        isLight ? 'border-[#E2E8F0] my-4' : 'border-[#243045] my-4'
                                      }
                                    />
                                  );
                                }
                                if (/^#{2,3}\s+/.test(trimmed)) {
                                  return (
                                    <h3
                                      key={i}
                                      className={`text-base font-bold pt-1 ${
                                        isLight ? 'text-[#0F172A]' : 'text-[#F8FAFC]'
                                      }`}
                                    >
                                      {trimmed.replace(/^#{2,3}\s+/, '')}
                                    </h3>
                                  );
                                }
                                return (
                                  <p key={i} className="whitespace-pre-wrap">
                                    {trimmed}
                                  </p>
                                );
                              })}
                          </section>
                        );
                      }

                      if (block.type === 'illustration') {
                        const matched = block.entryKey ? entryByKey.get(block.entryKey) : undefined;
                        const src = resolveVisualSrc(matched, block.imageDataUrl);
                        const num = illustrationNumberByBlockId.get(block.id);
                        return (
                          <figure key={block.id} className="my-2 space-y-2">
                            <div
                              className={`relative rounded-lg overflow-hidden border group ${
                                isLight
                                  ? 'border-[#E2E8F0] bg-[#F8FAFC]'
                                  : 'border-[#243045] bg-[#090F1A]'
                              }`}
                            >
                              {src ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (matched) setPreviewVisualEntryId(matched.id);
                                  }}
                                  className="w-full block cursor-zoom-in focus:outline-none"
                                >
                                  <img
                                    src={src}
                                    alt={block.caption || matched?.title || '挿絵'}
                                    referrerPolicy="no-referrer"
                                    className="w-full max-h-[420px] object-contain mx-auto block"
                                  />
                                </button>
                              ) : (
                                <div className="py-12 text-center text-xs text-[#64748B]">
                                  挿絵が未選択です（左パネルから画像を選択・ドロップしてください）
                                </div>
                              )}
                              {num && (
                                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#0B111E]/80 text-[10px] font-semibold text-[#F8FAFC]">
                                  挿絵 #{num}
                                </span>
                              )}
                              {src && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isSvg = src.startsWith('data:image/svg+xml');
                                    const ext = isSvg ? 'svg' : 'png';
                                    triggerDownloadUrl(
                                      src,
                                      `${String(num || 1).padStart(2, '0')}_${(block.caption || 'illustration').replace(/\s+/g, '_').slice(0, 24)}.${ext}`
                                    );
                                  }}
                                  className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-[#0B111E]/85 hover:bg-[#0B111E] text-[11px] text-[#E6EDF7] opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity"
                                >
                                  <Download className="w-3 h-3 text-[#38BDF8]" />
                                  <span>保存</span>
                                </button>
                              )}
                            </div>
                            {block.caption?.trim() && (
                              <figcaption
                                className={`text-center text-xs ${
                                  isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
                                }`}
                              >
                                {block.caption.trim()}
                              </figcaption>
                            )}
                          </figure>
                        );
                      }

                      if (block.type === 'musicful') {
                        const hasAny =
                          block.linkLabel?.trim() ||
                          block.linkUrl?.trim() ||
                          block.text.trim();
                        if (!hasAny) return null;
                        const safeUrl =
                          block.linkUrl && isSafeHttpUrl(block.linkUrl)
                            ? block.linkUrl.trim()
                            : '';
                        let hostLabel = 'www.musicful.ai';
                        if (safeUrl) {
                          try {
                            hostLabel = new URL(safeUrl).hostname;
                          } catch {
                            // keep default
                          }
                        }

                        return (
                          <section
                            key={block.id}
                            className={`pt-4 border-t space-y-4 ${
                              isLight ? 'border-[#E2E8F0]' : 'border-[#1E293B]'
                            }`}
                          >
                            <div className="space-y-1 text-[14.5px] leading-relaxed">
                              {block.heading?.trim() && (
                                <p
                                  className={`font-bold ${
                                    isLight ? 'text-[#0F172A]' : 'text-[#FDE68A]'
                                  }`}
                                >
                                  {block.heading.trim()}
                                </p>
                              )}
                              {block.linkLabel?.trim() && (
                                <p className="font-semibold">{block.linkLabel.trim()}</p>
                              )}
                              {block.introNote?.trim() && (
                                <p
                                  className={
                                    isLight ? 'text-[#475569] text-sm' : 'text-[#CBD5E1] text-sm'
                                  }
                                >
                                  {block.introNote.trim()}
                                </p>
                              )}
                            </div>

                            {/* Authentic note.com-style Musicful Link Embed Card */}
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`flex items-stretch justify-between rounded-lg border overflow-hidden transition-colors group ${
                                  isLight
                                    ? 'border-[#CBD5E1] hover:border-[#0284C7] bg-[#FFFFFF]'
                                    : 'border-[#243045] hover:border-[#38BDF8] bg-[#0B111E]'
                                }`}
                              >
                                <div className="p-4 min-w-0 flex-1 space-y-1">
                                  <div
                                    className={`text-sm font-bold truncate ${
                                      isLight
                                        ? 'text-[#0F172A] group-hover:text-[#0284C7]'
                                        : 'text-[#F8FAFC] group-hover:text-[#38BDF8]'
                                    }`}
                                  >
                                    {block.linkLabel?.trim() || 'Musicful 楽曲ページ'}
                                  </div>
                                  <div
                                    className={`text-xs truncate ${
                                      isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'
                                    }`}
                                  >
                                    note貼り付け時に自動で埋め込みカード展開されます
                                  </div>
                                  <div className="text-[11px] font-mono text-[#64748B] flex items-center gap-1 truncate pt-1">
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{hostLabel}</span>
                                  </div>
                                </div>
                                <div
                                  className={`w-24 sm:w-28 shrink-0 flex flex-col items-center justify-center gap-1 ${
                                    isLight
                                      ? 'bg-[#FEF3C7] text-[#B45309]'
                                      : 'bg-[#2B1F0E] text-[#FBBF24]'
                                  }`}
                                >
                                  <Music className="w-6 h-6" />
                                  <span className="text-[10px] font-semibold">Musicful</span>
                                </div>
                              </a>
                            )}

                            {/* Lyrics */}
                            {block.text.trim() && (
                              <div
                                className={`space-y-3 text-[14px] leading-[1.85] ${
                                  isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'
                                }`}
                              >
                                {block.text
                                  .split(/\n{2,}/)
                                  .filter((p) => p.trim())
                                  .map((stanza, i) => (
                                    <p key={i} className="whitespace-pre-wrap">
                                      {stanza.trim()}
                                    </p>
                                  ))}
                              </div>
                            )}
                          </section>
                        );
                      }

                      if (block.type === 'hashtags') {
                        const tags = (
                          block.hashtags && block.hashtags.length > 0
                            ? block.hashtags
                            : parseHashtagInput(block.text)
                        )
                          .map(normalizeHashtag)
                          .filter(Boolean);
                        if (tags.length === 0) return null;
                        return (
                          <footer
                            key={block.id}
                            className={`pt-4 border-t flex flex-wrap gap-x-2.5 gap-y-1.5 text-sm ${
                              isLight
                                ? 'border-[#E2E8F0] text-[#0284C7]'
                                : 'border-[#1E293B] text-[#38BDF8]'
                            }`}
                          >
                            {tags.map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                          </footer>
                        );
                      }

                      return null;
                    })}
                </div>
              </div>
            </article>

            {/* Collapsible Raw Paste Text Verification Box */}
            <div className="max-w-[680px] mx-auto bg-[#111827] border border-[#243045] rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRawCopyDrawer((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs text-[#CBD5E1] hover:text-[#F8FAFC]"
              >
                <span>note貼り付け用プレーンテキストを確認・手動選択</span>
                {showRawCopyDrawer ? (
                  <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
                )}
              </button>
              {showRawCopyDrawer && (
                <div className="px-4 pb-4 border-t border-[#1E293B] pt-3">
                  <textarea
                    readOnly
                    rows={12}
                    value={serialized.plainText}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full bg-[#0B111E] border border-[#243045] rounded p-3 text-xs font-mono text-[#CBD5E1] leading-relaxed"
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
