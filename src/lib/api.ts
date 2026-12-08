import type {
  Citation,
  DictionaryCategory,
  DictionaryEntry,
  EmotionRiskSpot,
  IllustrationDraftProposal,
  ManuscriptFormat,
  Project,
  ReaderEmotionAxisReasons,
  ReaderEmotionScores,
} from '../types/lexis';

export interface DictionaryContextPayload {
  key: string;
  title: string;
  category: string;
  sourceService: string;
  content: string;
  continuityNotes?: string;
  transcript?: string;
  externalUrl?: string;
  musicMood?: string;
}

export interface MediaAttachmentPayload {
  key: string;
  title: string;
  mimeType: string;
  dataBase64: string;
  continuityNotes?: string;
}

export interface ProjectBiblePayload {
  name: string;
  continuityBible: string;
}

export function entriesToContextPayload(entries: DictionaryEntry[]): DictionaryContextPayload[] {
  return entries.map((e) => ({
    key: e.key,
    title: e.title,
    category: e.category,
    sourceService: e.sourceService,
    content: e.musicMood ? `曲調・雰囲気: ${e.musicMood}\n${e.content}` : e.content,
    continuityNotes: e.continuityNotes,
    transcript: e.transcript,
    externalUrl: e.externalUrl,
    musicMood: e.musicMood,
  }));
}

export function extractMediaAttachments(
  entries: DictionaryEntry[],
  mediaAssets: Record<string, string>
): MediaAttachmentPayload[] {
  const result: MediaAttachmentPayload[] = [];
  for (const e of entries) {
    const assetId = e.mediaAssetId || e.imageAssetId;
    if (!assetId) continue;
    const dataUrl = mediaAssets[assetId];
    if (!dataUrl) continue;
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
    const mimeType = e.mediaMimeType || mimeMatch?.[1] || 'image/png';
    if (
      mimeType.startsWith('image/') ||
      mimeType.startsWith('application/pdf') ||
      mimeType.startsWith('audio/')
    ) {
      result.push({
        key: e.key,
        title: e.title,
        mimeType,
        dataBase64: dataUrl,
        continuityNotes: e.continuityNotes,
      });
    }
    if (result.length >= 3) break;
  }
  return result;
}

export function toProjectBiblePayload(project?: Project | null): ProjectBiblePayload | null {
  if (!project || !project.continuityBible.trim()) return null;
  return {
    name: project.name,
    continuityBible: project.continuityBible,
  };
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `サーバーエラー (${res.status})`);
  }
  return data as T;
}

export function callChatApi(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  mode: 'general' | 'writing' | 'code';
  thinking: 'fast' | 'deep';
  dictionaryContext: DictionaryContextPayload[];
  mediaAttachments?: MediaAttachmentPayload[];
  projectBible?: ProjectBiblePayload | null;
}) {
  return postJson<{ text: string; model: string }>('/api/ai/chat', params);
}

export function callResearchApi(params: {
  query: string;
  focus: 'overview' | 'trends' | 'technical' | 'market';
  dictionaryContext: DictionaryContextPayload[];
  projectBible?: ProjectBiblePayload | null;
}) {
  return postJson<{
    text: string;
    citations: Citation[];
    searchQueries: string[];
    model: string;
  }>('/api/ai/research', params);
}

export function callAnalyzeApi(params: {
  mode: 'summarize' | 'translate' | 'compare' | 'synthesize';
  targetLang?: string;
  customInstruction?: string;
  items: Array<{ label: string; sourceService?: string; key?: string; content: string }>;
}) {
  return postJson<{ text: string; model: string }>('/api/ai/analyze', params);
}

export function callVisualApi(params: {
  prompt: string;
  style: 'diagram' | 'wireframe' | 'infographic' | 'poster' | 'icon';
  aspectRatio: '16:9' | '4:3' | '1:1';
  dictionaryContext: DictionaryContextPayload[];
  mediaAttachments?: MediaAttachmentPayload[];
  projectBible?: ProjectBiblePayload | null;
}) {
  return postJson<{
    title: string;
    svg: string;
    externalPromptEn: string;
    notesJa: string;
    palette: string[];
    aspectRatio: '16:9' | '4:3' | '1:1';
    style: 'diagram' | 'wireframe' | 'infographic' | 'poster' | 'icon';
    model: string;
  }>('/api/ai/visual', params);
}

