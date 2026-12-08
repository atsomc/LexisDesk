import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Free-tier optimized model routing:
// - MODEL_FAST (gemini-3.1-flash-lite): primary model across all text routes (high free-tier quota),
//   differentiated by ThinkingLevel (MEDIUM for manuscript writing & deep chat, LOW for analysis/search, MINIMAL for fast ops)
// - MODEL_FALLBACK (gemini-4-hydrogen): guarded secondary fallback skipped for 10 min once quota-exhausted (429)
const MODEL_FAST = 'gemini-3.1-flash-lite';
const MODEL_FALLBACK = 'gemini-4-hydrogen';
const MODEL_TRANSCRIBE = 'gemini-3.5-transcribe';

const MODEL_COOLDOWN_MS = 10 * 60_000; // 10 minutes cooldown after 429 RESOURCE_EXHAUSTED
const ATTEMPT_TIMEOUT_MS = 45_000;
const modelCooldownUntil: Record<string, number> = {};

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[Gemini] Missing GEMINI_API_KEY in server environment.');
    throw new Error('AI_SERVICE_UNCONFIGURED');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    /quota|rate limit/i.test(msg)
  );
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed') ||
    msg.includes('aborted due to timeout')
  );
}

function extractRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  const match =
    msg.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i) ||
    msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (!match) return null;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.ceil(seconds * 1000);
}

function normalizeConfigForModel(
  model: string,
  config: Parameters<GoogleGenAI['models']['generateContent']>[0]['config']
) {
  const next = config ? { ...config } : {};
  const level = next.thinkingConfig?.thinkingLevel;
  if (level) {
    // gemini-4-hydrogen does not support ThinkingLevel.MINIMAL (returns 400)
    if (model === MODEL_FALLBACK && level === ThinkingLevel.MINIMAL) {
      next.thinkingConfig = { ...next.thinkingConfig, thinkingLevel: ThinkingLevel.LOW };
    }
    // gemini-3.1-flash-lite does not support ThinkingLevel.XHIGH (returns 400)
    if (model === MODEL_FAST && level === ThinkingLevel.XHIGH) {
      next.thinkingConfig = { ...next.thinkingConfig, thinkingLevel: ThinkingLevel.HIGH };
    }
  }
  return next;
}

function getAlternateTextModel(model: string): string | null {
  if (model === MODEL_FAST) return MODEL_FALLBACK;
  if (model === MODEL_FALLBACK) return MODEL_FAST;
  return null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const primaryModel = String(params.model);
  const alternateModel = getAlternateTextModel(primaryModel);
  const now = Date.now();

  // Only include fallback model if it is NOT currently on 429 cooldown
  const candidates: string[] = [];
  const primaryOnCooldown = (modelCooldownUntil[primaryModel] ?? 0) > now;
  const alternateOnCooldown = alternateModel ? (modelCooldownUntil[alternateModel] ?? 0) > now : true;

  if (primaryOnCooldown && alternateModel && !alternateOnCooldown) {
    candidates.push(alternateModel);
  } else {
    candidates.push(primaryModel);
    if (alternateModel && !alternateOnCooldown) {
      candidates.push(alternateModel);
    }
  }

  let primaryErr: unknown = null;
  let lastErr: unknown = null;
  const retryBackoffsMs = [1200, 2600, 4800];
  const overallStart = Date.now();
  const TOTAL_RETRY_BUDGET_MS = 45_000;

  for (let cIdx = 0; cIdx < candidates.length; cIdx += 1) {
    const candidateModel = candidates[cIdx];
    const isPrimary = cIdx === 0;
    const maxAttempts = isPrimary ? 4 : 2;
    let shortRateRetryUsed = false;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if ((cIdx > 0 || attempt > 0) && Date.now() - overallStart >= TOTAL_RETRY_BUDGET_MS) {
        break;
      }
      const startedAt = Date.now();
      const normalizedConfig = normalizeConfigForModel(candidateModel, params.config);
      normalizedConfig.abortSignal = AbortSignal.timeout(ATTEMPT_TIMEOUT_MS);

      try {
        const result = await ai.models.generateContent({
          ...params,
          model: candidateModel,
          config: normalizedConfig,
        });
        Object.defineProperty(result, '_usedModel', {
          value: candidateModel,
          enumerable: false,
        });
        return result;
      } catch (err) {
        lastErr = err;
        if (isPrimary) {
          primaryErr = err;
        }
        const elapsedMs = Date.now() - startedAt;
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error(`[Gemini] ${candidateModel} attempt ${attempt + 1}/${maxAttempts} failed in ${elapsedMs}ms:`, errMsg.slice(0, 400));

        if (isRateLimitError(err)) {
          const retryDelayMs = extractRetryDelayMs(err);
          // If primary hits a brief per-minute throttle (<= 10s), wait and retry once before cooling down
          if (
            isPrimary &&
            !shortRateRetryUsed &&
            retryDelayMs !== null &&
            retryDelayMs <= 10_000 &&
            Date.now() - overallStart + retryDelayMs < TOTAL_RETRY_BUDGET_MS
          ) {
            shortRateRetryUsed = true;
            await sleep(retryDelayMs + 300);
            continue;
          }
          modelCooldownUntil[candidateModel] = Date.now() + MODEL_COOLDOWN_MS;
          break; // Immediately move to next candidate if available
        }

        if (isTransientGeminiError(err)) {
          if (attempt < maxAttempts - 1 && Date.now() - overallStart < TOTAL_RETRY_BUDGET_MS) {
            const baseWait = retryBackoffsMs[Math.min(attempt, retryBackoffsMs.length - 1)];
            const jitter = Math.floor(Math.random() * 450);
            await sleep(baseWait + jitter);
            continue;
          }
          break; // Exhausted transient retries for this candidate
        }

        throw err; // Non-retryable client/schema/auth error
      }
    }
  }

  // Never mask a temporary primary 503/timeout congestion error with a fallback model's 429 quota error
  if (primaryErr && isTransientGeminiError(primaryErr) && lastErr && isRateLimitError(lastErr)) {
    throw primaryErr;
  }

  throw lastErr;
}

function resolveUsedModel(response: unknown, fallback: string): string {
  const used = (response as { _usedModel?: string } | null)?._usedModel;
  return typeof used === 'string' && used ? used : fallback;
}

interface DictionaryContextItem {
  key: string;
  title: string;
  category: string;
  sourceService: string;
  content: string;
  continuityNotes?: string;
  transcript?: string;
}

interface MediaAttachmentInput {
  key: string;
  title: string;
  mimeType: string;
  dataBase64: string;
  continuityNotes?: string;
}

interface ProjectBibleInput {
  name: string;
  continuityBible: string;
}

function buildContextPreamble(
  contextItems?: DictionaryContextItem[],
  projectBible?: ProjectBibleInput | null
): string {
  const sections: string[] = [];

  if (projectBible && projectBible.continuityBible.trim()) {
    sections.push(
      `## アクティブ案件の共通基準・プロット設定（案件: ${projectBible.name}）`,
      projectBible.continuityBible.trim().slice(0, 4000),
      ''
    );
  }

  if (Array.isArray(contextItems) && contextItems.length > 0) {
    sections.push(
      '以下はユーザーが「共通ディクショナリー」から引用した参照成果物・素材です。添付された画像・書類・プロット設定と一貫性を保ちながら回答し、必要に応じて @キー名 を明示してください。',
      ''
    );
    for (const item of contextItems.slice(0, 8)) {
      const lines = [`### @${item.key} — ${item.title} (${item.category} / 出典: ${item.sourceService})`];
      if (item.continuityNotes?.trim()) {
        lines.push(`【プロット・画風・一貫性設定】\n${item.continuityNotes.trim().slice(0, 2500)}`);
      }
      if (item.transcript?.trim()) {
        lines.push(`【音声文字起こし】\n${item.transcript.trim().slice(0, 2500)}`);
      }
      if (item.content?.trim()) {
        lines.push(String(item.content).slice(0, 5000));
      }
      sections.push(lines.join('\n'));
    }
  }

  if (sections.length === 0) return '';
  return `${sections.join('\n\n')}\n\n---\n\n`;
}

function buildInlineMediaParts(mediaAttachments?: MediaAttachmentInput[]) {
  if (!Array.isArray(mediaAttachments) || mediaAttachments.length === 0) return [];
  const allowedPrefixes = ['image/', 'audio/', 'application/pdf'];
  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

  for (const media of mediaAttachments.slice(0, 3)) {
    if (!media?.mimeType || !media?.dataBase64) continue;
    const isAllowed = allowedPrefixes.some((prefix) => media.mimeType.startsWith(prefix));
    if (!isAllowed) continue;
    // Strip optional data URL prefix safely
    const base64 = media.dataBase64.includes(',') ? media.dataBase64.split(',')[1] : media.dataBase64;
    if (!base64 || base64.length > 14_000_000) continue;

    parts.push({
      text: `[添付メディア実体: @${media.key} / ${media.title} (${media.mimeType})${
        media.continuityNotes ? ` — 設定メモあり` : ''
      }]`,
    });
    parts.push({
      inlineData: {
        mimeType: media.mimeType,
        data: base64,
      },
    });
  }
  return parts;
}

