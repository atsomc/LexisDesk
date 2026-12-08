import React, { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';

interface DropzoneBarProps {
  compact?: boolean;
  onIngested?: (firstId: string) => void;
}

export function DropzoneBar({ compact = false, onIngested }: DropzoneBarProps) {
  const { ingestFiles, activeProject } = useLexis();
  const [dragging, setDragging] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [sourceService, setSourceService] = useState('ChatGPT / 外部AI素材');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || ingesting) return;
    setIngesting(true);
    try {
      const created = await ingestFiles(files, {
        sourceService: sourceService.trim() || 'ファイル取り込み',
        autoAttach: compact,
      });
      if (created.length > 0 && onIngested) {
        onIngested(created[0].id);
      }
    } finally {
      setIngesting(false);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
      className={`border border-dashed rounded-md transition-colors ${
        dragging
          ? 'border-[#38BDF8] bg-[#142338]'
          : 'border-[#33435E] bg-[#0B111E] hover:border-[#38BDF8]/70'
      } ${compact ? 'px-2.5 py-2' : 'px-4 py-3'}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,audio/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.py,.html,.css,.yml,.yaml"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={ingesting}
          className="flex items-center gap-2 text-left min-w-0 flex-1"
        >
          {ingesting ? (
            <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin shrink-0" />
          ) : (
            <Upload className="w-4 h-4 text-[#38BDF8] shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#E6EDF7] truncate">
              {ingesting
                ? 'ローカル保存へ取り込み中…'
                : compact
                  ? '画像・音声・PDFをドロップして一括登録'
                  : '画像・音声・PDF・テキストファイルをここへドラッグ＆ドロップ（またはクリックして選択）'}
            </div>
            {!compact && (
              <div className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                保存先: {activeProject ? `案件「${activeProject.name}」` : 'すべての案件'} · PNG/JPG/MP3/WAV/PDF/MD/JSON対応
              </div>
            )}
          </div>
        </button>

        {!compact && (
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={sourceService}
              onChange={(e) => setSourceService(e.target.value)}
              aria-label="取り込み元AIサービス名"
              placeholder="出典AI名"
              className="w-44 bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1 text-xs text-[#E6EDF7]"
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-3 py-1 text-xs font-medium bg-[#182234] hover:bg-[#1E2B42] border border-[#33435E] text-[#38BDF8] rounded whitespace-nowrap"
            >
              ファイル選択
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
