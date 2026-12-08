import type {
  DictionaryEntry,
  ManuscriptDoc,
  NotePublishBlock,
  NotePublishLayout,
  Project,
} from '../types/lexis';

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(@([a-z0-9-]+)\)\s*$/;
const HASHTAG_LINE_RE = /^(?:#[^\s#]+(?:\s+|$)){2,}$/;

export function createPublishBlockId(prefix = 'blk'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeHashtag(raw: string): string {
  const cleaned = raw.trim().replace(/^[#＃]+/, '').replace(/\s+/g, '');
  return cleaned ? `#${cleaned}` : '';
}

export function parseHashtagInput(raw: string): string[] {
  const tokens = raw
    .split(/[\s,、，\n]+/)
    .map(normalizeHashtag)
    .filter(Boolean);
  return Array.from(new Set(tokens));
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripSimpleMarkdownForNote(line: string): string {
  // Convert markdown headings (# Heading) to plain heading text while keeping inline emphasis readable
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1');
}

function findPreviousEpisode(
  activeProject: Project | null,
  linkedProjects: Project[]
): Project | null {
  if (linkedProjects.length === 0) return null;
  if (activeProject?.seriesName && activeProject.episodeNumber != null) {
    const prevEp = linkedProjects.find(
      (p) =>
        p.seriesName === activeProject.seriesName &&
        p.episodeNumber === activeProject.episodeNumber! - 1
    );
    if (prevEp) return prevEp;
  }
  const sameSeries = activeProject?.seriesName
    ? linkedProjects
        .filter((p) => p.seriesName === activeProject.seriesName)
        .sort((a, b) => (b.episodeNumber ?? 0) - (a.episodeNumber ?? 0))
    : [];
  if (sameSeries.length > 0) return sameSeries[0];
  return linkedProjects[0] ?? null;
}

function extractTagsFromContext(
  activeProject: Project | null,
  deskEntries: DictionaryEntry[],
  bodyHashtags: string[]
): string[] {
  const collected: string[] = [...bodyHashtags];
  if (activeProject?.seriesName) {
    collected.push(normalizeHashtag(activeProject.seriesName));
  }
  for (const e of deskEntries) {
    for (const tag of e.tags ?? []) {
      const normalized = normalizeHashtag(tag);
      if (normalized && !/^#(ChatGPT|Gemini|Copilot|Musicful|挿絵|BGM|歌詞|第\d+話)$/i.test(normalized)) {
        collected.push(normalized);
      }
    }
  }
  const defaults = ['#小説', '#短編小説', '#AI音楽'];
  for (const d of defaults) {
    if (!collected.includes(d)) collected.push(d);
  }
  return Array.from(new Set(collected.filter(Boolean))).slice(0, 12);
}

export function splitStoryBlockAtParagraph(
  block: NotePublishBlock,
  splitAfterParagraphIndex: number
): [NotePublishBlock, NotePublishBlock] | null {
  const paragraphs = block.text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length < 2) return null;
  const clamped = Math.max(0, Math.min(splitAfterParagraphIndex, paragraphs.length - 2));
  const firstText = paragraphs.slice(0, clamped + 1).join('\n\n');
  const secondText = paragraphs.slice(clamped + 1).join('\n\n');
  return [
    {
      ...block,
      text: firstText,
    },
    {
      id: createPublishBlockId('story'),
      type: 'story',
      enabled: true,
      heading: '',
      text: secondText,
    },
  ];
}

export function buildDefaultNotePublishLayout(params: {
  activeProject: Project | null;
  linkedProjects: Project[];
  deskEntries: DictionaryEntry[];
  allEntries: DictionaryEntry[];
  manuscript: ManuscriptDoc;
}): NotePublishLayout {
  const { activeProject, linkedProjects, deskEntries, allEntries, manuscript } = params;

  const entryByKey = new Map<string, DictionaryEntry>();
  for (const e of allEntries) entryByKey.set(e.key, e);

  const visualEntries = deskEntries.filter((e) => e.category === 'visual');
  const audioEntry =
    deskEntries.find(
      (e) =>
        e.category === 'audio' &&
        (e.externalUrl?.toLowerCase().includes('musicful') ||
          e.sourceService.toLowerCase().includes('musicful'))
    ) || deskEntries.find((e) => e.category === 'audio');

  const prevEpisode = findPreviousEpisode(activeProject, linkedProjects);
  const prevNoteLink =
    prevEpisode?.sourceUrl ||
    prevEpisode?.sourceLinks?.find((l) => l.service === 'note' || l.url.includes('note.com'))?.url ||
    activeProject?.sourceLinks?.find((l) => l.service === 'note' || l.url.includes('note.com'))?.url ||
    '';

  const blocks: NotePublishBlock[] = [];
  const rawBody = (manuscript.body || '').trim();

  // Extract trailing hashtag line from manuscript body if present
  const bodyLines = rawBody ? rawBody.split('\n') : [];
  let extractedBodyTags: string[] = [];
  while (bodyLines.length > 0 && !bodyLines[bodyLines.length - 1].trim()) {
    bodyLines.pop();
  }
  if (bodyLines.length > 0 && HASHTAG_LINE_RE.test(bodyLines[bodyLines.length - 1].trim())) {
    extractedBodyTags = parseHashtagInput(bodyLines.pop() || '');
  }

  // Extract leading 【前回までのあらすじ】 block if already written in manuscript
  let extractedRecapText = '';
  let extractedRecapLinkLabel = '';
  let extractedRecapLinkUrl = '';
  let startIndex = 0;

  if (bodyLines.length > 0 && /【前回(?:まで)?のあらすじ】/.test(bodyLines[0])) {
    startIndex = 1;
    const recapBuf: string[] = [];
    while (startIndex < bodyLines.length) {
      const line = bodyLines[startIndex].trim();
      if (!line && recapBuf.length > 0) {
        // Peek ahead: if next non-empty line is a previous-episode link, absorb it too
        let nextIdx = startIndex + 1;
        while (nextIdx < bodyLines.length && !bodyLines[nextIdx].trim()) nextIdx += 1;
        const nextLine = bodyLines[nextIdx]?.trim() || '';
        const mdLink = nextLine.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
        if (mdLink && /前話|第\d+話|こちら/.test(nextLine)) {
          extractedRecapLinkLabel = mdLink[1].replace(/\*+/g, '').trim();
          extractedRecapLinkUrl = mdLink[2].trim();
          startIndex = nextIdx + 1;
        }
        break;
      }
      if (/^#{1,3}\s|^第\d+話[:：]/.test(line)) break;
      if (line) recapBuf.push(line);
      startIndex += 1;
    }
    extractedRecapText = recapBuf.join('\n').trim();
  }

  // 1) ① 前回までのあらすじ block
  const defaultRecapText =
    extractedRecapText ||
    prevEpisode?.storySummary?.trim() ||
    prevEpisode?.description?.trim() ||
    '';

  const defaultPrevLabel =
    extractedRecapLinkLabel ||
    (prevEpisode
      ? `${prevEpisode.name.replace(/（執筆中）/g, '')} はこちら`
      : '');

  blocks.push({
    id: createPublishBlockId('recap'),
    type: 'recap',
    enabled: Boolean(defaultRecapText || prevEpisode),
    heading: '【前回までのあらすじ】',
    text: defaultRecapText,
    linkLabel: defaultPrevLabel,
    linkUrl: extractedRecapLinkUrl || prevNoteLink,
  });

  // 2) ② 本編 ＋ 挿絵（本文中の ![...](@key) を活かしつつ分割）
  const remainingLines = bodyLines.slice(startIndex);
  const storyAndVisualBlocks: NotePublishBlock[] = [];
  const usedVisualKeys = new Set<string>();
  let textBuffer: string[] = [];

  const flushStory = () => {
    const joined = textBuffer.join('\n').trim();
    if (joined) {
      storyAndVisualBlocks.push({
        id: createPublishBlockId('story'),
        type: 'story',
        enabled: true,
        heading: '',
        text: joined,
      });
    }
    textBuffer = [];
  };

  for (const line of remainingLines) {
    const trimmed = line.trim();
    const imgMatch = trimmed.match(IMAGE_LINE_RE);
    if (imgMatch) {
      flushStory();
      const caption = imgMatch[1]?.trim() || '';
      const key = imgMatch[2];
      usedVisualKeys.add(key);
      const matched = entryByKey.get(key);
      storyAndVisualBlocks.push({
        id: createPublishBlockId('img'),
        type: 'illustration',
        enabled: true,
        text: '',
        entryKey: key,
        caption: caption || matched?.title || '',
      });
      continue;
    }

    // Skip duplicate standalone Musicful URL if we have a dedicated Musicful entry so it doesn't appear twice
    if (
      audioEntry?.externalUrl &&
      trimmed === audioEntry.externalUrl.trim()
    ) {
      continue;
    }

    textBuffer.push(line);
  }
  flushStory();

  if (storyAndVisualBlocks.length === 0) {
    storyAndVisualBlocks.push({
      id: createPublishBlockId('story'),
      type: 'story',
      enabled: true,
      heading: activeProject?.name ? activeProject.name.replace(/（執筆中）/g, '') : '',
      text: '',
    });
  }

  // Auto-suggest 1-2 illustrations from desk if none were explicitly placed in the manuscript yet
  const hasPlacedIllustrations = storyAndVisualBlocks.some((b) => b.type === 'illustration');
  if (!hasPlacedIllustrations && visualEntries.length > 0) {
    const suggestedVisuals = visualEntries.slice(0, 2);
    const firstStory = storyAndVisualBlocks.find((b) => b.type === 'story');
    const firstStoryIndex = firstStory ? storyAndVisualBlocks.indexOf(firstStory) : -1;

    if (firstStory && firstStoryIndex >= 0) {
      const paragraphs = firstStory.text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);

      if (paragraphs.length >= 4 && suggestedVisuals.length >= 1) {
        const splitIdx = Math.max(1, Math.floor(paragraphs.length / 2) - 1);
        const splitPair = splitStoryBlockAtParagraph(firstStory, splitIdx);
        if (splitPair) {
          const inserted: NotePublishBlock[] = [
            splitPair[0],
            {
              id: createPublishBlockId('img'),
              type: 'illustration',
              enabled: true,
              text: '',
              entryKey: suggestedVisuals[0].key,
              caption: suggestedVisuals[0].title,
            },
            splitPair[1],
          ];
          if (suggestedVisuals[1]) {
            inserted.push({
              id: createPublishBlockId('img'),
              type: 'illustration',
              enabled: true,
              text: '',
              entryKey: suggestedVisuals[1].key,
              caption: suggestedVisuals[1].title,
            });
          }
          storyAndVisualBlocks.splice(firstStoryIndex, 1, ...inserted);
        }
      } else {
        for (const vis of suggestedVisuals) {
          storyAndVisualBlocks.push({
            id: createPublishBlockId('img'),
            type: 'illustration',
            enabled: true,
            text: '',
            entryKey: vis.key,
            caption: vis.title,
          });
        }
      }
    }
  }

  blocks.push(...storyAndVisualBlocks);

  // 3) ③ Musicfulで生成した曲へのリンク＋歌詞
  const musicLyrics = (audioEntry?.transcript || audioEntry?.content || '').trim();
  const musicIntro =
    audioEntry?.musicMood?.trim() ||
    audioEntry?.continuityNotes?.trim() ||
    audioEntry?.summary?.trim() ||
    '';

  blocks.push({
    id: createPublishBlockId('music'),
    type: 'musicful',
    enabled: Boolean(audioEntry),
    heading: '★本話の一曲★',
    linkLabel: audioEntry?.title || '',
    introNote: musicIntro ? (musicIntro.startsWith('※') ? musicIntro : `※${musicIntro}`) : '',
    linkUrl: audioEntry?.externalUrl || '',
    entryKey: audioEntry?.key,
    text: musicLyrics,
  });

  // 4) ④ 関連ハッシュタグ
  const hashtags = extractTagsFromContext(activeProject, deskEntries, extractedBodyTags);
  blocks.push({
    id: createPublishBlockId('tags'),
    type: 'hashtags',
    enabled: true,
    heading: '関連ハッシュタグ',
    text: hashtags.join(' '),
    hashtags,
  });

  const coverCandidate = visualEntries[0]?.key || Array.from(usedVisualKeys)[0];

  return {
    title:
      manuscript.title?.trim() ||
      activeProject?.name?.replace(/（執筆中）/g, '').trim() ||
      '',
    coverEntryKey: coverCandidate,
    blocks,
    includeImageGuidesInCopy: false,
    updatedAt: new Date().toISOString(),
  };
}

export interface SerializedNoteOutput {
  plainText: string;
  html: string;
  hashtagsLine: string;
  illustrationCount: number;
  charCount: number;
}

export function serializePublishLayoutForNote(
  layout: NotePublishLayout,
  entryByKey: Map<string, DictionaryEntry>
): SerializedNoteOutput {
  const plainSections: string[] = [];
  const htmlSections: string[] = [];
  let illustrationIndex = 0;
  let hashtagsLine = '';

  const enabledBlocks = layout.blocks.filter((b) => b.enabled);

  for (const block of enabledBlocks) {
    if (block.type === 'recap') {
      const heading = (block.heading || '【前回までのあらすじ】').trim();
      const bodyText = block.text.trim();
      const linkUrl = block.linkUrl?.trim() || '';
      const linkLabel = block.linkLabel?.trim() || '';
      if (!bodyText && !linkUrl) continue;

      const pParts: string[] = [];
      const hParts: string[] = [];

      if (heading) {
        pParts.push(heading);
        hParts.push(`<p><strong>${escapeHtml(heading)}</strong></p>`);
      }
      if (bodyText) {
        pParts.push(bodyText);
        for (const para of bodyText.split(/\n{2,}/).filter((s) => s.trim())) {
          hParts.push(
            `<p>${escapeHtml(para.trim()).replace(/\n/g, '<br>')}</p>`
          );
        }
      }
      if (linkUrl && isSafeHttpUrl(linkUrl)) {
        if (linkLabel) {
          pParts.push(`👉 ${linkLabel}\n${linkUrl}`);
          hParts.push(
            `<p>👉 <a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)}</a></p>`
          );
        } else {
          pParts.push(linkUrl);
          hParts.push(
            `<p><a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkUrl)}</a></p>`
          );
        }
      }

      plainSections.push(pParts.join('\n\n'));
      htmlSections.push(hParts.join('\n'));
      continue;
    }

    if (block.type === 'story' || block.type === 'note') {
      const heading = block.heading?.trim() || '';
      const bodyText = block.text.trim();
      if (!heading && !bodyText) continue;

      const pParts: string[] = [];
      const hParts: string[] = [];

      if (heading) {
        pParts.push(heading);
        hParts.push(
          block.type === 'story'
            ? `<h3>${escapeHtml(heading)}</h3>`
            : `<p><strong>${escapeHtml(heading)}</strong></p>`
        );
      }

      if (bodyText) {
        const cleanLines = bodyText
          .split('\n')
          .map((line) => stripSimpleMarkdownForNote(line));
        pParts.push(cleanLines.join('\n'));

        const paragraphs = bodyText.split(/\n{2,}/).filter((p) => p.trim());
        for (const para of paragraphs) {
          const trimmedPara = para.trim();
          if (/^###\s+/.test(trimmedPara)) {
            hParts.push(`<h3>${escapeHtml(trimmedPara.replace(/^###\s+/, ''))}</h3>`);
          } else if (/^##\s+/.test(trimmedPara)) {
            hParts.push(`<h2>${escapeHtml(trimmedPara.replace(/^##\s+/, ''))}</h2>`);
          } else if (/^---+$/.test(trimmedPara)) {
            hParts.push('<hr>');
          } else {
            const safe = escapeHtml(stripSimpleMarkdownForNote(trimmedPara)).replace(/\n/g, '<br>');
            hParts.push(`<p>${safe}</p>`);
          }
        }
      }

      plainSections.push(pParts.join('\n\n'));
      htmlSections.push(hParts.join('\n'));
      continue;
    }

    if (block.type === 'illustration') {
      illustrationIndex += 1;
      const matched = block.entryKey ? entryByKey.get(block.entryKey) : undefined;
      const caption = block.caption?.trim() || matched?.title || `挿絵${illustrationIndex}`;
      if (layout.includeImageGuidesInCopy) {
        const guideLine = `【ここに挿絵${illustrationIndex}をドロップ：${caption}】`;
        plainSections.push(guideLine);
        htmlSections.push(`<p>${escapeHtml(guideLine)}</p>`);
      }
      continue;
    }

    if (block.type === 'musicful') {
      const heading = (block.heading || '★本話の一曲★').trim();
      const songTitle = block.linkLabel?.trim() || '';
      const introNote = block.introNote?.trim() || '';
      const url = block.linkUrl?.trim() || '';
      const lyrics = block.text.trim();
      if (!songTitle && !url && !lyrics) continue;

      const headerLines = [heading, songTitle, introNote].filter(Boolean);
      const pParts: string[] = [];
      const hParts: string[] = [];

      if (headerLines.length > 0) {
        pParts.push(headerLines.join('\n'));
        hParts.push(
          `<p>${headerLines.map((l, idx) => (idx === 0 ? `<strong>${escapeHtml(l)}</strong>` : escapeHtml(l))).join('<br>')}</p>`
        );
      }

      // Standalone URL line so note.com auto-converts it into a rich Musicful embed card on paste!
      if (url && isSafeHttpUrl(url)) {
        pParts.push(url);
        hParts.push(`<p>${escapeHtml(url)}</p>`);
      }

      if (lyrics) {
        pParts.push(lyrics);
        for (const para of lyrics.split(/\n{2,}/).filter((s) => s.trim())) {
          hParts.push(`<p>${escapeHtml(para.trim()).replace(/\n/g, '<br>')}</p>`);
        }
      }

      plainSections.push(pParts.join('\n\n'));
      htmlSections.push(hParts.join('\n'));
      continue;
    }

    if (block.type === 'hashtags') {
      const tags = (
        block.hashtags && block.hashtags.length > 0
          ? block.hashtags
          : parseHashtagInput(block.text)
      )
        .map(normalizeHashtag)
        .filter(Boolean);
      if (tags.length === 0) continue;
      hashtagsLine = tags.join(' ');
      plainSections.push(hashtagsLine);
      htmlSections.push(`<p>${escapeHtml(hashtagsLine)}</p>`);
    }
  }

  const plainText = plainSections.join('\n\n').trim();
  const html = htmlSections.join('\n<p><br></p>\n');
  const charCount = plainText.replace(/\s+/g, '').length;

  return {
    plainText,
    html,
    hashtagsLine,
    illustrationCount: illustrationIndex,
    charCount,
  };
}

export function serializePublishLayoutToManuscriptBody(
  layout: NotePublishLayout,
  entryByKey: Map<string, DictionaryEntry>
): string {
  const parts: string[] = [];

  for (const block of layout.blocks) {
    if (!block.enabled) continue;

    if (block.type === 'recap') {
      const lines: string[] = [];
      if (block.heading?.trim()) lines.push(`**${block.heading.trim()}**`);
      if (block.text.trim()) lines.push(block.text.trim());
      if (block.linkUrl?.trim() && isSafeHttpUrl(block.linkUrl)) {
        const label = block.linkLabel?.trim() || block.linkUrl.trim();
        lines.push(`👉 [${label}](${block.linkUrl.trim()})`);
      }
      if (lines.length > 0) parts.push(lines.join('\n\n'));
      continue;
    }

    if (block.type === 'story' || block.type === 'note') {
      const seg: string[] = [];
      if (block.heading?.trim()) seg.push(`## ${block.heading.trim()}`);
      if (block.text.trim()) seg.push(block.text.trim());
      if (seg.length > 0) parts.push(seg.join('\n\n'));
      continue;
    }

    if (block.type === 'illustration') {
      if (block.entryKey) {
        const matched = entryByKey.get(block.entryKey);
        const cap = block.caption?.trim() || matched?.title || block.entryKey;
        parts.push(`![${cap}](@${block.entryKey})`);
      }
      continue;
    }

    if (block.type === 'musicful') {
      const seg: string[] = [];
      const top = [block.heading?.trim(), block.linkLabel?.trim(), block.introNote?.trim()].filter(
        Boolean
      );
      if (top.length > 0) seg.push(top.join('\n'));
      if (block.linkUrl?.trim() && isSafeHttpUrl(block.linkUrl)) {
        seg.push(block.linkUrl.trim());
      }
      if (block.text.trim()) seg.push(block.text.trim());
      if (seg.length > 0) parts.push(seg.join('\n\n'));
      continue;
    }

    if (block.type === 'hashtags') {
      const tags = (
        block.hashtags && block.hashtags.length > 0
          ? block.hashtags
          : parseHashtagInput(block.text)
      )
        .map(normalizeHashtag)
        .filter(Boolean);
      if (tags.length > 0) parts.push(tags.join(' '));
    }
  }

  return parts.join('\n\n').trim();
}