function sanitizeSvg(rawSvg: string, aspectRatio: string): string {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  let svg = match ? match[0] : '';
  if (!svg) {
    const dims = aspectRatio === '16:9' ? '0 0 960 540' : aspectRatio === '4:3' ? '0 0 800 600' : '0 0 640 640';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dims}" width="100%" height="100%"><rect width="100%" height="100%" fill="#0F172A"/><text x="50%" y="50%" text-anchor="middle" fill="#94A3B8" font-family="sans-serif" font-size="18">SVG生成の整形に失敗しました。プロンプトを調整して再試行してください。</text></svg>`;
  }

  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?(?:<\/embed>|\/>)/gi, '')
    .replace(/<applet[\s\S]*?<\/applet>/gi, '')
    .replace(/<meta[^>]*>/gi, '')
    .replace(/<link[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/|\/\/)[^"']*["']/gi, '')
    .replace(/javascript:/gi, '');

  if (!/xmlns=/.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function isBlockedPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function formatError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';

  if (raw.includes('AI_SERVICE_UNCONFIGURED') || raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'APIキーが設定されていません。Settings > Secrets パネルを確認してください。',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    console.error('[Gemini] Auth/permission error:', raw.slice(0, 300));
    return {
      status: 403,
      message: 'APIキーの認証に失敗しました。Settings > Secrets パネルで有効なキーが設定されているか確認してください。',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    const retryMs = extractRetryDelayMs(err);
    if (retryMs && retryMs <= 120_000) {
      const waitSec = Math.ceil(retryMs / 1000);
      return {
        status: 429,
        message: `無料枠の1分あたり上限に達しました。約${waitSec}秒後に再試行してください（Settings > Secrets パネルで有料プランキーへ切り替えると上限が拡大します）。`,
      };
    }
    return {
      status: 429,
      message: 'APIリクエストの無料枠上限に達しました。少し時間をおいて再試行するか、Settings > Secrets パネルのプラン設定を確認してください。',
    };
  }
  if (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('aborted due to timeout')
  ) {
    return {
      status: 503,
      message: '現在AIサーバーへのアクセスが一時的に集中しています（自動リトライ後も混雑中）。数秒ほどおいてからもう一度お試しください。',
    };
  }
  console.error('[Server] Unhandled AI route error:', raw.slice(0, 400));
  return {
    status: 500,
    message: `AIリクエストの処理中にエラーが発生しました: ${raw.slice(0, 220)}`,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Safe HTTP headers for public sharing (omit X-Frame-Options to preserve iframe compatibility)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
    next();
  });

  app.use(express.json({ limit: '28mb' }));

  // Friendly JSON errors for malformed JSON or oversized uploads
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status = (err as { status?: number } | null)?.status;
    const type = (err as { type?: string } | null)?.type;
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json({
        error: '送信データが大きすぎます。画像や添付ファイルを小さくしてから再度お試しください。',
      });
      return;
    }
    if (status === 400 && err instanceof SyntaxError) {
      res.status(400).json({ error: 'リクエスト形式が正しくありません。' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      model: MODEL_FAST,
      primaryModel: MODEL_FAST,
      fallbackModel: MODEL_FALLBACK,
      transcribeModel: MODEL_TRANSCRIBE,
    });
  });

  // 1. Chat, Writing & Code Assistance (Multimodal + Continuity Bible aware)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const {
        messages,
        mode = 'general',
        thinking = 'fast',
        dictionaryContext = [],
        mediaAttachments = [],
        projectBible = null,
      } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'メッセージを入力してください。' });
        return;
      }

      const modeInstructions: Record<string, string> = {
        general:
          'あなたはマルチAIコマンドセンター「LexisDesk」内の汎用対話・創作・企画アシスタントです。添付されたベース画像・書類・プロット設定・案件基準と高い一貫性を保ちながら、構造化された日本語Markdownで回答してください。',
        writing:
          'あなたは専門的な編集者・クリエイティブライターです。添付されたベース画像やプロット設定・世界観基準を忠実に反映し、明快で一貫性のある日本語の文章・脚本・企画書ドラフトを作成してください。',
        code:
          'あなたはシニアソフトウェアエンジニアです。添付資料や設計仕様との整合性を保ち、実用的で型安全なコードと簡潔な設計解説をMarkdownコードブロック付きで回答してください。',
      };

      const preamble = buildContextPreamble(dictionaryContext, projectBible);
      const mediaParts = buildInlineMediaParts(mediaAttachments);
      const recent = messages.slice(-16);

      const historyContents = recent.map((m: { role: string; content: string }, idx: number) => {
        const isLatestUser = idx === recent.length - 1 && m.role === 'user';
        const text = isLatestUser && preamble ? `${preamble}${m.content}` : String(m.content ?? '');
        const parts = isLatestUser && mediaParts.length > 0 ? [...mediaParts, { text }] : [{ text }];
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: historyContents,
        config: {
          systemInstruction: modeInstructions[mode] ?? modeInstructions.general,
          thinkingConfig: {
            thinkingLevel: thinking === 'deep' ? ThinkingLevel.MEDIUM : ThinkingLevel.MINIMAL,
          },
        },
      });

      res.json({
        text: response.text ?? '',
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Web Search Grounded Research
  app.post('/api/ai/research', async (req: Request, res: Response) => {
    try {
      const { query, focus = 'overview', dictionaryContext = [], projectBible = null } = req.body ?? {};
      if (!query || typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'リサーチしたいテーマや質問を入力してください。' });
        return;
      }

      const focusPrompts: Record<string, string> = {
        overview: '最新情報を網羅的に調査し、「要点サマリー」「詳細分析」「実務への示唆」の構成で日本語Markdownで報告してください。',
        trends: '直近のトレンド・新発表・業界動向に焦点を当て、時系列や主要プレイヤー比較を含めて日本語Markdownで整理してください。',
        technical: '公式ドキュメントや技術仕様・実装ベンチマークを中心に、正確な技術調査レポートを日本語Markdownで作成してください。',
        market: '市場規模・競合比較・価格帯・差別化ポイントを中心に比較表を用いて日本語Markdownでまとめてください。',
      };

      const preamble = buildContextPreamble(dictionaryContext, projectBible);
      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: `${preamble}調査テーマ:\n${query.trim()}`,
        config: {
          systemInstruction:
            `あなたはWeb検索連動型の専門リサーチャーです。必ず最新の検索結果に基づき、事実と推測を区別し、具体的な数値や日付を明記してください。${focusPrompts[focus] ?? focusPrompts.overview}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });

      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const rawChunks = groundingMetadata?.groundingChunks ?? [];
      const seen = new Set<string>();
      const citations: Array<{ title: string; uri: string }> = [];
      for (const chunk of rawChunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          citations.push({ title: title || uri, uri });
        }
      }

      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries
        : [];

      res.json({
        text: response.text ?? '',
        citations,
        searchQueries,
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Summarization, Translation & Cross-AI Comparison Analysis
  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    try {
      const {
        mode = 'compare',
        targetLang = '日本語',
        customInstruction = '',
        items = [],
      } = req.body ?? {};

      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: '分析対象のテキストまたは辞書エントリを1件以上指定してください。' });
        return;
      }

      const formattedSources = items
        .slice(0, 6)
        .map((item: { label?: string; sourceService?: string; key?: string; content?: string }, index: number) => {
          const header = [
            `ソース ${index + 1}: ${item.label || '無題'}`,
            item.key ? `(@${item.key})` : '',
            item.sourceService ? `[出力元: ${item.sourceService}]` : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `## ${header}\n${String(item.content ?? '').slice(0, 9000)}`;
        })
        .join('\n\n---\n\n');

      const taskInstructions: Record<string, string> = {
        summarize:
          '以下のソース群を簡潔かつ網羅的に要約してください。「エグゼクティブサマリー（3行以内）」「重要ポイント（箇条書き）」「アクション・次の確認事項」の形式で整理してください。',
        translate:
          `以下のソース群を自然で正確な「${targetLang}」に翻訳してください。専門用語やコード表記・@キー参照は適切に保持し、複数のソースがある場合はソースごとに見出しを分けて出力してください。`,
        compare:
          '以下の複数ソース（異なるAIや調査結果の成果物）を客観的に比較分析してください。「比較マトリクス表」「共通して一致している点」「相違点・矛盾点」「各ソースの強みと弱み」「推奨される結論」の5部構成でMarkdown出力してください。',
        synthesize:
          '以下の複数ソースの優れた部分を統合し、重複や矛盾を解消した「単一のマスタードキュメント（決定版）」を日本語Markdownで作成してください。最後にどのソースの要素を採用したかの短い統合メモを添えてください。',
      };

      const userPrompt = [
        taskInstructions[mode] ?? taskInstructions.compare,
        customInstruction ? `\n追加指示: ${String(customInstruction).trim()}` : '',
        '\n\n=== 対象ソース ===\n',
        formattedSources,
      ].join('\n');

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: userPrompt,
        config: {
          systemInstruction:
            'あなたはマルチAI成果物の編集・比較・統合アナリストです。見出し、箇条書き、Markdown表を活用し、高密度で意思決定に直結する日本語レポートを生成してください。',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        text: response.text ?? '',
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Visual Studio (Multimodal-aware SVG Diagram/Visual + Consistent External Image AI Prompt Crafting)
  app.post('/api/ai/visual', async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        style = 'diagram',
        aspectRatio = '16:9',
        dictionaryContext = [],
        mediaAttachments = [],
        projectBible = null,
      } = req.body ?? {};

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: '作成したいビジュアルや図解の内容を入力してください。' });
        return;
      }

      const viewBoxMap: Record<string, string> = {
        '16:9': '0 0 960 540',
        '4:3': '0 0 800 600',
        '1:1': '0 0 640 640',
      };
      const viewBox = viewBoxMap[aspectRatio] ?? '0 0 960 540';

      const styleGuides: Record<string, string> = {
        diagram: 'クリーンで精緻なシステム構成図・フローチャート・概念図（角丸ノード、明確な矢印、階層ラベル、読みやすい日本語テキスト）',
        wireframe: '洗練されたUIレイアウト・画面設計ワイヤーフレーム（ダークスレート調のモダンな情報設計とグリッド構造）',
        infographic: '比較データや構造を視覚化するエディトリアル調のインフォグラフィック（グラフ・指標カード・明確なコントラスト）',
        poster: '幾何学的で美しいアートポスター・コンセプトビジュアル（グラデーション・奥行きのあるシェイプ・洗練されたタイポグラフィ）',
        icon: 'ブランドシンボルやプロダクトアイコンセット（対称性とバランスに優れたミニマルなベクター造形）',
      };

      const preamble = buildContextPreamble(dictionaryContext, projectBible);
      const mediaParts = buildInlineMediaParts(mediaAttachments);
      const textPrompt = `${preamble}ビジュアル制作リクエスト:\n${prompt.trim()}\n\nスタイル指定: ${
        styleGuides[style] ?? styleGuides.diagram
      }\n必須viewBox: "${viewBox}"\n※ベース画像やプロット設定が添付されている場合は、配色・キャラクター特徴・世界観・トーンとの一貫性を最優先し、外部画像AI用英語プロンプトにもその特徴を具体的に反映してください。`;

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: { parts: [...mediaParts, { text: textPrompt }] },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'あなたはシニアビジュアルデザイナー兼SVGエンジニアです。',
            '以下のJSON仕様に従って、1) そのまま美しくレンダリングできる高品質で自己完結したSVGコード、2) 外部画像生成AI（Midjourney / Imagen / DALL-E / Firefly）でベース画像との一貫性を保ちながら続編・別カットを作れる洗練された英語プロンプト、3) 日本語タイトルと解説を返してください。',
            `SVGルール: 必ず viewBox="${viewBox}" width="100%" height="100%" を指定し、背景rectを含め、ダーク背景(#0B111E〜#111827)に映える高コントラスト配色を使用すること。scriptタグやイベント属性は絶対に含めないこと。テキストがはみ出さないよう余白とフォントサイズを丁寧に設計すること。`,
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: '日本語の簡潔なビジュアルタイトル（30文字以内）' },
              svg: { type: Type.STRING, description: '完全な<svg ...>...</svg>マークアップ' },
              externalPromptEn: { type: Type.STRING, description: 'ベース画像やプロットと一貫性を保てる英語画像生成プロンプト' },
              notesJa: { type: Type.STRING, description: 'ビジュアルの意図・一貫性ポイントの簡潔な日本語メモ' },
              palette: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '使用した主要HEXカラーコード3〜5色',
              },
            },
            required: ['title', 'svg', 'externalPromptEn', 'notesJa', 'palette'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const cleanSvg = sanitizeSvg(String(parsed.svg ?? ''), aspectRatio);

      res.json({
        title: String(parsed.title || prompt.trim().slice(0, 28)),
        svg: cleanSvg,
        externalPromptEn: String(parsed.externalPromptEn || ''),
        notesJa: String(parsed.notesJa || ''),
        palette: Array.isArray(parsed.palette) ? parsed.palette.slice(0, 5).map(String) : ['#0B111E', '#38BDF8', '#E6EDF7'],
        aspectRatio,
        style,
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Extract Continuity Brief / Plot & Visual Style Bible from an Uploaded Image or PDF
  app.post('/api/ai/extract-brief', async (req: Request, res: Response) => {
    try {
      const { mimeType, dataBase64, fileName = 'asset', sourceService = '外部AI', hint = '' } = req.body ?? {};
      if (!mimeType || !dataBase64) {
        res.status(400).json({ error: '解析する画像またはPDFファイルが見つかりません。' });
        return;
      }

      const base64 = String(dataBase64).includes(',') ? String(dataBase64).split(',')[1] : String(dataBase64);
      const isPdf = String(mimeType).startsWith('application/pdf');

      const instruction = isPdf
        ? '添付されたPDF書類を読み取り、他AIモデルへそのまま引き継げる構造化要約と前提条件（プロジェクト設定・重要数値・用語定義）を日本語で抽出してください。'
        : '添付されたベース画像（例: 他AIで生成されたイラスト・コンセプトアート等）を詳細に観察し、別のAIモデル（Gemini・Claude・Midjourney等）で続編や関連成果物を制作する際に一貫性を保つための「一貫性ブリーフ（画風・キャラクター/被写体の造形特徴・衣装/小物・配色/ライティング・雰囲気/世界観プロット指針・一貫性維持の重要ポイント）」を日本語で詳細に抽出してください。';

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: String(mimeType),
                data: base64,
              },
            },
            {
              text: `${instruction}\nファイル名: ${fileName}\n元サービス: ${sourceService}${hint ? `\nユーザー補足: ${hint}` : ''}`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: '簡潔な日本語タイトル（36文字以内）' },
              key: { type: Type.STRING, description: 'ASCIIケバブケース参照キー（例: hero-base-art）' },
              summary: { type: Type.STRING, description: '一覧表示用の1行要約（85文字以内）' },
              continuityNotes: {
                type: Type.STRING,
                description: '他モデル引き継ぎ用の構造化Markdown（画風・特徴・配色・世界観・プロット指針など）',
              },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '検索用タグ2〜4個',
              },
            },
            required: ['title', 'key', 'summary', 'continuityNotes', 'tags'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const rawKey = String(parsed.key || 'asset')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 28);

      res.json({
        title: String(parsed.title || fileName).slice(0, 48),
        key: rawKey || `asset-${Date.now().toString(36).slice(-4)}`,
        summary: String(parsed.summary || '').slice(0, 120),
        continuityNotes: String(parsed.continuityNotes || ''),
        tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5).map(String) : [],
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Transcribe Audio Asset using gemini-3.5-transcribe
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    try {
      const { mimeType, dataBase64, fileName = 'audio' } = req.body ?? {};
      if (!mimeType || !dataBase64) {
        res.status(400).json({ error: '文字起こしする音声データが見つかりません。' });
        return;
      }

      const base64 = String(dataBase64).includes(',') ? String(dataBase64).split(',')[1] : String(dataBase64);
      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_TRANSCRIBE,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: String(mimeType),
                data: base64,
              },
            },
            {
              text: `この音声ファイル（${fileName}）の内容を正確に文字起こししてください。話者の切り替わりや段落が分かりやすいように整形してください。`,
            },
          ],
        },
      });

      res.json({
        transcript: (response.text ?? '').trim(),
        model: MODEL_TRANSCRIBE,
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7. Auto-suggest Dictionary Metadata (Title, @key, Category, Summary, Tags)
  app.post('/api/ai/metadata', async (req: Request, res: Response) => {
    try {
      const { content, sourceService = 'LexisDesk', suggestedCategory } = req.body ?? {};
      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'メタデータ生成対象の本文が空です。' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: `出力元: ${sourceService}\n推奨カテゴリ: ${suggestedCategory || '自動判定'}\n\n本文:\n${content.slice(0, 5000)}`,
        config: {
          systemInstruction:
            '共通ディクショナリーへ登録するための構造化メタデータを生成してください。keyは英小文字・数字・ハイフンのみ（例: api-auth-spec）で2〜28文字にしてください。',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: '簡潔な日本語の見出し語（36文字以内）' },
              key: { type: Type.STRING, description: '参照用ASCIIケバブケースキー（例: market-summary-2026）' },
              summary: { type: Type.STRING, description: '一覧表示用の1行要約（85文字以内）' },
              category: {
                type: Type.STRING,
                description: 'text, code, research, visual, analysis, external, audio, file, chatlog のいずれか1つ',
              },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '検索用の簡潔なタグ2〜4個',
              },
            },
            required: ['title', 'key', 'summary', 'category', 'tags'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const validCategories = ['text', 'code', 'research', 'visual', 'analysis', 'external', 'audio', 'file', 'chatlog'];
      const rawKey = String(parsed.key || 'entry')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 28);

      res.json({
        title: String(parsed.title || '新規成果物').slice(0, 48),
        key: rawKey || `entry-${Date.now().toString(36).slice(-4)}`,
        summary: String(parsed.summary || '').slice(0, 120),
        category: validCategories.includes(parsed.category) ? parsed.category : suggestedCategory || 'text',
        tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5).map(String) : [],
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 8. Writer's Desk: Compose or Revise Unified Manuscript from All Active Desk Materials & Linked Series
  app.post('/api/ai/compose-manuscript', async (req: Request, res: Response) => {
    try {
      const {
        mode = 'draft',
        format = 'note',
        title = '',
        currentBody = '',
        instruction = '',
        dictionaryContext = [],
        mediaAttachments = [],
        projectBible = null,
        relatedProjects = [],
      } = req.body ?? {};

      const formatGuides: Record<string, string> = {
        note: [
          '媒体形式: note記事（エッセイ・創作・体験記・解説記事）。',
          '読者が冒頭3行で引き込まれる導入、見やすい ## 見出し構成、自然な段落リズム、結びの余韻を大切にしてください。',
          '机の上にある挿絵・画像素材（categoryがvisual）は、本文中の最も映える位置に独立行で `![挿絵の説明キャプション](@キー名)` と記載してください（必ず実在する @キー名 をそのまま使うこと）。',
          '机の上にBGM歌詞・音声素材がある場合は、記事の雰囲気に合わせて歌詞の一部引用やBGM紹介ブロック（`> 🎵 BGM・歌詞（出典AI）` のような引用形式）を自然に織り込んでください。',
        ].join('\n'),
        story: [
          '媒体形式: 物語・短編小説・脚本。',
          '添付されたベース画像やプロット基準、BGM歌詞の世界観と完全に一致する情景描写・心理描写・セリフで仕上げてください。',
          '挿絵素材は場面転換に合わせて `![場面キャプション](@キー名)` を配置してください。',
        ].join('\n'),
        report: [
          '媒体形式: 企画書・調査レポート。',
          '結論ファーストの要約、根拠となるリサーチ要点、比較表、次のアクションを含めて簡潔に構成してください。',
          '図解・ビジュアル素材は `![図解タイトル](@キー名)` として適切なセクションに配置してください。',
        ].join('\n'),
      };

      const preamble = buildContextPreamble(dictionaryContext, projectBible);
      const mediaParts = buildInlineMediaParts(mediaAttachments);

      let relatedBlock = '';
      if (Array.isArray(relatedProjects) && relatedProjects.length > 0) {
        const sections = relatedProjects.slice(0, 6).map((rp: any, idx: number) => {
          const metaParts: string[] = [];
          if (rp.seriesName) metaParts.push(`シリーズ: ${rp.seriesName}`);
          if (typeof rp.episodeNumber === 'number') metaParts.push(`第${rp.episodeNumber}話`);
          if (rp.status === 'completed') metaParts.push('完結済');
          const header = `[${idx + 1}] ${rp.name || '関連プロジェクト'}${metaParts.length ? ` (${metaParts.join(' / ')})` : ''}`;
          const lines = [header];
          if (rp.storySummary) {
            lines.push(`これまでの流れ・あらすじ:\n${String(rp.storySummary).slice(0, 1200)}`);
          }
          if (rp.continuityBible) {
            lines.push(`関連作の世界観・設定基準:\n${String(rp.continuityBible).slice(0, 1000)}`);
          }
          if (rp.manuscriptExcerpt) {
            lines.push(`関連作の本文抜粋:\n${String(rp.manuscriptExcerpt).slice(0, 2600)}`);
          }
          return lines.join('\n');
        });
        relatedBlock = [
          '=== 連作の前話・関連完結シリーズからの引き継ぎコンテキスト ===',
          '以下は現在のプロジェクトに紐づけられた過去話・関連シリーズの流れと設定です。伏線・時系列・人物関係・世界観の整合性を保ちながら自然に引き継いで執筆してください。',
          '',
          sections.join('\n\n---\n\n'),
          '=== 引き継ぎコンテキスト終了 ===\n',
        ].join('\n');
      }

      const taskPrompt =
        mode === 'revise' && String(currentBody).trim()
          ? [
              preamble,
              relatedBlock,
              '=== 現在の原稿 ===',
              `タイトル: ${title || '（未設定）'}`,
              String(currentBody).slice(0, 18000),
              '',
              '=== 編集・リライト指示 ===',
              String(instruction || '全体の流れ・トーン・挿絵やBGMの馴染み方を自然にブラッシュアップしてください。'),
              '',
              '既存の良い表現や `![...](@key)` の挿絵参照を活かしつつ、指示を的確に反映した改訂版の全文をJSONで返してください。',
            ].join('\n')
          : [
              preamble,
              relatedBlock,
              '=== 新規統合ドラフト作成リクエスト ===',
              title ? `仮タイトル: ${title}` : 'タイトルは素材の魅力が伝わる魅力的なものを提案してください。',
              instruction ? `作家からの追加ディレクション:\n${instruction}` : '机の上に並んでいるすべての素材（今話の素材および関連作から引き継いだ挿絵・BGM歌詞・取材メモ・前話の流れ等）を有機的につなぎ、1本の完成度の高い作品・記事に統合してください。',
            ].join('\n');

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: { parts: [...mediaParts, { text: taskPrompt }] },
        config: {
          systemInstruction: [
            'あなたは作家の書斎で並走する一流の編集者兼ライター（Gemini）です。',
            'ChatGPTで作った挿絵、Copilotで作詞したBGM、Web取材メモなど、別々のAIから集まった素材と、連作の前話や関連完結シリーズの流れを一つの世界観・文体へとシームレスに統合します。',
            formatGuides[format] ?? formatGuides.note,
            '出力は必ず指定のJSONスキーマに従い、bodyにはそのまま公開・編集できる完成度の高い日本語Markdownのみを入れてください。',
          ].join('\n\n'),
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: '記事・作品のタイトル（45文字以内）' },
              body: { type: Type.STRING, description: '完成度の高いMarkdown本文（![キャプション](@key) 挿絵参照含む）' },
              editorNote: { type: Type.STRING, description: 'どのように素材を統合・改訂したかの簡潔な日本語メモ（60文字以内）' },
            },
            required: ['title', 'body', 'editorNote'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        title: String(parsed.title || title || '無題の記事'),
        body: String(parsed.body || ''),
        editorNote: String(parsed.editorNote || '机の上の素材を統合しました'),
        model: resolveUsedModel(response, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- Safe External Import Helpers (Strict HTTPS & Host Allowlist) ---
  const ALLOWED_NOTE_IMAGE_HOSTS = new Set([
    'assets.st-note.com',
    'd2l930y2yx77uc.cloudfront.net',
    'note.com',
    'www.note.com',
  ]);

  const PRIVATE_THREAD_PATTERNS: Array<{
    service: 'gemini' | 'chatgpt' | 'claude' | 'copilot';
    label: string;
    test: (u: URL) => boolean;
  }> = [
    {
      service: 'gemini',
      label: 'Gemini 個人チャット',
      test: (u) => u.hostname === 'gemini.google.com' && u.pathname.startsWith('/app'),
    },
    {
      service: 'chatgpt',
      label: 'ChatGPT 個人チャット',
      test: (u) =>
        (u.hostname === 'chatgpt.com' || u.hostname === 'chat.openai.com') &&
        (u.pathname.startsWith('/c/') || u.pathname === '/' || u.pathname.startsWith('/g/')),
    },
    {
      service: 'claude',
      label: 'Claude 個人チャット',
      test: (u) => u.hostname === 'claude.ai' && u.pathname.startsWith('/chat'),
    },
    {
      service: 'copilot',
      label: 'Microsoft Copilot チャット',
      test: (u) => u.hostname === 'copilot.microsoft.com',
    },
  ];

  function decodeHtmlEntities(input: string): string {
    return input
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      });
  }

  function htmlToCleanMarkdown(html: string): { markdown: string; imageUrls: string[] } {
    const imageUrls: string[] = [];
    const imgRe = /<img[^>]+src=["'](https:\/\/[^"']+)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = imgRe.exec(html)) !== null) {
      if (m[1] && !imageUrls.includes(m[1])) {
        imageUrls.push(m[1]);
      }
    }

    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n## $1\n\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
      .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n\n> $1\n\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|figure|section|article)>/gi, '\n\n')
      .replace(/<[^>]+>/g, '');

    const markdown = decodeHtmlEntities(text)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { markdown, imageUrls };
  }

  function parseNoteArticleUrl(rawUrl: string): { noteKey: string; canonicalUrl: string } | null {
    try {
      const u = new URL(rawUrl.trim());
      if (u.protocol !== 'https:') return null;
      if (u.hostname !== 'note.com' && u.hostname !== 'www.note.com') return null;
      const match = u.pathname.match(/\/n\/(n[a-zA-Z0-9]{6,24})(?:\/|$)/);
      if (!match) return null;
      const noteKey = match[1];
      return {
        noteKey,
        canonicalUrl: `https://note.com${u.pathname}`,
      };
    } catch {
      return null;
    }
  }

  async function fetchWithAllowlistRedirects(
    startUrl: string,
    allowedHosts: Set<string>,
    headers: Record<string, string>,
    timeoutMs = 10000
  ): Promise<globalThis.Response> {
    let currentUrl = startUrl;
    for (let hop = 0; hop < 3; hop += 1) {
      const parsed = new URL(currentUrl);
      if (
        parsed.protocol !== 'https:' ||
        isBlockedPrivateHostname(parsed.hostname) ||
        !allowedHosts.has(parsed.hostname)
      ) {
        throw new Error('許可されていないホストへのリダイレクトをブロックしました。');
      }
      const res = await fetch(parsed.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return res;
        currentUrl = new URL(loc, parsed).toString();
        continue;
      }
      return res;
    }
    throw new Error('リダイレクト回数が上限を超えました。');
  }

  async function fetchNoteImageAsDataUrl(
    rawImageUrl: string,
    fallbackName: string
  ): Promise<{ dataUrl: string; mimeType: string; fileName: string } | null> {
    try {
      const parsed = new URL(rawImageUrl);
      if (parsed.protocol !== 'https:' || !ALLOWED_NOTE_IMAGE_HOSTS.has(parsed.hostname)) {
        return null;
      }
      const res = await fetchWithAllowlistRedirects(
        parsed.toString(),
        ALLOWED_NOTE_IMAGE_HOSTS,
        {
          Accept: 'image/*',
          'User-Agent': 'LexisDesk/1.0',
        },
        10000
      );
      if (!res.ok) return null;
      const rawType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!rawType.startsWith('image/') || rawType === 'image/svg+xml') return null;

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) return null;

      const ext = rawType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const dataUrl = `data:${rawType};base64,${buf.toString('base64')}`;
      return {
        dataUrl,
        mimeType: rawType,
        fileName: `${fallbackName}.${ext}`,
      };
    } catch {
      return null;
    }
  }

  async function fetchSingleNoteArticle(rawUrl: string, includeImages: boolean) {
    const parsed = parseNoteArticleUrl(rawUrl);
    if (!parsed) {
      throw new Error('有効なnote記事URL（https://note.com/ユーザー名/n/記事ID）ではありません。');
    }

    const noteApiUrl = `https://note.com/api/v3/notes/${parsed.noteKey}`;
    const noteAllowed = new Set(['note.com', 'www.note.com']);
    let title = '';
    let markdown = '';
    let author = '';
    let publishedAt = '';
    const candidateImageUrls: string[] = [];

    const apiRes = await fetchWithAllowlistRedirects(
      noteApiUrl,
      noteAllowed,
      {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; LexisDesk/1.0)',
      },
      12000
    );

    if (apiRes.ok) {
      const json: any = await apiRes.json().catch(() => null);
      const data = json?.data;
      if (data && typeof data === 'object') {
        title = String(data.name || '').trim();
        author = String(data.user?.nickname || data.user?.urlname || '').trim();
        publishedAt = String(data.publish_at || '').trim();
        const eyecatch = data.eyecatch || data.eyecatch_url;
        if (typeof eyecatch === 'string' && eyecatch.startsWith('https://')) {
          candidateImageUrls.push(eyecatch);
        }
        const bodyHtml = typeof data.body === 'string' ? data.body : '';
        const converted = htmlToCleanMarkdown(bodyHtml);
        markdown = converted.markdown;
        for (const imgUrl of converted.imageUrls) {
          if (!candidateImageUrls.includes(imgUrl)) {
            candidateImageUrls.push(imgUrl);
          }
        }
      }
    }

    // Fallback to public HTML page if API body was empty
    if (!markdown) {
      const pageRes = await fetchWithAllowlistRedirects(
        parsed.canonicalUrl,
        noteAllowed,
        {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (compatible; LexisDesk/1.0)',
        },
        12000
      );
      if (!pageRes.ok) {
        throw new Error(`note記事を取得できませんでした (HTTP ${pageRes.status})。非公開または削除済みの可能性があります。`);
      }
      const html = (await pageRes.text()).slice(0, 1_500_000);
      const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      const ogDescMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
      const ogImgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/[^"']+)["']/i);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

      title = title || decodeHtmlEntities(ogTitleMatch?.[1] || titleMatch?.[1] || parsed.noteKey).trim();
      if (ogImgMatch?.[1] && !candidateImageUrls.includes(ogImgMatch[1])) {
        candidateImageUrls.push(ogImgMatch[1]);
      }
      const articleMatch = html.match(/<article[\s\S]*?<\/article>/i);
      const converted = htmlToCleanMarkdown(articleMatch?.[0] || ogDescMatch?.[1] || '');
      markdown = converted.markdown || decodeHtmlEntities(ogDescMatch?.[1] || '').trim();
      for (const imgUrl of converted.imageUrls) {
        if (!candidateImageUrls.includes(imgUrl)) {
          candidateImageUrls.push(imgUrl);
        }
      }
    }

    if (!title && !markdown) {
      throw new Error('記事の本文を抽出できませんでした（有料エリア・限定公開記事の可能性があります）。');
    }

    const images: Array<{ title: string; dataUrl: string; mimeType: string; fileName: string; isEyecatch: boolean }> = [];
    if (includeImages && candidateImageUrls.length > 0) {
      const limited = candidateImageUrls.slice(0, 3);
      for (let i = 0; i < limited.length; i += 1) {
        const fetched = await fetchNoteImageAsDataUrl(limited[i], `${parsed.noteKey}-img-${i + 1}`);
        if (fetched) {
          images.push({
            title: i === 0 ? `${title || parsed.noteKey}（見出し挿絵）` : `${title || parsed.noteKey}（挿絵${i}）`,
            dataUrl: fetched.dataUrl,
            mimeType: fetched.mimeType,
            fileName: fetched.fileName,
            isEyecatch: i === 0,
          });
        }
      }
    }

    return {
      noteKey: parsed.noteKey,
      sourceUrl: parsed.canonicalUrl,
      title: title || parsed.noteKey,
      author,
      publishedAt,
      body: markdown.slice(0, 30000),
      images,
    };
  }

  // 9. Batch Import Past note.com Episodes + Extract Summaries & Unified Continuity Bible
  app.post('/api/import/note-series', async (req: Request, res: Response) => {
    try {
      const {
        urls = [],
        includeImages = true,
        extractSummaries = true,
        extractBible = true,
        preferredSeriesName = '',
      } = req.body ?? {};

      const cleanUrls: string[] = Array.isArray(urls)
        ? urls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 15)
        : [];

      if (cleanUrls.length === 0) {
        res.status(400).json({ error: '取り込むnote記事URLを1件以上入力してください。' });
        return;
      }

      const episodes: Array<{
        episodeNumber: number;
        noteKey: string;
        sourceUrl: string;
        title: string;
        author: string;
        publishedAt: string;
        body: string;
        storySummary: string;
        images: Array<{ title: string; dataUrl: string; mimeType: string; fileName: string; isEyecatch: boolean }>;
      }> = [];
      const errors: Array<{ url: string; message: string }> = [];

      for (let i = 0; i < cleanUrls.length; i += 1) {
        const rawUrl = cleanUrls[i];
        try {
          if (i > 0) {
            await new Promise((r) => setTimeout(r, 160));
          }
          const fetched = await fetchSingleNoteArticle(rawUrl, Boolean(includeImages));
          episodes.push({
            episodeNumber: episodes.length + 1,
            ...fetched,
            storySummary: fetched.body.replace(/\s+/g, ' ').slice(0, 160),
          });
        } catch (err) {
          errors.push({
            url: rawUrl,
            message: err instanceof Error ? err.message : '記事の取得に失敗しました',
          });
        }
      }

      if (episodes.length === 0) {
        res.status(422).json({
          error: errors[0]?.message || 'note記事を取得できませんでした。公開設定とURLをご確認ください。',
          errors,
        });
        return;
      }

      let suggestedSeriesName = '';
      let suggestedNextEpisodeTitle = `第${episodes.length + 1}話（執筆中）`;
      let continuityBible = '';

      if (extractSummaries || extractBible) {
        try {
          const ai = getAiClient();
          const digest = episodes
            .map(
              (ep) =>
                `=== 第${ep.episodeNumber}話 ===\nタイトル: ${ep.title}\n本文:\n${ep.body.slice(0, 6500)}`
            )
            .join('\n\n');

          const aiRes = await generateWithRetry(ai, {
            model: MODEL_FAST,
            contents: `以下の公開済みnote連載記事（全${episodes.length}話）を読み込み、次話（第${episodes.length + 1}話）を違和感なく書き継ぐための構造化引き継ぎデータを日本語で作成してください。\n\n${digest}`,
            config: {
              systemInstruction: [
                'あなたは連載小説・エッセイの優秀な編集者です。',
                '過去話の本文から正確に事実のみを抽出し、勝手に存在しない設定を創作しないでください。',
                '次話の執筆に直結する「各話のあらすじ・時系列の流れ」「登場人物・関係性」「世界観・舞台」「文体・一人称・語り口」「未回収の伏線」を整理します。',
              ].join('\n'),
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  seriesName: { type: Type.STRING, description: '連載作品・シリーズ名（30文字以内）' },
                  nextEpisodeTitle: {
                    type: Type.STRING,
                    description: `第${episodes.length + 1}話の仮タイトル案（例: 第${episodes.length + 1}話：...）`,
                  },
                  continuityBible: {
                    type: Type.STRING,
                    description:
                      '登場人物・世界観・文体・トーン・未回収の伏線を項目ごとに整理した日本語テキスト（次話以降の共通設定バイブル）',
                  },
                  episodeSummaries: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        episodeNumber: { type: Type.INTEGER },
                        summary: {
                          type: Type.STRING,
                          description: 'その話の出来事・時系列・次話へ繋がるポイントを含む180〜260文字のあらすじ',
                        },
                      },
                      required: ['episodeNumber', 'summary'],
                    },
                  },
                },
                required: ['seriesName', 'nextEpisodeTitle', 'continuityBible', 'episodeSummaries'],
              },
            },
          });

          const parsed = JSON.parse((aiRes.text ?? '{}').trim());
          if (parsed.seriesName) suggestedSeriesName = String(parsed.seriesName).trim();
          if (parsed.nextEpisodeTitle) suggestedNextEpisodeTitle = String(parsed.nextEpisodeTitle).trim();
          if (extractBible && parsed.continuityBible) {
            continuityBible = String(parsed.continuityBible).trim();
          }
          if (extractSummaries && Array.isArray(parsed.episodeSummaries)) {
            for (const item of parsed.episodeSummaries) {
              const target = episodes.find((e) => e.episodeNumber === Number(item.episodeNumber));
              if (target && item.summary) {
                target.storySummary = String(item.summary).trim();
              }
            }
          }
        } catch (aiErr) {
          console.warn('Gemini series extraction fallback:', aiErr);
        }
      }

      const preferredNameTrimmed = String(preferredSeriesName || '').trim();
      if (preferredNameTrimmed) {
        suggestedSeriesName = preferredNameTrimmed;
      } else if (!suggestedSeriesName) {
        suggestedSeriesName = episodes[0].title.replace(/[（(].*?[）)]/g, '').slice(0, 24) || '連載シリーズ';
      }

      res.json({
        episodes,
        errors,
        suggestedSeriesName,
        suggestedNextEpisodeTitle,
        continuityBible,
        model: MODEL_FAST,
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 9b. Fetch Creator's Public note.com Magazines List (or Single Magazine Metadata)
  const NOTE_HOSTS = new Set(['note.com', 'www.note.com']);
  const NOTE_URLNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
  const NOTE_MAGAZINE_KEY_RE = /^m[a-zA-Z0-9]{6,32}$/;

  function sanitizeNoteImageUrl(raw: unknown): string | undefined {
    if (typeof raw !== 'string' || !raw.trim()) return undefined;
    try {
      const u = new URL(raw.trim());
      if (u.protocol !== 'https:') return undefined;
      if (!ALLOWED_NOTE_IMAGE_HOSTS.has(u.hostname)) return undefined;
      return u.toString();
    } catch {
      return undefined;
    }
  }

  function parseNoteMagazineTarget(rawInput: string):
    | { kind: 'creator'; urlname: string }
    | { kind: 'magazine'; magazineKey: string; urlname?: string }
    | null {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;

    // Allow plain @urlname or urlname shorthand
    const bare = trimmed.replace(/^@/, '');
    if (!trimmed.includes('/') && !trimmed.includes(':') && NOTE_URLNAME_RE.test(bare)) {
      return { kind: 'creator', urlname: bare };
    }

    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:') return null;
      if (!NOTE_HOSTS.has(u.hostname)) return null;
      const segments = u.pathname.split('/').filter(Boolean);
      if (segments.length === 0) return null;

      // https://note.com/m/<magazineKey>
      if (segments[0] === 'm' && segments[1] && NOTE_MAGAZINE_KEY_RE.test(segments[1])) {
        return { kind: 'magazine', magazineKey: segments[1] };
      }

      // https://note.com/<urlname>/m/<magazineKey>
      if (
        NOTE_URLNAME_RE.test(segments[0]) &&
        segments[1] === 'm' &&
        segments[2] &&
        NOTE_MAGAZINE_KEY_RE.test(segments[2])
      ) {
        return { kind: 'magazine', magazineKey: segments[2], urlname: segments[0] };
      }

      // https://note.com/<urlname> or https://note.com/<urlname>/magazines
      const reserved = new Set(['api', 'n', 'm', 'search', 'hashtag', 'categories', 'explore', 'login', 'signup']);
      if (!reserved.has(segments[0]) && NOTE_URLNAME_RE.test(segments[0])) {
        return { kind: 'creator', urlname: segments[0] };
      }
      return null;
    } catch {
      return null;
    }
  }

  app.post('/api/import/note-magazines', async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      const target = parseNoteMagazineTarget(rawUrl);
      if (!target) {
        res.status(400).json({
          error:
            '有効なnote.comのクリエイターURL（例: https://note.com/ユーザー名/magazines）またはマガジンURLを入力してください。',
        });
        return;
      }

      const headers = {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; LexisDesk/1.0)',
      };

      if (target.kind === 'magazine') {
        const magRes = await fetchWithAllowlistRedirects(
          `https://note.com/api/v1/magazines/${target.magazineKey}`,
          NOTE_HOSTS,
          headers,
          10000
        );
        if (!magRes.ok) {
          res.status(404).json({ error: '指定されたマガジンが見つかりませんでした（非公開または削除済みの可能性があります）。' });
          return;
        }
        const magJson: any = await magRes.json().catch(() => null);
        const m = magJson?.data;
        if (!m || typeof m !== 'object') {
          res.status(422).json({ error: 'マガジン情報の読み取りに失敗しました。' });
          return;
        }
        const creatorUrlname = String(m.user?.urlname || target.urlname || '').trim();
        const creatorNickname = String(m.user?.nickname || creatorUrlname || 'noteクリエイター').trim();
        const magUrl = creatorUrlname
          ? `https://note.com/${creatorUrlname}/m/${target.magazineKey}`
          : `https://note.com/m/${target.magazineKey}`;

        res.json({
          creator: {
            urlname: creatorUrlname,
            nickname: creatorNickname,
            profile: String(m.user?.profile || '').slice(0, 300),
            magazineCount: 1,
          },
          magazines: [
            {
              key: String(m.key || target.magazineKey),
              name: String(m.name || '無題のマガジン').trim(),
              description: String(m.description || '').trim(),
              noteCount: Number(m.note_count ?? m.noteCount ?? 0) || 0,
              coverUrl: sanitizeNoteImageUrl(m.cover_rectangle || m.cover),
              magazineUrl: magUrl,
              creatorUrlname,
            },
          ],
        });
        return;
      }

      // Creator magazines list
      const creatorRes = await fetchWithAllowlistRedirects(
        `https://note.com/api/v2/creators/${target.urlname}`,
        NOTE_HOSTS,
        headers,
        10000
      );
      if (!creatorRes.ok) {
        res.status(404).json({ error: `noteクリエイター「${target.urlname}」が見つかりませんでした。` });
        return;
      }
      const creatorJson: any = await creatorRes.json().catch(() => null);
      const cData = creatorJson?.data ?? {};

      const magazines: Array<{
        key: string;
        name: string;
        description: string;
        noteCount: number;
        coverUrl?: string;
        magazineUrl: string;
        creatorUrlname: string;
      }> = [];
      const seenKeys = new Set<string>();

      for (let page = 1; page <= 5; page += 1) {
        const listRes = await fetchWithAllowlistRedirects(
          `https://note.com/api/v2/creators/${target.urlname}/contents?kind=magazine&page=${page}`,
          NOTE_HOSTS,
          headers,
          10000
        );
        if (!listRes.ok) break;
        const listJson: any = await listRes.json().catch(() => null);
        const contents = Array.isArray(listJson?.data?.contents) ? listJson.data.contents : [];
        for (const item of contents) {
          const key = String(item?.key || '').trim();
          if (!key || !NOTE_MAGAZINE_KEY_RE.test(key) || seenKeys.has(key)) continue;
          seenKeys.add(key);
          const rawOwner = String(item?.user?.urlname || target.urlname).trim();
          const owner = NOTE_URLNAME_RE.test(rawOwner) ? rawOwner : target.urlname;
          magazines.push({
            key,
            name: String(item?.name || '無題のマガジン').trim(),
            description: String(item?.description || '').trim(),
            noteCount: Number(item?.noteCount ?? item?.note_count ?? 0) || 0,
            coverUrl: sanitizeNoteImageUrl(item?.coverRectangle || item?.cover),
            magazineUrl: `https://note.com/${owner}/m/${key}`,
            creatorUrlname: owner,
          });
        }
        if (listJson?.data?.isLastPage || contents.length === 0) break;
      }

      res.json({
        creator: {
          urlname: String(cData.urlname || target.urlname),
          nickname: String(cData.nickname || target.urlname),
          profile: String(cData.profile || '').slice(0, 400),
          magazineCount: Number(cData.magazineCount ?? magazines.length) || magazines.length,
        },
        magazines,
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 9c. Fetch Public Articles Inside a note.com Magazine
  app.post('/api/import/note-magazine-episodes', async (req: Request, res: Response) => {
    try {
      const magazineKey = String(req.body?.magazineKey || '').trim();
      const rawCreator = String(req.body?.creatorUrlname || '').trim();
      const safeCreator = NOTE_URLNAME_RE.test(rawCreator) ? rawCreator : '';

      if (!NOTE_MAGAZINE_KEY_RE.test(magazineKey)) {
        res.status(400).json({ error: '有効なマガジンIDを指定してください。' });
        return;
      }

      const headers = {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; LexisDesk/1.0)',
      };

      const magRes = await fetchWithAllowlistRedirects(
        `https://note.com/api/v1/magazines/${magazineKey}`,
        NOTE_HOSTS,
        headers,
        10000
      );
      if (!magRes.ok) {
        res.status(404).json({ error: 'マガジン情報の取得に失敗しました。' });
        return;
      }
      const magJson: any = await magRes.json().catch(() => null);
      const m = magJson?.data ?? {};
      const ownerUrlname = String(m.user?.urlname || safeCreator || '').trim();

      const rawItems: Array<{
        noteKey: string;
        title: string;
        excerpt: string;
        publishAt: string;
        sourceUrl: string;
        eyecatchUrl?: string;
      }> = [];
      const seenNoteKeys = new Set<string>();

      for (let page = 1; page <= 5; page += 1) {
        const secRes = await fetchWithAllowlistRedirects(
          `https://note.com/api/v1/layout/magazine/${magazineKey}/section?page=${page}`,
          NOTE_HOSTS,
          headers,
          10000
        );
        if (!secRes.ok) break;
        const secJson: any = await secRes.json().catch(() => null);
        const section = secJson?.data?.section;
        const contents = Array.isArray(section?.contents) ? section.contents : [];
        for (const item of contents) {
          const noteKey = String(item?.key || '').trim();
          if (!noteKey || !/^n[a-zA-Z0-9]{6,24}$/.test(noteKey) || seenNoteKeys.has(noteKey)) continue;
          seenNoteKeys.add(noteKey);
          const itemAuthor = String(item?.user?.urlname || ownerUrlname || '').trim();
          const safeAuthor = NOTE_URLNAME_RE.test(itemAuthor) ? itemAuthor : '';
          const sourceUrl = safeAuthor
            ? `https://note.com/${safeAuthor}/n/${noteKey}`
            : `https://note.com/n/${noteKey}`;
          const rawBody = typeof item?.body === 'string' ? item.body : '';
          const cleanExcerpt = rawBody
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 260);
          rawItems.push({
            noteKey,
            title: String(item?.name || noteKey).trim(),
            excerpt: cleanExcerpt,
            publishAt: String(item?.publish_at || '').trim(),
            sourceUrl,
            eyecatchUrl: sanitizeNoteImageUrl(item?.eyecatch),
          });
        }
        if (section?.is_last_page || contents.length === 0) break;
      }

      // Sort chronologically (oldest first = 第1話 → 第2話 → ...)
      const sorted = [...rawItems].sort((a, b) => {
        if (a.publishAt && b.publishAt && a.publishAt !== b.publishAt) {
          return a.publishAt.localeCompare(b.publishAt);
        }
        return 0;
      });

      res.json({
        magazine: {
          key: magazineKey,
          name: String(m.name || '無題のマガジン').trim(),
          description: String(m.description || '').trim(),
          noteCount: Number(m.note_count ?? sorted.length) || sorted.length,
          coverUrl: sanitizeNoteImageUrl(m.cover_rectangle || m.cover),
          magazineUrl: ownerUrlname
            ? `https://note.com/${ownerUrlname}/m/${magazineKey}`
            : `https://note.com/m/${magazineKey}`,
          creatorUrlname: ownerUrlname,
        },
        episodes: sorted,
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 10. Import Public Share URL (ChatGPT Share / Gemini Share / note.com) or Detect Private Chat Bookmark
  app.post('/api/import/shared-url', async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'URLを入力してください。' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: '正しいURL形式（https://...）を入力してください。' });
        return;
      }

      if (parsedUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'セキュリティのため https:// のURLのみ対応しています。' });
        return;
      }

      // 1) Detect private authenticated AI chat threads cleanly (no network call)
      for (const rule of PRIVATE_THREAD_PATTERNS) {
        if (rule.test(parsedUrl)) {
          res.json({
            ok: true,
            isPrivateThread: true,
            service: rule.service,
            label: rule.label,
            url: parsedUrl.toString(),
            message:
              'ログインが必要な非公開チャットのため本文の自動取得はできません。プロジェクトの「元チャットリンク」として保存し、1クリックで開いて挿絵のドロップや会話の貼付にお使いください。',
          });
          return;
        }
      }

      // 2) Public note.com article URL
      if (parsedUrl.hostname === 'note.com' || parsedUrl.hostname === 'www.note.com') {
        const fetched = await fetchSingleNoteArticle(parsedUrl.toString(), true);
        res.json({
          ok: true,
          isPrivateThread: false,
          service: 'note',
          title: fetched.title,
          summary: fetched.body.replace(/\s+/g, ' ').slice(0, 96),
          content: fetched.body,
          images: fetched.images,
          url: fetched.sourceUrl,
        });
        return;
      }

      // 3) Allowlisted public AI share URLs (ChatGPT share / Gemini share)
      const isChatGptShare =
        (parsedUrl.hostname === 'chatgpt.com' || parsedUrl.hostname === 'chat.openai.com') &&
        parsedUrl.pathname.startsWith('/share/');
      const isGeminiShare =
        (parsedUrl.hostname === 'gemini.google.com' && parsedUrl.pathname.startsWith('/share/')) ||
        (parsedUrl.hostname === 'g.co' && parsedUrl.pathname.startsWith('/gemini/share/'));

      if (!isChatGptShare && !isGeminiShare) {
        res.status(400).json({
          error:
            '自動取り込みに対応しているのは note.com の公開記事、ChatGPT/Gemini の公開共有リンク（/share/...）です。非公開チャットURLはリンク保存のみ対応しています。',
        });
        return;
      }

      const shareHosts = new Set(['chatgpt.com', 'chat.openai.com', 'gemini.google.com', 'g.co']);
      const pageRes = await fetchWithAllowlistRedirects(
        parsedUrl.toString(),
        shareHosts,
        {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (compatible; LexisDesk/1.0)',
        },
        12000
      );

      if (!pageRes.ok) {
        res.json({
          ok: true,
          isPrivateThread: false,
          needsManualPaste: true,
          service: isChatGptShare ? 'chatgpt' : 'gemini',
          url: parsedUrl.toString(),
          message: `共有ページを読み込めませんでした (HTTP ${pageRes.status})。リンクとして保存し、必要なやり取りを貼り付けてご利用ください。`,
        });
        return;
      }

      const rawHtml = (await pageRes.text()).slice(0, 1_500_000);
      const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const ogTitleMatch = rawHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      const ogDescMatch = rawHtml.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
      const { markdown: stripped } = htmlToCleanMarkdown(rawHtml);

      const candidateText = [
        ogTitleMatch?.[1] ? `タイトル: ${decodeHtmlEntities(ogTitleMatch[1])}` : '',
        ogDescMatch?.[1] ? `概要: ${decodeHtmlEntities(ogDescMatch[1])}` : '',
        stripped.slice(0, 14000),
      ]
        .filter(Boolean)
        .join('\n\n');

      if (candidateText.trim().length < 60) {
        res.json({
          ok: true,
          isPrivateThread: false,
          needsManualPaste: true,
          service: isChatGptShare ? 'chatgpt' : 'gemini',
          url: parsedUrl.toString(),
          message:
            'この公開共有リンクは動的ページのため本文を直接抽出できませんでした。リンクとして保存し、会話内容を「歌詞・メモを貼付」から取り込んでください。',
        });
        return;
      }

      const ai = getAiClient();
      const aiRes = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: `以下は ${isChatGptShare ? 'ChatGPT' : 'Gemini'} の公開共有URLから取得したページテキストです。ナビゲーションやUI文言を取り除き、会話ログの要点・プロット・設定・創作アイデアだけを日本語Markdownで綺麗に整理してください。\n\n${candidateText}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              content: { type: Type.STRING },
            },
            required: ['title', 'summary', 'content'],
          },
        },
      });
      const parsed = JSON.parse((aiRes.text ?? '{}').trim());

      res.json({
        ok: true,
        isPrivateThread: false,
        needsManualPaste: false,
        service: isChatGptShare ? 'chatgpt' : 'gemini',
        title: String(parsed.title || decodeHtmlEntities(ogTitleMatch?.[1] || titleMatch?.[1] || '共有チャット')),
        summary: String(parsed.summary || '').slice(0, 120),
        content: String(parsed.content || candidateText.slice(0, 4000)),
        url: parsedUrl.toString(),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 11. Reader Emotion Forecast Gauge & Drop-Off Diagnostics
  app.post('/api/ai/predict-emotion', async (req: Request, res: Response) => {
    try {
      const {
        title = '',
        body = '',
        format = 'note',
        projectBible = null,
        relatedProjects = [],
      } = req.body ?? {};

      const cleanBody = String(body || '').trim();
      if (cleanBody.length < 20) {
        res.status(400).json({
          error: '分析する原稿が短すぎます。本文を20文字以上入力してからエモーション分析を実行してください。',
        });
        return;
      }

      const cleanTitle = String(title || '').trim().slice(0, 200);
      const safeFormat = format === 'story' || format === 'report' ? format : 'note';
      const formatLabel =
        safeFormat === 'story'
          ? '物語・連載小説'
          : safeFormat === 'report'
            ? '企画・解説レポート'
            : 'note記事・エッセイ';

      const contextBlocks: string[] = [];
      if (projectBible && typeof projectBible === 'object' && projectBible.continuityBible) {
        contextBlocks.push(
          `【作品の共通設定・トーン】\n${String(projectBible.continuityBible).slice(0, 2500)}`
        );
      }

      if (Array.isArray(relatedProjects) && relatedProjects.length > 0) {
        const prevDigest = relatedProjects
          .slice(0, 5)
          .map((rp: any) => {
            const label = rp?.seriesName
              ? `${rp.seriesName}${rp.episodeNumber != null ? ` 第${rp.episodeNumber}話` : ''}「${rp.name || ''}」`
              : String(rp?.name || '関連作');
            const summary = String(rp?.storySummary || rp?.manuscriptExcerpt || '').trim().slice(0, 360);
            return summary ? `- ${label}: ${summary}` : '';
          })
          .filter(Boolean)
          .join('\n');
        if (prevDigest) {
          contextBlocks.push(`【前話・関連プロジェクトの流れ】\n${prevDigest}`);
        }
      }

      const promptParts = [
        `対象フォーマット: ${formatLabel}`,
        cleanTitle ? `タイトル: ${cleanTitle}` : 'タイトル: （未設定）',
        ...contextBlocks,
        `【分析対象の執筆案】\n${cleanBody.slice(0, 24000)}`,
      ];

      const ai = getAiClient();
      const aiRes = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: promptParts.join('\n\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'あなたはnoteやWeb連載の編集長兼、一般読者心理アナリストです。',
            '提示された執筆案を「初めて読む一般読者＋連載ファン」の双方の目線で率直かつ建設的に診断してください。',
            'お世辞だけの甘い採点は避け、本当に中だるみしやすい箇所、説明がくどい箇所、押し付けがましく感じられうる表現、導入の弱さがあれば率直にスコアと指摘へ反映してください。',
            '各スコアは0〜100の整数で評価します:',
            '- engaging（面白い・引き込み度）: 高いほど引き込まれる',
            '- wantMore（また読みたい・次話期待）: 高いほど続きや他記事も読みたくなる',
            '- empathy（共感・余韻）: 高いほど心に残り共感される',
            '- boredomRisk（飽きた・中だるみ離脱リスク）: 高いほど途中で読むのをやめられやすい（低いほど良好）',
            '- dislikeRisk（嫌い・違和感・反発リスク）: 高いほど読者がモヤッとしたり反発を感じやすい（低いほど良好）',
            'riskSpotsには、原稿本文から実際に存在する短い抜粋（または具体的な段落・場面位置）を最大4件挙げ、なぜ離脱や違和感に繋がるかと具体的な改善アドバイスを日本語で簡潔に示してください。',
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scores: {
                type: Type.OBJECT,
                properties: {
                  engaging: { type: Type.INTEGER },
                  wantMore: { type: Type.INTEGER },
                  empathy: { type: Type.INTEGER },
                  boredomRisk: { type: Type.INTEGER },
                  dislikeRisk: { type: Type.INTEGER },
                },
                required: ['engaging', 'wantMore', 'empathy', 'boredomRisk', 'dislikeRisk'],
              },
              axisReasons: {
                type: Type.OBJECT,
                properties: {
                  engaging: { type: Type.STRING, description: '面白さスコアの1行根拠（45文字以内）' },
                  wantMore: { type: Type.STRING, description: 'また読みたいスコアの1行根拠（45文字以内）' },
                  empathy: { type: Type.STRING, description: '共感・余韻スコアの1行根拠（45文字以内）' },
                  boredomRisk: { type: Type.STRING, description: '飽きリスクの1行根拠（45文字以内）' },
                  dislikeRisk: { type: Type.STRING, description: '嫌い・違和感リスクの1行根拠（45文字以内）' },
                },
                required: ['engaging', 'wantMore', 'empathy', 'boredomRisk', 'dislikeRisk'],
              },
              overallVerdict: {
                type: Type.STRING,
                description: '読者が読んだときの第一印象まとめ（1〜2文、110文字以内）',
              },
              strengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'そのまま活かすべき強み（1〜2件）',
              },
              riskSpots: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    excerpt: {
                      type: Type.STRING,
                      description: '原稿内の該当フレーズ抜粋または場面位置（40文字以内）',
                    },
                    issueType: {
                      type: Type.STRING,
                      description: 'リスク種別（例: 飽き・テンポ鈍化 / 説明過多 / 違和感・反発 / 導入の弱さ）',
                    },
                    reason: {
                      type: Type.STRING,
                      description: '読者が離脱・反発しやすい理由（70文字以内）',
                    },
                    advice: {
                      type: Type.STRING,
                      description: '具体的な書き換え・改善アドバイス（90文字以内）',
                    },
                  },
                  required: ['excerpt', 'issueType', 'reason', 'advice'],
                },
              },
            },
            required: ['scores', 'axisReasons', 'overallVerdict', 'strengths', 'riskSpots'],
          },
        },
      });

      const parsed = JSON.parse((aiRes.text ?? '{}').trim());
      const clamp = (val: unknown, fallback = 50): number => {
        const n = Math.round(Number(val));
        if (!Number.isFinite(n)) return fallback;
        return Math.max(0, Math.min(100, n));
      };

      const rawScores = parsed.scores ?? {};
      const rawReasons = parsed.axisReasons ?? {};

      res.json({
        scores: {
          engaging: clamp(rawScores.engaging, 50),
          wantMore: clamp(rawScores.wantMore, 50),
          empathy: clamp(rawScores.empathy, 50),
          boredomRisk: clamp(rawScores.boredomRisk, 35),
          dislikeRisk: clamp(rawScores.dislikeRisk, 20),
        },
        axisReasons: {
          engaging: String(rawReasons.engaging || '').trim().slice(0, 120),
          wantMore: String(rawReasons.wantMore || '').trim().slice(0, 120),
          empathy: String(rawReasons.empathy || '').trim().slice(0, 120),
          boredomRisk: String(rawReasons.boredomRisk || '').trim().slice(0, 120),
          dislikeRisk: String(rawReasons.dislikeRisk || '').trim().slice(0, 120),
        },
        overallVerdict: String(parsed.overallVerdict || '').trim().slice(0, 260),
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.map((s: unknown) => String(s || '').trim()).filter(Boolean).slice(0, 3)
          : [],
        riskSpots: Array.isArray(parsed.riskSpots)
          ? parsed.riskSpots
              .slice(0, 4)
              .map((spot: any) => ({
                excerpt: String(spot?.excerpt || '').trim().slice(0, 120),
                issueType: String(spot?.issueType || '離脱リスク').trim().slice(0, 40),
                reason: String(spot?.reason || '').trim().slice(0, 180),
                advice: String(spot?.advice || '').trim().slice(0, 220),
              }))
              .filter((spot: any) => spot.reason || spot.advice)
          : [],
        model: resolveUsedModel(aiRes, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 11. Suggest & Draft 3 Illustration Proposals (Rough Storyboard SVG + JA/EN External AI Prompts)
  app.post('/api/ai/suggest-illustrations', async (req: Request, res: Response) => {
    try {
      const {
        title = '',
        body = '',
        format = 'note',
        styleHint = '',
        dictionaryContext = [],
        mediaAttachments = [],
        projectBible = null,
        relatedProjects = [],
      } = req.body ?? {};

      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanBody = typeof body === 'string' ? body.trim() : '';
      const cleanStyleHint = typeof styleHint === 'string' ? styleHint.trim() : '';

      if (
        cleanBody.length < 20 &&
        !cleanTitle &&
        (!Array.isArray(dictionaryContext) || dictionaryContext.length === 0)
      ) {
        res.status(400).json({
          error: '挿絵案を提案するには、原稿を少し書くか、タイトル・素材カードを1件以上用意してください。',
        });
        return;
      }

      const preamble = buildContextPreamble(
        Array.isArray(dictionaryContext) ? dictionaryContext.slice(0, 8) : [],
        projectBible
      );

      // Attach up to 2 existing visual images for art-style & character continuity
      const visualMedia = Array.isArray(mediaAttachments)
        ? mediaAttachments
            .filter((m: any) => typeof m?.mimeType === 'string' && m.mimeType.startsWith('image/'))
            .slice(0, 2)
        : [];
      const mediaParts = buildInlineMediaParts(visualMedia);

      const relatedSummary = Array.isArray(relatedProjects) && relatedProjects.length > 0
        ? [
            '## 前話・関連作の流れ（ビジュアル一貫性用）',
            ...relatedProjects.slice(0, 3).map((rp: any) => {
              const ep = rp.episodeNumber != null ? `第${rp.episodeNumber}話` : '';
              return `- ${rp.name}${ep ? `（${ep}）` : ''}: ${String(rp.storySummary || rp.continuityBible || '').slice(0, 220)}`;
            }),
            '',
          ].join('\n')
        : '';

      const formatLabel =
        format === 'story' ? '物語・小説' : format === 'report' ? '企画・レポート' : 'note記事';

      const promptText = [
        preamble,
        relatedSummary,
        `対象フォーマット: ${formatLabel}`,
        `原稿タイトル: ${cleanTitle || '（未設定）'}`,
        cleanStyleHint ? `ユーザー指定の画風・雰囲気: ${cleanStyleHint}` : '',
        '',
        '## 執筆中の本文',
        cleanBody ? cleanBody.slice(0, 6500) : '（本文はまだ執筆前です。タイトルと素材カード・設定から3カットを企画してください）',
        '',
        '上記の物語・記事に最も映える【挿絵案を3パターン】仮生成してください。',
        '1案目: 導入・世界観を伝えるカット（アイキャッチ兼用も可）',
        '2案目: 物語やテーマの感情・転換点がピークになるカット',
        '3案目: 余韻・結び・次話への期待を残すカット',
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      const ai = getAiClient();
      const aiRes = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: { parts: [...mediaParts, { text: promptText }] },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'あなたはWeb小説・note記事のアートディレクター兼イラスト構図設計士です。',
            '執筆中の本文・シリーズ設定・添付された既存挿絵（あれば）を踏まえ、世界観やキャラクター特徴に一貫性のある【3つの挿絵案】をJSONで返してください。',
            '各案には以下を必ず含めてください:',
            '- slotLabel: 役割ラベル（例: 導入・世界観カット / 感情のピーク / 余韻・締めカット）',
            '- title: 日本語の挿絵タイトル（24文字以内）',
            '- placementHint: 原稿のどこに挿れると効果的か（具体的な段落・セリフ・場面の目安、55文字以内）',
            '- sceneSummary: 構図・カメラワーク・光と感情表現の解説（90文字以内）',
            '- continuityNotes: キャラクター造形・衣装・配色・画風の一貫性メモ（他AIへ引き継ぐ基準、120文字以内）',
            '- promptJa: ChatGPT(DALL-E) / Gemini / ImageFX にそのまま貼って本番画像を生成できる具体的な日本語プロンプト（構図・被写体・光・画風・アスペクト比16:9を含む）',
            '- promptEn: Midjourney / Imagen / Firefly にそのまま貼れる自然で高品質な英語画像生成プロンプト（16:9, lighting, mood, art style を明記）',
            '- palette: シーンの配色を表すHEXカラーコード4色（例: ["#0B111E", "#1E3A5F", "#38BDF8", "#F59E0B"]）',
            '- svg: 仮配置・構図確認用の美しいアートボード風ラフイラストSVG（viewBox="0 0 960 540" width="100%" height="100%"）。',
            'SVGデザイン指針: 線形/放射グラデーションの空・背景、光や月・窓・海・街並み・人物シルエット・前景の奥行きレイヤーを丁寧に描き分け、下部に控えめな暗幕帯＋日本語タイトルと構図メモを1行添えた「絵コンテ・カラーラフ」として魅力的な見た目にすること。',
            '禁止: <script>, <foreignObject>, <iframe>, on*イベント属性, 外部画像URLは絶対に含めないこと。テキストが枠外にはみ出さないよう配慮すること。',
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              proposals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slotLabel: { type: Type.STRING },
                    title: { type: Type.STRING },
                    placementHint: { type: Type.STRING },
                    sceneSummary: { type: Type.STRING },
                    continuityNotes: { type: Type.STRING },
                    promptJa: { type: Type.STRING },
                    promptEn: { type: Type.STRING },
                    palette: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    svg: { type: Type.STRING },
                  },
                  required: [
                    'slotLabel',
                    'title',
                    'placementHint',
                    'sceneSummary',
                    'continuityNotes',
                    'promptJa',
                    'promptEn',
                    'palette',
                    'svg',
                  ],
                },
              },
            },
            required: ['proposals'],
          },
        },
      });

      const parsed = JSON.parse((aiRes.text ?? '{}').trim());
      const rawProposals = Array.isArray(parsed.proposals) ? parsed.proposals.slice(0, 3) : [];
      if (rawProposals.length === 0) {
        res.status(502).json({ error: '挿絵案を生成できませんでした。もう一度お試しください。' });
        return;
      }

      const defaultSlots = ['導入・世界観カット', '感情のピークカット', '余韻・結びカット'];
      const hexRe = /^#[0-9a-fA-F]{3,8}$/;

      const proposals = rawProposals.map((item: any, idx: number) => {
        const cleanPalette = Array.isArray(item?.palette)
          ? item.palette
              .map((c: unknown) => String(c || '').trim())
              .filter((c: string) => hexRe.test(c))
              .slice(0, 5)
          : [];
        return {
          id: `draft-illust-${Date.now()}-${idx}`,
          slotLabel: String(item?.slotLabel || defaultSlots[idx] || `挿絵案 ${idx + 1}`).trim().slice(0, 28),
          title: String(item?.title || `挿絵ラフ案 ${idx + 1}`).trim().slice(0, 40),
          placementHint: String(item?.placementHint || '物語の転換点に配置').trim().slice(0, 120),
          sceneSummary: String(item?.sceneSummary || '').trim().slice(0, 220),
          continuityNotes: String(item?.continuityNotes || '').trim().slice(0, 300),
          promptJa: String(item?.promptJa || '').trim(),
          promptEn: String(item?.promptEn || '').trim(),
          palette: cleanPalette.length > 0 ? cleanPalette : ['#0B111E', '#1E3A5F', '#38BDF8', '#F59E0B'],
          svg: sanitizeSvg(String(item?.svg || ''), '16:9'),
          aspectRatio: '16:9' as const,
        };
      });

      res.json({
        proposals,
        model: resolveUsedModel(aiRes, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 12. Refine & Export Multi-AI Image Prompts with Custom Composition Instructions
  app.post('/api/ai/refine-image-prompt', async (req: Request, res: Response) => {
    try {
      const {
        title = '',
        sceneSummary = '',
        continuityNotes = '',
        basePromptJa = '',
        basePromptEn = '',
        palette = [],
        framingLabel = '',
        lightingLabel = '',
        aspectRatio = '16:9',
        extraCompositionNote = '',
        noText = true,
        midjourneyNiji = false,
      } = req.body ?? {};

      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanSummary = typeof sceneSummary === 'string' ? sceneSummary.trim() : '';
      const cleanExtra = typeof extraCompositionNote === 'string' ? extraCompositionNote.trim() : '';
      const cleanBaseJa = typeof basePromptJa === 'string' ? basePromptJa.trim() : '';
      const cleanBaseEn = typeof basePromptEn === 'string' ? basePromptEn.trim() : '';

      if (!cleanTitle && !cleanSummary && !cleanBaseJa && !cleanBaseEn) {
        res.status(400).json({ error: '元となる挿絵案またはプロンプト内容がありません。' });
        return;
      }

      const safeRatio = ['16:9', '4:3', '1:1', '3:4'].includes(String(aspectRatio))
        ? String(aspectRatio)
        : '16:9';

      const promptInput = [
        `挿絵タイトル: ${cleanTitle}`,
        cleanSummary ? `シーン概要: ${cleanSummary}` : '',
        continuityNotes ? `画風・キャラクター一貫性: ${String(continuityNotes).trim()}` : '',
        cleanBaseJa ? `ベース日本語プロンプト: ${cleanBaseJa}` : '',
        cleanBaseEn ? `ベース英語プロンプト: ${cleanBaseEn}` : '',
        Array.isArray(palette) && palette.length > 0 ? `配色パレット: ${palette.join(', ')}` : '',
        framingLabel ? `指定カメラ・構図: ${framingLabel}` : '',
        lightingLabel ? `指定ライティング: ${lightingLabel}` : '',
        `アスペクト比: ${safeRatio}`,
        cleanExtra ? `ユーザーからの追加構図・演出指示（最優先で自然に統合）: ${cleanExtra}` : '',
        noText ? '必須制約: 画像内に文字・ロゴ・署名・吹き出しを一切入れないこと' : '',
        midjourneyNiji ? 'Midjourneyは --niji 6 を使用すること' : 'Midjourneyは --v 6.1 --style raw を使用すること',
      ]
        .filter(Boolean)
        .join('\n');

      const ai = getAiClient();
      const aiRes = await generateWithRetry(ai, {
        model: MODEL_FAST,
        contents: promptInput,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          systemInstruction: [
            'あなたは複数の画像生成AI（ChatGPT GPT Image / Gemini Imagen・ImageFX / Midjourney / Copilot / Stable Diffusion・Flux）に精通したプロンプトエンジニアです。',
            '入力された挿絵案とユーザーの構図・カメラ・ライティング指示を違和感なく自然に融合し、5つの画像生成AIそれぞれで最高品質の結果が出るプロンプトをJSONで生成してください。',
            '- chatgpt: 日本語で構造化された自然な指示文（構図・カメラ・光・被写体・画風・比率・文字なし制約を含む）',
            '- gemini: Imagen / ImageFX / Gemini画像生成向けの自然で描写的な英語プロンプト（構図と光の空間描写を丁寧に、英語で一貫して記述）',
            `- midjourney: Midjourney向けの英語プロンプト末尾に必ず "--ar ${safeRatio} ${midjourneyNiji ? '--niji 6' : '--v 6.1 --style raw'}${noText ? ' --no text, letters, watermark, signature, speech bubble' : ''}" を付与`,
            '- copilot: Microsoft Copilot Designer向けの簡潔で破綻しにくい日本語プロンプト',
            '- sdxlPositive: Stable Diffusion / Flux向けの英語タグ＆描写プロンプト',
            '- sdxlNegative: Stable Diffusion向けの英語Negative Prompt',
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              chatgpt: { type: Type.STRING },
              gemini: { type: Type.STRING },
              midjourney: { type: Type.STRING },
              copilot: { type: Type.STRING },
              sdxlPositive: { type: Type.STRING },
              sdxlNegative: { type: Type.STRING },
            },
            required: ['chatgpt', 'gemini', 'midjourney', 'copilot', 'sdxlPositive', 'sdxlNegative'],
          },
        },
      });

      const parsed = JSON.parse((aiRes.text ?? '{}').trim());
      res.json({
        chatgpt: String(parsed.chatgpt || '').trim(),
        gemini: String(parsed.gemini || '').trim(),
        midjourney: String(parsed.midjourney || '').trim(),
        copilot: String(parsed.copilot || '').trim(),
        sdxlPositive: String(parsed.sdxlPositive || '').trim(),
        sdxlNegative: String(parsed.sdxlNegative || '').trim(),
        model: resolveUsedModel(aiRes, MODEL_FAST),
      });
    } catch (err) {
      const formatted = formatError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`LexisDesk server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LexisDesk server:', err);
  process.exit(1);
});
