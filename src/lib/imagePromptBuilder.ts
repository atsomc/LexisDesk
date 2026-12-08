export type ImageAiTarget = 'chatgpt' | 'gemini' | 'midjourney' | 'copilot' | 'sdxl';

export type FramingPreset =
  | 'default'
  | 'wide'
  | 'medium'
  | 'closeup'
  | 'low-angle'
  | 'high-angle'
  | 'rule-of-thirds';

export type LightingPreset =
  | 'default'
  | 'backlight'
  | 'golden-hour'
  | 'night-neon'
  | 'soft-daylight'
  | 'dramatic-shadow';

export type PromptAspectRatio = '16:9' | '4:3' | '1:1' | '3:4';

export interface ImagePromptSource {
  title: string;
  slotLabel?: string;
  placementHint?: string;
  sceneSummary?: string;
  continuityNotes?: string;
  promptJa?: string;
  promptEn?: string;
  palette?: string[];
  previewUrl?: string;
  entryId?: string;
  entryKey?: string;
}

export interface ImagePromptOptions {
  framing: FramingPreset;
  lighting: LightingPreset;
  aspectRatio: PromptAspectRatio;
  extraCompositionNote: string;
  noText: boolean;
  includeContinuity: boolean;
  midjourneyNiji: boolean;
}

export const IMAGE_AI_TARGETS: Array<{
  id: ImageAiTarget;
  label: string;
  shortLabel: string;
  defaultUrl: string;
  serviceMatch: 'chatgpt' | 'gemini' | 'copilot' | 'other';
  description: string;
}> = [
  {
    id: 'chatgpt',
    label: 'ChatGPT (GPT Image)',
    shortLabel: 'ChatGPT',
    defaultUrl: 'https://chatgpt.com/',
    serviceMatch: 'chatgpt',
    description: '構図・光・雰囲気・禁止事項を日本語で構造化した指示文',
  },
  {
    id: 'gemini',
    label: 'Gemini / ImageFX',
    shortLabel: 'Gemini',
    defaultUrl: 'https://gemini.google.com/app',
    serviceMatch: 'gemini',
    description: '描写力重視の英語＋日本語ハイブリッド指示（Imagen最適化）',
  },
  {
    id: 'midjourney',
    label: 'Midjourney (v6 / niji)',
    shortLabel: 'Midjourney',
    defaultUrl: 'https://www.midjourney.com/imagine',
    serviceMatch: 'other',
    description: '英語キーワード＋カメラ語彙＋--ar / --no パラメータ付き',
  },
  {
    id: 'copilot',
    label: 'Copilot (Designer)',
    shortLabel: 'Copilot',
    defaultUrl: 'https://copilot.microsoft.com/',
    serviceMatch: 'copilot',
    description: '日本語で簡潔かつ構図が崩れにくい指示文',
  },
  {
    id: 'sdxl',
    label: 'Stable Diffusion / Flux',
    shortLabel: 'SD / Flux',
    defaultUrl: 'https://huggingface.co/spaces',
    serviceMatch: 'other',
    description: '英語プロンプト＋Negative Prompt分離形式',
  },
];

