import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callRefineImagePromptApi } from '../../lib/api';
import {
  ASPECT_RATIO_PRESETS,
  FRAMING_PRESETS,
  IMAGE_AI_TARGETS,
  LIGHTING_PRESETS,
  buildMultiAiPrompts,
  formatAllPromptsTextPack,
  type BuiltPromptBundle,
  type FramingPreset,
  type ImageAiTarget,
  type ImagePromptOptions,
  type LightingPreset,
  type PromptAspectRatio,
} from '../../lib/imagePromptBuilder';

const QUICK_COMPOSITION_NOTES = [
  '主要人物を右三分割に配置し、左側に余白と背景の奥行きを広げる',
  '手前に象徴的な小物を大きく配置して浅い被写界深度でボカす',
  'カメラを少し引いて空間全体の空気感と光の流れを見せる',
  '人物の視線を画面奥へ向け、物語の余韻と次の展開を感じさせる',
];

const DEFAULT_OPTIONS: ImagePromptOptions = {
  framing: 'default',
  lighting: 'default',
  aspectRatio: '16:9',
  extraCompositionNote: '',
  noText: true,
  includeContinuity: true,
  midjourneyNiji: false,
};

export function ImagePromptExportModal() {
  const {
    activeProject,
    imagePromptExportSource,
    setImagePromptExportSource,
    updateEntry,
    showToast,
  } = useLexis();

  const [selectedAi, setSelectedAi] = useState<ImageAiTarget>('chatgpt');
  const [options, setOptions] = useState<ImagePromptOptions>(DEFAULT_OPTIONS);
  const [aiRefinedBundle, setAiRefinedBundle] = useState<BuiltPromptBundle | null>(null);
  const [manualEdits, setManualEdits] = useState<Partial<Record<ImageAiTarget, string>>>({});
  const [manualNegativeEdit, setManualNegativeEdit] = useState<string | null>(null);
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!imagePromptExportSource) return;
    setSelectedAi('chatgpt');
    setOptions({
      ...DEFAULT_OPTIONS,
      includeContinuity: Boolean(
        imagePromptExportSource.continuityNotes?.trim() || activeProject?.continuityBible?.trim()
      ),
    });
    setAiRefinedBundle(null);
    setManualEdits({});
    setManualNegativeEdit(null);
    setRefineError(null);
    setCopiedKey(null);
  }, [imagePromptExportSource, activeProject?.continuityBible]);

  useEffect(() => {
    if (!imagePromptExportSource) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setImagePromptExportSource(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imagePromptExportSource, setImagePromptExportSource]);

  const effectiveSource = useMemo(() => {
    if (!imagePromptExportSource) return null;
    const mergedContinuity =
      imagePromptExportSource.continuityNotes?.trim() ||
      activeProject?.continuityBible?.trim().slice(0, 260) ||
      '';
    return {
      ...imagePromptExportSource,
      continuityNotes: mergedContinuity,
    };
  }, [imagePromptExportSource, activeProject?.continuityBible]);

  const builtBundle = useMemo(() => {
    if (!effectiveSource) return null;
    return buildMultiAiPrompts(effectiveSource, options, aiRefinedBundle);
  }, [effectiveSource, options, aiRefinedBundle]);

  if (!effectiveSource || !builtBundle) return null;

  const updateOption = <K extends keyof ImagePromptOptions>(key: K, value: ImagePromptOptions[K]) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
    // Clear previous AI refinement & manual overrides so instant template reflects new choices
    setAiRefinedBundle(null);
    setManualEdits({});
    setManualNegativeEdit(null);
  };

  const getActivePromptText = (target: ImageAiTarget): string => {
    const manual = manualEdits[target];
    if (manual !== undefined) return manual;
    if (target === 'sdxl') return builtBundle.sdxlPositive;
    return builtBundle[target];
  };

  const activeNegativeText = manualNegativeEdit ?? builtBundle.sdxlNegative;

  const resolvedFinalBundle: BuiltPromptBundle = {
    chatgpt: manualEdits.chatgpt ?? builtBundle.chatgpt,
    gemini: manualEdits.gemini ?? builtBundle.gemini,
    midjourney: manualEdits.midjourney ?? builtBundle.midjourney,
    copilot: manualEdits.copilot ?? builtBundle.copilot,
    sdxlPositive: manualEdits.sdxl ?? builtBundle.sdxlPositive,
    sdxlNegative: activeNegativeText,
  };

  const activeTargetMeta =
    IMAGE_AI_TARGETS.find((item) => item.id === selectedAi) ?? IMAGE_AI_TARGETS[0];

  // Prefer the project's registered direct AI chat URL if one matches the selected AI
  const matchedSourceLink = activeProject?.sourceLinks?.find(
    (link) => activeTargetMeta.serviceMatch !== 'other' && link.service === activeTargetMeta.serviceMatch
  );
  const launchUrl = matchedSourceLink?.url || activeTargetMeta.defaultUrl;

  const copyText = async (text: string, key: string, toastMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(toastMessage, 'success');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      showToast('クリップボードへのコピーに失敗しました', 'error');
    }
  };

  const handleCopyCurrent = () => {
    const text =
      selectedAi === 'sdxl'
        ? `[Positive]\n${getActivePromptText('sdxl')}\n\n[Negative]\n${activeNegativeText}`
        : getActivePromptText(selectedAi);
    void copyText(text, selectedAi, `${activeTargetMeta.shortLabel} 用プロンプトをコピーしました`);
  };

  const handleCopyAllPack = () => {
    const pack = formatAllPromptsTextPack(effectiveSource, resolvedFinalBundle, options);
    void copyText(pack, 'all', '全5AI分のプロンプトパックをコピーしました');
  };

  const handleDownloadPack = () => {
    const pack = formatAllPromptsTextPack(effectiveSource, resolvedFinalBundle, options);
    const blob = new Blob([pack], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = (effectiveSource.entryKey || effectiveSource.title || 'illustration')
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .slice(0, 32);
    a.download = `${safeSlug}-prompts.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('全AI分のプロンプトを .txt ファイルとして書き出しました', 'success');
  };

  const handleAiRefine = async () => {
    if (refining) return;
    setRefining(true);
    setRefineError(null);
    try {
      const framingMeta = FRAMING_PRESETS.find((f) => f.id === options.framing);
      const lightingMeta = LIGHTING_PRESETS.find((l) => l.id === options.lighting);
      const res = await callRefineImagePromptApi({
        title: effectiveSource.title,
        sceneSummary: effectiveSource.sceneSummary,
        continuityNotes: options.includeContinuity ? effectiveSource.continuityNotes : '',
        basePromptJa: effectiveSource.promptJa,
        basePromptEn: effectiveSource.promptEn,
        palette: effectiveSource.palette,
        framingLabel: framingMeta && framingMeta.id !== 'default' ? `${framingMeta.label} (${framingMeta.ja})` : '',
        lightingLabel:
          lightingMeta && lightingMeta.id !== 'default' ? `${lightingMeta.label} (${lightingMeta.ja})` : '',
        aspectRatio: options.aspectRatio,
        extraCompositionNote: options.extraCompositionNote,
        noText: options.noText,
        midjourneyNiji: options.midjourneyNiji,
      });
      setAiRefinedBundle({
        chatgpt: res.chatgpt,
        gemini: res.gemini,
        midjourney: res.midjourney,
        copilot: res.copilot,
        sdxlPositive: res.sdxlPositive,
        sdxlNegative: res.sdxlNegative,
      });
      setManualEdits({});
      setManualNegativeEdit(null);
      showToast('構図・光の指示を全5AI向けプロンプトへ最適化しました', 'success');
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'プロンプトのAI最適化に失敗しました');
    } finally {
      setRefining(false);
    }
  };

  const handleSavePromptToCard = () => {
    if (!effectiveSource.entryId) return;
    const pack = formatAllPromptsTextPack(effectiveSource, resolvedFinalBundle, options);
    updateEntry(effectiveSource.entryId, {
      promptUsed: resolvedFinalBundle.chatgpt,
      content: pack,
    });
    showToast('書き出した各AI用プロンプトをカードへ保存しました', 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="各生成AI向け画像プロンプト書き出し"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setImagePromptExportSource(null);
        }
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-[#111827] border border-[#33435E] rounded-lg flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#243045] bg-[#0F172A] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <h2 className="text-sm md:text-base font-semibold text-[#F8FAFC] truncate">
                各生成AI向けプロンプト書き出し · {effectiveSource.title}
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5 truncate">
              ラフ構図を見ながらカメラ・光・追加指示を調整し、ChatGPT・Gemini・Midjourney・Copilot・SD用に即書き出しできます
            </p>
          </div>

          <button
            type="button"
            onClick={() => setImagePromptExportSource(null)}
            aria-label="閉じる"
            className="p-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#243045]">
          {/* Left Pane: Rough Visual Reference + Composition & Camera Controls */}
          <div className="lg:col-span-5 p-4 md:p-5 bg-[#0B111E] space-y-4">
            {effectiveSource.previewUrl && (
              <div className="rounded-lg overflow-hidden border border-[#243045] bg-[#090F1A]">
                <img
                  src={effectiveSource.previewUrl}
                  alt={effectiveSource.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-48 object-contain block bg-[#090F1A]"
                />
                {(effectiveSource.sceneSummary || effectiveSource.placementHint) && (
                  <div className="px-3 py-2 border-t border-[#1E293B] bg-[#0F172A] space-y-1">
                    {effectiveSource.placementHint && (
                      <div className="text-[11px] text-[#38BDF8] truncate">
                        配置目安: {effectiveSource.placementHint}
                      </div>
                    )}
                    {effectiveSource.sceneSummary && (
                      <p className="text-[11px] text-[#CBD5E1] line-clamp-2 leading-relaxed">
                        {effectiveSource.sceneSummary}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Composition & Camera Controls */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#CBD5E1] flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>カメラ・構図指定</span>
                  </span>
                  <select
                    value={options.framing}
                    onChange={(e) => updateOption('framing', e.target.value as FramingPreset)}
                    className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                  >
                    {FRAMING_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#CBD5E1] flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                    <span>光・ライティング</span>
                  </span>
                  <select
                    value={options.lighting}
                    onChange={(e) => updateOption('lighting', e.target.value as LightingPreset)}
                    className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7]"
                  >
                    {LIGHTING_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Aspect Ratio Selector */}
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[#CBD5E1]">アスペクト比</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {ASPECT_RATIO_PRESETS.map((ratio) => {
                    const active = options.aspectRatio === ratio.id;
                    return (
                      <button
                        key={ratio.id}
                        type="button"
                        onClick={() => updateOption('aspectRatio', ratio.id as PromptAspectRatio)}
                        className={`px-2 py-1.5 rounded border text-[11px] whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#38BDF8] font-semibold'
                            : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#E6EDF7]'
                        }`}
                      >
                        {ratio.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Freeform Composition Direction */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[#CBD5E1]">
                  追加の構図・配置指示（ラフを見て微調整したい点）
                </label>
                <textarea
                  rows={3}
                  value={options.extraCompositionNote}
                  onChange={(e) => updateOption('extraCompositionNote', e.target.value)}
                  placeholder="例: 人物を少し右寄りに配置し、左奥に夜の港と雨の奥行きを広く見せる。手前にコンパスを大きくボカして配置。"
                  className="w-full resize-none bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7] placeholder:text-[#64748B] leading-relaxed"
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_COMPOSITION_NOTES.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        updateOption(
                          'extraCompositionNote',
                          options.extraCompositionNote.trim()
                            ? `${options.extraCompositionNote.trim()}。${chip}`
                            : chip
                        )
                      }
                      className="px-2 py-0.5 text-[10px] rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#94A3B8] hover:text-[#E6EDF7] text-left"
                    >
                      + {chip.slice(0, 18)}…
                    </button>
                  ))}
                </div>
              </div>

              {/* Output Constraints Checkboxes */}
              <div className="space-y-1.5 pt-1 border-t border-[#1E293B] text-xs text-[#CBD5E1]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.noText}
                    onChange={(e) => updateOption('noText', e.target.checked)}
                    className="rounded border-[#33435E] bg-[#111827] accent-[#38BDF8]"
                  />
                  <span>文字・ロゴ・署名を描画しない指示を自動付与</span>
                </label>
                {effectiveSource.continuityNotes && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.includeContinuity}
                      onChange={(e) => updateOption('includeContinuity', e.target.checked)}
                      className="rounded border-[#33435E] bg-[#111827] accent-[#38BDF8]"
                    />
                    <span>シリーズ・画風の一貫性メモを含める</span>
                  </label>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.midjourneyNiji}
                    onChange={(e) => updateOption('midjourneyNiji', e.target.checked)}
                    className="rounded border-[#33435E] bg-[#111827] accent-[#38BDF8]"
                  />
                  <span>Midjourneyでアニメ・イラスト特化（--niji 6）を使う</span>
                </label>
              </div>

              {/* Optional Gemini AI Refinement Button */}
              <div className="pt-1">
                <button
                  type="button"
                  disabled={refining}
                  onClick={() => void handleAiRefine()}
                  className="w-full px-3 py-2 rounded bg-[#182234] hover:bg-[#243045] border border-[#38BDF8]/60 disabled:opacity-50 text-[#38BDF8] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {refining ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {refining
                      ? '全5AI向けに構図指示を自然文へ最適化中…'
                      : '構図指示を全5AIプロンプトへGemini最適化'}
                  </span>
                </button>
                <p className="text-[10px] text-[#64748B] mt-1">
                  上の設定変更は右欄へ即時反映されます。自由記述の構図指示を自然な英語・各AI構文へ馴染ませたいときに押してください。
                </p>
              </div>

              {refineError && (
                <div className="px-3 py-2 rounded border border-[#DC2626]/50 bg-[#2A1215] text-[11px] text-[#FCA5A5]">
                  {refineError}
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Per-AI Tailored Prompts & Launch */}
          <div className="lg:col-span-7 p-4 md:p-5 bg-[#0E1525] flex flex-col gap-3.5 min-w-0">
            {/* AI Target Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {IMAGE_AI_TARGETS.map((target) => {
                const active = selectedAi === target.id;
                return (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => setSelectedAi(target.id)}
                    className={`px-3 py-1.5 rounded border text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#E6EDF7]'
                    }`}
                  >
                    {target.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Active AI Info + Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[#F8FAFC]">{activeTargetMeta.label}</span>
                <span className="mx-1.5 text-[#475569]">·</span>
                <span className="text-[#94A3B8]">{activeTargetMeta.description}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {aiRefinedBundle && (
                  <span className="text-[11px] text-[#34D399] font-medium whitespace-nowrap">
                    AI最適化済
                  </span>
                )}
                {(manualEdits[selectedAi] !== undefined ||
                  (selectedAi === 'sdxl' && manualNegativeEdit !== null)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualEdits((prev) => {
                        const next = { ...prev };
                        delete next[selectedAi];
                        return next;
                      });
                      if (selectedAi === 'sdxl') setManualNegativeEdit(null);
                    }}
                    className="text-[11px] text-[#94A3B8] hover:text-[#38BDF8] flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>自動生成に戻す</span>
                  </button>
                )}
              </div>
            </div>

            {/* Editable Prompt Output Area */}
            <div className="flex-1 flex flex-col gap-3 min-h-[240px]">
              <div className="flex-1 flex flex-col gap-1">
                {selectedAi === 'sdxl' && (
                  <span className="text-[11px] font-medium text-[#CBD5E1]">Positive Prompt</span>
                )}
                <textarea
                  value={getActivePromptText(selectedAi)}
                  onChange={(e) =>
                    setManualEdits((prev) => ({ ...prev, [selectedAi]: e.target.value }))
                  }
                  className="w-full flex-1 min-h-[200px] resize-none bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-lg p-3.5 font-mono text-xs text-[#E6EDF7] leading-relaxed"
                />
              </div>

              {selectedAi === 'sdxl' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#CBD5E1]">Negative Prompt</span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(activeNegativeText, 'sdxl-neg', 'Negative Promptをコピーしました')
                      }
                      className="text-[#38BDF8] hover:underline flex items-center gap-1"
                    >
                      {copiedKey === 'sdxl-neg' ? (
                        <>
                          <Check className="w-3 h-3 text-[#34D399]" />
                          <span className="text-[#34D399]">コピー済</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Negativeのみコピー</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={activeNegativeText}
                    onChange={(e) => setManualNegativeEdit(e.target.value)}
                    className="w-full resize-none bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-lg p-2.5 font-mono text-xs text-[#CBD5E1] leading-relaxed"
                  />
                </div>
              )}
            </div>

            {/* Primary Per-AI Copy & Launch Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCurrent}
                  className="px-3.5 py-2 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedKey === selectedAi ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === selectedAi
                      ? 'コピーしました'
                      : `${activeTargetMeta.shortLabel} 用プロンプトをコピー`}
                  </span>
                </button>

                <a
                  href={launchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCopyCurrent}
                  className="px-3 py-2 rounded border border-[#33435E] bg-[#182234] hover:bg-[#243045] text-[#F8FAFC] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>
                    {matchedSourceLink
                      ? `コピーして「${matchedSourceLink.label}」を開く`
                      : `コピーして ${activeTargetMeta.shortLabel} を開く`}
                  </span>
                </a>
              </div>

              {effectiveSource.entryId && (
                <button
                  type="button"
                  onClick={handleSavePromptToCard}
                  className="px-2.5 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-xs text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>カードへ記録</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer: Export All AIs Pack */}
        <div className="px-5 py-3 border-t border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAllPack}
              className="px-3 py-1.5 rounded border border-[#33435E] bg-[#182234] hover:bg-[#243045] text-xs text-[#E6EDF7] flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedKey === 'all' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#38BDF8]" />
              )}
              <span>{copiedKey === 'all' ? '全5AI分をコピー済' : '全5AI分まとめてコピー'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPack}
              className="px-3 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-xs text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>プロンプト集(.txt)を書き出し</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setImagePromptExportSource(null)}
            className="px-3 py-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-xs text-[#CBD5E1] whitespace-nowrap"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
