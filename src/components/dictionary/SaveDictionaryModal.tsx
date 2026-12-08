import { useEffect, useState } from 'react';
import { BookPlus, Loader2, RefreshCw, X } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { callMetadataApi } from '../../lib/api';
import { svgToDataUrl } from '../../lib/svgUrl';
import { CATEGORY_LABELS, type DictionaryCategory } from '../../types/lexis';

const CATEGORIES: DictionaryCategory[] = [
  'text',
  'code',
  'research',
  'visual',
  'audio',
  'file',
  'chatlog',
  'analysis',
  'external',
];

export function SaveDictionaryModal() {
  const { saveModalDraft, closeSaveModal, createEntry, projects, activeProjectId } = useLexis();

  const [title, setTitle] = useState('');
  const [keySlug, setKeySlug] = useState('');
  const [category, setCategory] = useState<DictionaryCategory>('text');
  const [projectId, setProjectId] = useState<string>('');
  const [summary, setSummary] = useState('');
  const [continuityNotes, setContinuityNotes] = useState('');
  const [content, setContent] = useState('');
  const [sourceService, setSourceService] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [pinned, setPinned] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const runAutoSuggest = async (
    textBody: string,
    source: string,
    suggestedCat?: DictionaryCategory
  ) => {
    if (!textBody.trim()) return;
    setSuggesting(true);
    setSuggestError(null);
    try {
      const meta = await callMetadataApi({
        content: textBody,
        sourceService: source,
        suggestedCategory: suggestedCat,
      });
      setTitle((prev) => prev.trim() || meta.title);
      setKeySlug(meta.key);
      setSummary(meta.summary);
      setCategory(meta.category);
      setTagsInput(meta.tags.join(', '));
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : 'メタデータ自動提案に失敗しました。手動で入力してください。');
    } finally {
      setSuggesting(false);
    }
  };

  useEffect(() => {
    if (!saveModalDraft) return;
    setTitle(saveModalDraft.title ?? '');
    setKeySlug(saveModalDraft.key ?? '');
    setCategory(saveModalDraft.category ?? 'text');
    setProjectId(
      saveModalDraft.projectId ?? (activeProjectId !== 'all' ? activeProjectId : '')
    );
    setSummary(saveModalDraft.summary ?? '');
    setContinuityNotes(saveModalDraft.continuityNotes ?? '');
    setContent(saveModalDraft.content ?? '');
    setSourceService(saveModalDraft.sourceService || '手動登録');
    setTagsInput((saveModalDraft.tags ?? []).join(', '));
    setPinned(false);
    setSuggestError(null);

    if (saveModalDraft.autoSuggest && saveModalDraft.content.trim()) {
      void runAutoSuggest(
        saveModalDraft.content,
        saveModalDraft.sourceService,
        saveModalDraft.category
      );
    }
  }, [saveModalDraft, activeProjectId]);

  if (!saveModalDraft) return null;

  const handleSave = async () => {
    if (!content.trim() && !saveModalDraft.svgMarkup && !saveModalDraft.imageDataUrl && !saveModalDraft.mediaDataUrl) {
      return;
    }
    setSaving(true);
    try {
      const tags = tagsInput
        .split(/[,、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      await createEntry({
        title: title.trim() || '無題の成果物',
        key: keySlug.trim() || `entry-${Date.now().toString(36).slice(-4)}`,
        category,
        projectId: projectId || undefined,
        summary: summary.trim(),
        continuityNotes: continuityNotes.trim() || undefined,
        content: content.trim(),
        sourceService: sourceService.trim() || 'LexisDesk',
        promptUsed: saveModalDraft.promptUsed,
        citations: saveModalDraft.citations,
        svgMarkup: saveModalDraft.svgMarkup,
        imageDataUrl: saveModalDraft.imageDataUrl,
        mediaDataUrl: saveModalDraft.mediaDataUrl,
        mediaMimeType: saveModalDraft.mediaMimeType,
        fileName: saveModalDraft.fileName,
        fileSize: saveModalDraft.fileSize,
        transcript: saveModalDraft.transcript,
        chatTurns: saveModalDraft.chatTurns,
        tags,
        relatedIds: saveModalDraft.relatedIds ?? [],
        pinned,
      });
      closeSaveModal();
    } finally {
      setSaving(false);
    }
  };

  const previewUrl = saveModalDraft.svgMarkup
    ? svgToDataUrl(saveModalDraft.svgMarkup)
    : saveModalDraft.imageDataUrl;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="共通ディクショナリーへ登録"
    >
      <div className="w-full max-w-2xl bg-[#111827] border border-[#33435E] rounded-lg flex flex-col max-h-[90vh] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <BookPlus className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">共通ディクショナリーへ登録</h2>
            {suggesting && (
              <span className="flex items-center gap-1 text-xs text-[#38BDF8] ml-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>AIが見出し・@キー・タグを提案中…</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={closeSaveModal}
            className="text-[#94A3B8] hover:text-[#F8FAFC]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {suggestError && (
            <div className="px-3 py-2 rounded bg-[#D97706]/15 border border-[#D97706]/40 text-xs text-[#FCD34D]">
              {suggestError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">見出し語（タイトル）</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例: 2026年AIツール比較サマリー"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">参照キー（半角英数字・ハイフン）</label>
              <div className="flex items-center bg-[#0B111E] border border-[#243045] focus-within:border-[#38BDF8] rounded px-3 py-2">
                <span className="font-mono text-sm text-[#38BDF8] mr-1">@</span>
                <input
                  type="text"
                  value={keySlug}
                  onChange={(e) => setKeySlug(e.target.value)}
                  placeholder="ai-tools-summary"
                  className="w-full bg-transparent focus:outline-none font-mono text-sm text-[#E6EDF7]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">所属案件・プロジェクト</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
              >
                <option value="">案件未指定（全体）</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">カテゴリ</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DictionaryCategory)}
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">出力元AI / サービス</label>
              <input
                type="text"
                value={sourceService}
                onChange={(e) => setSourceService(e.target.value)}
                placeholder="LexisDesk / Claude / ChatGPT"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">タグ（カンマ区切り）</label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="企画, ベース画像, プロット"
                className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-[#94A3B8]">1行サマリー（一覧表示用）</label>
              <button
                type="button"
                disabled={suggesting || !content.trim()}
                onClick={() => void runAutoSuggest(content, sourceService, category)}
                className="flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC] disabled:opacity-40"
              >
                <RefreshCw className={`w-3 h-3 ${suggesting ? 'animate-spin' : ''}`} />
                <span>AIで自動補完</span>
              </button>
            </div>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="空欄の場合は本文の冒頭から自動生成されます"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              プロット・画風・一貫性メモ（任意：別モデル引き継ぎ時に最優先参照）
            </label>
            <textarea
              rows={3}
              value={continuityNotes}
              onChange={(e) => setContinuityNotes(e.target.value)}
              placeholder="キャラクター造形・画風・配色・世界観の前提などを記入"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7]"
            />
          </div>

          {previewUrl && (
            <div className="border border-[#243045] rounded bg-[#090E18] p-3">
              <div className="text-xs text-[#94A3B8] mb-2">添付ビジュアルアセット</div>
              <img
                src={previewUrl}
                alt="添付ビジュアルプレビュー"
                referrerPolicy="no-referrer"
                className="max-h-44 mx-auto rounded object-contain"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-[#94A3B8]">本文（Markdown対応）</label>
              {saveModalDraft.citations && saveModalDraft.citations.length > 0 && (
                <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                  Web出典 {saveModalDraft.citations.length}件 添付済み
                </span>
              )}
            </div>
            <textarea
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="成果物の本文・コード・調査結果を入力または編集"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="accent-[#38BDF8]"
            />
            <span>共通ディクショナリーの上部にピン留めする</span>
          </label>
        </div>

        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={closeSaveModal}
            className="px-4 py-2 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={saving || (!content.trim() && !previewUrl && !saveModalDraft.mediaDataUrl)}
            onClick={() => void handleSave()}
            className="px-4 py-2 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded-md transition-colors"
          >
            {saving ? '保存中…' : '辞書へ保存'}
          </button>
        </div>
      </div>
    </div>
  );
}
