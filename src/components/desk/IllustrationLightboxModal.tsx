import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  PlusCircle,
  Wand2,
  X,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { entryToImagePromptSource } from '../../lib/imagePromptBuilder';
import { svgToDataUrl } from '../../lib/svgUrl';
import type { DictionaryEntry } from '../../types/lexis';

function getVisualUrl(entry: DictionaryEntry, imageAssets: Record<string, string>): string | undefined {
  const assetId = entry.mediaAssetId || entry.imageAssetId;
  const dataUrl = assetId ? imageAssets[assetId] : undefined;
  if (dataUrl && (entry.mediaMimeType?.startsWith('image/') || entry.imageAssetId)) {
    return dataUrl;
  }
  if (entry.svgMarkup) {
    return svgToDataUrl(entry.svgMarkup);
  }
  return undefined;
}

export function IllustrationLightboxModal() {
  const {
    entries,
    deskEntries,
    imageAssets,
    attachedEntryIds,
    toggleAttachEntry,
    insertSnippetToManuscript,
    currentManuscript,
    previewVisualEntryId,
    setPreviewVisualEntryId,
    setInspectedEntryId,
    setImagePromptExportSource,
  } = useLexis();

  const [actualSize, setActualSize] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  const activeEntry = useMemo(
    () => (previewVisualEntryId ? entries.find((e) => e.id === previewVisualEntryId) ?? null : null),
    [entries, previewVisualEntryId]
  );

  // Build gallery from current desk visual entries, ensuring activeEntry is always included
  const galleryItems = useMemo(() => {
    const items: Array<{ entry: DictionaryEntry; url: string }> = [];
    const seen = new Set<string>();

    for (const entry of deskEntries) {
      const url = getVisualUrl(entry, imageAssets);
      if (url && !seen.has(entry.id)) {
        seen.add(entry.id);
        items.push({ entry, url });
      }
    }

    if (activeEntry && !seen.has(activeEntry.id)) {
      const url = getVisualUrl(activeEntry, imageAssets);
      if (url) {
        items.unshift({ entry: activeEntry, url });
      }
    }

    return items;
  }, [deskEntries, imageAssets, activeEntry]);

  const currentIndex = useMemo(
    () => (activeEntry ? galleryItems.findIndex((item) => item.entry.id === activeEntry.id) : -1),
    [galleryItems, activeEntry]
  );

  const currentItem = currentIndex >= 0 ? galleryItems[currentIndex] : null;

  useEffect(() => {
    setActualSize(false);
    setDimensions(null);
  }, [previewVisualEntryId]);

  useEffect(() => {
    if (!currentItem) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPreviewVisualEntryId(null);
      } else if (event.key === 'ArrowLeft' && galleryItems.length > 1) {
        event.preventDefault();
        const prevIdx = (currentIndex - 1 + galleryItems.length) % galleryItems.length;
        setPreviewVisualEntryId(galleryItems[prevIdx].entry.id);
      } else if (event.key === 'ArrowRight' && galleryItems.length > 1) {
        event.preventDefault();
        const nextIdx = (currentIndex + 1) % galleryItems.length;
        setPreviewVisualEntryId(galleryItems[nextIdx].entry.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentItem, currentIndex, galleryItems, setPreviewVisualEntryId]);

  if (!currentItem) return null;

  const { entry, url } = currentItem;
  const isAttached = attachedEntryIds.includes(entry.id);
  const isPlacedInManuscript = currentManuscript.body.includes(`(@${entry.key})`);

  const handlePrev = () => {
    if (galleryItems.length <= 1) return;
    const prevIdx = (currentIndex - 1 + galleryItems.length) % galleryItems.length;
    setPreviewVisualEntryId(galleryItems[prevIdx].entry.id);
  };

  const handleNext = () => {
    if (galleryItems.length <= 1) return;
    const nextIdx = (currentIndex + 1) % galleryItems.length;
    setPreviewVisualEntryId(galleryItems[nextIdx].entry.id);
  };

  const handleInsert = () => {
    insertSnippetToManuscript(`![${entry.title}](@${entry.key})`, entry.title);
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.fileName || (entry.svgMarkup ? `${entry.key}.svg` : `${entry.key}.png`);
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`挿絵プレビュー: ${entry.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setPreviewVisualEntryId(null);
        }
      }}
    >
      {/* Top Action & Metadata Bar */}
      <div className="px-4 md:px-6 py-3 border-b border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold text-[#F8FAFC] truncate">{entry.title}</h2>
              {isPlacedInManuscript && (
                <span className="text-[11px] font-medium text-[#34D399] whitespace-nowrap shrink-0">
                  本文配置済
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#94A3B8] mt-0.5">
              <span className="font-mono text-[#38BDF8]">@{entry.key}</span>
              <span aria-hidden="true">·</span>
              <span>{entry.sourceService}</span>
              {dimensions && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {dimensions.width} × {dimensions.height} px
                  </span>
                </>
              )}
              {entry.fileSize && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {Math.max(1, Math.round(entry.fileSize / 1024))} KB
                  </span>
                </>
              )}
              {galleryItems.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#CBD5E1]">
                    {currentIndex + 1} / {galleryItems.length}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActualSize((v) => !v)}
            className="px-2.5 py-1.5 text-xs rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
          >
            {actualSize ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{actualSize ? '画面に合わせる' : '原寸表示'}</span>
          </button>

          <button
            type="button"
            onClick={handleInsert}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] flex items-center gap-1.5 whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>原稿へ挿入</span>
          </button>

          <button
            type="button"
            onClick={() => toggleAttachEntry(entry.id)}
            className={`px-2.5 py-1.5 text-xs rounded border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              isAttached
                ? 'bg-[#0F1C2E] border-[#38BDF8]/70 text-[#38BDF8]'
                : 'bg-[#111827] hover:bg-[#182234] border-[#243045] text-[#CBD5E1]'
            }`}
          >
            {isAttached && <Check className="w-3.5 h-3.5" />}
            <span>{isAttached ? '執筆参照 ON' : '執筆参照 OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPreviewVisualEntryId(null);
              setImagePromptExportSource(entryToImagePromptSource(entry, url));
            }}
            className="px-2.5 py-1.5 text-xs rounded border border-[#38BDF8]/60 bg-[#0F1C2E] hover:bg-[#182234] text-[#38BDF8] font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>各AIプロンプト書き出し</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPreviewVisualEntryId(null);
              setInspectedEntryId(entry.id);
            }}
            className="px-2.5 py-1.5 text-xs rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>詳細・画風</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="px-2.5 py-1.5 text-xs rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>画像DL</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewVisualEntryId(null)}
            aria-label="挿絵プレビューを閉じる"
            className="p-1.5 rounded border border-[#243045] bg-[#111827] hover:bg-[#182234] text-[#94A3B8] hover:text-[#F8FAFC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Artwork Viewport */}
      <div
        className="flex-1 relative min-h-0 flex items-center justify-center overflow-auto p-4 md:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setPreviewVisualEntryId(null);
          }
        }}
      >
        {galleryItems.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="前の挿絵を表示"
            className="fixed left-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-md bg-[#0F172A]/90 hover:bg-[#182234] border border-[#33435E] text-[#E6EDF7] transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={url}
          alt={entry.title}
          referrerPolicy="no-referrer"
          onClick={() => setActualSize((v) => !v)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
          className={
            actualSize
              ? 'max-w-none max-h-none cursor-zoom-out rounded border border-[#243045] bg-[#090F1A]'
              : 'max-w-full max-h-full object-contain cursor-zoom-in rounded border border-[#243045] bg-[#090F1A]'
          }
        />

        {galleryItems.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            aria-label="次の挿絵を表示"
            className="fixed right-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-md bg-[#0F172A]/90 hover:bg-[#182234] border border-[#33435E] text-[#E6EDF7] transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Continuity Note + Thumbnail Gallery Strip */}
      {(entry.continuityNotes || galleryItems.length > 1) && (
        <div className="px-4 md:px-6 py-2.5 border-t border-[#243045] bg-[#0F172A] space-y-2 shrink-0">
          {entry.continuityNotes && (
            <p className="text-xs text-[#CBD5E1] line-clamp-2 max-w-4xl">
              <span className="text-[#38BDF8] font-medium mr-2">画風・設定:</span>
              {entry.continuityNotes.replace(/\s+/g, ' ').trim()}
            </p>
          )}

          {galleryItems.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {galleryItems.map((item) => {
                const selected = item.entry.id === entry.id;
                const placed = currentManuscript.body.includes(`(@${item.entry.key})`);
                return (
                  <button
                    key={item.entry.id}
                    type="button"
                    onClick={() => setPreviewVisualEntryId(item.entry.id)}
                    title={item.entry.title}
                    className={`relative w-16 h-11 rounded overflow-hidden border shrink-0 transition-colors ${
                      selected
                        ? 'border-[#38BDF8] ring-1 ring-[#38BDF8]'
                        : 'border-[#243045] opacity-70 hover:opacity-100 hover:border-[#475569]'
                    }`}
                  >
                    <img
                      src={item.url}
                      alt={item.entry.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover block"
                    />
                    {placed && (
                      <span
                        title="本文に配置済み"
                        className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full bg-[#10B981]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