export const FRAMING_PRESETS: Array<{
  id: FramingPreset;
  label: string;
  ja: string;
  en: string;
}> = [
  { id: 'default', label: '原案どおり', ja: '', en: '' },
  {
    id: 'wide',
    label: '引きの全景（ワイド）',
    ja: '空間の広がりと世界観を見せる引きのワイドショット構図',
    en: 'wide-angle establishing shot, expansive environmental framing, deep depth of field',
  },
  {
    id: 'medium',
    label: '人物・表情重視（中景）',
    ja: '人物の表情と仕草が伝わるミディアムショット（バストアップ〜ウエストショット）',
    en: 'medium shot focusing on character expression and gesture, shallow depth of field',
  },
  {
    id: 'closeup',
    label: '手元・小物クローズアップ',
    ja: '象徴的な小物や手元を大きく切り取ったクローズアップ構図、背景は柔らかくボカす',
    en: 'intimate close-up shot on key object and hands, cinematic bokeh background, macro detail',
  },
  {
    id: 'low-angle',
    label: 'ローアングル（見上げ）',
    ja: '下から見上げるローアングル構図でスケール感と高揚感を強調',
    en: 'dramatic low-angle camera looking upward, strong sense of scale and emotion',
  },
  {
    id: 'high-angle',
    label: '俯瞰・ハイアングル',
    ja: '斜め上から見下ろす俯瞰構図で人物と周囲の位置関係・孤独感を表現',
    en: 'elevated high-angle bird-eye perspective, spatial storytelling composition',
  },
  {
    id: 'rule-of-thirds',
    label: '三分割・余白広め（note向け）',
    ja: '主要被写体を左右どちらかの三分割線上に配置し、反対側に空気感のある余白を残す構図',
    en: 'rule-of-thirds composition with intentional negative space for editorial balance',
  },
];

export const LIGHTING_PRESETS: Array<{
  id: LightingPreset;
  label: string;
  ja: string;
  en: string;
}> = [
  { id: 'default', label: '原案どおり', ja: '', en: '' },
  {
    id: 'backlight',
    label: '逆光・リムライト',
    ja: '強い逆光と輪郭を縁取るリムライト、シルエットが美しく際立つ光の演出',
    en: 'luminous backlighting, glowing rim light along silhouette, atmospheric haze',
  },
  {
    id: 'golden-hour',
    label: '夕暮れ・マジックアワー',
    ja: '琥珀色と藍色が溶け合う夕暮れのマジックアワー光、長い影とノスタルジックな空気',
    en: 'golden hour sunset light, warm amber and indigo twilight sky, long nostalgic shadows',
  },
  {
    id: 'night-neon',
    label: '夜の街灯・濡れた反射',
    ja: '夜の街灯や窓明かりが濡れた路面・水面に滲んで反射するシネマティックな夜景ライティング',
    en: 'cinematic night lighting, glowing streetlamps reflecting on wet pavement, cool blue and warm accent light',
  },
  {
    id: 'soft-daylight',
    label: '柔らかな自然光',
    ja: '窓辺や薄曇りの空から差し込む柔らかな自然光、透明感のある淡い階調',
    en: 'soft diffused natural daylight, airy translucent atmosphere, gentle tonal gradation',
  },
  {
    id: 'dramatic-shadow',
    label: '深い陰影（映画調）',
    ja: '明暗差の大きい映画的なキアロスクーロ照明、一点に光が差し込む緊張感ある演出',
    en: 'dramatic chiaroscuro lighting, deep shadows with focused shaft of key light, film still mood',
  },
];

export const ASPECT_RATIO_PRESETS: Array<{
  id: PromptAspectRatio;
  label: string;
  ja: string;
}> = [
  { id: '16:9', label: '16:9（note横長）', ja: '横長 16:9' },
  { id: '4:3', label: '4:3（挿絵標準）', ja: '横長 4:3' },
  { id: '1:1', label: '1:1（正方形）', ja: '正方形 1:1' },
  { id: '3:4', label: '3:4（縦長）', ja: '縦長 3:4' },
];

export interface BuiltPromptBundle {
  chatgpt: string;
  gemini: string;
  midjourney: string;
  copilot: string;
  sdxlPositive: string;
  sdxlNegative: string;
}

