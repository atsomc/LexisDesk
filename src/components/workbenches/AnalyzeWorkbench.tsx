import { useState } from 'react';
import { BookPlus, Check, Copy, GitCompareArrows, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callAnalyzeApi } from '../../lib/api';
import { CATEGORY_LABELS } from '../../types/lexis';
import { MarkdownView } from '../MarkdownView';

type AnalyzeMode = 'compare' | 'synthesize' | 'summarize' | 'translate';

const MODE_OPTIONS: Array<{ id: AnalyzeMode; label: string }> = [
  { id: 'compare', label: '複数比較' },
  { id: 'synthesize', label: '統合ドキュメント' },
  { id: 'summarize', label: '要点要約' },
  { id: 'translate', label: '翻訳' },
];

const LANGUAGES = ['日本語', '英語', '中国語（簡体字）', '韓国語', 'ドイツ語'];

interface CustomSource {
  id: string;
  label: string;
  sourceService: string;
  content: string;
}

export function AnalyzeWorkbench({ compact = false }: { compact?: boolean }) {
  const {
    entries,
    compareEntryIds,
    setCompareEntryIds,
    analysisHistory,
    setAnalysisHistory,
    openSaveModal,
    showToast,
  } = useLexis();

  const [mode, setMode] = useState<AnalyzeMode>('compare');
  const [targetLang, setTargetLang] = useState('英語');
  const [customInstruction, setCustomInstruction] = useState('');
  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [showAddText, setShowAddText] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftService, setDraftService] = useState('外部AI貼り付け');
  const [draftContent, setDraftContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedEntries = compareEntryIds
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));

  const toggleSelectEntry = (id: string) => {
    setCompareEntryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 6 ? [...prev, id] : prev
    );
  };

  const handleAddCustomSource = () => {
    if (!draftContent.trim()) return;
    setCustomSources((prev) => [
      ...prev,
      {
        id: `raw-${Date.now().toString(36)}`,
        label: draftLabel.trim() || `自由入力ソース ${prev.length + 1}`,
        sourceService: draftService.trim() || '手動貼り付け',
        content: draftContent.trim(),
      },
    ]);
    setDraftLabel('');
    setDraftContent('');
    setShowAddText(false);
  };

  const totalSourcesCount = selectedEntries.length + customSources.length;

  const handleRun = async () => {
    if (totalSourcesCount === 0 || loading) return;
    if ((mode === 'compare' || mode === 'synthesize') && totalSourcesCount < 2) {
      setError('複数比較・統合には2件以上の辞書エントリまたはテキストを選択してください。');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const items: Array<{ label: string; key?: string; sourceService?: string; content: string }> = [
        ...selectedEntries.map((e) => ({
          label: e.title,
          key: e.key,
          sourceService: e.sourceService,
          content: e.content,
        })),
        ...customSources.map((s) => ({
          label: s.label,
          sourceService: s.sourceService,
          content: s.content,
        })),
      ];

      const res = await callAnalyzeApi({
        mode,
        targetLang: mode === 'translate' ? targetLang : undefined,
        customInstruction: customInstruction.trim() || undefined,
        items,
      });

      setAnalysisHistory((prev) => [
        {
          id: `ana-${Date.now().toString(36)}`,
          mode,
          targetLang: mode === 'translate' ? targetLang : undefined,
          sourceLabels: items.map((i) => (i.key ? `@${i.key}` : i.label)),
          sourceEntryIds: selectedEntries.map((e) => e.id),
          text: res.text,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '分析の実行に失敗しました。');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('分析結果をコピーしました', 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5 overflow-x-auto">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === opt.id
                  ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'translate' && (
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              aria-label="翻訳先言語"
              className="bg-[#0B111E] border border-[#243045] rounded px-2.5 py-1 text-xs text-[#E6EDF7] focus:border-[#38BDF8] focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}へ翻訳
                </option>
              ))}
            </select>
          )}
          {analysisHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setAnalysisHistory([])}
              className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {!compact && <span>履歴クリア</span>}
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
        {/* Source Selection Panel */}
        <section className="border border-[#243045] rounded-lg bg-[#111827] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                対象ソース選択 <span className="font-mono tabular-nums text-[#38BDF8] ml-1">({totalSourcesCount}/6)</span>
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                共通ディクショナリーのエントリや外部AIの回答を複数選び、横断比較・統合・要約・翻訳を実行できます。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddText((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] rounded text-[#E6EDF7] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>自由テキスト追加</span>
            </button>
          </div>

          {/* Dictionary Entry Selector Grid */}
          {entries.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
              {entries.map((entry) => {
                const selected = compareEntryIds.includes(entry.id);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => toggleSelectEntry(entry.id)}
                    className={`text-left px-3 py-2 rounded border transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#182234] border-[#38BDF8] text-[#F8FAFC]'
                        : 'bg-[#0B111E] border-[#243045] text-[#CBD5E1] hover:border-[#33435E]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{entry.title}</div>
                      <div className="text-[11px] text-[#94A3B8] font-mono truncate">
                        @{entry.key} · {CATEGORY_LABELS[entry.category]}
                      </div>
                    </div>
                    <span className="text-xs font-mono shrink-0 text-[#38BDF8]">
                      {selected ? '選択中' : '+選択'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Custom Pasted Sources */}
          {customSources.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {customSources.map((src) => (
                <div
                  key={src.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-[#0E1525] border border-[#243045] text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#E6EDF7]">{src.label}</span>
                    <span className="text-[#64748B] mx-1.5">·</span>
                    <span className="text-[#94A3B8]">{src.sourceService}</span>
                    <span className="text-[#64748B] mx-1.5">·</span>
                    <span className="text-[#64748B] font-mono tabular-nums">{src.content.length}文字</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomSources((prev) => prev.filter((item) => item.id !== src.id))}
                    className="text-[#94A3B8] hover:text-[#F8FAFC]"
                    aria-label="自由テキストソースを削除"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Inline Custom Source Composer */}
          {showAddText && (
            <div className="p-3 rounded bg-[#0B111E] border border-[#33435E] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  placeholder="ラベル（例: ChatGPTの回答案）"
                  className="bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                />
                <input
                  type="text"
                  value={draftService}
                  onChange={(e) => setDraftService(e.target.value)}
                  placeholder="出力元（例: ChatGPT / Claude）"
                  className="bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                />
              </div>
              <textarea
                rows={3}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="比較・要約・翻訳したいテキストを貼り付けてください"
                className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7] resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddText(false)}
                  className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#E6EDF7]"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomSource}
                  disabled={!draftContent.trim()}
                  className="px-3 py-1.5 text-xs bg-[#182234] hover:bg-[#1E2B42] border border-[#38BDF8] text-[#38BDF8] rounded disabled:opacity-40"
                >
                  ソースに追加
                </button>
              </div>
            </div>
          )}

          {/* Optional Instruction + Execute Button */}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="追加の比較観点や出力指定（任意：例「コストと開発速度の軸で比較」）"
              className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-md px-3 py-2 text-xs text-[#E6EDF7] placeholder-[#64748B]"
            />
            <button
              type="button"
              disabled={loading || totalSourcesCount === 0}
              onClick={() => void handleRun()}
              className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCompareArrows className="w-3.5 h-3.5" />}
              <span>{MODE_OPTIONS.find((m) => m.id === mode)?.label}を実行</span>
            </button>
          </div>
        </section>

        {error && (
          <div className="px-4 py-3 border border-[#DC2626]/50 rounded-lg bg-[#DC2626]/10 text-xs text-[#FCA5A5] flex items-center justify-between gap-3">
            <span>エラー: {error}</span>
            <button type="button" onClick={() => setError(null)} className="text-[#F8FAFC] underline shrink-0">
              閉じる
            </button>
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2.5 px-4 py-3 border border-[#243045] rounded-lg bg-[#111827] text-sm text-[#94A3B8]">
            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
            <span>{totalSourcesCount}件のソースを横断分析しています…</span>
          </div>
        )}

        {/* Analysis History Output */}
        {analysisHistory.map((record) => {
          const modeLabel = MODE_OPTIONS.find((m) => m.id === record.mode)?.label ?? record.mode;
          const timeLabel = new Date(record.createdAt).toLocaleString('ja-JP', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <article key={record.id} className="border border-[#243045] rounded-lg bg-[#111827]">
              <div className="px-4 py-2.5 border-b border-[#243045] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#94A3B8] min-w-0 truncate">
                  <span className="font-semibold text-[#F8FAFC]">{modeLabel}</span>
                  {record.targetLang && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{record.targetLang}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{timeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono truncate">対象: {record.sourceLabels.join(', ')}</span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(record.id, record.text)}
                    className="flex items-center gap-1 text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                  >
                    {copiedId === record.id ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>コピー</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openSaveModal({
                        title: `${modeLabel}: ${record.sourceLabels.slice(0, 2).join(' × ')}`,
                        content: record.text,
                        category: 'analysis',
                        sourceService: `LexisDesk ${modeLabel}`,
                        relatedIds: record.sourceEntryIds,
                        autoSuggest: true,
                      })
                    }
                    className="flex items-center gap-1 font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                  >
                    <BookPlus className="w-3.5 h-3.5" />
                    <span>辞書へ登録</span>
                  </button>
                </div>
              </div>

              <div className="px-4 py-3.5">
                <MarkdownView content={record.text} />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