export function callExtractBriefApi(params: {
  mimeType: string;
  dataBase64: string;
  fileName: string;
  sourceService?: string;
  hint?: string;
}) {
  return postJson<{
    title: string;
    key: string;
    summary: string;
    continuityNotes: string;
    tags: string[];
    model: string;
  }>('/api/ai/extract-brief', params);
}

export function callTranscribeApi(params: {
  mimeType: string;
  dataBase64: string;
  fileName?: string;
}) {
  return postJson<{
    transcript: string;
    model: string;
  }>('/api/ai/transcribe', params);
}

export function callMetadataApi(params: {
  content: string;
  sourceService: string;
  suggestedCategory?: DictionaryCategory;
}) {
  return postJson<{
    title: string;
    key: string;
    summary: string;
    category: DictionaryCategory;
    tags: string[];
  }>('/api/ai/metadata', params);
}

export interface RelatedProjectContextPayload {
  name: string;
  seriesName?: string;
  episodeNumber?: number;
  status?: string;
  storySummary?: string;
  continuityBible?: string;
  manuscriptExcerpt?: string;
}

export function callComposeManuscriptApi(params: {
  mode: 'draft' | 'revise';
  format: 'note' | 'story' | 'report';
  title?: string;
  currentBody?: string;
  instruction?: string;
  dictionaryContext: DictionaryContextPayload[];
  mediaAttachments?: MediaAttachmentPayload[];
  projectBible?: ProjectBiblePayload | null;
  relatedProjects?: RelatedProjectContextPayload[];
}) {
  return postJson<{
    title: string;
    body: string;
    editorNote: string;
    model: string;
  }>('/api/ai/compose-manuscript', params);
}

