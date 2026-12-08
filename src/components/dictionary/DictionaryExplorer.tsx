import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FolderKanban,
  GitCompareArrows,
  Loader2,
  Pin,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callExtractBriefApi, callTranscribeApi } from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import { CATEGORY_LABELS, type DictionaryCategory } from '../../types/lexis';
import { MarkdownView } from '../MarkdownView';
import { DropzoneBar } from './DropzoneBar';

const CATEGORIES: Array<{ id: 'all' | DictionaryCategory; label: string }> = [
  { id: 'all', label: 'すべて' },
  { id: 'visual', label: '画像・図解' },
  { id: 'audio', label: '音声' },
  { id: 'file', label: '書類・ファイル' },
  { id: 'chatlog', label: '会話ログ' },
  { id: 'text', label: '文章・対話' },
  { id: 'code', label: 'コード' },
  { id: 'research', label: 'リサーチ' },
  { id: 'analysis', label: '比較' },
  { id: 'external', label: '外部AI' },
];

export function DictionaryExplorer() {
  const {
    scopedEntries,
    projects,
    activeProject,
    setProjectModalMode,
    imageAssets,
    attachedEntryIds,
    toggleAttachEntry,
    togglePinEntry,
    updateEntry,
    deleteEntry,
    sendEntriesToAnalyze,
    openHandoffModal,
    exportDictionaryJson,
    importDictionaryJson,
    openSaveModal,
    setInspectedEntryId,
    showToast,
  } = useLexis();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | DictionaryCategory>('all');
  const [selectedId, setSelectedId] = useState<string | null>(scopedEntries[0]?.id ?? null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedEntries
      .filter((e) => {
        if (category !== 'all' && e.category !== category) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.key.toLowerCase().includes(q) ||
          e.content.toLowerCase().includes(q) ||
          (e.continuityNotes ?? '').toLowerCase().includes(q) ||
          (e.transcript ?? '').toLowerCase().includes(q) ||
          e.sourceService.toLowerCase().includes(q) ||
          e.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [scopedEntries, query, category]);

  const activeEntry =
    filtered.find((e) => e.id === selectedId) ??
    scopedEntries.find((e) => e.id === selectedId) ??
    filtered[0] ??
    null;

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 6 ? [...prev, id] : prev
    );
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importDictionaryJson(String(reader.result ?? ''));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'JSONインポートに失敗しました', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopy = async (id: string, text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast(`@${key} の本文をコピーしました`, 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const activeAssetId = activeEntry?.mediaAssetId || activeEntry?.imageAssetId;
  const activeMediaUrl = activeAssetId ? imageAssets[activeAssetId] : undefined;
  const activeMime =
    activeEntry?.mediaMimeType ||
    (activeMediaUrl?.match(/^data:([^;]+);base64,/)?.[1] ??
      (activeEntry?.svgMarkup ? 'image/svg+xml' : undefined));
  const activeIsImage = Boolean(
    activeEntry?.svgMarkup || (activeMediaUrl && activeMime?.startsWith('image/'))
  );
  const activeIsAudio = Boolean(activeMediaUrl && activeMime?.startsWith('audio/'));
  const activeIsPdf = Boolean(activeMediaUrl && activeMime === 'application/pdf');
  const activeVisualUrl = activeEntry?.svgMarkup
    ? svgToDataUrl(activeEntry.svgMarkup)
    : activeIsImage
      ? activeMediaUrl
      : undefined;

  const handleExtractBrief = async () => {
    if (!activeEntry || !activeMediaUrl || !activeMime || extractingId) return;
    setExtractingId(activeEntry.id);
    try {
      const res = await callExtractBriefApi({
        mimeType: activeMime,
        dataBase64: activeMediaUrl,
        fileName: activeEntry.fileName || activeEntry.title,
        sourceService: activeEntry.sourceService,
        hint: activeEntry.continuityNotes || activeEntry.content,
      });
      updateEntry(activeEntry.id, {
        summary: res.summary || activeEntry.summary,
        continuityNotes: res.continuityNotes,
        tags: Array.from(new Set([...activeEntry.tags, ...res.tags])).slice(0, 6),
      });
      showToast('画風・プロット設定を自動抽出して保存しました', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '特徴抽出に失敗しました', 'error');
    } finally {
      setExtractingId(null);
    }
  };

  const handleTranscribe = async () => {
    if (!activeEntry || !activeMediaUrl || !activeMime || transcribingId) return;
    setTranscribingId(activeEntry.id);
    try {
      const res = await callTranscribeApi({
        mimeType: activeMime,
        dataBase64: activeMediaUrl,
        fileName: activeEntry.fileName || activeEntry.title,
      });
      updateEntry(activeEntry.id, {
        transcript: res.transcript,
        content: res.transcript || activeEntry.content,
        summary: res.transcript.replace(/\s+/g, ' ').slice(0, 88) || activeEntry.summary,
      });
      showToast('音声を文字起こしして辞書へ反映しました', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '文字起こしに失敗しました', 'error');
    } finally {
      setTranscribingId(null);
    }
  };

  const handleDownloadActive = () => {
    if (!activeEntry) return;
    const url = activeMediaUrl || activeVisualUrl;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = activeEntry.fileName || (activeEntry.svgMarkup ? `${activeEntry.key}.svg` : `${activeEntry.key}.bin`);
    a.click();
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Explorer Header Bar */}
      <div className="px-5 py-3 border-b border-[#243045] bg-[#111827] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
            <span>{activeProject ? `案件: ${activeProject.name}` : '共通ディクショナリー・統合アセット庫'}</span>
            <span className="font-mono tabular-nums text-xs text-[#94A3B8]">
              {filtered.length} / {scopedEntries.length} 件
            </span>
          </h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            {activeProject?.description ||
              '画像・音声・アップロード書類・会話ログを案件単位で一元保管し、別モデルへ一貫性を保って共有できます。'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeProject && (
            <>
              <button
                type="button"
                onClick={() => setProjectModalMode('edit')}
                className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <FolderKanban className="w-3.5 h-3.5 text-[#D97706]" />
                <span>案件プロット基準</span>
              </button>
              <button
                type="button"
                disabled={scopedEntries.length === 0}
                onClick={() => openHandoffModal(scopedEntries.map((e) => e.id))}
                className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#38BDF8]/60 text-[#38BDF8] rounded flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>案件ごと他AIへ共有</span>
              </button>
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>JSON読込</span>
          </button>
          <button
            type="button"
            onClick={exportDictionaryJson}
            className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>JSON書出</span>
          </button>
          <button
            type="button"
            onClick={() =>
              openSaveModal({
                content: '',
                sourceService: '手動登録',
                category: 'text',
                autoSuggest: false,
              })
            }
            className="px-3.5 py-1.5 text-xs bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] font-semibold rounded flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新規エントリ</span>
          </button>
        </div>
      </div>

      {/* Universal Drag & Drop Ingest + Filter Toolbar */}
      <div className="px-5 py-3 border-b border-[#243045] bg-[#0E1525] space-y-2.5 shrink-0">
        <DropzoneBar onIngested={(id) => setSelectedId(id)} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[240px]">
            <div className="relative w-72 max-w-full">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="見出し・@キー・プロット・文字起こしを検索"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-[#E6EDF7] placeholder-[#64748B]"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                    category === cat.id
                      ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                      : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {checkedIds.length > 0 && (
            <div className="flex items-center gap-2 text-xs shrink-0">
              <span className="font-mono tabular-nums text-[#E6EDF7]">{checkedIds.length}件選択</span>
              <button
                type="button"
                onClick={() => setCheckedIds([])}
                className="text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                クリア
              </button>
              <button
                type="button"
                onClick={() => {
                  openHandoffModal(checkedIds);
                  setCheckedIds([]);
                }}
                className="px-3 py-1.5 bg-[#182234] border border-[#38BDF8] text-[#38BDF8] font-medium rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>選択を他AIへ共有</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sendEntriesToAnalyze(checkedIds);
                  setCheckedIds([]);
                }}
                className="px-3 py-1.5 bg-[#38BDF8] text-[#0B111E] font-semibold rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>比較分析へ</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Master-Detail Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
        {/* Left High-Density Table */}
        <div className="lg:col-span-6 xl:col-span-7 border-r border-[#243045] overflow-y-auto min-h-0">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#94A3B8]">該当するアセット・辞書エントリがありません。</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
                className="text-xs text-[#38BDF8] hover:underline"
              >
                検索フィルタをリセット
              </button>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#111827] border-b border-[#243045] text-[#94A3B8] z-10">
                <tr>
                  <th className="py-2.5 pl-4 pr-2 w-8 font-medium">選択</th>
                  <th className="py-2.5 px-2 font-medium">@キー / 見出し語</th>
                  <th className="py-2.5 px-2 font-medium whitespace-nowrap">種別</th>
                  <th className="py-2.5 px-2 font-medium whitespace-nowrap">案件 / 出力元</th>
                  <th className="py-2.5 pl-2 pr-4 font-medium text-right whitespace-nowrap">更新</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#243045]/70">
                {filtered.map((entry) => {
                  const isActive = activeEntry?.id === entry.id;
                  const isAttached = attachedEntryIds.includes(entry.id);
                  const projLabel = entry.projectId
                    ? projects.find((p) => p.id === entry.projectId)?.name
                    : undefined;
                  const dateLabel = new Date(entry.updatedAt).toLocaleDateString('ja-JP', {
                    month: '2-digit',
                    day: '2-digit',
                  });

                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedId(entry.id)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-[#182234]' : 'hover:bg-[#141D2E]'
                      }`}
                    >
                      <td
                        className="py-2.5 pl-4 pr-2 align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checkedIds.includes(entry.id)}
                          onChange={() => toggleCheck(entry.id)}
                          aria-label={`${entry.title} を選択`}
                          className="accent-[#38BDF8] cursor-pointer mt-0.5"
                        />
                      </td>
                      <td className="py-2.5 px-2 align-top max-w-[260px]">
                        <div className="flex items-center gap-1.5">
                          {entry.pinned && <Pin className="w-3 h-3 text-[#D97706] shrink-0" />}
                          <span className="font-semibold text-[#F8FAFC] truncate">{entry.title}</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] flex-wrap">
                          <span className="font-mono text-[#38BDF8]">@{entry.key}</span>
                          {entry.continuityNotes && (
                            <>
                              <span className="text-[#64748B]">·</span>
                              <span className="text-[#CBD5E1]">プロット付</span>
                            </>
                          )}
                          {isAttached && (
                            <>
                              <span className="text-[#64748B]">·</span>
                              <span className="text-[#16A34A]">引用中</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 align-top text-[#CBD5E1] whitespace-nowrap">
                        {CATEGORY_LABELS[entry.category]}
                      </td>
                      <td className="py-2.5 px-2 align-top text-[#94A3B8] max-w-[160px]">
                        <div className="truncate text-[#CBD5E1]">{projLabel || '全体'}</div>
                        <div className="truncate text-[11px] text-[#64748B]">{entry.sourceService}</div>
                      </td>
                      <td className="py-2.5 pl-2 pr-4 align-top text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                        {dateLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Right Detail Inspector */}
        <div className="lg:col-span-6 xl:col-span-5 bg-[#0E1525] overflow-y-auto p-5 min-h-0">
          {!activeEntry ? (
            <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
              左の一覧からアセットを選択してください
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3.5 border-b border-[#243045] space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#F8FAFC]">{activeEntry.title}</h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] mt-1">
                      <span className="font-mono text-[#38BDF8]">@{activeEntry.key}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[activeEntry.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeEntry.sourceService}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePinEntry(activeEntry.id)}
                    className={`p-1.5 rounded border border-[#243045] ${
                      activeEntry.pinned ? 'text-[#D97706] bg-[#182234]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                    aria-label="ピン留め切替"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleAttachEntry(activeEntry.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                      attachedEntryIds.includes(activeEntry.id)
                        ? 'bg-[#16A34A]/20 border border-[#16A34A] text-[#86EFAC]'
                        : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E]'
                    }`}
                  >
                    {attachedEntryIds.includes(activeEntry.id) ? '引用中（解除）' : 'プロンプトへ引用'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openHandoffModal([activeEntry.id])}
                    className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#38BDF8]/60 text-[#38BDF8] rounded flex items-center gap-1"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>他AIへ共有</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => sendEntriesToAnalyze([activeEntry.id])}
                    className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded"
                  >
                    比較へ
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedEntryId(activeEntry.id)}
                    className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded"
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(activeEntry.id, activeEntry.content, activeEntry.key)}
                    className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#E6EDF7] rounded flex items-center gap-1"
                  >
                    {copiedId === activeEntry.id ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>コピー</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEntry(activeEntry.id)}
                    className="ml-auto text-xs text-[#FCA5A5] hover:text-[#DC2626] flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>削除</span>
                  </button>
                </div>
              </div>

              {/* Visual Media Preview + AI Brief Extract */}
              {activeVisualUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#090E18] overflow-hidden">
                  <div className="p-3">
                    <img
                      src={activeVisualUrl}
                      alt={activeEntry.title}
                      referrerPolicy="no-referrer"
                      className="max-h-72 mx-auto rounded object-contain"
                    />
                  </div>
                  <div className="px-3.5 py-2 border-t border-[#243045] bg-[#111827] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#94A3B8] truncate">
                      {activeEntry.fileName || (activeEntry.svgMarkup ? 'ベクターSVG' : '画像')}
                    </span>
                    <div className="flex items-center gap-3">
                      {activeMediaUrl && activeMime?.startsWith('image/') && (
                        <button
                          type="button"
                          disabled={extractingId === activeEntry.id}
                          onClick={() => void handleExtractBrief()}
                          className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40"
                        >
                          {extractingId === activeEntry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>AIで画風・プロット抽出</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDownloadActive}
                        className="flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>DL</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Audio Player + AI Transcribe */}
              {activeIsAudio && activeMediaUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#111827] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-[#F8FAFC] truncate">
                      <FileAudio className="w-4 h-4 text-[#38BDF8] shrink-0" />
                      <span className="truncate">{activeEntry.fileName || '音声ファイル'}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        disabled={transcribingId === activeEntry.id}
                        onClick={() => void handleTranscribe()}
                        className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40"
                      >
                        {transcribingId === activeEntry.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>AI文字起こし</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadActive}
                        className="text-[#E6EDF7] hover:text-[#38BDF8]"
                      >
                        DL
                      </button>
                    </div>
                  </div>
                  <audio controls src={activeMediaUrl} className="w-full h-9" />
                </div>
              )}

              {/* PDF / Binary File */}
              {!activeIsImage && !activeIsAudio && activeMediaUrl && (
                <div className="border border-[#243045] rounded-lg bg-[#111827] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span className="truncate text-[#F8FAFC]">{activeEntry.fileName || '添付ファイル'}</span>
                    {activeEntry.fileSize && (
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        ({Math.max(1, Math.round(activeEntry.fileSize / 1024))} KB)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {activeIsPdf && (
                      <button
                        type="button"
                        disabled={extractingId === activeEntry.id}
                        onClick={() => void handleExtractBrief()}
                        className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40"
                      >
                        {extractingId === activeEntry.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>PDF要約抽出</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadActive}
                      className="flex items-center gap-1 text-[#E6EDF7] hover:text-[#38BDF8]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>元ファイルDL</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Continuity Notes */}
              {activeEntry.continuityNotes && (
                <section className="border border-[#33435E] rounded-lg bg-[#111A2D] p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#38BDF8]">
                    プロット・画風・一貫性引き継ぎ設定
                  </div>
                  <MarkdownView content={activeEntry.continuityNotes} />
                </section>
              )}

              {/* Transcript */}
              {activeEntry.transcript && (
                <section className="border border-[#243045] rounded-lg bg-[#111827] p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#F8FAFC]">音声文字起こし</div>
                  <p className="text-xs text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
                    {activeEntry.transcript}
                  </p>
                </section>
              )}

              <MarkdownView content={activeEntry.content} />

              {activeEntry.tags.length > 0 && (
                <div className="pt-3 border-t border-[#243045] text-xs text-[#94A3B8]">
                  タグ: {activeEntry.tags.map((t) => `#${t}`).join(' · ')}
                </div>
              )}

              {activeEntry.citations && activeEntry.citations.length > 0 && (
                <div className="pt-3 border-t border-[#243045] space-y-1.5">
                  <div className="text-xs font-medium text-[#94A3B8]">Web出典リンク</div>
                  {activeEntry.citations.map((c, idx) => (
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
