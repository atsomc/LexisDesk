import { BookMarked, FolderKanban, Plus, Share2, X } from 'lucide-react';
import { useLexis } from '../context/LexisContext';

interface ContextBarProps {
  compact?: boolean;
}

export function ContextBar({ compact = false }: ContextBarProps) {
  const {
    activeProject,
    attachedEntries,
    imageAssets,
    detachEntry,
    clearAttachedEntries,
    setInspectedEntryId,
    setDockOpen,
    openHandoffModal,
  } = useLexis();

  const mediaCount = attachedEntries.filter((e) => {
    const id = e.mediaAssetId || e.imageAssetId;
    return Boolean(id && imageAssets[id]);
  }).length;

  return (
    <div
      className={`flex items-center justify-between gap-3 border-t border-[#243045] bg-[#0E1525] ${
        compact ? 'px-3 py-1.5' : 'px-4 py-2'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto">
        {activeProject && activeProject.continuityBible.trim() && (
          <span
            className="flex items-center gap-1 text-xs text-[#CBD5E1] whitespace-nowrap shrink-0 pr-2 border-r border-[#243045]"
            title={activeProject.continuityBible}
          >
            <FolderKanban className="w-3.5 h-3.5 text-[#D97706]" />
            <span className="max-w-[120px] truncate">{activeProject.name}</span>
          </span>
        )}

        <span className="flex items-center gap-1.5 text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
          <BookMarked className="w-3.5 h-3.5 text-[#38BDF8]" />
          引用中
          <span className="font-mono tabular-nums text-[#E6EDF7]">({attachedEntries.length})</span>
          {mediaCount > 0 && (
            <span className="text-[#38BDF8] font-mono tabular-nums">· 実データ{mediaCount}</span>
          )}
        </span>

        {attachedEntries.length === 0 ? (
          <span className="text-xs text-[#64748B] truncate">
            右の辞書から「引用」を押すとテキスト・画像実体・プロット設定が自動注入されます
          </span>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            {attachedEntries.map((entry) => {
              const assetId = entry.mediaAssetId || entry.imageAssetId;
              const hasBinary = Boolean(assetId && imageAssets[assetId]);
              const mediaHint = !hasBinary
                ? null
                : entry.mediaMimeType?.startsWith('audio/')
                  ? '音声'
                  : entry.mediaMimeType === 'application/pdf'
                    ? 'PDF'
                    : '画像';

              return (
                <div
                  key={entry.id}
                  className="flex items-center gap-1 bg-[#182234] border border-[#33435E] rounded px-2 py-0.5 text-xs shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setInspectedEntryId(entry.id)}
                    className="font-mono text-[#38BDF8] hover:underline whitespace-nowrap"
                    title={`${entry.title}${entry.continuityNotes ? '（プロット・一貫性設定あり）' : ''}`}
                  >
                    @{entry.key}
                  </button>
                  {mediaHint && (
                    <span className="text-[10px] text-[#CBD5E1] whitespace-nowrap">/{mediaHint}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => detachEntry(entry.id)}
                    className="text-[#94A3B8] hover:text-[#F8FAFC] p-0.5"
                    aria-label={`@${entry.key} の引用を解除`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {attachedEntries.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => openHandoffModal(attachedEntries.map((e) => e.id))}
              className="flex items-center gap-1 text-xs text-[#E6EDF7] hover:text-[#38BDF8] whitespace-nowrap shrink-0"
              title="引用中の素材とプロット設定を他AIサービス向け共有パックにする"
            >
              <Share2 className="w-3.5 h-3.5 text-[#38BDF8]" />
              {!compact && <span>他AIへ共有</span>}
            </button>
            <button
              type="button"
              onClick={clearAttachedEntries}
              className="text-xs text-[#94A3B8] hover:text-[#E6EDF7] whitespace-nowrap shrink-0"
            >
              解除
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setDockOpen(true)}
          className="flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>辞書</span>
        </button>
      </div>
    </div>
  );
}
