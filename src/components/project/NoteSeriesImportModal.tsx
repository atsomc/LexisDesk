import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callImportNoteSeriesApi,
  callListNoteMagazineEpisodesApi,
  callListNoteMagazinesApi,
  classifyExternalUrl,
  type NoteImportEpisode,
  type NoteMagazineEpisodeSummary,
  type NoteMagazinesListResponse,
  type NoteMagazineSummary,
} from '../../lib/api';
import type { ProjectSourceLink } from '../../types/lexis';

const CREATOR_URL_STORAGE_KEY = 'lexisdesk_note_creator_url_v1';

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
    commitBatchNoteMagazines,
    showToast,
  } = useLexis();

  const [sourceTab, setSourceTab] = useState<'magazine' | 'urls'>('magazine');

  // Magazine sync state
  const [creatorUrlInput, setCreatorUrlInput] = useState(() => {
    try {
      return localStorage.getItem(CREATOR_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [fetchingMagazines, setFetchingMagazines] = useState(false);
  const [magazineData, setMagazineData] = useState<NoteMagazinesListResponse | null>(null);
  const [magazineSearch, setMagazineSearch] = useState('');
  const [selectedMagazineKeys, setSelectedMagazineKeys] = useState<string[]>([]);
  const [expandedMagKey, setExpandedMagKey] = useState<string | null>(null);
  const [episodesByMagKey, setEpisodesByMagKey] = useState<
    Record<string, NoteMagazineEpisodeSummary[]>
  >({});
  const [loadingEpisodesKey, setLoadingEpisodesKey] = useState<string | null>(null);
  const [linkSequential, setLinkSequential] = useState(true);
  const [appendDraftOnBatch, setAppendDraftOnBatch] = useState(false);
  const [batchSyncing, setBatchSyncing] = useState(false);
  const [deepLoadingMagKey, setDeepLoadingMagKey] = useState<string | null>(null);

  // Direct URL paste & deep import options
  const [noteUrlsRaw, setNoteUrlsRaw] = useState('');
  const [chatUrlsRaw, setChatUrlsRaw] = useState('');
  const [includeImages, setIncludeImages] = useState(true);
  const [extractSummaries, setExtractSummaries] = useState(true);
  const [extractBible, setExtractBible] = useState(true);

  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Preview state returned from server (deep import)
  const [seriesName, setSeriesName] = useState('');
  const [nextEpisodeTitle, setNextEpisodeTitle] = useState('');
  const [continuityBible, setContinuityBible] = useState('');
  const [episodes, setEpisodes] = useState<NoteImportEpisode[]>([]);
  const [partialErrors, setPartialErrors] = useState<Array<{ url: string; message: string }>>([]);
  const [createNextDraftOnPreview, setCreateNextDraftOnPreview] = useState(true);
  const [previewMagazineUrl, setPreviewMagazineUrl] = useState<string | undefined>(undefined);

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

  const filteredMagazines = useMemo(() => {
    const list = magazineData?.magazines ?? [];
    const q = magazineSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q)
    );
  }, [magazineData, magazineSearch]);

  if (!noteImportModalOpen) return null;

  const handleFetchMagazines = async () => {
    const trimmed = creatorUrlInput.trim();
    if (!trimmed) {
      setErrorMsg('note.com のクリエイターページURL（例: https://note.com/ユーザー名/magazines）を入力してください。');
      return;
    }
    setFetchingMagazines(true);
    setErrorMsg(null);
    try {
      const res = await callListNoteMagazinesApi(trimmed);
      setMagazineData(res);
      setSelectedMagazineKeys([]);
      setExpandedMagKey(null);
      try {
        localStorage.setItem(CREATOR_URL_STORAGE_KEY, trimmed);
      } catch {
        // ignore storage quota errors
      }
      if (res.magazines.length === 0) {
        setErrorMsg('公開されているマガジンが見つかりませんでした。');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'マガジン一覧の取得に失敗しました');
    } finally {
      setFetchingMagazines(false);
    }
  };

  const toggleSelectMagazine = (key: string) => {
    setSelectedMagazineKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const ensureMagazineEpisodes = async (
    mag: NoteMagazineSummary
  ): Promise<NoteMagazineEpisodeSummary[]> => {
    const cached = episodesByMagKey[mag.key];
    if (cached) return cached;
    const res = await callListNoteMagazineEpisodesApi(mag.key, mag.creatorUrlname);
    setEpisodesByMagKey((prev) => ({ ...prev, [mag.key]: res.episodes }));
    return res.episodes;
  };

  const handleToggleExpandMagazine = async (mag: NoteMagazineSummary) => {
    if (expandedMagKey === mag.key) {
      setExpandedMagKey(null);
      return;
    }
    setExpandedMagKey(mag.key);
    if (!episodesByMagKey[mag.key]) {
      setLoadingEpisodesKey(mag.key);
      setErrorMsg(null);
      try {
        await ensureMagazineEpisodes(mag);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '収録話の取得に失敗しました');
      } finally {
        setLoadingEpisodesKey(null);
      }
    }
  };

  const handleBatchSyncMagazines = async () => {
    if (!magazineData || selectedMagazineKeys.length === 0 || batchSyncing) return;
    setBatchSyncing(true);
    setErrorMsg(null);
    try {
      const byKey = new Map(magazineData.magazines.map((m) => [m.key, m]));
      const orderedItems: Array<{
        magazine: NoteMagazineSummary;
        episodes: NoteMagazineEpisodeSummary[];
      }> = [];

      for (const key of selectedMagazineKeys) {
        const mag = byKey.get(key);
        if (!mag) continue;
        const eps = await ensureMagazineEpisodes(mag);
        if (eps.length > 0) {
          orderedItems.push({ magazine: mag, episodes: eps });
        }
      }

      if (orderedItems.length === 0) {
        setErrorMsg('選択したマガジンに公開記事が見つかりませんでした。');
        return;
      }

      commitBatchNoteMagazines({
        items: orderedItems,
        linkSequential,
        createNextDraftOnLast: appendDraftOnBatch,
      });
      setSelectedMagazineKeys([]);
      setNoteImportModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'マガジンの一括連携に失敗しました');
    } finally {
      setBatchSyncing(false);
    }
  };

  const handleDeepImportMagazine = async (mag: NoteMagazineSummary) => {
    if (deepLoadingMagKey || loading) return;
    setDeepLoadingMagKey(mag.key);
    setErrorMsg(null);
    try {
      const eps = await ensureMagazineEpisodes(mag);
      if (eps.length === 0) {
        setErrorMsg(`「${mag.name}」に公開記事が見つかりませんでした。`);
        return;
      }
      const res = await callImportNoteSeriesApi({
        urls: eps.map((e) => e.sourceUrl),
        includeImages,
        extractSummaries,
        extractBible,
        preferredSeriesName: mag.name,
      });
      setEpisodes(res.episodes);
      setPartialErrors(res.errors ?? []);
      setSeriesName(mag.name || res.suggestedSeriesName || '連載シリーズ');
      setNextEpisodeTitle(
        res.suggestedNextEpisodeTitle || `第${res.episodes.length + 1}話（作成中）`
      );
      setContinuityBible(
        res.continuityBible || (mag.description ? `【マガジン概要】\n${mag.description}` : '')
      );
      setCreateNextDraftOnPreview(false);
      setPreviewMagazineUrl(mag.magazineUrl);
      setStep('preview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'マガジンの詳細取り込みに失敗しました');
    } finally {
      setDeepLoadingMagKey(null);
    }
  };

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
        res.suggestedNextEpisodeTitle || `第${res.episodes.length + 1}話（作成中）`
      );
      setContinuityBible(res.continuityBible || '');
      setCreateNextDraftOnPreview(true);
      setPreviewMagazineUrl(undefined);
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
        createNextDraft: createNextDraftOnPreview,
        magazineUrl: previewMagazineUrl,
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
  const singleSelectedMag =
    selectedMagazineKeys.length === 1 && magazineData
      ? magazineData.magazines.find((m) => m.key === selectedMagazineKeys[0]) ?? null
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="noteマガジン連携・過去話の一括取り込み"
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-[#111827] border border-[#33435E] rounded-lg overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpenCheck className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <h2 className="text-sm font-semibold text-[#F8FAFC] truncate">
              noteマガジン連携・過去話の一括取り込み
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

        {/* Source Mode Switcher (Step 1 only) */}
        {step === 'input' && (
          <div className="px-5 pt-3 border-b border-[#243045] bg-[#0E1525] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSourceTab('magazine');
                setErrorMsg(null);
              }}
              className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors ${
                sourceTab === 'magazine'
                  ? 'border-[#38BDF8] text-[#F8FAFC]'
                  : 'border-transparent text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>マガジン一覧から連携</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceTab('urls');
                setErrorMsg(null);
              }}
              className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors ${
                sourceTab === 'urls'
                  ? 'border-[#38BDF8] text-[#F8FAFC]'
                  : 'border-transparent text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>記事URLを直接貼付</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {step === 'input' && sourceTab === 'magazine' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-[#E6EDF7] mb-1">
                  noteクリエイターのマガジン一覧URL（または個別マガジンURL）
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={creatorUrlInput}
                    onChange={(e) => {
                      setCreatorUrlInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleFetchMagazines();
                      }
                    }}
                    placeholder="https://note.com/machi43/magazines"
                    className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#F8FAFC]"
                  />
                  <button
                    type="button"
                    disabled={fetchingMagazines || !creatorUrlInput.trim()}
                    onClick={() => void handleFetchMagazines()}
                    className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {fetchingMagazines ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>取得中…</span>
                      </>
                    ) : (
                      <>
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>マガジンを取得</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-1.5">
                  1つのnoteマガジンを1つの「プロジェクト＝シリーズ」として取り込みます。複数選ぶと、選んだ順番（前巻 → 次巻）に自動連結されます。
                </p>
              </div>

              {magazineData && (
                <div className="space-y-3">
                  <div className="bg-[#0B111E] border border-[#243045] rounded px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F8FAFC]">
                        {magazineData.creator.nickname}
                        <span className="text-[#94A3B8] font-normal ml-1.5 font-mono">
                          @{magazineData.creator.urlname}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94A3B8] tabular-nums mt-0.5">
                        公開マガジン {magazineData.magazines.length}件を取得 · 選択中 {selectedMagazineKeys.length}件
                      </div>
                    </div>

                    <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                      <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={magazineSearch}
                        onChange={(e) => setMagazineSearch(e.target.value)}
                        placeholder="マガジン名で絞り込み…"
                        className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded pl-8 pr-2.5 py-1.5 text-xs text-[#E6EDF7]"
                      />
                    </div>
                  </div>

                  {/* Magazine Cards */}
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {filteredMagazines.map((mag) => {
                      const selIdx = selectedMagazineKeys.indexOf(mag.key);
                      const isSelected = selIdx !== -1;
                      const isExpanded = expandedMagKey === mag.key;
                      const magEpisodes = episodesByMagKey[mag.key];
                      const isLoadingThisEps = loadingEpisodesKey === mag.key;
                      const isDeepLoadingThis = deepLoadingMagKey === mag.key;

                      return (
                        <div
                          key={mag.key}
                          className={`rounded-md border transition-colors ${
                            isSelected
                              ? 'bg-[#0F1C2E] border-[#38BDF8]'
                              : 'bg-[#0B111E] border-[#243045] hover:border-[#33435E]'
                          }`}
                        >
                          <div className="p-2.5 flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleSelectMagazine(mag.key)}
                              aria-label={`${mag.name}を選択`}
                              className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 text-[11px] font-bold border transition-colors ${
                                isSelected
                                  ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B111E]'
                                  : 'border-[#475569] text-transparent hover:border-[#38BDF8]'
                              }`}
                            >
                              {isSelected ? selIdx + 1 : <Check className="w-3 h-3" />}
                            </button>

                            {mag.coverUrl && (
                              <img
                                src={mag.coverUrl}
                                alt={mag.name}
                                referrerPolicy="no-referrer"
                                className="w-14 h-10 object-cover rounded border border-[#243045] shrink-0"
                              />
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleSelectMagazine(mag.key)}
                                  className="text-left text-xs font-semibold text-[#F8FAFC] hover:text-[#38BDF8] truncate max-w-[340px]"
                                >
                                  {mag.name}
                                </button>
                                <div className="flex items-center gap-2 text-[11px] shrink-0">
                                  <span className="text-[#94A3B8] tabular-nums">
                                    全{mag.noteCount}話
                                  </span>
                                  <a
                                    href={mag.magazineUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#64748B] hover:text-[#38BDF8]"
                                    title="noteで開く"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              </div>

                              {mag.description && (
                                <p className="text-[11px] text-[#94A3B8] line-clamp-2 mt-1 leading-relaxed">
                                  {mag.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleExpandMagazine(mag)}
                                  className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-0.5"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                  <span>収録話を見る</span>
                                </button>
                                <span className="text-[#33435E]">·</span>
                                <button
                                  type="button"
                                  disabled={Boolean(deepLoadingMagKey) || batchSyncing}
                                  onClick={() => void handleDeepImportMagazine(mag)}
                                  className="text-[11px] text-[#38BDF8] hover:underline disabled:opacity-40 flex items-center gap-1"
                                >
                                  {isDeepLoadingThis ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>本文・挿絵をAI解析中…</span>
                                    </>
                                  ) : (
                                    <>
                                      <Sparkles className="w-3 h-3" />
                                      <span>この1巻を詳細AI解析で取込</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-3 pb-2.5 pt-1.5 border-t border-[#1E293B] space-y-1">
                              {isLoadingThisEps ? (
                                <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] py-1">
                                  <Loader2 className="w-3 h-3 animate-spin text-[#38BDF8]" />
                                  <span>収録話を読み込み中…</span>
                                </div>
                              ) : magEpisodes && magEpisodes.length > 0 ? (
                                magEpisodes.map((ep, idx) => (
                                  <div
                                    key={ep.noteKey}
                                    className="flex items-center justify-between gap-2 text-[11px] py-0.5"
                                  >
                                    <span className="text-[#CBD5E1] truncate">
                                      <span className="text-[#38BDF8] font-mono mr-1.5 tabular-nums">
                                        {idx + 1}.
                                      </span>
                                      {ep.title}
                                    </span>
                                    <a
                                      href={ep.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#64748B] hover:text-[#38BDF8] shrink-0"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </div>
                                ))
                              ) : (
                                <p className="text-[11px] text-[#64748B]">公開記事が見つかりませんでした。</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Batch Sync Options */}
                  <div className="bg-[#0B111E] border border-[#243045] rounded p-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={linkSequential}
                          onChange={(e) => setLinkSequential(e.target.checked)}
                          className="accent-[#38BDF8]"
                        />
                        <span>選択した番号順（1 → 2 → 3…）にシリーズ同士を矢印連結する</span>
                      </label>
                      {selectedMagazineKeys.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSelectedMagazineKeys((prev) => [...prev].reverse())}
                          className="text-[11px] text-[#38BDF8] hover:underline"
                        >
                          選択順を逆転
                        </button>
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={appendDraftOnBatch}
                        onChange={(e) => setAppendDraftOnBatch(e.target.checked)}
                        className="accent-[#38BDF8]"
                      />
                      <span>最後のマガジンの末尾に「作成中の次話（点線枠）」を自動追加する</span>
                    </label>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded bg-[#2A1215] border border-[#DC2626] text-xs text-[#FCA5A5] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </>
          ) : step === 'input' ? (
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
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    プロジェクト（＝シリーズ）名
                  </label>
                  <input
                    type="text"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-2 text-xs text-[#94A3B8] mb-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createNextDraftOnPreview}
                      onChange={(e) => setCreateNextDraftOnPreview(e.target.checked)}
                      className="accent-[#38BDF8]"
                    />
                    <span>作成中の次話（第{episodes.length + 1}話）も追加</span>
                  </label>
                  <input
                    type="text"
                    disabled={!createNextDraftOnPreview}
                    value={nextEpisodeTitle}
                    onChange={(e) => setNextEpisodeTitle(e.target.value)}
                    className="w-full bg-[#0B111E] disabled:opacity-40 border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-1.5 text-xs text-[#F8FAFC]"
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
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {step === 'preview' ? (
            <button
              type="button"
              disabled={committing}
              onClick={() => setStep('input')}
              className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              選択画面に戻る
            </button>
          ) : (
            <span className="text-[11px] text-[#64748B]">
              公開noteマガジン・公開記事のみ自動取得（ログイン不要）
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || committing || batchSyncing || Boolean(deepLoadingMagKey)}
              onClick={() => setNoteImportModalOpen(false)}
              className="px-3.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              キャンセル
            </button>

            {step === 'input' && sourceTab === 'magazine' ? (
              <>
                {singleSelectedMag && (
                  <button
                    type="button"
                    disabled={batchSyncing || Boolean(deepLoadingMagKey)}
                    onClick={() => void handleDeepImportMagazine(singleSelectedMag)}
                    className="px-3 py-1.5 bg-[#111827] hover:bg-[#1E293B] border border-[#38BDF8]/60 text-[#38BDF8] font-medium text-xs rounded flex items-center gap-1.5"
                  >
                    {deepLoadingMagKey ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>AI解析中…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>詳細AI解析で取込</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={
                    batchSyncing ||
                    Boolean(deepLoadingMagKey) ||
                    selectedMagazineKeys.length === 0
                  }
                  onClick={() => void handleBatchSyncMagazines()}
                  className="px-4 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded flex items-center gap-1.5"
                >
                  {batchSyncing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>マガジン連携中…</span>
                    </>
                  ) : (
                    <>
                      <Layers className="w-3.5 h-3.5" />
                      <span>
                        選択した{selectedMagazineKeys.length}件をシリーズ連携（高速）
                      </span>
                    </>
                  )}
                </button>
              </>
            ) : step === 'input' ? (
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
                    <span>
                      {createNextDraftOnPreview
                        ? `デスクへ反映して第${episodes.length + 1}話を開く`
                        : `完結シリーズとして反映（全${episodes.length}話）`}
                    </span>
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