export function buildMultiAiPrompts(
  source: ImagePromptSource,
  options: ImagePromptOptions,
  aiRefined?: Partial<BuiltPromptBundle> | null
): BuiltPromptBundle {
  if (aiRefined && aiRefined.chatgpt && aiRefined.gemini && aiRefined.midjourney && aiRefined.copilot) {
    return {
      chatgpt: aiRefined.chatgpt,
      gemini: aiRefined.gemini,
      midjourney: aiRefined.midjourney,
      copilot: aiRefined.copilot,
      sdxlPositive: aiRefined.sdxlPositive || aiRefined.midjourney,
      sdxlNegative:
        aiRefined.sdxlNegative ||
        'text, watermark, signature, logo, speech bubble, frame, border, blurry, lowres, bad anatomy, extra fingers',
    };
  }

  const framing = FRAMING_PRESETS.find((f) => f.id === options.framing) ?? FRAMING_PRESETS[0];
  const lighting = LIGHTING_PRESETS.find((l) => l.id === options.lighting) ?? LIGHTING_PRESETS[0];
  const ratioMeta = ASPECT_RATIO_PRESETS.find((r) => r.id === options.aspectRatio) ?? ASPECT_RATIO_PRESETS[0];

  const baseJa = (source.promptJa || source.sceneSummary || source.title).trim();
  const baseEn = (source.promptEn || source.title).trim();
  const extraJa = options.extraCompositionNote.trim();
  const continuity = options.includeContinuity ? (source.continuityNotes || '').trim() : '';
  const paletteStr = source.palette && source.palette.length > 0 ? source.palette.join(', ') : '';

  // 1. ChatGPT (structured Japanese instruction)
  const chatgptLines: string[] = [
    `以下の挿絵を ${ratioMeta.ja}（${options.aspectRatio}）で1枚生成してください。`,
    '',
    `【シーン・主題】`,
    baseJa,
  ];
  const compDetailsJa = [framing.ja, lighting.ja, extraJa].filter(Boolean);
  if (compDetailsJa.length > 0) {
    chatgptLines.push('', '【構図・カメラ・光の指示】');
    for (const line of compDetailsJa) {
      chatgptLines.push(`- ${line}`);
    }
  }
  if (continuity) {
    chatgptLines.push('', '【画風・キャラクター一貫性】', continuity);
  }
  if (paletteStr) {
    chatgptLines.push('', `【キーカラー配色】${paletteStr}`);
  }
  if (options.noText) {
    chatgptLines.push(
      '',
      '【禁止事項】画像内に文字・タイトル・ロゴ・吹き出し・署名・額縁は一切入れないでください。'
    );
  }

  // 2. Gemini / ImageFX (rich descriptive English + extra note)
  const geminiParts = [
    `Create an editorial story illustration in ${options.aspectRatio} aspect ratio.`,
    baseEn,
    framing.en ? `Composition: ${framing.en}.` : '',
    lighting.en ? `Lighting & Mood: ${lighting.en}.` : '',
    extraJa ? `Additional composition direction: ${extraJa}.` : '',
    continuity ? `Art style & character continuity: ${continuity}.` : '',
    paletteStr ? `Color palette accents: ${paletteStr}.` : '',
    options.noText
      ? 'Strictly no text, no letters, no Japanese/English captions, no watermarks, no borders.'
      : '',
  ].filter(Boolean);

  // 3. Midjourney (v6 / niji syntax)
  const mjCore = [
    baseEn.replace(/\s*--[a-z]+\s+[^\s]+/gi, '').trim(),
    framing.en,
    lighting.en,
    extraJa ? `composition note: ${extraJa}` : '',
    paletteStr ? `color palette ${paletteStr}` : '',
    'editorial illustration, rich storytelling atmosphere, crisp focal depth',
  ]
    .filter(Boolean)
    .join(', ');

  const mjFlags = [
    `--ar ${options.aspectRatio}`,
    options.midjourneyNiji ? '--niji 6' : '--v 6.1 --style raw',
    options.noText ? '--no text, letters, watermark, signature, speech bubble, frame' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // 4. Copilot (Designer)
  const copilotParts = [
    `${ratioMeta.ja}の物語挿絵イラストを作成してください。`,
    baseJa,
    framing.ja ? `構図は「${framing.ja}」。` : '',
    lighting.ja ? `光と空気感は「${lighting.ja}」。` : '',
    extraJa ? `構図の追加指示: ${extraJa}。` : '',
    continuity ? `画風の基準: ${continuity}。` : '',
    options.noText ? '文字・ロゴ・署名は入れないでください。' : '',
  ].filter(Boolean);

  // 5. Stable Diffusion / Flux
  const sdxlPositive = [
    'masterpiece, best quality, expressive story illustration',
    baseEn,
    framing.en,
    lighting.en,
    extraJa ? `(${extraJa}:1.15)` : '',
    paletteStr ? `color theme ${paletteStr}` : '',
    `aspect ratio ${options.aspectRatio}`,
  ]
    .filter(Boolean)
    .join(', ');

  const sdxlNegative = [
    options.noText ? 'text, letters, typography, title, watermark, signature, logo, speech bubble' : 'watermark, signature',
    'lowres, blurry, bad anatomy, extra fingers, deformed hands, cropped frame, border, jpeg artifacts',
  ].join(', ');

  return {
    chatgpt: chatgptLines.join('\n'),
    gemini: geminiParts.join(' '),
    midjourney: `${mjCore} ${mjFlags}`.trim(),
    copilot: copilotParts.join(' '),
    sdxlPositive,
    sdxlNegative,
  };
}

export function formatAllPromptsTextPack(
  source: ImagePromptSource,
  bundle: BuiltPromptBundle,
  options: ImagePromptOptions
): string {
  return [
    `# 挿絵プロンプト書き出しパック: ${source.title}`,
    source.slotLabel ? `役割カット: ${source.slotLabel}` : '',
    source.placementHint ? `おすすめ挿入位置: ${source.placementHint}` : '',
    `アスペクト比: ${options.aspectRatio}`,
    options.extraCompositionNote.trim()
      ? `追加の構図指示: ${options.extraCompositionNote.trim()}`
      : '',
    '',
    '========================================',
    '1. ChatGPT (GPT Image) 用プロンプト',
    '========================================',
    bundle.chatgpt,
    '',
    '========================================',
    '2. Gemini / ImageFX (Imagen) 用プロンプト',
    '========================================',
    bundle.gemini,
    '',
    '========================================',
    '3. Midjourney (v6 / niji) 用プロンプト',
    '========================================',
    bundle.midjourney,
    '',
    '========================================',
    '4. Copilot (Designer) 用プロンプト',
    '========================================',
    bundle.copilot,
    '',
    '========================================',
    '5. Stable Diffusion / Flux 用プロンプト',
    '========================================',
    '[Positive]',
    bundle.sdxlPositive,
    '',
    '[Negative]',
    bundle.sdxlNegative,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function entryToImagePromptSource(
  entry: {
    id: string;
    key: string;
    title: string;
    summary?: string;
    content?: string;
    promptUsed?: string;
    continuityNotes?: string;
  },
  previewUrl?: string
): ImagePromptSource {
  const rawContent = entry.content || '';
  // Extract fenced prompt blocks if saved from IllustrationDraftModal
  const jaMatch = rawContent.match(
    /日本語[\s\S]*?```(?:text)?\s*\n([\s\S]*?)```/i
  );
  const enMatch = rawContent.match(
    /英語[\s\S]*?```(?:text)?\s*\n([\s\S]*?)```/i
  );
  const placementMatch = rawContent.match(/おすすめ挿入位置\*\*:\s*([^\n]+)/);
  const paletteMatch = rawContent.match(/配色パレット\*\*:\s*([^\n]+)/);
  const palette = paletteMatch
    ? paletteMatch[1]
        .split(/[\/,\s]+/)
        .map((c) => c.trim())
        .filter((c) => /^#[0-9a-fA-F]{3,8}$/.test(c))
    : undefined;

  return {
    title: entry.title,
    placementHint: placementMatch?.[1]?.trim(),
    sceneSummary: entry.summary || rawContent.slice(0, 140),
    continuityNotes: entry.continuityNotes,
    promptJa: jaMatch?.[1]?.trim() || entry.promptUsed || entry.continuityNotes || entry.title,
    promptEn: enMatch?.[1]?.trim() || '',
    palette,
    previewUrl,
    entryId: entry.id,
    entryKey: entry.key,
  };
}

