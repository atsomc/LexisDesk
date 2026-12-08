import React, { useState } from 'react';
import { BookPlus, Check, Copy, Download, ImagePlus, Layers, Loader2, Trash2, Upload } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import {
  callVisualApi,
  entriesToContextPayload,
  extractMediaAttachments,
  toProjectBiblePayload,
} from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import { ContextBar } from '../ContextBar';

type VisualStyle = 'diagram' | 'wireframe' | 'infographic' | 'poster' | 'icon';
type AspectRatio = '16:9' | '4:3' | '1:1';

const STYLE_OPTIONS: Array<{ id: VisualStyle; label: string }> = [
  { id: 'diagram', label: '構成図・フロー' },
  { id: 'wireframe', label: 'UIワイヤー' },
  { id: 'infographic', label: 'インフォグラフィック' },
  { id: 'poster', label: 'コンセプトアート' },
  { id: 'icon', label: 'シンボル・アイコン' },
];

export function VisualWorkbench({ compact = false }: { compact?: boolean }) {
  const {
    activeProject,
    visualHistory,
    setVisualHistory,
    attachedEntries,
    imageAssets,
    registerImageAsset,
    openSaveModal,
    showToast,
  } = useLexis();

  const [tab, setTab] = useState<'generate' | 'clip'>('generate');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<VisualStyle>('diagram');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // External image clip state
  const [clipTitle, setClipTitle] = useState('');
  const [clipSource, setClipSource] = useState('Midjourney');
  const [clipPrompt, setClipPrompt] = useState('');
  const [clipPreview, setClipPreview] = useState<string | null>(null);

  const handleGenerate = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || loading) return;

    setLoading(true);
    setError(null);
    try {
      const res = await callVisualApi({
        prompt: text,
        style,
        aspectRatio,
        dictionaryContext: entriesToContextPayload(attachedEntries),
        mediaAttachments: extractMediaAttachments(attachedEntries, imageAssets),
        projectBible: toProjectBiblePayload(activeProject),
      });

      setVisualHistory((prev) => [
        {
          id: `vis-${Date.now().toString(36)}`,
          title: res.title,
          prompt: text,
          style: res.style,
          aspectRatio: res.aspectRatio,
          svg: res.svg,
          externalPromptEn: res.externalPromptEn,
          notesJa: res.notesJa,
          palette: res.palette,
          sourceService: 'LexisDesk ビジュアル作成',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ビジュアル生成に失敗しました。');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadSvg = (title: string, svg: string) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/\s+/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = (title: string, svg: string, ratio: AspectRatio) => {
    const dims = ratio === '16:9' ? [1280, 720] : ratio === '4:3' ? [1200, 900] : [1024, 1024];
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = dims[0];
      canvas.height = dims[1];
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0B111E';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${title.replace(/\s+/g, '_')}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('PNG変換に失敗しました。SVG形式をご利用ください', 'error');
    };
    img.src = url;
  };

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('外部画像AI用プロンプトをコピーしました', 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('コピーに失敗しました', 'error');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('画像ファイル（PNG / JPG / WebP / SVG）を選択してください', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setClipPreview(reader.result);
        if (!clipTitle) {
          setClipTitle(file.name.replace(/\.[^.]+$/, ''));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveClip = async () => {
    if (!clipPreview) return;
    const assetId = await registerImageAsset(clipPreview);
    const title = clipTitle.trim() || '外部画像アセット';
    const record = {
      id: `vis-${Date.now().toString(36)}`,
      title,
      prompt: clipPrompt.trim() || '外部画像AIから取り込んだビジュアル',
      style: 'upload' as const,
      aspectRatio: '16:9' as const,
      imageAssetId: assetId,
      sourceService: `${clipSource}（画像クリップ）`,
      createdAt: new Date().toISOString(),
    };
    setVisualHistory((prev) => [record, ...prev]);

    openSaveModal({
      title,
      content: clipPrompt.trim()
        ? `## 外部生成ビジュアル\n- 生成ツール: ${clipSource}\n- 使用プロンプト:\n\`\`\`\n${clipPrompt.trim()}\n\`\`\``
        : `${clipSource} で生成し取り込んだビジュアル成果物。`,
      category: 'visual',
      sourceService: `${clipSource}（画像クリップ）`,
      promptUsed: clipPrompt.trim() || undefined,
      imageDataUrl: clipPreview,
      autoSuggest: false,
    });

    setClipPreview(null);
    setClipTitle('');
    setClipPrompt('');
    setTab('generate');
  };

  const starterVisuals = [
    '複数AIサービスと共通ディクショナリーが連携するシステムアーキテクチャ構成図',
    '高密度コマンドセンター型デスクトップアプリの3ペインUIワイヤーフレーム',
    '四半期ごとの業務時間削減効果を示すインフォグラフィック（導入前後の比較）',
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B111E]">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#243045] bg-[#111827] shrink-0">
        <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setTab('generate')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              tab === 'generate'
                ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
            }`}
          >
            AIビジュアル・図解生成
          </button>
          <button
            type="button"
            onClick={() => setTab('clip')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              tab === 'clip'
                ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
            }`}
          >
            外部画像の取り込み
          </button>
        </div>

        {visualHistory.length > 0 && (
          <button
            type="button"
            onClick={() => setVisualHistory([])}
            className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {!compact && <span>履歴クリア</span>}
          </button>
        )}
      </div>

      {tab === 'clip' ? (
        <div className="flex-1 overflow-y-auto p-4 min-h-0">
          <div className="max-w-xl mx-auto border border-[#243045] rounded-lg bg-[#111827] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">外部画像AIの成果物をローカル取り込み</h2>
              <p className="text-xs text-[#94A3B8] mt-1">
                Midjourney・Imagen・Firefly等で生成した画像をブラウザ内IndexedDBへ保存し、共通ディクショナリーで他のテキスト成果物と一緒に管理できます。
              </p>
            </div>

            <label className="block border border-dashed border-[#33435E] hover:border-[#38BDF8] rounded-lg p-5 text-center cursor-pointer bg-[#0B111E] transition-colors">
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              {clipPreview ? (
                <img
                  src={clipPreview}
                  alt="取り込みプレビュー"
                  referrerPolicy="no-referrer"
                  className="max-h-56 mx-auto rounded object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-xs text-[#94A3B8]">
                  <Upload className="w-5 h-5 text-[#38BDF8]" />
                  <span>クリックして画像ファイルを選択（PNG / JPG / WebP / SVG）</span>
                </div>
              )}
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">タイトル</label>
                <input
                  type="text"
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="例: LPヒーロー案_v2"
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">生成元サービス</label>
                <input
                  type="text"
                  value={clipSource}
                  onChange={(e) => setClipSource(e.target.value)}
                  placeholder="Midjourney / Firefly / Imagen"
                  className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">使用プロンプト・メモ（任意）</label>
              <textarea
                rows={3}
                value={clipPrompt}
                onChange={(e) => setClipPrompt(e.target.value)}
                placeholder="再利用できるよう生成時のプロンプトや用途メモを残せます"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7] resize-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!clipPreview}
                onClick={() => void handleSaveClip()}
                className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded-md flex items-center gap-1.5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>取り込んで辞書へ登録</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Controls */}
          <div className="px-4 py-3 border-b border-[#243045] bg-[#0E1525] space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5 overflow-x-auto">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStyle(opt.id)}
                    className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                      style === opt.id
                        ? 'bg-[#182234] text-[#F8FAFC] border border-[#33435E]'
                        : 'text-[#94A3B8] hover:text-[#E6EDF7] border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-[#0B111E] border border-[#243045] rounded-md p-0.5">
                {(['16:9', '4:3', '1:1'] as AspectRatio[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspectRatio(r)}
                    className={`px-2 py-1 font-mono text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                      aspectRatio === r ? 'bg-[#182234] text-[#38BDF8]' : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                placeholder="図解・UIワイヤー・インフォグラフィックの内容を入力（引用中の辞書データも図解化できます）"
                className="flex-1 bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded-md px-3 py-2 text-sm text-[#E6EDF7] placeholder-[#64748B]"
              />
              <button
                type="button"
                disabled={loading || !prompt.trim()}
                onClick={() => void handleGenerate()}
                className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                <span>生成</span>
              </button>
            </div>
          </div>

          {/* Gallery */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
            {loading && (
              <div className="flex items-center gap-2.5 px-4 py-3 border border-[#243045] rounded-lg bg-[#111827] text-sm text-[#94A3B8]">
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
                <span>ベクターSVGビジュアルと外部画像AI用プロンプトを同時に設計しています…</span>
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

            {visualHistory.length === 0 && !loading ? (
              <div className="max-w-2xl mx-auto py-6 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-[#F8FAFC]">ビジュアル作成・SVG図解スタジオ</h2>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    構成図・UIワイヤー・インフォグラフィック・アートを解像度劣化のないSVGで即座に生成し、PNG/SVG書き出しや外部画像生成AI向けの英語プロンプトも同時出力します。
                  </p>
                </div>
                <div className="divide-y divide-[#243045] border border-[#243045] rounded-lg bg-[#111827]">
                  {starterVisuals.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void handleGenerate(item)}
                      className="w-full text-left px-4 py-3 text-sm text-[#E6EDF7] hover:bg-[#182234] transition-colors flex items-center justify-between gap-3"
                    >
                      <span className="truncate">{item}</span>
                      <span className="text-xs text-[#38BDF8] whitespace-nowrap shrink-0">作成</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              visualHistory.map((item) => {
                const uploadedUrl = item.imageAssetId ? imageAssets[item.imageAssetId] : undefined;
                return (
                  <article key={item.id} className="border border-[#243045] rounded-lg bg-[#111827] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#243045] flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#F8FAFC] truncate">{item.title}</h3>
                        <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                          <span>{item.sourceService}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.aspectRatio}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {item.svg && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDownloadSvg(item.title, item.svg!)}
                              className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>SVG</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPng(item.title, item.svg!, item.aspectRatio)}
                              className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PNG</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openSaveModal({
                              title: item.title,
                              content: [
                                item.notesJa || item.prompt,
                                item.externalPromptEn
                                  ? `\n### 外部画像AI用プロンプト\n\`\`\`\n${item.externalPromptEn}\n\`\`\``
                                  : '',
                              ].join('\n'),
                              category: 'visual',
                              sourceService: item.sourceService,
                              promptUsed: item.prompt,
                              svgMarkup: item.svg,
                              imageDataUrl: uploadedUrl,
                              autoSuggest: true,
                            })
                          }
                          className="flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                        >
                          <BookPlus className="w-3.5 h-3.5" />
                          <span>辞書へ登録</span>
                        </button>
                      </div>
                    </div>

                    {/* Visual Canvas */}
                    <div className="bg-[#090E18] p-4 flex items-center justify-center border-b border-[#243045]">
                      {item.svg ? (
                        <img
                          src={svgToDataUrl(item.svg)}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full max-w-3xl h-auto rounded border border-[#243045]/70 block"
                        />
                      ) : uploadedUrl ? (
                        <img
                          src={uploadedUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="max-h-80 rounded object-contain"
                        />
                      ) : (
                        <div className="py-12 text-xs text-[#64748B]">プレビューアセットが見つかりません</div>
                      )}
                    </div>

                    {/* Notes & External Prompt */}
                    {(item.notesJa || item.externalPromptEn) && (
                      <div className="px-4 py-3 space-y-2.5 text-xs">
                        {item.notesJa && <p className="text-[#CBD5E1] leading-relaxed">{item.notesJa}</p>}
                        {item.externalPromptEn && (
                          <div className="bg-[#0B111E] border border-[#243045] rounded p-2.5 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[#94A3B8] mb-1">外部画像AI（Midjourney / Imagen 等）用プロンプト</div>
                              <p className="font-mono text-[#E6EDF7] break-words leading-relaxed">
                                {item.externalPromptEn}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyPrompt(item.id, item.externalPromptEn!)}
                              className="flex items-center gap-1 text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap shrink-0 mt-0.5"
                            >
                              {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>コピー</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          <ContextBar compact={compact} />
        </>
      )}
    </div>
  );
}
