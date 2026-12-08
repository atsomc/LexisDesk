import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileAudio,
  FileText,
  GitCompareArrows,
  MessageSquareText,
  Pin,
  Plus,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { svgToDataUrl } from '../../lib/svgUrl';
import { CATEGORY_LABELS, type DictionaryCategory } from '../../types/lexis';
import { DropzoneBar } from './DropzoneBar';

const FILTER_TABS: Array<{ id: 'all' | DictionaryCategory; label: string }> = [
  { id: 'all', label: 'すべて' },
  { id: 'visual', label: '画像' },
  { id: 'audio', label: '音声' },
  { id: 'file', label: '書類' },
  { id: 'chatlog', label: '会話ログ' },
  { id: 'text', label: '文章' },
  { id: 'research', label: '調査' },
  { id: 'external', label: '外部' },
];

export function DictionaryDock() {
  const {
    scopedEntries,
    activeProject,
    imageAssets,
    attachedEntryIds,
    toggleAttachEntry,
    togglePinEntry,
    setInspectedEntryId,
    sendEntriesToAnalyze,
    openHandoffModal,
    setLayoutMode,
    setDockOpen,
    openSaveModal,
    showToast,
  } = useLexis();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | DictionaryCategory>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedEntries
      .filter((e) => {
        if (category !== 'all' && e.category !== category) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.key.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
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

  const toggleSelectCheck = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 6 ? [...prev, id] : prev
    );
  };

  const handleCopyContent = async (id: string, content: string, key: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      showToast(`@${key} の本文をコピーしました`, 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  return (
    <aside className="w-full lg:w-[348px] shrink-0 border-l border-[#243045] bg-[#111827] flex flex-col h-full min-h-0">
      {/* Dock Header */}
      <div className="px-3.5 py-2.5 border-b border-[#243045] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-[#38BDF8] shrink-0" />
          <h2 className="text-xs font-semibold text-[#F8FAFC] truncate">
            {activeProject ? activeProject.name : '共通ディクショナリー'}
          </h2>
          <span className="font-mono tabular-nums text-xs text-[#94A3B8] shrink-0">
            ({scopedEntries.length})
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLayoutMode('dictionary')}
            className="text-xs text-[#38BDF8] hover:underline whitespace-nowrap"
          >
            全画面
          </button>
          <button
            type="button"
            onClick={() => setDockOpen(false)}
            className="text-[#94A3B8] hover:text-[#F8FAFC] p-0.5"
            aria-label="辞書ドックを閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compact Drag-and-Drop + Search & Filters */}
      <div className="p-3 border-b border-[#243045] space-y-2.5 shrink-0 bg-[#0E1525]">
        <DropzoneBar compact onIngested={(id) => setInspectedEntryId(id)} />

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="@キー・見出し・プロット・文字起こしを検索"
            className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded pl-8 pr-2.5 py-1.5 text-xs text-[#E6EDF7] placeholder-[#64748B]"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                category === tab.id
                  ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-select Compare & Cross-Model Handoff Action Strip */}
      {selectedIds.length > 0 && (
        <div className="px-3 py-2 border-b border-[#38BDF8]/30 bg-[#142236] flex items-center justify-between gap-2 text-xs shrink-0">
          <span className="text-[#E6EDF7] font-mono tabular-nums">{selectedIds.length}件</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[#94A3B8] hover:text-[#F8FAFC] px-1"
            >
              解除
            </button>
            <button
              type="button"
              onClick={() => {
                openHandoffModal(selectedIds);
                setSelectedIds([]);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-[#182234] border border-[#38BDF8]/60 text-[#38BDF8] font-medium rounded whitespace-nowrap"
            >
              <Share2 className="w-3 h-3" />
              <span>他AI共有</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sendEntriesToAnalyze(selectedIds);
                setSelectedIds([]);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-[#38BDF8] text-[#0B111E] font-semibold rounded whitespace-nowrap"
            >
              <GitCompareArrows className="w-3 h-3" />
              <span>比較へ</span>
            </button>
          </div>
        </div>
      )}

      {/* Entries List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#243045] min-h-0">
        {filtered.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-xs text-[#94A3B8]">
              {scopedEntries.length === 0
                ? 'この案件にはまだ素材がありません。上の枠へ画像・音声・書類をドロップするか手動登録してください。'
                : '条件に一致するエントリが見つかりません。'}
            </p>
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
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-[#182234] border border-[#33435E] text-[#38BDF8] rounded hover:bg-[#1E2B42]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>エントリを手動追加</span>
            </button>
          </div>
        ) : (
          filtered.map((entry) => {
            const isAttached = attachedEntryIds.includes(entry.id);
            const isChecked = selectedIds.includes(entry.id);
            const assetId = entry.mediaAssetId || entry.imageAssetId;
            const mediaUrl = assetId ? imageAssets[assetId] : undefined;
            const isImageAsset = Boolean(
              entry.svgMarkup || (mediaUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId))
            );
            const isAudioAsset = Boolean(mediaUrl && entry.mediaMimeType?.startsWith('audio/'));
            const thumbUrl = entry.svgMarkup ? svgToDataUrl(entry.svgMarkup) : isImageAsset ? mediaUrl : undefined;

            return (
              <div
                key={entry.id}
                className={`px-3.5 py-3 transition-colors hover:bg-[#162033] ${
                  isAttached ? 'bg-[#132033]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectCheck(entry.id)}
                      aria-label={`${entry.title} を選択`}
                      className="mt-1 accent-[#38BDF8] rounded cursor-pointer shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => setInspectedEntryId(entry.id)}
                      className="text-left min-w-0"
                    >
                      <div className="text-xs font-semibold text-[#F8FAFC] hover:text-[#38BDF8] transition-colors truncate">
                        {entry.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] mt-0.5 truncate">
                        <span className="font-mono text-[#38BDF8]">@{entry.key}</span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[entry.category]}</span>
                        {entry.continuityNotes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#CBD5E1]">プロット付</span>
                          </>
                        )}
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => togglePinEntry(entry.id)}
                    className={`p-1 shrink-0 transition-colors ${
                      entry.pinned ? 'text-[#D97706]' : 'text-[#64748B] hover:text-[#94A3B8]'
                    }`}
                    aria-label={entry.pinned ? 'ピン留め解除' : 'ピン留め'}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>

                {thumbUrl && (
                  <button
                    type="button"
                    onClick={() => setInspectedEntryId(entry.id)}
                    className="mt-2 block w-full rounded overflow-hidden border border-[#243045] bg-[#0B111E]"
                  >
                    <img
                      src={thumbUrl}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-24 object-cover"
                    />
                  </button>
                )}

                {isAudioAsset && mediaUrl && (
                  <div className="mt-2 bg-[#0B111E] border border-[#243045] rounded p-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] mb-1 px-1">
                      <FileAudio className="w-3 h-3 text-[#38BDF8]" />
                      <span className="truncate">{entry.fileName || '音声クリップ'}</span>
                    </div>
                    <audio controls src={mediaUrl} className="w-full h-7" />
                  </div>
                )}

                {!thumbUrl && !isAudioAsset && (entry.category === 'file' || entry.category === 'chatlog') && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    {entry.category === 'chatlog' ? (
                      <MessageSquareText className="w-3 h-3 text-[#38BDF8] shrink-0" />
                    ) : (
                      <FileText className="w-3 h-3 text-[#38BDF8] shrink-0" />
                    )}
                    <span className="truncate">
                      {entry.fileName || (entry.chatTurns ? `${entry.chatTurns.length}ターン会話ログ` : entry.sourceService)}
                    </span>
                  </div>
                )}

                <p className="text-xs text-[#94A3B8] mt-1.5 line-clamp-2 leading-relaxed">
                  {entry.summary}
                </p>

                <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[#243045]/60 text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleAttachEntry(entry.id)}
                    className={`font-medium whitespace-nowrap transition-colors ${
                      isAttached ? 'text-[#16A34A]' : 'text-[#38BDF8] hover:text-[#7DD3FC]'
                    }`}
                  >
                    {isAttached ? '✓ 引用中（解除）' : '+ プロンプトへ引用'}
                  </button>

                  <div className="flex items-center gap-2.5 text-[#94A3B8] shrink-0">
                    <button
                      type="button"
                      onClick={() => openHandoffModal([entry.id])}
                      className="hover:text-[#38BDF8]"
                      title="他AIサービスへ共有"
                    >
                      共有
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyContent(entry.id, entry.content, entry.key)}
                      className="hover:text-[#F8FAFC] flex items-center gap-1"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-[#16A34A]" /> : <Copy className="w-3 h-3" />}
                      <span>コピー</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectedEntryId(entry.id)}
                      className="hover:text-[#F8FAFC]"
                    >
                      詳細
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
