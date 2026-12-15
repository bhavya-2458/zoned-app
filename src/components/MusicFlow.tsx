import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ListPlus, Maximize2, Minimize2, Play, RefreshCw } from 'lucide-react';
import type { FlowBgStyle, LyricLine, LyricsStyle, Track, WishlistItem } from '../types';
import {
  HeartIcon,
  LyricsNoteIcon,
  PauseIcon,
  PlayIcon,
  RepeatIcon,
  ShuffleIcon,
  StarIcon,
} from './Icons';
import { KineticLyrics } from './KineticLyrics';
import {
  fisherYatesShuffle,
  isLatinScriptOnly,
  parseLrc,
  resolveEffectiveOffset,
} from '../utils/lyricsEngine';
import {
  CJK_OFFLINE_ROMANIZE_CAPTION,
  hasCjkOrJapaneseScript,
} from '../utils/indicRomanizer';
import {
  hasJapaneseScript,
  romanizeLyricsSmart,
} from '../services/romanizeLyricsAdapter';
import {
  fetchDriveTextFile,
  getPersistedLyricsEntry,
  isLyricsNotFoundInSession,
  markLyricsNotFoundInSession,
  prefetchDriveMediaBlobUrl,
  safeFetchApiJson,
  savePersistedLyricsEntry,
} from '../services/dataProvider';
import {
  TRANSLATE_TARGET_LANGUAGES,
  translateLyricsAdapter,
  type TranslateTargetLanguage,
} from '../services/translateLyricsAdapter';
import { useLyricClock } from '../hooks/useLyricClock';
import { extractCoverPalette, toneMapPaletteForMode, type CoverPalette } from '../utils/colorPalette';

const FLOW_CHUNK_SIZE = 20;

/**
 * O(count) lazy random chunk picker — avoids sorting/shuffling the entire 800+ track library on Flow launch.
 */
function pickLazyFlowChunk(
  pool: Track[],
  excludeIds: Set<string>,
  count = FLOW_CHUNK_SIZE,
  avoidFirstId?: string | null
): Track[] {
  const eligible: Track[] = [];
  for (let i = 0; i < pool.length; i++) {
    const t = pool[i];
    if (!excludeIds.has(t.id)) {
      eligible.push(t);
    }
  }
  const take = Math.min(count, eligible.length);
  const out: Track[] = [];
  for (let i = 0; i < take; i++) {
    const randOffset = Math.floor(Math.random() * (eligible.length - i));
    const pickIdx = i + randOffset;
    const picked = eligible[pickIdx];
    eligible[pickIdx] = eligible[i];
    eligible[i] = picked;
    out.push(picked);
  }
  if (avoidFirstId && out.length > 1 && out[0].id === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (out.length - 1));
    const tmp = out[0];
    out[0] = out[swapIdx];
    out[swapIdx] = tmp;
  }
  return out;
}

export interface FlowHandoffPayload {
  track: Track;
  startAtSec: number;
  token: number;
}

interface MusicFlowProps {
  tracks: Track[];
  audioRef: React.RefObject<HTMLAudioElement | null>;
  flowSessionTrack: Track | null;
  flowSessionTime: number;
  flowIsPlaying: boolean;
  flowDuration: number;
  flowRepeatOne: boolean;
  flowAdvanceTick: number;
  flowHandoff: FlowHandoffPayload | null;
  onConsumeFlowHandoff: () => void;
  onToggleFlowRepeatOne: () => void;
  onPlayFlowTrack: (
    track: Track,
    options?: { startAtSec?: number; reuseIfSame?: boolean; autoPlay?: boolean }
  ) => void;
  onToggleFlowPlay: () => void;
  onSeekFlowAndPlay: (sec: number) => void;
  onSeekFlow: (sec: number) => void;
  lyricsStyle: LyricsStyle;
  flowBg: FlowBgStyle;
  flowMode: 'offline' | 'online';
  onSetFlowMode: (mode: 'offline' | 'online') => void;
  persistedOfflineDeckIds: string[];
  onPersistOfflineDeckIds: (ids: string[]) => void;
  persistedTrackId: string | null;
  onPersistTrackId: (id: string | null) => void;
  inlineLyricsOpen: boolean;
  onSetInlineLyricsOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  romanizeEnabledMap: Record<string, boolean>;
  onSetRomanizeActive: (trackKey: string, active: boolean) => void;
  likedKeys: Set<string>;
  wishlist: WishlistItem[];
  personalMusicTaste: string[];
  customLyrics: Record<string, string>;
  romanizedLyricsMap: Record<string, string[]>;
  trackOffsets: Record<string, number>;
  globalLyricsOffset: number;
  autoFindLyrics: boolean;
  motionLoopUrls: Record<string, string>;
  onEnsureDriveCover?: (track: Track) => void;
  onEnsureMotionLoop: (trackKey: string) => void;
  onPromoteToMainPlayer: (track: Track, timeSec: number, openNowPlaying?: boolean) => void;
  onSaveRomanizedLines: (trackKey: string, lines: string[]) => void;
  onCycleFlowBg: () => void; // Must NEVER emit a toast!
  onToggleLike: (track: Track) => void;
  onToggleWishlist: (track: Track) => void;
  onSaveLyricsRaw: (trackKey: string, raw: string) => void;
  onSetTrackOffset: (trackKey: string, offsetSec: number) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  isFullscreen: boolean;
  onSetFullscreen: (open: boolean) => void;
  onMinimizeFlow: () => void;
  pinnedTrack?: Track | null;
  lightMode?: boolean;
  onToast?: (msg: string) => void;
}

function getFlowBgLabel(bg: FlowBgStyle, lightMode: boolean): string {
  switch (bg) {
    case 'art':
      return 'Art Blur';
    case 'dynamic':
      return 'Dynamic';
    case 'pinned':
      return 'Pinned';
    case 'burgundy':
      return lightMode ? 'Blush' : 'Burgundy';
    case 'matte':
      return 'Matte Dark';
    case 'amoled':
      return 'AMOLED';
    case 'motion':
      return 'Motion';
  }
}

