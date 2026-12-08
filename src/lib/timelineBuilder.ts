import { buildDefaultNotePublishLayout, createPublishBlockId } from './notePublishBuilder';
import type {
  DictionaryEntry,
  ForeshadowingItem,
  ManuscriptDoc,
  NotePublishBlock,
  NotePublishLayout,
  Project,
  TimelineClip,
  TimelineState,
} from '../types/lexis';

const CHARS_PER_MINUTE = 480; // Standard Japanese relaxed reading pace (~480 chars/min)

export function createTimelineClipId(prefix = 'clip'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function estimateReadingDurationSec(text: string): number {
  const len = text.replace(/\s+/g, '').length;
  if (len <= 0) return 30;
  const raw = Math.round((len / CHARS_PER_MINUTE) * 60);
  return Math.max(20, Math.min(240, Math.round(raw / 5) * 5));
}

export function snapSeconds(sec: number, grid = 5): number {
  return Math.max(0, Math.round(sec / grid) * grid);
}

export function computeTimelineTotalDuration(clips: TimelineClip[]): number {
  const maxEnd = clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
  return Math.max(180, Math.ceil((maxEnd + 30) / 30) * 30);
}

interface ParsedScene {
  title: string;
  text: string;
  inlineVisualKeys: Array<{ key: string; caption: string }>;
}

function parseBodyIntoScenes(body: string): ParsedScene[] {
  const normalized = body.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [
      {
        title: 'シーン1：導入',
        text: '',
        inlineVisualKeys: [],
      },
    ];
  }

  const lines = normalized.split('\n');
  const rawSections: Array<{ title: string; lines: string[] }> = [];
  let current: { title: string; lines: string[] } = { title: '', lines: [] };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      if (current.title || current.lines.some((l) => l.trim().length > 0)) {
        rawSections.push(current);
      }
      current = { title: headingMatch[1].trim(), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.title || current.lines.some((l) => l.trim().length > 0)) {
    rawSections.push(current);
  }

  // If no markdown headings exist, group paragraphs into manageable scenes (~320 chars each)
  if (rawSections.length === 1 && !rawSections[0].title) {
    const paragraphs = normalized
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (paragraphs.length > 2) {
      const grouped: Array<{ title: string; lines: string[] }> = [];
      let bucket: string[] = [];
      let bucketLen = 0;

      for (const para of paragraphs) {
        bucket.push(para);
        bucketLen += para.length;
        if (bucketLen >= 300 || bucket.length >= 3) {
          grouped.push({
            title: `シーン${grouped.length + 1}`,
            lines: [bucket.join('\n\n')],
          });
          bucket = [];
          bucketLen = 0;
        }
      }
      if (bucket.length > 0) {
        grouped.push({
          title: `シーン${grouped.length + 1}`,
          lines: [bucket.join('\n\n')],
        });
      }
      if (grouped.length > 0) {
        rawSections.splice(0, rawSections.length, ...grouped);
      }
    }
  }

  const imageLineRe = /^!\[([^\]]*)\]\(@([a-zA-Z0-9_-]+)\)$/;

  return rawSections.map((sec, idx) => {
    const inlineVisualKeys: Array<{ key: string; caption: string }> = [];
    const cleanLines: string[] = [];

    for (const rawLine of sec.lines) {
      const trimmed = rawLine.trim();
      const imgMatch = trimmed.match(imageLineRe);
      if (imgMatch) {
        inlineVisualKeys.push({
          caption: imgMatch[1].trim() || `挿絵 ${inlineVisualKeys.length + 1}`,
          key: imgMatch[2].trim(),
        });
      } else {
        cleanLines.push(rawLine);
      }
    }

    const cleanText = cleanLines.join('\n').trim();
    const firstNonEmpty = cleanText
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length > 0);
    const derivedTitle =
      sec.title ||
      (firstNonEmpty ? firstNonEmpty.replace(/^[>「『\s]+/, '').slice(0, 22) : `シーン${idx + 1}`);

    return {
      title: derivedTitle,
      text: cleanText,
      inlineVisualKeys,
    };
  });
}

