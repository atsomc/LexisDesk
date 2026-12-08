import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callImportNoteSeriesApi,
  classifyExternalUrl,
  type NoteImportEpisode,
} from '../../lib/api';
import type { ProjectSourceLink } from '../../types/lexis';

function extractUrlsFromText(raw: string): string[] {
  const matches = raw.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  const unique: string[] = [];
  for (const m of matches) {
    const clean = m.replace(/[、。.,)）\]」]+$/, '');
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique;
}

export function NoteSeriesImportModal() {
  const {
    noteImportModalOpen,
    setNoteImportModalOpen,
    commitImportedNoteSeries,
    showToast,
  } = useLexis();

  const [noteUrlsRaw, setNoteUrlsRaw] = useState('');
  const [chatUrlsRaw, setChatUrlsRaw] = useState('');
  const [includeImages, setIncludeImages] = useState(true);
  const [extractSummaries, setExtractSummaries] = useState(true);
  const [extractBible, setExtractBible] = useState(true);

  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Preview state returned from server
  const [seriesName, setSeriesName] = useState('');
  const [nextEpisodeTitle, setNextEpisodeTitle] = useState('');
  const [continuityBible, setContinuityBible] = useState('');
  const [episodes, setEpisodes] = useState<NoteImportEpisode[]>([]);
  const [partialErrors, setPartialErrors] = useState<Array<{ url: string; message: string }>>([]);

  useEffect(() => {
    if (!noteImportModalOpen) return;
    setStep('input');
    setErrorMsg(null);
    setPartialErrors([]);
  }, [noteImportModalOpen]);

  const parsedNoteUrls = useMemo(
    () =>
      extractUrlsFromText(noteUrlsRaw).filter((u) => {
        const info = classifyExternalUrl(u);
        return info.valid && info.service === 'note';
      }),
    [noteUrlsRaw]
  );

  const parsedChatLinks = useMemo(() => {
    const urls = extractUrlsFromText(chatUrlsRaw);
    const items: Array<Omit<ProjectSourceLink, 'id'>> = [];
    for (const u of urls) {
      const info = classifyExternalUrl(u);
      if (!info.valid) continue;
      items.push({
        label: info.defaultLabel,
        service: info.service,
        kind: info.kind,
        url: info.safeUrl,
      });
    }
    return items;
  }, [chatUrlsRaw]);

  if (!noteImportModalOpen) return null;

  const handleFetchAndAnalyze = async () => {
    if (parsedNoteUrls.length === 0) {
      setErrorMsg('有効な note.com の記事URL（https://note.com/.../n/...）を1件以上貼り付けてください。');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await callImportNoteSeriesApi({
        urls: parsedNoteUrls,
        includeImages,
        extractSummaries,
        extractBible,
      });
      setEpisodes(res.episodes);
      setPartialErrors(res.errors ?? []);
      setSeriesName(res.suggestedSeriesName || '連載シリーズ');
      setNextEpisodeTitle(
        res.suggestedNextEpisodeTitle || `第${res.episodes.length + 1}話（執筆中）`
      );
      setContinuityBible(res.continuityBible || '');
      setStep('preview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'note記事の取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateEpisodeSummary = (idx: number, nextSummary: string) => {
    setEpisodes((prev) =>
      prev.map((ep, i) => (i === idx ? { ...ep, storySummary: nextSummary } : ep))
    );
  };

  const handleCommit = async () => {
    if (episodes.length === 0 || committing) return;
    setCommitting(true);
    try {
      await commitImportedNoteSeries({
        seriesName,
        nextEpisodeTitle,
        continuityBible,
        episodes,
        sourceLinks: parsedChatLinks,
      });
      setNoteUrlsRaw('');
      setChatUrlsRaw('');
      setEpisodes([]);
      setNoteImportModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '取り込みの反映に失敗しました', 'error');
    } finally {
      setCommitting(false);
    }
  };

  const totalImages = episodes.reduce((sum, ep) => sum + ep.images.length, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="note過去話URLの一括取り込みと次話デスク準備"
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-[#111827] border border-[#33435E] rounded-lg overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpenCheck className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <h2 className="text-sm font-semibold text-[#F8FAFC] truncate">
              note過去話URLから一括取り込み＆次話デスク準備
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setNoteImportModalOpen(false)}
            className="text-[#94A3B8] hover:text-[#F8FAFC]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {step === 'input' ? (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-[#E6EDF7]">
                    1. 公開済みnote記事のURL（第1話から順番に貼り付け・改行またはスペース区切り）
                  </label>
                  <span className="text-[11px] text-[#38BDF8] tabular-nums">
                    検出: {parsedNoteUrls.length}話
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={noteUrlsRaw}
                  onChange={(e) => {
                    setNoteUrlsRaw(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder={
                    'https://note.com/ユーザー名/n/第1話のID\nhttps://note.com/ユーザー名/n/第2話のID\nhttps://note.com/ユーザー名/n/第3話のID'
                  }
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
                />
                <p className="text-[11px] text-[#94A3B8] mt-1">
                  公開記事の本文・見出し画像・挿絵を取得し、過去話（完結）とすべて紐づいた次話（例：第4話）を一括作成します。
                </p>
              </div>

              {/* Extraction Options */}
              <div className="bg-[#0B111E] border border-[#243045] rounded p-3.5 space-y-2">
                <div className="text-xs font-medium text-[#E6EDF7]">自動抽出・取り込み項目</div>
                <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={extractSummaries}
                    onChange={(e) => setExtractSummaries(e.target.checked)}
                    className="accent-[#38BDF8]"
                  />
                  <span>各話のあらすじと時系列の流れをGeminiで自動抽出</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={extractBible}
                    onChange={(e) => setExtractBible(e.target.checked)}
                    className="accent-[#38BDF8]"
                  />
                  <span>登場人物・世界観・文体・未回収伏線の共通設定を自動抽出</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeImages}
                    onChange={(e) => setIncludeImages(e.target.checked)}
                    className="accent-[#38BDF8]"
                  />
                  <span>note記事内の見出し画像・挿絵も書斎デスクへ自動取り込み</span>
                </label>
              </div>

              {/* External Chat Thread URLs */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-[#E6EDF7]">
                    2. 併用しているGemini / ChatGPTのチャットURL（任意・複数貼付可）
                  </label>
                  <span className="text-[11px] text-[#94A3B8] tabular-nums">
                    {parsedChatLinks.length}件検出
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={chatUrlsRaw}
                  onChange={(e) => setChatUrlsRaw(e.target.value)}
                  placeholder={
                    'https://gemini.google.com/app/...\nhttps://chatgpt.com/c/...\n（公開共有リンク /share/... もそのまま貼れます）'
                  }
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
                />
                {parsedChatLinks.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {parsedChatLinks.map((item, i) => (
                      <div
                        key={i}
                        className="text-[11px] text-[#CBD5E1] flex items-center justify-between gap-2 bg-[#0B111E] border border-[#1E293B] rounded px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Link2 className="w-3 h-3 text-[#38BDF8] shrink-0" />
                          <span className="font-medium text-[#F8FAFC] shrink-0">{item.label}</span>
                          <span className="text-[#64748B] truncate font-mono">{item.url}</span>
                        </div>
                        <span className="text-[#94A3B8] shrink-0">
                          {item.kind === 'private-chat'
                            ? '元スレッド直リンク保存'
                            : item.kind === 'public-share'
                              ? 'リンク保存＋本文取込対応'
                              : '参照リンク保存'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded bg-[#2A1215] border border-[#DC2626] text-xs text-[#FCA5A5] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </>
          ) : (
            <>
              {partialErrors.length > 0 && (
                <div className="p-3 rounded bg-[#2A1A10] border border-[#D97706] text-xs text-[#FDE68A] space-y-1">
                  <div className="font-semibold">一部のURLを取得できませんでした（取得できた記事のみで続行できます）</div>
                  {partialErrors.map((e, i) => (
                    <div key={i} className="text-[11px] font-mono break-all">
                      {e.url} — {e.message}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">シリーズ名（連作グループ）</label>
                  <input
                    type="text"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    新しく作成する次話のタイトル（第{episodes.length + 1}話）
                  </label>
                  <input
                    type="text"
                    value={nextEpisodeTitle}
                    onChange={(e) => setNextEpisodeTitle(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  自動抽出された共通設定バイブル（登場人物・世界観・文体・伏線）
                </label>
                <textarea
                  rows={5}
                  value={continuityBible}
                  onChange={(e) => setContinuityBible(e.target.value)}
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7] leading-relaxed"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F8FAFC]">
                    取り込まれた過去話（{episodes.length}話 · 挿絵 {totalImages}点）
                  </span>
                  <span className="text-[11px] text-[#94A3B8]">
                    各話のあらすじは編集できます
                  </span>
                </div>

                {episodes.map((ep, idx) => (
                  <div
                    key={ep.noteKey}
                    className="bg-[#0B111E] border border-[#243045] rounded p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="font-semibold text-[#F8FAFC] truncate">
                        第{ep.episodeNumber}話：{ep.title}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#94A3B8] shrink-0 tabular-nums">
                        <span>{ep.body.length.toLocaleString()}文字</span>
                        <span>·</span>
                        <span>挿絵 {ep.images.length}点</span>
                        <a
                          href={ep.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#38BDF8] hover:underline flex items-center gap-0.5"
                        >
                          <span>記事</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={ep.storySummary}
                      onChange={(e) => handleUpdateEpisodeSummary(idx, e.target.value)}
                      className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#CBD5E1] leading-relaxed"
                    />

                    {ep.images.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {ep.images.map((img, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-2 bg-[#111827] border border-[#243045] rounded p-1.5 pr-2.5"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-9 object-cover rounded"
                            />
                            <div className="text-[11px] text-[#CBD5E1] flex items-center gap-1 max-w-[160px] truncate">
                              <ImageIcon className="w-3 h-3 text-[#38BDF8] shrink-0" />
                              <span className="truncate">{img.isEyecatch ? '見出し挿絵' : `本文挿絵${i}`}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex items-center justify-between gap-2 shrink-0">
          {step === 'preview' ? (
            <button
              type="button"
              disabled={committing}
              onClick={() => setStep('input')}
              className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              URL入力に戻る
            </button>
          ) : (
            <span className="text-[11px] text-[#64748B]">
              公開note記事のみ自動取得 · 非公開チャットは直リンクとして安全保存
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || committing}
              onClick={() => setNoteImportModalOpen(false)}
              className="px-3.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              キャンセル
            </button>

            {step === 'input' ? (
              <button
                type="button"
                disabled={loading || parsedNoteUrls.length === 0}
                onClick={() => void handleFetchAndAnalyze()}
                className="px-4 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>記事取得＆Gemini解析中…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>過去話({parsedNoteUrls.length})を取り込んで解析</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={committing || episodes.length === 0}
                onClick={() => void handleCommit()}
                className="px-4 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5"
              >
                {committing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>デスクを構築中…</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>デスクへ反映して第{episodes.length + 1}話を開く</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
