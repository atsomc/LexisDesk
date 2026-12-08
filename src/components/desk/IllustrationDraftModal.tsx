import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Image as ImageIcon,
  Loader2,
  MapPin,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callSuggestIllustrationsApi,
  entriesToContextPayload,
  extractMediaAttachments,
  toProjectBiblePayload,
} from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import type { IllustrationDraftProposal } from '../../types/lexis';

const STYLE_PRESETS = [
  'シネマティック・映画的な光と影',
  '淡い水彩・ノスタルジック',
  '繊細なアニメ塗り・透明感',
  'モノクロ線画＋差し色1色',
];

function buildEntryContentFromProposal(proposal: IllustrationDraftProposal): string {
  return [
    `### ${proposal.slotLabel}`,
    proposal.sceneSummary,
    '',
    `- **おすすめ挿入位置**: ${proposal.placementHint}`,
    `- **配色パレット**: ${proposal.palette.join(' / ')}`,
    '',
    '### 本番画像生成用プロンプト（日本語 / ChatGPT・Gemini向け）',
    '```text',
    proposal.promptJa,
    '```',
    '',
    '### 本番画像生成用プロンプト（英語 / Midjourney・Imagen向け）',
    '```text',
    proposal.promptEn,
    '```',
  ].join('\n');
}

function makeRoughKey(idx: number): string {
  const suffix = Math.random().toString(36).slice(2, 5);
  return `rough-cut-${idx + 1}-${suffix}`;
}

