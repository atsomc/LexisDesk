export type DictionaryCategory =
  | 'text'
  | 'code'
  | 'research'
  | 'visual'
  | 'audio'
  | 'file'
  | 'chatlog'
  | 'analysis'
  | 'external';

export type WorkbenchKind =
  | 'chat'
  | 'research'
  | 'visual'
  | 'analyze'
  | 'external';

export type LayoutMode = 'single' | 'split' | 'dictionary';

export type TopView = 'desk' | 'timeline' | 'publish' | 'research' | 'analyze' | 'external' | 'dictionary';

export type DeskSplitMode = 'balanced' | 'writer-wide' | 'focus';

export type ManuscriptFormat = 'note' | 'story' | 'report';

export interface ReaderEmotionScores {
  engaging: number;     // 面白い・引き込み (0-100)
  wantMore: number;     // また読みたい・次話期待 (0-100)
  empathy: number;      // 共感・余韻 (0-100)
  boredomRisk: number;  // 飽きた・中だるみ離脱リスク (0-100)
  dislikeRisk: number;  // 嫌い・違和感・反発リスク (0-100)
}

export interface ReaderEmotionAxisReasons {
  engaging: string;
  wantMore: string;
  empathy: string;
  boredomRisk: string;
  dislikeRisk: string;
}

export interface EmotionRiskSpot {
  excerpt: string;
  issueType: string;
  reason: string;
  advice: string;
}

export interface EmotionForecast {
  scores: ReaderEmotionScores;
  axisReasons: ReaderEmotionAxisReasons;
  overallVerdict: string;
  strengths: string[];
  riskSpots: EmotionRiskSpot[];
  analyzedBodyHash: string;
  analyzedBodyLength: number;
  analyzedAt: string;
}

export type NotePublishBlockType =
  | 'recap'
  | 'story'
  | 'illustration'
  | 'musicful'
  | 'hashtags'
  | 'note';

export interface NotePublishBlock {
  id: string;
  type: NotePublishBlockType;
  enabled: boolean;
  heading?: string;
  text: string;
  linkLabel?: string;
  linkUrl?: string;
  introNote?: string;
  entryKey?: string;
  caption?: string;
  imageDataUrl?: string;
  hashtags?: string[];
}

export interface NotePublishLayout {
  title: string;
  coverEntryKey?: string;
  blocks: NotePublishBlock[];
  includeImageGuidesInCopy: boolean;
  updatedAt: string;
}

export type TimelineTrackId = 'visual' | 'story' | 'audio' | 'foreshadow';

export type TimelineCueRole = 'intro' | 'development' | 'climax' | 'afterglow' | 'setup' | 'payoff';

export interface TimelineClip {
  id: string;
  track: TimelineTrackId;
  title: string;
  startSec: number;
  durationSec: number;
  text?: string;
  entryKey?: string;
  foreshadowId?: string;
  cueRole?: TimelineCueRole;
  note?: string;
  muted?: boolean;
}

export interface TimelineState {
  clips: TimelineClip[];
  totalDurationSec: number;
  zoomPxPerSec: number;
  mutedTracks?: Partial<Record<TimelineTrackId, boolean>>;
  lockedTracks?: Partial<Record<TimelineTrackId, boolean>>;
  updatedAt: string;
}

export interface ManuscriptDoc {
  projectId: string;
  title: string;
  format: ManuscriptFormat;
  body: string;
  previousBody?: string;
  emotionForecast?: EmotionForecast;
  publishLayout?: NotePublishLayout;
  timeline?: TimelineState;
  updatedAt: string;
}

export interface IllustrationDraftProposal {
  id: string;
  slotLabel: string;
  title: string;
  placementHint: string;
  sceneSummary: string;
  continuityNotes: string;
  promptJa: string;
  promptEn: string;
  palette: string[];
  svg: string;
  aspectRatio: '16:9';
}

export interface Citation {
  title: string;
  uri: string;
}

export type ProjectStatus = 'active' | 'completed';

export type SourceLinkService = 'gemini' | 'chatgpt' | 'copilot' | 'claude' | 'musicful' | 'note' | 'other';
export type SourceLinkKind = 'private-chat' | 'public-share' | 'note' | 'other';

export interface ProjectSourceLink {
  id: string;
  label: string;
  service: SourceLinkService;
  kind: SourceLinkKind;
  url: string;
  note?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  continuityBible: string;
  seriesName?: string;
  episodeNumber?: number;
  status?: ProjectStatus;
  storySummary?: string;
  linkedProjectIds?: string[];
  sourceUrl?: string;
  sourceLinks?: ProjectSourceLink[];
  createdAt: string;
  updatedAt: string;
}

