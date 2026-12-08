import { useEffect, useState } from 'react';
import { Check, FolderKanban, Link2, Trash2, X } from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import type { ProjectStatus } from '../../types/lexis';

export function ProjectModal() {
  const {
    projectModalMode,
    setProjectModalMode,
    projects,
    seriesGroups,
    entries,
    activeProject,
    createProject,
    updateProject,
    deleteProject,
  } = useLexis();

  const [name, setName] = useState('');
  const [seriesName, setSeriesName] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [description, setDescription] = useState('');
  const [storySummary, setStorySummary] = useState('');
  const [continuityBible, setContinuityBible] = useState('');
  const [linkedProjectIds, setLinkedProjectIds] = useState<string[]>([]);

  useEffect(() => {
    if (!projectModalMode) return;
    if (projectModalMode === 'edit' && activeProject) {
      setName(activeProject.name);
      setSeriesName(activeProject.seriesName ?? '');
      setEpisodeNumber(activeProject.episodeNumber != null ? String(activeProject.episodeNumber) : '');
      setStatus(activeProject.status ?? 'active');
      setDescription(activeProject.description);
      setStorySummary(activeProject.storySummary ?? '');
      setContinuityBible(activeProject.continuityBible);
      setLinkedProjectIds(activeProject.linkedProjectIds ?? []);
    } else {
      setName('');
      setSeriesName('');
      setEpisodeNumber('');
      setStatus('active');
      setDescription('');
      setStorySummary('');
      setContinuityBible('');
      setLinkedProjectIds([]);
    }
  }, [projectModalMode, activeProject]);

  if (!projectModalMode) return null;
  const isEdit = projectModalMode === 'edit' && Boolean(activeProject);

  const linkableProjects = projects.filter((p) => !isEdit || p.id !== activeProject?.id);

  const toggleLink = (id: string) => {
    setLinkedProjectIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSubmit = () => {
    if (!name.trim()) return;
    const parsedEp = episodeNumber.trim() ? Number(episodeNumber) : undefined;
    const validEp = parsedEp && Number.isFinite(parsedEp) && parsedEp > 0 ? Math.floor(parsedEp) : undefined;

    if (isEdit && activeProject) {
      updateProject(activeProject.id, {
        name: name.trim(),
        seriesName: seriesName.trim() || undefined,
        episodeNumber: validEp,
        status,
        description: description.trim(),
        storySummary: storySummary.trim() || undefined,
        continuityBible: continuityBible.trim(),
        linkedProjectIds,
      });
    } else {
      createProject({
        name: name.trim(),
        seriesName: seriesName.trim() || undefined,
        episodeNumber: validEp,
        status,
        description: description.trim(),
        storySummary: storySummary.trim() || undefined,
        continuityBible: continuityBible.trim(),
        linkedProjectIds,
      });
    }
    setProjectModalMode(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'シリーズ・この話の設定を編集' : '新規シリーズ／話を作成'}
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#111827] border border-[#33435E] rounded-lg overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#243045] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              {isEdit ? 'シリーズ（プロジェクト）・この話の設定' : '新規シリーズ（プロジェクト）・話の作成'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setProjectModalMode(null)}
            className="text-[#94A3B8] hover:text-[#F8FAFC]"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="bg-[#0B111E] border border-[#243045] rounded p-3 space-y-3">
            <div className="text-[11px] font-semibold text-[#38BDF8]">
              1. 所属するシリーズ（＝プロジェクト）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-xs text-[#94A3B8] mb-1">シリーズ名（プロジェクト名）</label>
                <input
                  type="text"
                  list="lexis-series-suggestions"
                  value={seriesName}
                  onChange={(e) => setSeriesName(e.target.value)}
                  placeholder="例: 霧の港町クロニクル"
                  className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
                />
                <datalist id="lexis-series-suggestions">
                  {seriesGroups.map((sg) => (
                    <option key={sg.seriesKey} value={sg.label} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs text-[#94A3B8] mb-1">話数</label>
                <input
                  type="number"
                  min={1}
                  value={episodeNumber}
                  onChange={(e) => setEpisodeNumber(e.target.value)}
                  placeholder="例: 3"
                  className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7] tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs text-[#94A3B8] mb-1">この話の状態</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="w-full bg-[#111827] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-2 text-xs text-[#E6EDF7]"
                >
                  <option value="active">作成中（点線枠）</option>
                  <option value="completed">公開済・完結（実線枠）</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">2. この話のタイトル</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: 第3話：琥珀レンズと未投函の手紙"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-sm text-[#E6EDF7]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              この話のあらすじ（次話や関連シリーズへ引き継がれる要約）
            </label>
            <textarea
              rows={3}
              value={storySummary}
              onChange={(e) => setStorySummary(e.target.value)}
              placeholder="例: 第2話でミナは廃灯台のレンズ室に辿り着き、20年前に残された未投函の手紙を見つけた。"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7] leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              シリーズ共通ルール・世界観・画風基準
            </label>
            <textarea
              rows={4}
              value={continuityBible}
              onChange={(e) => setContinuityBible(e.target.value)}
              placeholder="例:\n【世界観】霧の港町、深紺と琥珀色のコントラスト\n【人物】黒髪ボブの案内人ミナ、真鍮コンパス"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs font-mono text-[#E6EDF7] leading-relaxed"
            />
          </div>

          {/* Linked Projects Selector */}
          <div className="border-t border-[#243045] pt-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
                <Link2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>関連づける前話・過去シリーズ（流れ＆素材をこの話へ引き継ぐ）</span>
              </label>
              <span className="text-[11px] text-[#94A3B8] tabular-nums">
                {linkedProjectIds.length}件リンク中
              </span>
            </div>

            {linkableProjects.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                まだ他の話やシリーズがありません。過去話や別シリーズを作成するとここから紐づけできます。
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {linkableProjects.map((proj) => {
                  const checked = linkedProjectIds.includes(proj.id);
                  const assetCount = entries.filter((e) => e.projectId === proj.id).length;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => toggleLink(proj.id)}
                      className={`w-full text-left px-3 py-2 rounded border transition-colors flex items-start justify-between gap-3 ${
                        checked
                          ? 'bg-[#0F1C2E] border-[#38BDF8] text-[#F8FAFC]'
                          : 'bg-[#0B111E] border-[#243045] text-[#CBD5E1] hover:border-[#33435E]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{proj.name}</div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-1.5">
                          {proj.seriesName && <span>{proj.seriesName}</span>}
                          {proj.episodeNumber != null && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">第{proj.episodeNumber}話</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{proj.status === 'completed' ? '完結' : '作成中'}</span>
                          <span>·</span>
                          <span className="tabular-nums">素材 {assetCount}件</span>
                        </div>
                        {proj.storySummary && (
                          <p className="text-[11px] text-[#64748B] line-clamp-1 mt-1">{proj.storySummary}</p>
                        )}
                      </div>
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B111E]'
                            : 'border-[#475569] text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">制作メモ（任意）</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="使用するAIの組み合わせや制作メモ"
              className="w-full bg-[#0B111E] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-3 py-2 text-xs text-[#E6EDF7]"
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#243045] bg-[#0E1525] flex items-center justify-between gap-2">
          {isEdit && activeProject ? (
            <button
              type="button"
              onClick={() => {
                deleteProject(activeProject.id);
                setProjectModalMode(null);
              }}
              className="flex items-center gap-1 text-xs text-[#FCA5A5] hover:text-[#DC2626]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>削除</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setProjectModalMode(null)}
              className="px-3.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              キャンセル
            </button>
            <button
              type="button"
              disabled={!name.trim()}
              onClick={handleSubmit}
              className="px-4 py-1.5 bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-40 text-[#0B111E] font-semibold text-xs rounded"
            >
              {isEdit ? '設定を保存' : 'プロジェクトを作成'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
