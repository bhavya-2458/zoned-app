import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Edit3,
  GripVertical,
  Image as ImageIcon,
  Languages,
  ListMusic,
  Maximize2,
  MoreVertical,
  Play,
  RefreshCw,
  Repeat as LoopIcon,
  RotateCcw,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  User,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type { Bookmark, LyricLine, LyricsStyle, MixCollection, Track, ZonedSettings } from '../types';
import {
  HeartIcon,
  LyricsNoteIcon,
  NextIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  PrevIcon,
  QueuesIcon,
  RepeatIcon,
  SeekBack10Icon,
  SeekFwd10Icon,
  ShuffleIcon,
  StarIcon,
} from './Icons';
import { KineticEditorialLine } from './KineticLyrics';
import { ShareLyricStudio } from './ShareLyricStudio';
import {
  alignWordsToLrc,
  clampLyricsOffset,
  formatLrcTimestamp,
  formatTime,
  getLyricLineEndTime,
  isLatinScriptOnly,
  resolveEffectiveOffset,
  serializeElrc,
} from '../utils/lyricsEngine';
import {
  CJK_OFFLINE_ROMANIZE_CAPTION,
  hasCjkOrJapaneseScript,
} from '../utils/indicRomanizer';
import {
  hasJapaneseScript,
  romanizeLyricsSmart,
} from '../services/romanizeLyricsAdapter';
import { safeFetchApiJson } from '../services/dataProvider';
import {
  TRANSLATE_TARGET_LANGUAGES,
  translateLyricsAdapter,
  type TranslateTargetLanguage,
} from '../services/translateLyricsAdapter';
import { useLyricClock } from '../hooks/useLyricClock';
import type { AmbientWashPalette } from '../utils/colorPalette';

interface OnlineSongRow {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  previewUrl: string;
  duration: number;
}

interface ArtistAboutData {
  name: string;
  bio: string;
  photo: string;
  wikiUrl?: string;
  artistTracks: OnlineSongRow[];
  similarTracks: OnlineSongRow[];
}

interface LrcCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  synced: boolean;
  raw: string;
  snippet: string;
  snippetLines?: string[];
}

interface NowPlayingProps {
  open: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  track: Track | null;
  prevTrack: Track | null;
  nextTrack: Track | null;
  sourceMix: MixCollection | null;
  queue: Track[];
  queueIndex: number;
  allTracks: Track[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  liked: boolean;
  wishlisted: boolean;
  wishlistedIds: Set<string>;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  cachedRomanizedLines?: string[] | null;
  romanizeActive?: boolean;
  onSetRomanizeActive?: (trackKey: string, active: boolean) => void;
  aiCredits: number;
  trackOffsets: Record<string, number>;
  bookmarks: Bookmark[];
  settings: ZonedSettings;
  ambientWash?: AmbientWashPalette | null;
  sleepLabel?: string;
  onClose: () => void;
  onOpenSourceMix: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onSeekAndPlay: (sec: number) => void;
  onSkipDelta: (delta: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onToggleWishlistCurrent: () => void;
  onToggleWishlistItem: (item: {
    id: string;
    title: string;
    artist: string;
    album: string;
    cover: string;
    previewUrl?: string;
  }) => void;
  onPlayTrack: (t: Track, list?: Track[], fromCurious?: boolean) => void;
  onPlayOnlinePreview: (
    item: {
      id: string;
      title: string;
      artist: string;
      album: string;
      cover: string;
      previewUrl?: string;
    },
    fromCurious?: boolean
  ) => void;
  onRemoveFromQueue?: (absIdx: number) => void;
  onReorderQueue?: (fromAbs: number, toAbs: number) => void;
  onPlayNext?: (track: Track) => void;
  onAddToPlaylist?: (track: Track) => void;
  onGoToArtist?: (artist: string) => void;
  onFetchTrackCover?: (track: Track) => void;
  motionLoopUrls?: Record<string, string>;
  onSetTrackMotionLoop?: (track: Track, file: File | null) => void;
  onTogglePip: () => void;
  onOpenFxSheet: () => void;
  onToggleRecommendationInjector: () => void;
  onSetLyricsStyle: (style: LyricsStyle) => void;
  onSetTrackOffset: (trackKey: string, offsetSec: number) => void;
  onSaveLyricsRaw: (trackKey: string, raw: string) => void;
  hasLyricsOverride?: boolean;
  onRevertLyricsToFile?: (trackKey: string) => void;
  onPlayInFlow?: () => void;
  onSaveRomanizedLines: (trackKey: string, lines: string[]) => void;
  onConsumeAiCredit: () => boolean;
  onAddBookmarkMinus10: () => void;
  onDeleteBookmark: (id: string) => void;
  onToast?: (msg: string) => void;
}

type PendingAiAction = {
  kind: 'wordsync';
  label: string;
};

export const NowPlaying: React.FC<NowPlayingProps> = ({
  open,
  audioRef,
  track,
  prevTrack,
  nextTrack,
  sourceMix,
  queue,
  queueIndex,
  allTracks,
  isPlaying,
  currentTime,
  duration,
  shuffle,
  repeatMode,
  liked,
  wishlisted,
  wishlistedIds,
  lyrics,
  lyricsSynced,
  cachedRomanizedLines,
  romanizeActive: romanizeActiveProp,
  onSetRomanizeActive,
  aiCredits,
  trackOffsets,
  bookmarks,
  settings,
  ambientWash: _ambientWash = null,
  sleepLabel,
  onClose,
  onOpenSourceMix,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onSeekAndPlay,
  onSkipDelta,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onToggleWishlistCurrent,
  onToggleWishlistItem,
  onPlayTrack,
  onPlayOnlinePreview,
  onRemoveFromQueue,
  onReorderQueue,
  onPlayNext,
  onAddToPlaylist,
  onGoToArtist,
  onFetchTrackCover,
  motionLoopUrls,
  onSetTrackMotionLoop,
  onTogglePip,
  onOpenFxSheet,
  onToggleRecommendationInjector,
  onSetLyricsStyle,
  onSetTrackOffset,
  onSaveLyricsRaw,
  hasLyricsOverride = false,
  onRevertLyricsToFile,
  onPlayInFlow,
  onSaveRomanizedLines,
  onConsumeAiCredit,
  onAddBookmarkMinus10,
  onDeleteBookmark,
  onToast,
}) => {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  const motionInputRef = useRef<HTMLInputElement | null>(null);
  const [motionTargetTrack, setMotionTargetTrack] = useState<Track | null>(null);

  const [fullLyricsOpen, setFullLyricsOpen] = useState(false);
  const [lyricsOptionsOpen, setLyricsOptionsOpen] = useState(false);
  const [shareStudioOpen, setShareStudioOpen] = useState(false);
  const [syncHereMode, setSyncHereMode] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueOptionsTrack, setQueueOptionsTrack] = useState<{ track: Track; absIdx: number } | null>(null);

  // Queue row swipe-to-remove & drag-to-reorder state
  const [qSwipeIdx, setQSwipeIdx] = useState<number | null>(null);
  const [qSwipeDx, setQSwipeDx] = useState(0);
  const [qDragIdx, setQDragIdx] = useState<number | null>(null);
  const [qDragOverIdx, setQDragOverIdx] = useState<number | null>(null);
  const qPointerRef = useRef<{ x: number; y: number; absIdx: number; mode: 'idle' | 'swipe' | 'drag'; moved: boolean } | null>(null);
  const qLongPressRef = useRef<number | null>(null);
  const qSuppressClickRef = useRef(false);

  // Sub-modals inside ⋮ Lyrics Options
  const [versionPickerOpen, setVersionPickerOpen] = useState(false);
  const [versionCandidates, setVersionCandidates] = useState<LrcCandidate[]>([]);
  const [versionQuery, setVersionQuery] = useState('');
  const [versionBusy, setVersionBusy] = useState(false);

  // Direct line-tap Manual Sync state
  const [manualTapMode, setManualTapMode] = useState(false);
  const [manualDraftLines, setManualDraftLines] = useState<LyricLine[]>([]);
  const [manualStampedSet, setManualStampedSet] = useState<Set<number>>(new Set());

  const [editModalMode, setEditModalMode] = useState<'lrc' | 'romanize' | null>(null);
  const [editDraftText, setEditDraftText] = useState('');

  // A-B Lyric Loop with side-by-side top tabs (Set A / Set B)
  const [abLoopMode, setAbLoopMode] = useState(false);
  const [abActiveTab, setAbActiveTab] = useState<'A' | 'B'>('A');
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);

  // AI Credit confirmation modal
  const [pendingAi, setPendingAi] = useState<PendingAiAction | null>(null);

  const activeFullLineRef = useRef<HTMLButtonElement | null>(null);

  // Enforce A-B Lyric Loop if active
  useEffect(() => {
    if (loopA !== null && loopB !== null && loopB > loopA + 0.4 && currentTime >= loopB) {
      onSeek(loopA);
    }
  }, [currentTime, loopA, loopB, onSeek]);