export function buildDefaultTimelineState(params: {
  manuscript: ManuscriptDoc;
  deskEntries: DictionaryEntry[];
  foreshadowings: ForeshadowingItem[];
  activeSeriesName?: string;
}): TimelineState {
  const { manuscript, deskEntries, foreshadowings, activeSeriesName } = params;
  const clips: TimelineClip[] = [];
  const entryByKey = new Map(deskEntries.map((e) => [e.key, e]));

  // 1) T1 Story Track from manuscript body
  const scenes = parseBodyIntoScenes(manuscript.body);
  let cursorSec = 0;
  const usedVisualKeys = new Set<string>();

  scenes.forEach((scene, idx) => {
    const durationSec = estimateReadingDurationSec(scene.text);
    const role =
      idx === 0
        ? 'intro'
        : idx === scenes.length - 1 && scenes.length > 1
          ? 'afterglow'
          : idx === Math.max(1, scenes.length - 2)
            ? 'climax'
            : 'development';

    clips.push({
      id: createTimelineClipId('story'),
      track: 'story',
      title: scene.title,
      startSec: cursorSec,
      durationSec,
      text: scene.text,
      cueRole: role,
    });

    // Place any inline visual markers at this scene's start
    scene.inlineVisualKeys.forEach((vis, vIdx) => {
      usedVisualKeys.add(vis.key);
      const matched = entryByKey.get(vis.key);
      clips.push({
        id: createTimelineClipId('vis'),
        track: 'visual',
        title: matched?.title || vis.caption,
        startSec: cursorSec + vIdx * 20,
        durationSec: Math.min(45, Math.max(25, Math.round(durationSec * 0.7 / 5) * 5)),
        entryKey: vis.key,
        note: vis.caption,
      });
    });

    cursorSec += durationSec;
  });

  const storyEndSec = Math.max(120, cursorSec);

  // 2) V1 Visual Track fallback if no inline visuals existed
  if (usedVisualKeys.size === 0) {
    const visualEntries = deskEntries.filter((e) => e.category === 'visual').slice(0, 2);
    visualEntries.forEach((v, idx) => {
      const startSec =
        idx === 0
          ? snapSeconds(storyEndSec * 0.12)
          : snapSeconds(storyEndSec * 0.6);
      clips.push({
        id: createTimelineClipId('vis'),
        track: 'visual',
        title: v.title,
        startSec,
        durationSec: 40,
        entryKey: v.key,
        note: v.summary,
      });
    });
  }

  // 3) A1 Audio / Musicful Track
  const audioEntries = deskEntries.filter((e) => e.category === 'audio').slice(0, 2);
  audioEntries.forEach((a, idx) => {
    const startSec =
      audioEntries.length === 1
        ? snapSeconds(storyEndSec * 0.15)
        : idx === 0
          ? 0
          : snapSeconds(storyEndSec * 0.55);
    const durationSec =
      audioEntries.length === 1
        ? Math.max(60, snapSeconds(storyEndSec * 0.75))
        : Math.max(45, snapSeconds(storyEndSec * 0.4));
    clips.push({
      id: createTimelineClipId('aud'),
      track: 'audio',
      title: a.title,
      startSec,
      durationSec,
      entryKey: a.key,
      text: a.transcript || a.content,
      note: a.musicMood || a.externalUrl || 'Musicful BGM',
    });
  });

  // 4) F1 Foreshadowing Track
  const activeFsh = foreshadowings
    .filter(
      (f) =>
        f.included &&
        (!activeSeriesName || !f.targetSeriesName || f.targetSeriesName === activeSeriesName)
    )
    .slice(0, 3);

  activeFsh.forEach((f, idx) => {
    const fraction = activeFsh.length === 1 ? 0.35 : (idx + 0.5) / activeFsh.length;
    clips.push({
      id: createTimelineClipId('fsh'),
      track: 'foreshadow',
      title: f.title,
      startSec: snapSeconds(storyEndSec * Math.min(0.82, fraction * 0.85)),
      durationSec: 35,
      foreshadowId: f.id,
      text: f.detail,
      cueRole: f.status === 'resolved' ? 'payoff' : 'setup',
      note: f.originSeriesName ? `出典: ${f.originSeriesName}` : undefined,
    });
  });

  return {
    clips,
    totalDurationSec: computeTimelineTotalDuration(clips),
    zoomPxPerSec: 3.4,
    mutedTracks: {},
    lockedTracks: {},
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Magnetically packs all story scenes on Track T1 end-to-end with zero gaps or overlaps,
 * preserving their sorted horizontal order.
 */
export function packStoryTrackMagnetically(clips: TimelineClip[]): TimelineClip[] {
  const stories = clips
    .filter((c) => c.track === 'story')
    .sort((a, b) => a.startSec - b.startSec);

  let cursor = 0;
  const nextStartById = new Map<string, number>();
  for (const s of stories) {
    nextStartById.set(s.id, cursor);
    cursor += Math.max(15, s.durationSec);
  }

  return clips.map((c) =>
    c.track === 'story' && nextStartById.has(c.id)
      ? { ...c, startSec: nextStartById.get(c.id)! }
      : c
  );
}

/**
 * Reconstructs clean Markdown manuscript body from Timeline tracks:
 * - Story clips in horizontal order become titled sections
 * - Visual clips are injected inline right at the story scene overlapping their startSec
 */
export function serializeTimelineToManuscriptBody(
  timeline: TimelineState,
  deskEntries: DictionaryEntry[]
): string {
  const mutedTracks = timeline.mutedTracks ?? {};
  const storyClips = mutedTracks.story
    ? []
    : timeline.clips
        .filter((c) => c.track === 'story' && !c.muted)
        .sort((a, b) => a.startSec - b.startSec);

  const visualClips = mutedTracks.visual
    ? []
    : timeline.clips
        .filter((c) => c.track === 'visual' && !c.muted && Boolean(c.entryKey))
        .sort((a, b) => a.startSec - b.startSec);

  const entryByKey = new Map(deskEntries.map((e) => [e.key, e]));

  // Assign each visual clip to the story clip whose span contains or is closest to its startSec
  const visualsByStoryId = new Map<string, TimelineClip[]>();
  const trailingVisuals: TimelineClip[] = [];

  for (const vc of visualClips) {
    if (storyClips.length === 0) {
      trailingVisuals.push(vc);
      continue;
    }
    let bestStory = storyClips[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const sc of storyClips) {
      const scEnd = sc.startSec + sc.durationSec;
      if (vc.startSec >= sc.startSec && vc.startSec <= scEnd) {
        bestStory = sc;
        bestDist = 0;
        break;
      }
      const dist = Math.min(Math.abs(vc.startSec - sc.startSec), Math.abs(vc.startSec - scEnd));
      if (dist < bestDist) {
        bestDist = dist;
        bestStory = sc;
      }
    }
    const list = visualsByStoryId.get(bestStory.id) ?? [];
    list.push(vc);
    visualsByStoryId.set(bestStory.id, list);
  }

  const sections: string[] = [];

  storyClips.forEach((sc) => {
    const parts: string[] = [];
    const heading = sc.title.trim();
    if (heading && !/^シーン\d+$/.test(heading)) {
      parts.push(`## ${heading}`);
    }
    const attachedVisuals = visualsByStoryId.get(sc.id) ?? [];
    // Visuals starting near the beginning of the scene appear at top; later ones appear after text
    const sceneMid = sc.startSec + sc.durationSec * 0.5;
    const beforeVisuals = attachedVisuals.filter((v) => v.startSec < sceneMid);
    const afterVisuals = attachedVisuals.filter((v) => v.startSec >= sceneMid);

    for (const v of beforeVisuals) {
      const entry = v.entryKey ? entryByKey.get(v.entryKey) : undefined;
      const caption = (v.note || v.title || entry?.title || '挿絵').replace(/[\[\]]/g, '');
      parts.push(`![${caption}](@${v.entryKey})`);
    }
    if (sc.text?.trim()) {
      parts.push(sc.text.trim());
    }
    for (const v of afterVisuals) {
      const entry = v.entryKey ? entryByKey.get(v.entryKey) : undefined;
      const caption = (v.note || v.title || entry?.title || '挿絵').replace(/[\[\]]/g, '');
      parts.push(`![${caption}](@${v.entryKey})`);
    }

    if (parts.length > 0) {
      sections.push(parts.join('\n\n'));
    }
  });

  for (const v of trailingVisuals) {
    const caption = (v.note || v.title || '挿絵').replace(/[\[\]]/g, '');
    sections.push(`![${caption}](@${v.entryKey})`);
  }

  return sections.join('\n\n');
}

/**
 * Builds a NotePublishLayout directly from the current Timeline arrangement so
 * moving to "公開準備" reflects the exact scene, illustration, and Musicful track layout.
 */
export function buildNotePublishLayoutFromTimeline(params: {
  timeline: TimelineState;
  manuscript: ManuscriptDoc;
  activeProject: Project | null;
  linkedProjects: Project[];
  deskEntries: DictionaryEntry[];
  allEntries: DictionaryEntry[];
}): NotePublishLayout {
  const { timeline, manuscript, activeProject, linkedProjects, deskEntries, allEntries } = params;
  const baseLayout = buildDefaultNotePublishLayout({
    manuscript,
    activeProject,
    linkedProjects,
    deskEntries,
    allEntries,
  });

  const mutedTracks = timeline.mutedTracks ?? {};
  const storyClips = mutedTracks.story
    ? []
    : timeline.clips
        .filter((c) => c.track === 'story' && !c.muted)
        .sort((a, b) => a.startSec - b.startSec);

  const visualClips = mutedTracks.visual
    ? []
    : timeline.clips
        .filter((c) => c.track === 'visual' && !c.muted && Boolean(c.entryKey))
        .sort((a, b) => a.startSec - b.startSec);

  const audioClips = mutedTracks.audio
    ? []
    : timeline.clips
        .filter((c) => c.track === 'audio' && !c.muted)
        .sort((a, b) => a.startSec - b.startSec);

  const entryByKey = new Map(deskEntries.map((e) => [e.key, e]));

  const recapBlock = baseLayout.blocks.find((b) => b.type === 'recap');
  const hashtagBlock = baseLayout.blocks.find((b) => b.type === 'hashtags');

  // Interleave story clips and visual clips chronologically by startSec
  const timedItems: Array<{ startSec: number; priority: number; block: NotePublishBlock }> = [];

  storyClips.forEach((sc) => {
    const heading = sc.title.trim();
    const bodyText = sc.text?.trim() || '';
    const fullText =
      heading && !/^シーン\d+$/.test(heading)
        ? `## ${heading}\n\n${bodyText}`.trim()
        : bodyText;
    if (!fullText) return;
    timedItems.push({
      startSec: sc.startSec,
      priority: 1,
      block: {
        id: createPublishBlockId('story'),
        type: 'story',
        enabled: true,
        heading: heading || '本編',
        text: fullText,
      },
    });
  });

  visualClips.forEach((vc) => {
    const entry = vc.entryKey ? entryByKey.get(vc.entryKey) : undefined;
    timedItems.push({
      startSec: vc.startSec,
      priority: 0,
      block: {
        id: createPublishBlockId('ill'),
        type: 'illustration',
        enabled: true,
        heading: vc.title || entry?.title || '挿絵',
        text: '',
        entryKey: vc.entryKey,
        caption: vc.note || vc.title || entry?.title || '',
      },
    });
  });

  timedItems.sort((a, b) =>
    a.startSec !== b.startSec ? a.startSec - b.startSec : a.priority - b.priority
  );

  const blocks: NotePublishBlock[] = [];
  if (recapBlock) blocks.push(recapBlock);
  for (const item of timedItems) blocks.push(item.block);

  if (audioClips.length > 0) {
    audioClips.forEach((ac) => {
      const entry = ac.entryKey ? entryByKey.get(ac.entryKey) : undefined;
      blocks.push({
        id: createPublishBlockId('music'),
        type: 'musicful',
        enabled: true,
        heading: '★本話の一曲★',
        introNote: ac.title || entry?.title || '',
        linkLabel: entry?.title || ac.title || 'Musicfulで聴く',
        linkUrl: entry?.externalUrl || '',
        text: (ac.text || entry?.transcript || entry?.content || '').trim(),
        entryKey: ac.entryKey,
      });
    });
  } else {
    const fallbackMusic = baseLayout.blocks.find((b) => b.type === 'musicful');
    if (fallbackMusic) blocks.push(fallbackMusic);
  }

  if (hashtagBlock) blocks.push(hashtagBlock);

  return {
    title: manuscript.title || activeProject?.name || baseLayout.title,
    coverEntryKey: visualClips[0]?.entryKey ?? baseLayout.coverEntryKey,
    blocks,
    includeImageGuidesInCopy: baseLayout.includeImageGuidesInCopy,
    updatedAt: new Date().toISOString(),
  };
}
