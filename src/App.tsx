import { ArrowLeft, BookPlus } from 'lucide-react';
import { IllustrationDraftModal } from './components/desk/IllustrationDraftModal';
import { IllustrationLightboxModal } from './components/desk/IllustrationLightboxModal';
import { ImagePromptExportModal } from './components/desk/ImagePromptExportModal';
import { ManuscriptStudio } from './components/desk/ManuscriptStudio';
import { WritersDeskBoard } from './components/desk/WritersDeskBoard';
import { CrossModelHandoffModal } from './components/dictionary/CrossModelHandoffModal';
import { DictionaryExplorer } from './components/dictionary/DictionaryExplorer';
import { EntryDetailModal } from './components/dictionary/EntryDetailModal';
import { SaveDictionaryModal } from './components/dictionary/SaveDictionaryModal';
import { ProjectModal } from './components/project/ProjectModal';
import { NoteSeriesImportModal } from './components/project/NoteSeriesImportModal';
import { NotePublishStudio } from './components/publish/NotePublishStudio';
import { TimelineStudio } from './components/timeline/TimelineStudio';
import { AnalyzeWorkbench } from './components/workbenches/AnalyzeWorkbench';
import { ExternalHubWorkbench } from './components/workbenches/ExternalHubWorkbench';
import { ResearchWorkbench } from './components/workbenches/ResearchWorkbench';
import { LexisProvider, useLexis } from './context/LexisContext';
import type { TopView } from './types/lexis';

const TOP_NAV_ITEMS: Array<{ id: TopView; label: string }> = [
  { id: 'desk', label: '書斎デスク' },
  { id: 'timeline', label: 'タイムライン' },
  { id: 'publish', label: '公開準備' },
  { id: 'research', label: 'Web取材' },
  { id: 'external', label: '外部AI連携' },
];

const AUX_VIEW_TITLES: Partial<Record<TopView, string>> = {
  research: 'Web取材（リサーチ結果はそのまま書斎デスクへ保存できます）',
  analyze: '比較・分析（複数素材の要約・翻訳・比較統合）',
  external: '外部AI連携（ChatGPT・Copilot・Claude・noteへの起動とプロンプト集）',
  dictionary: '全辞書・プロジェクト資産管理＆JSONバックアップ',
};

function DesktopShell() {
  const { topView, setTopView, activeProject, openSaveModal, deskSplitMode, toast } = useLexis();

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B111E] text-[#E6EDF7]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-13 px-4 md:px-6 border-b border-[#243045] bg-[#111827] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setTopView('desk')}
          className="font-display text-base font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
        >
          LexisDesk
        </button>

        {/* Zone 2: Center Single-Line Navigation */}
        <nav className="flex items-center gap-6 md:gap-8 text-xs md:text-sm font-medium overflow-x-auto">
          {TOP_NAV_ITEMS.map((item) => {
            const isActive = topView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTopView(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#38BDF8] text-[#F8FAFC]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#E6EDF7]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <button
          type="button"
          onClick={() =>
            openSaveModal({
              content: '',
              sourceService: '手動登録',
              category: 'text',
              autoSuggest: false,
            })
          }
          className="px-3.5 py-1.5 text-xs font-semibold bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <BookPlus className="w-3.5 h-3.5" />
          <span>素材を追加</span>
        </button>
      </header>

      {/* Main Stage */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {topView === 'desk' ? (
          deskSplitMode === 'focus' ? (
            <div className="flex-1 min-h-0 overflow-hidden">
              <ManuscriptStudio />
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-y lg:divide-y-0 divide-[#243045] min-h-0 overflow-hidden">
              <div
                className={`${
                  deskSplitMode === 'writer-wide' ? 'lg:col-span-4' : 'lg:col-span-6'
                } min-h-0 overflow-hidden`}
              >
                <WritersDeskBoard />
              </div>
              <div
                className={`${
                  deskSplitMode === 'writer-wide' ? 'lg:col-span-8' : 'lg:col-span-6'
                } min-h-0 overflow-hidden`}
              >
                <ManuscriptStudio />
              </div>
            </div>
          )
        ) : topView === 'timeline' ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <TimelineStudio />
          </div>
        ) : topView === 'publish' ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <NotePublishStudio />
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Compact Auxiliary View Return Strip */}
            <div className="px-5 py-2 border-b border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setTopView('desk')}
                  className="text-xs font-medium text-[#38BDF8] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>書斎デスクへ戻る</span>
                </button>
                <span className="text-[#33435E]">|</span>
                <span className="text-xs text-[#94A3B8] truncate">{AUX_VIEW_TITLES[topView]}</span>
              </div>
              <div className="flex items-center gap-3 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setTopView('analyze')}
                  className={`whitespace-nowrap ${
                    topView === 'analyze'
                      ? 'text-[#F8FAFC] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#38BDF8]'
                  }`}
                >
                  比較・分析
                </button>
                <span className="text-[#33435E]">·</span>
                <button
                  type="button"
                  onClick={() => setTopView('dictionary')}
                  className={`whitespace-nowrap ${
                    topView === 'dictionary'
                      ? 'text-[#F8FAFC] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#38BDF8]'
                  }`}
                >
                  全辞書
                </button>
                {activeProject && (
                  <>
                    <span className="text-[#33435E] hidden md:inline">|</span>
                    <span className="hidden md:inline text-[11px] text-[#CBD5E1] truncate max-w-xs">
                      案件: {activeProject.name}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {topView === 'research' && <ResearchWorkbench compact={false} />}
              {topView === 'analyze' && <AnalyzeWorkbench compact={false} />}
              {topView === 'external' && <ExternalHubWorkbench compact={false} />}
              {topView === 'dictionary' && <DictionaryExplorer />}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <SaveDictionaryModal />
      <EntryDetailModal />
      <IllustrationLightboxModal />
      <IllustrationDraftModal />
      <ImagePromptExportModal />
      <ProjectModal />
      <NoteSeriesImportModal />
      <CrossModelHandoffModal />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-md border text-xs font-medium shadow-lg transition-opacity ${
            toast.tone === 'error'
              ? 'bg-[#2A1215] border-[#DC2626] text-[#FCA5A5]'
              : toast.tone === 'success'
                ? 'bg-[#0F2419] border-[#16A34A] text-[#86EFAC]'
                : 'bg-[#182234] border-[#38BDF8]/60 text-[#E6EDF7]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <LexisProvider>
      <DesktopShell />
    </LexisProvider>
  );
}
