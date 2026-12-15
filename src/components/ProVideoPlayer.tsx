import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  Volume2,
  Moon,
  Mic2,
  Subtitles,
  Repeat,
  Bookmark,
  PictureInPicture2,
  Sun,
  Search,
  Upload,
  Maximize2,
  Minimize2,
  Lock,
  Unlock,
  SkipForward,
  Music2,
  Film,
  Tv,
  Gauge,
  ThumbsUp,
  Heart,
  Meh,
  ThumbsDown,
} from 'lucide-react';
import type {
  Bookmark as VideoBookmark,
  Track,
  VideoItem,
  VideoReaction,
  ZonedSettings,
} from '../types';
import { matchSoundtrackBridge, srtToWebVtt } from '../utils/videoParser';
import { safeFetchApiJson } from '../services/dataProvider';
import { PlayIcon, SeekBack10Icon, SeekFwd10Icon } from './Icons';

interface ProVideoPlayerProps {
  video: VideoItem | null;
  allCatalog?: VideoItem[];
  tracks?: Track[];
  settings?: ZonedSettings;
  resumeSec: number;
  bookmarks: VideoBookmark[];
  privateMode: boolean;
  isWatchlisted?: boolean;
  reaction?: VideoReaction | null;
  onClose: () => void;
  onUpdateResume: (videoId: string, sec: number) => void;
  onAddBookmark: (videoId: string, timeSec: number, label: string) => void;
  onToggleWatchlist?: (video: VideoItem) => void;
  onSetReaction?: (videoId: string, reaction: VideoReaction | null) => void;
  onSelectVideo?: (video: VideoItem) => void;
  onPlayTrack?: (track: Track, queue?: Track[]) => void;
}

interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

interface TvMazeEpisode {
  id: string;
  season: number;
  number: number;
  name: string;
  airdate: string;
  runtime: number;
  summary: string;
  image?: string;
}

function parseVttCues(vtt: string): SubtitleCue[] {
  const blocks = vtt.replace(/\r\n/g, '\n').split(/\n\n+/);
  const cues: SubtitleCue[] = [];
  const toSec = (t: string) => {
    const parts = t.trim().split(':');
    if (parts.length === 3) {
      return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + parseFloat(parts[2]);
    }
    if (parts.length === 2) {
      return Number(parts[0]) * 60 + parseFloat(parts[1]);
    }
    return 0;
  };
  for (const b of blocks) {
    const lines = b.trim().split('\n');
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timeIdx].split('-->');
    const start = toSec(rawStart);
    const end = toSec((rawEnd || '').split(' ')[0]);
    const text = lines.slice(timeIdx + 1).join('\n').trim();
    if (text && end > start) cues.push({ start, end, text });
  }
  return cues;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const REACTIONS: Array<{
  id: VideoReaction;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'loved', label: 'Loved', Icon: Heart },
  { id: 'liked', label: 'Liked', Icon: ThumbsUp },
  { id: 'okayish', label: 'Okayish', Icon: Meh },
  { id: 'disappointment', label: 'Disappointment', Icon: ThumbsDown },
];

