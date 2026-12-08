import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileAudio,
  FileText,
  GitCompareArrows,
  Loader2,
  Pin,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callExtractBriefApi, callTranscribeApi } from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import { CATEGORY_LABELS, type DictionaryCategory } from '../../types/lexis';
import { MarkdownView } from '../MarkdownView';

const CATEGORIES: DictionaryCategory[] = [
  'visual',
  'audio',
  'file',
  'chatlog',
  'text',
  'code',
  'research',
  'analysis',
  'external',
];

export function EntryDetailModal() {
  const {
    entries,
    projects,
    imageAssets,
    inspectedEntryId,
    setInspectedEntryId,
    setPreviewVisualEntryId,
    attachedEntryIds,
    toggleAttachEntry,
    togglePinEntry,
    updateEntry,
    replaceEntryVisual,
    deleteEntry,
    sendEntriesToAnalyze,
    openHandoffModal,
    showToast,
  } = useLexis();

  const entry = entries.find((e) => e.id === inspectedEntryId) ?? null;

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [keySlug, setKeySlug] = useState('');
  const [category, setCategory] = useState<DictionaryCategory>('text');
  const [projectId, setProjectId] = useState<string>('');
  const [summary, setSummary] = useState('');
  const [continuityNotes, setContinuityNotes] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [musicMood, setMusicMood] = useState('');
  const [content, setContent] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [copied, setCopied] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!entry) return;
    setEditing(false);
    setTitle(entry.title);
    setKeySlug(entry.key);
    setCategory(entry.category);
    setProjectId(entry.projectId ?? '');
    setSummary(entry.summary);
    setContinuityNotes(entry.continuityNotes ?? '');
    setExternalUrl(entry.externalUrl ?? '');
    setMusicMood(entry.musicMood ?? '');
    setContent(entry.content);
    setTagsText(entry.tags.join(', '));
    setAiError(null);
  }, [entry]);

  if (!entry) return null;

  const isAttached = attachedEntryIds.includes(entry.id);
  const assetId = entry.mediaAssetId || entry.imageAssetId;
  const mediaDataUrl = assetId ? imageAssets[assetId] : undefined;
  const mimeType =
    entry.mediaMimeType ||
    (mediaDataUrl?.match(/^data:([^;]+);base64,/)?.[1] ?? (entry.svgMarkup ? 'image/svg+xml' : undefined));

  const isImage = Boolean(entry.svgMarkup || (mediaDataUrl && mimeType?.startsWith('image/')));
  const isAudio = Boolean(mediaDataUrl && mimeType?.startsWith('audio/'));
  const isPdf = Boolean(mediaDataUrl && mimeType === 'application/pdf');
  const visualUrl = entry.svgMarkup ? svgToDataUrl(entry.svgMarkup) : isImage ? mediaDataUrl : undefined;

  const projectName = entry.projectId
    ? projects.find((p) => p.id === entry.projectId)?.name
    : undefined;

  const relatedEntries = entry.relatedIds
    .map((rid) => entries.find((e) => e.id === rid))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));

  const handleSaveEdit = () => {
    const trimmedUrl = externalUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setAiError('試聴・参照URLは https:// から始まる正しいURLを入力してください。');
      return;
    }
    setAiError(null);
    updateEntry(entry.id, {
      title: title.trim() || entry.title,
      key: keySlug.trim() || entry.key,
      category,
      projectId: projectId || undefined,
      summary: summary.trim() || content.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 88),
      continuityNotes: continuityNotes.trim() || undefined,
      externalUrl: trimmedUrl || undefined,
      musicMood: musicMood.trim() || undefined,
      content,
      tags: tagsText
        .split(/[,、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditing(false);
  };

  const handleExtractBrief = async () => {
    if (!mediaDataUrl || !mimeType || extracting) return;
    setExtracting(true);
    setAiError(null);
    try {
      const res = await callExtractBriefApi({
        mimeType,
        dataBase64: mediaDataUrl,
        fileName: entry.fileName || entry.title,
        sourceService: entry.sourceService,
        hint: entry.continuityNotes || entry.content,
      });
      updateEntry(entry.id, {
        title: entry.title === entry.fileName?.replace(/\.[^.]+$/, '') ? res.title : entry.title,
        summary: res.summary || entry.summary,
        continuityNotes: res.continuityNotes,
        tags: Array.from(new Set([...entry.tags, ...res.tags])).slice(0, 6),
      });
      showToast('画風・プロット設定を自動抽出して保存しました', 'success');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '特徴抽出に失敗しました');
    } finally {
      setExtracting(false);
    }
  };

  const handleTranscribe = async () => {
    if (!mediaDataUrl || !mimeType || transcribing) return;
    setTranscribing(true);
    setAiError(null);
    try {
      const res = await callTranscribeApi({
        mimeType,
        dataBase64: mediaDataUrl,
        fileName: entry.fileName || entry.title,
      });
      updateEntry(entry.id, {
        transcript: res.transcript,
        content: res.transcript || entry.content,
        summary: res.transcript.replace(/\s+/g, ' ').slice(0, 88) || entry.summary,
      });
      showToast('音声を文字起こしして辞書へ反映しました', 'success');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '文字起こしに失敗しました');
    } finally {
      setTranscribing(false);
    }
  };

  const handleDownloadMedia = () => {
    const url = mediaDataUrl || visualUrl;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.fileName || (entry.svgMarkup ? `${entry.key}.svg` : `${entry.key}.bin`);
    a.click();
  };

  const handleCopy = async () => {
    const payload = [
      entry.continuityNotes ? `【プロット・一貫性設定】\n${entry.continuityNotes}\n` : '',
      entry.transcript ? `【音声文字起こし】\n${entry.transcript}\n` : '',
      entry.content,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      showToast(`@${entry.key} の内容をコピーしました`, 'info');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={entry.title}
    >
      <div className="w-full max-w-3xl bg-[#111827] border border-[#33435E] rounded-lg flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F8FAFC] truncate">{entry.title}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] mt-1">
              <span className="font-mono text-[#38BDF8]">@{entry.key}</span>
              <span aria-hidden="true">·</span>
              <span>{CATEGORY_LABELS[entry.category]}</span>
              {projectName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#CBD5E1]">案件: {projectName}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{entry.sourceService}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                更新 {new Date(entry.updatedAt).toLocaleString('ja-JP')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => togglePinEntry(entry.id)}
              className={`p-1.5 rounded border border-[#243045] ${
                entry.pinned ? 'text-[#D97706] bg-[#182234]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
              title={entry.pinned ? 'ピン留め解除' : 'ピン留め'}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="p-1.5 rounded border border-[#243045] text-[#94A3B8] hover:text-[#F8FAFC]"
              title="編集"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setInspectedEntryId(null)}
              className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC]"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {aiError && (
            <div className="px-3.5 py-2.5 rounded bg-[#DC2626]/10 border border-[#DC2626]/40 text-xs text-[#FCA5A5]">
              {aiError}
            </div>
          )}

          {editing ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">見出し語</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">参照キー</label>
                  <input
                    type="text"
                    value={keySlug}
                    onChange={(e) => setKeySlug(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 font-mono text-sm text-[#E6EDF7]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">カテゴリ</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DictionaryCategory)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">所属案件</label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                  >
                    <option value="">案件未指定（全体）</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">タグ（カンマ区切り）</label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">1行サマリー</label>
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    Musicful試聴リンク・参照URL
                  </label>
                  <input
                    type="url"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://www.musicful.ai/..."
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">曲調・BPMメモ</label>
                  <input
                    type="text"
                    value={musicMood}
                    onChange={(e) => setMusicMood(e.target.value)}
                    placeholder="例: スローピアノ・BPM 68・余韻"
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  プロット・画風・一貫性設定（他AIモデルへ引き継ぐ基準情報）
                </label>
                <textarea
                  rows={5}
                  value={continuityNotes}
                  onChange={(e) => setContinuityNotes(e.target.value)}
                  placeholder="キャラクター造形・画風・配色・物語プロット・世界観ルールなど"
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">本文</label>
                <textarea
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-4 py-1.5 bg-[#38BDF8] text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>変更を保存</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Image / SVG Media Block */}
              {visualUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#090E18] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedEntryId(null);
                      setPreviewVisualEntryId(entry.id);
                    }}
                    aria-label={`${entry.title}を全画面プレビュー`}
                    className="w-full p-3 block cursor-zoom-in group focus:outline-none"
                  >
                    <img
                      src={visualUrl}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      className="max-h-80 mx-auto rounded object-contain transition-opacity group-hover:opacity-90"
                    />
                  </button>
                  <div className="px-3.5 py-2 border-t border-[#243045] bg-[#0E1525] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#94A3B8] truncate">
                      {entry.fileName || (entry.svgMarkup ? 'ベクターSVG' : '画像アセット')}
                      {entry.fileSize ? ` · ${Math.max(1, Math.round(entry.fileSize / 1024))} KB` : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      <input
                        ref={replaceInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void replaceEntryVisual(entry.id, file);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => replaceInputRef.current?.click()}
                        className="flex items-center gap-1 text-[#CBD5E1] hover:text-[#38BDF8] whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{entry.svgMarkup ? '本番画像に差し替え' : '画像を差し替え'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedEntryId(null);
                          setPreviewVisualEntryId(entry.id);
                        }}
                        className="flex items-center gap-1 text-[#CBD5E1] hover:text-[#38BDF8] whitespace-nowrap"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>拡大プレビュー</span>
                      </button>
                      {mediaDataUrl && mimeType?.startsWith('image/') && (
                        <button
                          type="button"
                          disabled={extracting}
                          onClick={() => void handleExtractBrief()}
                          className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40 whitespace-nowrap"
                        >
                          {extracting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>AIで画風・プロットを自動抽出</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDownloadMedia}
                        className="flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8] whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>元画像DL</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Audio Player Block */}
              {isAudio && mediaDataUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#0E1525] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#F8FAFC] font-medium">
                      <FileAudio className="w-4 h-4 text-[#38BDF8]" />
                      <span>{entry.fileName || '音声ファイル'}</span>
                      {entry.fileSize && (
                        <span className="font-mono tabular-nums text-[#94A3B8]">
                          ({Math.max(1, Math.round(entry.fileSize / 1024))} KB)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={transcribing}
                        onClick={() => void handleTranscribe()}
                        className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40 whitespace-nowrap"
                      >
                        {transcribing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>AI文字起こし</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadMedia}
                        className="flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>音声DL</span>
                      </button>
                    </div>
                  </div>
                  <audio controls src={mediaDataUrl} className="w-full h-9" />
                </div>
              )}

              {/* Musicful / External Song Metadata Block */}
              {(entry.musicMood || (entry.externalUrl && /^https?:\/\//i.test(entry.externalUrl))) && (
                <div className="border border-[#243045] rounded-lg bg-[#0E1525] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    {entry.musicMood && (
                      <div className="text-[#CBD5E1]">曲調メモ: {entry.musicMood}</div>
                    )}
                    {entry.externalUrl && /^https?:\/\//i.test(entry.externalUrl) && (
                      <div className="text-[11px] font-mono text-[#64748B] truncate max-w-md">
                        {entry.externalUrl}
                      </div>
                    )}
                  </div>
                  {entry.externalUrl && /^https?:\/\//i.test(entry.externalUrl) && (
                    <a
                      href={entry.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#38BDF8] hover:underline whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {entry.externalUrl.toLowerCase().includes('musicful')
                          ? 'Musicfulで聴く'
                          : '参照リンクを開く'}
                      </span>
                    </a>
                  )}
                </div>
              )}

              {/* PDF / Binary File Block */}
              {!isImage && !isAudio && mediaDataUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#0E1525] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span className="text-[#F8FAFC] font-medium truncate">
                      {entry.fileName || 'アップロードファイル'}
                    </span>
                    {entry.fileSize && (
                      <span className="font-mono tabular-nums text-[#94A3B8] shrink-0">
                        {Math.max(1, Math.round(entry.fileSize / 1024))} KB
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {isPdf && (
                      <button
                        type="button"
                        disabled={extracting}
                        onClick={() => void handleExtractBrief()}
                        className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40"
                      >
                        {extracting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>PDFから要約・前提をAI抽出</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadMedia}
                      className="flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>元ファイルDL</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Continuity / Plot Spec Block */}
              {entry.continuityNotes && (
                <section className="border border-[#33435E] rounded-lg bg-[#0E1728] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#38BDF8]">
                      プロット・画風・一貫性引き継ぎ設定
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="text-[#94A3B8] hover:text-[#F8FAFC]"
                    >
                      編集
                    </button>
                  </div>
                  <MarkdownView content={entry.continuityNotes} />
                </section>
              )}

              {/* Transcript Block */}
              {entry.transcript && (
                <section className="border border-[#243045] rounded-lg bg-[#0E1525] p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#F8FAFC]">音声文字起こしテキスト</div>
                  <p className="text-xs text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
                    {entry.transcript}
                  </p>
                </section>
              )}

              {/* Main Content or Structured Chat Log */}
              <MarkdownView content={entry.content} />

              {entry.tags.length > 0 && (
                <div className="pt-3 border-t border-[#243045] text-xs text-[#94A3B8] flex flex-wrap items-center gap-2">
                  <span className="text-[#64748B]">タグ:</span>
                  {entry.tags.map((tag, i) => (
                    <span key={tag + i}>
                      #{tag}
                      {i < entry.tags.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </div>
              )}

              {entry.citations && entry.citations.length > 0 && (
                <div className="pt-3 border-t border-[#243045] space-y-1.5">
                  <div className="text-xs font-medium text-[#94A3B8]">出典URL</div>
                  {entry.citations.map((c, idx) => (
                    <a
                      key={c.uri + idx}
                      href={c.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 text-xs text-[#38BDF8] hover:underline"
                    >
                      <span className="truncate">{c.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {relatedEntries.length > 0 && (
                <div className="pt-3 border-t border-[#243045] space-y-1.5">
                  <div className="text-xs font-medium text-[#94A3B8]">関連エントリ</div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {relatedEntries.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => setInspectedEntryId(rel.id)}
                        className="font-mono text-[#38BDF8] hover:underline"
                      >
                        @{rel.key} ({rel.title})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => deleteEntry(entry.id)}
            className="flex items-center gap-1.5 text-xs text-[#FCA5A5] hover:text-[#DC2626] whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>削除</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>コピー</span>
            </button>
            <button
              type="button"
              onClick={() => {
                openHandoffModal([entry.id]);
                setInspectedEntryId(null);
              }}
              className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>他AIへ共有</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sendEntriesToAnalyze([entry.id]);
                setInspectedEntryId(null);
              }}
              className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              <GitCompareArrows className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>要約・比較へ</span>
            </button>
            <button
              type="button"
              onClick={() => toggleAttachEntry(entry.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors ${
                isAttached
                  ? 'bg-[#16A34A]/20 border border-[#16A34A] text-[#86EFAC]'
                  : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E]'
              }`}
            >
              {isAttached ? '引用中（解除）' : 'プロンプトへ引用'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
