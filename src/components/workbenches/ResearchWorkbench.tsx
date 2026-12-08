import { useState } from 'react';
import { BookPlus, Check, Copy, ExternalLink, Globe, Loader2, Search, Trash2 } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callResearchApi, entriesToContextPayload, toProjectBiblePayload } from '../../lib/api';
import { ContextBar } from '../ContextBar';
import { MarkdownView } from '../MarkdownView';

type ResearchFocus = 'overview' | 'trends' | 'technical' | 'market';

const FOCUS_OPTIONS: Array<{ id: ResearchFocus; label: string }> = [
  { id: 'overview', label: '総合調査' },
  { id: 'trends', label: '最新トレンド' },
  { id: 'technical', label: '技術仕様' },
  { id: 'market', label: '市場・競合' },
];

export function ResearchWorkbench({ compact = false }: { compact?: boolean }) {
  const {
    activeProject,
    researchHistory,
    setResearchHistory,
    attachedEntries,
    openSaveModal,
    showToast,
  } = useLexis();

  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<ResearchFocus>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleResearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);

    try {
      const res = await callResearchApi({
        query: q,
        focus,
        dictionaryContext: entriesToContextPayload(attachedEntries),
        projectBible: toProjectBiblePayload(activeProject),
      });

      const record = {
        id: `res-${Date.now().toString(36)}`,
        query: q,
        focus,
        text: res.text,
        citations: res.citations,
        searchQueries: res.searchQueries,
        referencedKeys: attachedEntries.map((e) => e.key),
        createdAt: new Date().toISOString(),
      };
      setResearchHistory((prev) => [record, ...prev]);
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Web検索リサーチに失敗しました。');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('調査レポートをコピーしました', 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const quickQueries = [
    '2026年の生成AIマルチエージェントおよびデスクトップ統合ツールの最新動向',
    'エンタープライズ向けナレッジベース・RAGと個人用AIハブの主要プレイヤー比較',
    'ローカルファーストWebアプリにおけるIndexedDBとブラウザストレージ容量の最新仕様',
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5 overflow-x-auto">
          {FOCUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFocus(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                focus === opt.id
                  ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {researchHistory.length > 0 && (
          <button
            type="button"
            onClick={() => setResearchHistory([])}
            className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {!compact && <span>履歴クリア</span>}
          </button>
        )}
      </div>

      {/* Search Input Bar */}
      <div className="px-4 py-3 border-b border-[#243045] bg-[#0E1525] shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleResearch();
                }
              }}
              placeholder="最新Web情報を検索してレポート化（例: 主要AIサービスの最新料金・API比較）"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-md pl-9 pr-3 py-2 text-sm text-[#E6EDF7] placeholder-[#64748B]"
            />
          </div>
          <button
            type="button"
            disabled={loading || !query.trim()}
            onClick={() => void handleResearch()}
            className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            <span>検索調査</span>
          </button>
        </div>
      </div>

      {/* Results List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
        {loading && (
          <div className="flex items-center gap-2.5 px-4 py-3 border border-[#243045] rounded-lg bg-[#111827] text-sm text-[#94A3B8]">
            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
            <span>Google検索を実行し、出典URL付きのリサーチレポートを作成しています…</span>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 border border-[#DC2626]/50 rounded-lg bg-[#DC2626]/10 text-xs text-[#FCA5A5] flex items-center justify-between gap-3">
            <span>エラー: {error}</span>
            <button type="button" onClick={() => setError(null)} className="text-[#F8FAFC] underline shrink-0">
              閉じる
            </button>
          </div>
        )}

        {researchHistory.length === 0 && !loading ? (
          <div className="max-w-2xl mx-auto py-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Web検索連携の最新リサーチ</h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Google検索と連動し、最新の一次情報と出典URLを自動抽出してレポートを生成します。調査結果は出典リンクごと共通ディクショナリーへ保存でき、対話や比較分析へそのまま引き継げます。
              </p>
            </div>
            <div className="divide-y divide-[#243045] border border-[#243045] rounded-lg bg-[#111827]">
              {quickQueries.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void handleResearch(q)}
                  className="w-full text-left px-4 py-3 text-sm text-[#E6EDF7] hover:bg-[#182234] transition-colors flex items-center justify-between gap-3"
                >
                  <span className="truncate">{q}</span>
                  <span className="text-xs text-[#38BDF8] whitespace-nowrap shrink-0">調査開始</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          researchHistory.map((item) => {
            const timeLabel = new Date(item.createdAt).toLocaleString('ja-JP', {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <article key={item.id} className="border border-[#243045] rounded-lg bg-[#111827]">
                <div className="px-4 py-3 border-b border-[#243045] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F8FAFC] truncate">{item.query}</h3>
                    <div className="flex items-center gap-2 text-xs text-[#94A3B8] mt-0.5">
                      <span>{FOCUS_OPTIONS.find((f) => f.id === item.focus)?.label ?? item.focus}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{timeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">出典 {item.citations.length}件</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, item.text)}
                      className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                    >
                      {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>コピー</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openSaveModal({
                          title: item.query.slice(0, 36),
                          content: item.text,
                          category: 'research',
                          sourceService: 'LexisDesk Webリサーチ',
                          promptUsed: item.query,
                          citations: item.citations,
                          autoSuggest: true,
                        })
                      }
                      className="flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                    >
                      <BookPlus className="w-3.5 h-3.5" />
                      <span>出典ごと辞書へ登録</span>
                    </button>
                  </div>
                </div>

                <div className="px-4 py-3.5">
                  <MarkdownView content={item.text} />
                </div>

                {item.citations.length > 0 && (
                  <div className="px-4 py-3 border-t border-[#243045] bg-[#0E1525]/70">
                    <div className="text-xs font-medium text-[#94A3B8] mb-2">参照元・出典URL</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                      {item.citations.map((cit, i) => {
                        let domain = cit.uri;
                        try {
                          domain = new URL(cit.uri).hostname;
                        } catch {
                          // fallback
                        }
                        return (
                          <a
                            key={cit.uri + i}
                            href={cit.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#111827] border border-[#243045] hover:border-[#38BDF8]/60 text-xs transition-colors"
                          >
                            <span className="text-[#E6EDF7] truncate">{cit.title}</span>
                            <span className="flex items-center gap-1 font-mono text-[#64748B] shrink-0">
                              <span className="max-w-[110px] truncate">{domain}</span>
                              <ExternalLink className="w-3 h-3 text-[#38BDF8]" />
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      <ContextBar compact={compact} />
    </div>
  );
}
