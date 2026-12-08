import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Magnet,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLexis } from '../../context/LexisContext';
import { svgToDataUrl } from '../../lib/svgUrl';
import {
  buildDefaultTimelineState,
  buildNotePublishLayoutFromTimeline,
  computeTimelineTotalDuration,
  createTimelineClipId,
  estimateReadingDurationSec,
  formatTimecode,
  packStoryTrackMagnetically,
  serializeTimelineToManuscriptBody,
  snapSeconds,
} from '../../lib/timelineBuilder';
import type {
  DictionaryEntry,
  ForeshadowingItem,
  TimelineClip,
  TimelineCueRole,
  TimelineState,
  TimelineTrackId,
} from '../../types/lexis';

interface TrackConfig {
  id: TimelineTrackId;
  code: string;
  label: string;
  sublabel: string;
  height: number;
  clipBg: string;
  clipSelectedBg: string;
  clipBorder: string;
  accentText: string;
  gridAccent: string;
}

const TRACK_CONFIGS: TrackConfig[] = [
  {
    id: 'visual',
    code: 'V1',
    label: '挿絵・ビジュアル',
    sublabel: 'イラスト表示位置',
    height: 76,
    clipBg: 'bg-[#2A151C]',
    clipSelectedBg: 'bg-[#3D1A26]',
    clipBorder: 'border-[#F43F5E]/65',
    accentText: 'text-[#FDA4AF]',
    gridAccent: '#F43F5E',
  },
  {
    id: 'story',
    code: 'T1',
    label: '本編シーン',
    sublabel: '章・段落の並び順',
    height: 82,
    clipBg: 'bg-[#102136]',
    clipSelectedBg: 'bg-[#163150]',
    clipBorder: 'border-[#38BDF8]/70',
    accentText: 'text-[#7DD3FC]',
    gridAccent: '#38BDF8',
  },
  {
    id: 'audio',
    code: 'A1',
    label: 'Musicful BGM',
    sublabel: '楽曲・歌詞の演出尺',
    height: 70,
    clipBg: 'bg-[#261C0D]',
    clipSelectedBg: 'bg-[#382810]',
    clipBorder: 'border-[#F59E0B]/70',
    accentText: 'text-[#FDE68A]',
    gridAccent: '#F59E0B',
  },
  {
    id: 'foreshadow',
    code: 'F1',
    label: '過去のふくせん',
    sublabel: '提示・回収ポイント',
    height: 64,
    clipBg: 'bg-[#1D1633]',
    clipSelectedBg: 'bg-[#2B1F4D]',
    clipBorder: 'border-[#A78BFA]/70',
    accentText: 'text-[#DDD6FE]',
    gridAccent: '#A78BFA',
  },
];

const CUE_ROLE_LABELS: Record<TimelineCueRole, string> = {
  intro: '導入',
  development: '展開',
  climax: '山場',
  afterglow: '余韻',
  setup: '伏線提示',
  payoff: '伏線回収',
};

const WAVEFORM_BARS = [
  14, 24, 18, 32, 26, 16, 28, 36, 22, 18, 30, 38, 25, 20, 34, 28, 16, 26, 36, 30, 22, 14, 28, 34,
];

type PointerDragOp =
  | {
      kind: 'move';
      clipId: string;
      track: TimelineTrackId;
      startClientX: number;
      originStartSec: number;
    }
  | {
      kind: 'resize';
      clipId: string;
      track: TimelineTrackId;
      startClientX: number;
      originDurationSec: number;
    }
  | {
      kind: 'scrub';
      rectLeft: number;
    };

