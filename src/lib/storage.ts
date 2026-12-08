import {
  DEFAULT_DESK_CATEGORY_COLORS,
  type AnalysisRecord,
  type ChatMessage,
  type DeskCategoryColors,
  type DeskColorToken,
  type DeskSplitMode,
  type DictionaryEntry,
  type ExternalService,
  type ForeshadowingItem,
  type ManuscriptDoc,
  type Project,
  type PromptTemplate,
  type ResearchRecord,
  type VisualRecord,
} from '../types/lexis';

const VALID_DESK_COLOR_TOKENS = new Set<DeskColorToken>([
  'red',
  'amber',
  'sky',
  'emerald',
  'violet',
  'rose',
  'slate',
]);

const VALID_DESK_SPLIT_MODES = new Set<DeskSplitMode>(['balanced', 'writer-wide', 'focus']);

const STORAGE_KEYS = {
  projects: 'lexisdesk_projects_v3',
  entries: 'lexisdesk_entries_v3',
  manuscripts: 'lexisdesk_manuscripts_v2',
  chat: 'lexisdesk_chat_v1',
  research: 'lexisdesk_research_v1',
  visual: 'lexisdesk_visual_v1',
  analysis: 'lexisdesk_analysis_v1',
  services: 'lexisdesk_services_v1',
  prompts: 'lexisdesk_prompts_v1',
  deskColors: 'lexisdesk_desk_colors_v1',
  deskSplitMode: 'lexisdesk_desk_split_v1',
  foreshadowings: 'lexisdesk_foreshadowings_v1',
} as const;

export const INITIAL_PROJECTS: Project[] = [
  {
    id: 'proj-fog-ep2',
    name: '第2話：真鍮コンパスが指す古い灯台（執筆中）',
    seriesName: '霧の港町クロニクル',
    episodeNumber: 2,
    status: 'active',
    description: '第1話と完結前作シリーズの流れ・挿絵・設定を引き継ぎながら、CopilotのBGM歌詞とメモを統合して書く第2話。',
    storySummary:
      '第1話で古い海図を受け取ったミナが、左肩の真鍮コンパスの導きで北の岬の旧灯台へ向かい、かつての灯台守の痕跡と向き合う回。',
    continuityBible: [
      '【媒体・読後感】note連載の夜読ショートストーリー。静かな余韻と伏線回収の心地よさを重視。',
      '【ビジュアル基準】第1話（ChatGPT作 @mina-illustration）の深紺の夜霧×琥珀色ランタンの配色とミナ造形を維持。',
      '【引き継ぎ要素】前話の海図、完結シリーズ『北の岬の旧灯台守』で残された真鍮コンパスの秘密を自然に織り込む。',
    ].join('\n'),
    linkedProjectIds: ['proj-fog-ep1', 'proj-lighthouse-prev'],
    createdAt: '2026-12-07T08:00:00.000Z',
    updatedAt: '2026-12-07T08:40:00.000Z',
  },
  {
    id: 'proj-fog-ep1',
    name: '第1話：霧の港町に灯る小さな光',
    seriesName: '霧の港町クロニクル',
    episodeNumber: 1,
    status: 'completed',
    description: 'ChatGPTの挿絵・CopilotのBGM作詞・Geminiの構成メモを書斎デスクに並べて仕上げた連載第1話。',
    storySummary:
      '夜霧に包まれた港町の案内人ミナが、潮止まりの桟橋で迷い込んだ旅人から「北の岬の灯台」が描かれた古い海図を託される。その夜、左肩の真鍮コンパスが微かに共鳴し始めた。',
    continuityBible: [
      '【媒体・読後感】noteの夜読エッセイ＆ショートストーリー。静かな余韻が残る語り口。',
      '【ビジュアル基準】深い群青の夜霧と、手元の琥珀色ランタンの暖色コントラスト。主人公ミナ（黒髪ボブ・深紺コート・真鍮コンパス）。',
      '【BGMイメージ】ピアノと環境音（波音・霧笛）の静かなスローバラード。',
    ].join('\n'),
    linkedProjectIds: ['proj-lighthouse-prev'],
    createdAt: '2026-12-06T09:00:00.000Z',
    updatedAt: '2026-12-07T08:30:00.000Z',
  },
  {
    id: 'proj-lighthouse-prev',
    name: '完結シリーズ：北の岬の旧灯台守（全3話完結）',
    seriesName: '北の岬シリーズ',
    episodeNumber: 3,
    status: 'completed',
    description: '同じ海辺の世界観で過去に完結させた前作シリーズ。新連載の伏線・小道具（真鍮コンパス）の出典。',
    storySummary:
      '20年前、北の岬の旧灯台を守っていた老灯台守カイルは、嵐の夜に最後の航路灯を点した後、自分の真鍮コンパスを港町の小さな少女へ預けて姿を消した。灯台のレンズ室には未投函の手紙が残されている。',
    continuityBible: [
      '【世界観の共通ルール】北の岬の灯台は「帰る場所を忘れた船」を導く古い琥珀レンズを持つ。',
      '【キーアイテム】真鍮コンパス（針は北ではなく、誰かが灯した本物の灯りを指す）。',
    ].join('\n'),
    linkedProjectIds: [],
    createdAt: '2026-11-18T10:00:00.000Z',
    updatedAt: '2026-11-30T19:00:00.000Z',
  },
  {
    id: 'proj-product',
    name: 'マルチAIハブ企画・調査',
    status: 'active',
    description: '複数AIサービス連携の要件定義・外部レビュー・構成図をまとめる業務プロジェクト。',
    continuityBible: [
      '【プロダクト方針】高密度で視認性の高い書斎型ワークスペース。',
      '【コア価値】複数AIで作った挿絵・BGM・メモを机に広げて見渡しながら1つの作品に統合できること。',
    ].join('\n'),
    linkedProjectIds: [],
    createdAt: '2026-12-06T09:00:00.000Z',
    updatedAt: '2026-12-06T12:00:00.000Z',
  },
];