export const MusicFlow: React.FC<MusicFlowProps> = ({
  tracks,
  audioRef,
  flowSessionTrack,
  flowSessionTime,
  flowIsPlaying,
  flowDuration,
  flowRepeatOne,
  flowAdvanceTick,
  flowHandoff,
  onConsumeFlowHandoff,
  onToggleFlowRepeatOne,
  onPlayFlowTrack,
  onToggleFlowPlay,
  onSeekFlowAndPlay,
  onSeekFlow,
  lyricsStyle,
  flowBg,
  flowMode,
  onSetFlowMode,
  persistedOfflineDeckIds,
  onPersistOfflineDeckIds,
  persistedTrackId,
  onPersistTrackId,
  inlineLyricsOpen,
  onSetInlineLyricsOpen,
  romanizeEnabledMap,
  onSetRomanizeActive,
  likedKeys,
  wishlist,
  personalMusicTaste,
  customLyrics,
  romanizedLyricsMap,
  trackOffsets,
  globalLyricsOffset,
  autoFindLyrics,
  motionLoopUrls,
  onEnsureDriveCover,
  onEnsureMotionLoop,
  onPromoteToMainPlayer,
  onSaveRomanizedLines,
  onCycleFlowBg,
  onToggleLike,
  onToggleWishlist,
  onSaveLyricsRaw,
  onSetTrackOffset,
  onOpenAddToPlaylist,
  isFullscreen,
  onSetFullscreen,
  onMinimizeFlow,
  pinnedTrack = null,
  lightMode = false,
  onToast,
}) => {
  const [onlineTracks, setOnlineTracks] = useState<Track[]>([]);
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  // Lazy O(20) offline deck initialization — renders immediately (<20ms) without sorting full library
  const [offlineDeck, setOfflineDeck] = useState<Track[]>(() => {
    const byId = new Map(tracks.map((t) => [t.id, t]));
    if (flowHandoff && !flowHandoff.track.isOnlinePreview) {
      const lead = byId.get(flowHandoff.track.id) || flowHandoff.track;
      const tail = pickLazyFlowChunk(tracks, new Set([lead.id]), FLOW_CHUNK_SIZE - 1);
      return [lead, ...tail];
    }
    if (persistedOfflineDeckIds.length > 0) {
      const restored: Track[] = [];
      for (const id of persistedOfflineDeckIds) {
        const hit = byId.get(id);
        if (hit) restored.push(hit);
      }
      if (restored.length > 0) {
        return restored;
      }
    }
    return pickLazyFlowChunk(tracks, new Set(), FLOW_CHUNK_SIZE);
  });

  // Track active card index cleanly for our strictly 3-card virtualized deck
  const [activeIndex, setActiveIndex] = useState<number>(() => {
    if (flowHandoff && !flowHandoff.track.isOnlinePreview) return 0;
    const targetId = flowSessionTrack?.id || persistedTrackId;
    if (targetId && persistedOfflineDeckIds.length > 0) {
      const byId = new Map(tracks.map((t) => [t.id, t]));
      const restored = persistedOfflineDeckIds
        .map((id) => byId.get(id))
        .filter((t): t is Track => Boolean(t));
      const idx = restored.findIndex((t) => t.id === targetId);
      if (idx >= 0) return idx;
    }
    return 0;
  });

  // Real extracted 3-color matte palettes for Bg: Dynamic & Bg: Pinned
  const [dynamicPalettes, setDynamicPalettes] = useState<Record<string, CoverPalette>>({});
  const [pinnedPalette, setPinnedPalette] = useState<CoverPalette | null>(null);

  const activeFeed = flowMode === 'offline' ? offlineDeck : onlineTracks;
  const clampedActiveIndex =
    activeFeed.length > 0 ? Math.max(0, Math.min(activeIndex, activeFeed.length - 1)) : 0;
  const flowTrack = activeFeed[clampedActiveIndex] || null;

  // Flow Lyrics State (loaded independently for flowTrack)
  const [flowLyrics, setFlowLyrics] = useState<LyricLine[]>([]);
  const [flowLyricsSynced, setFlowLyricsSynced] = useState(false);
  const [transformedMode, setTransformedMode] = useState<'original' | 'romanize' | 'translate'>(() => {
    const initial = flowSessionTrack || offlineDeck[0];
    if (initial && romanizeEnabledMap[initial.key] && romanizedLyricsMap[initial.key]?.length) {
      return 'romanize';
    }
    return 'original';
  });
  const [transformedLines, setTransformedLines] = useState<string[] | null>(() => {
    const initial = flowSessionTrack || offlineDeck[0];
    if (initial && romanizeEnabledMap[initial.key] && romanizedLyricsMap[initial.key]?.length) {
      return romanizedLyricsMap[initial.key];
    }
    return null;
  });
  const [transformBusy, setTransformBusy] = useState<'romanize' | 'translate' | null>(null);
  const [romanizeUsedFallback, setRomanizeUsedFallback] = useState(false);
  const [translateLang, setTranslateLang] = useState<TranslateTargetLanguage>('English');
  const [syncBusy, setSyncBusy] = useState(false);

  // Lag-free scrub state: decouples 60fps pointer drag from audio.currentTime (commits ONCE on pointerUp)
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const scrubbingRef = useRef(false);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);

  // Virtualized 3-card swipe physics state
  const [swipeDy, setSwipeDy] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lockedVertical: boolean;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const wheelLockUntilRef = useRef(0);

  // Single brief dead-center play/pause flash + double-tap heart/star burst
  const [tapBurst, setTapBurst] = useState<{
    x: number;
    y: number;
    kind: 'heart' | 'star';
    id: number;
  } | null>(null);
  const [playFlash, setPlayFlash] = useState<'play' | 'pause' | null>(null);

  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const playFlashTimerRef = useRef<number | null>(null);
  const lastStartedSigRef = useRef<string>('');
  const lastAdvanceTickRef = useRef<number>(flowAdvanceTick);
  const consumedHandoffTokenRef = useRef<number | null>(null);

  const wishlistedIds = useMemo(() => new Set(wishlist.map((w) => w.id)), [wishlist]);

  const isFlowSessionMatched = Boolean(
    flowTrack &&
      flowSessionTrack &&
      (flowSessionTrack.id === flowTrack.id || flowSessionTrack.key === flowTrack.key)
  );
  const activeFlowPlaying = isFlowSessionMatched && flowIsPlaying;
  const activeFlowTime = isFlowSessionMatched ? flowSessionTime : 0;
  const activeFlowDuration = isFlowSessionMatched
    ? flowDuration || flowTrack?.duration || 0
    : flowTrack?.duration || 0;

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (playFlashTimerRef.current) window.clearTimeout(playFlashTimerRef.current);
    };
  }, []);

  // Persist offline deck IDs so leaving Flow and returning keeps the exact feed order
  useEffect(() => {
    if (offlineDeck.length > 0) {
      onPersistOfflineDeckIds(offlineDeck.map((t) => t.id));
    }
  }, [offlineDeck, onPersistOfflineDeckIds]);

  // Keep offlineDeck metadata fresh (e.g. when IndexedDB covers finish hydrating) without re-shuffling
  useEffect(() => {
    setOfflineDeck((prev) => {
      const byId = new Map(tracks.map((t) => [t.id, t]));
      if (prev.length === 0) {
        return pickLazyFlowChunk(tracks, new Set(), FLOW_CHUNK_SIZE);
      }
      const updated = prev
        .map((t) => byId.get(t.id))
        .filter((t): t is Track => Boolean(t));
      if (updated.length === 0 && tracks.length > 0) {
        return pickLazyFlowChunk(tracks, new Set(), FLOW_CHUNK_SIZE);
      }
      return updated;
    });
  }, [tracks]);

  // Lazily append next 20-track chunk as user approaches the end of the loaded offline deck
  useEffect(() => {
    if (flowMode !== 'offline') return;
    if (offlineDeck.length === 0 || offlineDeck.length >= tracks.length) return;
    if (clampedActiveIndex < offlineDeck.length - 5) return;

    const existingIds = new Set(offlineDeck.map((t) => t.id));
    const nextChunk = pickLazyFlowChunk(tracks, existingIds, FLOW_CHUNK_SIZE);
    if (nextChunk.length > 0) {
      setOfflineDeck((prev) => [...prev, ...nextChunk]);
    }
  }, [flowMode, clampedActiveIndex, offlineDeck, tracks]);

  // Handle explicit "Play in Flow" handoff from Main Player (ONLY when user tapped Play in Flow!)
  useEffect(() => {
    if (!flowHandoff || consumedHandoffTokenRef.current === flowHandoff.token) return;
    consumedHandoffTokenRef.current = flowHandoff.token;

    const target = flowHandoff.track;
    const startAt = Math.max(0, flowHandoff.startAtSec || 0);
    if (flowMode !== 'offline') {
      onSetFlowMode('offline');
    }

    setOfflineDeck((prev) => {
      const existingIdx = prev.findIndex((t) => t.id === target.id || t.key === target.key);
      if (existingIdx === 0) return prev;
      const filtered = prev.filter((t) => t.id !== target.id && t.key !== target.key);
      const base =
        filtered.length >= FLOW_CHUNK_SIZE - 1
          ? filtered
          : [...filtered, ...pickLazyFlowChunk(tracks, new Set([target.id, ...filtered.map((f) => f.id)]), FLOW_CHUNK_SIZE - 1 - filtered.length)];
      return [target, ...base];
    });
    setActiveIndex(0);
    onPersistTrackId(target.id);
    lastStartedSigRef.current = `offline:0:${target.id}:${flowHandoff.token}`;
    onPlayFlowTrack(target, { startAtSec: startAt, reuseIfSame: true, autoPlay: true });
    onConsumeFlowHandoff();
  }, [
    flowHandoff,
    flowMode,
    onConsumeFlowHandoff,
    onPersistTrackId,
    onPlayFlowTrack,
    onSetFlowMode,
    tracks,
  ]);

  // Trigger Flow audio asynchronously after mount or card change so UI mounts in <200ms without blocking!
  useEffect(() => {
    if (!flowTrack) return;
    if (flowHandoff && consumedHandoffTokenRef.current !== flowHandoff.token) return;

    const sig = `${flowMode}:${clampedActiveIndex}:${flowTrack.id}:${shuffleSeed}`;
    if (lastStartedSigRef.current === sig) return;
    lastStartedSigRef.current = sig;

    onPersistTrackId(flowTrack.id);
    const cachedRom = romanizedLyricsMap[flowTrack.key];
    if (romanizeEnabledMap[flowTrack.key] && cachedRom?.length) {
      setTransformedMode('romanize');
      setTransformedLines(cachedRom);
    } else {
      setTransformedMode('original');
      setTransformedLines(null);
    }

    // Resume exact Flow timestamp if returning to the preserved Flow session track
    const resumeSec =
      flowSessionTrack &&
      (flowSessionTrack.id === flowTrack.id || flowSessionTrack.key === flowTrack.key)
        ? Math.max(0, flowSessionTime || 0)
        : 0;

    const timer = window.setTimeout(() => {
      onPlayFlowTrack(flowTrack, {
        startAtSec: resumeSec,
        reuseIfSame: true,
        autoPlay: true,
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [
    flowTrack?.id,
    flowTrack?.key,
    flowMode,
    clampedActiveIndex,
    shuffleSeed,
    flowHandoff,
    flowSessionTrack?.id,
    flowSessionTrack?.key,
    flowSessionTime,
    onPersistTrackId,
    onPlayFlowTrack,
    romanizeEnabledMap,
    romanizedLyricsMap,
  ]);

  // Auto-advance to next Flow card when Flow audio finishes (if Repeat One is OFF)
  useEffect(() => {
    if (flowAdvanceTick === lastAdvanceTickRef.current) return;
    lastAdvanceTickRef.current = flowAdvanceTick;
    if (activeFeed.length <= 1) return;
    setActiveIndex((prev) => (prev + 1 < activeFeed.length ? prev + 1 : 0));
  }, [flowAdvanceTick, activeFeed.length]);

  // Ensure optional per-track Motion Loop video is loaded from IndexedDB for current Flow track
  useEffect(() => {
    if (flowTrack && !flowTrack.isOnlinePreview) {
      onEnsureMotionLoop(flowTrack.key);
    }
  }, [flowTrack?.key, flowTrack?.isOnlinePreview, onEnsureMotionLoop]);

  // Seed Online Flow from user's personal taste via legal Apple iTunes 30s previews
  useEffect(() => {
    if (flowMode !== 'online') return;
    let cancelled = false;
    const loadOnline = async () => {
      setLoadingOnline(true);
      const seedQuery =
        personalMusicTaste.length > 0
          ? personalMusicTaste[shuffleSeed % personalMusicTaste.length]
          : 'indie chill bollywood anime';
      try {
        const data = await safeFetchApiJson<{ results?: any[] }>(
          `/api/itunes/search?q=${encodeURIComponent(seedQuery)}&limit=18`
        );
        if (cancelled) return;
        const mapped: Track[] = (data?.results || [])
          .filter((r: any) => r.previewUrl)
          .map((r: any) => ({
            id: `online-${r.id}`,
            key: `online/${r.id}`,
            title: r.title,
            artist: r.artist,
            artists: [r.artist],
            album: r.album || 'Online Preview',
            genre: r.genre || 'Discover',
            folder: 'Online Flow',
            duration: 30,
            cover: r.cover || '/api/mix_cover/mood/late_night?title=Online%20Flow&sub=PREVIEW',
            previewUrl: r.previewUrl,
            streamUrl: r.previewUrl,
            isOnlinePreview: true,
            moods: ['upbeat'],
            source: 'apple',
          }));
        setOnlineTracks(mapped.length > 1 ? fisherYatesShuffle(mapped) : mapped);
        setActiveIndex(0);
      } catch {
        setOnlineTracks([]);
      } finally {
        if (!cancelled) setLoadingOnline(false);
      }
    };
    loadOnline();
    return () => {
      cancelled = true;
    };
  }, [flowMode, shuffleSeed, personalMusicTaste]);

  // Safe Automatic Online Lyrics Loader for Flow:
  // User override -> IndexedDB cache -> Embedded/Sidecar synced (NEVER overwrite synced!) -> Background LRCLIB fetch for missing/plain
  const savedCustomRaw = flowTrack ? customLyrics[flowTrack.key] : undefined;
  useEffect(() => {
    if (!flowTrack) {
      setFlowLyrics([]);
      setFlowLyricsSynced(false);
      return;
    }
    let cancelled = false;

    const loadFlowLyrics = async () => {
      // 1. Explicit user override always wins
      if (savedCustomRaw) {
        const parsed = parseLrc(savedCustomRaw);
        if (!cancelled) {
          setFlowLyrics(parsed.lines);
          setFlowLyricsSynced(parsed.synced);
        }
        return;
      }

      // 2. IndexedDB persisted lyrics (override or previously auto-fetched)
      const persisted = await getPersistedLyricsEntry(flowTrack.key).catch(() => null);
      if (cancelled) return;
      if (persisted?.raw && (persisted.isOverride || persisted.synced)) {
        const parsed = parseLrc(persisted.raw);
        setFlowLyrics(parsed.lines);
        setFlowLyricsSynced(parsed.synced);
        return;
      }

      // 3. Embedded file lyrics or Drive sidecar .lrc
      let baseRaw = flowTrack.lyricsRaw || '';
      if (!baseRaw && flowTrack.lrcDriveFileId) {
        try {
          const text = await fetchDriveTextFile(flowTrack.lrcDriveFileId);
          if (cancelled) return;
          if (text?.trim()) baseRaw = text;
        } catch {
          // fall through to LRCLIB
        }
      }

      const baseParsed = baseRaw ? parseLrc(baseRaw) : null;
      if (baseParsed && baseParsed.lines.length > 0) {
        setFlowLyrics(baseParsed.lines);
        setFlowLyricsSynced(baseParsed.synced);
        // NEVER blindly overwrite valid synced embedded/sidecar lyrics!
        if (baseParsed.synced) return;
      } else if (persisted?.raw) {
        const parsed = parseLrc(persisted.raw);
        setFlowLyrics(parsed.lines);
        setFlowLyricsSynced(parsed.synced);
      } else {
        setFlowLyrics([]);
        setFlowLyricsSynced(false);
      }

      // 4. Safe background LRCLIB autofind when missing OR only plain unsynced text
      if (
        autoFindLyrics &&
        !flowTrack.isOnlinePreview &&
        !isLyricsNotFoundInSession(flowTrack.key)
      ) {
        try {
          const data = await safeFetchApiJson<{ ok?: boolean; synced?: boolean; raw?: string }>(
            `/api/lyrics/autofind?title=${encodeURIComponent(flowTrack.title)}&artist=${encodeURIComponent(
              flowTrack.artist
            )}&duration=${Math.round(flowTrack.duration || 0)}`
          );
          if (cancelled) return;
          if (data?.raw) {
            const onlineParsed = parseLrc(data.raw);
            // Upgrade if we had no lyrics, or if online returned synced lyrics to replace plain unsynced text
            if (!baseParsed || onlineParsed.synced) {
              setFlowLyrics(onlineParsed.lines);
              setFlowLyricsSynced(onlineParsed.synced);
              savePersistedLyricsEntry(flowTrack.key, {
                raw: data.raw,
                synced: onlineParsed.synced,
                isOverride: false,
              }).catch(() => {});
              return;
            }
          }
          markLyricsNotFoundInSession(flowTrack.key);
        } catch {
          // keep whatever plain lyrics or empty state we already set
        }
      }
    };

    void loadFlowLyrics();
    return () => {
      cancelled = true;
    };
  }, [
    flowTrack?.id,
    flowTrack?.key,
    flowTrack?.lyricsRaw,
    flowTrack?.lrcDriveFileId,
    flowTrack?.title,
    flowTrack?.artist,
    flowTrack?.duration,
    flowTrack?.isOnlinePreview,
    savedCustomRaw,
    autoFindLyrics,
  ]);

  // Defer adjacent slide preloading (Drive cover + audio blob) until 450ms after initial render so tab open is <200ms
  useEffect(() => {
    if (!activeFeed.length || !flowTrack) return;
    if (flowTrack.driveFileId && !flowTrack.hasOfficialCover) {
      onEnsureDriveCover?.(flowTrack);
    }
    const next = activeFeed[clampedActiveIndex + 1];
    if (!next) return;
    const timer = window.setTimeout(() => {
      if (next.driveFileId && !next.hasOfficialCover) {
        onEnsureDriveCover?.(next);
      }
      if (next.driveFileId) {
        prefetchDriveMediaBlobUrl(next.driveFileId);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [activeFeed, clampedActiveIndex, flowTrack, onEnsureDriveCover]);

  // Extract real 3-color matte gradient palette for current & next track when Bg: Dynamic is active
  useEffect(() => {
    if (flowBg !== 'dynamic' || !activeFeed.length) return;
    let cancelled = false;
    const candidates = [activeFeed[clampedActiveIndex], activeFeed[clampedActiveIndex + 1]].filter(
      Boolean
    );
    candidates.forEach((t) => {
      if (dynamicPalettes[t.id]) return;
      extractCoverPalette(t.cover, t.key).then((palette) => {
        if (!cancelled) {
          setDynamicPalettes((prev) => (prev[t.id] ? prev : { ...prev, [t.id]: palette }));
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [flowBg, activeFeed, clampedActiveIndex, dynamicPalettes]);

  // Extract matte palette from Pinned Track when Bg: Pinned is active
  useEffect(() => {
    if (flowBg !== 'pinned' || !pinnedTrack) return;
    let cancelled = false;
    extractCoverPalette(pinnedTrack.cover, pinnedTrack.key).then((palette) => {
      if (!cancelled) setPinnedPalette(palette);
    });
    return () => {
      cancelled = true;
    };
  }, [flowBg, pinnedTrack?.id, pinnedTrack?.cover, pinnedTrack?.key]);

  // Keyboard ArrowUp / ArrowDown navigation on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowDown' && clampedActiveIndex + 1 < activeFeed.length) {
        e.preventDefault();
        setActiveIndex((i) => Math.min(activeFeed.length - 1, i + 1));
      } else if (e.key === 'ArrowUp' && clampedActiveIndex > 0) {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clampedActiveIndex, activeFeed.length]);

  const effectiveOffset = useMemo(
    () => resolveEffectiveOffset(globalLyricsOffset, trackOffsets, flowTrack?.key),
    [globalLyricsOffset, trackOffsets, flowTrack?.key]
  );

  // Zero-lag rAF clock reading global audioRef.current.currentTime directly, updating React ONLY on line/word changes
  const activeTransformedForClock = transformedMode !== 'original' ? transformedLines : null;
  const lyricClock = useLyricClock({
    audioRef,
    isPlaying: activeFlowPlaying,
    fallbackTime: activeFlowTime,
    overrideTimeSec: scrubTime,
    lines: flowLyrics,
    transformedLines: activeTransformedForClock,
    offsetSec: effectiveOffset,
    synced: flowLyricsSynced,
    kineticEnabled: lyricsStyle === 'wordpop',
    active: inlineLyricsOpen && isFlowSessionMatched,
  });
  const smoothTime = lyricClock.timeSec;
  const activeLyricIdx = lyricClock.activeLineIndex;

  // Lazy O(20) Shuffle (never repeats current song when >1 track)
  const handleShuffleFlow = () => {
    if (flowMode === 'offline') {
      if (tracks.length <= 1) {
        onToast?.('Add more tracks to shuffle.');
        return;
      }
      const nextDeck = pickLazyFlowChunk(tracks, new Set(), FLOW_CHUNK_SIZE, flowTrack?.id);
      setOfflineDeck(nextDeck);
      setActiveIndex(0);
      setShuffleSeed((s) => s + 1);
      return;
    }

    if (onlineTracks.length > 1) {
      const nextOnline = fisherYatesShuffle(onlineTracks);
      if (flowTrack && nextOnline[0]?.id === flowTrack.id) {
        const swapIdx = 1 + Math.floor(Math.random() * (nextOnline.length - 1));
        [nextOnline[0], nextOnline[swapIdx]] = [nextOnline[swapIdx], nextOnline[0]];
      }
      setOnlineTracks(nextOnline);
      setActiveIndex(0);
      setShuffleSeed((s) => s + 1);
    } else {
      setShuffleSeed((s) => s + 1);
    }
  };

  // Pointer vertical swipe handlers for the strictly 3-card virtualized deck
  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, select, input, a, [data-flow-mode="static-stack"], [data-testid="flow-scrub-bar"]'
      )
    ) {
      return;
    }
    swipeGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lockedVertical: false,
      moved: false,
    };
  };

  const handleDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = swipeGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.lockedVertical) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        g.lockedVertical = true;
        g.moved = true;
        setIsSwiping(true);
      } else if (Math.abs(dx) > 16) {
        swipeGestureRef.current = null;
        return;
      } else {
        return;
      }
    }
    // Gentle edge resistance at very top / bottom of feed
    const atTop = clampedActiveIndex === 0 && dy > 0;
    const atBottom = clampedActiveIndex >= activeFeed.length - 1 && dy < 0;
    const damped = atTop || atBottom ? dy * 0.28 : dy;
    setSwipeDy(damped);
  };

  const finishDeckSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = swipeGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dy = e.clientY - g.startY;
    const elapsed = Math.max(1, Date.now() - g.startTime);
    const velocity = Math.abs(dy) / elapsed; // px/ms
    const wasMoved = g.moved;
    swipeGestureRef.current = null;
    setIsSwiping(false);

    if (wasMoved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 220);
      const thresholdPassed = Math.abs(dy) >= 64 || (Math.abs(dy) >= 28 && velocity >= 0.45);
      if (thresholdPassed && dy < 0 && clampedActiveIndex + 1 < activeFeed.length) {
        setActiveIndex((i) => Math.min(activeFeed.length - 1, i + 1));
      } else if (thresholdPassed && dy > 0 && clampedActiveIndex > 0) {
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    }
    setSwipeDy(0);
  };

  const handleDeckWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-flow-mode="static-stack"]')) return;
    const now = Date.now();
    if (now < wheelLockUntilRef.current) return;
    if (Math.abs(e.deltaY) < 28) return;
    if (e.deltaY > 0 && clampedActiveIndex + 1 < activeFeed.length) {
      wheelLockUntilRef.current = now + 320;
      setActiveIndex((i) => Math.min(activeFeed.length - 1, i + 1));
    } else if (e.deltaY < 0 && clampedActiveIndex > 0) {
      wheelLockUntilRef.current = now + 320;
      setActiveIndex((i) => Math.max(0, i - 1));
    }
  };

  const handleCardSurfaceClick = (e: React.MouseEvent, track: Track) => {
    if (suppressClickRef.current) return;
    const now = Date.now();
    const isDouble = now - lastTapRef.current < 260;
    lastTapRef.current = now;

    if (isDouble) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (flowMode === 'offline') {
        if (!likedKeys.has(track.key)) onToggleLike(track);
        setTapBurst({ x, y, kind: 'heart', id: now });
      } else {
        if (!wishlistedIds.has(track.id)) onToggleWishlist(track);
        setTapBurst({ x, y, kind: 'star', id: now });
      }
      window.setTimeout(() => setTapBurst(null), 650);
      return;
    }

    // Single-tap pauses / resumes isolated Flow audio with a brief DEAD-CENTER indicator
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      if (playFlashTimerRef.current) {
        window.clearTimeout(playFlashTimerRef.current);
      }
      if (isFlowSessionMatched) {
        setPlayFlash(activeFlowPlaying ? 'pause' : 'play');
        onToggleFlowPlay();
      } else {
        setPlayFlash('play');
        onPlayFlowTrack(track, { startAtSec: 0, reuseIfSame: true, autoPlay: true });
      }
      playFlashTimerRef.current = window.setTimeout(() => setPlayFlash(null), 460);
    }, 240);
  };

  // 100% Credit-Free Offline Romanize (ALL scripts including Japanese/CJK) & Clean Rewritten Translate Adapter
  const handleInlineTransform = async (
    mode: 'romanize' | 'translate',
    langOverride?: TranslateTargetLanguage
  ) => {
    if (flowMode === 'online' || flowTrack?.isOnlinePreview) return;
    if (!flowLyrics.length || !flowTrack) {
      onToast?.('No lyrics loaded yet for this track.');
      return;
    }
    if (!langOverride && transformedMode === mode && transformedLines) {
      setTransformedMode('original');
      setTransformedLines(null);
      if (mode === 'romanize') {
        onSetRomanizeActive(flowTrack.key, false);
      }
      return;
    }

    const rawLines = flowLyrics.map((l) => l.text);

    // Direct multi-language cached Translate via clean translateLyricsAdapter
    if (mode === 'translate') {
      const chosenLang = langOverride || translateLang;
      if (langOverride && langOverride !== translateLang) {
        setTranslateLang(langOverride);
      }
      setTransformBusy('translate');
      try {
        const res = await translateLyricsAdapter({
          trackKey: flowTrack.key,
          lines: rawLines,
          targetLang: chosenLang,
          trackTitle: flowTrack.title,
          artist: flowTrack.artist,
        });
        if (res.ok && res.lines.length) {
          setTransformedLines(res.lines);
          setTransformedMode('translate');
          onToast?.(
            res.fromCache
              ? `Loaded cached ${chosenLang} translation`
              : `Lyrics translated to ${chosenLang}`
          );
        } else {
          onToast?.(res.error || 'Could not translate lyrics right now.');
        }
      } catch (err: any) {
        onToast?.(err?.message || 'Translation service unavailable right now.');
      } finally {
        setTransformBusy(null);
      }
      return;
    }

    // Smart Romanize: instant offline for Indic/Korean, full-Kanji cached Kuromoji for Japanese
    if (isLatinScriptOnly(rawLines)) {
      onToast?.('Lyrics are already in Latin script.');
      return;
    }
    const isJapanese = hasJapaneseScript(rawLines);
    const hasLeftoverKanji = (arr: string[]) =>
      arr.some((l) => /[\u3400-\u4DBF\u4E00-\u9FFF]/.test(l));
    const cached = romanizedLyricsMap[flowTrack.key];
    if (
      cached &&
      cached.length === flowLyrics.length &&
      (!isJapanese || !hasLeftoverKanji(cached))
    ) {
      setRomanizeUsedFallback(false);
      setTransformedLines(cached);
      setTransformedMode('romanize');
      onSetRomanizeActive(flowTrack.key, true);
      return;
    }

    if (isJapanese) setTransformBusy('romanize');
    try {
      const result = await romanizeLyricsSmart(flowTrack.key, rawLines);
      onSaveRomanizedLines(flowTrack.key, result.lines);
      setRomanizeUsedFallback(result.engine === 'offline-fallback');
      setTransformedLines(result.lines);
      setTransformedMode('romanize');
      onSetRomanizeActive(flowTrack.key, true);
      if (result.engine === 'kuromoji') {
        onToast?.(result.fromCache ? 'Loaded cached Romaji' : 'Romanized Japanese with Kuromoji');
      } else if (result.engine === 'offline-fallback') {
        onToast?.('Romanized offline (server unreachable)');
      } else {
        onToast?.('Romanized offline instantly');
      }
    } finally {
      if (isJapanese) setTransformBusy(null);
    }
  };

  const handleInlineAutoSync = async (track: Track) => {
    setSyncBusy(true);
    try {
      const data = await safeFetchApiJson<{ ok?: boolean; synced?: boolean; raw?: string }>(
        `/api/lyrics/autofind?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(
          track.artist
        )}&duration=${Math.round(track.duration || 0)}`
      );
      if (data?.raw) {
        onSaveLyricsRaw(track.key, data.raw);
        onSetTrackOffset(track.key, 0);
        setTransformedMode('original');
        setTransformedLines(null);
        onToast?.(data.synced ? 'Auto-synced timestamped lyrics!' : 'Loaded plain lyrics.');
      } else {
        onToast?.('No matching synced lyrics found on LRCLIB.');
      }
    } catch {
      onToast?.('Auto-sync failed — check connection.');
    } finally {
      setSyncBusy(false);
    }
  };

  const promoteTrackToMain = (track: Track, openNowPlaying: boolean) => {
    const liveTime =
      isFlowSessionMatched && audioRef.current ? audioRef.current.currentTime : activeFlowTime;
    onPromoteToMainPlayer(track, liveTime, openNowPlaying);
  };

  const computeScrubSeconds = (clientX: number): number => {
    const el = scrubTrackRef.current;
    const dur = activeFlowDuration || flowTrack?.duration || 0;
    if (!el || dur <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * dur;
  };

  const displayTime = scrubTime !== null ? scrubTime : activeFlowTime;
  const progressPct =
    activeFlowDuration > 0 ? Math.min(100, Math.max(0, (displayTime / activeFlowDuration) * 100)) : 0;

  const useLightFlow = lightMode && flowBg !== 'amoled' && flowBg !== 'matte';

  const bgClassForCard = (_cover: string): React.CSSProperties => {
    if (flowBg === 'amoled') return { backgroundColor: '#000000' };
    if (flowBg === 'matte') return { backgroundColor: '#0B0B0D' };
    if (flowBg === 'motion') {
      return { backgroundColor: useLightFlow ? 'var(--bg)' : '#0B0B0D' };
    }
    if (flowBg === 'burgundy' || (flowBg === 'pinned' && !pinnedTrack)) {
      if (useLightFlow) {
        return {
          backgroundColor: 'var(--bg)',
          backgroundImage:
            'radial-gradient(circle at 18% 0%, rgba(164, 53, 76, 0.25) 0%, transparent 60%), radial-gradient(circle at 86% 32%, rgba(186, 71, 95, 0.15) 0%, transparent 64%)',
        };
      }
      return {
        backgroundColor: '#0B0B0D',
        backgroundImage:
          'radial-gradient(circle at 18% 0%, rgba(123, 30, 48, 0.44) 0%, transparent 58%), radial-gradient(circle at 86% 32%, rgba(110, 53, 75, 0.28) 0%, transparent 62%), radial-gradient(circle at 50% 100%, rgba(70, 20, 34, 0.34) 0%, transparent 58%)',
      };
    }
    return useLightFlow
      ? { backgroundColor: 'var(--bg)' }
      : { backgroundColor: '#0B0B0D' };
  };

  // STRICTLY 3-CARD VIRTUALIZED WINDOW: ONLY [activeIndex - 1, activeIndex, activeIndex + 1] mounted in DOM
  const visibleSlots = useMemo(() => {
    const slots: Array<{ index: number; slotOffset: -1 | 0 | 1; track: Track }> = [];
    for (const offset of [-1, 0, 1] as const) {
      const idx = clampedActiveIndex + offset;
      if (idx >= 0 && idx < activeFeed.length) {
        slots.push({ index: idx, slotOffset: offset, track: activeFeed[idx] });
      }
    }
    return slots;
  }, [activeFeed, clampedActiveIndex]);

  const lightPillClass =
    'bg-[#F3EEF0]/82 backdrop-blur-md border border-[#A8384F]/22 text-[#240A10] hover:border-[#A8384F]/50';
  const darkPillClass =
    'bg-[#1D0B11]/78 backdrop-blur-md border border-white/[0.12] text-zinc-200 hover:border-[#C2465C]/60';
  const lightRailBtnClass =
    'bg-[#F2E7EA]/88 backdrop-blur-md border-[#7A182B]/18 text-[#240A10] hover:border-[#7A182B]/45';
  const darkRailBtnClass = 'bg-[#1D0B11]/72 border-white/[0.12] text-zinc-200';

  return (
    <div
      data-testid="music-flow-root"
      data-flow-fullscreen={isFullscreen ? 'true' : 'false'}
      data-flow-theme={useLightFlow ? 'light' : 'dark'}
      className={`${useLightFlow ? 'bg-[var(--bg)]' : 'keep-dark bg-[#0B0B0D]'} w-full overflow-hidden flex flex-col ${
        isFullscreen ? 'fixed inset-0 z-[65] h-[100dvh]' : 'relative h-[calc(100dvh-66px)]'
      }`}
    >
      {/* Top Floating Controls */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isFullscreen ? (
            <button
              type="button"
              data-testid="flow-exit-fullscreen-btn"
              onClick={() => onSetFullscreen(false)}
              aria-label="Exit Flow Fullscreen"
              title="Exit Fullscreen"
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                useLightFlow ? lightPillClass : darkPillClass
              }`}
            >
              <Minimize2 size={15} />
            </button>
          ) : (
            <button
              type="button"
              data-testid="flow-minimize-btn"
              onClick={onMinimizeFlow}
              aria-label="Minimize Flow to Mini-Player"
              title="Minimize Flow"
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                useLightFlow ? lightPillClass : darkPillClass
              }`}
            >
              <ChevronDown size={17} />
            </button>
          )}

          <div
            className={`inline-flex p-1 rounded-full backdrop-blur-md border ${
              useLightFlow
                ? 'bg-white/75 border-[#7B1E30]/18'
                : 'bg-black/70 border-white/[0.1]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSetFlowMode('offline');
                setActiveIndex(0);
              }}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                flowMode === 'offline'
                  ? 'bg-[#7B1E30] text-white z-accent-btn'
                  : useLightFlow
                  ? 'text-[#5C3D44] hover:text-[#1F1014]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Offline
            </button>
            <button
              type="button"
              onClick={() => {
                onSetFlowMode('online');
                setActiveIndex(0);
              }}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                flowMode === 'online'
                  ? 'bg-[#7B1E30] text-white z-accent-btn'
                  : useLightFlow
                  ? 'text-[#5C3D44] hover:text-[#1F1014]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Online
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="flow-bg-cycle-btn"
            onClick={onCycleFlowBg}
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-medium ${
              useLightFlow ? lightPillClass : darkPillClass
            }`}
            aria-label="Cycle Flow background style"
          >
            Bg: {getFlowBgLabel(flowBg, lightMode)}
          </button>
          <button
            type="button"
            data-testid="flow-shuffle-btn"
            onClick={handleShuffleFlow}
            aria-label="Shuffle Flow feed"
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-medium flex items-center gap-1 ${
              useLightFlow ? lightPillClass : darkPillClass
            }`}
          >
            <ShuffleIcon size={13} />
            <span>Shuffle</span>
          </button>
        </div>
      </div>

      {/* Strictly 3-Card Virtualized GPU Vertical Swipe Deck (mounts ONLY prev, current, next) */}
      <div
        data-testid="flow-virtual-deck"
        data-mounted-cards={visibleSlots.length}
        onPointerDown={handleDeckPointerDown}
        onPointerMove={handleDeckPointerMove}
        onPointerUp={finishDeckSwipe}
        onPointerCancel={finishDeckSwipe}
        onWheel={handleDeckWheel}
        className="relative flex-1 overflow-hidden touch-none select-none"
      >
        {flowMode === 'online' && loadingOnline ? (
          <div className="h-full flex items-center justify-center text-sm text-zinc-400">
            Loading 30s Online Flow previews...
          </div>
        ) : activeFeed.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-zinc-400 px-6 text-center">
            No tracks available in {flowMode} flow yet.
          </div>
        ) : (
          visibleSlots.map(({ track, slotOffset }) => {
            const isCurrent = slotOffset === 0;
            const isPreview = flowMode === 'online' || Boolean(track.isOnlinePreview);
            const liked = likedKeys.has(track.key);
            const wishlisted = wishlistedIds.has(track.id);
            const showInlineLyrics = inlineLyricsOpen && isCurrent;
            const trackMotionVideo = !isPreview ? motionLoopUrls[track.key] : undefined;
            const showMotionLayer = Boolean(trackMotionVideo) || flowBg === 'motion';

            return (
              <section
                key={track.id}
                data-track-id={track.id}
                data-track-folder={track.folder}
                data-slot-offset={slotOffset}
                onClick={(e) => {
                  if (isCurrent) handleCardSurfaceClick(e, track);
                }}
                style={{
                  ...bgClassForCard(track.cover),
                  transform: `translate3d(0, calc(${slotOffset * 100}% + ${swipeDy}px), 0)`,
                  transition: isSwiping
                    ? 'none'
                    : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                  willChange: 'transform',
                }}
                className="absolute inset-0 h-full w-full overflow-hidden flex flex-col justify-between p-5 pt-16 pb-7 select-none cursor-pointer"
              >
                {/* Bg: Art Blur — translucent frosted scrim letting blurred album cover colors show clearly */}
                {flowBg === 'art' && !showMotionLayer && (
                  <div
                    data-testid="flow-art-blur-bg"
                    className="pointer-events-none absolute inset-0 overflow-hidden z-0"
                  >
                    <img
                      src={track.cover}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover scale-110 blur-[22px]"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background: useLightFlow
                          ? 'linear-gradient(180deg, rgba(243,238,240,0.42) 0%, rgba(243,238,240,0.48) 58%, rgba(243,238,240,0.56) 100%)'
                          : 'linear-gradient(180deg, rgba(11,11,13,0.48) 0%, rgba(11,11,13,0.68) 65%, rgba(11,11,13,0.88) 100%)',
                      }}
                    />
                  </div>
                )}

                {/* 60fps GPU-Composited Dynamic or Pinned-Song Tone-Mapped Matte Wash */}
                {(flowBg === 'dynamic' || (flowBg === 'pinned' && pinnedTrack)) && !trackMotionVideo && (() => {
                  const rawPal: CoverPalette =
                    flowBg === 'pinned'
                      ? pinnedPalette || ['#461724', '#6E2439', '#0E0A0D']
                      : dynamicPalettes[track.id] || ['#461724', '#6E2439', '#0E0A0D'];
                  const mapped = toneMapPaletteForMode(rawPal, useLightFlow);
                  return (
                    <div
                      data-testid="flow-dynamic-color-bg"
                      className="pointer-events-none absolute inset-0 overflow-hidden z-0"
                      style={{ backgroundColor: mapped.base }}
                    >
                      <div
                        className="z-dynamic-wave-a absolute -inset-[28%]"
                        style={{
                          background: `radial-gradient(circle at 30% 24%, ${mapped.topWash} 0%, transparent 64%)`,
                        }}
                      />
                      <div
                        className="z-dynamic-wave-b absolute -inset-[28%]"
                        style={{
                          background: `radial-gradient(circle at 72% 72%, ${mapped.midWash} 0%, transparent 66%)`,
                        }}
                      />
                      <div
                        className="z-dynamic-shine absolute -inset-[22%]"
                        style={{
                          background: `radial-gradient(ellipse at 52% 44%, ${mapped.topWash} 0%, ${mapped.midWash} 48%, transparent 76%)`,
                        }}
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background: useLightFlow
                            ? `linear-gradient(180deg, rgba(247,239,241,0.22) 0%, rgba(247,239,241,0.38) 58%, rgba(247,239,241,0.72) 100%)`
                            : `linear-gradient(180deg, rgba(14,9,11,0.16) 0%, rgba(14,9,11,0.32) 55%, rgba(14,9,11,0.82) 100%)`,
                        }}
                      />
                    </div>
                  );
                })()}

                {/* Zero-Clutter Motion Background */}
                {showMotionLayer && (
                  <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
                    {trackMotionVideo ? (
                      <video
                        src={trackMotionVideo}
                        autoPlay
                        loop
                        muted
                        playsInline
                        data-testid="flow-motion-video"
                        className="w-full h-full object-cover opacity-65"
                      />
                    ) : (
                      <img
                        src={track.cover}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        data-testid="flow-ken-burns-bg"
                        className="z-ken-burns w-full h-full object-cover opacity-75 blur-[1px]"
                      />
                    )}
                    <div
                      className="absolute inset-0"
                      style={{
                        background: useLightFlow
                          ? 'linear-gradient(180deg, rgba(245,234,235,0.72) 0%, rgba(245,234,235,0.84) 55%, rgba(245,234,235,0.95) 100%)'
                          : 'linear-gradient(180deg, rgba(9,9,11,0.38) 0%, rgba(9,9,11,0.56) 55%, rgba(9,9,11,0.92) 100%)',
                      }}
                    />
                  </div>
                )}

                {/* Double-Tap Heart (Offline) or Star (Online) Burst */}
                {tapBurst && isCurrent && (
                  <div
                    key={tapBurst.id}
                    className="pointer-events-none absolute z-30 text-[#C2465C] z-heart-burst"
                    style={{ left: tapBurst.x - 32, top: tapBurst.y - 32 }}
                  >
                    {tapBurst.kind === 'heart' ? (
                      <HeartIcon filled size={64} />
                    ) : (
                      <StarIcon filled size={64} />
                    )}
                  </div>
                )}

                {/* Single Brief DEAD-CENTER Play/Pause Indicator */}
                {playFlash && isCurrent && (
                  <div
                    data-testid="flow-center-play-flash"
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                  >
                    <div
                      className={`w-16 h-16 rounded-full border flex items-center justify-center transition-opacity duration-300 ${
                        useLightFlow
                          ? 'bg-[#F3EEF0]/88 border-[#A8384F]/25 text-[#240A10]'
                          : 'bg-black/72 border-white/15 text-white'
                      }`}
                    >
                      {playFlash === 'pause' ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
                    </div>
                  </div>
                )}

                {/* Main Stage: Unified Full-Height KineticLyrics OR Square Album Art */}
                <div
                  className={`relative z-10 flex-1 min-h-0 flex flex-col ${
                    showInlineLyrics ? 'justify-stretch pb-2' : 'items-center justify-center my-2'
                  }`}
                >
                  {showInlineLyrics ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      data-testid="flow-inline-lyrics"
                      className="w-full flex-1 min-h-0 flex flex-col px-2"
                    >
                      {flowLyrics.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center space-y-2 py-8">
                          <p
                            className={`text-xl font-bold ${
                              useLightFlow ? 'text-[#240A10]' : 'text-white/90'
                            }`}
                          >
                            No lyrics synced yet
                          </p>
                          <p
                            className={`text-xs ${
                              useLightFlow ? 'text-[#5C3D44]' : 'text-zinc-400'
                            }`}
                          >
                            Tap Auto-Sync below to fetch timed lyrics from LRCLIB.
                          </p>
                        </div>
                      ) : (
                        <KineticLyrics
                          lines={flowLyrics}
                          transformedLines={transformedMode !== 'original' ? transformedLines : null}
                          activeIndex={activeLyricIdx}
                          currentTime={smoothTime}
                          offsetSec={effectiveOffset}
                          lyricsStyle={lyricsStyle}
                          synced={flowLyricsSynced}
                          variant="flow"
                          lightMode={useLightFlow}
                          onLineClick={(line) =>
                            onSeekFlowAndPlay(Math.max(0, line.time - effectiveOffset))
                          }
                          className="flex-1 min-h-0"
                        />
                      )}
                    </div>
                  ) : (
                    <div
                      className={`relative w-60 h-60 sm:w-72 sm:h-72 rounded-2xl overflow-hidden border ${
                        useLightFlow
                          ? 'border-[#7B1E30]/18 bg-[#EFE3E6] shadow-lg'
                          : 'border-white/[0.12] bg-[#111114]'
                      }`}
                    >
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                {/* Bottom Metadata (+ Play in Main Player / Inline Lyrics Pills) & Right Action Rail */}
                <div className="relative z-10 flex items-end justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    {showInlineLyrics ? (
                      <div onClick={(e) => e.stopPropagation()} className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="flow-romanize-btn"
                            disabled={transformBusy !== null || isPreview}
                            onClick={() => void handleInlineTransform('romanize')}
                            className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                              isPreview
                                ? 'opacity-35 pointer-events-none bg-black/20 border-white/10 text-zinc-500'
                                : transformedMode === 'romanize'
                                ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                                : useLightFlow
                                ? 'bg-white/75 border-[#7B1E30]/22 text-[#1F1014] hover:border-[#7B1E30]/45'
                                : 'bg-black/60 border-white/15 text-zinc-200 hover:border-white/30'
                            }`}
                          >
                            {transformBusy === 'romanize' ? 'Romanizing...' : 'Romanize'}
                          </button>
                          <div
                            className={`inline-flex items-center rounded-full border overflow-hidden transition-colors ${
                              isPreview
                                ? 'opacity-35 pointer-events-none bg-black/20 border-white/10 text-zinc-500'
                                : transformedMode === 'translate'
                                ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                                : useLightFlow
                                ? 'bg-white/75 border-[#7B1E30]/22 text-[#1F1014]'
                                : 'bg-black/60 border-white/15 text-zinc-200'
                            }`}
                          >
                            <button
                              type="button"
                              data-testid="flow-translate-btn"
                              disabled={transformBusy !== null || isPreview}
                              onClick={() => void handleInlineTransform('translate')}
                              className="pl-3 pr-2 py-1 text-[11px] font-medium hover:bg-white/[0.08] transition-colors"
                            >
                              {transformBusy === 'translate'
                                ? 'Translating...'
                                : transformedMode === 'translate'
                                ? 'Translated'
                                : 'Translate'}
                            </button>
                            <span
                              className={`h-3.5 w-px shrink-0 ${
                                useLightFlow && transformedMode !== 'translate'
                                  ? 'bg-[#7B1E30]/20'
                                  : 'bg-white/15'
                              }`}
                              aria-hidden="true"
                            />
                            <select
                              data-testid="flow-translate-lang-select"
                              aria-label="Flow translation language"
                              disabled={transformBusy !== null || isPreview}
                              value={translateLang}
                              onChange={(e) => {
                                const nextLang = e.target.value as TranslateTargetLanguage;
                                setTranslateLang(nextLang);
                                void handleInlineTransform('translate', nextLang);
                              }}
                              className="pl-1 pr-2 py-1 bg-transparent text-[10px] font-medium text-inherit focus:outline-none cursor-pointer"
                            >
                              {TRANSLATE_TARGET_LANGUAGES.map((lang) => (
                                <option
                                  key={lang}
                                  value={lang}
                                  className={
                                    useLightFlow
                                      ? 'bg-[#F8F3F4] text-[#1F1014]'
                                      : 'bg-[#121216] text-zinc-100'
                                  }
                                >
                                  {lang}
                                </option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={() => handleInlineAutoSync(track)}
                            className={`px-3 py-1 rounded-full text-[11px] font-medium border inline-flex items-center gap-1 ${
                              useLightFlow
                                ? 'bg-[#E8D2D8] border-[#7B1E30]/35 text-[#3A0F19] hover:bg-[#DFC3CB]'
                                : 'bg-[#7B1E30]/85 border-[#C2465C]/60 text-white z-accent-btn'
                            }`}
                          >
                            {syncBusy && <RefreshCw size={11} className="animate-spin" />}
                            <span>Auto-Sync</span>
                          </button>
                        </div>
                        {transformedMode === 'romanize' &&
                          romanizeUsedFallback &&
                          hasCjkOrJapaneseScript(flowLyrics.map((l) => l.text)) && (
                            <div
                              data-testid="flow-cjk-romanize-caption"
                              className={`text-[10px] leading-snug ${
                                useLightFlow ? 'text-[#5C3D44]' : 'text-zinc-300/80'
                              }`}
                            >
                              {CJK_OFFLINE_ROMANIZE_CAPTION}
                            </div>
                          )}
                      </div>
                    ) : (
                      <div onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          data-testid="flow-play-in-main-btn"
                          onClick={() => promoteTrackToMain(track, true)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-medium transition-colors ${
                            useLightFlow
                              ? 'bg-white/75 hover:bg-[#EFE3E6] border-[#7B1E30]/22 text-[#1F1014]'
                              : 'bg-black/65 hover:bg-[#7B1E30]/80 border-white/[0.14] hover:border-[#C2465C]/60 text-zinc-100'
                          }`}
                        >
                          <Play
                            size={11}
                            className={`${
                              useLightFlow ? 'text-[#7B1E30]' : 'text-[#D87A90]'
                            } fill-current`}
                          />
                          <span>Play in Main Player</span>
                        </button>
                      </div>
                    )}

                    <div>
                      <h2
                        className={`font-zoned-heading text-2xl sm:text-3xl truncate ${
                          useLightFlow ? 'text-[#1F1014]' : 'text-white'
                        }`}
                      >
                        {track.title}
                      </h2>
                      <p
                        className={`text-sm truncate mt-0.5 ${
                          useLightFlow ? 'text-[#5C3D44]' : 'text-zinc-300'
                        }`}
                      >
                        {track.artist}
                      </p>
                      <p
                        className={`text-[11px] font-medium mt-0.5 ${
                          useLightFlow ? 'text-[#7E192E]' : 'text-[#C2465C]'
                        }`}
                      >
                        {flowMode === 'online'
                          ? 'Online • 30s Preview'
                          : `Offline • ${track.genre || track.folder}`}
                      </p>
                    </div>
                  </div>

                  {/* Right Action Rail */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-col items-center gap-2.5 shrink-0"
                  >
                    {flowMode === 'offline' ? (
                      <button
                        type="button"
                        onClick={() => onToggleLike(track)}
                        aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
                        className={`w-11 h-11 rounded-full border flex items-center justify-center ${
                          useLightFlow ? lightRailBtnClass : darkRailBtnClass
                        } ${liked ? '!text-[#9E243B]' : ''}`}
                      >
                        <HeartIcon filled={liked} size={21} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(track)}
                        aria-label={
                          wishlisted
                            ? `Remove ${track.title} from Wishlist`
                            : `Save ${track.title} to Wishlist`
                        }
                        className={`w-11 h-11 rounded-full border flex items-center justify-center ${
                          useLightFlow ? lightRailBtnClass : darkRailBtnClass
                        } ${wishlisted ? '!text-[#9E243B]' : ''}`}
                      >
                        <StarIcon filled={wishlisted} size={21} />
                      </button>
                    )}

                    {/* Exact Lyrics Icon */}
                    <button
                      type="button"
                      data-testid="flow-lyrics-toggle-btn"
                      onClick={() => onSetInlineLyricsOpen((v) => !v)}
                      aria-label={inlineLyricsOpen ? 'Hide inline lyrics' : 'Show inline lyrics'}
                      aria-pressed={inlineLyricsOpen}
                      className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
                        inlineLyricsOpen
                          ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                          : useLightFlow
                          ? lightRailBtnClass
                          : darkRailBtnClass
                      }`}
                    >
                      <LyricsNoteIcon size={20} />
                    </button>

                    {/* 2-State Flow-local Repeat One */}
                    <button
                      type="button"
                      disabled={isPreview}
                      onClick={() => {
                        if (isPreview) return;
                        onToggleFlowRepeatOne();
                      }}
                      aria-label={
                        isPreview
                          ? 'Repeat unavailable on 30s previews'
                          : flowRepeatOne
                          ? 'Disable repeat same song'
                          : 'Repeat same song'
                      }
                      aria-pressed={!isPreview && flowRepeatOne}
                      className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
                        isPreview
                          ? 'opacity-35 pointer-events-none bg-black/20 border-white/10 text-zinc-500'
                          : flowRepeatOne
                          ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                          : useLightFlow
                          ? lightRailBtnClass
                          : darkRailBtnClass
                      }`}
                    >
                      <RepeatIcon size={19} one={false} />
                    </button>

                    {/* Add to Playlist */}
                    <button
                      type="button"
                      data-testid="flow-add-playlist-btn"
                      disabled={isPreview}
                      onClick={() => {
                        if (isPreview) return;
                        onOpenAddToPlaylist(track);
                      }}
                      aria-label={
                        isPreview
                          ? 'Add to Playlist unavailable on 30s previews'
                          : 'Add to Playlist'
                      }
                      className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
                        isPreview
                          ? 'opacity-35 pointer-events-none bg-black/20 border-white/10 text-zinc-500'
                          : useLightFlow
                          ? lightRailBtnClass
                          : darkRailBtnClass
                      }`}
                    >
                      <ListPlus size={19} />
                    </button>

                    {/* Toggle Flow Fullscreen */}
                    <button
                      type="button"
                      data-testid="flow-fullscreen-btn"
                      onClick={() => onSetFullscreen(!isFullscreen)}
                      aria-label={isFullscreen ? 'Exit Flow Fullscreen' : 'Enter Flow Fullscreen'}
                      className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
                        isFullscreen
                          ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                          : useLightFlow
                          ? lightRailBtnClass
                          : 'bg-black/60 hover:bg-[#7B1E30]/80 border-white/[0.14] text-zinc-200'
                      }`}
                    >
                      {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                    </button>
                  </div>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* Lag-Free Pointer-Captured Bottom Scrub Bar (60fps visual drag, commits audio.currentTime ONCE on release) */}
      <div
        ref={scrubTrackRef}
        data-testid="flow-scrub-bar"
        role="slider"
        aria-label="Flow playback progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(activeFlowDuration || 0)}
        aria-valuenow={Math.round(displayTime || 0)}
        onPointerDown={(e) => {
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          scrubbingRef.current = true;
          setScrubTime(computeScrubSeconds(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!scrubbingRef.current) return;
          e.stopPropagation();
          setScrubTime(computeScrubSeconds(e.clientX));
        }}
        onPointerUp={(e) => {
          if (!scrubbingRef.current) return;
          e.stopPropagation();
          scrubbingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          const commitSec = computeScrubSeconds(e.clientX);
          onSeekFlow(commitSec);
          setScrubTime(null);
        }}
        onPointerCancel={(e) => {
          if (!scrubbingRef.current) return;
          e.stopPropagation();
          scrubbingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          setScrubTime(null);
        }}
        style={{ background: 'transparent', border: 'none', backdropFilter: 'none' }}
        className="absolute inset-x-0 bottom-0 z-20 h-5 flex items-center px-2 bg-transparent border-0 cursor-pointer touch-none select-none"
      >
        <div
          className={`relative w-full h-1.5 rounded-full ${
            useLightFlow ? 'bg-[#A4354C]/22' : 'bg-white/20'
          }`}
        >
          <div
            className={`h-full rounded-full ${useLightFlow ? 'bg-[#A4354C]' : 'bg-[#C2465C]'} ${
              scrubTime !== null ? 'transition-none' : 'transition-[width] duration-150'
            }`}
            style={{ width: `${progressPct.toFixed(2)}%` }}
          />
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full ${
              useLightFlow
                ? 'bg-[#EFE5E8] border border-[#A4354C]'
                : 'bg-[#F4D3DA] border border-[#7B1E30]'
            } ${
              scrubTime !== null ? 'w-3.5 h-3.5 opacity-100 scale-110' : 'w-2.5 h-2.5 opacity-0'
            } transition-opacity duration-100`}
            style={{ left: `${progressPct.toFixed(2)}%` }}
          />
        </div>
      </div>
    </div>
  );
};
