import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  Film,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Maximize2,
  Music,
  PanelLeft,
  PanelRight,
  PenLine,
  PlusCircle,
  Share2,
  Sparkles,
  Undo2,
  Wand2,
  ZoomIn,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callComposeManuscriptApi,
  entriesToContextPayload,
  extractMediaAttachments,
  toProjectBiblePayload,
} from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import type { DeskSplitMode, DictionaryEntry, ManuscriptFormat } from '../../types/lexis';
import { MarkdownView } from '../MarkdownView';
import { EmotionGaugePanel } from './EmotionGaugePanel';

type StudioTab = 'edit' | 'preview';

interface ParsedBlock {
  type: 'markdown' | 'image' | 'embedUrl';
  content: string;
  caption?: string;
  key?: string;
  url?: string;
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(@([a-z0-9-]+)\)\s*$/;
const STANDALONE_URL_RE = /^(https?:\/\/[^\s]+)\s*$/;

function parseManuscriptBlocks(body: string): ParsedBlock[] {
  const lines = body.split('\n');
  const blocks: ParsedBlock[] = [];
  let mdBuffer: string[] = [];

  const flushMd = () => {
    const joined = mdBuffer.join('\n').trim();
    if (joined) {
      blocks.push({ type: 'markdown', content: joined });
    }
    mdBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const imgMatch = trimmed.match(IMAGE_LINE_RE);
    if (imgMatch) {
      flushMd();
      blocks.push({
        type: 'image',
        content: line,
        caption: imgMatch[1] || '',
        key: imgMatch[2],
      });
      continue;
    }

    const urlMatch = trimmed.match(STANDALONE_URL_RE);
    if (urlMatch) {
      flushMd();
      blocks.push({
        type: 'embedUrl',
        content: line,
        url: urlMatch[1],
      });
      continue;
    }

    mdBuffer.push(line);
  }
  flushMd();
  return blocks;
}

const QUICK_REVISIONS = [
  '導入を叙情的に整える',
  '前話・関連作の伏線を自然に強調',
  'BGMの歌詞を心地よく織り込む',
  'note読者向けに読みやすく推敲',
];

export function ManuscriptStudio() {
  const {
    activeProject,
    activeLinkedStoriesPayload,
    entries,
    deskEntries,
    attachedEntries,
    imageAssets,
    currentManuscript,
    updateCurrentManuscript,
    applyGeminiManuscript,
    undoManuscript,
    insertSnippetToManuscript,
    registerManuscriptInserter,
    openHandoffModal,
    consumePendingChatPrompt,
    pendingChatPrompt,
    deskSplitMode,
    setDeskSplitMode,
    exitFocusMode,
    setPreviewVisualEntryId,
    setIllustrationDraftModalOpen,
    setTopView,
    showToast,
  } = useLexis();

  const [tab, setTab] = useState<StudioTab>('edit');
  const [instruction, setInstruction] = useState('');
  const [composing, setComposing] = useState<'draft' | 'revise' | null>(null);
  const [copiedNote, setCopiedNote] = useState(false);
  const [compactChrome, setCompactChrome] = useState<boolean>(deskSplitMode === 'focus');
  const [visualStripOpen, setVisualStripOpen] = useState(true);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const latestBodyRef = useRef(currentManuscript.body);
  latestBodyRef.current = currentManuscript.body;

  // Automatically collapse vertical chrome when entering focus mode and restore when leaving
  useEffect(() => {
    setCompactChrome(deskSplitMode === 'focus');
  }, [deskSplitMode]);

  // Allow Esc (when no dialog is open and focus is outside editable fields) to exit focus mode
  useEffect(() => {
    if (deskSplitMode !== 'focus') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"]')) return;

      const target = (event.target ?? document.activeElement) as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      event.preventDefault();
      exitFocusMode();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deskSplitMode, exitFocusMode]);

  // Register cursor-aware snippet inserter when the editor tab is active
  useEffect(() => {
    if (tab !== 'edit') {
      registerManuscriptInserter(null);
      return;
    }

    const inserter = (snippet: string): boolean => {
      const el = textareaRef.current;
      const body = latestBodyRef.current;
      const sel = selectionRef.current;
      const start =
        sel !== null
          ? Math.min(sel.start, body.length)
          : el
            ? Math.min(el.selectionStart ?? body.length, body.length)
            : body.length;
      const end =
        sel !== null
          ? Math.min(sel.end, body.length)
          : el
            ? Math.min(el.selectionEnd ?? body.length, body.length)
            : body.length;

      const before = body.slice(0, start);
      const after = body.slice(end);
      const leadPad = before.length === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const trailPad = after.length === 0 ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';

      const cleanSnippet = snippet.trim();
      const nextBody = `${before}${leadPad}${cleanSnippet}${trailPad}${after}`;
      const nextCaret = before.length + leadPad.length + cleanSnippet.length;

      updateCurrentManuscript({
        previousBody: body,
        body: nextBody,
      });

      selectionRef.current = { start: nextCaret, end: nextCaret };
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCaret, nextCaret);
        }
      });
      return true;
    };

    registerManuscriptInserter(inserter);
    return () => registerManuscriptInserter(null);
  }, [tab, registerManuscriptInserter, updateCurrentManuscript]);

  // Consume prompt if user launched one from External AI Prompt Hub
  useEffect(() => {
    if (!pendingChatPrompt) return;
    const p = consumePendingChatPrompt();
    if (p) setInstruction(p);
  }, [pendingChatPrompt, consumePendingChatPrompt]);

  const entryByKey = useMemo(() => {
    const map = new Map<string, DictionaryEntry>();
    for (const e of entries) {
      map.set(e.key, e);
    }
    return map;
  }, [entries]);

  const entryByUrl = useMemo(() => {
    const map = new Map<string, DictionaryEntry>();
    for (const e of entries) {
      const normalized = e.externalUrl?.trim();
      if (normalized) {
        map.set(normalized, e);
      }
    }
    return map;
  }, [entries]);

  const effectiveMaterials = useMemo(
    () => (attachedEntries.length > 0 ? attachedEntries : deskEntries),
    [attachedEntries, deskEntries]
  );

  // Collect illustrations for inline editor preview strip (placed in body first, then other desk illustrations)
  const studioVisuals = useMemo(() => {
    const items: Array<{ entry: DictionaryEntry; imgSrc: string; placed: boolean }> = [];
    const seen = new Set<string>();

    const resolveSrc = (entry: DictionaryEntry): string | undefined => {
      const assetId = entry.mediaAssetId || entry.imageAssetId;
      const dataUrl = assetId ? imageAssets[assetId] : undefined;
      if (dataUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId)) {
        return dataUrl;
      }
      if (entry.svgMarkup) {
        return svgToDataUrl(entry.svgMarkup);
      }
      return undefined;
    };

    // 1. Illustrations already referenced in current manuscript body (in order of appearance)
    const refMatches = currentManuscript.body.matchAll(/!\[[^\]]*\]\(@([a-z0-9-]+)\)/g);
    for (const match of refMatches) {
      const refEntry = entryByKey.get(match[1]);
      if (!refEntry || seen.has(refEntry.id)) continue;
      const imgSrc = resolveSrc(refEntry);
      if (imgSrc) {
        seen.add(refEntry.id);
        items.push({ entry: refEntry, imgSrc, placed: true });
      }
    }

    // 2. Remaining visual entries on the current desk
    for (const entry of deskEntries) {
      if (seen.has(entry.id)) continue;
      const imgSrc = resolveSrc(entry);
      if (imgSrc) {
        seen.add(entry.id);
        items.push({ entry, imgSrc, placed: false });
      }
    }

    return items;
  }, [currentManuscript.body, deskEntries, entryByKey, imageAssets]);

  const placedVisualCount = useMemo(
    () => studioVisuals.filter((v) => v.placed).length,
    [studioVisuals]
  );

  const previewBlocks = useMemo(
    () => parseManuscriptBlocks(currentManuscript.body),
    [currentManuscript.body]
  );

  const charCount = currentManuscript.body.replace(/\s+/g, '').length;

  const handleCompose = async (mode: 'draft' | 'revise', customInstruction?: string) => {
    if (composing) return;
    if (effectiveMaterials.length === 0 && activeLinkedStoriesPayload.length === 0 && !currentManuscript.body.trim()) {
      showToast('左の書斎デスクへ素材を追加するか、原稿を入力してから実行してください', 'error');
      return;
    }

    setComposing(mode);
    try {
      const res = await callComposeManuscriptApi({
        mode,
        format: currentManuscript.format,
        title: currentManuscript.title,
        currentBody: currentManuscript.body,
        instruction: (customInstruction ?? instruction).trim() || undefined,
        dictionaryContext: entriesToContextPayload(effectiveMaterials),
        mediaAttachments: extractMediaAttachments(effectiveMaterials, imageAssets),
        projectBible: toProjectBiblePayload(activeProject),
        relatedProjects: activeLinkedStoriesPayload,
      });

      applyGeminiManuscript(res.title, res.body, res.editorNote);
      if (!customInstruction) {
        setInstruction('');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gemini統合執筆に失敗しました', 'error');
    } finally {
      setComposing(null);
    }
  };

  const handleCopyForNote = async () => {
    const rawLines = currentManuscript.body.split('\n');
    const outLines: string[] = [];

    for (let i = 0; i < rawLines.length; i += 1) {
      const line = rawLines[i];
      const trimmed = line.trim();
      const imgMatch = trimmed.match(IMAGE_LINE_RE);
      if (imgMatch) {
        const caption = imgMatch[1];
        const key = imgMatch[2];
        const entry = entryByKey.get(key);
        const fileHint = entry?.fileName || `${key}.png`;
        outLines.push(`[ここに挿絵を挿入: ${fileHint} / ${caption || entry?.title || key}]`);
        continue;
      }

      const urlMatch = trimmed.match(STANDALONE_URL_RE);
      if (urlMatch) {
        // Ensure blank line before and after standalone URL so note.com converts it into a rich embed card
        if (outLines.length > 0 && outLines[outLines.length - 1].trim() !== '') {
          outLines.push('');
        }
        outLines.push(urlMatch[1]);
        const nextLine = rawLines[i + 1];
        if (nextLine !== undefined && nextLine.trim() !== '') {
          outLines.push('');
        }
        continue;
      }

      outLines.push(line);
    }

    const convertedBody = outLines.join('\n').replace(/\n{3,}/g, '\n\n');

    const fullText = [currentManuscript.title ? `# ${currentManuscript.title}` : '', convertedBody]
      .filter(Boolean)
      .join('\n\n');

    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedNote(true);
      showToast('note貼り付け用の完成原稿（挿絵位置・BGM表記付き）をコピーしました', 'success');
      window.setTimeout(() => setCopiedNote(false), 2200);
    } catch {
      showToast('クリップボードへのコピーに失敗しました', 'error');
    }
  };

  const handleDownloadMarkdown = () => {
    const fullText = `# ${currentManuscript.title || '無題の記事'}\n\n${currentManuscript.body}\n`;
    const blob = new Blob([fullText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(currentManuscript.title || 'manuscript').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 40)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('原稿（.md）を保存しました', 'success');
  };

  const handleDownloadReferencedAssets = () => {
    const referencedKeys = new Set<string>();
    for (const block of previewBlocks) {
      if (block.type === 'image' && block.key) referencedKeys.add(block.key);
    }
    const candidates =
      referencedKeys.size > 0
        ? Array.from(referencedKeys)
            .map((k) => entryByKey.get(k))
            .filter((e): e is DictionaryEntry => Boolean(e))
        : effectiveMaterials;

    let downloaded = 0;
    for (const item of candidates) {
      const assetId = item.mediaAssetId || item.imageAssetId;
      const dataUrl = assetId ? imageAssets[assetId] : undefined;
      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = item.fileName || `${item.key}.${item.mediaMimeType?.split('/')[1] || 'png'}`;
        a.click();
        downloaded += 1;
      } else if (item.svgMarkup) {
        const blob = new Blob([item.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${item.key}.svg`;
        a.click();
        URL.revokeObjectURL(url);
        downloaded += 1;
      }
    }

    if (downloaded === 0) {
      showToast('ダウンロード可能な画像・音声ファイルが見つかりませんでした', 'info');
    } else {
      showToast(`${downloaded}件の使用素材をダウンロードしました`, 'success');
    }
  };

  return (
    <section className="flex flex-col h-full min-w-0 bg-[#0E1525]" aria-label="統合執筆スタジオ">
      {/* Studio Top Toolbar */}
      <div
        className={`px-4 border-b border-[#243045] bg-[#0F172A] shrink-0 ${
          compactChrome ? 'py-2' : 'py-3 space-y-2.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {deskSplitMode === 'focus' && (
              <button
                type="button"
                onClick={exitFocusMode}
                title="書斎デスクの分割表示へ戻す（入力欄外でEsc）"
                className="px-2.5 py-1 text-xs font-medium rounded border border-[#38BDF8]/60 bg-[#182234] hover:bg-[#243045] text-[#38BDF8] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <PanelLeft className="w-3.5 h-3.5" />
                <span>書斎デスクを表示</span>
              </button>
            )}

            <div className="inline-flex rounded border border-[#243045] bg-[#0B111E] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setTab('edit')}
                className={`px-2.5 py-1 text-xs rounded flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  tab === 'edit'
                    ? 'bg-[#182234] text-[#F8FAFC] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                }`}
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>執筆エディタ</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`px-2.5 py-1 text-xs rounded flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  tab === 'preview'
                    ? 'bg-[#182234] text-[#F8FAFC] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>noteプレビュー</span>
              </button>
              <button
                type="button"
                onClick={() => setTopView('timeline')}
                title="動画編集ソフト風の横軸タイムラインで本編・挿絵・BGM・伏線のタイミングを編集"
                className="px-2.5 py-1 text-xs rounded flex items-center gap-1.5 whitespace-nowrap text-[#CBD5E1] hover:text-[#F8FAFC] hover:bg-[#182234] font-medium transition-colors"
              >
                <Film className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>タイムライン</span>
              </button>
              <button
                type="button"
                onClick={() => setTopView('publish')}
                title="①あらすじ・②本編・③Musicful・④タグ＋挿絵をドラッグ並べ替えしてファイナルプレビュー"
                className="px-2.5 py-1 text-xs rounded flex items-center gap-1.5 whitespace-nowrap text-[#38BDF8] hover:bg-[#182234] font-medium transition-colors"
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>公開準備</span>
              </button>
            </div>

            <select
              value={currentManuscript.format}
              onChange={(e) =>
                updateCurrentManuscript({ format: e.target.value as ManuscriptFormat })
              }
              aria-label="出力フォーマット"
              className="bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1 text-xs text-[#CBD5E1]"
            >
              <option value="note">note記事</option>
              <option value="story">物語・小説</option>
              <option value="report">企画・レポート</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* 3-Stage Split Width & Focus Mode Switcher */}
            <div
              role="group"
              aria-label="執筆エリアの幅切替"
              className="inline-flex rounded border border-[#243045] bg-[#0B111E] p-0.5 shrink-0"
            >
              {(
                [
                  {
                    id: 'balanced' as DeskSplitMode,
                    label: '標準',
                    title: '左右50:50の標準分割表示',
                    icon: Columns2,
                  },
                  {
                    id: 'writer-wide' as DeskSplitMode,
                    label: '広め',
                    title: '左デスク35%・右執筆スタジオ65%の広め表示',
                    icon: PanelRight,
                  },
                  {
                    id: 'focus' as DeskSplitMode,
                    label: '集中',
                    title: '書斎デスクを隠して執筆画面を最大化（集中執筆モード）',
                    icon: Maximize2,
                  },
                ] as const
              ).map(({ id, label, title, icon: Icon }) => {
                const active = deskSplitMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDeskSplitMode(id)}
                    aria-pressed={active}
                    title={title}
                    className={`px-2 py-1 text-[11px] rounded flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#182234] text-[#38BDF8] font-semibold'
                        : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Vertical Chrome Toggle */}
            <button
              type="button"
              onClick={() => setCompactChrome((v) => !v)}
              aria-expanded={!compactChrome}
              title={
                compactChrome
                  ? 'AI統合執筆・感情ゲージ・出力バーを再表示する'
                  : '上下の補助バーをたたんで本文エリアを縦に広げる'
              }
              className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                compactChrome
                  ? 'bg-[#182234] border-[#38BDF8]/60 text-[#38BDF8]'
                  : 'bg-[#111827] hover:bg-[#182234] border-[#243045] text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              {compactChrome ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
              <span>{compactChrome ? 'AI・出力表示' : '補助バーをたたむ'}</span>
            </button>

            <span className="text-[#94A3B8] tabular-nums whitespace-nowrap">
              {charCount.toLocaleString()}文字
            </span>
            {currentManuscript.previousBody !== undefined && (
              <button
                type="button"
                onClick={undoManuscript}
                className="text-[#CBD5E1] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>直前に戻す</span>
              </button>
            )}
          </div>
        </div>

        {/* Primary Gemini Unified Synthesis Bar */}
        {!compactChrome && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B111E] border border-[#243045] rounded px-3 py-2">
            <div className="text-[11px] text-[#94A3B8] min-w-0">
              <span className="text-[#E6EDF7] font-medium">Gemini 統合執筆</span>
              <span className="mx-1.5">·</span>
              <span className="tabular-nums">
                デスク素材 {effectiveMaterials.length}件
              </span>
              {activeLinkedStoriesPayload.length > 0 && (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="text-[#38BDF8] tabular-nums">
                    前話・関連作 {activeLinkedStoriesPayload.length}件の流れを引き継ぎ中
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={Boolean(composing)}
              onClick={() => void handleCompose('draft')}
              className="px-3.5 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-50 text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {composing === 'draft' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {composing === 'draft' ? 'Geminiが統合執筆中…' : '全素材＋流れから統合ドラフト作成'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Persistent Reader Emotion Forecast Mini Gauge + Expandable Diagnostics */}
      {!compactChrome && <EmotionGaugePanel />}

      {/* Main Writing Editor or note Preview Canvas */}
      <div
        className={`flex-1 overflow-y-auto ${
          deskSplitMode === 'focus' ? 'px-6 py-5' : 'px-5 py-4'
        }`}
      >
        {tab === 'edit' ? (
          <div className="h-full flex flex-col gap-3 max-w-3xl mx-auto">
            <input
              type="text"
              value={currentManuscript.title}
              onChange={(e) => updateCurrentManuscript({ title: e.target.value })}
              placeholder="記事・作品のタイトルを入力..."
              className="w-full bg-transparent border-b border-[#243045] focus:border-[#38BDF8] focus:outline-none pb-2 text-lg font-semibold text-[#F8FAFC] placeholder:text-[#475569]"
            />

            {/* Inline Illustration Preview Strip + 3-Draft Generator Trigger */}
            {studioVisuals.length > 0 ? (
              <div className="bg-[#0B111E] border border-[#243045] rounded-lg px-3 py-2 space-y-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 text-[#CBD5E1] min-w-0">
                    <ImageIcon className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                    <span className="font-medium text-[#F8FAFC] whitespace-nowrap">挿絵プレビュー</span>
                    <span className="text-[#94A3B8] tabular-nums whitespace-nowrap">
                      本文配置 {placedVisualCount} / 全{studioVisuals.length}件
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIllustrationDraftModalOpen(true)}
                      className="px-2 py-0.5 rounded border border-[#38BDF8]/60 bg-[#0F1C2E] hover:bg-[#182234] text-[#38BDF8] font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>挿絵案を3つ仮生成</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewVisualEntryId(studioVisuals[0].entry.id)}
                      className="text-[#CBD5E1] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap"
                    >
                      <ZoomIn className="w-3 h-3" />
                      <span>拡大ギャラリー</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisualStripOpen((v) => !v)}
                      aria-expanded={visualStripOpen}
                      className="text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-0.5 whitespace-nowrap"
                    >
                      {visualStripOpen ? (
                        <>
                          <ChevronUp className="w-3 h-3" />
                          <span>たたむ</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" />
                          <span>表示</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {visualStripOpen && (
                  <div className="flex items-stretch gap-2.5 overflow-x-auto pb-0.5">
                    {studioVisuals.map(({ entry, imgSrc, placed }) => (
                      <div
                        key={entry.id}
                        className={`w-36 shrink-0 rounded border overflow-hidden flex flex-col bg-[#111827] ${
                          placed ? 'border-[#10B981]/60' : 'border-[#243045]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewVisualEntryId(entry.id)}
                          title={`${entry.title}を拡大プレビュー`}
                          className="relative w-full h-20 bg-[#090F1A] block cursor-zoom-in group focus:outline-none"
                        >
                          <img
                            src={imgSrc}
                            alt={entry.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover block group-hover:opacity-90 transition-opacity"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
                            <ZoomIn className="w-4 h-4 text-[#F8FAFC] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </span>
                          {placed && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#0F2419]/90 border border-[#10B981]/60 text-[10px] font-medium text-[#86EFAC]">
                              配置済
                            </span>
                          )}
                        </button>
                        <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
                          <span
                            title={entry.title}
                            className="text-[11px] text-[#E6EDF7] truncate min-w-0"
                          >
                            {entry.title}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              insertSnippetToManuscript(`![${entry.title}](@${entry.key})`, entry.title)
                            }
                            title={`カーソル位置に「${entry.title}」を挿入`}
                            className="text-[10px] text-[#38BDF8] hover:text-[#7DD3FC] flex items-center gap-0.5 whitespace-nowrap shrink-0"
                          >
                            <PlusCircle className="w-3 h-3" />
                            <span>挿入</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#0B111E] border border-[#243045] rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="flex items-center gap-2 text-[#94A3B8] min-w-0">
                  <ImageIcon className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                  <span className="truncate">
                    本文や設定から構図ラフ＋外部AI用プロンプトを3案まとめて提案できます
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIllustrationDraftModalOpen(true)}
                  className="px-2.5 py-1 rounded border border-[#38BDF8]/60 bg-[#0F1C2E] hover:bg-[#182234] text-[#38BDF8] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>挿絵案を3つ仮生成</span>
                </button>
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={currentManuscript.body}
              onChange={(e) => {
                selectionRef.current = {
                  start: e.target.selectionStart,
                  end: e.target.selectionEnd,
                };
                updateCurrentManuscript({ body: e.target.value });
              }}
              onSelect={(e) => {
                selectionRef.current = {
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                };
              }}
              onClick={(e) => {
                selectionRef.current = {
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                };
              }}
              onKeyUp={(e) => {
                selectionRef.current = {
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                };
              }}
              placeholder="左の書斎デスクを見ながら執筆するか、上の「全素材＋流れから統合ドラフト作成」を押してGeminiに初稿を作らせることができます。&#10;挿絵やMusicful楽曲は左カードの「原稿へ挿入」でカーソル位置へ1クリック配置でき、noteプレビューで実画像・埋め込みリンクカードを確認できます。"
              className="w-full flex-1 min-h-[340px] resize-none bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-lg p-4 text-[14px] text-[#E6EDF7] leading-[1.85] font-sans"
            />
          </div>
        ) : (
          <article
            className={`${
              deskSplitMode === 'balanced' ? 'max-w-2xl' : 'max-w-3xl'
            } mx-auto bg-[#111827] border border-[#243045] rounded-lg px-7 py-6 space-y-5`}
          >
            <header className="border-b border-[#1E293B] pb-4 space-y-1.5">
              {activeProject?.seriesName && (
                <p className="text-xs text-[#38BDF8] font-medium">
                  {activeProject.seriesName}
                  {activeProject.episodeNumber != null ? ` · 第${activeProject.episodeNumber}話` : ''}
                </p>
              )}
              <h1 className="text-xl font-bold text-[#F8FAFC] leading-snug">
                {currentManuscript.title || '（タイトル未設定）'}
              </h1>
            </header>

            {previewBlocks.length === 0 ? (
              <p className="text-sm text-[#64748B] py-10 text-center">
                本文がまだありません。編集タブで書くか、Gemini統合ドラフト作成を実行してください。
              </p>
            ) : (
              <div className="space-y-4">
                {previewBlocks.map((block, idx) => {
                  if (block.type === 'markdown') {
                    return <MarkdownView key={idx} content={block.content} />;
                  }

                  if (block.type === 'embedUrl' && block.url) {
                    const matched = entryByUrl.get(block.url.trim());
                    let hostLabel = block.url;
                    try {
                      hostLabel = new URL(block.url).hostname.replace(/^www\./, '');
                    } catch {
                      // fallback to raw url
                    }
                    const isMusicful =
                      hostLabel.toLowerCase().includes('musicful') || matched?.category === 'audio';
                    return (
                      <a
                        key={idx}
                        href={block.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="my-3 flex items-center justify-between gap-3 rounded-lg border border-[#243045] hover:border-[#38BDF8]/70 bg-[#0B111E] px-4 py-3 transition-colors group"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                            {isMusicful ? (
                              <Music className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                            ) : (
                              <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                            )}
                            <span>{isMusicful ? 'note埋め込みリンクカード · Musicful' : `note埋め込みリンクカード · ${hostLabel}`}</span>
                          </div>
                          <div className="text-sm font-semibold text-[#F8FAFC] group-hover:text-[#38BDF8] truncate">
                            {matched?.title || hostLabel}
                          </div>
                          {matched?.musicMood && (
                            <div className="text-[11px] text-[#CBD5E1]">曲調: {matched.musicMood}</div>
                          )}
                          <div className="text-[11px] font-mono text-[#64748B] truncate">{block.url}</div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#64748B] group-hover:text-[#38BDF8] shrink-0" />
                      </a>
                    );
                  }

                  const entry = block.key ? entryByKey.get(block.key) : undefined;
                  const assetId = entry?.mediaAssetId || entry?.imageAssetId;
                  const dataUrl = assetId ? imageAssets[assetId] : undefined;
                  const imgSrc =
                    dataUrl && (entry?.mediaMimeType?.startsWith('image/') || entry?.imageAssetId)
                      ? dataUrl
                      : entry?.svgMarkup
                        ? svgToDataUrl(entry.svgMarkup)
                        : undefined;

                  return (
                    <figure
                      key={idx}
                      className="my-4 rounded-lg overflow-hidden border border-[#243045] bg-[#0B111E]"
                    >
                      {imgSrc ? (
                        entry ? (
                          <button
                            type="button"
                            onClick={() => setPreviewVisualEntryId(entry.id)}
                            aria-label={`${block.caption || entry.title}を拡大プレビュー`}
                            className="w-full block cursor-zoom-in group relative bg-[#090F1A] focus:outline-none"
                          >
                            <img
                              src={imgSrc}
                              alt={block.caption || entry.title}
                              referrerPolicy="no-referrer"
                              className="w-full max-h-80 object-contain bg-[#090F1A] group-hover:opacity-90 transition-opacity"
                            />
                            <span className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-[#0B111E]/85 border border-[#33435E] text-[11px] text-[#E6EDF7] opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                              <ZoomIn className="w-3.5 h-3.5 text-[#38BDF8]" />
                              <span>拡大プレビュー</span>
                            </span>
                          </button>
                        ) : (
                          <img
                            src={imgSrc}
                            alt={block.caption || ''}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-80 object-contain bg-[#090F1A]"
                          />
                        )
                      ) : (
                        <div className="py-8 px-4 text-center text-xs text-[#94A3B8]">
                          挿絵参照 @{block.key}（画像未登録）
                        </div>
                      )}
                      <figcaption className="px-3.5 py-2 border-t border-[#1E293B] flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                        <span className="truncate">{block.caption || entry?.title || `@${block.key}`}</span>
                        <div className="flex items-center gap-3 shrink-0">
                          {entry && <span className="text-[#64748B]">{entry.sourceService}</span>}
                          {entry && imgSrc && (
                            <button
                              type="button"
                              onClick={() => setPreviewVisualEntryId(entry.id)}
                              className="text-[#38BDF8] hover:underline flex items-center gap-1 whitespace-nowrap"
                            >
                              <ZoomIn className="w-3 h-3" />
                              <span>拡大</span>
                            </button>
                          )}
                        </div>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
          </article>
        )}
      </div>

      {/* Bottom Gemini Revision Composer + Publish / Export Footer */}
      {compactChrome ? (
        <div className="px-4 py-2 border-t border-[#243045] bg-[#0F172A] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setCompactChrome(false)}
              className="text-xs text-[#CBD5E1] hover:text-[#38BDF8] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>AI執筆・感情ゲージ・出力バーを展開</span>
            </button>
            {deskSplitMode === 'focus' && (
              <span className="hidden sm:inline text-[11px] text-[#64748B] truncate">
                入力欄外で Esc キーを押すと分割表示へ戻ります
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!currentManuscript.body.trim()}
            onClick={() => void handleCopyForNote()}
            className="px-3 py-1 bg-[#111827] hover:bg-[#182234] border border-[#38BDF8]/60 disabled:opacity-40 text-[#38BDF8] text-xs font-semibold rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedNote ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedNote ? 'コピーしました' : 'note用にコピー'}</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-3 border-t border-[#243045] bg-[#0F172A] space-y-2.5 shrink-0">
          {/* Quick Revision Starters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_REVISIONS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={Boolean(composing)}
                onClick={() => void handleCompose(currentManuscript.body.trim() ? 'revise' : 'draft', preset)}
                className="px-2 py-1 text-[11px] bg-[#111827] hover:bg-[#182234] border border-[#243045] text-[#CBD5E1] hover:text-[#F8FAFC] rounded disabled:opacity-40"
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Freeform Gemini Co-Writer Input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && instruction.trim()) {
                  e.preventDefault();
                  void handleCompose(currentManuscript.body.trim() ? 'revise' : 'draft');
                }
              }}
              placeholder="Geminiへの編集指示（例: 第1話の海図の場面をもう少し回想して、結びを余韻深く）"
              className="flex-1 min-w-0 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7] placeholder:text-[#64748B]"
            />
            <button
              type="button"
              disabled={Boolean(composing) || !instruction.trim()}
              onClick={() => void handleCompose(currentManuscript.body.trim() ? 'revise' : 'draft')}
              className="px-3 py-1.5 bg-[#182234] hover:bg-[#243045] border border-[#33435E] disabled:opacity-40 text-[#F8FAFC] text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {composing === 'revise' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-[#38BDF8]" />
              )}
              <span>Geminiで改訂</span>
            </button>
          </div>

          {/* Export / Publish Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#1E293B]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTopView('publish')}
                className="px-3 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] text-xs font-semibold rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>公開準備・ファイナルプレビュー</span>
              </button>

              <button
                type="button"
                disabled={!currentManuscript.body.trim()}
                onClick={() => void handleCopyForNote()}
                className="px-3 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#38BDF8]/60 disabled:opacity-40 text-[#38BDF8] text-xs font-semibold rounded flex items-center gap-1.5"
              >
                {copiedNote ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedNote ? 'コピーしました' : 'note用にコピー'}</span>
              </button>

              <button
                type="button"
                disabled={!currentManuscript.body.trim()}
                onClick={handleDownloadMarkdown}
                className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#243045] disabled:opacity-40 text-[#CBD5E1] text-xs rounded flex items-center gap-1.5"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>原稿(.md)保存</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadReferencedAssets}
                className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#182234] border border-[#243045] text-[#CBD5E1] text-xs rounded flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>使用素材DL</span>
              </button>
            </div>

            <button
              type="button"
              disabled={effectiveMaterials.length === 0}
              onClick={() => openHandoffModal(effectiveMaterials.map((e) => e.id))}
              className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-40 flex items-center gap-1"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>他AIへ引き継ぐ</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