export const INITIAL_FORESHADOWINGS: ForeshadowingItem[] = [
  {
    id: 'fsh-brass-compass',
    title: '真鍮コンパスが指す「本物の灯り」',
    detail: '針は北ではなく、誰かが灯した本物の灯りを指す。20年前に老灯台守カイルから港町の少女へ託された。',
    originSeriesName: '北の岬シリーズ',
    originEpisodeLabel: '完結編',
    targetSeriesName: '霧の港町クロニクル',
    status: 'open',
    included: true,
    createdAt: '2026-11-30T19:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
  },
  {
    id: 'fsh-unposted-letter',
    title: '灯台レンズ室の未投函の手紙',
    detail: '北の岬の旧灯台レンズ室の台座の隙間に納められたままの一通の手紙。第2話以降で回収予定。',
    originSeriesName: '北の岬シリーズ',
    originEpisodeLabel: '完結編',
    targetSeriesName: '霧の港町クロニクル',
    status: 'open',
    included: true,
    createdAt: '2026-11-30T19:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
  },
];

const SAMPLE_BASE_CONCEPT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="100%" height="100%">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#091224"/>
      <stop offset="65%" stop-color="#142642"/>
      <stop offset="100%" stop-color="#1E354F"/>
    </linearGradient>
    <radialGradient id="lantern" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FDE68A" stop-opacity="0.95"/>
      <stop offset="45%" stop-color="#F59E0B" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="500" fill="url(#sky)"/>
  <circle cx="620" cy="110" r="42" fill="#E2E8F0" opacity="0.16"/>
  <path d="M0 365 Q200 340 400 360 T800 348 L800 500 L0 500 Z" fill="#0A1424"/>
  <rect x="64" y="210" width="84" height="155" fill="#101C30"/>
  <rect x="168" y="246" width="116" height="119" fill="#122138"/>
  <rect x="524" y="196" width="106" height="169" fill="#101C30"/>
  <circle cx="430" cy="285" r="102" fill="url(#lantern)"/>
  <path d="M352 405 L372 268 L404 268 L420 405 Z" fill="#0F1D36" stroke="#38BDF8" stroke-width="1.2"/>
  <circle cx="388" cy="244" r="19" fill="#CBD5E1"/>
  <circle cx="430" cy="285" r="8" fill="#FEF3C7"/>
  <line x1="406" y1="278" x2="430" y2="278" stroke="#D97706" stroke-width="2.5"/>
  <rect x="32" y="426" width="736" height="48" rx="6" fill="#0B111E" fill-opacity="0.85" stroke="#243045"/>
  <text x="54" y="448" fill="#F8FAFC" font-family="sans-serif" font-size="13" font-weight="600">挿絵サンプル：霧の港町とランタンの案内人「ミナ」</text>
  <text x="54" y="465" fill="#94A3B8" font-family="monospace" font-size="11">ChatGPTで作ったPNG/JPG画像をこのボードへドロップするとそのまま差し替え・統合できます</text>