export const ProVideoPlayer: React.FC<ProVideoPlayerProps> = ({
  video,
  allCatalog = [],
  tracks = [],
  settings,
  resumeSec,
  bookmarks,
  privateMode,
  isWatchlisted = false,
  reaction = null,
  onClose,
  onUpdateResume,
  onAddBookmark,
  onToggleWatchlist,
  onSetReaction,
  onSelectVideo,
  onPlayTrack,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const voiceFilterRef = useRef<BiquadFilterNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);

  const defaultSpeed = settings?.videoDefaultSpeed || 1;
  const doubleTapStep = settings?.videoDoubleTapSeek || 10;
  const subSize = settings?.videoSubtitleSize || 'medium';
  const subBackdrop = settings?.videoSubtitleBackdrop !== false;
  const autoResume = settings?.videoAutoResume !== false;

  const [fullscreen, setFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [screenLocked, setScreenLocked] = useState(false);

  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(autoResume ? resumeSec || 0 : 0);
  const [duration, setDuration] = useState(video?.duration || 1800);
  const [speed, setSpeed] = useState<number>(defaultSpeed);
  const [volume, setVolume] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [boost200, setBoost200] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [voiceEq, setVoiceEq] = useState(false);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [gestureHud, setGestureHud] = useState<string | null>(null);
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; text: string } | null>(null);

  // Dual subtitles state
  const [subPanelOpen, setSubPanelOpen] = useState(false);
  const [primaryCues, setPrimaryCues] = useState<SubtitleCue[]>([]);
  const [secondaryCues, setSecondaryCues] = useState<SubtitleCue[]>([]);
  const [primaryLabel, setPrimaryLabel] = useState('Off');
  const [secondaryLabel, setSecondaryLabel] = useState('Off');
  const [osResults, setOsResults] = useState<
    Array<{ id: string; release: string; language: string; downloadUrl?: string }>
  >([]);
  const [osSearching, setOsSearching] = useState(false);

  // Watch Page tabs
  const [watchTab, setWatchTab] = useState<'primary' | 'secondary' | 'extras'>('primary');
  const [onlineEpisodes, setOnlineEpisodes] = useState<TvMazeEpisode[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  const pointerStartRef = useRef<{
    x: number;
    y: number;
    side: 'left' | 'right';
    startVal: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });

  const hasNativeStream = Boolean(video?.streamUrl);

  // Reset per video
  useEffect(() => {
    if (!video) return;
    setCurrentTime(autoResume ? resumeSec || 0 : 0);
    setDuration(video.duration || 1800);
    setSpeed(defaultSpeed);
    setPlaying(true);
    setWatchTab('primary');
    setOnlineEpisodes([]);
    setSelectedSeason(video.season || 1);
  }, [video?.id, autoResume, defaultSpeed]);

  // Fetch online TVMaze Episode Guide when watching a Series
  useEffect(() => {
    if (!video || video.kind !== 'series') return;
    let cancelled = false;
    setLoadingEpisodes(true);
    const seriesTitle = video.seriesName || video.title;
    safeFetchApiJson<{ episodes?: TvMazeEpisode[] }>(
      `/api/video/tvmaze/episodes?title=${encodeURIComponent(seriesTitle)}`
    )
      .then((data) => {
        if (cancelled) return;
        const eps = Array.isArray(data?.episodes) ? data.episodes : [];
        setOnlineEpisodes(eps);
        if (eps.length > 0) {
          const seasons = Array.from(new Set(eps.map((e) => e.season))).sort((a, b) => a - b);
          if (!seasons.includes(selectedSeason)) setSelectedSeason(seasons[0]);
        }
      })
      .catch(() => {
        if (!cancelled) setOnlineEpisodes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [video?.id, video?.kind, video?.seriesName, video?.title]);

  // Simulated clock when playing seed catalog title without raw MP4 stream
  useEffect(() => {
    if (!video || hasNativeStream || !playing) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        let next = prev + 0.5 * speed;
        if (loopA !== null && loopB !== null && next >= loopB) {
          next = loopA;
        }
        if (next >= duration) next = 0;
        return next;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [video, hasNativeStream, playing, duration, loopA, loopB, speed]);

  // Sync HTMLVideoElement playbackRate & volume
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
      videoRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [speed, volume]);

  // Save resume position unless Private Mode is active
  useEffect(() => {
    if (!video || privateMode || !autoResume) return;
    const id = window.setTimeout(() => {
      onUpdateResume(video.id, Math.floor(currentTime));
    }, 1500);
    return () => window.clearTimeout(id);
  }, [video, currentTime, privateMode, autoResume, onUpdateResume]);

  // Web Audio FX for native HTMLVideoElement
  const ensureAudioGraph = () => {
    if (!videoRef.current || audioCtxRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(videoRef.current);
      const voice = ctx.createBiquadFilter();
      voice.type = 'peaking';
      voice.frequency.value = 2400;
      voice.Q.value = 1.2;
      voice.gain.value = 0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 2;

      const gain = ctx.createGain();
      gain.gain.value = 1;

      source.connect(voice);
      voice.connect(comp);
      comp.connect(gain);
      gain.connect(ctx.destination);

      audioCtxRef.current = ctx;
      voiceFilterRef.current = voice;
      compressorRef.current = comp;
      gainRef.current = gain;
    } catch {
      // Fallback cleanly if media element audio graph cannot attach
    }
  };

  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = boost200 ? 2.0 : 1.0;
    if (voiceFilterRef.current) voiceFilterRef.current.gain.value = voiceEq ? 7 : 0;
    if (compressorRef.current) {
      compressorRef.current.threshold.value = nightMode ? -28 : -10;
      compressorRef.current.ratio.value = nightMode ? 8 : 2;
    }
  }, [boost200, voiceEq, nightMode]);

  // Listen for native fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setFullscreen(false);
        setScreenLocked(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Local sibling episodes for Series OR related/franchise titles for Movies
  const localEpisodes = useMemo(() => {
    if (!video || video.kind !== 'series') return [];
    const key = (video.seriesName || video.folder || video.title).toLowerCase();
    return allCatalog
      .filter(
        (v) =>
          v.kind === 'series' &&
          ((v.seriesName || '').toLowerCase() === key ||
            (v.folder || '').toLowerCase() === key ||
            v.title.toLowerCase().includes(key))
      )
      .sort((a, b) => (a.season || 1) - (b.season || 1) || (a.episode || 1) - (b.episode || 1));
  }, [video, allCatalog]);

  const nextLocalEpisode = useMemo(() => {
    if (!video || localEpisodes.length <= 1) return null;
    const idx = localEpisodes.findIndex((e) => e.id === video.id);
    if (idx >= 0 && idx + 1 < localEpisodes.length) return localEpisodes[idx + 1];
    return null;
  }, [video, localEpisodes]);

  const relatedMovies = useMemo(() => {
    if (!video) return [];
    const genreSet = new Set((video.genres || []).map((g) => g.toLowerCase()));
    return allCatalog
      .filter((v) => {
        if (v.id === video.id) return false;
        if (video.franchise && v.franchise === video.franchise) return true;
        if (video.director && video.director !== 'Unknown' && v.director === video.director)
          return true;
        return (v.genres || []).some((g) => genreSet.has(g.toLowerCase()));
      })
      .slice(0, 8);
  }, [video, allCatalog]);

  const soundtrackMatches = useMemo(
    () => (video ? matchSoundtrackBridge(video.title, video.ostKeywords, tracks) : []),
    [video, tracks]
  );

  const onlineSeasons = useMemo(
    () => Array.from(new Set(onlineEpisodes.map((e) => e.season))).sort((a, b) => a - b),
    [onlineEpisodes]
  );

  const filteredOnlineEpisodes = useMemo(
    () => onlineEpisodes.filter((e) => e.season === selectedSeason),
    [onlineEpisodes, selectedSeason]
  );

  if (!video) return null;

  const seekTo = (sec: number) => {
    const clamped = Math.max(0, Math.min(duration || 1, sec));
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const togglePlay = () => {
    ensureAudioGraph();
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
        setPlaying(true);
      } else {
        videoRef.current.pause();
        setPlaying(false);
      }
    } else {
      setPlaying((p) => !p);
    }
  };

  const toggleFullscreen = async () => {
    const next = !fullscreen;
    setFullscreen(next);
    setHudVisible(true);
    try {
      if (next && containerRef.current && containerRef.current.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Soft fullscreen layout still activates cleanly inside iframe
    }
  };

  const handleLoadSubFile = async (slot: 'primary' | 'secondary', file: File) => {
    const text = await file.text();
    const vtt = srtToWebVtt(text);
    const cues = parseVttCues(vtt);
    if (slot === 'primary') {
      setPrimaryCues(cues);
      setPrimaryLabel(file.name);
    } else {
      setSecondaryCues(cues);
      setSecondaryLabel(file.name);
    }
  };

  const handleSearchOpenSubtitles = async () => {
    setOsSearching(true);
    try {
      const data = await safeFetchApiJson<{
        items?: Array<{ id: string; release: string; language: string; downloadUrl?: string }>;
      }>(
        `/api/video/subtitles/search?q=${encodeURIComponent(video.title)}${
          video.imdbId ? `&imdb=${encodeURIComponent(video.imdbId)}` : ''
        }`
      );
      setOsResults(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setOsResults([]);
    } finally {
      setOsSearching(false);
    }
  };

  const handleToggleABLoop = () => {
    if (loopA === null) {
      setLoopA(currentTime);
    } else if (loopB === null) {
      setLoopB(Math.max(loopA + 2, currentTime));
    } else {
      setLoopA(null);
      setLoopB(null);
    }
  };

  const handlePip = async () => {
    try {
      if (videoRef.current && document.pictureInPictureEnabled) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await videoRef.current.requestPictureInPicture();
        }
      }
    } catch {
      // Ignore PiP error
    }
  };

  const cycleSpeed = () => {
    const steps = [0.75, 1, 1.25, 1.5, 2];
    const idx = steps.indexOf(speed);
    setSpeed(steps[(idx + 1) % steps.length]);
  };

  const activePrimaryText =
    primaryCues.find((c) => currentTime >= c.start && currentTime <= c.end)?.text || '';
  const activeSecondaryText =
    secondaryCues.find((c) => currentTime >= c.start && currentTime <= c.end)?.text || '';

  const subFontClass =
    subSize === 'small'
      ? 'text-xs sm:text-sm'
      : subSize === 'large'
      ? 'text-base sm:text-xl'
      : 'text-sm sm:text-base';

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screenLocked) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      side,
      startVal: side === 'left' ? brightness : volume,
      moved: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screenLocked || !pointerStartRef.current) return;
    const dy = pointerStartRef.current.y - e.clientY;
    if (Math.abs(dy) > 14) {
      pointerStartRef.current.moved = true;
      if (pointerStartRef.current.side === 'left') {
        const next = Math.max(0.4, Math.min(1.6, pointerStartRef.current.startVal + dy / 240));
        setBrightness(next);
        setGestureHud(`Brightness ${Math.round(next * 100)}%`);
      } else {
        const next = Math.max(0, Math.min(1, pointerStartRef.current.startVal + dy / 240));
        setVolume(next);
        setGestureHud(`Volume ${Math.round(next * 100)}%`);
      }
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screenLocked) {
      setHudVisible(true);
      return;
    }
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start?.moved) {
      window.setTimeout(() => setGestureHud(null), 900);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    if (now - lastTapRef.current.time < 300 && lastTapRef.current.side === side) {
      const delta = side === 'left' ? -doubleTapStep : doubleTapStep;
      seekTo(currentTime + delta);
      setSeekRipple({ side, text: `${delta > 0 ? '+' : ''}${delta}s` });
      window.setTimeout(() => setSeekRipple(null), 650);
      lastTapRef.current = { time: 0, side };
    } else {
      lastTapRef.current = { time: now, side };
      if (fullscreen) {
        setHudVisible((v) => !v);
      }
    }
  };

  const videoStage = (
    <div
      className={`relative w-full ${
        fullscreen ? 'flex-1 h-full' : 'aspect-video max-h-[44vh] sm:max-h-[52vh]'
      } bg-[#050507] overflow-hidden select-none flex items-center justify-center keep-dark`}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={() => {
        pointerStartRef.current = null;
      }}
    >
      <div
        className="w-full h-full flex items-center justify-center"
        style={{
          filter: `brightness(${brightness})${nightMode ? ' sepia(0.18) contrast(0.95)' : ''}`,
        }}
      >
        {hasNativeStream ? (
          <video
            ref={videoRef}
            src={video.streamUrl}
            autoPlay
            playsInline
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.playbackRate = speed;
              setDuration(v.duration || video.duration || 1800);
              if (autoResume && resumeSec > 0 && resumeSec < v.duration - 10) {
                v.currentTime = resumeSec;
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              if (loopA !== null && loopB !== null && t >= loopB) {
                e.currentTarget.currentTime = loopA;
              }
            }}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center p-4">
            <img
              src={video.poster}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-20 blur-md scale-105"
            />
            <div className="relative z-10 flex items-center gap-4 max-w-md bg-black/65 border border-white/[0.1] rounded-2xl p-3.5 backdrop-blur-sm">
              <img
                src={video.poster}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="w-16 h-20 sm:w-20 sm:h-24 rounded-xl object-cover shrink-0 border border-white/10"
              />
              <div className="text-left min-w-0">
                <p className="font-mono-num text-[10px] uppercase tracking-widest text-[#B86B89]">
                  Watch Stage • Interactive Preview
                </p>
                <p className="text-sm font-semibold text-white truncate mt-0.5">{video.title}</p>
                <p className="text-[11px] text-zinc-300 mt-1 line-clamp-2">
                  Connect Google Drive Zoned_Cloud or import a local file to stream full HD video.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Double-Tap Seek Ripple */}
      {seekRipple && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
            seekRipple.side === 'left' ? 'left-8' : 'right-8'
          } px-4 py-2 rounded-full bg-black/80 border border-[#B86B89]/60 font-mono-num text-sm font-bold text-white`}
        >
          {seekRipple.text}
        </div>
      )}

      {/* Gesture Brightness / Volume HUD */}
      {gestureHud && (
        <div className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-black/80 border border-white/15 text-xs font-medium text-white flex items-center gap-2">
          {gestureHud.startsWith('Brightness') ? (
            <Sun className="w-3.5 h-3.5 text-[#B86B89]" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[#B86B89]" />
          )}
          <span>{gestureHud}</span>
        </div>
      )}

      {/* Dual Subtitle Overlay */}
      {(activePrimaryText || activeSecondaryText) && (
        <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 max-w-2xl w-[92%] text-center space-y-1">
          {activeSecondaryText && (
            <p
              className={`inline-block px-2.5 py-0.5 rounded-lg text-xs text-[#E7C6D2] ${
                subBackdrop ? 'bg-black/75' : 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]'
              }`}
            >
              {activeSecondaryText}
            </p>
          )}
          {activePrimaryText && (
            <p
              className={`block px-3 py-1 rounded-lg font-medium text-white ${subFontClass} ${
                subBackdrop ? 'bg-black/80' : 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]'
              }`}
            >
              {activePrimaryText}
            </p>
          )}
        </div>
      )}

      {/* Fullscreen Top Overlay Bar */}
      {fullscreen && hudVisible && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-0 inset-x-0 px-4 py-3 bg-gradient-to-b from-black/85 to-transparent flex items-center justify-between gap-2"
        >
          {!screenLocked ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Exit landscape fullscreen"
                  className="p-2 rounded-xl bg-black/60 border border-white/15 text-white"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{video.title}</p>
                  <p className="font-mono-num text-[10px] text-[#B86B89]">
                    {speed}x • Double-tap ±{doubleTapStep}s
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setScreenLocked(true)}
                  aria-label="Lock player screen"
                  className="p-2 rounded-xl bg-black/60 border border-white/15 text-zinc-200 hover:text-white"
                >
                  <Lock className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Video Player"
                  className="p-2 rounded-xl bg-black/60 border border-white/15 text-zinc-200 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setScreenLocked(false)}
              aria-label="Unlock player screen"
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6E354B] text-xs font-semibold text-white z-accent-btn"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock Screen</span>
            </button>
          )}
        </div>
      )}

      {/* Compact Stage Bottom Transport Overlay */}
      {(!fullscreen || (hudVisible && !screenLocked)) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-0 inset-x-0 px-3 sm:px-4 py-2.5 bg-gradient-to-t from-black/90 via-black/70 to-transparent space-y-2"
        >
          <div className="flex items-center gap-2.5">
            <span className="font-mono-num text-[11px] text-zinc-300 w-11 text-right">
              {fmtTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              value={Math.min(currentTime, duration)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Video seek timeline"
              className="flex-1 accent-[#B86B89] h-1.5 cursor-pointer"
            />
            <span className="font-mono-num text-[11px] text-zinc-300 w-11">
              {fmtTime(duration)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => seekTo(currentTime - doubleTapStep)}
                aria-label={`Seek back ${doubleTapStep} seconds`}
                className="p-1.5 rounded-lg bg-white/10 text-zinc-100 hover:bg-white/20"
              >
                <SeekBack10Icon size={17} />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? 'Pause video' : 'Play video'}
                className="w-9 h-9 rounded-full bg-[#6E354B] hover:bg-[#82415A] text-white z-accent-btn flex items-center justify-center"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seekTo(currentTime + doubleTapStep)}
                aria-label={`Seek forward ${doubleTapStep} seconds`}
                className="p-1.5 rounded-lg bg-white/10 text-zinc-100 hover:bg-white/20"
              >
                <SeekFwd10Icon size={17} />
              </button>
              {nextLocalEpisode && onSelectVideo && (
                <button
                  type="button"
                  onClick={() => onSelectVideo(nextLocalEpisode)}
                  aria-label="Next Episode"
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white inline-flex items-center gap-1"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Next Ep</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleSpeed}
                aria-label="Cycle playback speed"
                className="px-2 py-1 rounded-lg bg-white/10 font-mono-num text-[11px] font-semibold text-zinc-100 hover:bg-white/20"
              >
                {speed}x
              </button>
              <button
                type="button"
                onClick={() => setSubPanelOpen((v) => !v)}
                aria-label="Subtitles"
                className={`p-1.5 rounded-lg ${
                  subPanelOpen || primaryCues.length > 0
                    ? 'bg-[#6E354B] text-white z-accent-btn'
                    : 'bg-white/10 text-zinc-200'
                }`}
              >
                <Subtitles className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handlePip}
                aria-label="Picture in Picture"
                className="p-1.5 rounded-lg bg-white/10 text-zinc-200 hover:text-white"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={fullscreen ? 'Exit landscape fullscreen' : 'Enter landscape fullscreen'}
                className="p-1.5 rounded-lg bg-[#6E354B] text-white z-accent-btn"
              >
                {fullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dual Subtitles Overlay Drawer */}
      {subPanelOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-16 right-3 z-30 w-80 max-w-[92vw] rounded-2xl bg-[#111115]/95 border border-[rgba(255,255,255,0.12)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Dual Subtitles (.srt / .vtt)
            </h3>
            <button
              type="button"
              onClick={() => setSubPanelOpen(false)}
              aria-label="Close subtitles panel"
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#19191F] cursor-pointer">
              <span className="truncate text-zinc-300">Primary: {primaryLabel}</span>
              <span className="inline-flex items-center gap-1 text-[#B86B89] shrink-0">
                <Upload className="w-3.5 h-3.5" /> Load
              </span>
              <input
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLoadSubFile('primary', f);
                }}
              />
            </label>

            <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#19191F] cursor-pointer">
              <span className="truncate text-zinc-300">Secondary: {secondaryLabel}</span>
              <span className="inline-flex items-center gap-1 text-[#B86B89] shrink-0">
                <Upload className="w-3.5 h-3.5" /> Load
              </span>
              <input
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLoadSubFile('secondary', f);
                }}
              />
            </label>

            <button
              type="button"
              onClick={handleSearchOpenSubtitles}
              disabled={osSearching}
              className="w-full py-2 rounded-xl bg-[#6E354B] hover:bg-[#7F3E57] text-xs font-medium text-white z-accent-btn inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{osSearching ? 'Searching OpenSubtitles...' : 'Search OpenSubtitles'}</span>
            </button>

            {osResults.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1 pt-1">
                {osResults.map((r) => (
                  <a
                    key={r.id}
                    href={r.downloadUrl || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2 rounded-lg bg-[#1A1A20] text-[11px] text-zinc-300 hover:text-white truncate"
                  >
                    [{r.language}] {r.release}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={containerRef}
      data-testid="pro-video-player"
      className="fixed inset-0 z-50 bg-[#0A0A0D] flex flex-col h-[100dvh] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Watch Page — ${video.title}`}
    >
      {/* Portrait Watch Page Top Header (hidden in landscape fullscreen) */}
      {!fullscreen && (
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-2.5 bg-[#0E0E12] border-b border-white/[0.07]">
          <div className="min-w-0 flex items-center gap-2">
            {video.kind === 'series' ? (
              <Tv className="w-4 h-4 text-[#B86B89] shrink-0" />
            ) : (
              <Film className="w-4 h-4 text-[#B86B89] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-[#B86B89]">
                {video.kind === 'series' ? 'Series Watch Page' : 'Cinema Watch Page'}
              </p>
              <h2 className="zoned-heading text-base sm:text-lg text-zinc-100 truncate leading-tight">
                {video.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Video Player"
            className="min-h-[36px] min-w-[36px] rounded-full bg-[#17171D] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
      )}

      {/* Sticky 16:9 Stage (or Full-Viewport Landscape Cinema) */}
      {videoStage}

      {/* Portrait Watch Page Below-Fold Details, Reactions, FX & Episode Guide */}
      {!fullscreen && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5 max-w-4xl w-full mx-auto">
          {/* Title + Meta + Watchlist */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="font-zoned-heading text-2xl sm:text-3xl text-zinc-100">
                {video.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mt-1">
                <span>{video.year}</span>
                <span>•</span>
                <span className="text-[#B86B89] font-semibold">
                  IMDb {video.imdbRating || video.rating || '8.2'}
                </span>
                {video.ottIndia?.[0] && (
                  <>
                    <span>•</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#6E354B]/25 text-[#E6C3D0]">
                      {video.ottIndia[0]}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onToggleWatchlist && (
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(video)}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                    isWatchlisted
                      ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                      : 'bg-[#16161B] border-white/[0.08] text-zinc-200'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-current' : ''}`} />
                  <span>{isWatchlisted ? 'Watchlisted' : 'Watchlist'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const t = Math.max(0, Math.floor(currentTime - 10));
                  onAddBookmark(video.id, t, `Scene @ ${fmtTime(t)}`);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#16161B] border border-white/[0.08] text-xs text-zinc-200 hover:text-white inline-flex items-center gap-1.5"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#B86B89]" />
                <span>Mark -10s</span>
              </button>
            </div>
          </div>

          {/* 4-State Reaction Bar */}
          {onSetReaction && (
            <div className="space-y-1.5">
              <p className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                YOUR REACTION
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {REACTIONS.map(({ id, label, Icon }) => {
                  const active = reaction === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSetReaction(video.id, active ? null : id)}
                      aria-pressed={active}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                          : 'bg-[#131317] border-white/[0.07] text-zinc-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pro Audio / Video FX Quick Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#15151A] border border-white/[0.08] text-xs font-mono-num text-zinc-200"
            >
              <Gauge className="w-3.5 h-3.5 text-[#B86B89]" />
              <span>Speed {speed}x</span>
            </button>
            <button
              type="button"
              onClick={() => setBoost200((v) => !v)}
              aria-pressed={boost200}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                boost200
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#15151A] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>200%</span>
            </button>
            <button
              type="button"
              onClick={() => setNightMode((v) => !v)}
              aria-pressed={nightMode}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                nightMode
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#15151A] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Night</span>
            </button>
            <button
              type="button"
              onClick={() => setVoiceEq((v) => !v)}
              aria-pressed={voiceEq}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                voiceEq
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#15151A] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" />
              <span>Voice EQ</span>
            </button>
            <button
              type="button"
              onClick={handleToggleABLoop}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                loopA !== null
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#15151A] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>
                {loopA === null ? 'A-B Loop' : loopB === null ? `A:${fmtTime(loopA)}` : 'A-B On'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubPanelOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                subPanelOpen || primaryCues.length > 0
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#15151A] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Subtitles className="w-3.5 h-3.5" />
              <span>Dual Subs</span>
            </button>
          </div>

          {/* Below-Fold Tabs (Series: Local Episodes vs Online Guide | Movie: Overview vs Related) */}
          <div
            className="flex items-center gap-1 border-b border-white/[0.07] overflow-x-auto no-scrollbar"
            role="tablist"
          >
            {(video.kind === 'series'
              ? ([
                  ['primary', `Local Episodes (${localEpisodes.length})`],
                  ['secondary', `Online Guide (${onlineEpisodes.length})`],
                  ['extras', `OST & Marks (${soundtrackMatches.length + bookmarks.length})`],
                ] as const)
              : ([
                  ['primary', 'Details & Cast'],
                  ['secondary', `Related & Franchise (${relatedMovies.length})`],
                  ['extras', `OST & Marks (${soundtrackMatches.length + bookmarks.length})`],
                ] as const)
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={watchTab === key}
                onClick={() => setWatchTab(key)}
                className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  watchTab === key
                    ? 'border-[#B86B89] text-zinc-100'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab Panel 1 */}
          {watchTab === 'primary' &&
            (video.kind === 'series' ? (
              <div className="space-y-2.5">
                {localEpisodes.length > 0 ? (
                  localEpisodes.map((ep, idx) => {
                    const isCurrent = ep.id === video.id;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => onSelectVideo?.(ep)}
                        className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors ${
                          isCurrent
                            ? 'bg-[#6E354B]/20 border-[#B86B89]/50'
                            : 'bg-[#131317] border-white/[0.06] hover:bg-[#191920]'
                        }`}
                      >
                        <span className="font-mono-num text-xs text-[#B86B89] w-12 shrink-0">
                          S{ep.season || 1}E{ep.episode || idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-zinc-100 truncate">{ep.title}</p>
                          <p className="text-xs text-zinc-400 truncate">
                            {ep.folder || 'Local Library'} • {ep.sizeMb ? `${ep.sizeMb} MB` : ep.year}
                          </p>
                        </div>
                        {isCurrent && (
                          <span className="text-[10px] font-mono-num uppercase text-[#B86B89]">
                            Playing
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <p className="text-xs text-zinc-400 p-4 rounded-2xl bg-[#131317] border border-white/[0.06]">
                    No other local episodes found for this series. Switch to the Online Guide tab to
                    browse all seasons &amp; episodes via TVMaze.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-zinc-300 leading-relaxed">{video.summary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#131317] border border-white/[0.06]">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">Director</p>
                    <p className="text-sm font-medium text-zinc-100 mt-1">
                      {video.director || 'Unknown'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#131317] border border-white/[0.06]">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">India OTT</p>
                    <p className="text-sm font-medium text-[#E4C2CF] mt-1">
                      {video.ottIndia?.length ? video.ottIndia.join(' • ') : 'Check JustWatch IN'}
                    </p>
                  </div>
                </div>
                {video.cast?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {video.cast.map((actor) => (
                      <span
                        key={actor}
                        className="px-2.5 py-1 rounded-lg bg-[#17171D] border border-white/[0.06] text-xs text-zinc-200"
                      >
                        {actor}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

          {/* Tab Panel 2 */}
          {watchTab === 'secondary' &&
            (video.kind === 'series' ? (
              <div className="space-y-3">
                {onlineSeasons.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {onlineSeasons.map((sn) => (
                      <button
                        key={sn}
                        type="button"
                        onClick={() => setSelectedSeason(sn)}
                        className={`px-3 py-1.5 rounded-xl font-mono-num text-xs font-medium border shrink-0 ${
                          selectedSeason === sn
                            ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                            : 'bg-[#141418] border-white/[0.07] text-zinc-400 hover:text-white'
                        }`}
                      >
                        Season {sn}
                      </button>
                    ))}
                  </div>
                )}

                {loadingEpisodes ? (
                  <div className="py-8 text-center text-xs text-zinc-400">
                    Loading TVMaze Episode Guide...
                  </div>
                ) : filteredOnlineEpisodes.length > 0 ? (
                  <div className="space-y-2">
                    {filteredOnlineEpisodes.map((ep) => (
                      <div
                        key={ep.id}
                        className="p-3 rounded-2xl bg-[#131317] border border-white/[0.06] flex items-start gap-3"
                      >
                        <div className="w-14 shrink-0 font-mono-num text-xs font-semibold text-[#B86B89] pt-0.5">
                          S{ep.season}E{ep.number}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-zinc-100 truncate">
                              {ep.name}
                            </p>
                            <span className="font-mono-num text-[10px] text-zinc-500 shrink-0">
                              {ep.runtime ? `${ep.runtime}m` : ''} {ep.airdate}
                            </span>
                          </div>
                          {ep.summary && (
                            <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{ep.summary}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-[#131317] border border-white/[0.06] text-xs text-zinc-400">
                    Online Episode Guide unavailable for “{video.title}” right now.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {relatedMovies.length > 0 ? (
                  relatedMovies.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectVideo?.(item)}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#131317] hover:bg-[#191920] border border-white/[0.06] text-left"
                    >
                      <img
                        src={item.poster}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-zinc-100 truncate">{item.title}</p>
                        <p className="text-xs text-zinc-400 truncate">
                          {item.year} • IMDb {item.imdbRating || item.rating}
                        </p>
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="col-span-full text-xs text-zinc-400 p-4 rounded-2xl bg-[#131317] border border-white/[0.06]">
                    No related franchise or director matches in your catalog yet.
                  </p>
                )}
              </div>
            ))}

          {/* Tab Panel 3: OST & Scene Bookmarks */}
          {watchTab === 'extras' && (
            <div className="space-y-4">
              {/* Scene Bookmarks */}
              <div className="space-y-2">
                <p className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                  SCENE BOOKMARKS ({bookmarks.length})
                </p>
                {bookmarks.length > 0 ? (
                  <div className="space-y-1.5">
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => seekTo(bm.timeSec)}
                        className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#131317] border border-white/[0.06] text-xs text-zinc-200 hover:bg-[#1A1A22]"
                      >
                        <span className="truncate">{bm.label}</span>
                        <span className="font-mono-num text-[#B86B89] shrink-0">
                          {fmtTime(bm.timeSec)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    Tap “Mark -10s” above to bookmark memorable scenes.
                  </p>
                )}
              </div>

              {/* Soundtrack Bridge */}
              <div className="space-y-2">
                <p className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-[#B86B89] flex items-center gap-1.5">
                  <Music2 className="w-3.5 h-3.5" />
                  <span>SOUNDTRACK BRIDGE</span>
                </p>
                {soundtrackMatches.length > 0 ? (
                  <div className="space-y-1.5">
                    {soundtrackMatches.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#131317] border border-white/[0.06]"
                      >
                        <img
                          src={t.cover}
                          alt={t.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-zinc-100 truncate">{t.title}</p>
                          <p className="text-xs text-zinc-400 truncate">{t.artist}</p>
                        </div>
                        {onPlayTrack && (
                          <button
                            type="button"
                            onClick={() => onPlayTrack(t, soundtrackMatches)}
                            aria-label={`Play soundtrack ${t.title}`}
                            className="w-9 h-9 rounded-full bg-[#6E354B] hover:bg-[#82415A] text-white z-accent-btn flex items-center justify-center shrink-0"
                          >
                            <PlayIcon size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    No matching OST tracks in your offline Music library yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
