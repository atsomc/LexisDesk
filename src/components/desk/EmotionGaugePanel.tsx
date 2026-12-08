import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callPredictEmotionApi,
  computeTextFingerprint,
  toProjectBiblePayload,
} from '../../lib/api';
import type { EmotionForecast, ReaderEmotionScores } from '../../types/lexis';

interface AxisConfig {
  key: keyof ReaderEmotionScores;
  shortLabel: string;
  fullLabel: string;
  polarity: 'positive' | 'risk';
}

const AXES: AxisConfig[] = [
  { key: 'engaging', shortLabel: '面白い', fullLabel: '面白い（引き込み）', polarity: 'positive' },
  { key: 'wantMore', shortLabel: 'また読みたい', fullLabel: 'また読みたい（次話期待）', polarity: 'positive' },
  { key: 'empathy', shortLabel: '共感・余韻', fullLabel: '共感・余韻', polarity: 'positive' },
  { key: 'boredomRisk', shortLabel: '飽きリスク', fullLabel: '飽きた（中だるみ・離脱リスク）', polarity: 'risk' },
  { key: 'dislikeRisk', shortLabel: '嫌い・違和感', fullLabel: '嫌い・違和感（反発リスク）', polarity: 'risk' },
];

function getBarFillClass(axis: AxisConfig, score: number): string {
  if (axis.polarity === 'positive') {
    if (score >= 75) return 'fill-[#16A34A]';
    if (score >= 45) return 'fill-[#38BDF8]';
    return 'fill-[#64748B]';
  }
  if (axis.key === 'dislikeRisk') {
    if (score >= 45) return 'fill-[#DC2626]';
    if (score >= 25) return 'fill-[#D97706]';
    return 'fill-[#475569]';
  }
  // boredomRisk
  if (score >= 65) return 'fill-[#DC2626]';
  if (score >= 40) return 'fill-[#D97706]';
  return 'fill-[#475569]';
}

function getScoreTextClass(axis: AxisConfig, score: number): string {
  if (axis.polarity === 'positive') {
    if (score >= 75) return 'text-[#86EFAC]';
    if (score >= 45) return 'text-[#38BDF8]';
    return 'text-[#94A3B8]';
  }
  if (axis.key === 'dislikeRisk') {
    if (score >= 45) return 'text-[#FCA5A5]';
    if (score >= 25) return 'text-[#FCD34D]';
    return 'text-[#94A3B8]';
  }
  if (score >= 65) return 'text-[#FCA5A5]';
  if (score >= 40) return 'text-[#FCD34D]';
  return 'text-[#94A3B8]';
}

function formatAnalyzedTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function EmotionGaugePanel() {
  const {
    activeProject,
    activeLinkedStoriesPayload,
    currentManuscript,
    updateCurrentManuscript,
    showToast,
  } = useLexis();

  const [analyzing, setAnalyzing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const forecast = currentManuscript.emotionForecast;
  const trimmedBody = currentManuscript.body.trim();
  const canAnalyze = trimmedBody.length >= 20 && !analyzing;

  const currentFingerprint = useMemo(
    () => computeTextFingerprint(currentManuscript.body),
    [currentManuscript.body]
  );

  const isStale = Boolean(forecast && forecast.analyzedBodyHash !== currentFingerprint);

  const handleAnalyze = async () => {
    if (!canAnalyze) return;
    setAnalyzing(true);
    setErrorMsg(null);
    const hadForecastBefore = Boolean(forecast);
    try {
      const res = await callPredictEmotionApi({
        title: currentManuscript.title,
        body: currentManuscript.body,
        format: currentManuscript.format,
        projectBible: toProjectBiblePayload(activeProject),
        relatedProjects: activeLinkedStoriesPayload,
      });

      const nextForecast: EmotionForecast = {
        scores: res.scores,
        axisReasons: res.axisReasons,
        overallVerdict: res.overallVerdict,
        strengths: res.strengths,
        riskSpots: res.riskSpots,
        analyzedBodyHash: computeTextFingerprint(currentManuscript.body),
        analyzedBodyLength: currentManuscript.body.replace(/\s+/g, '').length,
        analyzedAt: new Date().toISOString(),
      };

      updateCurrentManuscript({ emotionForecast: nextForecast });
      if (!hadForecastBefore) {
        setExpanded(true);
      }
      showToast('読者エモーション予測を更新しました', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'エモーション分析に失敗しました';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div
      className="border-b border-[#243045] bg-[#0B111E] px-4 py-2.5 shrink-0"
      aria-label="読者エモーション予測ゲージ"
    >
      {/* Top Row: Label, Status & Manual Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] min-w-0">
          <Activity className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="font-semibold text-[#E6EDF7] whitespace-nowrap">
            読者エモーション予測
          </span>
          <span className="text-[#475569]" aria-hidden="true">
            ·
          </span>
          {analyzing ? (
            <span className="text-[#38BDF8]">読者目線で原稿を診断中…</span>
          ) : forecast ? (
            <span className="text-[#94A3B8] tabular-nums">
              {isStale ? (
                <span className="text-[#FCD34D]">前回分析から原稿が更新されています</span>
              ) : (
                <span>最終分析 {formatAnalyzedTime(forecast.analyzedAt)}</span>
              )}
              {forecast.riskSpots.length > 0 && (
                <>
                  <span className="mx-1.5 text-[#475569]" aria-hidden="true">
                    ·
                  </span>
                  <span>離脱・改善指摘 {forecast.riskSpots.length}件</span>
                </>
              )}
            </span>
          ) : (
            <span className="text-[#64748B]">
              {trimmedBody.length < 20
                ? '本文を20文字以上書くと分析できます'
                : '未分析（ボタンを押して手動チェック）'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!canAnalyze}
            onClick={() => void handleAnalyze()}
            className="px-2.5 py-1 bg-[#111827] hover:bg-[#182234] border border-[#33435E] disabled:opacity-40 text-[#E6EDF7] text-[11px] font-medium rounded flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {analyzing ? (
              <Loader2 className="w-3 h-3 animate-spin text-[#38BDF8]" />
            ) : (
              <RefreshCw className="w-3 h-3 text-[#38BDF8]" />
            )}
            <span>{analyzing ? '分析中…' : forecast ? '再分析' : 'エモーション分析'}</span>
          </button>

          {forecast && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="px-2 py-1 text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <span>{expanded ? '詳細を閉じる' : '詳細・改善案を見る'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline Error Message (retains previous forecast if any) */}
      {errorMsg && (
        <div className="mt-2 px-2.5 py-1.5 rounded bg-[#2A1215] border border-[#DC2626]/50 text-[11px] text-[#FCA5A5]">
          {errorMsg}
        </div>
      )}

      {/* Persistent Compact 5-Axis Mini Gauge Bar */}
      {forecast && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          title="クリックで詳細診断と離脱しやすい箇所のアドバイスを開閉"
          className="mt-2 w-full text-left grid grid-cols-2 sm:grid-cols-5 gap-x-3 gap-y-2 pt-2 border-t border-[#1E293B] hover:opacity-95 transition-opacity"
        >
          {AXES.map((axis) => {
            const val = forecast.scores[axis.key];
            return (
              <div key={axis.key} className="space-y-1 min-w-0">
                <div className="flex items-baseline justify-between gap-1 text-[11px]">
                  <span className="text-[#CBD5E1] truncate">{axis.shortLabel}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold shrink-0 ${getScoreTextClass(
                      axis,
                      val
                    )}`}
                  >
                    {val}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={axis.fullLabel}
                  aria-valuenow={val}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden"
                >
                  <svg
                    viewBox="0 0 100 6"
                    preserveAspectRatio="none"
                    className="w-full h-full block"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      y="0"
                      width={Math.max(2, val)}
                      height="6"
                      rx="3"
                      className={getBarFillClass(axis, val)}
                    />
                  </svg>
                </div>
              </div>
            );
          })}
        </button>
      )}

      {/* Expandable Diagnostics Drawer */}
      {forecast && expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-[#243045] max-h-72 overflow-y-auto space-y-3 pr-1">
          {/* Reader First-Impression Summary + Strengths */}
          <div className="space-y-1.5">
            <p className="text-xs text-[#F8FAFC] leading-relaxed">
              {forecast.overallVerdict || '分析完了しました。各指標と指摘箇所をご確認ください。'}
            </p>
            {forecast.strengths.length > 0 && (
              <div className="text-[11px] text-[#86EFAC] space-y-0.5">
                {forecast.strengths.map((item, idx) => (
                  <p key={idx} className="leading-relaxed">
                    強み · {item}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Detailed 5-Axis Rationale */}
          <div className="pt-2 border-t border-[#1E293B] space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
              <span className="font-semibold text-[#CBD5E1]">エモーション反応の内訳</span>
              <span>ポジティブ3軸は高いほど良好 · リスク2軸は低いほど良好</span>
            </div>
            <div className="divide-y divide-[#1E293B]">
              {AXES.map((axis) => {
                const val = forecast.scores[axis.key];
                const reason = forecast.axisReasons[axis.key];
                return (
                  <div
                    key={axis.key}
                    className="py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
                  >
                    <div className="flex items-center gap-2 shrink-0 sm:w-44">
                      <span className="text-[#E6EDF7] font-medium">{axis.fullLabel}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${getScoreTextClass(
                          axis,
                          val
                        )}`}
                      >
                        {val}/100
                      </span>
                    </div>
                    <p className="text-[#94A3B8] leading-snug flex-1 min-w-0">
                      {reason || '—'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drop-Off & Friction Risk Spots + Actionable Advice */}
          <div className="pt-2 border-t border-[#1E293B] space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]">
              <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
              <span>離脱しやすい箇所・違和感の指摘と改善アドバイス</span>
            </div>

            {forecast.riskSpots.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                大きな離脱・違和感リスクは検出されませんでした。このまま推敲を進められます。
              </p>
            ) : (
              <div className="divide-y divide-[#1E293B]">
                {forecast.riskSpots.map((spot, idx) => {
                  const isSevere =
                    spot.issueType.includes('嫌い') ||
                    spot.issueType.includes('反発') ||
                    spot.issueType.includes('違和');
                  return (
                    <div key={idx} className="py-2 space-y-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            isSevere ? 'text-[#FCA5A5]' : 'text-[#FCD34D]'
                          }`}
                        >
                          {spot.issueType}
                        </span>
                        {spot.excerpt && (
                          <>
                            <span className="text-[#475569]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#CBD5E1] font-mono">「{spot.excerpt}」</span>
                          </>
                        )}
                      </div>
                      {spot.reason && (
                        <p className="text-[#94A3B8] leading-relaxed">理由: {spot.reason}</p>
                      )}
                      {spot.advice && (
                        <p className="text-[#E6EDF7] leading-relaxed">改善案: {spot.advice}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