type BinDragPayload =
  | { kind: 'visual'; entryKey: string }
  | { kind: 'audio'; entryKey: string }
  | { kind: 'foreshadow'; foreshadowId: string };

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function TimelineStudio() {
  const {
    activeProject,
    activeSeriesGroup,
    setActiveProjectId,
    linkedProjects,
    entries,
    deskEntries,
    imageAssets,
    foreshadowings,
    currentManuscript,
    updateCurrentManuscript,
    setTopView,
    setPreviewVisualEntryId,
    showToast,
  } = useLexis();

  const [binTab, setBinTab] = useState<'visual' | 'audio' | 'foreshadow'>('visual');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 4 | 10>(4);
  const [magnetSnap, setMagnetSnap] = useState(true);
  const [pointerOp, setPointerOp] = useState<PointerDragOp | null>(null);
  const [binDrag, setBinDrag] = useState<BinDragPayload | null>(null);
  const [dropPreview, setDropPreview] = useState<{ track: TimelineTrackId; sec: number } | null>(
    null
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  const entryByKey = useMemo(() => {
    const map = new Map<string, DictionaryEntry>();
    for (const e of entries) map.set(e.key, e);
    return map;
  }, [entries]);

  const visualDeskEntries = useMemo(
    () => deskEntries.filter((e) => e.category === 'visual'),
    [deskEntries]
  );

  const audioDeskEntries = useMemo(
    () => deskEntries.filter((e) => e.category === 'audio'),
    [deskEntries]
  );

  const relevantForeshadowings = useMemo(() => {
    const seriesKey = activeSeriesGroup?.seriesKey || activeProject?.seriesName;
    return foreshadowings.filter(
      (f) => !seriesKey || !f.targetSeriesName || f.targetSeriesName === seriesKey
    );
  }, [foreshadowings, activeSeriesGroup?.seriesKey, activeProject?.seriesName]);

  const resolveVisualSrc = useCallback(
    (entry?: DictionaryEntry): string | undefined => {
      if (!entry) return undefined;
      const assetId = entry.mediaAssetId || entry.imageAssetId;
      if (assetId && imageAssets[assetId]) return imageAssets[assetId];
      if (entry.svgMarkup) return svgToDataUrl(entry.svgMarkup);
      return undefined;
    },
    [imageAssets]
  );

  // Initialize timeline automatically on first open for an episode
  const timeline: TimelineState = useMemo(() => {
    if (currentManuscript.timeline && currentManuscript.timeline.clips.length > 0) {
      return currentManuscript.timeline;
    }
    return buildDefaultTimelineState({
      manuscript: currentManuscript,
      deskEntries,
      foreshadowings: relevantForeshadowings,
      activeSeriesName: activeSeriesGroup?.seriesKey || activeProject?.seriesName,
    });
  }, [
    currentManuscript,
    deskEntries,
    relevantForeshadowings,
    activeSeriesGroup?.seriesKey,
    activeProject?.seriesName,
  ]);

  // Persist initial generated timeline on episode switch if absent
  const initializedProjectRef = useRef<string | null>(null);
  useEffect(() => {
    if (initializedProjectRef.current === currentManuscript.projectId) return;
    initializedProjectRef.current = currentManuscript.projectId;
    setPlayheadSec(0);
    setIsPlaying(false);
    setSelectedClipId(timeline.clips.find((c) => c.track === 'story')?.id ?? timeline.clips[0]?.id ?? null);
    if (!currentManuscript.timeline) {
      updateCurrentManuscript({ timeline });
    }
  }, [currentManuscript.projectId, currentManuscript.timeline, timeline, updateCurrentManuscript]);

  const commitTimeline = useCallback(
    (updater: (prev: TimelineState) => TimelineState) => {
      const nextRaw = updater(timeline);
      const next: TimelineState = {
        ...nextRaw,
        totalDurationSec: computeTimelineTotalDuration(nextRaw.clips),
        updatedAt: new Date().toISOString(),
      };
      updateCurrentManuscript({ timeline: next });
    },
    [timeline, updateCurrentManuscript]
  );

  const zoom = timeline.zoomPxPerSec || 3.4;
  const totalSec = timeline.totalDurationSec || 240;
  const canvasWidth = Math.max(840, Math.round(totalSec * zoom) + 120);
  const playheadX = Math.round(playheadSec * zoom);

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      setPlayheadSec((prev) => {
        const step = 0.2 * playbackSpeed;
        const next = prev + step;
        const maxClipEnd = timeline.clips.reduce(
          (acc, c) => Math.max(acc, c.startSec + c.durationSec),
          60
        );
        if (next >= maxClipEnd) {
          setIsPlaying(false);
          return maxClipEnd;
        }
        return next;
      });
    }, 200);
    return () => window.clearInterval(interval);
  }, [isPlaying, playbackSpeed, timeline.clips]);

  // Global keyboard shortcuts (Space = Play/Pause, ArrowLeft/Right = 5s step)
  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (isEditable(e.target) || isEditable(document.activeElement)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((v) => !v);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlayheadSec((prev) => Math.min(totalSec, prev + 5));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlayheadSec((prev) => Math.max(0, prev - 5));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalSec]);

  // Global pointer drag handling for moving clips, resizing durations, and scrubbing ruler
  useEffect(() => {
    if (!pointerOp) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (pointerOp.kind === 'scrub') {
        const scrollLeft = scrollContainerRef.current?.scrollLeft ?? 0;
        const relX = e.clientX - pointerOp.rectLeft + scrollLeft;
        const nextSec = Math.max(0, Math.min(totalSec, Math.round(relX / zoom)));
        setPlayheadSec(nextSec);
        return;
      }

      const deltaSec = (e.clientX - pointerOp.startClientX) / zoom;

      if (pointerOp.kind === 'move') {
        const snapped = snapSeconds(pointerOp.originStartSec + deltaSec, 5);
        commitTimeline((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === pointerOp.clipId ? { ...c, startSec: snapped } : c
          ),
        }));
      } else if (pointerOp.kind === 'resize') {
        const nextDur = Math.max(10, Math.min(360, snapSeconds(pointerOp.originDurationSec + deltaSec, 5)));
        commitTimeline((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === pointerOp.clipId ? { ...c, durationSec: nextDur } : c
          ),
        }));
      }
    };

    const handlePointerUp = () => {
      if (
        pointerOp.kind === 'move' &&
        pointerOp.track === 'story' &&
        magnetSnap
      ) {
        commitTimeline((prev) => ({
          ...prev,
          clips: packStoryTrackMagnetically(prev.clips),
        }));
      }
      setPointerOp(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [pointerOp, zoom, totalSec, magnetSnap, commitTimeline]);

  const selectedClip = useMemo(
    () => timeline.clips.find((c) => c.id === selectedClipId) ?? null,
    [timeline.clips, selectedClipId]
  );

  // Active clips currently under the Playhead for Center Stage Monitor
  const activeStage = useMemo(() => {
    const muted = timeline.mutedTracks ?? {};
    const isUnder = (c: TimelineClip) =>
      !c.muted && !muted[c.track] && playheadSec >= c.startSec && playheadSec <= c.startSec + c.durationSec;

    const activeVisual = timeline.clips.find((c) => c.track === 'visual' && isUnder(c)) ?? null;
    const activeStory = timeline.clips.find((c) => c.track === 'story' && isUnder(c)) ?? null;
    const activeAudio = timeline.clips.find((c) => c.track === 'audio' && isUnder(c)) ?? null;
    const activeForeshadows = timeline.clips.filter((c) => c.track === 'foreshadow' && isUnder(c));

    return { activeVisual, activeStory, activeAudio, activeForeshadows };
  }, [timeline.clips, timeline.mutedTracks, playheadSec]);

  const storyClipsSorted = useMemo(
    () => timeline.clips.filter((c) => c.track === 'story').sort((a, b) => a.startSec - b.startSec),
    [timeline.clips]
  );

  // Actions
  const handleAddSceneClip = () => {
    const storyEnd = storyClipsSorted.reduce(
      (acc, c) => Math.max(acc, c.startSec + c.durationSec),
      0
    );
    const newClip: TimelineClip = {
      id: createTimelineClipId('story'),
      track: 'story',
      title: `シーン${storyClipsSorted.length + 1}：新規シーン`,
      startSec: storyEnd,
      durationSec: 40,
      text: '',
      cueRole: 'development',
    };
    commitTimeline((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
    setPlayheadSec(newClip.startSec);
    showToast('新しい本編シーンをT1トラックに追加しました', 'success');
  };

  const handlePlaceBinItem = (payload: BinDragPayload, targetSec: number) => {
    const snapped = snapSeconds(targetSec, 5);
    if (payload.kind === 'visual') {
      const entry = entryByKey.get(payload.entryKey);
      if (!entry) return;
      const clip: TimelineClip = {
        id: createTimelineClipId('vis'),
        track: 'visual',
        title: entry.title,
        startSec: snapped,
        durationSec: 40,
        entryKey: entry.key,
        note: entry.summary,
      };
      commitTimeline((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
      setSelectedClipId(clip.id);
      showToast(`挿絵「${entry.title}」を ${formatTimecode(snapped)} に配置しました`, 'success');
    } else if (payload.kind === 'audio') {
      const entry = entryByKey.get(payload.entryKey);
      if (!entry) return;
      const clip: TimelineClip = {
        id: createTimelineClipId('aud'),
        track: 'audio',
        title: entry.title,
        startSec: snapped,
        durationSec: 90,
        entryKey: entry.key,
        text: entry.transcript || entry.content,
        note: entry.musicMood || entry.externalUrl || 'Musicful BGM',
      };
      commitTimeline((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
      setSelectedClipId(clip.id);
      showToast(`BGM「${entry.title}」を ${formatTimecode(snapped)} に配置しました`, 'success');
    } else if (payload.kind === 'foreshadow') {
      const item: ForeshadowingItem | undefined = foreshadowings.find(
        (f) => f.id === payload.foreshadowId
      );
      if (!item) return;
      const clip: TimelineClip = {
        id: createTimelineClipId('fsh'),
        track: 'foreshadow',
        title: item.title,
        startSec: snapped,
        durationSec: 35,
        foreshadowId: item.id,
        text: item.detail,
        cueRole: item.status === 'resolved' ? 'payoff' : 'setup',
        note: item.originSeriesName ? `出典: ${item.originSeriesName}` : undefined,
      };
      commitTimeline((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
      setSelectedClipId(clip.id);
      showToast(`伏線「${item.title}」を ${formatTimecode(snapped)} に配置しました`, 'success');
    }
  };

  const handleUpdateClip = (clipId: string, patch: Partial<TimelineClip>) => {
    commitTimeline((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteClip = (clipId: string) => {
    commitTimeline((prev) => {
      const nextClips = prev.clips.filter((c) => c.id !== clipId);
      return {
        ...prev,
        clips: magnetSnap ? packStoryTrackMagnetically(nextClips) : nextClips,
      };
    });
    if (selectedClipId === clipId) setSelectedClipId(null);
    showToast('タイムラインからクリップを削除しました', 'info');
  };

  const handleDuplicateClip = (clip: TimelineClip) => {
    const copy: TimelineClip = {
      ...clip,
      id: createTimelineClipId(clip.track.slice(0, 3)),
      title: `${clip.title}（複製）`,
      startSec: clip.startSec + clip.durationSec,
    };
    commitTimeline((prev) => ({
      ...prev,
      clips: [...prev.clips, copy],
    }));
    setSelectedClipId(copy.id);
    showToast('クリップを複製しました', 'success');
  };

  const handleMoveStoryOrder = (clipId: string, direction: -1 | 1) => {
    const idx = storyClipsSorted.findIndex((c) => c.id === clipId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= storyClipsSorted.length) return;
    const reordered = [...storyClipsSorted];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    let cursor = 0;
    const nextPos = new Map<string, number>();
    for (const s of reordered) {
      nextPos.set(s.id, cursor);
      cursor += s.durationSec;
    }

    commitTimeline((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.track === 'story' && nextPos.has(c.id) ? { ...c, startSec: nextPos.get(c.id)! } : c
      ),
    }));
    setPlayheadSec(nextPos.get(clipId) ?? playheadSec);
  };

  const handleToggleTrackMute = (track: TimelineTrackId) => {
    commitTimeline((prev) => ({
      ...prev,
      mutedTracks: {
        ...(prev.mutedTracks ?? {}),
        [track]: !prev.mutedTracks?.[track],
      },
    }));
  };

  const handleToggleTrackLock = (track: TimelineTrackId) => {
    commitTimeline((prev) => ({
      ...prev,
      lockedTracks: {
        ...(prev.lockedTracks ?? {}),
        [track]: !prev.lockedTracks?.[track],
      },
    }));
  };

  const handlePackStoryTrack = () => {
    commitTimeline((prev) => ({
      ...prev,
      clips: packStoryTrackMagnetically(prev.clips),
    }));
    showToast('本編シーン（T1）を隙間なく整列しました', 'success');
  };

  const handleRebuildFromManuscript = () => {
    const fresh = buildDefaultTimelineState({
      manuscript: currentManuscript,
      deskEntries,
      foreshadowings: relevantForeshadowings,
      activeSeriesName: activeSeriesGroup?.seriesKey || activeProject?.seriesName,
    });
    updateCurrentManuscript({ timeline: fresh });
    setPlayheadSec(0);
    setSelectedClipId(fresh.clips.find((c) => c.track === 'story')?.id ?? null);
    showToast('現在の原稿とデスク素材からタイムラインを再構築しました', 'success');
  };

  const handleSyncToManuscript = () => {
    const body = serializeTimelineToManuscriptBody(timeline, deskEntries);
    updateCurrentManuscript({
      previousBody: currentManuscript.body,
      body,
      timeline,
    });
    showToast('タイムラインの並び順・挿絵位置を原稿へ反映しました', 'success');
  };

  const handleProceedToPublish = () => {
    const body = serializeTimelineToManuscriptBody(timeline, deskEntries);
    const nextPublishLayout = buildNotePublishLayoutFromTimeline({
      timeline,
      manuscript: { ...currentManuscript, body },
      activeProject,
      linkedProjects,
      deskEntries,
      allEntries: entries,
    });
    updateCurrentManuscript({
      previousBody: currentManuscript.body,
      body,
      timeline,
      publishLayout: nextPublishLayout,
    });
    setTopView('publish');
    showToast('タイムライン構成を公開準備スタジオへ引き継ぎました', 'success');
  };

  const handleZoom = (delta: number) => {
    commitTimeline((prev) => ({
      ...prev,
      zoomPxPerSec: Math.max(1.8, Math.min(7.0, Number((prev.zoomPxPerSec + delta).toFixed(1)))),
    }));
  };

  // Ruler tick marks every 10s (major every 30s)
  const rulerTicks = useMemo(() => {
    const ticks: Array<{ sec: number; x: number; major: boolean }> = [];
    for (let s = 0; s <= totalSec; s += 10) {
      ticks.push({ sec: s, x: Math.round(s * zoom), major: s % 30 === 0 });
    }
    return ticks;
  }, [totalSec, zoom]);

  const activeVisualEntry = activeStage.activeVisual?.entryKey
    ? entryByKey.get(activeStage.activeVisual.entryKey)
    : undefined;
  const activeVisualSrc = resolveVisualSrc(activeVisualEntry);

  const activeAudioEntry = activeStage.activeAudio?.entryKey
    ? entryByKey.get(activeStage.activeAudio.entryKey)
    : undefined;

  const activeStoryProgress = activeStage.activeStory
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(
            ((playheadSec - activeStage.activeStory.startSec) /
              Math.max(1, activeStage.activeStory.durationSec)) *
              100
          )
        )
      )
    : 0;

  return (
    <div className="h-full w-full flex flex-col bg-[#090E1A] text-[#E6EDF7] min-h-0 overflow-hidden select-none">
      {/* Top NLE Transport & Action Toolbar */}
      <div className="px-4 py-2 border-b border-[#243045] bg-[#0F172A] flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Left: Episode context + Transport controls */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span className="text-xs font-semibold text-[#F8FAFC] whitespace-nowrap">
              タイムライン編集
            </span>
            {activeSeriesGroup && activeSeriesGroup.episodes.length > 0 && (
              <select
                value={activeProject?.id ?? ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                aria-label="タイムラインで編集する話を選択"
                className="bg-[#111827] border border-[#33435E] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1 text-xs text-[#E6EDF7] max-w-[220px] truncate"
              >
                {activeSeriesGroup.episodes.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.episodeNumber != null ? `第${ep.episodeNumber}話：` : ''}
                    {ep.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <span className="text-[#33435E] hidden sm:inline">|</span>

          {/* Playback Transport */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setPlayheadSec(0);
              }}
              title="先頭へ戻る"
              className="p-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#243045] text-[#CBD5E1]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((v) => !v)}
              title="読了プレビュー再生 / 一時停止（Space）"
              className={`px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isPlaying
                  ? 'bg-[#F59E0B] text-[#0B111E]'
                  : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E]'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? '停止' : '再生'}</span>
            </button>

            <div className="flex items-center bg-[#111827] border border-[#243045] rounded p-0.5 text-[11px]">
              {([1, 4, 10] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`px-1.5 py-0.5 rounded tabular-nums transition-colors ${
                    playbackSpeed === spd
                      ? 'bg-[#1E293B] text-[#38BDF8] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <div className="px-2.5 py-1 bg-[#090E1A] border border-[#243045] rounded font-mono text-xs tabular-nums text-[#F8FAFC]">
              <span className="text-[#38BDF8]">{formatTimecode(playheadSec)}</span>
              <span className="text-[#475569] mx-1">/</span>
              <span className="text-[#94A3B8]">{formatTimecode(totalSec)}</span>
            </div>
          </div>
        </div>

        {/* Right: Timeline Tools & Sync CTAs */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMagnetSnap((v) => !v)}
            title="本編シーン（T1）をドラッグ後に自動で隙間なく詰める"
            className={`px-2 py-1.5 rounded border text-xs flex items-center gap-1 whitespace-nowrap ${
              magnetSnap
                ? 'bg-[#0F2438] border-[#38BDF8]/60 text-[#38BDF8]'
                : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#E6EDF7]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>磁石整列</span>
          </button>

          <button
            type="button"
            onClick={handlePackStoryTrack}
            title="本編シーンを先頭から隙間なく整列"
            className="px-2 py-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#243045] text-xs text-[#CBD5E1] whitespace-nowrap"
          >
            隙間詰め
          </button>

          <div className="flex items-center bg-[#111827] border border-[#243045] rounded">
            <button
              type="button"
              onClick={() => handleZoom(-0.6)}
              title="タイムラインを縮小"
              className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[11px] font-mono text-[#94A3B8] tabular-nums">
              {Math.round((zoom / 3.4) * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoom(0.6)}
              title="タイムラインを拡大"
              className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleRebuildFromManuscript}
            title="最新の原稿・デスク素材からタイムラインを再構築"
            className="px-2.5 py-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#243045] text-xs text-[#CBD5E1] flex items-center gap-1 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>原稿から再読込</span>
          </button>

          <button
            type="button"
            onClick={handleSyncToManuscript}
            title="タイムラインのシーン順・挿絵挿入位置を原稿へ保存"
            className="px-2.5 py-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#38BDF8]/60 text-xs text-[#38BDF8] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>原稿へ反映</span>
          </button>

          <button
            type="button"
            onClick={handleProceedToPublish}
            title="タイムラインの構成をnote公開準備スタジオへ引き継ぐ"
            className="px-3 py-1.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B111E] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>公開準備へ進む</span>
          </button>
        </div>
      </div>

      {/* Upper 3-Pane NLE Deck: Media Bin | Stage Monitor | Clip Inspector */}
      <div className="h-[44%] min-h-[250px] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#243045] border-b border-[#243045] overflow-hidden shrink-0">
        {/* Pane 1: Left Media Bin (Draggable into tracks) */}
        <div className="lg:col-span-3 flex flex-col bg-[#0E1525] min-h-0 overflow-hidden">
          <div className="px-3 py-2 border-b border-[#243045] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#F8FAFC]">素材ビン</span>
            <button
              type="button"
              onClick={handleAddSceneClip}
              className="px-2 py-1 rounded bg-[#102136] hover:bg-[#163150] border border-[#38BDF8]/50 text-[11px] text-[#7DD3FC] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>新規シーン</span>
            </button>
          </div>

          <div className="px-2.5 py-1.5 border-b border-[#1E293B] flex items-center gap-1 shrink-0">
            {(
              [
                { id: 'visual', label: `挿絵 (${visualDeskEntries.length})` },
                { id: 'audio', label: `BGM (${audioDeskEntries.length})` },
                { id: 'foreshadow', label: `伏線 (${relevantForeshadowings.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBinTab(t.id)}
                className={`flex-1 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  binTab === t.id
                    ? 'bg-[#1E293B] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#E6EDF7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 min-h-0">
            <p className="text-[11px] text-[#64748B]">
              下のトラックへドラッグ、または「配置」で再生ヘッド位置（{formatTimecode(playheadSec)}）へ追加できます。
            </p>

            {binTab === 'visual' &&
              (visualDeskEntries.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-[#243045] text-xs text-[#64748B] text-center">
                  挿絵素材がありません。書斎デスクへ画像をドロップするとここに並びます。
                </div>
              ) : (
                visualDeskEntries.map((entry) => {
                  const src = resolveVisualSrc(entry);
                  return (
                    <div
                      key={entry.id}
                      draggable
                      onDragStart={(e) => {
                        setBinDrag({ kind: 'visual', entryKey: entry.key });
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => {
                        setBinDrag(null);
                        setDropPreview(null);
                      }}
                      className="p-2 rounded bg-[#111827] hover:bg-[#162033] border border-[#243045] flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
                    >
                      {src ? (
                        <img
                          src={src}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-9 object-cover rounded border border-[#243045] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-9 rounded bg-[#1E293B] flex items-center justify-center shrink-0">
                          <ImageIcon className="w-4 h-4 text-[#FDA4AF]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[#F8FAFC] truncate">
                          {entry.title}
                        </div>
                        <div className="text-[10px] font-mono text-[#64748B] truncate">
                          @{entry.key}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePlaceBinItem({ kind: 'visual', entryKey: entry.key }, playheadSec)}
                        className="px-2 py-1 rounded bg-[#2A151C] hover:bg-[#3D1A26] border border-[#F43F5E]/50 text-[11px] text-[#FDA4AF] whitespace-nowrap shrink-0"
                      >
                        配置
                      </button>
                    </div>
                  );
                })
              ))}

            {binTab === 'audio' &&
              (audioDeskEntries.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-[#243045] text-xs text-[#64748B] text-center">
                  Musicful楽曲やBGMがありません。書斎デスクで楽曲を追加するとここに並びます。
                </div>
              ) : (
                audioDeskEntries.map((entry) => (
                  <div
                    key={entry.id}
                    draggable
                    onDragStart={(e) => {
                      setBinDrag({ kind: 'audio', entryKey: entry.key });
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onDragEnd={() => {
                      setBinDrag(null);
                      setDropPreview(null);
                    }}
                    className="p-2 rounded bg-[#111827] hover:bg-[#162033] border border-[#243045] flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
                  >
                    <div className="w-9 h-9 rounded bg-[#261C0D] border border-[#F59E0B]/40 flex items-center justify-center shrink-0">
                      <Music className="w-4 h-4 text-[#FBBF24]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#F8FAFC] truncate">
                        {entry.title}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] truncate">
                        {entry.musicMood || entry.sourceService}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePlaceBinItem({ kind: 'audio', entryKey: entry.key }, playheadSec)}
                      className="px-2 py-1 rounded bg-[#261C0D] hover:bg-[#382810] border border-[#F59E0B]/50 text-[11px] text-[#FDE68A] whitespace-nowrap shrink-0"
                    >
                      配置
                    </button>
                  </div>
                ))
              ))}

            {binTab === 'foreshadow' &&
              (relevantForeshadowings.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-[#243045] text-xs text-[#64748B] text-center">
                  登録済みの「過去のふくせん」がありません。書斎デスクの構成図から追加できます。
                </div>
              ) : (
                relevantForeshadowings.map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => {
                      setBinDrag({ kind: 'foreshadow', foreshadowId: item.id });
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onDragEnd={() => {
                      setBinDrag(null);
                      setDropPreview(null);
                    }}
                    className="p-2 rounded bg-[#111827] hover:bg-[#162033] border border-[#243045] flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
                  >
                    <div className="w-9 h-9 rounded bg-[#1D1633] border border-[#A78BFA]/40 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#F8FAFC] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] truncate">
                        {item.status === 'resolved' ? '回収済' : '未回収'}
                        {item.originSeriesName ? ` · ${item.originSeriesName}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handlePlaceBinItem({ kind: 'foreshadow', foreshadowId: item.id }, playheadSec)
                      }
                      className="px-2 py-1 rounded bg-[#1D1633] hover:bg-[#2B1F4D] border border-[#A78BFA]/50 text-[11px] text-[#DDD6FE] whitespace-nowrap shrink-0"
                    >
                      配置
                    </button>
                  </div>
                ))
              ))}
          </div>
        </div>

        {/* Pane 2: Center Program / Stage Monitor */}
        <div className="lg:col-span-5 flex flex-col bg-[#080C16] min-h-0 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#243045] bg-[#0E1525] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#F8FAFC]">ステージモニター</span>
              <span className="text-[#64748B]">·</span>
              <span className="font-mono text-[#38BDF8] tabular-nums">
                {formatTimecode(playheadSec)}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#94A3B8] tabular-nums">
              <span>V1 {activeStage.activeVisual ? '表示中' : '—'}</span>
              <span>·</span>
              <span>A1 {activeStage.activeAudio ? '演出中' : '—'}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0 select-text">
            {/* Visual + Story Side-by-Side Stage */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
              {/* Active Illustration Frame */}
              <div className="sm:col-span-5 rounded border border-[#243045] bg-[#0F172A] overflow-hidden flex flex-col min-h-[136px]">
                {activeStage.activeVisual && activeVisualSrc ? (
                  <>
                    <button
                      type="button"
                      onClick={() => activeVisualEntry && setPreviewVisualEntryId(activeVisualEntry.id)}
                      className="relative flex-1 bg-[#060911] overflow-hidden group"
                      title="クリックで拡大表示"
                    >
                      <img
                        src={activeVisualSrc}
                        alt={activeStage.activeVisual.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full max-h-[140px] object-cover group-hover:opacity-90 transition-opacity"
                      />
                    </button>
                    <div className="px-2.5 py-1.5 border-t border-[#1E293B] text-[11px] text-[#FDA4AF] truncate">
                      {activeStage.activeVisual.title}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-3 text-center text-[#64748B] gap-1.5">
                    <ImageIcon className="w-5 h-5 text-[#33435E]" />
                    <span className="text-[11px]">この位置に挿絵はありません</span>
                  </div>
                )}
              </div>

              {/* Active Story Scene Preview */}
              <div className="sm:col-span-7 rounded border border-[#243045] bg-[#0F172A] p-3 flex flex-col justify-between gap-2 min-h-[136px]">
                {activeStage.activeStory ? (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#F8FAFC] truncate">
                          {activeStage.activeStory.title}
                        </span>
                        {activeStage.activeStory.cueRole && (
                          <span className="text-[11px] text-[#38BDF8] shrink-0">
                            {CUE_ROLE_LABELS[activeStage.activeStory.cueRole]}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#CBD5E1] leading-relaxed line-clamp-4 whitespace-pre-wrap">
                        {activeStage.activeStory.text || '（本文未入力。右インスペクターから編集できます）'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono tabular-nums">
                        <span>
                          {formatTimecode(activeStage.activeStory.startSec)} –{' '}
                          {formatTimecode(
                            activeStage.activeStory.startSec + activeStage.activeStory.durationSec
                          )}
                        </span>
                        <span>シーン進行 {activeStoryProgress}%</span>
                      </div>
                      <svg viewBox="0 0 100 4" className="w-full h-1 rounded overflow-hidden">
                        <rect width="100" height="4" fill="#1E293B" />
                        <rect width={activeStoryProgress} height="4" fill="#38BDF8" />
                      </svg>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#64748B]">
                    再生ヘッド位置に本編シーンがありません
                  </div>
                )}
              </div>
            </div>

            {/* Active Audio & Foreshadowing Cue Strips */}
            <div className="space-y-1.5">
              {activeStage.activeAudio && (
                <div className="px-3 py-2 rounded border border-[#F59E0B]/45 bg-[#1B150A] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Music className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                    <span className="font-medium text-[#FDE68A] truncate">
                      {activeStage.activeAudio.title}
                    </span>
                    {activeStage.activeAudio.note && (
                      <span className="text-[11px] text-[#94A3B8] truncate hidden sm:inline">
                        · {activeStage.activeAudio.note}
                      </span>
                    )}
                  </div>
                  {isSafeHttpUrl(activeAudioEntry?.externalUrl) && (
                    <a
                      href={activeAudioEntry!.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#FBBF24] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>Musicful</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              {activeStage.activeForeshadows.map((f) => (
                <div
                  key={f.id}
                  className="px-3 py-1.5 rounded border border-[#A78BFA]/45 bg-[#18122B] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                    <span className="font-medium text-[#DDD6FE] truncate">{f.title}</span>
                    {f.cueRole && (
                      <span className="text-[11px] text-[#A78BFA] shrink-0">
                        · {CUE_ROLE_LABELS[f.cueRole]}
                      </span>
                    )}
                  </div>
                  {f.note && (
                    <span className="text-[11px] text-[#94A3B8] truncate max-w-[140px]">
                      {f.note}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Pane 3: Right Clip Inspector */}
        <div className="lg:col-span-4 flex flex-col bg-[#0E1525] min-h-0 overflow-hidden select-text">
          <div className="px-3.5 py-2 border-b border-[#243045] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#F8FAFC]">
              {selectedClip ? 'クリップ設定（インスペクター）' : 'タイムライン概要'}
            </span>
            {selectedClip && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleUpdateClip(selectedClip.id, { muted: !selectedClip.muted })}
                  title={selectedClip.muted ? 'クリップを有効化' : 'クリップを一時ミュート'}
                  className="p-1 text-[#94A3B8] hover:text-[#F8FAFC]"
                >
                  {selectedClip.muted ? (
                    <EyeOff className="w-3.5 h-3.5 text-[#F59E0B]" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateClip(selectedClip)}
                  title="クリップを複製"
                  className="p-1 text-[#94A3B8] hover:text-[#38BDF8]"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteClip(selectedClip.id)}
                  title="クリップを削除"
                  className="p-1 text-[#94A3B8] hover:text-[#FCA5A5]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
            {selectedClip ? (
              <>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-8">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">タイトル / ラベル</label>
                    <input
                      type="text"
                      value={selectedClip.title}
                      onChange={(e) => handleUpdateClip(selectedClip.id, { title: e.target.value })}
                      className="w-full bg-[#090E1A] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                    />
                  </div>
                  <div className="col-span-4">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">役割</label>
                    <select
                      value={selectedClip.cueRole ?? 'development'}
                      onChange={(e) =>
                        handleUpdateClip(selectedClip.id, {
                          cueRole: e.target.value as TimelineCueRole,
                        })
                      }
                      className="w-full bg-[#090E1A] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2 py-1.5 text-xs text-[#E6EDF7]"
                    >
                      {Object.entries(CUE_ROLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Start & Duration Fine Controls */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-[#090E1A] border border-[#243045] rounded p-2">
                    <div className="text-[10px] text-[#94A3B8] mb-1">開始位置</div>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateClip(selectedClip.id, {
                            startSec: Math.max(0, selectedClip.startSec - 5),
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#111827] hover:bg-[#1E293B] text-xs text-[#CBD5E1]"
                      >
                        -5s
                      </button>
                      <span className="font-mono text-xs text-[#38BDF8] tabular-nums">
                        {formatTimecode(selectedClip.startSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateClip(selectedClip.id, {
                            startSec: selectedClip.startSec + 5,
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#111827] hover:bg-[#1E293B] text-xs text-[#CBD5E1]"
                      >
                        +5s
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#090E1A] border border-[#243045] rounded p-2">
                    <div className="text-[10px] text-[#94A3B8] mb-1">表示尺（長さ）</div>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateClip(selectedClip.id, {
                            durationSec: Math.max(10, selectedClip.durationSec - 5),
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#111827] hover:bg-[#1E293B] text-xs text-[#CBD5E1]"
                      >
                        -5s
                      </button>
                      <span className="font-mono text-xs text-[#E6EDF7] tabular-nums">
                        {selectedClip.durationSec}s
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateClip(selectedClip.id, {
                            durationSec: Math.min(360, selectedClip.durationSec + 5),
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#111827] hover:bg-[#1E293B] text-xs text-[#CBD5E1]"
                      >
                        +5s
                      </button>
                    </div>
                  </div>
                </div>

                {/* Story Reorder Buttons */}
                {selectedClip.track === 'story' && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleMoveStoryOrder(selectedClip.id, -1)}
                      className="flex-1 py-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#243045] text-xs text-[#CBD5E1] flex items-center justify-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>前のシーンと入替</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveStoryOrder(selectedClip.id, 1)}
                      className="flex-1 py-1.5 rounded bg-[#111827] hover:bg-[#1E293B] border border-[#243045] text-xs text-[#CBD5E1] flex items-center justify-center gap-1"
                    >
                      <span>後ろのシーンと入替</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Body / Lyrics / Detail Editor */}
                {(selectedClip.track === 'story' ||
                  selectedClip.track === 'audio' ||
                  selectedClip.track === 'foreshadow') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] text-[#94A3B8]">
                        {selectedClip.track === 'story'
                          ? 'シーン本文'
                          : selectedClip.track === 'audio'
                            ? '歌詞・BGM紹介テキスト'
                            : '伏線の詳細・回収内容'}
                      </label>
                      {selectedClip.track === 'story' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateClip(selectedClip.id, {
                              durationSec: estimateReadingDurationSec(selectedClip.text || ''),
                            })
                          }
                          className="text-[10px] text-[#38BDF8] hover:underline"
                        >
                          文字数から尺を再計算
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      value={selectedClip.text ?? ''}
                      onChange={(e) => handleUpdateClip(selectedClip.id, { text: e.target.value })}
                      className="w-full bg-[#090E1A] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#E6EDF7] leading-relaxed"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    {selectedClip.track === 'visual' ? '挿絵キャプション / 演出メモ' : '演出・タイミングメモ'}
                  </label>
                  <input
                    type="text"
                    value={selectedClip.note ?? ''}
                    onChange={(e) => handleUpdateClip(selectedClip.id, { note: e.target.value })}
                    placeholder="例: ここで静かにサビが入る / 視線を止める見開き"
                    className="w-full bg-[#090E1A] border border-[#243045] focus:border-[#38BDF8] focus:outline-none rounded px-2.5 py-1.5 text-xs text-[#CBD5E1]"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-3 text-xs text-[#94A3B8]">
                <p className="leading-relaxed">
                  下のタイムライン上のクリップをクリックすると、ここで本文・開始位置・表示尺・演出メモを微調整できます。
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div className="p-2.5 rounded bg-[#090E1A] border border-[#243045]">
                    <div className="text-[#64748B]">本編シーン</div>
                    <div className="text-sm font-semibold text-[#F8FAFC] mt-0.5">
                      {storyClipsSorted.length} シーン
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#090E1A] border border-[#243045]">
                    <div className="text-[#64748B]">想定読了時間</div>
                    <div className="text-sm font-semibold text-[#38BDF8] mt-0.5 font-mono">
                      {formatTimecode(
                        storyClipsSorted.reduce((acc, c) => acc + c.durationSec, 0)
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-[#64748B] space-y-1 pt-1">
                  <div>・クリップ本体を左右ドラッグ：開始タイミング移動・順序入替</div>
                  <div>・クリップ右端を左右ドラッグ：表示尺（長さ）を伸縮</div>
                  <div>・Spaceキー：読了プレビュー再生／一時停止</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lower Primary Stage: Horizontal Multi-Track NLE Timeline */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#090E1A]">
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Fixed Left Track Header Column */}
          <div className="w-[172px] shrink-0 border-r border-[#243045] bg-[#0F172A] flex flex-col">
            {/* Ruler Corner Header */}
            <div className="h-8 px-3 border-b border-[#243045] flex items-center justify-between text-[11px] text-[#94A3B8] shrink-0">
              <span className="flex items-center gap-1.5 font-medium text-[#CBD5E1]">
                <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>トラック</span>
              </span>
              <span className="font-mono text-[10px] text-[#64748B]">5s刻み</span>
            </div>

            {/* Track Labels (aligned 1:1 with each track's pixel height) */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#1E293B]">
              {TRACK_CONFIGS.map((track) => {
                const isMuted = Boolean(timeline.mutedTracks?.[track.id]);
                const isLocked = Boolean(timeline.lockedTracks?.[track.id]);
                const count = timeline.clips.filter((c) => c.track === track.id).length;
                return (
                  <div
                    key={track.id}
                    className={`px-2.5 flex flex-col justify-center gap-1 ${
                      track.height === 82
                        ? 'h-[82px]'
                        : track.height === 76
                          ? 'h-[76px]'
                          : track.height === 70
                            ? 'h-[70px]'
                            : 'h-[64px]'
                    } ${isMuted ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`font-mono text-[11px] font-bold ${track.accentText}`}>
                          {track.code}
                        </span>
                        <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                          {track.label}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                        {count}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] text-[#64748B] truncate">{track.sublabel}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleTrackMute(track.id)}
                          title={isMuted ? 'トラックを表示・有効化' : 'トラックをミュート'}
                          className={`p-1 rounded border text-[10px] ${
                            isMuted
                              ? 'bg-[#2A1215] border-[#DC2626]/60 text-[#FCA5A5]'
                              : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#F8FAFC]'
                          }`}
                        >
                          {isMuted ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleTrackLock(track.id)}
                          title={isLocked ? 'ロック解除' : 'トラックをロック'}
                          className={`p-1 rounded border text-[10px] ${
                            isLocked
                              ? 'bg-[#261C0D] border-[#F59E0B]/60 text-[#FBBF24]'
                              : 'bg-[#111827] border-[#243045] text-[#94A3B8] hover:text-[#F8FAFC]'
                          }`}
                        >
                          {isLocked ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Horizontally Scrollable Multi-Track Canvas */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-x-auto overflow-y-auto min-w-0 bg-[#090E1A]"
          >
            {/* Interactive Time Ruler */}
            <div
              ref={rulerRef}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const scrollLeft = scrollContainerRef.current?.scrollLeft ?? 0;
                const relX = e.clientX - rect.left + scrollLeft;
                const clickedSec = Math.max(0, Math.min(totalSec, Math.round(relX / zoom)));
                setPlayheadSec(clickedSec);
                setPointerOp({ kind: 'scrub', rectLeft: rect.left - scrollLeft });
              }}
              className="h-8 border-b border-[#243045] bg-[#0D1424] cursor-ew-resize sticky top-0 z-20"
            >
              <svg width={canvasWidth} height={32} className="block">
                {rulerTicks.map((t) => (
                  <g key={t.sec}>
                    <line
                      x1={t.x}
                      x2={t.x}
                      y1={t.major ? 14 : 23}
                      y2={32}
                      stroke={t.major ? '#475569' : '#1E293B'}
                      strokeWidth={1}
                    />
                    {t.major && (
                      <text
                        x={t.x + 4}
                        y={12}
                        fill="#94A3B8"
                        fontSize={10}
                        fontFamily="monospace"
                      >
                        {formatTimecode(t.sec)}
                      </text>
                    )}
                  </g>
                ))}
                {/* Playhead Handle Triangle */}
                <polygon
                  points={`${playheadX - 6},2 ${playheadX + 6},2 ${playheadX + 6},12 ${playheadX},20 ${playheadX - 6},12`}
                  fill="#38BDF8"
                />
                <line x1={playheadX} x2={playheadX} y1={18} y2={32} stroke="#38BDF8" strokeWidth={2} />
              </svg>
            </div>

            {/* 4 Horizontal Track Lanes */}
            <div className="divide-y divide-[#1E293B]">
              {TRACK_CONFIGS.map((track) => {
                const isMuted = Boolean(timeline.mutedTracks?.[track.id]);
                const isLocked = Boolean(timeline.lockedTracks?.[track.id]);
                const trackClips = timeline.clips.filter((c) => c.track === track.id);
                const canAcceptDrop =
                  !isLocked &&
                  binDrag !== null &&
                  ((binDrag.kind === 'visual' && track.id === 'visual') ||
                    (binDrag.kind === 'audio' && track.id === 'audio') ||
                    (binDrag.kind === 'foreshadow' && track.id === 'foreshadow'));

                const calcSecFromDrag = (e: React.DragEvent<HTMLDivElement>) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relX = e.clientX - rect.left;
                  return snapSeconds(Math.max(0, relX / zoom), 5);
                };

                return (
                  <div
                    key={track.id}
                    onDragOver={(e) => {
                      if (!canAcceptDrop) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setDropPreview({ track: track.id, sec: calcSecFromDrag(e) });
                    }}
                    onDragLeave={() => {
                      if (dropPreview?.track === track.id) setDropPreview(null);
                    }}
                    onDrop={(e) => {
                      if (!canAcceptDrop || !binDrag) return;
                      e.preventDefault();
                      const sec = calcSecFromDrag(e);
                      handlePlaceBinItem(binDrag, sec);
                      setBinDrag(null);
                      setDropPreview(null);
                    }}
                    className={`relative ${
                      canAcceptDrop ? 'bg-[#0F1C2E]/50' : ''
                    } ${isMuted ? 'opacity-45' : ''}`}
                  >
                    <svg width={canvasWidth} height={track.height} className="block">
                      {/* Background vertical time grid lines */}
                      {rulerTicks.map((t) => (
                        <line
                          key={t.sec}
                          x1={t.x}
                          x2={t.x}
                          y1={0}
                          y2={track.height}
                          stroke={t.major ? '#172235' : '#0F172A'}
                          strokeWidth={1}
                        />
                      ))}

                      {/* Rendered Clips inside crisp 1:1 foreignObject frames */}
                      {trackClips.map((clip) => {
                        const x = Math.round(clip.startSec * zoom);
                        const w = Math.max(54, Math.round(clip.durationSec * zoom));
                        const isSelected = clip.id === selectedClipId;
                        const entry = clip.entryKey ? entryByKey.get(clip.entryKey) : undefined;
                        const thumb = clip.track === 'visual' ? resolveVisualSrc(entry) : undefined;
                        const charCount = clip.text ? clip.text.replace(/\s+/g, '').length : 0;

                        return (
                          <foreignObject
                            key={clip.id}
                            x={x}
                            y={6}
                            width={w}
                            height={track.height - 12}
                          >
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setSelectedClipId(clip.id);
                                if (isLocked) return;
                                setPointerOp({
                                  kind: 'move',
                                  clipId: clip.id,
                                  track: clip.track,
                                  startClientX: e.clientX,
                                  originStartSec: clip.startSec,
                                });
                              }}
                              className={`relative h-full w-full rounded border overflow-hidden flex items-stretch transition-colors ${
                                isLocked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                              } ${isSelected ? track.clipSelectedBg : track.clipBg} ${
                                isSelected
                                  ? 'border-[#F8FAFC] ring-1 ring-[#38BDF8]/70'
                                  : track.clipBorder
                              } ${clip.muted ? 'opacity-45' : ''}`}
                            >
                              {/* Visual Clip Thumbnail Strip */}
                              {clip.track === 'visual' && thumb && w > 80 && (
                                <img
                                  src={thumb}
                                  alt={clip.title}
                                  referrerPolicy="no-referrer"
                                  draggable={false}
                                  className="w-12 h-full object-cover border-r border-[#F43F5E]/30 shrink-0 pointer-events-none"
                                />
                              )}

                              {/* Clip Main Content */}
                              <div className="flex-1 min-w-0 px-2 py-1 flex flex-col justify-between overflow-hidden pointer-events-none">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-semibold text-[#F8FAFC] truncate">
                                    {clip.title}
                                  </span>
                                  {clip.cueRole && w > 110 && (
                                    <span className={`text-[10px] shrink-0 ${track.accentText}`}>
                                      {CUE_ROLE_LABELS[clip.cueRole]}
                                    </span>
                                  )}
                                </div>

                                {clip.track === 'audio' ? (
                                  <svg
                                    viewBox="0 0 240 20"
                                    preserveAspectRatio="none"
                                    className="w-full h-4 opacity-75"
                                  >
                                    {WAVEFORM_BARS.map((h, idx) => (
                                      <rect
                                        key={idx}
                                        x={idx * 10 + 1}
                                        y={Math.max(1, 20 - Math.round(h / 2))}
                                        width={6}
                                        height={Math.round(h / 2)}
                                        rx={1}
                                        fill="#F59E0B"
                                      />
                                    ))}
                                  </svg>
                                ) : (
                                  <div className="flex items-center justify-between gap-1 text-[10px] text-[#94A3B8] font-mono tabular-nums">
                                    <span className="truncate">
                                      {clip.track === 'story' && charCount > 0
                                        ? `${charCount}字`
                                        : clip.note || formatTimecode(clip.startSec)}
                                    </span>
                                    <span className="shrink-0">{clip.durationSec}s</span>
                                  </div>
                                )}
                              </div>

                              {/* Right-Edge Duration Resize Handle */}
                              {!isLocked && (
                                <div
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    setSelectedClipId(clip.id);
                                    setPointerOp({
                                      kind: 'resize',
                                      clipId: clip.id,
                                      track: clip.track,
                                      startClientX: e.clientX,
                                      originDurationSec: clip.durationSec,
                                    });
                                  }}
                                  title="左右にドラッグして長さを調整"
                                  className="w-2.5 h-full cursor-ew-resize hover:bg-[#38BDF8]/40 flex items-center justify-center shrink-0"
                                >
                                  <span className="w-0.5 h-5 bg-[#94A3B8]/60 rounded" />
                                </div>
                              )}
                            </div>
                          </foreignObject>
                        );
                      })}

                      {/* Bin Drop Target Preview Indicator */}
                      {dropPreview && dropPreview.track === track.id && (
                        <g>
                          <line
                            x1={Math.round(dropPreview.sec * zoom)}
                            x2={Math.round(dropPreview.sec * zoom)}
                            y1={0}
                            y2={track.height}
                            stroke={track.gridAccent}
                            strokeWidth={2}
                            strokeDasharray="4 3"
                          />
                          <text
                            x={Math.round(dropPreview.sec * zoom) + 6}
                            y={18}
                            fill={track.gridAccent}
                            fontSize={10}
                            fontFamily="monospace"
                          >
                            {formatTimecode(dropPreview.sec)} に配置
                          </text>
                        </g>
                      )}

                      {/* Continuous Vertical Playhead Line */}
                      <line
                        x1={playheadX}
                        x2={playheadX}
                        y1={0}
                        y2={track.height}
                        stroke="#38BDF8"
                        strokeWidth={1.5}
                        className="pointer-events-none"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