</svg>`;

const SAMPLE_COMPASS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="100%" height="100%">
  <rect width="800" height="500" fill="#0A1220"/>
  <circle cx="400" cy="228" r="142" fill="#111C2E" stroke="#D97706" stroke-width="4"/>
  <circle cx="400" cy="228" r="122" fill="#0B1322" stroke="#F59E0B" stroke-width="1.2" stroke-dasharray="4 6"/>
  <polygon points="400,118 416,228 400,248 384,228" fill="#FBBF24"/>
  <polygon points="400,338 414,228 400,208 386,228" fill="#475569"/>
  <circle cx="400" cy="228" r="12" fill="#FEF3C7" stroke="#B45309" stroke-width="2"/>
  <rect x="44" y="408" width="712" height="56" rx="6" fill="#111827" stroke="#243045"/>
  <text x="68" y="432" fill="#F8FAFC" font-family="sans-serif" font-size="14" font-weight="600">前作キーアイテム：灯台守カイルの真鍮コンパス</text>
  <text x="68" y="451" fill="#94A3B8" font-family="sans-serif" font-size="12">完結シリーズ『北の岬の旧灯台守』から引き継ぎ可能な設定＆ビジュアル素材</text>
</svg>`;

const SAMPLE_SVG_ARCHITECTURE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="100%" height="100%">
  <rect width="960" height="540" fill="#0B111E"/>
  <rect x="36" y="32" width="888" height="476" rx="10" fill="#111827" stroke="#243045" stroke-width="1.5"/>
  <text x="64" y="76" fill="#F8FAFC" font-family="sans-serif" font-size="20" font-weight="600">書斎デスク型マルチAI統合ワークフロー</text>
  <text x="64" y="102" fill="#94A3B8" font-family="sans-serif" font-size="13">ChatGPTの挿絵・CopilotのBGM歌詞・前話や完結シリーズの流れを左デスクに広げ、右のGemini執筆スタジオでnote記事へ統合</text>
  <rect x="64" y="150" width="230" height="82" rx="8" fill="#182234" stroke="#33435E"/>
  <text x="84" y="184" fill="#E6EDF7" font-family="sans-serif" font-size="14" font-weight="600">ChatGPT：挿絵・デザイン</text>
  <text x="84" y="208" fill="#94A3B8" font-family="sans-serif" font-size="12">好みのテイストの画像＋画風メモ</text>
  <rect x="64" y="252" width="230" height="82" rx="8" fill="#182234" stroke="#33435E"/>
  <text x="84" y="286" fill="#E6EDF7" font-family="sans-serif" font-size="14" font-weight="600">Copilot：BGM作詞・音声</text>
  <text x="84" y="310" fill="#94A3B8" font-family="sans-serif" font-size="12">歌詞テキスト・音声ファイル</text>
  <rect x="64" y="354" width="230" height="82" rx="8" fill="#182234" stroke="#33435E"/>
  <text x="84" y="388" fill="#E6EDF7" font-family="sans-serif" font-size="14" font-weight="600">連作・関連プロジェクト</text>
  <text x="84" y="412" fill="#94A3B8" font-family="sans-serif" font-size="12">前話のあらすじ・完結作の素材</text>
  <line x1="294" y1="191" x2="392" y2="293" stroke="#38BDF8" stroke-width="2"/>
  <line x1="294" y1="293" x2="392" y2="293" stroke="#38BDF8" stroke-width="2"/>
  <line x1="294" y1="395" x2="392" y2="293" stroke="#38BDF8" stroke-width="2"/>
  <rect x="396" y="198" width="224" height="190" rx="10" fill="#0F1C2E" stroke="#38BDF8" stroke-width="2"/>
  <text x="508" y="242" text-anchor="middle" fill="#38BDF8" font-family="monospace" font-size="13">WRITER'S DESK</text>
  <text x="508" y="276" text-anchor="middle" fill="#F8FAFC" font-family="sans-serif" font-size="18" font-weight="600">書斎デスクボード</text>
  <text x="508" y="308" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="12">今話＋関連作の素材を並列表示</text>
  <text x="508" y="330" text-anchor="middle" fill="#94A3B8" font-family="sans-serif" font-size="12">執筆参照ON / 1クリック挿入</text>
  <line x1="620" y1="293" x2="684" y2="293" stroke="#38BDF8" stroke-width="2"/>
  <rect x="688" y="210" width="208" height="166" rx="8" fill="#182234" stroke="#33435E"/>
  <text x="710" y="248" fill="#F8FAFC" font-family="sans-serif" font-size="15" font-weight="600">Gemini 統合執筆</text>
  <text x="710" y="278" fill="#CBD5E1" font-family="sans-serif" font-size="12">前話の流れ＋全素材から執筆</text>
  <text x="710" y="302" fill="#CBD5E1" font-family="sans-serif" font-size="12">noteプレビュー＆挿入位置表示</text>
  <text x="710" y="326" fill="#38BDF8" font-family="sans-serif" font-size="12">note用コピー＆素材一括DL</text>