export function computeTextFingerprint(text: string): string {
  const normalized = text.trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${normalized.length}:${(hash >>> 0).toString(16)}`;
}

export interface PredictEmotionResponse {
  scores: ReaderEmotionScores;
  axisReasons: ReaderEmotionAxisReasons;
  overallVerdict: string;
  strengths: string[];
  riskSpots: EmotionRiskSpot[];
  model: string;
}

export function callPredictEmotionApi(params: {
  title?: string;
  body: string;
  format: ManuscriptFormat;
  projectBible?: ProjectBiblePayload | null;
  relatedProjects?: RelatedProjectContextPayload[];
}) {
  return postJson<PredictEmotionResponse>('/api/ai/predict-emotion', params);
}

export interface SuggestIllustrationsResponse {
  proposals: IllustrationDraftProposal[];
  model: string;
}

export function callSuggestIllustrationsApi(params: {
  title?: string;
  body: string;
  format: ManuscriptFormat;
  styleHint?: string;
  dictionaryContext: DictionaryContextPayload[];
  mediaAttachments?: MediaAttachmentPayload[];
  projectBible?: ProjectBiblePayload | null;
  relatedProjects?: RelatedProjectContextPayload[];
}) {
  return postJson<SuggestIllustrationsResponse>('/api/ai/suggest-illustrations', params);
}

export interface RefineImagePromptResponse {
  chatgpt: string;
  gemini: string;
  midjourney: string;
  copilot: string;
  sdxlPositive: string;
  sdxlNegative: string;
  model: string;
}

export function callRefineImagePromptApi(params: {
  title?: string;
  sceneSummary?: string;
  continuityNotes?: string;
  basePromptJa?: string;
  basePromptEn?: string;
  palette?: string[];
  framingLabel?: string;
  lightingLabel?: string;
  aspectRatio: '16:9' | '4:3' | '1:1' | '3:4';
  extraCompositionNote?: string;
  noText: boolean;
  midjourneyNiji: boolean;
}) {
  return postJson<RefineImagePromptResponse>('/api/ai/refine-image-prompt', params);
}

export interface ImportedNoteImage {
  title: string;
  dataUrl: string;
  mimeType: string;
  fileName: string;
  isEyecatch: boolean;
}

export interface NoteImportEpisode {
  episodeNumber: number;
  noteKey: string;
  sourceUrl: string;
  title: string;
  author: string;
  publishedAt: string;
  body: string;
  storySummary: string;
  images: ImportedNoteImage[];
}

export interface NoteSeriesImportResponse {
  episodes: NoteImportEpisode[];
  errors: Array<{ url: string; message: string }>;
  suggestedSeriesName: string;
  suggestedNextEpisodeTitle: string;
  continuityBible: string;
  model: string;
}

export function callImportNoteSeriesApi(params: {
  urls: string[];
  includeImages?: boolean;
  extractSummaries?: boolean;
  extractBible?: boolean;
  preferredSeriesName?: string;
}) {
  return postJson<NoteSeriesImportResponse>('/api/import/note-series', params);
}

export interface NoteMagazineSummary {
  key: string;
  name: string;
  description: string;
  noteCount: number;
  coverUrl?: string;
  magazineUrl: string;
  creatorUrlname: string;
}

export interface NoteMagazinesListResponse {
  creator: {
    urlname: string;
    nickname: string;
    profile: string;
    magazineCount: number;
  };
  magazines: NoteMagazineSummary[];
}

export interface NoteMagazineEpisodeSummary {
  noteKey: string;
  title: string;
  excerpt: string;
  publishAt: string;
  sourceUrl: string;
  eyecatchUrl?: string;
}

export interface NoteMagazineEpisodesResponse {
  magazine: NoteMagazineSummary;
  episodes: NoteMagazineEpisodeSummary[];
}

export function callListNoteMagazinesApi(url: string) {
  return postJson<NoteMagazinesListResponse>('/api/import/note-magazines', { url });
}

export function callListNoteMagazineEpisodesApi(magazineKey: string, creatorUrlname?: string) {
  return postJson<NoteMagazineEpisodesResponse>('/api/import/note-magazine-episodes', {
    magazineKey,
    creatorUrlname,
  });
}

export interface SharedUrlImportResponse {
  ok: boolean;
  isPrivateThread: boolean;
  needsManualPaste?: boolean;
  service: 'gemini' | 'chatgpt' | 'claude' | 'copilot' | 'note' | 'other';
  label?: string;
  title?: string;
  summary?: string;
  content?: string;
  images?: ImportedNoteImage[];
  url: string;
  message?: string;
}

export function callImportSharedUrlApi(url: string) {
  return postJson<SharedUrlImportResponse>('/api/import/shared-url', { url });
}

export function classifyExternalUrl(rawUrl: string): {
  valid: boolean;
  safeUrl: string;
  service: 'gemini' | 'chatgpt' | 'copilot' | 'claude' | 'musicful' | 'note' | 'other';
  kind: 'private-chat' | 'public-share' | 'note' | 'other';
  defaultLabel: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, safeUrl: '', service: 'other', kind: 'other', defaultLabel: 'リンク' };
    }
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname;

    if (host === 'note.com' || host === 'www.note.com') {
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'note',
        kind: path.includes('/n/') ? 'note' : 'other',
        defaultLabel: 'note記事',
      };
    }
    if (host === 'musicful.ai' || host === 'www.musicful.ai' || host.endsWith('.musicful.ai')) {
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'musicful',
        kind: 'other',
        defaultLabel: 'Musicful 楽曲リンク',
      };
    }
    if (host === 'gemini.google.com' || host === 'g.co') {
      const isPublic = path.startsWith('/share/') || path.startsWith('/gemini/share/');
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'gemini',
        kind: isPublic ? 'public-share' : 'private-chat',
        defaultLabel: isPublic ? 'Gemini 公開共有リンク' : 'Gemini 執筆チャット',
      };
    }
    if (host === 'chatgpt.com' || host === 'chat.openai.com') {
      const isPublic = path.startsWith('/share/');
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'chatgpt',
        kind: isPublic ? 'public-share' : 'private-chat',
        defaultLabel: isPublic ? 'ChatGPT 公開共有リンク' : 'ChatGPT 挿絵・相談チャット',
      };
    }
    if (host === 'copilot.microsoft.com') {
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'copilot',
        kind: 'private-chat',
        defaultLabel: 'Copilot BGM・作詞チャット',
      };
    }
    if (host === 'claude.ai') {
      return {
        valid: true,
        safeUrl: parsed.toString(),
        service: 'claude',
        kind: 'private-chat',
        defaultLabel: 'Claude チャット',
      };
    }
    return {
      valid: true,
      safeUrl: parsed.toString(),
      service: 'other',
      kind: 'other',
      defaultLabel: host,
    };
  } catch {
    return { valid: false, safeUrl: '', service: 'other', kind: 'other', defaultLabel: 'リンク' };
  }
}