export interface ForeshadowingItem {
  id: string;
  title: string;
  detail: string;
  originSeriesName?: string;
  originEpisodeLabel?: string;
  targetSeriesName?: string;
  status: 'open' | 'resolved';
  included: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SeriesGroup {
  seriesKey: string;
  label: string;
  episodes: Project[];
  activeEpisode: Project;
  status: ProjectStatus;
  linkedSeriesKeys: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'general' | 'writing' | 'code';
  referencedKeys?: string[];
  attachedMediaKeys?: string[];
  createdAt: string;
}

export interface DictionaryEntry {
  id: string;
  key: string;
  title: string;
  category: DictionaryCategory;
  projectId?: string;
  content: string;
  summary: string;
  sourceService: string;
  promptUsed?: string;
  citations?: Citation[];
  svgMarkup?: string;
  imageAssetId?: string;
  mediaAssetId?: string;
  mediaMimeType?: string;
  fileName?: string;
  fileSize?: number;
  continuityNotes?: string;
  transcript?: string;
  externalUrl?: string;
  musicMood?: string;
  chatTurns?: ChatMessage[];
  tags: string[];
  relatedIds: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DraftDictionaryPayload {
  title?: string;
  key?: string;
  category?: DictionaryCategory;
  projectId?: string;
  content: string;
  summary?: string;
  sourceService: string;
  promptUsed?: string;
  citations?: Citation[];
  svgMarkup?: string;
  imageDataUrl?: string;
  mediaDataUrl?: string;
  mediaMimeType?: string;
  fileName?: string;
  fileSize?: number;
  continuityNotes?: string;
  transcript?: string;
  externalUrl?: string;
  musicMood?: string;
  chatTurns?: ChatMessage[];
  tags?: string[];
  relatedIds?: string[];
  autoSuggest?: boolean;
}

export interface ResearchRecord {
  id: string;
  query: string;
  focus: 'overview' | 'trends' | 'technical' | 'market';
  text: string;
  citations: Citation[];
  searchQueries: string[];
  referencedKeys: string[];
  createdAt: string;
}

export interface VisualRecord {
  id: string;
  title: string;
  prompt: string;
  style: 'diagram' | 'wireframe' | 'infographic' | 'poster' | 'icon' | 'upload';
  aspectRatio: '16:9' | '4:3' | '1:1';
  svg?: string;
  imageAssetId?: string;
  externalPromptEn?: string;
  notesJa?: string;
  palette?: string[];
  sourceService: string;
  createdAt: string;
}

export interface AnalysisRecord {
  id: string;
  mode: 'summarize' | 'translate' | 'compare' | 'synthesize';
  targetLang?: string;
  sourceLabels: string[];
  sourceEntryIds: string[];
  text: string;
  createdAt: string;
}

export interface ExternalService {
  id: string;
  name: string;
  url: string;
  specialty: string;
  notes: string;
  isDefault?: boolean;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  targetService: string;
  body: string;
}

export const CATEGORY_LABELS: Record<DictionaryCategory, string> = {
  text: '文章・対話',
  code: 'コード・設計',
  research: 'Webリサーチ',
  visual: '画像・ビジュアル',
  audio: '音声',
  file: '書類・ファイル',
  chatlog: '会話ログ',
  analysis: '要約・比較',
  external: '外部AIクリップ',
};

export const WORKBENCH_LABELS: Record<WorkbenchKind, string> = {
  chat: '対話・文章・コード',
  research: 'Web検索リサーチ',
  visual: 'ビジュアル作成',
  analyze: '要約・翻訳・比較',
  external: '外部AI・プロンプト集',
};

export type DeskColorGroup = 'visual' | 'audio' | 'text' | 'file';

export type DeskColorToken = 'red' | 'amber' | 'sky' | 'emerald' | 'violet' | 'rose' | 'slate';

export type DeskCategoryColors = Record<DeskColorGroup, DeskColorToken>;

export const DEFAULT_DESK_CATEGORY_COLORS: DeskCategoryColors = {
  visual: 'red',
  audio: 'amber',
  text: 'sky',
  file: 'emerald',
};

export const DESK_COLOR_GROUP_LABELS: Record<DeskColorGroup, string> = {
  visual: '挿絵・画像',
  audio: 'BGM・楽曲',
  text: 'メモ・構成',
  file: '書類・ログ',
};

export function getDeskColorGroup(category: DictionaryCategory): DeskColorGroup {
  if (category === 'visual') return 'visual';
  if (category === 'audio') return 'audio';
  if (category === 'file' || category === 'chatlog') return 'file';
  return 'text';
}