export function IllustrationDraftModal() {
  const {
    activeProject,
    activeLinkedStoriesPayload,
    deskEntries,
    attachedEntries,
    imageAssets,
    currentManuscript,
    createEntry,
    insertSnippetToManuscript,
    illustrationDraftModalOpen,
    setIllustrationDraftModalOpen,
    setImagePromptExportSource,
    showToast,
  } = useLexis();

  const [styleHint, setStyleHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposals, setProposals] = useState<IllustrationDraftProposal[]>([]);
  const [promptLangById, setPromptLangById] = useState<Record<string, 'ja' | 'en'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [adoptedById, setAdoptedById] = useState<Record<string, { entryId: string; key: string }>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [zoomedProposal, setZoomedProposal] = useState<IllustrationDraftProposal | null>(null);

  const lastProjectIdRef = useRef<string>(currentManuscript.projectId);
  const autoTriggeredRef = useRef(false);

  const effectiveMaterials = useMemo(
    () => (attachedEntries.length > 0 ? attachedEntries : deskEntries),
    [attachedEntries, deskEntries]
  );

  // Reset cached proposals when switching projects
  useEffect(() => {
    if (lastProjectIdRef.current !== currentManuscript.projectId) {
      lastProjectIdRef.current = currentManuscript.projectId;
      setProposals([]);
      setAdoptedById({});
      setError(null);
      setZoomedProposal(null);
      autoTriggeredRef.current = false;
    }
  }, [currentManuscript.projectId]);

  const handleGenerate = useCallback(
    async (overrideStyle?: string) => {
      if (loading) return;
      const hintToUse = overrideStyle !== undefined ? overrideStyle : styleHint;

      if (
        currentManuscript.body.trim().length < 20 &&
        !currentManuscript.title.trim() &&
        effectiveMaterials.length === 0
      ) {
        setError('挿絵案を提案するには、原稿を少し書くか、タイトル・素材カードを1件以上用意してください。');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await callSuggestIllustrationsApi({
          title: currentManuscript.title,
          body: currentManuscript.body,
          format: currentManuscript.format,
          styleHint: hintToUse.trim() || undefined,
          dictionaryContext: entriesToContextPayload(effectiveMaterials),
          mediaAttachments: extractMediaAttachments(effectiveMaterials, imageAssets),
          projectBible: toProjectBiblePayload(activeProject),
          relatedProjects: activeLinkedStoriesPayload,
        });
        setProposals(res.proposals);
        setAdoptedById({});
        setZoomedProposal(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : '挿絵案の仮生成に失敗しました');
      } finally {
        setLoading(false);
      }
    },
    [
      loading,
      styleHint,
      currentManuscript.title,
      currentManuscript.body,
      currentManuscript.format,
      effectiveMaterials,
      imageAssets,
      activeProject,
      activeLinkedStoriesPayload,
    ]
  );

  // Auto-generate 3 proposals on first open when none are present yet
  useEffect(() => {
    if (!illustrationDraftModalOpen) {
      autoTriggeredRef.current = false;
      setZoomedProposal(null);
      return;
    }
    if (proposals.length === 0 && !loading && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      void handleGenerate();
    }
  }, [illustrationDraftModalOpen, proposals.length, loading, handleGenerate]);

  // Esc key closes zoom view first, then modal
  useEffect(() => {
    if (!illustrationDraftModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (zoomedProposal) {
        setZoomedProposal(null);
      } else {
        setIllustrationDraftModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [illustrationDraftModalOpen, zoomedProposal, setIllustrationDraftModalOpen]);

  if (!illustrationDraftModalOpen) return null;

  const handleCopyPrompt = async (proposal: IllustrationDraftProposal) => {
    const lang = promptLangById[proposal.id] ?? 'ja';
    const text = lang === 'en' ? proposal.promptEn : proposal.promptJa;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(proposal.id);
      showToast(
        `${proposal.title} の${lang === 'en' ? '英語' : '日本語'}プロンプトをコピーしました`,
        'success'
      );
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === proposal.id ? null : prev));
      }, 1600);
    } catch {
      showToast('クリップボードへのコピーに失敗しました', 'error');
    }
  };

  const saveProposalToDesk = async (
    proposal: IllustrationDraftProposal,
    idx: number
  ): Promise<{ entryId: string; key: string }> => {
    const existing = adoptedById[proposal.id];
    if (existing) return existing;

    const created = await createEntry({
      key: makeRoughKey(idx),
      title: proposal.title,
      category: 'visual',
      content: buildEntryContentFromProposal(proposal),
      summary: `${proposal.slotLabel}（仮ラフ） · ${proposal.placementHint}`.slice(0, 88),
      sourceService: 'Gemini 挿絵仮案',
      promptUsed: proposal.promptJa || proposal.promptEn,
      svgMarkup: proposal.svg,
      continuityNotes: proposal.continuityNotes,
      tags: ['挿絵仮案', proposal.slotLabel.slice(0, 12)],
    });

    const record = { entryId: created.id, key: created.key };
    setAdoptedById((prev) => ({ ...prev, [proposal.id]: record }));
    return record;
  };

  const handleAdoptAndInsert = async (proposal: IllustrationDraftProposal, idx: number) => {
    const record = await saveProposalToDesk(proposal, idx);
    insertSnippetToManuscript(`![${proposal.title}](@${record.key})`, proposal.title);
  };

  const handleSaveAll = async () => {
    if (savingAll || proposals.length === 0) return;
    setSavingAll(true);
    try {
      let newlySaved = 0;
      for (let i = 0; i < proposals.length; i += 1) {
        const p = proposals[i];
        if (!adoptedById[p.id]) {
          await saveProposalToDesk(p, i);
          newlySaved += 1;
        }
      }
      if (newlySaved > 0) {
        showToast(`${newlySaved}件の挿絵仮案を書斎デスクへ保存しました`, 'success');
      } else {
        showToast('3案すべてすでにデスクへ保存済みです', 'info');
      }
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="挿絵案3パターン仮生成"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setIllustrationDraftModalOpen(false);
        }
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-[#111827] border border-[#33435E] rounded-lg flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] bg-[#0F172A] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <h2 className="text-sm md:text-base font-semibold text-[#F8FAFC] truncate">
                執筆中の話に合う挿絵案を3つ仮生成
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5 truncate">
              本文・シリーズ設定・既存画風から3カットの構図ラフ（仮SVG）と外部AI用プロンプトを提案します
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIllustrationDraftModalOpen(false)}
            aria-label="閉じる"
            className="p-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Style Direction Controls */}
        <div className="px-5 py-3 border-b border-[#243045] bg-[#0B111E] space-y-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={styleHint}
              onChange={(e) => setStyleHint(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder="画風・雰囲気の希望があれば入力（例: 淡い水彩・夕暮れの港・少し切ない雰囲気）"
              className="flex-1 min-w-[240px] bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#E6EDF7] placeholder:text-[#64748B]"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGenerate()}
              className="px-3.5 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-50 text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : proposals.length > 0 ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{loading ? '3案を構想・描画中…' : proposals.length > 0 ? '別案で再生成' : '3案を仮生成'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#64748B] mr-1">画風プリセット:</span>
            {STYLE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={loading}
                onClick={() => {
                  setStyleHint(preset);
                  void handleGenerate(preset);
                }}
                className="px-2 py-0.5 text-[11px] rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#38BDF8] disabled:opacity-40 whitespace-nowrap"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Main Proposals Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 px-4 py-3 rounded border border-[#DC2626]/50 bg-[#2A1215] text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#243045] bg-[#0B111E] overflow-hidden animate-pulse"
                >
                  <div className="h-[2px] bg-[#EF4444]/60" />
                  <div className="aspect-video bg-[#0F172A] flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2 text-xs text-[#64748B]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#38BDF8]" />
                      <span>カット {idx + 1} の構図ラフを作成中…</span>
                    </div>
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <div className="h-4 w-2/3 bg-[#182234] rounded" />
                    <div className="h-3 w-full bg-[#182234] rounded" />
                    <div className="h-16 w-full bg-[#182234] rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : proposals.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ImageIcon className="w-9 h-9 text-[#475569] mx-auto" />
              <p className="text-sm text-[#CBD5E1]">
                「3案を仮生成」を押すと、物語の流れに沿った3つの挿絵ラフ案とプロンプトがここに並びます。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
              {proposals.map((proposal, idx) => {
                const svgUrl = svgToDataUrl(proposal.svg);
                const promptLang = promptLangById[proposal.id] ?? 'ja';
                const activePromptText = promptLang === 'en' ? proposal.promptEn : proposal.promptJa;
                const adopted = adoptedById[proposal.id];

                return (
                  <article
                    key={proposal.id}
                    className={`rounded-lg border overflow-hidden flex flex-col bg-[#0B111E] ${
                      adopted ? 'border-[#10B981]/70' : 'border-[#243045]'
                    }`}
                  >
                    {/* Visual Category Top Accent Line */}
                    <div className="h-[2px] w-full bg-[#EF4444] shrink-0" aria-hidden="true" />

                    {/* Rough Storyboard SVG Preview */}
                    <button
                      type="button"
                      onClick={() => setZoomedProposal(proposal)}
                      aria-label={`${proposal.title}のラフを拡大表示`}
                      className="relative aspect-video w-full bg-[#090F1A] border-b border-[#1E293B] block cursor-zoom-in group focus:outline-none"
                    >
                      <img
                        src={svgUrl}
                        alt={proposal.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain block group-hover:opacity-90 transition-opacity"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#0B111E]/90 border border-[#33435E] text-[10px] font-medium text-[#F87171]">
                        案 {idx + 1} · {proposal.slotLabel}
                      </span>
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#0B111E]/85 border border-[#33435E] text-[10px] text-[#CBD5E1] opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                        <ZoomIn className="w-3 h-3 text-[#38BDF8]" />
                        <span>拡大</span>
                      </span>
                    </button>

                    {/* Details + Prompt + Actions */}
                    <div className="p-3.5 flex-1 flex flex-col gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#F8FAFC] leading-snug">
                            {proposal.title}
                          </h3>
                          {adopted && (
                            <span className="text-[11px] font-mono text-[#34D399] whitespace-nowrap shrink-0">
                              @{adopted.key}
                            </span>
                          )}
                        </div>

                        {/* Recommended Placement */}
                        <div className="flex items-start gap-1.5 text-[11px] text-[#38BDF8]">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{proposal.placementHint}</span>
                        </div>

                        <p className="text-xs text-[#CBD5E1] leading-relaxed">
                          {proposal.sceneSummary}
                        </p>

                        {/* Palette SVG Bar + HEX Codes (no inline style) */}
                        <div className="flex items-center gap-2 pt-0.5">
                          <svg
                            viewBox={`0 0 ${Math.max(1, proposal.palette.length) * 24} 10`}
                            className="w-24 h-2.5 rounded overflow-hidden border border-[#243045] shrink-0"
                            aria-hidden="true"
                          >
                            {proposal.palette.map((hex, pIdx) => (
                              <rect
                                key={hex + pIdx}
                                x={pIdx * 24}
                                y={0}
                                width={24}
                                height={10}
                                fill={hex}
                              />
                            ))}
                          </svg>
                          <span className="text-[10px] font-mono text-[#64748B] truncate">
                            {proposal.palette.join(' ')}
                          </span>
                        </div>
                      </div>

                      {/* External AI Prompt Box (JA / EN switch + copy) */}
                      <div className="rounded border border-[#243045] bg-[#111827] p-2.5 space-y-2 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex rounded border border-[#243045] bg-[#0B111E] p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() =>
                                setPromptLangById((prev) => ({ ...prev, [proposal.id]: 'ja' }))
                              }
                              className={`px-2 py-0.5 rounded whitespace-nowrap ${
                                promptLang === 'ja'
                                  ? 'bg-[#182234] text-[#F8FAFC] font-medium'
                                  : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                              }`}
                            >
                              日本語プロンプト
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPromptLangById((prev) => ({ ...prev, [proposal.id]: 'en' }))
                              }
                              className={`px-2 py-0.5 rounded whitespace-nowrap ${
                                promptLang === 'en'
                                  ? 'bg-[#182234] text-[#F8FAFC] font-medium'
                                  : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                              }`}
                            >
                              英語(MJ/Imagen)
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleCopyPrompt(proposal)}
                            className="text-[11px] text-[#38BDF8] hover:text-[#7DD3FC] flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            {copiedId === proposal.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#34D399]" />
                                <span className="text-[#34D399]">コピー済</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>コピー</span>
                              </>
                            )}
                          </button>
                        </div>

                        <p className="text-[11px] font-mono text-[#CBD5E1] leading-relaxed line-clamp-4 break-words">
                          {activePromptText}
                        </p>
                      </div>

                      {/* Adopt Actions */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void saveProposalToDesk(proposal, idx)}
                          className={`px-2.5 py-1.5 rounded border text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                            adopted
                              ? 'bg-[#0F2419] border-[#10B981]/60 text-[#86EFAC]'
                              : 'bg-[#111827] hover:bg-[#182234] border-[#33435E] text-[#E6EDF7]'
                          }`}
                        >
                          {adopted ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>仮保存済</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
                              <span>デスクへ仮保存</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleAdoptAndInsert(proposal, idx)}
                          className="px-2.5 py-1.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>原稿へ仮挿入</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setImagePromptExportSource({
                            title: proposal.title,
                            slotLabel: proposal.slotLabel,
                            placementHint: proposal.placementHint,
                            sceneSummary: proposal.sceneSummary,
                            continuityNotes: proposal.continuityNotes,
                            promptJa: proposal.promptJa,
                            promptEn: proposal.promptEn,
                            palette: proposal.palette,
                            previewUrl: svgUrl,
                            entryId: adopted?.entryId,
                            entryKey: adopted?.key,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-[#38BDF8]/50 bg-[#0F1C2E] hover:bg-[#182234] text-[#38BDF8] text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>構図を調整して各AI用プロンプト書き出し</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#94A3B8]">
            仮保存したカードで外部AI用プロンプトを使って本番画像を作ったあと、カードの「本番画像に差し替え」を押すと本文の挿絵も自動で切り替わります。
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {proposals.length > 0 && (
              <button
                type="button"
                disabled={savingAll || loading}
                onClick={() => void handleSaveAll()}
                className="px-3 py-1.5 rounded border border-[#33435E] bg-[#182234] hover:bg-[#243045] disabled:opacity-40 text-xs font-medium text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
              >
                {savingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
                )}
                <span>3案まとめてデスクへ仮保存</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIllustrationDraftModalOpen(false)}
              className="px-3 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-xs text-[#CBD5E1] whitespace-nowrap"
            >
              閉じる
            </button>
          </div>
        </div>
      </div>

      {/* Inline Rough Zoom Overlay */}
      {zoomedProposal && (
        <div
          className="fixed inset-0 z-60 bg-black/90 flex flex-col items-center justify-center p-6"
          onClick={() => setZoomedProposal(null)}
        >
          <div
            className="max-w-5xl w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="text-[#F8FAFC] font-semibold">
                {zoomedProposal.slotLabel} · {zoomedProposal.title}
              </div>
              <button
                type="button"
                onClick={() => setZoomedProposal(null)}
                className="px-2.5 py-1 rounded border border-[#33435E] bg-[#111827] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>拡大を閉じる</span>
              </button>
            </div>
            <img
              src={svgToDataUrl(zoomedProposal.svg)}
              alt={zoomedProposal.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain rounded-lg border border-[#33435E] bg-[#090F1A]"
            />
            <p className="text-xs text-[#CBD5E1]">{zoomedProposal.sceneSummary}</p>
          </div>
        </div>
      )}
    </div>
  );
}