  // Lyrics online auto-find + translation/romanization/word-sync
  const [findingLyrics, setFindingLyrics] = useState(false);
  const [lyricsStatus, setLyricsStatus] = useState('');
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);
  const [translateLang, setTranslateLang] = useState<TranslateTargetLanguage>('English');
  const [localRomanizeActive, setLocalRomanizeActive] = useState(false);
  const [romanizeUsedFallback, setRomanizeUsedFallback] = useState(false);
  const [aiBusy, setAiBusy] = useState<'translate' | 'romanize' | 'wordsync' | null>(null);
  const [aiError, setAiError] = useState('');

  const romanizeActive = romanizeActiveProp !== undefined ? romanizeActiveProp : localRomanizeActive;
  const setRomanizeActive = (next: boolean) => {
    setLocalRomanizeActive(next);
    if (track && onSetRomanizeActive) {
      onSetRomanizeActive(track.key, next);
    }
  };

  // Curious? panel state (real Wikipedia + iTunes artist & similar tracks)
  const [artistInfo, setArtistInfo] = useState<ArtistAboutData | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [curiousLoading, setCuriousLoading] = useState(false);

  const effectiveOffset = useMemo(
    () => resolveEffectiveOffset(settings.lyricsOffset, trackOffsets, track?.key),
    [settings.lyricsOffset, trackOffsets, track?.key]
  );

  const romanizedLines = romanizeActive && cachedRomanizedLines?.length ? cachedRomanizedLines : null;
  const isPlayerKineticOn = settings.lyricsStyle === 'wordpop';

  // Zero-lag rAF clock reading audioRef.current.currentTime directly, updating React ONLY on line/word change
  const lyricClock = useLyricClock({
    audioRef,
    isPlaying,
    fallbackTime: currentTime,
    lines: lyrics,
    transformedLines: romanizedLines,
    offsetSec: effectiveOffset,
    synced: lyricsSynced,
    kineticEnabled: isPlayerKineticOn,
    active: open,
  });
  const smoothTime = lyricClock.timeSec;
  const activeLyricIdx = lyricClock.activeLineIndex;

  // Smooth auto-scroll active line in Fullscreen Lyrics
  useEffect(() => {
    if (!fullLyricsOpen || syncHereMode || manualTapMode || abLoopMode) return;
    activeFullLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeLyricIdx, fullLyricsOpen, syncHereMode, manualTapMode, abLoopMode]);

  // Reset per-track state & load real Curious? artist bio + artist songs + filtered similar songs
  useEffect(() => {
    setTranslatedLines(null);
    setLocalRomanizeActive(false);
    setAiError('');
    setLyricsStatus('');
    setSyncHereMode(false);
    setManualTapMode(false);
    setManualStampedSet(new Set());
    setAbLoopMode(false);
    setAbActiveTab('A');
    setLoopA(null);
    setLoopB(null);
    setBioExpanded(false);
    if (!track || !open) return;

    let cancelled = false;
    const loadArtist = async () => {
      setCuriousLoading(true);
      try {
        const mainArtist = track.artists?.[0] || track.artist;
        const qs = new URLSearchParams({
          artist: mainArtist,
          title: track.title,
          genre: track.genre || '',
        });
        const data = await safeFetchApiJson<ArtistAboutData>(`/api/artist/about?${qs.toString()}`);
        if (!cancelled) setArtistInfo(data);
      } catch {
        if (!cancelled) setArtistInfo(null);
      } finally {
        if (!cancelled) setCuriousLoading(false);
      }
    };
    loadArtist();
    return () => {
      cancelled = true;
    };
  }, [track?.id, open]);

  // Pre-decode prev & next cover artwork
  useEffect(() => {
    [prevTrack?.cover, nextTrack?.cover].forEach((src) => {
      if (!src) return;
      const img = new Image();
      img.src = src;
    });
  }, [prevTrack?.cover, nextTrack?.cover]);

  const localArtistSongs = useMemo(() => {
    if (!track) return [];
    const main = (track.artists?.[0] || track.artist).toLowerCase();
    return allTracks.filter(
      (t) =>
        t.id !== track.id &&
        (t.artists || [t.artist]).some((a) => a.toLowerCase() === main)
    );
  }, [track, allTracks]);

  const onlineArtistSongs = useMemo(() => {
    if (!track || !artistInfo?.artistTracks) return [];
    const localTitles = new Set([
      track.title.toLowerCase().trim(),
      ...localArtistSongs.map((t) => t.title.toLowerCase().trim()),
    ]);
    return artistInfo.artistTracks
      .filter((s) => !localTitles.has(s.title.toLowerCase().trim()))
      .slice(0, 6);
  }, [track, artistInfo, localArtistSongs]);

  // Strictly filter out remixes or duplicate titles of the currently playing track
  const filteredSimilarTracks = useMemo(() => {
    if (!track || !artistInfo?.similarTracks) return [];
    const baseTitle = track.title
      .toLowerCase()
      .replace(/\(.*?\)|\[.*?\]/g, '')
      .replace(/\b(remix|acoustic|live|slowed|reverb|sped up|version|edit|instrumental|karaoke)\b/gi, '')
      .trim();
    return artistInfo.similarTracks.filter((sim) => {
      const simClean = sim.title
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/\b(remix|acoustic|live|slowed|reverb|sped up|version|edit|instrumental|karaoke)\b/gi, '')
        .trim();
      if (baseTitle.length >= 3 && (simClean === baseTitle || simClean.includes(baseTitle) || baseTitle.includes(simClean))) {
        return false;
      }
      if (/\bremix\b/i.test(sim.title) && baseTitle.length >= 3 && sim.title.toLowerCase().includes(baseTitle)) {
        return false;
      }
      return true;
    });
  }, [track, artistInfo]);

  const handleAutoSyncLyrics = async () => {
    if (!track) return;
    setFindingLyrics(true);
    setLyricsStatus('Auto-syncing best LRC match...');
    try {
      const qs = new URLSearchParams({
        title: track.title,
        artist: track.artist,
        duration: String(Math.round(duration || track.duration || 0)),
      });
      const data = await safeFetchApiJson<{
        ok?: boolean;
        synced?: boolean;
        raw?: string;
        error?: string;
      }>(`/api/lyrics/autofind?${qs.toString()}`);

      if (data?.raw) {
        onSaveLyricsRaw(track.key, data.raw);
        onSetTrackOffset(track.key, 0);
        setLyricsStatus(data.synced ? 'Synced LRC matched & offset reset to 0.0s' : 'Plain lyrics matched');
        onToast?.('Auto-Sync updated lyrics');
      } else {
        setLyricsStatus(data?.error || 'No lyrics found on LRCLIB');
      }
    } catch {
      setLyricsStatus('LRCLIB unavailable right now');
    } finally {
      setFindingLyrics(false);
    }
  };

  const openVersionPicker = async (customQuery?: string) => {
    if (!track) return;
    const q = (customQuery ?? `${track.title} ${track.artist}`).trim();
    setVersionQuery(q);
    setVersionPickerOpen(true);
    setLyricsOptionsOpen(false);
    setVersionBusy(true);
    try {
      const data = await safeFetchApiJson<{ results?: LrcCandidate[] }>(
        `/api/lyrics/search?q=${encodeURIComponent(q)}`
      );
      setVersionCandidates(data?.results || []);
    } catch {
      setVersionCandidates([]);
      onToast?.('Could not reach LRCLIB right now');
    } finally {
      setVersionBusy(false);
    }
  };

  // Smart Romanize: instant client-side offline for Indic/Korean, full-Kanji cached Kuromoji for Japanese
  const handleFreeRomanize = async () => {
    if (!track || !lyrics.length) {
      onToast?.('Load lyrics first before romanizing.');
      return;
    }
    if (romanizeActive) {
      setRomanizeActive(false);
      return;
    }
    const rawLines = lyrics.map((l) => l.text);
    if (isLatinScriptOnly(rawLines)) {
      onToast?.('Lyrics are already in Latin script.');
      return;
    }
    const isJapanese = hasJapaneseScript(rawLines);
    const hasLeftoverKanji = (arr: string[]) =>
      arr.some((l) => /[\u3400-\u4DBF\u4E00-\u9FFF]/.test(l));

    if (
      cachedRomanizedLines &&
      cachedRomanizedLines.length === lyrics.length &&
      (!isJapanese || !hasLeftoverKanji(cachedRomanizedLines))
    ) {
      setRomanizeUsedFallback(false);
      setRomanizeActive(true);
      return;
    }

    if (isJapanese) setAiBusy('romanize');
    setAiError('');
    try {
      const result = await romanizeLyricsSmart(track.key, rawLines);
      onSaveRomanizedLines(track.key, result.lines);
      setRomanizeUsedFallback(result.engine === 'offline-fallback');
      setRomanizeActive(true);
      if (result.engine === 'kuromoji') {
        onToast?.(result.fromCache ? 'Loaded cached Romaji' : 'Romanized Japanese with Kuromoji');
      } else if (result.engine === 'offline-fallback') {
        onToast?.('Romanized offline (server unreachable)');
      } else {
        onToast?.('Romanized offline instantly');
      }
    } finally {
      if (isJapanese) setAiBusy(null);
    }
  };

  // Direct Multi-Language Translate via isolated translateLyricsAdapter (IndexedDB cached per track+lang, ZERO credit modal)
  const handleDirectTranslate = async (langOverride?: TranslateTargetLanguage) => {
    if (!track || !lyrics.length) {
      onToast?.('Load lyrics first before translating.');
      return;
    }
    if (!langOverride && translatedLines) {
      setTranslatedLines(null);
      return;
    }
    const chosenLang = langOverride || translateLang;
    if (langOverride && langOverride !== translateLang) {
      setTranslateLang(langOverride);
    }
    setAiBusy('translate');
    setAiError('');
    try {
      const res = await translateLyricsAdapter({
        trackKey: track.key,
        lines: lyrics.map((l) => l.text),
        targetLang: chosenLang,
        trackTitle: track.title,
        artist: track.artist,
      });
      if (!res.ok) {
        const msg = res.error || 'Translation unavailable right now.';
        setAiError(msg);
        onToast?.(msg);
        return;
      }
      setTranslatedLines(res.lines);
      setAiError('');
      onToast?.(
        res.fromCache
          ? `Loaded cached ${chosenLang} translation`
          : `Lyrics translated to ${chosenLang}`
      );
    } catch (err: any) {
      const msg = err?.message || 'Translation service unavailable right now.';
      setAiError(msg);
      onToast?.(msg);
    } finally {
      setAiBusy(null);
    }
  };

  // Trigger AI Credit Confirmation ONLY for Vocal Audio Word-Sync (never for Romanize or Translate)
  const requestAiAction = (kind: 'wordsync') => {
    if (!track || !lyrics.length) {
      onToast?.('Load lyrics first before running AI Word-Sync.');
      return;
    }
    if (aiCredits <= 0) {
      onToast?.('No AI Credits remaining right now.');
      return;
    }
    setLyricsOptionsOpen(false);
    setPendingAi({ kind, label: 'AI Word-Sync (Vocal Audio)' });
  };

  const executeConfirmedAi = async () => {
    if (!pendingAi || !track) return;
    const action = pendingAi.kind;
    setPendingAi(null);

    if (!onConsumeAiCredit()) {
      onToast?.('No AI Credits remaining.');
      return;
    }

    setAiBusy(action);
    setAiError('');

    try {
      const audioUrl = track.streamUrl || track.previewUrl;
      if (!audioUrl) {
        throw new Error('Play this track once or select a local/Drive file so vocal audio is available.');
      }
      const audioRes = await fetch(audioUrl);
      if (!audioRes.ok) {
        throw new Error('Could not read track audio stream for AI Word-Sync.');
      }
      const blob = await audioRes.blob();
      if (blob.size > 11 * 1024 * 1024) {
        throw new Error('Audio exceeds 11MB limit for quick browser Word-Sync.');
      }
      const base64: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const out = String(reader.result || '');
          const idx = out.indexOf(',');
          resolve(idx >= 0 ? out.slice(idx + 1) : out);
        };
        reader.onerror = () => reject(new Error('Failed to encode audio'));
        reader.readAsDataURL(blob);
      });

      const data = await safeFetchApiJson<{
        ok?: boolean;
        words?: Array<{ word: string; start: number; end?: number }>;
        error?: string;
      }>('/api/lyrics/wordsync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: blob.type || 'audio/wav',
          lines: lyrics.map((l) => ({ time: l.time, text: l.text })),
        }),
      });

      const aligned = alignWordsToLrc(lyrics, data?.words || []);
      const elrc = serializeElrc(aligned);
      onSaveLyricsRaw(track.key, elrc);
      setLyricsStatus('AI Word-Sync saved as Enhanced LRC (<mm:ss.xx>)');
      onToast?.('AI Word-Sync ELRC saved offline!');
    } catch (err: any) {
      const msg = err?.message || 'AI Word-Sync request unavailable right now.';
      setAiError(msg);
      onToast?.(msg);
    } finally {
      setAiBusy(null);
    }
  };

  const handleLyricLineTap = (line: LyricLine, lineIdx: number) => {
    if (!track) return;

    // 1. Direct Line-Tap Manual Sync mode: tap any lyric line to stamp current playback time!
    if (manualTapMode) {
      const liveNow = audioRef.current ? audioRef.current.currentTime : smoothTime;
      const stamp = Math.round(liveNow * 100) / 100;
      setManualDraftLines((prev) =>
        prev.map((l, idx) => (idx === lineIdx ? { ...l, time: stamp } : l))
      );
      setManualStampedSet((prev) => new Set(prev).add(lineIdx));
      return;
    }

    // 2. A-B Lyric Loop top tabs mode: tap lyric sets A -> switches to B -> second tap sets B to END of selected line
    if (abLoopMode) {
      const lineStart = Math.max(0, line.time - effectiveOffset);
      if (abActiveTab === 'A') {
        setLoopA(lineStart);
        if (loopB !== null && loopB <= lineStart + 0.4) {
          setLoopB(null);
        }
        setAbActiveTab('B');
        onToast?.(`Loop A set to ${formatTime(lineStart)} — now tap lyric for B`);
      } else {
        const startA = loopA ?? 0;
        const lineEndRaw = getLyricLineEndTime(lyrics, lineIdx, duration || track.duration);
        const lineEnd = Math.max(0, lineEndRaw - effectiveOffset);
        const endB = Math.max(startA + 1.0, lineEnd);
        setLoopA(startA);
        setLoopB(endB);
        onSeekAndPlay(startA);
        onToast?.(`A-B Loop active: ${formatTime(startA)} → ${formatTime(endB)}`);
      }
      return;
    }

    // 3. Snap Current Line to Playback Now
    if (syncHereMode) {
      const calibrated = clampLyricsOffset(line.time - currentTime);
      onSetTrackOffset(track.key, calibrated);
      setSyncHereMode(false);
      const sign = calibrated >= 0 ? '+' : '';
      setLyricsStatus(`Snapped to playback (${sign}${calibrated.toFixed(2)}s)`);
      onToast?.(`Lyrics snapped to ${sign}${calibrated.toFixed(2)}s`);
      return;
    }

    // 4. Normal tap: seek AND immediately start/resume playback even if paused!
    if (lyricsSynced) {
      const targetSec = Math.max(0, line.time - effectiveOffset);
      onSeekAndPlay(targetSec);
    } else {
      onSeekAndPlay(currentTime);
    }
  };

  const nudgeOffset = (delta: number) => {
    if (!track) return;
    const next = clampLyricsOffset(effectiveOffset + delta);
    onSetTrackOffset(track.key, next);
  };

  const startManualTapSync = () => {
    if (!lyrics.length) {
      onToast?.('No lyric lines to tap-sync.');
      return;
    }
    setManualDraftLines(lyrics.map((l) => ({ ...l })));
    setManualStampedSet(new Set());
    setManualTapMode(true);
    setAbLoopMode(false);
    setSyncHereMode(false);
    setLyricsOptionsOpen(false);
    if (!isPlaying) onTogglePlay();
  };

  const finishManualTapSync = () => {
    if (!track) return;
    if (manualStampedSet.size > 0) {
      const sorted = [...manualDraftLines].sort((a, b) => a.time - b.time);
      onSaveLyricsRaw(track.key, serializeElrc(sorted));
      onSetTrackOffset(track.key, 0);
      onToast?.(`Saved ${manualStampedSet.size} tapped lyric timestamp${manualStampedSet.size === 1 ? '' : 's'}!`);
    }
    setManualTapMode(false);
  };

  const openShareStudio = () => {
    setLyricsOptionsOpen(false);
    setShareStudioOpen(true);
  };

  if (!open || !track) return null;

  const pct = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const sourceLabel = sourceMix?.title || (track.isOnlinePreview ? '30S ONLINE PREVIEW' : track.folder);

  const compactPrimaryIdx = activeLyricIdx >= 0 ? activeLyricIdx : 0;
  const compactPrimaryLine = lyrics[compactPrimaryIdx] || null;
  const compactNextLine = lyrics[compactPrimaryIdx + 1] || null;
  const effectiveTime = smoothTime + effectiveOffset;
  const activeMotionLoop = !track.isOnlinePreview ? motionLoopUrls?.[track.key] : undefined;

  const showNpMesh = !activeMotionLoop && Boolean(settings.meshBg);

  return (
    <div
      className="fixed inset-0 z-[55] z-player-backdrop overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
      {activeMotionLoop && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          <video
            src={activeMotionLoop}
            autoPlay
            loop
            muted
            playsInline
            data-testid="np-motion-video-bg"
            className="w-full h-full object-cover opacity-40"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(14,9,11,0.52) 0%, rgba(14,9,11,0.72) 55%, rgba(14,9,11,0.96) 100%)',
            }}
          />
        </div>
      )}
      {showNpMesh && (
        <div
          aria-hidden="true"
          data-testid="np-animated-mesh-bg"
          className="pointer-events-none fixed inset-0 z-0 z-mesh-layer"
        />
      )}

      <div className="relative max-w-2xl mx-auto px-5 pb-16 pt-4 space-y-6">
        {/* Top Bar with Clickable Source Playlist / Mix Header */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse Now Playing"
            className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
              settings.lightMode
                ? 'bg-[#E8D8DD] hover:bg-[#DEC8CF] text-[#240A10]'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200'
            }`}
          >
            <ChevronDown size={22} />
          </button>

          <button
            type="button"
            onClick={onOpenSourceMix}
            aria-label={`Open source playlist ${sourceLabel}`}
            className="text-center min-w-0 px-3 py-1 rounded-xl hover:bg-white/[0.05] transition-colors group"
          >
            <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C] inline-flex items-center gap-1 max-w-[200px] truncate">
              <span className="truncate">{sourceLabel}</span>
              <ChevronRight size={11} className="shrink-0 opacity-70 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <div className="text-xs text-zinc-400 truncate mt-0.5">
              {sleepLabel ? `Sleep • ${sleepLabel}` : track.album}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenFxSheet}
            aria-label="Equalizer, Speed and Sleep Timer"
            className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
              settings.lightMode
                ? 'bg-[#E8D8DD] hover:bg-[#DEC8CF] text-[#240A10]'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200'
            }`}
          >
            <Sliders size={18} />
          </button>
        </div>

        {/* Cover Swipe — ONLY outgoing/active cover slides cleanly; incoming track stays centered underneath */}
        <div
          className="relative w-full max-w-[340px] mx-auto aspect-square overflow-hidden rounded-2xl border border-white/[0.1] bg-[#111114] touch-pan-y select-none"
          onPointerDown={(e) => {
            if (!settings.swipeToSkip) return;
            startXRef.current = e.clientX;
            setDragging(true);
          }}
          onPointerMove={(e) => {
            if (!dragging || startXRef.current === null) return;
            const raw = e.clientX - startXRef.current;
            setDragX(Math.max(-240, Math.min(240, raw)));
          }}
          onPointerUp={() => {
            if (!dragging) return;
            if (dragX < -68) onNext();
            else if (dragX > 68) onPrev();
            setDragX(0);
            setDragging(false);
            startXRef.current = null;
          }}
          onPointerCancel={() => {
            setDragX(0);
            setDragging(false);
            startXRef.current = null;
          }}
        >
          {/* Incoming Next Cover — stays centered underneath (scale 0.95 -> 1, zero horizontal shift) */}
          {nextTrack && dragX < -4 && (
            <img
              src={nextTrack.cover}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={{
                transform: `scale(${Math.min(1, 0.95 + (Math.abs(dragX) / 240) * 0.05).toFixed(3)})`,
                opacity: Math.min(1, 0.55 + Math.abs(dragX) / 220),
              }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          {/* Incoming Previous Cover — stays centered underneath (scale 0.95 -> 1, zero horizontal shift) */}
          {prevTrack && dragX > 4 && (
            <img
              src={prevTrack.cover}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={{
                transform: `scale(${Math.min(1, 0.95 + (Math.abs(dragX) / 240) * 0.05).toFixed(3)})`,
                opacity: Math.min(1, 0.55 + Math.abs(dragX) / 220),
              }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          {/* Active / Outgoing Cover — renders Motion Loop video if set, otherwise album artwork */}
          {activeMotionLoop ? (
            <video
              src={activeMotionLoop}
              autoPlay
              loop
              muted
              playsInline
              data-testid="np-motion-video-cover"
              style={{
                transform: `translate3d(${dragX}px, 0, 0)`,
                opacity: Math.max(0.25, 1 - Math.abs(dragX) / 300),
                transition: dragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
              }}
              className="relative z-10 w-full h-full object-cover"
            />
          ) : (
            <img
              src={track.cover}
              alt={track.title}
              referrerPolicy="no-referrer"
              draggable={false}
              style={{
                transform: `translate3d(${dragX}px, 0, 0)`,
                opacity: Math.max(0.25, 1 - Math.abs(dragX) / 300),
                transition: dragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
              }}
              className="relative z-10 w-full h-full object-cover"
            />
          )}
        </div>

        {/* Title, Artist & Heart/Star */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-zoned-heading text-2xl sm:text-3xl text-white truncate">
              {track.title}
            </h2>
            <p className="text-sm text-zinc-400 truncate mt-0.5">{track.artist}</p>
          </div>
          {track.isOnlinePreview ? (
            <button
              type="button"
              onClick={onToggleWishlistCurrent}
              aria-label={wishlisted ? 'Remove preview from Wishlist' : 'Save preview to Wishlist'}
              className={`min-h-[46px] min-w-[46px] rounded-full flex items-center justify-center ${
                wishlisted ? 'text-[#C2465C]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <StarIcon filled={wishlisted} size={26} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleLike}
              aria-label={liked ? 'Unlike track' : 'Like track'}
              className={`min-h-[46px] min-w-[46px] rounded-full flex items-center justify-center ${
                liked ? 'text-[#C2465C]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <HeartIcon filled={liked} size={26} />
            </button>
          )}
        </div>

        {/* Scrub Bar */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(duration || track.duration || 100))}
            step={0.5}
            value={Math.min(duration || track.duration || 100, currentTime)}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek track position"
            className="w-full z-range"
            style={{
              background: `linear-gradient(to right, var(--accent-hi) ${pct * 100}%, rgba(128,128,136,0.22) ${pct * 100}%)`,
            }}
          />
          <div className="flex justify-between font-mono-num text-[11px] text-zinc-400">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration || track.duration)}</span>
          </div>
        </div>

        {/* Main Transport */}
        <div className="flex items-center justify-between max-w-md mx-auto">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Toggle Shuffle"
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center ${
              shuffle ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ShuffleIcon size={21} />
          </button>
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous track"
            className="min-h-[48px] min-w-[48px] text-zinc-100 flex items-center justify-center"
          >
            <PrevIcon size={30} />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className={`w-16 h-16 rounded-full flex items-center justify-center transition-colors ${
              settings.lightMode
                ? 'bg-[#A8384F] text-[#FBF5F7] hover:bg-[#B5435A] z-accent-btn'
                : 'bg-white text-[#09090B] hover:bg-zinc-200 keep-dark'
            }`}
          >
            {isPlaying ? <PauseIcon size={28} /> : <PlayIcon size={28} />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="min-h-[48px] min-w-[48px] text-zinc-100 flex items-center justify-center"
          >
            <NextIcon size={30} />
          </button>
          <button
            type="button"
            disabled={Boolean(track.isOnlinePreview)}
            onClick={onToggleRepeat}
            aria-label={track.isOnlinePreview ? 'Repeat disabled on 30s Apple preview' : `Cycle Repeat Mode (${repeatMode})`}
            title={track.isOnlinePreview ? 'Disabled on 30s Apple previews' : `Repeat: ${repeatMode}`}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center ${
              track.isOnlinePreview
                ? 'text-zinc-500 opacity-35 pointer-events-none'
                : repeatMode !== 'off'
                ? 'text-[#C2465C]'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <RepeatIcon size={21} one={repeatMode === 'one'} />
          </button>
        </div>

        {/* Icon-Only Quick Controls + Rec Injector (30s preview dims -10s, +10s, Bookmark, Rec Injector while keeping layout) */}
        <div
          data-testid="np-cleaned-pill-row"
          className="flex flex-wrap items-center justify-center gap-2.5 pt-1"
        >
          <button
            type="button"
            onClick={onTogglePip}
            aria-label="Pop-Out Lyrics (PiP)"
            title="Pop-Out Lyrics"
            className="w-11 h-11 rounded-full bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.08] text-zinc-200 flex items-center justify-center"
          >
            <PipIcon size={18} />
          </button>
          <button
            type="button"
            onClick={() => setQueueOpen(true)}
            aria-label="Up Next Queue"
            title="Queue"
            className="w-11 h-11 rounded-full bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.08] text-zinc-200 flex items-center justify-center"
          >
            <QueuesIcon size={18} />
          </button>
          <button
            type="button"
            disabled={Boolean(track.isOnlinePreview)}
            onClick={() => onSkipDelta(-10)}
            aria-label="Back 10 seconds"
            title="Back 10 seconds"
            className={`w-11 h-11 rounded-full bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.08] text-zinc-200 flex items-center justify-center ${
              track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
            }`}
          >
            <SeekBack10Icon size={20} />
          </button>
          <button
            type="button"
            disabled={Boolean(track.isOnlinePreview)}
            onClick={() => onSkipDelta(10)}
            aria-label="Forward 10 seconds"
            title="Forward 10 seconds"
            className={`w-11 h-11 rounded-full bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.08] text-zinc-200 flex items-center justify-center ${
              track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
            }`}
          >
            <SeekFwd10Icon size={20} />
          </button>
          <button
            type="button"
            disabled={Boolean(track.isOnlinePreview)}
            onClick={() => setBookmarksOpen(true)}
            aria-label={`Bookmarks${bookmarks.length ? ` (${bookmarks.length})` : ''}`}
            title="Bookmarks"
            className={`relative w-11 h-11 rounded-full bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.08] text-[#C2465C] flex items-center justify-center ${
              track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
            }`}
          >
            <BookmarkIcon size={17} />
            {bookmarks.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7B1E30] text-white z-accent-btn font-mono-num text-[10px] font-bold flex items-center justify-center">
                {bookmarks.length}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={Boolean(track.isOnlinePreview)}
            onClick={onToggleRecommendationInjector}
            aria-pressed={settings.recommendationInjector}
            className={`min-h-[42px] px-3.5 rounded-full border text-xs font-medium flex items-center gap-1.5 ${
              track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
            } ${
              settings.recommendationInjector
                ? 'bg-[#7B1E30] border-[#C2465C]/60 text-white z-accent-btn'
                : 'bg-[#141418] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles size={14} />
            <span>Rec Injector: {settings.recommendationInjector ? 'ON' : 'OFF'}</span>
          </button>
          {onPlayInFlow && (
            <button
              type="button"
              data-testid="np-play-in-flow-btn"
              disabled={Boolean(track.isOnlinePreview)}
              onClick={onPlayInFlow}
              title="Hand off this track and timestamp to Flow"
              className={`min-h-[42px] px-3.5 rounded-full border text-xs font-medium flex items-center gap-1.5 bg-[#141418] hover:bg-[#7B1E30]/35 border-white/[0.08] hover:border-[#C2465C]/50 text-zinc-200 transition-colors ${
                track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
              }`}
            >
              <Play size={13} className="text-[#C2465C]" />
              <span>Play in Flow</span>
            </button>
          )}
        </div>

        {/* Compact Lyrics Card — Strictly 1–2 currently playing lines */}
        <section
          data-testid="np-compact-lyrics-card"
          className="rounded-2xl bg-[#111114] border border-white/[0.07] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LyricsNoteIcon size={18} className="text-[#C2465C]" />
              <div>
                <h3 className="font-zoned-heading text-lg text-zinc-100 leading-none">Lyrics</h3>
                <div className="font-mono-num text-[10px] text-zinc-500 mt-1">
                  {lyricsSynced ? 'SYNCED' : 'PLAIN'} • {effectiveOffset >= 0 ? '+' : ''}
                  {effectiveOffset.toFixed(2)}s
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={findingLyrics}
                onClick={handleAutoSyncLyrics}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-[#7B1E30]/50 border border-white/[0.08] text-[11px] font-medium text-zinc-200 flex items-center gap-1"
              >
                <Search size={12} />
                <span>{findingLyrics ? 'Finding...' : 'Auto-Sync'}</span>
              </button>
              <button
                type="button"
                onClick={() => setFullLyricsOpen(true)}
                aria-label="Expand fullscreen lyrics"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-white/[0.06] text-zinc-200 flex items-center justify-center"
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>

          {lyricsStatus && <div className="text-xs text-[#C2465C]">{lyricsStatus}</div>}

          <button
            type="button"
            onClick={() => setFullLyricsOpen(true)}
            className={`w-full text-left rounded-xl p-3.5 border transition-colors space-y-2 overflow-visible ${
              settings.lightMode
                ? 'bg-[#EFE3E6]/75 border-[#7B1E30]/15 hover:border-[#7B1E30]/40'
                : 'bg-white/[0.03] border-white/[0.05] hover:border-[#C2465C]/40'
            }`}
          >
            {lyrics.length === 0 ? (
              <div className={`text-xs py-2 ${settings.lightMode ? 'text-[#5C3D44]' : 'text-zinc-500'}`}>
                No local lyrics yet — tap Auto-Sync to fetch synced lyrics from LRCLIB.
              </div>
            ) : (
              <>
                {compactPrimaryLine && (
                  <div
                    className={`break-words max-w-full overflow-x-clip ${
                      isPlayerKineticOn
                        ? `text-[clamp(24px,6vw,30px)] leading-[1.16] font-bold ${
                            settings.lightMode ? 'text-[#240A10]' : 'text-white'
                          }`
                        : `font-sans text-[19px] leading-snug font-bold ${
                            settings.lightMode ? 'text-[#240A10]' : 'text-white'
                          }`
                    }`}
                  >
                    {activeLyricIdx >= 0 && isPlayerKineticOn ? (
                      <KineticEditorialLine
                        line={compactPrimaryLine}
                        lineIndex={compactPrimaryIdx}
                        nextLineTime={compactNextLine?.time}
                        effectiveTime={effectiveTime}
                        displayText={romanizedLines?.[compactPrimaryIdx] || compactPrimaryLine.text}
                        lyricsStyle={settings.lyricsStyle}
                        variant="player"
                        kineticEnabled={lyricsSynced}
                        lightMode={settings.lightMode}
                      />
                    ) : (
                      <span
                        data-testid="plain-compact-line"
                        data-kinetic-mode="off"
                        className={`font-sans font-bold ${
                          settings.lightMode ? 'text-[#240A10]' : 'text-white'
                        }`}
                      >
                        {romanizedLines?.[compactPrimaryIdx] || compactPrimaryLine.text}
                      </span>
                    )}
                  </div>
                )}
                {compactNextLine && (
                  <div
                    className={`text-sm leading-snug truncate ${
                      settings.lightMode ? 'text-[#240A10]/[0.48]' : 'text-zinc-400'
                    }`}
                  >
                    {romanizedLines?.[compactPrimaryIdx + 1] || compactNextLine.text}
                  </div>
                )}
              </>
            )}
          </button>
        </section>

        {/* Curious? Panel */}
        <section
          aria-label="Curious?"
          className="rounded-2xl bg-[#111114] border border-white/[0.07] p-4 space-y-4"
        >
          <h3 className="font-zoned-heading text-xl text-zinc-100">Curious?</h3>

          {/* • About the artist */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setBioExpanded((v) => !v)}
              aria-expanded={bioExpanded}
              className="w-full flex items-center justify-between text-left"
            >
              <span className="text-sm font-medium text-zinc-200">• About the artist</span>
              <ChevronRight
                size={16}
                className={`text-zinc-500 transition-transform ${bioExpanded ? 'rotate-90' : ''}`}
              />
            </button>
            <div className="flex items-start gap-3 pt-1">
              <div className="w-12 h-12 rounded-full overflow-hidden border border-white/[0.1] bg-[#18181D] shrink-0">
                <img
                  src={artistInfo?.photo || track.cover}
                  alt={track.artist}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-100">
                  {artistInfo?.name || track.artist}
                </div>
                <p
                  className={`text-xs text-zinc-400 mt-1 leading-relaxed ${
                    bioExpanded ? '' : 'line-clamp-2'
                  }`}
                >
                  {curiousLoading
                    ? 'Loading artist profile...'
                    : artistInfo?.bio || `${track.artist} in your Zoned library.`}
                </p>
              </div>
            </div>
          </div>

          {/* • More songs from the artist — Local/Drive + Live Apple iTunes tracks */}
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <div className="text-sm font-medium text-zinc-200">• More songs from the artist</div>
            {localArtistSongs.length === 0 && onlineArtistSongs.length === 0 ? (
              <div className="text-xs text-zinc-500">
                {curiousLoading ? 'Searching artist catalog...' : 'No additional songs found for this artist.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {localArtistSongs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onPlayTrack(t, allTracks, true)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-[#16161B] hover:bg-[#1C1C22] border border-white/[0.06] text-left transition-colors"
                  >
                    <img
                      src={t.cover}
                      alt={t.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-100 truncate">{t.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {t.album || t.artist} • {t.folder}
                      </div>
                    </div>
                    <span className="w-8 h-8 rounded-full bg-white/[0.06] text-zinc-200 flex items-center justify-center shrink-0">
                      <PlayIcon size={13} />
                    </span>
                  </button>
                ))}
                {onlineArtistSongs.map((song) => {
                  const saved = wishlistedIds.has(song.id);
                  return (
                    <div
                      key={song.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl bg-[#16161B] hover:bg-[#1C1C22] border border-white/[0.06]"
                    >
                      <button
                        type="button"
                        onClick={() => onPlayOnlinePreview(song, true)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                      >
                        <img
                          src={song.cover}
                          alt={song.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-zinc-100 truncate">{song.title}</div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {song.album || song.artist} • 30s Preview
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWishlistItem(song)}
                        aria-label={`Save ${song.title} to Wishlist`}
                        className={`min-h-[34px] min-w-[34px] flex items-center justify-center ${
                          saved ? 'text-[#C2465C]' : 'text-zinc-400'
                        }`}
                      >
                        <StarIcon filled={saved} size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* • More songs like this (Related artists/genres, remixes & duplicates filtered out; Back returns to current song) */}
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <div className="text-sm font-medium text-zinc-200">• More songs like this</div>
            <div className="space-y-1.5">
              {filteredSimilarTracks.slice(0, 6).map((sim) => {
                const saved = wishlistedIds.has(sim.id);
                return (
                  <div
                    key={sim.id}
                    className="flex items-center gap-2.5 p-2 rounded-xl bg-[#16161B] border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayOnlinePreview(sim, true)}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                    >
                      <img
                        src={sim.cover}
                        alt={sim.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {sim.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">{sim.artist}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlistItem(sim)}
                      aria-label={`Save ${sim.title} to Wishlist`}
                      className={`min-h-[34px] min-w-[34px] flex items-center justify-center ${
                        saved ? 'text-[#C2465C]' : 'text-zinc-400'
                      }`}
                    >
                      <StarIcon filled={saved} size={16} />
                    </button>
                  </div>
                );
              })}
              {!curiousLoading && filteredSimilarTracks.length === 0 && (
                <div className="text-xs text-zinc-500">No related recommendations available right now.</div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bookmarks Sheet */}
      {bookmarksOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Track Bookmarks"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookmarksOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#111114] border border-white/[0.09] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-zoned-heading text-xl text-zinc-100">Bookmarks</h3>
              <button
                type="button"
                onClick={() => setBookmarksOpen(false)}
                aria-label="Close Bookmarks"
                className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={onAddBookmarkMinus10}
              className="w-full min-h-[44px] rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold"
            >
              + Save Bookmark (-10s)
            </button>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {bookmarks.length === 0 ? (
                <div className="text-xs text-zinc-500 text-center py-4">
                  No bookmarks saved for this track yet.
                </div>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/40 border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSeekAndPlay(bm.timeSec);
                        setBookmarksOpen(false);
                      }}
                      className="flex-1 text-left flex items-center gap-3"
                    >
                      <span className="font-mono-num text-xs text-[#C2465C] font-semibold">
                        {formatTime(bm.timeSec)}
                      </span>
                      <span className="text-xs text-zinc-200 truncate">{bm.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(bm.id)}
                      aria-label="Delete bookmark"
                      className="p-1.5 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Queue Sheet — Swipe Right to Remove (+ Undo), Drag to Reorder (~250ms), Long-Press Options (~650ms) */}
      {queueOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Up Next Queue"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQueueOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[78vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111114] border border-white/[0.09] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <div>
                <h3 className="font-zoned-heading text-xl text-zinc-100">Up Next</h3>
                <p className="text-[10px] text-zinc-500">Swipe right to remove • Hold &amp; drag to reorder</p>
              </div>
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                aria-label="Close Queue"
                className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {queue.slice(Math.max(0, queueIndex)).map((qt, relIdx) => {
                const absIdx = Math.max(0, queueIndex) + relIdx;
                const isSwiping = qSwipeIdx === absIdx;
                const isDragging = qDragIdx === absIdx;
                const isDropOver = qDragOverIdx === absIdx && qDragIdx !== null && qDragIdx !== absIdx;
                return (
                  <div
                    key={`${qt.id}-${absIdx}`}
                    data-queue-abs-idx={absIdx}
                    style={{
                      transform: isSwiping ? `translate3d(${qSwipeDx}px, 0, 0)` : undefined,
                      opacity: isSwiping ? Math.max(0.35, 1 - qSwipeDx / 160) : 1,
                    }}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('button[data-q-action="true"]')) return;
                      if (qLongPressRef.current) window.clearTimeout(qLongPressRef.current);
                      qSuppressClickRef.current = false;
                      qPointerRef.current = { x: e.clientX, y: e.clientY, absIdx, mode: 'idle', moved: false };
                      qLongPressRef.current = window.setTimeout(() => {
                        if (qPointerRef.current && !qPointerRef.current.moved) {
                          qSuppressClickRef.current = true;
                          setQueueOptionsTrack({ track: qt, absIdx });
                        }
                      }, 650);
                    }}
                    onPointerMove={(e) => {
                      const p = qPointerRef.current;
                      if (!p) return;
                      const dx = e.clientX - p.x;
                      const dy = e.clientY - p.y;
                      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                        p.moved = true;
                        if (qLongPressRef.current) {
                          window.clearTimeout(qLongPressRef.current);
                          qLongPressRef.current = null;
                        }
                        if (p.mode === 'idle') {
                          if (dx > 16 && dx > Math.abs(dy) * 1.3 && relIdx > 0 && onRemoveFromQueue) {
                            p.mode = 'swipe';
                            qSuppressClickRef.current = true;
                            setQSwipeIdx(p.absIdx);
                          } else if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) && onReorderQueue) {
                            p.mode = 'drag';
                            qSuppressClickRef.current = true;
                            setQDragIdx(p.absIdx);
                            setQDragOverIdx(p.absIdx);
                          }
                        }
                      }
                      if (p.mode === 'swipe') {
                        setQSwipeDx(Math.max(0, Math.min(180, dx)));
                      } else if (p.mode === 'drag') {
                        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-queue-abs-idx]');
                        if (target) {
                          const over = Number(target.dataset.queueAbsIdx);
                          if (Number.isFinite(over)) setQDragOverIdx(over);
                        }
                      }
                    }}
                    onPointerUp={() => {
                      if (qLongPressRef.current) {
                        window.clearTimeout(qLongPressRef.current);
                        qLongPressRef.current = null;
                      }
                      const p = qPointerRef.current;
                      if (p?.mode === 'swipe' && qSwipeDx > 72 && onRemoveFromQueue) {
                        onRemoveFromQueue(p.absIdx);
                      } else if (p?.mode === 'drag' && qDragIdx !== null && qDragOverIdx !== null && qDragIdx !== qDragOverIdx && onReorderQueue) {
                        onReorderQueue(qDragIdx, qDragOverIdx);
                      }
                      qPointerRef.current = null;
                      setQSwipeIdx(null);
                      setQSwipeDx(0);
                      setQDragIdx(null);
                      setQDragOverIdx(null);
                      window.setTimeout(() => {
                        qSuppressClickRef.current = false;
                      }, 80);
                    }}
                    onPointerCancel={() => {
                      if (qLongPressRef.current) window.clearTimeout(qLongPressRef.current);
                      qPointerRef.current = null;
                      setQSwipeIdx(null);
                      setQSwipeDx(0);
                      setQDragIdx(null);
                      setQDragOverIdx(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setQueueOptionsTrack({ track: qt, absIdx });
                    }}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-xl select-none transition-colors ${
                      isDragging
                        ? 'bg-[#7B1E30]/35 border border-[#C2465C]'
                        : isDropOver
                        ? 'border-t-2 border-[#C2465C] bg-white/[0.06]'
                        : relIdx === 0
                        ? 'bg-[#7B1E30]/25 border border-[#C2465C]/40'
                        : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="text-zinc-600 cursor-grab shrink-0">
                      <GripVertical size={14} />
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (qSuppressClickRef.current) return;
                        onPlayTrack(qt, queue);
                        setQueueOpen(false);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                    >
                      <img
                        src={qt.cover}
                        alt={qt.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm text-zinc-100 truncate">{qt.title}</div>
                        <div className="text-xs text-zinc-400 truncate">{qt.artist}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      data-q-action="true"
                      onClick={() => setQueueOptionsTrack({ track: qt, absIdx })}
                      aria-label={`Options for ${qt.title}`}
                      className="w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-200 flex items-center justify-center shrink-0"
                    >
                      <MoreVertical size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Queue Track Options Mini-Menu */}
      {queueOptionsTrack && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQueueOptionsTrack(null);
          }}
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#121216] border border-white/[0.1] p-4 space-y-1.5">
            <div className="flex items-center gap-3 pb-2.5 border-b border-white/[0.07]">
              <img src={queueOptionsTrack.track.cover} alt="" className="w-10 h-10 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">{queueOptionsTrack.track.title}</div>
                <div className="text-xs text-zinc-400 truncate">{queueOptionsTrack.track.artist}</div>
              </div>
              <button
                type="button"
                onClick={() => setQueueOptionsTrack(null)}
                className="w-8 h-8 rounded-full bg-white/[0.06] text-zinc-400 flex items-center justify-center"
              >
                <X size={14} />
              </button>
            </div>
            {onPlayNext && (
              <button
                type="button"
                onClick={() => {
                  onPlayNext(queueOptionsTrack.track);
                  setQueueOptionsTrack(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-3"
              >
                <Play size={14} className="text-[#C2465C]" />
                <span>Play Next</span>
              </button>
            )}
            {onAddToPlaylist && (
              <button
                type="button"
                onClick={() => {
                  onAddToPlaylist(queueOptionsTrack.track);
                  setQueueOptionsTrack(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-3"
              >
                <ListMusic size={14} className="text-[#C2465C]" />
                <span>Add to Playlist</span>
              </button>
            )}
            {onGoToArtist && (
              <button
                type="button"
                onClick={() => {
                  onGoToArtist(queueOptionsTrack.track.artist);
                  setQueueOptionsTrack(null);
                  setQueueOpen(false);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-3"
              >
                <User size={14} className="text-[#C2465C]" />
                <span>Go to Artist</span>
              </button>
            )}
            {onFetchTrackCover && (
              <button
                type="button"
                onClick={() => {
                  onFetchTrackCover(queueOptionsTrack.track);
                  setQueueOptionsTrack(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center justify-between"
              >
                <span className="flex items-center gap-3">
                  <ImageIcon size={14} className="text-[#C2465C]" />
                  <span>Fetch Cover Online</span>
                </span>
                <span className="font-mono-num text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#7B1E30]/50 text-[#F4D3DA]">
                  PRO
                </span>
              </button>
            )}
            {onSetTrackMotionLoop && !queueOptionsTrack.track.isOnlinePreview && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMotionTargetTrack(queueOptionsTrack.track);
                    setQueueOptionsTrack(null);
                    motionInputRef.current?.click();
                  }}
                  className="flex-1 px-3.5 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-3"
                >
                  <Video size={14} className="text-[#C2465C]" />
                  <span>
                    {motionLoopUrls?.[queueOptionsTrack.track.key]
                      ? 'Replace Motion Loop (.mp4/.webm)'
                      : 'Set Motion Loop (.mp4/.webm)'}
                  </span>
                </button>
                {motionLoopUrls?.[queueOptionsTrack.track.key] && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetTrackMotionLoop(queueOptionsTrack.track, null);
                      setQueueOptionsTrack(null);
                    }}
                    className="px-2.5 py-2 rounded-xl hover:bg-red-500/15 text-[11px] text-red-400"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
            {onRemoveFromQueue && queueOptionsTrack.absIdx !== queueIndex && (
              <button
                type="button"
                onClick={() => {
                  onRemoveFromQueue(queueOptionsTrack.absIdx);
                  setQueueOptionsTrack(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-red-500/15 text-left text-xs text-red-400 flex items-center gap-3"
              >
                <Trash2 size={14} />
                <span>Remove from Queue</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hidden per-track Motion Loop file input (.mp4/.webm) */}
      <input
        ref={motionInputRef}
        type="file"
        accept="video/mp4,video/webm,.mp4,.webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0] || null;
          const target = motionTargetTrack || track;
          if (file && target && onSetTrackMotionLoop) {
            onSetTrackMotionLoop(target, file);
          }
          setMotionTargetTrack(null);
          e.target.value = '';
        }}
      />

      {/* Termux Clean Fullscreen Lyrics View */}
      {fullLyricsOpen && (
        <div
          className="fixed inset-0 z-[75] h-[100dvh] z-player-backdrop flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen Lyrics"
        >
          {activeMotionLoop && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
              <video
                src={activeMotionLoop}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover opacity-35"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(14,9,11,0.62) 0%, rgba(14,9,11,0.78) 55%, rgba(14,9,11,0.96) 100%)',
                }}
              />
            </div>
          )}
          {showNpMesh && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 z-mesh-layer"
            />
          )}
          {/* Clean Top Bar */}
          <div className="relative z-10 max-w-2xl w-full mx-auto px-4 pt-4 pb-3 space-y-3 border-b border-white/[0.07] shrink-0">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setSyncHereMode(false);
                  setManualTapMode(false);
                  setAbLoopMode(false);
                  setFullLyricsOpen(false);
                }}
                aria-label="Collapse fullscreen lyrics"
                className={`min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  settings.lightMode
                    ? 'bg-[#E8D8DD] hover:bg-[#DEC8CF] text-[#240A10]'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200'
                }`}
              >
                <ChevronDown size={20} />
              </button>

              <div className="min-w-0 flex-1 text-center">
                <div className="font-zoned-heading text-xl text-white truncate">{track.title}</div>
                <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
              </div>

              <button
                type="button"
                onClick={() => setLyricsOptionsOpen(true)}
                aria-label="Lyrics Options"
                data-testid="lyrics-options-btn"
                className={`min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  settings.lightMode
                    ? 'bg-[#E8D8DD] hover:bg-[#DEC8CF] text-[#240A10]'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200'
                }`}
              >
                <MoreVertical size={18} />
              </button>
            </div>

            {/* Strictly 3 top controls: Translate (+ language selector) • Auto-Sync • Romanize */}
            <div data-testid="fullscreen-lyrics-pills" className="flex flex-wrap items-center justify-center gap-2">
              <div
                className={`inline-flex items-center rounded-full border overflow-hidden transition-colors ${
                  track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
                } ${
                  translatedLines
                    ? settings.lightMode
                      ? 'bg-[#A8384F] border-[#BE4B63] text-[#FBF5F7] z-accent-btn'
                      : 'bg-[#7B1E30] border-[#C2465C] text-[#FBF5F7] z-accent-btn'
                    : settings.lightMode
                    ? 'bg-[var(--card)] border-[var(--hairline)] text-[#240A10]'
                    : 'bg-white/[0.05] border-white/[0.09] text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  data-testid="np-translate-btn"
                  disabled={Boolean(track.isOnlinePreview) || aiBusy !== null || lyrics.length === 0}
                  onClick={() => void handleDirectTranslate()}
                  className={`min-h-[36px] pl-3.5 pr-2.5 text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    settings.lightMode && !translatedLines
                      ? 'hover:bg-[#E4D1D6]'
                      : 'hover:bg-white/[0.08]'
                  }`}
                >
                  <Languages size={13} />
                  <span>{aiBusy === 'translate' ? 'Translating...' : translatedLines ? 'Translated' : 'Translate'}</span>
                </button>
                <span
                  className={`h-4 w-px shrink-0 ${
                    settings.lightMode && !translatedLines ? 'bg-[#7B1E30]/20' : 'bg-white/15'
                  }`}
                  aria-hidden="true"
                />
                <select
                  data-testid="np-translate-lang-select"
                  aria-label="Target translation language"
                  disabled={Boolean(track.isOnlinePreview) || aiBusy !== null || lyrics.length === 0}
                  value={translateLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as TranslateTargetLanguage;
                    setTranslateLang(nextLang);
                    void handleDirectTranslate(nextLang);
                  }}
                  className="min-h-[36px] pl-1.5 pr-2.5 bg-transparent text-[11px] font-medium text-inherit focus:outline-none cursor-pointer"
                >
                  {TRANSLATE_TARGET_LANGUAGES.map((lang) => (
                    <option
                      key={lang}
                      value={lang}
                      className={settings.lightMode ? 'bg-[#F8F3F4] text-[#240A10]' : 'bg-[#121216] text-zinc-100'}
                    >
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={findingLyrics}
                onClick={handleAutoSyncLyrics}
                className={`min-h-[36px] px-4 rounded-full text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  settings.lightMode
                    ? 'bg-[#E8D2D8] border-[#7B1E30]/35 text-[#3A0F19] hover:bg-[#DFC3CB]'
                    : 'bg-[#7B1E30]/25 border-[#C2465C]/45 text-[#F4D3DA] hover:bg-[#7B1E30]/45'
                }`}
              >
                <RefreshCw size={12} className={findingLyrics ? 'animate-spin' : ''} />
                <span>{findingLyrics ? 'Syncing...' : 'Auto-Sync'}</span>
              </button>

              <button
                type="button"
                data-testid="np-romanize-btn"
                disabled={Boolean(track.isOnlinePreview) || aiBusy !== null || lyrics.length === 0}
                onClick={handleFreeRomanize}
                className={`min-h-[36px] px-4 rounded-full text-xs font-medium border transition-colors ${
                  track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
                } ${
                  romanizeActive
                    ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                    : settings.lightMode
                    ? 'bg-[#EFE3E6] border-[#7B1E30]/22 text-[#240A10] hover:bg-[#E4D1D6]'
                    : 'bg-white/[0.05] border-white/[0.09] text-zinc-200 hover:bg-white/[0.1]'
                }`}
              >
                {aiBusy === 'romanize' ? 'Romanizing...' : romanizeActive ? 'Romanized' : 'Romanize'}
              </button>
            </div>

            {romanizeActive && romanizeUsedFallback && hasCjkOrJapaneseScript(lyrics.map((l) => l.text)) && (
              <div
                data-testid="np-cjk-romanize-caption"
                className="text-[10px] text-zinc-400/90 text-center tracking-wide"
              >
                {CJK_OFFLINE_ROMANIZE_CAPTION}
              </div>
            )}

            {syncHereMode && (
              <div className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-[#7B1E30]/25 border border-[#C2465C]/40 text-zinc-100">
                <span>Tap the lyric line you hear right now to snap timing.</span>
                <button
                  type="button"
                  onClick={() => setSyncHereMode(false)}
                  className="text-[11px] font-semibold text-[#F4D3DA] underline shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Direct Line-Tap Manual Tap-to-Sync Top Bar */}
            {manualTapMode && (
              <div
                data-testid="manual-tap-sync-bar"
                className="p-3 rounded-xl bg-[#1A1216] border border-[#C2465C]/45 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-[#E37C8F]">
                      {formatLrcTimestamp(smoothTime).replace(/^\[|\]$/g, '')}
                    </span>
                    <span className="font-mono-num text-[10px] uppercase tracking-wider text-zinc-400">
                      • {manualStampedSet.size} tapped
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300 truncate mt-0.5">
                    Tap directly on any lyric line below as it begins
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={finishManualTapSync}
                    className="px-3.5 py-2 rounded-lg bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* A-B Lyric Loop Two Side-by-Side Matte Top Tabs (Set A / Set B) */}
            {(abLoopMode || loopA !== null) && (
              <div data-testid="ab-loop-tabs" className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAbLoopMode(true);
                      setAbActiveTab('A');
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-semibold font-mono-num transition-colors ${
                      abLoopMode && abActiveTab === 'A'
                        ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                        : 'bg-[#16161B] border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    Set A ({loopA !== null ? formatTime(loopA) : '--:--'})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAbLoopMode(true);
                      setAbActiveTab('B');
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-semibold font-mono-num transition-colors ${
                      abLoopMode && abActiveTab === 'B'
                        ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                        : 'bg-[#16161B] border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    Set B ({loopB !== null ? formatTime(loopB) : '--:--'})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoopA(null);
                      setLoopB(null);
                      setAbLoopMode(false);
                      setAbActiveTab('A');
                    }}
                    className="px-3 py-2.5 rounded-xl bg-white/[0.06] text-xs font-medium text-zinc-300 hover:text-white shrink-0"
                  >
                    Clear
                  </button>
                </div>
                {abLoopMode && (
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                    <span>
                      Tap any lyric line below to set <strong className="text-[#E37C8F]">{abActiveTab}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAbLoopMode(false)}
                      className="text-[#C2465C] font-semibold"
                    >
                      Done
                    </button>
                  </div>
                )}
              </div>
            )}

            {lyricsStatus && <div className="text-xs text-center text-[#C2465C]">{lyricsStatus}</div>}
            {aiError && <div className="text-xs text-center text-rose-400">{aiError}</div>}
          </div>

          {/* Scrollable Fullscreen Lyrics Lines */}
          <div
            data-testid="np-fullscreen-lyrics-list"
            data-kinetic-mode={isPlayerKineticOn ? 'on' : 'off'}
            className="relative z-10 flex-1 overflow-y-auto max-w-2xl w-full mx-auto px-5 py-8 space-y-5"
          >
            {lyrics.length === 0 ? (
              <div className="text-sm text-zinc-500 text-center py-12">
                No lyrics loaded yet. Tap Auto-Sync above or open ⋮ Options to search LRCLIB.
              </div>
            ) : (
              (manualTapMode ? manualDraftLines : lyrics).map((line, i) => {
                const isActive = !manualTapMode && i === activeLyricIdx;
                const displayTxt = romanizedLines?.[i] || line.text;
                const isStamped = manualTapMode && manualStampedSet.has(i);
                const lineSec = Math.max(0, line.time - effectiveOffset);
                const inAbLoop =
                  loopA !== null &&
                  loopB !== null &&
                  lineSec >= loopA - 0.1 &&
                  lineSec < loopB - 0.05;

                return (
                  <button
                    key={`${i}-${line.text.slice(0, 14)}`}
                    ref={isActive ? activeFullLineRef : undefined}
                    type="button"
                    data-line-index={i}
                    data-active={isActive ? 'true' : 'false'}
                    onClick={() => handleLyricLineTap(line, i)}
                    className={`lyric-line-row block w-full text-left rounded-xl px-3 transition-all ${
                      isActive ? 'py-3.5' : 'py-1.5'
                    } ${
                      manualTapMode
                        ? isStamped
                          ? 'bg-[#7B1E30]/30 border border-[#C2465C]/60 text-white'
                          : 'bg-white/[0.02] hover:bg-white/[0.07] border border-transparent text-zinc-200'
                        : abLoopMode
                        ? inAbLoop
                          ? 'bg-[#7B1E30]/25 border border-[#C2465C]/45 text-white'
                          : 'hover:bg-white/[0.06] text-zinc-300'
                        : syncHereMode
                        ? 'hover:bg-[#7B1E30]/25 text-zinc-200'
                        : isActive
                        ? settings.lightMode
                          ? 'text-[#240A10]'
                          : 'text-white'
                        : settings.lightMode
                        ? 'text-[#240A10]/[0.45] hover:text-[#240A10]'
                        : 'text-white/[0.36] hover:text-white/75'
                    }`}
                  >
                    {manualTapMode && (
                      <div className="font-mono-num text-[10px] text-[#E37C8F] mb-1">
                        {isStamped ? `STAMPED ${formatLrcTimestamp(line.time)}` : formatLrcTimestamp(line.time)}
                      </div>
                    )}
                    <div
                      className={
                        isActive
                          ? isPlayerKineticOn
                            ? 'text-[clamp(28px,7.2vw,34px)] leading-[1.16] font-bold break-words max-w-full overflow-x-clip'
                            : `font-sans text-[22px] sm:text-[24px] leading-[1.32] font-bold break-words ${
                                settings.lightMode ? 'text-[#240A10]' : 'text-white'
                              }`
                          : 'font-sans text-[16px] font-medium leading-[1.48] break-words'
                      }
                    >
                      {isActive && isPlayerKineticOn ? (
                        <KineticEditorialLine
                          line={line}
                          lineIndex={i}
                          nextLineTime={lyrics[i + 1]?.time}
                          effectiveTime={effectiveTime}
                          displayText={displayTxt}
                          lyricsStyle={settings.lyricsStyle}
                          variant="player"
                          kineticEnabled={lyricsSynced}
                          lightMode={settings.lightMode}
                        />
                      ) : isActive ? (
                        <span
                          data-testid="plain-active-line"
                          data-kinetic-mode="off"
                          className={`font-sans font-bold ${
                            settings.lightMode ? 'text-[#240A10]' : 'text-white'
                          }`}
                        >
                          {displayTxt}
                        </span>
                      ) : (
                        <span>{displayTxt}</span>
                      )}
                    </div>
                    {romanizeActive && romanizedLines?.[i] && romanizedLines[i] !== line.text && (
                      <div
                        className={`text-xs mt-1 ${
                          settings.lightMode ? 'text-[#240A10]/[0.72]' : 'text-zinc-400'
                        }`}
                      >
                        {line.text}
                      </div>
                    )}
                    {translatedLines?.[i] && translatedLines[i] !== line.text && (
                      <div
                        className={`text-sm mt-1.5 font-medium ${
                          settings.lightMode ? 'text-[#240A10]/[0.76]' : 'text-[#E38A9B]'
                        }`}
                      >
                        {translatedLines[i]}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Compact Bottom Playback Controls inside Fullscreen Lyrics */}
          <div className="relative z-10 max-w-2xl w-full mx-auto px-5 py-3 border-t border-white/[0.07] bg-[#0D0D10] flex items-center justify-between gap-3 shrink-0">
            <span className="font-mono-num text-[11px] text-zinc-400 w-12">{formatTime(currentTime)}</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous"
                className="w-10 h-10 rounded-full text-zinc-300 flex items-center justify-center"
              >
                <PrevIcon size={22} />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-12 h-12 rounded-full bg-white text-[#09090B] flex items-center justify-center keep-dark"
              >
                {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next"
                className="w-10 h-10 rounded-full text-zinc-300 flex items-center justify-center"
              >
                <NextIcon size={22} />
              </button>
            </div>
            <span className="font-mono-num text-[11px] text-zinc-400 w-12 text-right">
              {formatTime(duration || track.duration)}
            </span>
          </div>
        </div>
      )}

      {/* ⋮ Lyrics Options Bottom Sheet — On 30s Apple previews, dim every option EXCEPT Auto-Sync */}
      {lyricsOptionsOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Lyrics Options"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLyricsOptionsOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[86dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#111114] border border-white/[0.1] p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-zoned-heading text-2xl text-white">Lyrics Options</h3>
              <button
                type="button"
                onClick={() => setLyricsOptionsOpen(false)}
                className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
              >
                <X size={16} />
              </button>
            </div>

            {/* Section 1: FINE-TUNE SYNC TIMING */}
            <div
              className={`space-y-2.5 ${
                track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-zinc-400">
                  FINE-TUNE SYNC TIMING
                </span>
                <span className="font-mono-num text-[11px] text-[#C2465C]">
                  {effectiveOffset >= 0 ? '+' : ''}
                  {effectiveOffset.toFixed(2)}s
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[-1.0, -0.5, 0, 0.5, 1.0].map((d) => (
                  <button
                    key={d}
                    type="button"
                    data-testid={`sync-nudge-${d}`}
                    onClick={() => (d === 0 ? onSetTrackOffset(track.key, 0) : nudgeOffset(d))}
                    className="py-2 rounded-xl bg-[#18181D] hover:bg-[#7B1E30]/35 border border-white/[0.08] font-mono-num text-xs text-zinc-100"
                  >
                    {d === 0 ? '0.0s' : d > 0 ? `+${d.toFixed(1)}s` : `${d.toFixed(1)}s`}
                  </button>
                ))}
              </div>
              {lyrics.length > 0 && (
                <div
                  data-testid="live-sync-preview"
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between gap-2"
                >
                  <span className="text-[11px] text-zinc-200 truncate">
                    {activeLyricIdx >= 0
                      ? romanizedLines?.[activeLyricIdx] || lyrics[activeLyricIdx]?.text
                      : 'Before first lyric line'}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#C2465C] shrink-0">
                    #{activeLyricIdx >= 0 ? activeLyricIdx + 1 : 0}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setLyricsOptionsOpen(false);
                  setSyncHereMode(true);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#18181D] hover:bg-[#1E1E25] border border-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2.5"
              >
                <Crosshair size={15} className="text-[#C2465C]" />
                <span>Snap Current Line to Playback Now</span>
              </button>
            </div>

            {/* Section 2: FIND, SYNC & EDIT (Auto-Sync stays enabled even on 30s previews!) */}
            <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2">
                FIND, SYNC &amp; EDIT
              </div>
              <button
                type="button"
                onClick={() => {
                  setLyricsOptionsOpen(false);
                  handleAutoSyncLyrics();
                }}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
              >
                <Search size={15} className="text-[#C2465C]" />
                <span>Auto-Sync Lyrics (Online — LRCLIB)</span>
              </button>
              <div className={`space-y-1.5 ${track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''}`}>
                <button
                  type="button"
                  data-testid="np-replace-lyrics-online-btn"
                  onClick={() => openVersionPicker()}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center justify-between gap-2.5"
                >
                  <span className="flex items-center gap-2.5">
                    <ListMusic size={15} className="text-[#C2465C]" />
                    <span>Replace Lyrics Online (LRCLIB)</span>
                  </span>
                  {hasLyricsOverride && (
                    <span className="font-mono-num text-[10px] text-[#E38A9B]">Custom</span>
                  )}
                </button>
                {hasLyricsOverride && onRevertLyricsToFile && (
                  <button
                    type="button"
                    data-testid="np-revert-lyrics-menu-btn"
                    onClick={() => {
                      setLyricsOptionsOpen(false);
                      onRevertLyricsToFile(track.key);
                    }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-200 flex items-center gap-2.5"
                  >
                    <RotateCcw size={14} className="text-zinc-400" />
                    <span>Revert to File Lyrics</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => requestAiAction('wordsync')}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Wand2 size={15} className="text-[#C2465C]" />
                    <span>AI Word-Sync (Vocal Audio)</span>
                  </span>
                  <span className="font-mono-num text-[10px] text-zinc-400">1 credit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLyricsOptionsOpen(false);
                    void handleFreeRomanize();
                  }}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles size={15} className="text-[#C2465C]" />
                    <span>Phonetic Romanize (Instant)</span>
                  </span>
                  <span className="font-mono-num text-[10px] text-emerald-400">Free</span>
                </button>
                <button
                  type="button"
                  onClick={startManualTapSync}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
                >
                  <Crosshair size={15} className="text-zinc-400" />
                  <span>Manual Tap-to-Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditDraftText(serializeElrc(lyrics));
                    setEditModalMode('lrc');
                    setLyricsOptionsOpen(false);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
                >
                  <Edit3 size={15} className="text-zinc-400" />
                  <span>Edit / Paste Synced LRC</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditDraftText(
                      (cachedRomanizedLines || lyrics.map((l) => l.text)).join('\n')
                    );
                    setEditModalMode('romanize');
                    setLyricsOptionsOpen(false);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
                >
                  <Languages size={15} className="text-zinc-400" />
                  <span>Edit Romanization</span>
                </button>
              </div>
            </div>

            {/* Section 3: TOOLS */}
            <div
              className={`space-y-1.5 pt-2 border-t border-white/[0.07] ${
                track.isOnlinePreview ? 'opacity-35 pointer-events-none' : ''
              }`}
            >
              <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2">
                TOOLS
              </div>
              <button
                type="button"
                onClick={() => {
                  setLyricsOptionsOpen(false);
                  setAbLoopMode(true);
                  setAbActiveTab(loopA === null ? 'A' : 'B');
                  setManualTapMode(false);
                  setSyncHereMode(false);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center justify-between"
              >
                <span className="flex items-center gap-2.5">
                  <LoopIcon size={15} className="text-[#C2465C]" />
                  <span>A-B Lyric Loop</span>
                </span>
                <span className="font-mono-num text-[10px] text-zinc-400">
                  {loopA !== null && loopB !== null
                    ? `${formatTime(loopA)}–${formatTime(loopB)}`
                    : 'Set A / B'}
                </span>
              </button>
              <button
                type="button"
                onClick={openShareStudio}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
              >
                <Share2 size={15} className="text-[#C2465C]" />
                <span>Share Lyric Card Studio</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onSetLyricsStyle(settings.lyricsStyle === 'wordpop' ? 'fullline' : 'wordpop')
                }
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center justify-between"
              >
                <span>Highlight Style</span>
                <span className="font-mono-num text-[11px] text-[#C2465C]">
                  {settings.lyricsStyle === 'wordpop' ? 'Word Pop' : 'Full Line'}
                </span>
              </button>
              {onSetTrackMotionLoop && !track.isOnlinePreview && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMotionTargetTrack(track);
                      setLyricsOptionsOpen(false);
                      motionInputRef.current?.click();
                    }}
                    className="flex-1 py-2.5 px-3.5 rounded-xl bg-[#16161B] hover:bg-[#1E1E24] text-left text-xs text-zinc-100 flex items-center gap-2.5"
                  >
                    <Video size={15} className="text-[#C2465C]" />
                    <span>
                      {motionLoopUrls?.[track.key]
                        ? 'Replace Motion Loop (.mp4/.webm)'
                        : 'Set Motion Loop (.mp4/.webm)'}
                    </span>
                  </button>
                  {motionLoopUrls?.[track.key] && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetTrackMotionLoop(track, null);
                        setLyricsOptionsOpen(false);
                      }}
                      className="px-3 py-2.5 rounded-xl bg-[#16161B] hover:bg-red-500/15 text-xs text-red-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Spotify-Style Share Lyric Card Studio */}
      <ShareLyricStudio
        open={shareStudioOpen}
        track={track}
        lyrics={lyrics}
        romanizedLines={romanizedLines}
        activeIdx={activeLyricIdx}
        lightMode={settings.lightMode}
        onClose={() => setShareStudioOpen(false)}
        onToast={onToast}
      />

      {/* Replace Lyrics Online (LRCLIB) Picker Modal */}
      {versionPickerOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Replace Lyrics Online"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVersionPickerOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[84dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111114] border border-white/[0.1] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-zoned-heading text-xl text-white">Replace Lyrics Online</h3>
                <div className="text-[11px] text-zinc-400 truncate">LRCLIB • Search &amp; pick exact version</div>
              </div>
              <button
                type="button"
                onClick={() => setVersionPickerOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center shrink-0"
              >
                <X size={15} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                openVersionPicker(versionQuery);
              }}
              className="p-3 border-b border-white/[0.06] flex gap-2"
            >
              <input
                type="text"
                value={versionQuery}
                onChange={(e) => setVersionQuery(e.target.value)}
                placeholder="Edit song title & artist to search LRCLIB..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#18181D] border border-white/[0.08] text-xs text-white outline-none focus:border-[#C2465C]/60"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold shrink-0"
              >
                Search
              </button>
            </form>
            {hasLyricsOverride && onRevertLyricsToFile && (
              <div className="px-3 py-2 border-b border-white/[0.06] bg-[#151216] flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Using saved custom/online lyrics override</span>
                <button
                  type="button"
                  data-testid="revert-file-lyrics-btn"
                  onClick={() => {
                    onRevertLyricsToFile(track.key);
                    setVersionPickerOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-medium text-[#F4D3DA] flex items-center gap-1 shrink-0"
                >
                  <RotateCcw size={11} />
                  <span>Revert to File Lyrics</span>
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {versionBusy ? (
                <div className="py-10 text-center text-xs text-zinc-400">Searching LRCLIB...</div>
              ) : versionCandidates.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  No matches found. Edit the search query above (e.g. shorter title).
                </div>
              ) : (
                versionCandidates.map((cand) => {
                  const previewLines =
                    Array.isArray(cand.snippetLines) && cand.snippetLines.length > 0
                      ? cand.snippetLines.slice(0, 2)
                      : cand.snippet
                      ? cand.snippet
                          .split(/\s*\/\s*|\r?\n/)
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 2)
                      : [];
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        onSaveLyricsRaw(track.key, cand.raw);
                        onSetTrackOffset(track.key, 0);
                        setVersionPickerOpen(false);
                        onToast?.(`Replaced lyrics with: ${cand.title}`);
                      }}
                      className="w-full p-3 rounded-xl bg-[#17171C] hover:bg-[#1F1F26] border border-white/[0.07] text-left space-y-1.5 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">{cand.title}</span>
                        <span
                          className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                            cand.synced
                              ? 'bg-[#7B1E30]/40 text-[#F4D3DA]'
                              : 'bg-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {cand.synced ? 'SYNCED' : 'PLAIN'} • {formatTime(cand.duration)}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">{cand.artist}</div>
                      {previewLines.length > 0 && (
                        <div className="pt-1 border-t border-white/[0.05] space-y-0.5">
                          {previewLines.map((pl, idx) => (
                            <div key={idx} className="text-[11px] text-zinc-500 truncate">
                              {pl}
                            </div>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit LRC / Edit Romanization Modal */}
      {editModalMode && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Lyrics"
        >
          <div className="w-full max-w-lg rounded-3xl bg-[#111114] border border-white/[0.1] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-zoned-heading text-xl text-white">
                {editModalMode === 'lrc' ? 'Edit Synced LRC' : 'Edit Romanization'}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalMode(null)}
                className="w-8 h-8 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
              >
                <X size={15} />
              </button>
            </div>
            <textarea
              rows={9}
              value={editDraftText}
              onChange={(e) => setEditDraftText(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#18181D] border border-white/[0.08] font-mono-num text-xs text-zinc-100 outline-none focus:border-[#C2465C]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModalMode(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (editModalMode === 'lrc') {
                    onSaveLyricsRaw(track.key, editDraftText);
                    onToast?.('Custom LRC saved offline');
                  } else {
                    const split = editDraftText.split(/\r?\n/);
                    onSaveRomanizedLines(track.key, split);
                    setRomanizeActive(true);
                    onToast?.('Romanization updated');
                  }
                  setEditModalMode(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#7B1E30] text-white z-accent-btn text-xs font-semibold flex items-center gap-1.5"
              >
                <Check size={14} />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Credit Confirmation Popup */}
      {pendingAi && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm AI Credit Usage"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#111114] border border-white/[0.1] p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#7B1E30]/30 border border-[#C2465C]/40 text-[#C2465C] flex items-center justify-center">
                <Sparkles size={16} />
              </span>
              <h3 className="font-zoned-heading text-xl text-white">Confirm AI Action</h3>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Use <strong className="text-white">1 AI Credit</strong> for{' '}
              <strong className="text-white">{pendingAi.label}</strong>?{' '}
              <span className="font-mono-num text-[#C2465C]">({aiCredits} remaining)</span>
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAi(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmedAi}
                className="px-4 py-2 rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold"
              >
                Use 1 Credit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