</svg>`;

export const INITIAL_DICTIONARY_ENTRIES: DictionaryEntry[] = [
  {
    id: 'seed-ep2-bgm',
    key: 'ep2-lighthouse-bgm',
    title: '第2話テーマ曲：『真鍮の針が震える夜』',
    category: 'audio',
    projectId: 'proj-fog-ep2',
    summary: 'Musicfulで作曲した第2話テーマ曲（オルゴール・低いチェロ・夜の潮騒、BPM 72）。',
    musicMood: '控えめなオルゴール、低いチェロ、夜の潮騒（BPM 72）',
    externalUrl: 'https://www.musicful.ai/',
    content: [
      '【Aメロ】',
      'ポケットの奥で 古い針が鳴る',
      '北ではなく まだ見ぬ岬のほうへ',
      '',
      '【サビ】',
      '二十年分の霧を ほどいてゆけば',
      '消えたはずの灯台に いまも火が灯る',
      '誰かが残した 約束の角度へ',
    ].join('\n'),
    continuityNotes: '第2話の後半、ミナが古い灯台の石段を上りきった場面で歌詞とMusicful試聴リンクを紹介する。',
    sourceService: 'Musicful（BGM作曲・歌詞）',
    tags: ['Musicful', 'BGM', '歌詞', '第2話'],
    relatedIds: ['seed-note-art', 'seed-prev-compass'],
    pinned: true,
    createdAt: '2026-12-07T08:32:00.000Z',
    updatedAt: '2026-12-07T08:32:00.000Z',
  },
  {
    id: 'seed-ep2-outline',
    key: 'ep2-scene-memo',
    title: '第2話のプロット構成・伏線回収メモ',
    category: 'text',
    projectId: 'proj-fog-ep2',
    summary: '第1話の海図と完結作の真鍮コンパスを結びつける第2話の3シーン構成。',
    content: [
      '## 第2話の構成メモ',
      '1. **冒頭（第1話からの繋がり）**: 旅人から託された古い海図を開くと、ミナの真鍮コンパスが北ではなく北の岬の廃灯台を指し示す。',
      '2. **中盤（前作シリーズとの交差）**: 廃灯台へ向かう岬の細道で、20年前に灯台守カイルが語った「帰る場所を忘れた船のための灯り」の記憶が蘇る（前作 `@old-brass-compass` の設定を活用）。',
      '3. **クライマックス**: レンズ室で見つけた未投函の手紙と、Copilot作詞 `@ep2-lighthouse-bgm` の余韻で第3話への引きを作る。',
    ].join('\n'),
    sourceService: 'Gemini（構成メモ）',
    tags: ['第2話', '構成メモ', '伏線回収'],
    relatedIds: ['seed-ep2-bgm', 'seed-prev-compass'],
    pinned: true,
    createdAt: '2026-12-07T08:35:00.000Z',
    updatedAt: '2026-12-07T08:35:00.000Z',
  },
  {
    id: 'seed-note-art',
    key: 'mina-illustration',
    title: '挿絵：霧の港町とランタンの案内人「ミナ」',
    category: 'visual',
    projectId: 'proj-fog-ep1',
    summary: 'ChatGPTで作成した世界観の基準となる挿絵と配色・キャラクター造形メモ（第1話より継承可能）。',
    content: '霧に包まれた石畳の港町で、琥珀色のランタンを掲げて立つ案内人ミナの挿絵。連載全体でトーンと造形を統一するための基準ビジュアル。',
    continuityNotes: [
      '【画風】深紺の夜霧×琥珀色ランタンの柔らかな暖色光。落ち着いた絵画調。',
      '【人物】黒髪ボブ、深紺ロングコート、左肩の真鍮コンパス。',
    ].join('\n'),
    sourceService: 'ChatGPT（挿絵デザイン）',
    svgMarkup: SAMPLE_BASE_CONCEPT_SVG,
    tags: ['挿絵', 'ChatGPT', 'キービジュアル'],
    relatedIds: ['seed-note-bgm', 'seed-note-memo'],
    pinned: true,
    createdAt: '2026-12-07T08:10:00.000Z',
    updatedAt: '2026-12-07T08:10:00.000Z',
  },
  {
    id: 'seed-note-bgm',
    key: 'port-fog-bgm',
    title: '第1話テーマ曲：『霧笛の向こうの灯り』',
    category: 'audio',
    projectId: 'proj-fog-ep1',
    summary: 'Musicfulで作曲した第1話テーマ曲の歌詞と曲調メモ（スローピアノ＋波音）。',
    musicMood: '静かなスローピアノ、遠い霧笛とさざ波（BPM 68）',
    externalUrl: 'https://www.musicful.ai/',
    content: [
      '【Aメロ】',
      '濡れた石畳に 名前を落として',
      '時計の針さえ 霧に溶けていく',
      '',
      '【サビ】',
      '小さな琥珀の灯りひとつ 胸に抱けば',
      '地図のない海にも 航路はひらく',
      '迷う夜ほど やさしく揺れる光よ',
    ].join('\n'),
    continuityNotes: 'シリーズ共通のモチーフ曲。続編でも旋律の記憶として言及可能。',
    sourceService: 'Musicful（BGM作曲・歌詞）',
    tags: ['Musicful', 'BGM', '歌詞'],
    relatedIds: ['seed-note-art'],
    pinned: false,
    createdAt: '2026-12-07T08:15:00.000Z',
    updatedAt: '2026-12-07T08:15:00.000Z',
  },
  {
    id: 'seed-prev-compass',
    key: 'old-brass-compass',
    title: '前作設定＆挿絵：灯台守カイルの真鍮コンパス',
    category: 'visual',
    projectId: 'proj-lighthouse-prev',
    summary: '完結シリーズ『北の岬の旧灯台守』で使われたキーアイテムの設定とビジュアル。',
    content:
      '老灯台守カイルが嵐の夜に幼い少女へ託した真鍮製コンパス。磁北ではなく「誰かが心から灯した本物の灯り」の方角を指して微かに震える特性がある。裏蓋には「北の岬、琥珀レンズの下にて」と刻まれている。',
    continuityNotes:
      '完結シリーズ『北の岬の旧灯台守』第3話からの引き継ぎ設定。新シリーズではミナが左肩のポケットに携えている。',
    sourceService: '完結シリーズ資産（ChatGPT挿絵＋設定）',
    svgMarkup: SAMPLE_COMPASS_SVG,
    tags: ['完結シリーズ', 'キーアイテム', '設定継承'],
    relatedIds: ['seed-ep2-outline'],
    pinned: true,
    createdAt: '2026-11-28T14:00:00.000Z',
    updatedAt: '2026-11-28T14:00:00.000Z',
  },
  {
    id: 'seed-product-1',
    key: 'hub-architecture-svg',
    title: '書斎デスク型マルチAI統合フロー図',
    category: 'visual',
    projectId: 'proj-product',
    summary: '複数AIの成果物を書斎デスクに広げて1つの作品へ統合する全体構成図。',
    content: 'ChatGPT・Copilot・Geminiそれぞれの得意領域で作った素材と関連プロジェクトの流れを書斎デスクボードへ集約し、統合執筆へ繋げる設計図。',
    sourceService: 'LexisDesk ビジュアル作成',
    svgMarkup: SAMPLE_SVG_ARCHITECTURE,
    tags: ['構成図', 'SVG', 'プロダクト'],
    relatedIds: [],
    pinned: true,
    createdAt: '2026-12-07T08:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
  },
];

export const INITIAL_MANUSCRIPTS: Record<string, ManuscriptDoc> = {
  'proj-fog-ep2': {
    projectId: 'proj-fog-ep2',
    title: '第2話：真鍮コンパスが指す古い灯台',
    format: 'note',
    body: [
      '前話の夜、旅人から預かった古い海図を机に広げたとき、ミナのポケットの奥で真鍮の針が小さく鳴りました。',
      '',
      '![霧の港町とランタンの案内人「ミナ」](@mina-illustration)',
      '',
      '## 磁北ではなく、約束の灯りを指す針',
      'かつて北の岬の灯台を守っていた老人が残したそのコンパスは、決まって「誰かが灯した本物の光」のほうへ揺れるのでした。',
      '',
      '![灯台守カイルの真鍮コンパス](@old-brass-compass)',
      '',
      '> 🎵 BGM・歌詞『真鍮の針が震える夜』（Copilot 作詞）',
      '> 二十年分の霧を ほどいてゆけば',
      '> 消えたはずの灯台に いまも火が灯る',
      '> 誰かが残した 約束の角度へ',
      '',
      '※上の「Geminiで統合ドラフト作成」を押すと、第1話と完結シリーズ『北の岬の旧灯台守』の流れ＋左デスクの素材をすべて読み込み、第2話の完成原稿を自動執筆します。',
    ].join('\n'),
    updatedAt: '2026-12-07T08:40:00.000Z',
  },
  'proj-fog-ep1': {
    projectId: 'proj-fog-ep1',
    title: '第1話：霧の港町に灯る小さな光',
    format: 'note',
    body: [
      '潮の匂いが石畳にしみ込む頃、港町は深い群青の霧に包まれます。案内人のミナは深紺のコートの襟を立て、左肩の真鍮コンパスを確かめると、手元のランタンを静かに掲げました。',
      '',
      '![霧の港町とランタンの案内人「ミナ」](@mina-illustration)',
      '',
      '## 潮止まりの桟橋で託された古い海図',
      '霧の向こうから現れた旅人は、言葉少なに丸められた羊皮紙を差し出しました。そこには二十年前に役目を終えたはずの「北の岬の旧灯台」と、見たこともない航路が記されていたのです。',
      '',
      '> 🎵 BGM・歌詞『霧笛の向こうの灯り』（Copilot 作詞）',
      '> 小さな琥珀の灯りひとつ 胸に抱けば',
      '> 地図のない海にも 航路はひらく',
      '> 迷う夜ほど やさしく揺れる光よ',
    ].join('\n'),
    updatedAt: '2026-12-07T08:30:00.000Z',
  },
  'proj-lighthouse-prev': {
    projectId: 'proj-lighthouse-prev',
    title: '北の岬の旧灯台守（完結編・最終話）',
    format: 'story',
    body: [
      '嵐が過ぎ去った明け方、老灯台守カイルはレンズ室の琥珀ガラスを丁寧に拭き上げ、一通の手紙を台座の隙間に納めた。',
      '',
      '![灯台守カイルの真鍮コンパス](@old-brass-compass)',
      '',
      '「この針はね、北ではなく、誰かが本当に必要としている灯りを指すんだよ」——港町の石段でそう言って渡した真鍮コンパスが、二十年後に再び岬を指す日を静かに信じながら。',
    ].join('\n'),
    updatedAt: '2026-11-30T19:00:00.000Z',
  },
};

export const DEFAULT_EXTERNAL_SERVICES: ExternalService[] = [
  {
    id: 'ext-chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    specialty: '挿絵デザイン・ビジュアル生成・発想出し',
    notes: '好みの挿絵やアイデアを作ったら、そのまま書斎デスクへドロップ。',
    isDefault: true,
  },
  {
    id: 'ext-musicful',
    name: 'Musicful',
    url: 'https://www.musicful.ai/',
    specialty: '各話テーマ曲・BGM作曲・試聴リンク生成',
    notes: '作曲した曲のURL・曲調・歌詞を書斎デスクの楽曲カードへ登録し、note埋め込み形式で1クリック挿入。',
    isDefault: true,
  },
  {
    id: 'ext-copilot',
    name: 'Microsoft Copilot',
    url: 'https://copilot.microsoft.com/',
    specialty: 'BGM作詞・フレーズ案・リサーチ補助',
    notes: '作成した歌詞やテーマメモを「+ 歌詞・楽曲・メモ」ですぐ机に配置。',
    isDefault: true,
  },
  {
    id: 'ext-claude',
    name: 'Claude',
    url: 'https://claude.ai/',
    specialty: '長文推敲・世界観レビュー・構成相談',
    notes: '記事の批評や別視点のドラフトを机に並べてGeminiと統合。',
    isDefault: true,
  },
  {
    id: 'ext-perplexity',
    name: 'Perplexity',
    url: 'https://www.perplexity.ai/',
    specialty: '出典付きディープ取材',
    notes: '一次情報や統計データを取材メモとしてデスクへ追加。',
    isDefault: true,
  },
  {
    id: 'ext-gemini',
    name: 'Google Gemini',
    url: 'https://gemini.google.com/',
    specialty: '長文執筆・マルチモーダル統合',
    notes: '外部GeminiでのチャットURLはデスク上部にピン留めして1クリック起動。',
    isDefault: true,
  },
  {
    id: 'ext-note',
    name: 'note（投稿エディタ）',
    url: 'https://note.com/notes/new',
    specialty: '完成記事の公開先',
    notes: '「note用にコピー」と「使用素材DL」でそのまま貼り付けて公開。',
    isDefault: true,
  },
];

export const DEFAULT_PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl-1',
    title: 'ChatGPT用：記事の雰囲気に合う挿絵デザイン依頼',
    category: '挿絵・ビジュアル',
    targetService: 'ChatGPT',
    body: [
      '以下の記事テーマと世界観基準に合う、note記事用の挿絵イラストを作成してください。文字は入れず、余白と光のコントラストが美しい構図にしてください。',
      '',
      '{{context}}',
    ].join('\n'),
  },
  {
    id: 'tpl-2',
    title: 'Copilot用：記事に合わせたBGMの作詞・曲調設計',
    category: 'BGM・作詞',
    targetService: 'Microsoft Copilot',
    body: [
      '以下の物語・記事の世界観に寄り添うBGM用の歌詞（Aメロ・サビ）と、おすすめの楽器編成・テンポ案を作ってください。',
      '',
      '{{context}}',
    ].join('\n'),
  },
  {
    id: 'tpl-3',
    title: 'Claude用：完成原稿の編集者レビュー',
    category: '推敲・レビュー',
    targetService: 'Claude',
    body: [
      '以下の原稿と素材メモを読み、読者の離脱を防ぎつつ余韻を深めるための具体的な改善ポイントを3点挙げてください。',
      '',
      '{{context}}',
    ].join('\n'),
  },
];

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`Failed to write ${key} to localStorage:`, err);
  }
}

export const storage = {
  loadProjects: () => safeRead<Project[]>(STORAGE_KEYS.projects, INITIAL_PROJECTS),
  saveProjects: (projects: Project[]) => safeWrite(STORAGE_KEYS.projects, projects),

  loadEntries: () => safeRead<DictionaryEntry[]>(STORAGE_KEYS.entries, INITIAL_DICTIONARY_ENTRIES),
  saveEntries: (entries: DictionaryEntry[]) => safeWrite(STORAGE_KEYS.entries, entries),

  loadManuscripts: () => safeRead<Record<string, ManuscriptDoc>>(STORAGE_KEYS.manuscripts, INITIAL_MANUSCRIPTS),
  saveManuscripts: (docs: Record<string, ManuscriptDoc>) => safeWrite(STORAGE_KEYS.manuscripts, docs),

  loadChat: () => safeRead<ChatMessage[]>(STORAGE_KEYS.chat, []),
  saveChat: (messages: ChatMessage[]) => safeWrite(STORAGE_KEYS.chat, messages),

  loadResearch: () => safeRead<ResearchRecord[]>(STORAGE_KEYS.research, []),
  saveResearch: (records: ResearchRecord[]) => safeWrite(STORAGE_KEYS.research, records),

  loadVisual: () => safeRead<VisualRecord[]>(STORAGE_KEYS.visual, []),
  saveVisual: (records: VisualRecord[]) => safeWrite(STORAGE_KEYS.visual, records),

  loadAnalysis: () => safeRead<AnalysisRecord[]>(STORAGE_KEYS.analysis, []),
  saveAnalysis: (records: AnalysisRecord[]) => safeWrite(STORAGE_KEYS.analysis, records),

  loadServices: () => {
    const saved = safeRead<ExternalService[]>(STORAGE_KEYS.services, DEFAULT_EXTERNAL_SERVICES);
    if (!saved.some((s) => s.id === 'ext-musicful' || /musicful\.ai/i.test(s.url))) {
      const musicfulDefault = DEFAULT_EXTERNAL_SERVICES.find((s) => s.id === 'ext-musicful');
      if (musicfulDefault) {
        return [saved[0], musicfulDefault, ...saved.slice(1)].filter(Boolean);
      }
    }
    return saved;
  },
  saveServices: (services: ExternalService[]) => safeWrite(STORAGE_KEYS.services, services),

  loadPrompts: () => safeRead<PromptTemplate[]>(STORAGE_KEYS.prompts, DEFAULT_PROMPT_TEMPLATES),
  savePrompts: (prompts: PromptTemplate[]) => safeWrite(STORAGE_KEYS.prompts, prompts),

  loadDeskCategoryColors: (): DeskCategoryColors => {
    const saved = safeRead<Partial<DeskCategoryColors>>(
      STORAGE_KEYS.deskColors,
      DEFAULT_DESK_CATEGORY_COLORS
    );
    const pick = (key: keyof DeskCategoryColors): DeskColorToken => {
      const candidate = saved?.[key];
      return candidate && VALID_DESK_COLOR_TOKENS.has(candidate)
        ? candidate
        : DEFAULT_DESK_CATEGORY_COLORS[key];
    };
    return {
      visual: pick('visual'),
      audio: pick('audio'),
      text: pick('text'),
      file: pick('file'),
    };
  },
  saveDeskCategoryColors: (colors: DeskCategoryColors) =>
    safeWrite(STORAGE_KEYS.deskColors, colors),

  loadDeskSplitMode: (): DeskSplitMode => {
    const saved = safeRead<DeskSplitMode>(STORAGE_KEYS.deskSplitMode, 'balanced');
    return VALID_DESK_SPLIT_MODES.has(saved) ? saved : 'balanced';
  },
  saveDeskSplitMode: (mode: DeskSplitMode) => safeWrite(STORAGE_KEYS.deskSplitMode, mode),

  loadForeshadowings: (): ForeshadowingItem[] =>
    safeRead<ForeshadowingItem[]>(STORAGE_KEYS.foreshadowings, INITIAL_FORESHADOWINGS),
  saveForeshadowings: (items: ForeshadowingItem[]) =>
    safeWrite(STORAGE_KEYS.foreshadowings, items),
};
