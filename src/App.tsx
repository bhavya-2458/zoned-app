import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, RotateCcw, X, Plus } from 'lucide-react';
import type {
  ActiveTab,
  AppMode,
  BroadcastBannerDoc,
  BugLogEntry,
  FlowBgStyle,
  LyricLine,
  MixCollection,
  PlaylistCoverConfig,
  PlaylistVisibility,
  PublicPlaylistShare,
  Track,
  VideoItem,
  VideoReaction,
  ZonedPrefs,
  ZonedSettings,
} from './types';
import {
  DriveApiError,
  type DriveSubfolderInfo,
  SEED_FLIP_DECK,
  SEED_TRACKS,
  SEED_VIDEOS,
  buildMoodGenreMixes,
  buildSmartMixes,
  clearCachedDriveLibrary,
  clearLyricsNotFoundInSession,
  createLocalAudioTrackFromFile,
  createLocalVideoFromFile,
  deleteDriveFile,
  deletePersistedLyricsEntry,
  deleteTrackMotionLoop,
  detectTermuxBridge,
  extractDriveMp3CoverArt,
  extractLocalAudioMetadata,
  fetchDriveMediaBlobUrl,
  fetchDriveTextFile,
  fetchTermuxTracks,
  getAllCustomLyricsOverrides,
  getAllPersistedCoverDataUrls,
  getPersistedLyricsEntry,
  getTrackMotionLoopBlob,
  isDemoTrack,
  isLyricsNotFoundInSession,
  listDriveMusicSubfolders,
  listDriveZeroCasaFiles,
  listDriveZonedCloudMedia,
  loadCachedDriveLibrary,
  loadLocalPrefs,
  loadPrefsFromGoogleDrive,
  markLyricsNotFoundInSession,
  pinBlobOffline,
  prefetchDriveMediaBlobUrl,
  promoteDriveCoverPriority,
  resolveLibraryTracks,
  safeFetchApiJson,
  saveCachedDriveLibrary,
  saveLocalPrefs,
  savePersistedLyricsEntry,
  saveTrackMotionLoop,
  syncPrefsToGoogleDrive,
  withThemeCover,
} from './services/dataProvider';
import {
  clearCachedDriveToken,
  getDriveAccessToken,
  hasSavedDriveSession,
  isDriveTokenExpired,
  isDriveTokenExpiringSoon,
  signInWithGoogleDrive,
  signOutGoogle,
  subscribeAuth,
  subscribeBroadcastBanner,
  trySilentDriveTokenRefresh,
  upsertBetaCheckIn,
} from './firebase';
import { useLyricClock } from './hooks/useLyricClock';
import {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  createSeedAudioWavUrl,
  drawKineticPipFrame,
} from './utils/audioEngine';
import {
  PIP_PRESET_SPECS,
  getActiveLyricIndex,
  parseLrc,
  resolveEffectiveOffset,
  shuffleQueuePreservingCurrent,
} from './utils/lyricsEngine';
import { KineticLyrics } from './components/KineticLyrics';
import {
  NavDiscoverIcon,
  NavFlipIcon,
  NavFlowIcon,
  NavHomeIcon,
  NavLibraryIcon,
  PauseIcon,
  PlayIcon,
} from './components/Icons';
import { MusicHome } from './components/MusicHome';
import { MusicDiscover } from './components/MusicDiscover';
import { MusicFlow, type FlowHandoffPayload } from './components/MusicFlow';
import { MusicLibrary } from './components/MusicLibrary';
import { MixPlaylistDrawer } from './components/MixPlaylistDrawer';
import { MiniPlayer } from './components/MiniPlayer';
import { NowPlaying } from './components/NowPlaying';
import { RewindModal } from './components/RewindModal';
import { FocusStudio } from './components/FocusStudio';
import { PartySheet } from './components/PartySheet';
import { VideoHome } from './components/VideoHome';
import { VideoDiscover } from './components/VideoDiscover';
import { VideoFlip } from './components/VideoFlip';
import { VideoLibrary } from './components/VideoLibrary';
import { VideoDetailModal } from './components/VideoDetailModal';
import { ProVideoPlayer } from './components/ProVideoPlayer';
import { SettingsView } from './components/SettingsView';
import { OnboardingModal } from './components/OnboardingModal';
import { FeedbackModal } from './components/FeedbackModal';
import { HostDashboard } from './components/HostDashboard';
import { BroadcastBanner } from './components/BroadcastBanner';
import { BugTrackerPill } from './components/BugTrackerPill';
import { PinnedSongPickerModal } from './components/PinnedSongPickerModal';
import {
  extractCoverPalette,
  toneMapPaletteForMode,
  type AmbientWashPalette,
} from './utils/colorPalette';

const FLOW_BG_ORDER: FlowBgStyle[] = ['art', 'dynamic', 'pinned', 'burgundy', 'matte', 'amoled', 'motion'];

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const autostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  // Core persisted preferences
  const [prefs, setPrefs] = useState<ZonedPrefs>(() => loadLocalPrefs());
  const [tracks, setTracks] = useState<Track[]>(SEED_TRACKS);
  const [localVideos, setLocalVideos] = useState<VideoItem[]>(SEED_VIDEOS);

  // Mode, Tabs & Staggered Slide Transition
  const [mode, setMode] = useState<AppMode>('music');
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [slidePhase, setSlidePhase] = useState<'idle' | 'out' | 'in'>('idle');
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const lastHomeTapRef = useRef<number>(0);

  // Persistent Discover search queries (survives tab switches; cleared on tapping Discover tab again)
  const [musicSearchQuery, setMusicSearchQuery] = useState('');
  const [videoSearchQuery, setVideoSearchQuery] = useState('');
  const [discoverResetToken, setDiscoverResetToken] = useState(0);

  // Firebase Auth, Drive BYOD, Termux Bridge & Host Broadcast Banner
  const [user, setUser] = useState<User | null>(null);
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [driveDiagnostic, setDriveDiagnostic] = useState<{
    reason: string;
    message: string;
    actionHint: string;
  } | null>(null);
  const [driveScanSummary, setDriveScanSummary] = useState<string | null>(null);
  const [driveSubfolders, setDriveSubfolders] = useState<DriveSubfolderInfo[]>([]);
  const [termuxConnected, setTermuxConnected] = useState(false);
  const [broadcastBanner, setBroadcastBanner] = useState<BroadcastBannerDoc | null>(null);
  const [bannerDismissedText, setBannerDismissedText] = useState('');

  // Persisted Flow session state (strictly decoupled from Main Player session)
  const [flowMode, setFlowMode] = useState<'offline' | 'online'>('offline');
  const [flowOfflineDeckIds, setFlowOfflineDeckIds] = useState<string[]>([]);
  const [flowActiveTrackId, setFlowActiveTrackId] = useState<string | null>(null);
  const [flowInlineLyricsOpen, setFlowInlineLyricsOpen] = useState<boolean>(false);
  const [flowFullscreen, setFlowFullscreen] = useState<boolean>(false);
  const [flowSessionTrack, setFlowSessionTrack] = useState<Track | null>(null);
  const [flowSessionTime, setFlowSessionTime] = useState<number>(0);
  const [flowDuration, setFlowDuration] = useState<number>(0);
  const [flowIsPlaying, setFlowIsPlaying] = useState<boolean>(false);
  const [flowRepeatOne, setFlowRepeatOne] = useState<boolean>(false);
  const [flowAdvanceTick, setFlowAdvanceTick] = useState<number>(0);
  const [flowHandoff, setFlowHandoff] = useState<FlowHandoffPayload | null>(null);
  const lastNonFlowTabRef = useRef<ActiveTab>('home');
  const prevActiveTabRef = useRef<ActiveTab>('home');
  const activeAudioOwnerRef = useRef<'main' | 'flow'>('main');
  const audioLoadedOwnerRef = useRef<'main' | 'flow' | null>(null);
  const audioLoadedTrackKeyRef = useRef<string | null>(null);
  const flowRepeatOneRef = useRef<boolean>(false);
  const flowHandoffRef = useRef<FlowHandoffPayload | null>(null);
  flowRepeatOneRef.current = flowRepeatOne;
  flowHandoffRef.current = flowHandoff;

  // Synced per-track Romanize toggle state across NowPlaying, MusicFlow & Floating PiP
  const [romanizeEnabledMap, setRomanizeEnabledMap] = useState<Record<string, boolean>>({});
  const handleSetRomanizeActive = useCallback((trackKey: string, active: boolean) => {
    setRomanizeEnabledMap((prev) => {
      if (Boolean(prev[trackKey]) === active) return prev;
      return { ...prev, [trackKey]: active };
    });
  }, []);

  // Lyrics reload nonce (bumped when reverting a custom override back to embedded file lyrics)
  const [lyricsReloadNonce, setLyricsReloadNonce] = useState(0);

  // Main Player Playback State (never overwritten by Flow)
  const [queue, setQueue] = useState<Track[]>(SEED_TRACKS);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(() => {
    const initial = loadLocalPrefs();
    if (initial.settings.rememberLastTrack && initial.last_track_key) {
      return SEED_TRACKS.find((t) => t.key === initial.last_track_key) || SEED_TRACKS[0];
    }
    return SEED_TRACKS[0];
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(SEED_TRACKS[0].duration || 42);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');

  // Audio FX State
  const [partyBoost, setPartyBoost] = useState(false);
  const [eqBands, setEqBands] = useState<number[]>([...EQ_PRESETS.Flat.bands]);
  const [bassBoost, setBassBoost] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [slowedReverb, setSlowedReverb] = useState(false);

  // Sleep Timer State (15s gradual fade-out)
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepMode, setSleepMode] = useState<'off' | 'timer' | 'end_of_track' | 'end_of_queue'>('off');

  // Lyrics State
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [lyricsSynced, setLyricsSynced] = useState(false);

  // Overlays & Modals
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [miniDismissed, setMiniDismissed] = useState(false);
  const [activeMixDrawer, setActiveMixDrawer] = useState<MixCollection | null>(null);
  const [activeSourceMix, setActiveSourceMix] = useState<MixCollection | null>(null);
  const [liveFlipDeck, setLiveFlipDeck] = useState<VideoItem[]>(SEED_FLIP_DECK);
  const [rewindYear, setRewindYear] = useState<number | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [partySheetOpen, setPartySheetOpen] = useState(false);
  const [partyInitialTab, setPartyInitialTab] = useState<'party' | 'eq' | 'speed' | 'sleep'>('party');
  const [selectedVideoDetail, setSelectedVideoDetail] = useState<VideoItem | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoItem | null>(null);
  const [privateVideoMode, setPrivateVideoMode] = useState(false);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [onboardingKind, setOnboardingKind] = useState<'music' | 'video' | null>(() => {
    const init = loadLocalPrefs();
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return null;
    }
    return init.personal_taste.musicOnboarded ? null : 'music';
  });
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [hostDashboardOpen, setHostDashboardOpen] = useState(false);
  const [pinnedPickerOpen, setPinnedPickerOpen] = useState(false);
  const [ambientWashPalette, setAmbientWashPalette] = useState<AmbientWashPalette | null>(null);
  const [miniDynamicTint, setMiniDynamicTint] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [queueUndoToast, setQueueUndoToast] = useState<{ track: Track; index: number } | null>(null);
  const [driveReconnectBanner, setDriveReconnectBanner] = useState<{ owner: 'main' | 'flow'; track: Track | null } | null>(null);
  const [driveReconnecting, setDriveReconnecting] = useState(false);

  // Kinetic PiP state (strictly single window: native browser PiP OR free-drag in-app card, never both)
  const [pipActive, setPipActive] = useState(false);
  const [pipFallbackOpen, setPipFallbackOpen] = useState(false);
  const [pipCloseVisible, setPipCloseVisible] = useState(false);
  const pipCloseTimerRef = useRef<number | null>(null);
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 360) : 24,
    y: 20,
  }));
  const [pipScale, setPipScale] = useState<number>(1);
  const pipPinchRef = useRef<{ startDist: number; startScale: number } | null>(null);
  const pipDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const pipCardRef = useRef<HTMLDivElement | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);

  // Per-track Motion Loop videos (.mp4/.webm stored in IndexedDB)
  const [motionLoopUrls, setMotionLoopUrls] = useState<Record<string, string>>({});
  const motionLoopCheckedRef = useRef<Set<string>>(new Set());

  // PWA Install Prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwaInstalled, setPwaInstalled] = useState(false);

  // Session Bug Logs
  const [bugLogs, setBugLogs] = useState<BugLogEntry[]>([]);

  // Audio Element & Web Audio Refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqNodesRef = useRef<BiquadFilterNode[]>([]);
  const bassNodeRef = useRef<BiquadFilterNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const limiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const seedWavCacheRef = useRef<Map<string, string>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const queueUndoTimerRef = useRef<number | null>(null);
  const recCountRef = useRef<number>(0);
  const recBackStackRef = useRef<Track[]>([]);
  const playRequestIdRef = useRef<number>(0);
  const driveCoverAttemptedRef = useRef<Set<string>>(new Set());

  const pushLog = useCallback((level: BugLogEntry['level'], message: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    setBugLogs((prev) => [
      ...prev.slice(-29),
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time, level, message },
    ]);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist prefs to localStorage
  useEffect(() => {
    saveLocalPrefs(prefs);
  }, [prefs]);

  // Apply Mode, AMOLED / Pure White, Light Mode, Soft Burgundy, and Mesh classes to body
  useEffect(() => {
    document.body.dataset.mode = mode;
    document.body.classList.toggle('mode-video', mode === 'video');
    document.body.classList.toggle('amoled', Boolean(prefs.settings.amoled));
    document.body.classList.toggle('light', Boolean(prefs.settings.lightMode));
    document.body.classList.toggle('theme-light', Boolean(prefs.settings.lightMode));
    document.body.classList.toggle('bg-burgundy', Boolean(prefs.settings.burgundyWash));
    document.body.classList.toggle('mesh-active', Boolean(prefs.settings.meshBg));
  }, [
    mode,
    prefs.settings.amoled,
    prefs.settings.lightMode,
    prefs.settings.burgundyWash,
    prefs.settings.meshBg,
  ]);

  // Enrich Flip deck with real posters from live legal discovery & expanded flip deck endpoint when entering Video Mode
  useEffect(() => {
    if (mode !== 'video') return;
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (prefs.settings.tmdbKey) headers['x-tmdb-key'] = prefs.settings.tmdbKey;
    if (prefs.settings.omdbKey) headers['x-omdb-key'] = prefs.settings.omdbKey;
    Promise.allSettled([
      safeFetchApiJson<{ items?: VideoItem[] }>('/api/video/flip_deck?kind=all', { headers }),
      safeFetchApiJson<{ items?: VideoItem[] }>('/api/video/discover?kind=all', { headers }),
    ])
      .then(([flipRes, discRes]) => {
        if (cancelled) return;
        const flipItems = flipRes.status === 'fulfilled' ? flipRes.value?.items || [] : [];
        const discItems = discRes.status === 'fulfilled' ? discRes.value?.items || [] : [];
        const seen = new Set<string>();
        const merged: VideoItem[] = [];
        for (const item of [...flipItems, ...discItems, ...SEED_FLIP_DECK]) {
          const k = `${item.title.toLowerCase()}-${item.kind}`;
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(item);
        }
        if (merged.length > 0) setLiveFlipDeck(merged);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode, prefs.settings.tmdbKey, prefs.settings.omdbKey]);

  // Capture global window errors into session bug log
  useEffect(() => {
    const onErr = (e: ErrorEvent) => pushLog('error', e.message || 'Window error');
    const onRej = (e: PromiseRejectionEvent) =>
      pushLog('warn', String(e.reason?.message || e.reason || 'Unhandled rejection'));
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, [pushLog]);

  // Confirm before exit when enabled & playing
  useEffect(() => {
    if (!prefs.settings.confirmExit) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isPlaying) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [prefs.settings.confirmExit, isPlaying]);

  // PWA beforeinstallprompt listener
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPwaInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setPwaInstalled(true);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Firebase Auth, Broadcast Banner, persisted Drive OAuth (silent refresh if expired — ZERO login popup on boot)
  // + Immediate IndexedDB hydration of previously scanned Drive tracks, videos & cached covers
  useEffect(() => {
    let cancelled = false;

    const token = getDriveAccessToken();
    const shouldSilentRefresh =
      Boolean(token && isDriveTokenExpiringSoon()) ||
      (!token && (hasSavedDriveSession() || isDriveTokenExpired()));
    if (token) {
      setDriveConnected(true);
    }
    if (shouldSilentRefresh) {
      // Attempt silent GIS refresh without prompting the user; only show the 1-tap Reconnect banner if streaming hits 401/403
      trySilentDriveTokenRefresh(true)
        .then((refreshed) => {
          if (!cancelled && refreshed) {
            setDriveConnected(true);
            setDriveReconnectBanner(null);
          }
        })
        .catch(() => {});
    }

    // Hydrate scanned Drive library + persisted IndexedDB cover art + saved custom lyrics overrides immediately
    Promise.all([
      loadCachedDriveLibrary(),
      getAllPersistedCoverDataUrls(),
      getAllCustomLyricsOverrides(),
    ])
      .then(([cachedLib, coverMap, lyricsOverrides]) => {
        if (cancelled) return;
        if (lyricsOverrides && Object.keys(lyricsOverrides).length > 0) {
          setPrefs((prev) => ({
            ...prev,
            custom_lyrics: { ...lyricsOverrides, ...prev.custom_lyrics },
          }));
        }
        if (!cachedLib) return;
        const hydratedTracks = (cachedLib.tracks || []).map((t) => {
          const cachedCover = t.driveFileId ? coverMap[t.driveFileId] : undefined;
          return cachedCover ? { ...t, cover: cachedCover, hasOfficialCover: true } : t;
        });
        if (hydratedTracks.length > 0) {
          // If cached Drive tracks exist and token is missing/expiring, attempt silent background refresh once
          if (
            hydratedTracks.some((t) => Boolean(t.driveFileId)) &&
            (!getDriveAccessToken() || isDriveTokenExpiringSoon())
          ) {
            trySilentDriveTokenRefresh(true)
              .then((refreshed) => {
                if (!cancelled && refreshed) {
                  setDriveConnected(true);
                  setDriveReconnectBanner(null);
                }
              })
              .catch(() => {});
          }
          setTracks((prev) =>
            resolveLibraryTracks([...hydratedTracks, ...prev.filter((t) => !t.driveFileId)])
          );
          setQueue((prev) => {
            const realOnly = resolveLibraryTracks([...hydratedTracks, ...prev.filter((t) => !t.driveFileId)]);
            return prev.some(isDemoTrack) ? realOnly : prev;
          });
          setCurrentTrack((prev) => {
            if (prev && !isDemoTrack(prev)) return prev;
            const savedPrefs = loadLocalPrefs();
            if (savedPrefs.settings.rememberLastTrack && savedPrefs.last_track_key) {
              const hit = hydratedTracks.find((t) => t.key === savedPrefs.last_track_key);
              if (hit) return hit;
            }
            return hydratedTracks[0];
          });
          setDuration((prevDur) => hydratedTracks[0]?.duration || prevDur);
        }
        if (cachedLib.videos?.length) {
          setLocalVideos((prev) => [...cachedLib.videos, ...prev.filter((v) => !v.driveFileId)]);
        }
        if (cachedLib.subfolders?.length) {
          setDriveSubfolders(cachedLib.subfolders);
        }
        if (cachedLib.scanSummary) {
          setDriveScanSummary(cachedLib.scanSummary);
        }
      })
      .catch(() => {});

    const unsubAuth = subscribeAuth((u) => {
      setUser(u);
      if (getDriveAccessToken()) {
        setDriveConnected(true);
      }
      if (u && u.emailVerified) {
        upsertBetaCheckIn(u).catch(() => {});
      }
    });
    const unsubBanner = subscribeBroadcastBanner((b) => setBroadcastBanner(b));
    return () => {
      cancelled = true;
      unsubAuth();
      unsubBanner();
    };
  }, []);

  // Termux Local Bridge Auto-Detection
  const checkTermux = useCallback(async () => {
    const { dataSourceMode, termuxUrl } = prefs.settings;
    if (dataSourceMode === 'web') {
      setTermuxConnected(false);
      return;
    }
    const ok = await detectTermuxBridge(termuxUrl, dataSourceMode === 'termux');
    setTermuxConnected(ok);
    if (ok) {
      try {
        const bridgeTracks = await fetchTermuxTracks(termuxUrl);
        if (bridgeTracks.length > 0) {
          const clean = resolveLibraryTracks(bridgeTracks);
          setTracks(clean);
          setQueue((prev) => (prev.some(isDemoTrack) ? clean : prev));
          setCurrentTrack((prev) => (!prev || isDemoTrack(prev) ? clean[0] : prev));
          pushLog('info', `Termux Bridge loaded ${clean.length} tracks.`);
        }
      } catch (err: any) {
        pushLog('warn', err?.message || 'Termux track fetch failed');
      }
    }
  }, [prefs.settings.dataSourceMode, prefs.settings.termuxUrl, pushLog]);

  useEffect(() => {
    checkTermux();
  }, [checkTermux]);

  // Helper to update settings cleanly
  const updateSettings = useCallback((patch: Partial<ZonedSettings>) => {
    setPrefs((prev) => ({
      ...prev,
      lyrics_offset: patch.lyricsOffset !== undefined ? patch.lyricsOffset : prev.lyrics_offset,
      lyrics_style: patch.lyricsStyle !== undefined ? patch.lyricsStyle : prev.lyrics_style,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  // Audio Graph Setup: source -> 10-band EQ -> Bass -> Gain -> Soft-Limiter (DynamicsCompressorNode) -> destination
  // Placing the soft-limiter AFTER gain & EQ eliminates digital clipping/crackling on Bass Boost & Party Mode!
  const ensureAudioFx = useCallback(() => {
    const el = audioRef.current;
    if (!el || audioCtxRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);

      const filters = EQ_FREQUENCIES.map((freq) => {
        const f = ctx.createBiquadFilter();
        f.type = 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.2;
        f.gain.value = 0;
        return f;
      });

      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 90;
      bass.gain.value = 0;

      const gain = ctx.createGain();
      gain.gain.value = 1;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.1;

      let node: AudioNode = source;
      for (const f of filters) {
        node.connect(f);
        node = f;
      }
      node.connect(bass);
      bass.connect(gain);
      gain.connect(limiter);
      limiter.connect(ctx.destination);

      audioCtxRef.current = ctx;
      eqNodesRef.current = filters;
      bassNodeRef.current = bass;
      gainNodeRef.current = gain;
      limiterNodeRef.current = limiter;
    } catch {
      // Fallback safely if CORS/media element blocks Web Audio
    }
  }, []);

  // Sync EQ, Bass, Party Boost, and Speed / Slowed+Reverb cleanly via smooth Web Audio target ramps
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const now = ctx ? ctx.currentTime : 0;
    eqNodesRef.current.forEach((node, idx) => {
      if (ctx) {
        node.gain.setTargetAtTime(eqBands[idx] || 0, now, 0.02);
      } else {
        node.gain.value = eqBands[idx] || 0;
      }
    });
    if (bassNodeRef.current) {
      if (ctx) {
        bassNodeRef.current.gain.setTargetAtTime(bassBoost, now, 0.02);
      } else {
        bassNodeRef.current.gain.value = bassBoost;
      }
    }
    const sleepScale =
      sleepMode === 'timer' && sleepRemainingSec !== null && sleepRemainingSec <= 15
        ? Math.max(0, sleepRemainingSec / 15)
        : 1;
    if (gainNodeRef.current && ctx) {
      const targetGain = (partyBoost ? 1.75 : 1.0) * sleepScale;
      gainNodeRef.current.gain.setTargetAtTime(targetGain, now, 0.04);
    }
    if (audioRef.current) {
      audioRef.current.playbackRate = slowedReverb ? 0.85 : playbackSpeed;
      // Only touch element volume when Web Audio graph isn't attached so gain & volume never collide
      if (!gainNodeRef.current) {
        audioRef.current.volume = sleepScale;
      } else {
        audioRef.current.volume = 1;
      }
    }
  }, [eqBands, bassBoost, partyBoost, playbackSpeed, slowedReverb, sleepMode, sleepRemainingSec]);

  // Resolve playable URL for any Track (local, Drive, Termux, online preview, or offline WAV seed)
  const resolveTrackUrl = useCallback(async (track: Track): Promise<string> => {
    if (track.streamUrl) return track.streamUrl;
    if (track.previewUrl) return track.previewUrl;
    if (track.driveFileId) {
      return await fetchDriveMediaBlobUrl(track.driveFileId);
    }
    const cached = seedWavCacheRef.current.get(track.key);
    if (cached) return cached;
    const wavUrl = createSeedAudioWavUrl(track.key, Math.min(44, track.duration || 40));
    seedWavCacheRef.current.set(track.key, wavUrl);
    return wavUrl;
  }, []);

  // Extract embedded ID3 cover art for Google Drive audio files (high-priority visible tracks jump straight to front of 5-concurrent queue)
  const maybeExtractDriveCover = useCallback(
    (track: Track, priority = true) => {
      if (!track.driveFileId || track.hasOfficialCover) return;
      if (prefs.custom_track_covers?.[track.key]) return;
      if (driveCoverAttemptedRef.current.has(track.driveFileId)) {
        // Even if already queued by background trickle, promote visible/active tracks to the front immediately
        if (priority) {
          promoteDriveCoverPriority(track.driveFileId);
        }
        return;
      }
      driveCoverAttemptedRef.current.add(track.driveFileId);
      const fileId = track.driveFileId;
      extractDriveMp3CoverArt(fileId, priority)
        .then((coverUrl) => {
          if (!coverUrl) {
            // Allow retry later if we were temporarily unauthenticated
            if (!getDriveAccessToken()) {
              driveCoverAttemptedRef.current.delete(fileId);
            }
            return;
          }
          setTracks((prev) =>
            prev.map((t) =>
              t.driveFileId === fileId
                ? { ...t, cover: coverUrl, hasOfficialCover: true }
                : t
            )
          );
          setCurrentTrack((prev) =>
            prev && prev.driveFileId === fileId
              ? { ...prev, cover: coverUrl, hasOfficialCover: true }
              : prev
          );
          setActiveMixDrawer((prev) => {
            if (!prev || !prev.tracks.some((t) => t.driveFileId === fileId)) return prev;
            return {
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.driveFileId === fileId
                  ? { ...t, cover: coverUrl, hasOfficialCover: true }
                  : t
              ),
            };
          });
        })
        .catch(() => {
          driveCoverAttemptedRef.current.delete(fileId);
        });
    },
    [prefs.custom_track_covers]
  );

  // 5-concurrent background trickle queue: gradually fetches official ID3 covers for Drive tracks (visible rows jump ahead via priority=true)
  useEffect(() => {
    const driveNeedingCover = tracks.filter((t) => t.driveFileId && !t.hasOfficialCover);
    if (driveNeedingCover.length === 0) return;
    driveNeedingCover.forEach((t) => {
      maybeExtractDriveCover(t, false);
    });
  }, [tracks, driveConnected, maybeExtractDriveCover]);

  // Play a specific track in MAIN PLAYER session (never overwrites Flow session)
  const playTrack = useCallback(
    async (
      track: Track,
      contextList?: Track[],
      autoPlay = true,
      options?: { startAtSec?: number; pushToBackStack?: boolean; reuseIfSame?: boolean }
    ) => {
      activeAudioOwnerRef.current = 'main';
      setFlowIsPlaying(false);

      const list = contextList && contextList.length > 0 ? contextList : tracks;
      const idx = list.findIndex((t) => t.id === track.id || t.key === track.key);

      // Seamless audio handoff: reuse active global <audio> stream ONLY if the exact same track is loaded
      const existingEl = audioRef.current;
      if (
        options?.reuseIfSame &&
        audioLoadedTrackKeyRef.current === track.key &&
        existingEl &&
        existingEl.src
      ) {
        audioLoadedOwnerRef.current = 'main';
        if (contextList && contextList.length > 0) {
          setQueue(list);
          setQueueIndex(idx >= 0 ? idx : 0);
        }
        setCurrentTrack(track);
        if (typeof options.startAtSec === 'number' && Math.abs(existingEl.currentTime - options.startAtSec) > 1.2) {
          try {
            existingEl.currentTime = Math.max(0, options.startAtSec);
          } catch {}
        }
        setCurrentTime(existingEl.currentTime || options.startAtSec || 0);
        if (Number.isFinite(existingEl.duration) && existingEl.duration > 0) {
          setDuration(existingEl.duration);
        } else {
          setDuration(track.duration || 40);
        }
        setMiniDismissed(false);
        if (autoPlay) {
          if (existingEl.paused) {
            ensureAudioFx();
            if (audioCtxRef.current?.state === 'suspended') {
              audioCtxRef.current.resume().catch(() => {});
            }
            existingEl
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          } else {
            setIsPlaying(true);
          }
        }
        return;
      }

      const reqId = ++playRequestIdRef.current;

      if (options?.pushToBackStack && currentTrack && currentTrack.key !== track.key) {
        recBackStackRef.current = [...recBackStackRef.current.slice(-14), currentTrack];
      }

      if (prefs.settings.queueTapBehavior === 'merge' && currentTrack && !contextList) {
        setQueue((prev) => {
          const next = [...prev];
          next.splice(queueIndex + 1, 0, track);
          return next;
        });
        setQueueIndex((prev) => prev + 1);
      } else {
        setQueue(list);
        setQueueIndex(idx >= 0 ? idx : 0);
      }

      const startSec = Math.max(0, options?.startAtSec || 0);
      setCurrentTrack(track);
      setCurrentTime(startSec);
      setDuration(track.duration || 40);
      setMiniDismissed(false);

      // Lazily inspect ID3 cover if Google Drive audio track
      maybeExtractDriveCover(track);

      // Pause existing audio immediately so track switching never keeps old audio running
      if (existingEl && !existingEl.paused) {
        existingEl.pause();
      }

      // Update play counts & 3-day listening history
      const now = Date.now();
      const yearStr = String(new Date().getFullYear());
      setPrefs((prev) => ({
        ...prev,
        last_track_key: track.key,
        last_track_time: startSec,
        plays: { ...prev.plays, [track.key]: (prev.plays[track.key] || 0) + 1 },
        yearly_plays: {
          ...prev.yearly_plays,
          [yearStr]: {
            ...(prev.yearly_plays[yearStr] || {}),
            [track.key]: ((prev.yearly_plays[yearStr] || {})[track.key] || 0) + 1,
          },
        },
        history: [
          {
            trackKey: track.key,
            trackId: track.id,
            title: track.title,
            artist: track.artist,
            cover: track.cover,
            playedAt: now,
            durationSec: track.duration || 180,
          },
          ...prev.history.filter((h) => now - h.playedAt <= 4 * 86400_000).slice(0, 80),
        ],
      }));

      try {
        const src = await resolveTrackUrl(track);
        if (reqId !== playRequestIdRef.current) return;
        const el = audioRef.current;
        if (el) {
          el.pause();
          el.src = src;
          audioLoadedOwnerRef.current = 'main';
          audioLoadedTrackKeyRef.current = track.key;
          el.load();
          if (startSec > 0) {
            const applySeek = () => {
              try {
                el.currentTime = Math.min(startSec, Math.max(0, (el.duration || startSec) - 0.2));
              } catch {}
            };
            if (el.readyState >= 1) applySeek();
            else el.addEventListener('loadedmetadata', applySeek, { once: true });
          } else {
            el.currentTime = 0;
          }
          if (autoPlay) {
            ensureAudioFx();
            const ctx = audioCtxRef.current;
            if (ctx?.state === 'suspended') {
              ctx.resume().catch(() => {});
            }
            // Safe Web Audio crossfade gain ramp (zero volume collisions / crackling)
            if (prefs.settings.crossfadeEnabled && gainNodeRef.current && ctx) {
              const targetGain = partyBoost ? 1.75 : 1.0;
              const fadeDur = Math.max(0.15, Math.min(1.4, (prefs.settings.crossfadeSec || 2) * 0.35));
              const nowT = ctx.currentTime;
              gainNodeRef.current.gain.cancelScheduledValues(nowT);
              gainNodeRef.current.gain.setValueAtTime(0.06, nowT);
              gainNodeRef.current.gain.linearRampToValueAtTime(targetGain, nowT + fadeDur);
            }
            await el.play();
            if (reqId === playRequestIdRef.current) {
              setIsPlaying(true);
              setDriveReconnectBanner(null);
            }
          }
        }
      } catch (err: any) {
        if (reqId === playRequestIdRef.current) {
          if (err instanceof DriveApiError && (err.status === 401 || err.status === 403)) {
            clearCachedDriveToken();
            setDriveConnected(false);
            setDriveReconnectBanner({ owner: 'main', track });
          }
          pushLog('warn', `Audio play notice: ${err?.message || 'user gesture required'}`);
          setIsPlaying(false);
        }
      }
    },
    [
      tracks,
      prefs.settings.queueTapBehavior,
      prefs.settings.crossfadeEnabled,
      prefs.settings.crossfadeSec,
      partyBoost,
      currentTrack,
      queueIndex,
      resolveTrackUrl,
      ensureAudioFx,
      pushLog,
      maybeExtractDriveCover,
      showToast,
    ]
  );

  // Play a specific track in FLOW session ONLY (never mutates Main Player's currentTrack/currentTime/queue!)
  const playFlowSessionTrack = useCallback(
    async (
      track: Track,
      options?: { startAtSec?: number; reuseIfSame?: boolean; autoPlay?: boolean }
    ) => {
      activeAudioOwnerRef.current = 'flow';
      setIsPlaying(false);
      const autoPlay = options?.autoPlay !== false;
      const startSec = Math.max(0, options?.startAtSec || 0);
      setFlowSessionTrack(track);
      setFlowSessionTime(startSec);
      setFlowDuration(track.duration || 40);

      maybeExtractDriveCover(track);

      const existingEl = audioRef.current;
      // Seamless stream reuse (e.g. returning to Flow or explicit Play in Flow handoff)
      if (
        options?.reuseIfSame &&
        audioLoadedTrackKeyRef.current === track.key &&
        existingEl &&
        existingEl.src
      ) {
        audioLoadedOwnerRef.current = 'flow';
        if (startSec > 0 && Math.abs(existingEl.currentTime - startSec) > 1.2) {
          try {
            existingEl.currentTime = startSec;
          } catch {}
        }
        setFlowSessionTime(existingEl.currentTime || startSec);
        if (Number.isFinite(existingEl.duration) && existingEl.duration > 0) {
          setFlowDuration(existingEl.duration);
        }
        if (autoPlay) {
          ensureAudioFx();
          if (audioCtxRef.current?.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
          if (existingEl.paused) {
            existingEl
              .play()
              .then(() => {
                if (activeAudioOwnerRef.current === 'flow') setFlowIsPlaying(true);
              })
              .catch(() => setFlowIsPlaying(false));
          } else {
            setFlowIsPlaying(true);
          }
        }
        return;
      }

      const reqId = ++playRequestIdRef.current;
      if (existingEl && !existingEl.paused) {
        existingEl.pause();
      }

      try {
        const src = await resolveTrackUrl(track);
        if (reqId !== playRequestIdRef.current || activeAudioOwnerRef.current !== 'flow') return;
        const el = audioRef.current;
        if (!el) return;
        el.pause();
        el.src = src;
        audioLoadedOwnerRef.current = 'flow';
        audioLoadedTrackKeyRef.current = track.key;
        el.load();
        if (startSec > 0) {
          const applySeek = () => {
            try {
              el.currentTime = Math.min(startSec, Math.max(0, (el.duration || startSec) - 0.2));
            } catch {}
          };
          if (el.readyState >= 1) applySeek();
          else el.addEventListener('loadedmetadata', applySeek, { once: true });
        } else {
          el.currentTime = 0;
        }
        if (autoPlay) {
          ensureAudioFx();
          if (audioCtxRef.current?.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
          await el.play();
          if (reqId === playRequestIdRef.current && activeAudioOwnerRef.current === 'flow') {
            setFlowIsPlaying(true);
            setDriveReconnectBanner(null);
          }
        }
      } catch (err: any) {
        if (reqId === playRequestIdRef.current) {
          if (err instanceof DriveApiError && (err.status === 401 || err.status === 403)) {
            clearCachedDriveToken();
            setDriveConnected(false);
            setDriveReconnectBanner({ owner: 'flow', track });
          }
          setFlowIsPlaying(false);
        }
      }
    },
    [ensureAudioFx, maybeExtractDriveCover, resolveTrackUrl]
  );

  // Direct 1-tap Reconnect from the player/Flow session-expired banner — resumes the blocked track in place
  const handleReconnectDriveAndResume = useCallback(async () => {
    if (driveReconnecting) return;
    const pending = driveReconnectBanner;
    setDriveReconnecting(true);
    try {
      const res = await signInWithGoogleDrive(false);
      if (res.user) setUser(res.user);
      setDriveConnected(true);
      setDriveDiagnostic(null);
      setDriveReconnectBanner(null);
      showToast('Google Drive reconnected');
      if (pending?.track) {
        if (pending.owner === 'flow') {
          void playFlowSessionTrack(pending.track, { startAtSec: flowSessionTime, autoPlay: true });
        } else {
          void playTrack(pending.track, undefined, true);
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not reconnect Google Drive — please try again.');
    } finally {
      setDriveReconnecting(false);
    }
  }, [driveReconnecting, driveReconnectBanner, flowSessionTime, playFlowSessionTrack, playTrack, showToast]);

  const toggleFlowPlay = useCallback(async () => {
    const el = audioRef.current;
    if (!el || !flowSessionTrack) return;
    activeAudioOwnerRef.current = 'flow';
    if (
      !el.src ||
      audioLoadedOwnerRef.current !== 'flow' ||
      audioLoadedTrackKeyRef.current !== flowSessionTrack.key
    ) {
      await playFlowSessionTrack(flowSessionTrack, { startAtSec: flowSessionTime, autoPlay: true });
      return;
    }
    if (el.paused) {
      ensureAudioFx();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      el.play()
        .then(() => setFlowIsPlaying(true))
        .catch(() => setFlowIsPlaying(false));
    } else {
      el.pause();
      setFlowIsPlaying(false);
    }
  }, [ensureAudioFx, flowSessionTime, flowSessionTrack, playFlowSessionTrack]);

  const seekFlow = useCallback((sec: number) => {
    const clamped = Math.max(0, sec);
    setFlowSessionTime(clamped);
    if (audioRef.current && audioLoadedOwnerRef.current === 'flow') {
      audioRef.current.currentTime = clamped;
    }
  }, []);

  const seekFlowAndPlay = useCallback(
    async (sec: number) => {
      const el = audioRef.current;
      if (!el || !flowSessionTrack) return;
      const clamped = Math.max(0, Math.min(flowDuration || flowSessionTrack.duration || 300, sec));
      activeAudioOwnerRef.current = 'flow';
      if (
        !el.src ||
        audioLoadedOwnerRef.current !== 'flow' ||
        audioLoadedTrackKeyRef.current !== flowSessionTrack.key
      ) {
        await playFlowSessionTrack(flowSessionTrack, { startAtSec: clamped, autoPlay: true });
        return;
      }
      el.currentTime = clamped;
      setFlowSessionTime(clamped);
      if (el.paused) {
        ensureAudioFx();
        if (audioCtxRef.current?.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        el.play()
          .then(() => setFlowIsPlaying(true))
          .catch(() => {});
      }
    },
    [ensureAudioFx, flowDuration, flowSessionTrack, playFlowSessionTrack]
  );

  // Explicit "Play in Flow" button from Main Player (NowPlaying) — ONLY path that hands Main -> Flow
  const handlePlayInFlow = useCallback(() => {
    if (!currentTrack || currentTrack.isOnlinePreview) return;
    const liveTime =
      audioRef.current &&
      audioLoadedOwnerRef.current === 'main' &&
      audioLoadedTrackKeyRef.current === currentTrack.key
        ? audioRef.current.currentTime
        : currentTime;
    setCurrentTime(liveTime);
    setFlowHandoff({
      track: currentTrack,
      startAtSec: liveTime,
      token: Date.now(),
    });
    setNowPlayingOpen(false);
    setMode('music');
    setActiveTab('flow');
  }, [currentTrack, currentTime]);

  const togglePlay = useCallback(async () => {
    const el = audioRef.current;
    if (!el || !currentTrack) return;
    activeAudioOwnerRef.current = 'main';
    setFlowIsPlaying(false);
    if (
      !el.src ||
      audioLoadedOwnerRef.current !== 'main' ||
      audioLoadedTrackKeyRef.current !== currentTrack.key
    ) {
      await playTrack(currentTrack, queue, true, { startAtSec: currentTime });
      return;
    }
    if (el.paused) {
      setMiniDismissed(false);
      ensureAudioFx();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [currentTrack, currentTime, playTrack, queue, ensureAudioFx]);

  const seekAndPlay = useCallback(
    async (sec: number) => {
      const el = audioRef.current;
      if (!el || !currentTrack) return;
      const clamped = Math.max(0, Math.min(duration || 300, sec));
      activeAudioOwnerRef.current = 'main';
      setFlowIsPlaying(false);
      if (
        !el.src ||
        audioLoadedOwnerRef.current !== 'main' ||
        audioLoadedTrackKeyRef.current !== currentTrack.key
      ) {
        await playTrack(currentTrack, queue, true, { startAtSec: clamped });
        return;
      }
      el.currentTime = clamped;
      setCurrentTime(clamped);
      setMiniDismissed(false);
      if (el.paused) {
        ensureAudioFx();
        if (audioCtxRef.current?.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
      }
    },
    [currentTrack, duration, playTrack, queue, ensureAudioFx]
  );

  const pauseMainAudio = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setFlowIsPlaying(false);
  }, []);

  // Background Next-Track Pre-Buffer: pre-fetches upcoming Drive blob / warms stream & seed WAV so track switching is near-instant
  useEffect(() => {
    if (!queue.length || queueIndex < 0) return;
    const nextIdx = queueIndex + 1 < queue.length ? queueIndex + 1 : repeatMode === 'all' ? 0 : -1;
    if (nextIdx < 0 || nextIdx === queueIndex) return;
    const upcoming = queue[nextIdx];
    if (!upcoming) return;

    if (upcoming.driveFileId) {
      prefetchDriveMediaBlobUrl(upcoming.driveFileId);
    } else if (upcoming.streamUrl || upcoming.previewUrl) {
      const pre = preloadAudioRef.current;
      const nextSrc = upcoming.streamUrl || upcoming.previewUrl || '';
      if (pre && nextSrc && pre.src !== nextSrc) {
        pre.src = nextSrc;
        pre.load();
      }
    } else if (!seedWavCacheRef.current.has(upcoming.key)) {
      const wavUrl = createSeedAudioWavUrl(upcoming.key, Math.min(44, upcoming.duration || 40));
      seedWavCacheRef.current.set(upcoming.key, wavUrl);
    }
  }, [queue, queueIndex, repeatMode, currentTrack?.id]);

  // Video Player Audio Leak Guard: keep Music playing while browsing Video Mode, pause ONLY when a video actually plays
  useEffect(() => {
    if (Boolean(playingVideo)) {
      pauseMainAudio();
    }
  }, [playingVideo, pauseMainAudio]);

  // Per-track Motion Loop (.mp4/.webm) loader & setter (stored persistently in IndexedDB)
  const ensureTrackMotionLoopLoaded = useCallback((trackKey?: string) => {
    if (!trackKey || motionLoopCheckedRef.current.has(trackKey)) return;
    motionLoopCheckedRef.current.add(trackKey);
    getTrackMotionLoopBlob(trackKey)
      .then((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setMotionLoopUrls((prev) => ({ ...prev, [trackKey]: url }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (currentTrack?.key) ensureTrackMotionLoopLoaded(currentTrack.key);
  }, [currentTrack?.key, ensureTrackMotionLoopLoaded]);

  const handleSetTrackMotionLoop = useCallback(
    async (track: Track, file: File | null) => {
      if (!file) {
        await deleteTrackMotionLoop(track.key);
        setMotionLoopUrls((prev) => {
          const next = { ...prev };
          if (next[track.key]) {
            try {
              URL.revokeObjectURL(next[track.key]);
            } catch {}
            delete next[track.key];
          }
          return next;
        });
        showToast(`Cleared Motion Loop for "${track.title}".`);
        return;
      }
      try {
        await saveTrackMotionLoop(track.key, file);
        const url = URL.createObjectURL(file);
        motionLoopCheckedRef.current.add(track.key);
        setMotionLoopUrls((prev) => {
          if (prev[track.key]) {
            try {
              URL.revokeObjectURL(prev[track.key]);
            } catch {}
          }
          return { ...prev, [track.key]: url };
        });
        showToast(`Saved Motion Loop video for "${track.title}".`);
      } catch {
        showToast('Could not save Motion Loop video (file may be too large).');
      }
    },
    [showToast]
  );

  // Next & Prev track (including Recommendation Injector)
  const handleNext = useCallback(async () => {
    if (queue.length === 0) return;

    if (sleepMode === 'end_of_track') {
      pauseMainAudio();
      setSleepMode('off');
      showToast('Sleep timer paused playback at end of track.');
      return;
    }

    // Automatic Recommendation Injector: inject a 30s Apple preview every 3rd track when enabled
    if (
      prefs.settings.recommendationInjector &&
      currentTrack &&
      !currentTrack.isOnlinePreview &&
      recCountRef.current >= 2
    ) {
      recCountRef.current = 0;
      try {
        const q = encodeURIComponent(currentTrack.artist || currentTrack.genre || 'indie');
        const res = await fetch(`/api/itunes/search?q=${q}&limit=6`);
        if (res.ok) {
          const data = await res.json();
          const hit = (data.results || data.songs || []).find((s: any) => s.previewUrl);
          if (hit) {
            const previewTrack: Track = {
              id: `rec-${hit.id}`,
              key: `Online/${hit.artist} - ${hit.title}`,
              title: hit.title,
              artist: hit.artist,
              artists: [hit.artist],
              album: hit.album || 'Recommended Preview',
              genre: 'Recommended',
              folder: 'Online Preview',
              duration: 30,
              cover: hit.cover,
              previewUrl: hit.previewUrl,
              isOnlinePreview: true,
              moods: [],
              source: 'apple',
            };
            playTrack(previewTrack, queue, true, { pushToBackStack: true });
            return;
          }
        }
      } catch {
        // Fall through to normal next track
      }
    } else {
      recCountRef.current += 1;
    }

    let nextIdx = queueIndex + 1;
    if (nextIdx >= queue.length) {
      if (sleepMode === 'end_of_queue') {
        pauseMainAudio();
        setSleepMode('off');
        showToast('Sleep timer paused at end of queue.');
        return;
      }
      if (repeatMode === 'all' || shuffle) {
        if (shuffle && queue.length > 1) {
          const { queue: reshuffled } = shuffleQueuePreservingCurrent(queue, queueIndex);
          // Advance to index 1 so we never replay the track that just finished
          const nextTrackObj = reshuffled[1] || reshuffled[0];
          setQueue(reshuffled);
          setQueueIndex(1);
          playTrack(nextTrackObj, reshuffled, true);
          return;
        }
        nextIdx = 0;
      } else {
        pauseMainAudio();
        return;
      }
    }

    // Ensure shuffle never repeats the exact same track if another track exists
    if (shuffle && queue.length > 1 && currentTrack && queue[nextIdx]?.key === currentTrack.key) {
      nextIdx = (nextIdx + 1) % queue.length;
    }

    setQueueIndex(nextIdx);
    playTrack(queue[nextIdx], queue, true);
  }, [
    queue,
    queueIndex,
    shuffle,
    repeatMode,
    sleepMode,
    prefs.settings.recommendationInjector,
    currentTrack,
    playTrack,
    pauseMainAudio,
    showToast,
  ]);

  const handleToggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      if (next && queue.length > 1) {
        const { queue: shuffled } = shuffleQueuePreservingCurrent(queue, queueIndex);
        setQueue(shuffled);
        setQueueIndex(0);
      }
      return next;
    });
  }, [queue, queueIndex]);

  const handlePrev = useCallback(() => {
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    // Curious? Recommendation back-stack: return directly to the previous track the user came from
    if (recBackStackRef.current.length > 0) {
      const prevRec = recBackStackRef.current.pop()!;
      const existingIdx = queue.findIndex((t) => t.key === prevRec.key || t.id === prevRec.id);
      if (existingIdx >= 0) {
        setQueueIndex(existingIdx);
        playTrack(queue[existingIdx], queue, true);
      } else {
        playTrack(prevRec, queue.length > 0 ? queue : tracks, true);
      }
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = (queueIndex - 1 + queue.length) % queue.length;
    setQueueIndex(prevIdx);
    playTrack(queue[prevIdx], queue, true);
  }, [queue, queueIndex, tracks, playTrack]);

  // Sleep Timer Countdown (with 15s fade-out)
  useEffect(() => {
    if (sleepMode !== 'timer' || sleepRemainingSec === null) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          pauseMainAudio();
          setSleepMode('off');
          showToast('Sleep timer finished — faded out cleanly.');
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMode, sleepRemainingSec, pauseMainAudio, showToast]);

  // Save custom/replaced lyrics persistently in prefs + IndexedDB override store
  const handleSaveLyricsRaw = useCallback((trackKey: string, raw: string) => {
    const parsed = parseLrc(raw);
    clearLyricsNotFoundInSession(trackKey);
    setPrefs((prev) => ({
      ...prev,
      custom_lyrics: { ...prev.custom_lyrics, [trackKey]: raw },
    }));
    savePersistedLyricsEntry(trackKey, {
      raw,
      synced: parsed.synced,
      isOverride: true,
    }).catch(() => {});
  }, []);

  // Revert per-track manual/online lyrics override back to embedded file or sidecar .lrc lyrics
  const handleRevertLyricsToFile = useCallback(
    (trackKey: string) => {
      clearLyricsNotFoundInSession(trackKey);
      setPrefs((prev) => {
        const nextCustom = { ...prev.custom_lyrics };
        delete nextCustom[trackKey];
        return { ...prev, custom_lyrics: nextCustom };
      });
      deletePersistedLyricsEntry(trackKey)
        .catch(() => {})
        .finally(() => {
          setLyricsReloadNonce((n) => n + 1);
        });
      showToast('Reverted to embedded file lyrics.');
    },
    [showToast]
  );

  // Safe Automatic Online Lyrics Loader for Main Player:
  // User override -> IndexedDB cache -> Embedded/Drive sidecar synced (NEVER overwrite synced!) -> Background LRCLIB fetch for missing/plain
  useEffect(() => {
    if (!currentTrack) {
      setLyrics([]);
      setLyricsSynced(false);
      return;
    }

    let cancelled = false;

    const loadLyrics = async () => {
      // 1. User override always wins
      const customRaw = prefs.custom_lyrics[currentTrack.key];
      if (customRaw) {
        const parsed = parseLrc(customRaw);
        if (!cancelled) {
          setLyrics(parsed.lines);
          setLyricsSynced(parsed.synced);
        }
        return;
      }

      // 2. IndexedDB persisted lyrics (override or previously auto-fetched synced)
      const persisted = await getPersistedLyricsEntry(currentTrack.key).catch(() => null);
      if (cancelled) return;
      if (persisted?.raw && (persisted.isOverride || persisted.synced)) {
        const parsed = parseLrc(persisted.raw);
        setLyrics(parsed.lines);
        setLyricsSynced(parsed.synced);
        return;
      }

      // 3. Embedded file lyrics or Drive sidecar .lrc
      let baseRaw = currentTrack.lyricsRaw || '';
      if (!baseRaw && currentTrack.lrcDriveFileId) {
        try {
          const driveLrc = await fetchDriveTextFile(currentTrack.lrcDriveFileId);
          if (cancelled) return;
          if (driveLrc.trim()) baseRaw = driveLrc;
        } catch {
          // fall through to LRCLIB
        }
      }

      const baseParsed = baseRaw ? parseLrc(baseRaw) : null;
      if (baseParsed && baseParsed.lines.length > 0) {
        setLyrics(baseParsed.lines);
        setLyricsSynced(baseParsed.synced);
        // NEVER blindly overwrite valid synced embedded/sidecar lyrics!
        if (baseParsed.synced) return;
      } else if (persisted?.raw) {
        const parsed = parseLrc(persisted.raw);
        setLyrics(parsed.lines);
        setLyricsSynced(parsed.synced);
      } else {
        setLyrics([]);
        setLyricsSynced(false);
      }

      // 4. Safe background LRCLIB fetch when missing OR only plain unsynced text
      if (
        !prefs.settings.autoFindLyrics ||
        currentTrack.isOnlinePreview ||
        isLyricsNotFoundInSession(currentTrack.key)
      ) {
        return;
      }

      try {
        const data = await safeFetchApiJson<{
          raw?: string;
          syncedLyrics?: string;
          plainLyrics?: string;
        }>(
          `/api/lyrics/autofind?title=${encodeURIComponent(
            currentTrack.title
          )}&artist=${encodeURIComponent(currentTrack.artist)}&duration=${Math.round(
            currentTrack.duration || 0
          )}`
        );
        if (cancelled) return;
        const text = data?.raw || data?.syncedLyrics || data?.plainLyrics || '';
        if (text) {
          const onlineParsed = parseLrc(text);
          // Upgrade if track had no lyrics OR LRCLIB found synced lyrics to upgrade plain unsynced text
          if (!baseParsed || onlineParsed.synced) {
            setLyrics(onlineParsed.lines);
            setLyricsSynced(onlineParsed.synced);
            savePersistedLyricsEntry(currentTrack.key, {
              raw: text,
              synced: onlineParsed.synced,
              isOverride: false,
            }).catch(() => {});
            return;
          }
        }
        markLyricsNotFoundInSession(currentTrack.key);
      } catch {
        // leave existing plain lyrics or empty state intact
      }
    };

    void loadLyrics();
    return () => {
      cancelled = true;
    };
  }, [
    currentTrack?.key,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.duration,
    currentTrack?.lyricsRaw,
    currentTrack?.lrcDriveFileId,
    currentTrack?.isOnlinePreview,
    prefs.custom_lyrics,
    prefs.settings.autoFindLyrics,
    lyricsReloadNonce,
  ]);

  // Active lyric index & text
  const effectiveOffset = currentTrack
    ? resolveEffectiveOffset(prefs.settings.lyricsOffset, prefs.track_offsets, currentTrack.key)
    : prefs.settings.lyricsOffset;

  const activePipRomanizedLines =
    currentTrack && romanizeEnabledMap[currentTrack.key]
      ? prefs.romanized_lyrics[currentTrack.key]
      : undefined;

  const pipLyricClock = useLyricClock({
    audioRef,
    isPlaying,
    fallbackTime: currentTime,
    lines: lyrics,
    transformedLines: activePipRomanizedLines,
    offsetSec: effectiveOffset,
    synced: lyricsSynced,
    kineticEnabled: prefs.settings.kineticPip,
    active: pipFallbackOpen,
  });

  const activeLyricIdx = pipFallbackOpen
    ? pipLyricClock.activeLineIndex
    : lyricsSynced
    ? getActiveLyricIndex(lyrics, currentTime, effectiveOffset)
    : -1;

  const activeLyricText = activeLyricIdx >= 0 ? lyrics[activeLyricIdx]?.text || '' : '';

  const revealPipCloseTemporarily = useCallback(() => {
    setPipCloseVisible(true);
    if (pipCloseTimerRef.current) {
      window.clearTimeout(pipCloseTimerRef.current);
    }
    pipCloseTimerRef.current = window.setTimeout(() => {
      setPipCloseVisible(false);
      pipCloseTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (pipCloseTimerRef.current) {
        window.clearTimeout(pipCloseTimerRef.current);
      }
    };
  }, []);

  // Kinetic PiP Canvas Loop: stable rAF reading live audioRef.currentTime via ref (never freezes!)
  const pipRenderStateRef = useRef({
    preset: prefs.settings.pipPreset,
    animation: prefs.settings.pipAnimation,
    showTitle: prefs.settings.pipShowTitle,
    kineticEnabled: prefs.settings.kineticPip,
    trackTitle: currentTrack?.title || 'Zoned',
    trackArtist: currentTrack?.artist || '',
    lines: lyrics,
    lyricsSynced,
    romanizedLines: activePipRomanizedLines,
    offsetSec: effectiveOffset,
    accentColor: mode === 'video' ? '#6E354B' : '#7B1E30',
    accentHi: mode === 'video' ? '#B86B89' : '#C2465C',
    amoled: prefs.settings.amoled && !prefs.settings.lightMode,
    lightMode: prefs.settings.lightMode,
    fallbackTime: currentTime,
  });

  pipRenderStateRef.current = {
    preset: prefs.settings.pipPreset,
    animation: prefs.settings.pipAnimation,
    showTitle: prefs.settings.pipShowTitle,
    kineticEnabled: prefs.settings.kineticPip,
    trackTitle: currentTrack?.title || 'Zoned',
    trackArtist: currentTrack?.artist || '',
    lines: lyrics,
    lyricsSynced,
    romanizedLines: activePipRomanizedLines,
    offsetSec: effectiveOffset,
    accentColor: mode === 'video' ? '#6E354B' : '#7B1E30',
    accentHi: mode === 'video' ? '#B86B89' : '#C2465C',
    amoled: prefs.settings.amoled && !prefs.settings.lightMode,
    lightMode: prefs.settings.lightMode,
    fallbackTime: currentTime,
  };

  useEffect(() => {
    if (!pipActive && !pipFallbackOpen) return;
    let rafId = 0;
    const render = () => {
      const canvas = pipCanvasRef.current;
      const st = pipRenderStateRef.current;
      if (canvas) {
        const spec = PIP_PRESET_SPECS[st.preset] || PIP_PRESET_SPECS.card;
        if (canvas.width !== spec.width || canvas.height !== spec.height) {
          canvas.width = spec.width;
          canvas.height = spec.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const liveTime =
            audioRef.current && Number.isFinite(audioRef.current.currentTime) && audioRef.current.src
              ? audioRef.current.currentTime
              : st.fallbackTime;
          const liveIdx = st.lyricsSynced
            ? getActiveLyricIndex(st.lines, liveTime, st.offsetSec)
            : st.lines.length > 0
            ? 0
            : -1;
          drawKineticPipFrame(ctx, {
            preset: st.preset,
            animation: st.animation,
            showTitle: st.showTitle,
            kineticEnabled: st.kineticEnabled,
            trackTitle: st.trackTitle,
            trackArtist: st.trackArtist,
            lines: st.lines,
            romanizedLines: st.romanizedLines,
            activeIdx: liveIdx,
            currentTime: liveTime,
            offsetSec: st.offsetSec,
            accentColor: st.accentColor,
            accentHi: st.accentHi,
            amoled: st.amoled,
            lightMode: st.lightMode,
          });
        }
      }
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [pipActive, pipFallbackOpen]);

  // Clean up native PiP state when user closes browser PiP window directly
  useEffect(() => {
    const vid = pipVideoRef.current;
    if (!vid) return;
    const onLeave = () => {
      setPipActive(false);
    };
    vid.addEventListener('leavepictureinpicture', onLeave);
    return () => vid.removeEventListener('leavepictureinpicture', onLeave);
  }, []);

  // Keep floating PiP clamped within current viewport on resize/preset/scale changes
  useEffect(() => {
    if (!pipFallbackOpen) return;
    const clampToViewport = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const baseW =
        prefs.settings.pipPreset === 'compact'
          ? 280
          : prefs.settings.pipPreset === 'vertical'
          ? 240
          : prefs.settings.pipPreset === 'square'
          ? 292
          : 350;
      const baseH =
        prefs.settings.pipPreset === 'compact'
          ? 88
          : prefs.settings.pipPreset === 'vertical'
          ? 368
          : prefs.settings.pipPreset === 'square'
          ? 284
          : 152;
      const effW = Math.min(Math.round(baseW * pipScale), Math.max(180, vw - 16));
      const effH = Math.min(Math.round(baseH * pipScale), Math.max(80, vh - 16));
      setPipPos((prev) => ({
        x: Math.max(8, Math.min(Math.max(8, vw - effW - 8), prev.x)),
        y: Math.max(8, Math.min(Math.max(8, vh - effH - 8), prev.y)),
      }));
    };
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [pipFallbackOpen, prefs.settings.pipPreset, pipScale]);

  const closePip = useCallback(() => {
    if (pipCloseTimerRef.current) {
      window.clearTimeout(pipCloseTimerRef.current);
      pipCloseTimerRef.current = null;
    }
    setPipCloseVisible(false);
    setPipActive(false);
    setPipFallbackOpen(false);
    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    }
  }, []);

  // Strict Main Player <-> Flow session separation on tab transitions (never play both; never overwrite each other)
  useEffect(() => {
    const prevTab = prevActiveTabRef.current;
    prevActiveTabRef.current = activeTab;

    if (activeTab === 'flow') {
      closePip();
      if (prevTab !== 'flow') {
        const el = audioRef.current;
        if (activeAudioOwnerRef.current === 'main') {
          if (el && audioLoadedOwnerRef.current === 'main') {
            setCurrentTime(el.currentTime);
            // If opening Flow normally via bottom nav (not explicit Play in Flow handoff), pause Main Player cleanly
            if (!flowHandoffRef.current && !el.paused) {
              el.pause();
            }
          }
          setIsPlaying(false);
        }
        activeAudioOwnerRef.current = 'flow';
      }
    } else {
      setFlowFullscreen(false);
      if (prevTab === 'flow') {
        const el = audioRef.current;
        if (activeAudioOwnerRef.current === 'flow') {
          if (el && audioLoadedOwnerRef.current === 'flow') {
            setFlowSessionTime(el.currentTime);
            if (!el.paused) {
              el.pause();
            }
          }
          setFlowIsPlaying(false);
          setIsPlaying(false);
          activeAudioOwnerRef.current = 'main';
        }
      }
      if (activeTab !== 'settings') {
        lastNonFlowTabRef.current = activeTab;
      }
    }
  }, [activeTab, closePip]);

  const handleTogglePip = useCallback(() => {
    if (pipActive || pipFallbackOpen) {
      closePip();
      return;
    }
    if (pipCloseTimerRef.current) {
      window.clearTimeout(pipCloseTimerRef.current);
      pipCloseTimerRef.current = null;
    }
    setPipCloseVisible(false);
    // Position cleanly inside the current viewport before opening
    if (typeof window !== 'undefined') {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const baseW =
        prefs.settings.pipPreset === 'compact'
          ? 280
          : prefs.settings.pipPreset === 'vertical'
          ? 240
          : prefs.settings.pipPreset === 'square'
          ? 292
          : 350;
      const baseH =
        prefs.settings.pipPreset === 'compact'
          ? 88
          : prefs.settings.pipPreset === 'vertical'
          ? 368
          : prefs.settings.pipPreset === 'square'
          ? 284
          : 152;
      const effW = Math.min(Math.round(baseW * pipScale), Math.max(180, vw - 16));
      const effH = Math.min(Math.round(baseH * pipScale), Math.max(80, vh - 16));
      const defaultX = vw < 640 ? Math.max(8, Math.round((vw - effW) / 2)) : Math.max(8, vw - effW - 20);
      const defaultY = Math.min(Math.max(8, vh - effH - 8), 76);
      setPipPos((prev) => {
        const withinBounds =
          prev.x >= 8 &&
          prev.x <= Math.max(8, vw - effW - 8) &&
          prev.y >= 64 &&
          prev.y <= Math.max(64, vh - effH - 8);
        return withinBounds ? prev : { x: defaultX, y: defaultY };
      });
    }
    // Open the clean free-drag & pinch-zoom Floating Kinetic Lyrics Window directly (close button hidden by default)
    setPipActive(false);
    setPipFallbackOpen(true);
  }, [pipActive, pipFallbackOpen, closePip, prefs.settings.pipPreset, pipScale]);

  // Music <-> Video Random-Staggered Horizontal Tile Slide
  const switchMode = useCallback(
    (targetMode: AppMode) => {
      if (targetMode === mode || slidePhase !== 'idle') return;
      const speedMs =
        prefs.settings.modeSwitchSpeed === 'snappy'
          ? 180
          : prefs.settings.modeSwitchSpeed === 'cinematic'
          ? 380
          : 260;

      // Apply random micro-delays to visible tiles for outgoing slide
      const container = mainContainerRef.current;
      if (container) {
        const tiles = container.querySelectorAll<HTMLElement>('[data-stagger-tile]');
        tiles.forEach((tile) => {
          tile.style.setProperty('--tile-delay', `${Math.floor(Math.random() * 90)}ms`);
          tile.style.setProperty('--tile-dur', `${speedMs}ms`);
        });
      }

      setSlidePhase('out');
      window.setTimeout(() => {
        setMode(targetMode);
        setActiveTab(targetMode === 'video' ? 'vhome' : 'home');
        if (
          targetMode === 'video' &&
          !autostart &&
          !prefs.personal_taste.videoOnboarded
        ) {
          setOnboardingKind('video');
        }
        setSlidePhase('in');

        window.requestAnimationFrame(() => {
          const nextContainer = mainContainerRef.current;
          if (nextContainer) {
            const nextTiles = nextContainer.querySelectorAll<HTMLElement>('[data-stagger-tile]');
            nextTiles.forEach((tile) => {
              tile.style.setProperty('--tile-delay', `${Math.floor(Math.random() * 90)}ms`);
              tile.style.setProperty('--tile-dur', `${speedMs}ms`);
            });
          }
        });

        window.setTimeout(() => {
          setSlidePhase('idle');
        }, speedMs + 110);
      }, speedMs + 40);
    },
    [mode, slidePhase, prefs.settings.modeSwitchSpeed, prefs.personal_taste.videoOnboarded, autostart]
  );

  // Double-tap Home icon triggers Music <-> Video switch
  const handleHomeNavClick = () => {
    const now = Date.now();
    const isAlreadyHome = activeTab === 'home' || activeTab === 'vhome';
    if (now - lastHomeTapRef.current < 360) {
      lastHomeTapRef.current = 0;
      switchMode(mode === 'music' ? 'video' : 'music');
      return;
    }
    lastHomeTapRef.current = now;
    if (!isAlreadyHome) {
      setActiveTab(mode === 'music' ? 'home' : 'vhome');
    }
  };

  // ZERO-TOAST Flow BG cycle!
  const handleCycleFlowBg = useCallback(() => {
    setPrefs((prev) => {
      const idx = FLOW_BG_ORDER.indexOf(prev.settings.flowBg);
      const next = FLOW_BG_ORDER[(idx + 1) % FLOW_BG_ORDER.length];
      return {
        ...prev,
        settings: { ...prev.settings, flowBg: next },
      };
    });
  }, []);

  // Derived Collections (with Light Mode reactive procedural covers + custom track covers)
  const lightMode = Boolean(prefs.settings.lightMode);
  const customTrackCovers = prefs.custom_track_covers || {};
  const themedTracks = useMemo(
    () =>
      tracks.map((t) => ({
        ...t,
        cover: customTrackCovers[t.key] || withThemeCover(t.cover, lightMode),
      })),
    [tracks, customTrackCovers, lightMode]
  );
  const themedLocalVideos = useMemo(
    () => localVideos.map((v) => ({ ...v, poster: withThemeCover(v.poster, lightMode) })),
    [localVideos, lightMode]
  );
  const themedCurrentTrack = useMemo(
    () =>
      currentTrack
        ? {
            ...currentTrack,
            cover: customTrackCovers[currentTrack.key] || withThemeCover(currentTrack.cover, lightMode),
          }
        : null,
    [currentTrack, customTrackCovers, lightMode]
  );

  const likedSet = useMemo(() => new Set(prefs.liked), [prefs.liked]);
  const wishlistedIds = useMemo(() => new Set(prefs.wishlist.map((w) => w.id)), [prefs.wishlist]);
  const watchlistIds = useMemo(
    () => new Set(prefs.video_watchlist.map((v) => v.id)),
    [prefs.video_watchlist]
  );
  const smartMixes = useMemo(
    () => buildSmartMixes(themedTracks, prefs, lightMode),
    [themedTracks, prefs, lightMode]
  );
  const moodMixes = useMemo(
    () => buildMoodGenreMixes(themedTracks, lightMode),
    [themedTracks, lightMode]
  );
  const jumpBackIn = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const h of prefs.history) {
      if (seen.has(h.trackKey)) continue;
      const found = themedTracks.find((t) => t.key === h.trackKey);
      if (found) {
        seen.add(h.trackKey);
        out.push(found);
      }
      if (out.length >= 6) break;
    }
    return out.length > 0 ? out : themedTracks.slice(0, 6);
  }, [prefs.history, themedTracks]);

  const allVideoCatalog = useMemo(() => {
    const map = new Map<string, VideoItem>();
    for (const v of [...themedLocalVideos, ...liveFlipDeck, ...SEED_FLIP_DECK, ...prefs.video_watchlist]) {
      map.set(v.id, v);
    }
    return Array.from(map.values());
  }, [themedLocalVideos, liveFlipDeck, prefs.video_watchlist]);

  // Likes & Wishlist toggles
  const toggleLikeTrack = useCallback((track: Track) => {
    setPrefs((prev) => {
      const exists = prev.liked.includes(track.key);
      return {
        ...prev,
        liked: exists ? prev.liked.filter((k) => k !== track.key) : [track.key, ...prev.liked],
      };
    });
  }, []);

  const toggleWishlistItem = useCallback(
    (item: {
      id: string;
      title: string;
      artist: string;
      album: string;
      cover: string;
      previewUrl?: string;
      source?: string;
    }) => {
      setPrefs((prev) => {
        const exists = prev.wishlist.some(
          (w) => w.id === item.id || (w.title === item.title && w.artist === item.artist)
        );
        return {
          ...prev,
          wishlist: exists
            ? prev.wishlist.filter(
                (w) => w.id !== item.id && !(w.title === item.title && w.artist === item.artist)
              )
            : [
                {
                  id: item.id,
                  title: item.title,
                  artist: item.artist,
                  album: item.album,
                  cover: item.cover,
                  previewUrl: item.previewUrl,
                  addedAt: Date.now(),
                  source: item.source,
                },
                ...prev.wishlist,
              ],
        };
      });
    },
    []
  );

  const playOnlinePreview = useCallback(
    (
      item: {
        id: string;
        title: string;
        artist: string;
        album: string;
        cover: string;
        previewUrl?: string;
        source?: string;
      },
      pushToBackStack = false
    ) => {
      const previewTrack: Track = {
        id: item.id,
        key: `Online/${item.artist} - ${item.title}`,
        title: item.title,
        artist: item.artist,
        artists: [item.artist],
        album: item.album || 'Online Preview',
        genre: 'Online Preview',
        folder: 'Online Preview',
        duration: 30,
        cover: item.cover,
        previewUrl: item.previewUrl,
        isOnlinePreview: true,
        moods: [],
        source: item.source || 'apple',
      };
      playTrack(previewTrack, [previewTrack], true, { pushToBackStack });
    },
    [playTrack]
  );

  // Local Audio File Picker (full ID3 parser: title, artist, album, APIC cover, USLT embedded lyrics)
  const handleImportLocalAudio = async (files: FileList, pinOffline: boolean) => {
    const added: Track[] = [];
    const embeddedLyricsUpdates: Record<string, string> = {};
    for (const file of Array.from(files)) {
      const t = createLocalAudioTrackFromFile(file, pinOffline);
      const meta = await extractLocalAudioMetadata(file).catch(() => null);
      if (meta) {
        if (meta.title) t.title = meta.title;
        if (meta.artist) {
          t.artist = meta.artist;
          t.artists = [meta.artist];
        }
        if (meta.album) t.album = meta.album;
        if (meta.coverDataUrl) {
          t.cover = meta.coverDataUrl;
          t.hasOfficialCover = true;
        }
        if (meta.lyrics) {
          t.lyricsRaw = meta.lyrics;
          embeddedLyricsUpdates[t.key] = meta.lyrics;
        }
      }
      if (pinOffline) {
        await pinBlobOffline(t.key, file).catch(() => {});
      }
      added.push(t);
    }
    if (added.length > 0) {
      setTracks((prev) => resolveLibraryTracks([...added, ...prev]));
      setQueue((prev) =>
        prev.some(isDemoTrack) ? resolveLibraryTracks([...added, ...prev]) : prev
      );
      setCurrentTrack((prev) => (!prev || isDemoTrack(prev) ? added[0] : prev));
    }
    if (Object.keys(embeddedLyricsUpdates).length > 0) {
      setPrefs((prev) => ({
        ...prev,
        custom_lyrics: { ...prev.custom_lyrics, ...embeddedLyricsUpdates },
      }));
    }
    showToast(`Imported ${added.length} local audio file${added.length === 1 ? '' : 's'}.`);
  };

  const handleImportLocalVideos = (files: FileList) => {
    const added = Array.from(files).map((f) => createLocalVideoFromFile(f, false));
    setLocalVideos((prev) => [...added, ...prev]);
    showToast(`Added ${added.length} local video${added.length === 1 ? '' : 's'}.`);
  };

  const handleImportPersonalVideos = (files: FileList) => {
    const added = Array.from(files).map((f) => createLocalVideoFromFile(f, true));
    setLocalVideos((prev) => [...added, ...prev]);
    showToast(`Added ${added.length} personal video${added.length === 1 ? '' : 's'} to Video Library.`);
  };

  // Google Drive BYOD Handlers (with structured 403 diagnostics + Zero-CASA fallback)
  const handleGoogleSignIn = async () => {
    try {
      setDriveDiagnostic(null);
      const { accessToken } = await signInWithGoogleDrive(true);
      setDriveConnected(Boolean(accessToken));
      showToast('Signed in with Google Drive permissions.');
    } catch (err: any) {
      showToast(err?.message || 'Google sign-in cancelled.');
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogle();
    clearCachedDriveLibrary().catch(() => {});
    setTracks((prev) => resolveLibraryTracks(prev.filter((t) => !t.driveFileId)));
    setDriveConnected(false);
    setDriveDiagnostic(null);
    setDriveScanSummary(null);
    showToast('Signed out.');
  };

  const handleRefreshDriveFolders = async () => {
    setDriveDiagnostic(null);
    try {
      if (!getDriveAccessToken()) {
        await signInWithGoogleDrive(true);
        setDriveConnected(true);
      }
      const discovered = await listDriveMusicSubfolders();
      setDriveSubfolders(discovered);
      showToast(
        discovered.length > 0
          ? `Found ${discovered.length} Drive folder${discovered.length === 1 ? '' : 's'} under Zoned_Cloud.`
          : 'No subfolders found inside Zoned_Cloud yet.'
      );
    } catch (err: any) {
      if (err instanceof DriveApiError) {
        setDriveDiagnostic({
          reason: err.reason,
          message: err.message,
          actionHint: err.actionHint,
        });
      }
      showToast(err?.message || 'Could not list Drive folders.');
    }
  };

  const handleToggleDriveFolder = (folderId: string) => {
    setPrefs((prev) => {
      const current = prev.settings.selectedDriveMusicFolders || [];
      const base =
        current.length > 0
          ? current
          : driveSubfolders.filter((f) => f.underMusic).map((f) => f.id);
      const exists = base.includes(folderId);
      const next = exists ? base.filter((id) => id !== folderId) : [...base, folderId];
      return {
        ...prev,
        settings: { ...prev.settings, selectedDriveMusicFolders: next },
      };
    });
  };

  const handleSyncDriveMedia = async () => {
    setDriveDiagnostic(null);
    try {
      if (!getDriveAccessToken()) {
        await signInWithGoogleDrive(true);
        setDriveConnected(true);
      }
      const {
        tracks: driveTracks,
        videos: driveVideos,
        foldersScanned,
        lrcMatched,
        discoveredSubfolders,
      } = await listDriveZonedCloudMedia(prefs.settings.selectedDriveMusicFolders);
      if (discoveredSubfolders.length > 0) {
        setDriveSubfolders(discoveredSubfolders);
      }
      const coverMap = await getAllPersistedCoverDataUrls().catch(() => ({} as Record<string, string>));
      const hydratedDriveTracks = driveTracks.map((t) => {
        const cachedCover = t.driveFileId ? coverMap[t.driveFileId] : undefined;
        return cachedCover ? { ...t, cover: cachedCover, hasOfficialCover: true } : t;
      });
      if (hydratedDriveTracks.length > 0) {
        setTracks((prev) =>
          resolveLibraryTracks([...hydratedDriveTracks, ...prev.filter((t) => !t.driveFileId)])
        );
        setQueue((prev) =>
          prev.some(isDemoTrack)
            ? resolveLibraryTracks([...hydratedDriveTracks, ...prev.filter((t) => !t.driveFileId)])
            : prev
        );
        setCurrentTrack((prev) => (!prev || isDemoTrack(prev) ? hydratedDriveTracks[0] : prev));
      }
      if (driveVideos.length > 0) {
        setLocalVideos((prev) => [...driveVideos, ...prev.filter((v) => !v.driveFileId)]);
      }
      const summaryText = `Scanned ${foldersScanned} folder${foldersScanned === 1 ? '' : 's'} • ${hydratedDriveTracks.length} audio • ${driveVideos.length} video${lrcMatched > 0 ? ` • ${lrcMatched} .lrc paired` : ''}`;
      setDriveScanSummary(summaryText);
      // Persist Drive metadata in IndexedDB so reloads restore tracks & cached covers immediately without login prompts
      saveCachedDriveLibrary({
        tracks: hydratedDriveTracks,
        videos: driveVideos,
        subfolders: discoveredSubfolders,
        scanSummary: summaryText,
      }).catch(() => {});
      showToast(
        `Synced Zoned_Cloud: ${hydratedDriveTracks.length} audio, ${driveVideos.length} video files.`
      );
    } catch (err: any) {
      if (err instanceof DriveApiError) {
        setDriveDiagnostic({
          reason: err.reason,
          message: err.message,
          actionHint: err.actionHint,
        });
        if (err.reason === 'authExpired' || err.reason === 'insufficientPermissions') {
          clearCachedDriveToken();
          setDriveConnected(false);
        }
      } else {
        setDriveDiagnostic({
          reason: 'unknown',
          message: err?.message || 'Could not sync Zoned_Cloud.',
          actionHint: 'Re-grant Google Drive permissions and retry.',
        });
      }
      showToast(err?.message || 'Could not sync Zoned_Cloud.');
    }
  };

  const handlePickZeroCasaDrive = async () => {
    setDriveDiagnostic(null);
    try {
      if (!getDriveAccessToken()) {
        await signInWithGoogleDrive(true);
        setDriveConnected(true);
      }
      const { tracks: driveTracks, videos: driveVideos } = await listDriveZeroCasaFiles();
      const coverMap = await getAllPersistedCoverDataUrls().catch(() => ({} as Record<string, string>));
      const hydratedDriveTracks = driveTracks.map((t) => {
        const cachedCover = t.driveFileId ? coverMap[t.driveFileId] : undefined;
        return cachedCover ? { ...t, cover: cachedCover, hasOfficialCover: true } : t;
      });
      if (hydratedDriveTracks.length > 0) {
        setTracks((prev) =>
          resolveLibraryTracks([...hydratedDriveTracks, ...prev.filter((t) => !t.driveFileId)])
        );
        setQueue((prev) =>
          prev.some(isDemoTrack)
            ? resolveLibraryTracks([...hydratedDriveTracks, ...prev.filter((t) => !t.driveFileId)])
            : prev
        );
        setCurrentTrack((prev) => (!prev || isDemoTrack(prev) ? hydratedDriveTracks[0] : prev));
      }
      if (driveVideos.length > 0) {
        setLocalVideos((prev) => [...driveVideos, ...prev.filter((v) => !v.driveFileId)]);
      }
      const summaryText = `Zero-CASA Scan • ${hydratedDriveTracks.length} audio • ${driveVideos.length} video`;
      setDriveScanSummary(summaryText);
      saveCachedDriveLibrary({
        tracks: hydratedDriveTracks,
        videos: driveVideos,
        subfolders: driveSubfolders,
        scanSummary: summaryText,
      }).catch(() => {});
      showToast(`Loaded ${hydratedDriveTracks.length} audio & ${driveVideos.length} video files.`);
    } catch (err: any) {
      if (err instanceof DriveApiError) {
        setDriveDiagnostic({
          reason: err.reason,
          message: err.message,
          actionHint: err.actionHint,
        });
      }
      showToast(err?.message || 'Zero-CASA Drive scan failed.');
    }
  };

  // AI Credits & Romanized Lyrics cache handlers
  const handleConsumeAiCredit = useCallback((): boolean => {
    let ok = false;
    setPrefs((prev) => {
      const cur = prev.ai_credits ?? 25;
      if (cur <= 0) {
        ok = false;
        return prev;
      }
      ok = true;
      return { ...prev, ai_credits: cur - 1 };
    });
    return ok || (prefs.ai_credits ?? 25) > 0;
  }, [prefs.ai_credits]);

  const handleSaveRomanizedLines = useCallback((trackKey: string, lines: string[]) => {
    setPrefs((prev) => ({
      ...prev,
      romanized_lyrics: { ...prev.romanized_lyrics, [trackKey]: lines },
    }));
  }, []);

  // Video Reaction handler
  const handleSetVideoReaction = useCallback(
    (videoId: string, reaction: VideoReaction | null) => {
      setPrefs((prev) => {
        const next = { ...(prev.video_reactions || {}) };
        if (reaction) next[videoId] = reaction;
        else delete next[videoId];
        return { ...prev, video_reactions: next };
      });
    },
    []
  );

  // Public Playlist Visibility Toggle, Rename, Cover Edit, Reorder, Queue Undo & Bulk Sync
  const handleTogglePlaylistVisibility = useCallback((playlistName: string) => {
    setPrefs((prev) => {
      const cur = prev.playlist_visibility?.[playlistName] || 'private';
      const nextVis: PlaylistVisibility = cur === 'public' ? 'private' : 'public';
      return {
        ...prev,
        playlist_visibility: { ...(prev.playlist_visibility || {}), [playlistName]: nextVis },
      };
    });
    setActiveMixDrawer((prev) =>
      prev && prev.title === playlistName
        ? { ...prev, visibility: prev.visibility === 'public' ? 'private' : 'public' }
        : prev
    );
  }, []);

  const handleRenamePlaylist = useCallback(
    (oldName: string, newName: string) => {
      const clean = newName.trim();
      if (!clean || clean === oldName) return;
      setPrefs((prev) => {
        const nextPlaylists = { ...prev.playlists };
        const items = nextPlaylists[oldName] || [];
        delete nextPlaylists[oldName];
        nextPlaylists[clean] = items;

        const nextVis = { ...(prev.playlist_visibility || {}) };
        if (nextVis[oldName]) {
          nextVis[clean] = nextVis[oldName];
          delete nextVis[oldName];
        }

        const nextCovers = { ...(prev.playlist_covers || {}) };
        if (nextCovers[`pl-${oldName}`]) {
          nextCovers[`pl-${clean}`] = nextCovers[`pl-${oldName}`];
          delete nextCovers[`pl-${oldName}`];
        }

        const nextCoverConfigs = { ...(prev.playlist_cover_configs || {}) };
        if (nextCoverConfigs[`pl-${oldName}`]) {
          nextCoverConfigs[`pl-${clean}`] = nextCoverConfigs[`pl-${oldName}`];
          delete nextCoverConfigs[`pl-${oldName}`];
        }
        if (nextCoverConfigs[oldName]) {
          nextCoverConfigs[clean] = nextCoverConfigs[oldName];
          delete nextCoverConfigs[oldName];
        }

        return {
          ...prev,
          playlists: nextPlaylists,
          playlist_visibility: nextVis,
          playlist_covers: nextCovers,
          playlist_cover_configs: nextCoverConfigs,
        };
      });
      setActiveMixDrawer((prev) =>
        prev && prev.title === oldName
          ? { ...prev, id: `pl-${clean}`, title: clean }
          : prev
      );
      showToast(`Renamed playlist to "${clean}".`);
    },
    [showToast]
  );

  const handleUpdatePlaylistCover = useCallback(
    (mixId: string, playlistName: string, coverDataUrl: string | null) => {
      setPrefs((prev) => {
        const nextCovers = { ...(prev.playlist_covers || {}) };
        const nextCoverConfigs = { ...(prev.playlist_cover_configs || {}) };
        if (coverDataUrl) {
          nextCovers[mixId] = coverDataUrl;
          nextCoverConfigs[mixId] = {
            ...(nextCoverConfigs[mixId] || {}),
            customImage: coverDataUrl,
          };
        } else {
          delete nextCovers[mixId];
          delete nextCovers[playlistName];
          delete nextCoverConfigs[mixId];
          delete nextCoverConfigs[playlistName];
        }
        return {
          ...prev,
          playlist_covers: nextCovers,
          playlist_cover_configs: nextCoverConfigs,
        };
      });
      setActiveMixDrawer((prev) => {
        if (!prev || prev.id !== mixId) return prev;
        const fallback = withThemeCover(
          `/api/mix_cover/${prev.kind === 'folder' ? 'folder' : 'playlist'}/${encodeURIComponent(
            playlistName
          )}?title=${encodeURIComponent(playlistName)}&sub=${encodeURIComponent(prev.subtitle)}`,
          lightMode
        );
        return {
          ...prev,
          cover: coverDataUrl || fallback,
          coverConfig: coverDataUrl
            ? { ...(prev.coverConfig || {}), customImage: coverDataUrl }
            : undefined,
        };
      });
      showToast(coverDataUrl ? 'Updated playlist cover.' : 'Reset playlist cover to default.');
    },
    [lightMode, showToast]
  );

  const handleUpdatePlaylistCoverConfig = useCallback(
    (mixId: string, playlistName: string, config: PlaylistCoverConfig | null) => {
      setPrefs((prev) => {
        const nextCoverConfigs = { ...(prev.playlist_cover_configs || {}) };
        const nextCovers = { ...(prev.playlist_covers || {}) };
        if (!config) {
          delete nextCoverConfigs[mixId];
          delete nextCoverConfigs[playlistName];
          delete nextCovers[mixId];
          delete nextCovers[playlistName];
        } else {
          nextCoverConfigs[mixId] = config;
          if (config.customImage) {
            nextCovers[mixId] = config.customImage;
          } else {
            delete nextCovers[mixId];
            delete nextCovers[playlistName];
          }
        }
        return {
          ...prev,
          playlist_cover_configs: nextCoverConfigs,
          playlist_covers: nextCovers,
        };
      });
      setActiveMixDrawer((prev) => {
        if (!prev || prev.id !== mixId) return prev;
        return {
          ...prev,
          cover: config?.customImage || prev.cover,
          coverConfig: config || undefined,
        };
      });
      if (!config) {
        showToast('Reset playlist cover to default.');
      } else if (config.customImage) {
        showToast('Updated playlist cover image.');
      }
    },
    [showToast]
  );

  const handleReorderMixTracks = useCallback((mix: MixCollection, fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setActiveMixDrawer((prev) => {
      if (!prev || prev.id !== mix.id) return prev;
      const nextTracks = [...prev.tracks];
      const [moved] = nextTracks.splice(fromIdx, 1);
      if (!moved) return prev;
      nextTracks.splice(toIdx, 0, moved);
      if (prev.kind === 'playlist' && prev.id.startsWith('pl-')) {
        setPrefs((p) => ({
          ...p,
          playlists: {
            ...p.playlists,
            [prev.title]: nextTracks.map((t) => t.key),
          },
        }));
      }
      return { ...prev, tracks: nextTracks };
    });
  }, []);

  const handleRemoveTrackFromMix = useCallback(
    (mix: MixCollection, track: Track) => {
      if (mix.kind === 'playlist' && mix.id.startsWith('pl-')) {
        setPrefs((prev) => ({
          ...prev,
          playlists: {
            ...prev.playlists,
            [mix.title]: (prev.playlists[mix.title] || []).filter((k) => k !== track.key),
          },
        }));
        setActiveMixDrawer((prev) =>
          prev && prev.id === mix.id
            ? { ...prev, tracks: prev.tracks.filter((t) => t.key !== track.key) }
            : prev
        );
        showToast(`Removed "${track.title}" from ${mix.title}.`);
      }
    },
    [showToast]
  );

  const handlePlayNext = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        const next = [...prev];
        next.splice(Math.min(next.length, queueIndex + 1), 0, track);
        return next;
      });
      showToast(`"${track.title}" queued to play next.`);
    },
    [queueIndex, showToast]
  );

  const handleRemoveFromQueue = useCallback((idx: number) => {
    setQueue((prev) => {
      if (idx < 0 || idx >= prev.length) return prev;
      const removed = prev[idx];
      const next = prev.filter((_, i) => i !== idx);
      if (queueUndoTimerRef.current) window.clearTimeout(queueUndoTimerRef.current);
      setQueueUndoToast({ track: removed, index: idx });
      queueUndoTimerRef.current = window.setTimeout(() => {
        setQueueUndoToast(null);
      }, 4000);
      return next;
    });
    setQueueIndex((prevIdx) => (idx < prevIdx ? Math.max(0, prevIdx - 1) : prevIdx));
  }, []);

  const handleUndoQueueRemove = useCallback(() => {
    if (!queueUndoToast) return;
    const { track, index } = queueUndoToast;
    setQueue((prev) => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, track);
      return next;
    });
    setQueueIndex((prevIdx) => (index <= prevIdx ? prevIdx + 1 : prevIdx));
    if (queueUndoTimerRef.current) window.clearTimeout(queueUndoTimerRef.current);
    setQueueUndoToast(null);
  }, [queueUndoToast]);

  const handleReorderQueue = useCallback((fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setQueue((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setQueueIndex((prevIdx) => {
      if (prevIdx === fromIdx) return toIdx;
      if (fromIdx < prevIdx && toIdx >= prevIdx) return prevIdx - 1;
      if (fromIdx > prevIdx && toIdx <= prevIdx) return prevIdx + 1;
      return prevIdx;
    });
  }, []);

  const handleFetchTrackCoverOnline = useCallback(
    async (track: Track) => {
      try {
        const data = await safeFetchApiJson<{ results?: Array<{ cover?: string }> }>(
          `/api/itunes/search?q=${encodeURIComponent(`${track.title} ${track.artist}`)}&limit=1`
        );
        const foundCover = data?.results?.[0]?.cover;
        if (!foundCover) {
          showToast(`No online cover found for "${track.title}".`);
          return;
        }
        setPrefs((prev) => ({
          ...prev,
          custom_track_covers: { ...(prev.custom_track_covers || {}), [track.key]: foundCover },
        }));
        setTracks((prev) =>
          prev.map((t) => (t.key === track.key ? { ...t, cover: foundCover, hasOfficialCover: true } : t))
        );
        setActiveMixDrawer((prev) =>
          prev
            ? {
                ...prev,
                tracks: prev.tracks.map((t) => (t.key === track.key ? { ...t, cover: foundCover } : t)),
              }
            : prev
        );
        showToast(`Fetched online cover for "${track.title}".`);
      } catch {
        showToast('Cover lookup requires an internet connection.');
      }
    },
    [showToast]
  );

  const handleBulkSyncPlaylist = useCallback(
    async (mix: MixCollection) => {
      let syncedLyrics = 0;
      let syncedCovers = 0;
      showToast(`Syncing lyrics & covers for "${mix.title}"...`);
      for (const t of mix.tracks.slice(0, 20)) {
        if (!prefs.custom_lyrics[t.key] && !t.lyricsRaw) {
          try {
            const lyr = await safeFetchApiJson<{ raw?: string; syncedLyrics?: string }>(
              `/api/lyrics/autofind?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}`
            );
            const raw = lyr?.raw || lyr?.syncedLyrics;
            if (raw) {
              syncedLyrics++;
              setPrefs((prev) => ({
                ...prev,
                custom_lyrics: { ...prev.custom_lyrics, [t.key]: raw },
              }));
            }
          } catch {}
        }
        if (!t.hasOfficialCover && !prefs.custom_track_covers?.[t.key]) {
          try {
            const cov = await safeFetchApiJson<{ results?: Array<{ cover?: string }> }>(
              `/api/itunes/search?q=${encodeURIComponent(`${t.title} ${t.artist}`)}&limit=1`
            );
            const coverUrl = cov?.results?.[0]?.cover;
            if (coverUrl) {
              syncedCovers++;
              setPrefs((prev) => ({
                ...prev,
                custom_track_covers: { ...(prev.custom_track_covers || {}), [t.key]: coverUrl },
              }));
            }
          } catch {}
        }
      }
      showToast(`Bulk Sync complete: ${syncedLyrics} lyrics & ${syncedCovers} covers updated.`);
    },
    [prefs.custom_lyrics, prefs.custom_track_covers, showToast]
  );

  const handleGoToArtist = useCallback((artistName: string) => {
    setNowPlayingOpen(false);
    setMode('music');
    setActiveTab('discover');
    setMusicSearchQuery(artistName);
  }, []);

  const handlePromoteFlowToMainPlayer = useCallback(
    (track: Track, timeSec: number, openNowPlaying = true) => {
      // Save Flow's exact timestamp before transferring playback to Main Player
      setFlowSessionTime(timeSec);
      setFlowIsPlaying(false);
      activeAudioOwnerRef.current = 'main';
      const targetList = queue.some((t) => t.key === track.key) ? queue : tracks;
      playTrack(track, targetList, true, { startAtSec: timeSec, reuseIfSame: true });
      setFlowFullscreen(false);
      setMode('music');
      setActiveTab(lastNonFlowTabRef.current || 'home');
      if (openNowPlaying) {
        setNowPlayingOpen(true);
      } else {
        showToast(`Now playing "${track.title}" in Main Player.`);
      }
    },
    [playTrack, queue, tracks, showToast]
  );

  const handleImportPublicPlaylist = useCallback(
    async (payload: PublicPlaylistShare) => {
      const cleanName = (payload.name || 'Imported Playlist').trim().slice(0, 80);
      const matchedKeys: string[] = [];
      const newOnlineTracks: Track[] = [];

      for (const meta of payload.tracks.slice(0, 60)) {
        const localHit = tracks.find(
          (t) =>
            t.title.toLowerCase() === meta.title.toLowerCase() &&
            t.artist.toLowerCase() === meta.artist.toLowerCase()
        );
        if (localHit) {
          matchedKeys.push(localHit.key);
          continue;
        }
        const key = `Online/${meta.artist} - ${meta.title}`;
        matchedKeys.push(key);
        let previewUrl = meta.previewUrl;
        let cover = meta.cover;
        if (!previewUrl) {
          const search = await safeFetchApiJson<{ results?: any[] }>(
            `/api/itunes/search?q=${encodeURIComponent(`${meta.title} ${meta.artist}`)}&limit=1`
          ).catch(() => null);
          const first = search?.results?.[0];
          if (first) {
            previewUrl = first.previewUrl;
            cover = cover || first.cover;
          }
        }
        newOnlineTracks.push({
          id: `pub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          key,
          title: meta.title,
          artist: meta.artist,
          artists: [meta.artist],
          album: meta.album || cleanName,
          genre: 'Shared Playlist',
          folder: cleanName,
          duration: meta.duration || 30,
          cover:
            cover ||
            withThemeCover(
              `/api/mix_cover/mood/late_night?title=${encodeURIComponent(meta.title)}&sub=SHARED`,
              lightMode
            ),
          previewUrl,
          streamUrl: previewUrl,
          isOnlinePreview: true,
          moods: [],
          source: 'public-playlist',
        });
      }

      if (newOnlineTracks.length > 0) {
        setTracks((prev) => {
          const existingKeys = new Set(prev.map((t) => t.key));
          const unique = newOnlineTracks.filter((t) => !existingKeys.has(t.key));
          return [...prev, ...unique];
        });
      }

      setPrefs((prev) => ({
        ...prev,
        playlists: { ...prev.playlists, [cleanName]: matchedKeys },
        playlist_visibility: { ...(prev.playlist_visibility || {}), [cleanName]: 'public' },
      }));
      showToast(`Imported public playlist "${cleanName}" (${matchedKeys.length} tracks).`);
    },
    [tracks, lightMode, showToast]
  );

  const handleSavePrefsToDrive = async () => {
    try {
      await syncPrefsToGoogleDrive(prefs);
      showToast('Saved zoned_prefs.json to Zoned_Cloud.');
    } catch (err: any) {
      showToast(err?.message || 'Drive preferences upload failed.');
    }
  };

  const handleLoadPrefsFromDrive = async () => {
    try {
      const remote = await loadPrefsFromGoogleDrive();
      if (!remote) {
        showToast('No zoned_prefs.json found in Zoned_Cloud yet.');
        return;
      }
      setPrefs((prev) => ({
        ...prev,
        ...remote,
        personal_taste: { ...prev.personal_taste, ...(remote.personal_taste || {}) },
        settings: { ...prev.settings, ...(remote.settings || {}) },
      }));
      showToast('Restored preferences from Zoned_Cloud.');
    } catch (err: any) {
      showToast(err?.message || 'Could not load Drive preferences.');
    }
  };

  const handleDeleteDriveTrack = async (track: Track) => {
    if (!track.driveFileId) return;
    await deleteDriveFile(track.driveFileId);
    setTracks((prev) => prev.filter((t) => t.id !== track.id));
    showToast(`Deleted "${track.title}" from Zoned_Cloud.`);
  };

  // JSON / CSV Backup & Restore
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(prefs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zoned_prefs.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded zoned_prefs.json backup.');
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      setPrefs((prev) => ({
        ...prev,
        ...parsed,
        personal_taste: { ...prev.personal_taste, ...(parsed.personal_taste || {}) },
        settings: { ...prev.settings, ...(parsed.settings || {}) },
      }));
      showToast('Restored preferences from JSON.');
    } catch {
      showToast('Invalid JSON backup file.');
    }
  };

  const handleExportCsv = () => {
    const header = 'Title,Artist,Album,Genre,Folder,Plays,Liked\n';
    const rows = tracks
      .map((t) =>
        [
          t.title,
          t.artist,
          t.album,
          t.genre,
          t.folder,
          prefs.plays[t.key] || 0,
          likedSet.has(t.key) ? 'Yes' : 'No',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zoned_library.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported library CSV.');
  };

  const handleInstallPwa = async () => {
    if (pwaInstalled) {
      showToast('Zoned is already installed on this device.');
      return;
    }
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setPwaInstalled(true);
      setInstallPrompt(null);
    } else {
      showToast('Use your browser menu → "Add to Home Screen" or "Install App" to install Zoned.');
    }
  };

  const sleepLabel = useMemo(() => {
    if (sleepMode === 'timer' && sleepRemainingSec !== null) {
      const m = Math.floor(sleepRemainingSec / 60);
      const s = sleepRemainingSec % 60;
      return `${m}:${String(s).padStart(2, '0')}`;
    }
    if (sleepMode === 'end_of_track') return 'End of Track';
    if (sleepMode === 'end_of_queue') return 'End of Queue';
    return undefined;
  }, [sleepMode, sleepRemainingSec]);

  const userAvatar = prefs.settings.avatarUrl || user?.photoURL || undefined;
  const userInitial = (user?.displayName || user?.email || 'Z')[0].toUpperCase();
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const prevTrack = queue.length > 1 ? queue[(queueIndex - 1 + queue.length) % queue.length] : null;
  const nextTrack = queue.length > 1 ? queue[(queueIndex + 1) % queue.length] : null;
  const resolvedSourceMix = useMemo<MixCollection | null>(() => {
    if (!currentTrack) return activeSourceMix;
    if (
      activeSourceMix &&
      activeSourceMix.tracks.some((t) => t.id === currentTrack.id || t.key === currentTrack.key)
    ) {
      return activeSourceMix;
    }
    const folderTracks = tracks.filter((t) => t.folder === currentTrack.folder);
    return {
      id: `source-${currentTrack.folder || 'queue'}`,
      title: currentTrack.folder || currentTrack.album || 'Playing Queue',
      subtitle: currentTrack.isOnlinePreview ? 'ONLINE PREVIEW' : 'PLAYING FROM',
      kind: 'playlist',
      cover: currentTrack.cover,
      tracks: folderTracks.length > 0 ? folderTracks : queue.length > 0 ? queue : [currentTrack],
    };
  }, [activeSourceMix, currentTrack, tracks, queue]);
  const availableRewindYears = useMemo(
    () =>
      Object.keys(prefs.yearly_plays)
        .map(Number)
        .filter(Number.isFinite)
        .sort((a, b) => b - a),
    [prefs.yearly_plays]
  );

  // Video watchlist toggle
  const toggleVideoWatchlist = useCallback((video: VideoItem) => {
    setPrefs((prev) => {
      const exists = prev.video_watchlist.some((v) => v.id === video.id);
      return {
        ...prev,
        video_watchlist: exists
          ? prev.video_watchlist.filter((v) => v.id !== video.id)
          : [video, ...prev.video_watchlist],
      };
    });
  }, []);

  const handlePlayVideo = useCallback(async (video: VideoItem) => {
    pauseMainAudio();
    if (video.driveFileId && !video.streamUrl) {
      try {
        const blobUrl = await fetchDriveMediaBlobUrl(video.driveFileId);
        setPlayingVideo({ ...video, streamUrl: blobUrl });
        return;
      } catch (err: any) {
        showToast(err?.message || 'Sign in with Google Drive to stream this video.');
        return;
      }
    }
    setPlayingVideo(video);
  }, [pauseMainAudio, showToast]);

  const pinnedTrack = useMemo(
    () =>
      prefs.settings.pinnedTrackKey
        ? themedTracks.find((t) => t.key === prefs.settings.pinnedTrackKey) || null
        : null,
    [prefs.settings.pinnedTrackKey, themedTracks]
  );

  // Sync bg-dynamic / bg-pinned classes and --dyn / --dyn-bright CSS vars (never canceled by AMOLED or Pure White)
  useEffect(() => {
    const usePinned = Boolean(prefs.settings.pinnedBg && pinnedTrack);
    const useDynamic = Boolean(prefs.settings.dynamicBg && !usePinned && themedCurrentTrack);

    document.body.classList.toggle('bg-pinned', usePinned);
    document.body.classList.toggle('bg-dynamic', useDynamic);

    const rootStyle = document.documentElement.style;
    const clearVars = () => {
      rootStyle.removeProperty('--dyn');
      rootStyle.removeProperty('--dyn-bright');
      rootStyle.removeProperty('--dyn-wash-top');
      rootStyle.removeProperty('--dyn-wash-mid');
      rootStyle.removeProperty('--dyn-wash-base');
      rootStyle.removeProperty('--dyn-accent');
    };

    const sourceTrack = usePinned ? pinnedTrack : useDynamic ? themedCurrentTrack : null;
    if (!sourceTrack) {
      clearVars();
      setAmbientWashPalette(null);
      return;
    }

    let cancelled = false;
    extractCoverPalette(sourceTrack.cover, sourceTrack.key)
      .then((rawPal) => {
        if (cancelled) return;
        const mapped = toneMapPaletteForMode(rawPal, lightMode);
        rootStyle.setProperty('--dyn', rawPal[0]);
        rootStyle.setProperty('--dyn-bright', rawPal[1]);
        rootStyle.setProperty('--dyn-wash-top', mapped.topWash);
        rootStyle.setProperty('--dyn-wash-mid', mapped.midWash);
        rootStyle.setProperty('--dyn-wash-base', mapped.base);
        rootStyle.setProperty('--dyn-accent', mapped.accent);
        setAmbientWashPalette(mapped);
      })
      .catch(() => {
        if (!cancelled) {
          clearVars();
          setAmbientWashPalette(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    prefs.settings.dynamicBg,
    prefs.settings.pinnedBg,
    lightMode,
    pinnedTrack?.id,
    pinnedTrack?.cover,
    pinnedTrack?.key,
    themedCurrentTrack?.id,
    themedCurrentTrack?.cover,
    themedCurrentTrack?.key,
  ]);

  // Extract subtle track color tint for Dynamic Mini-Player whenever dynMini is ON
  useEffect(() => {
    if (!prefs.settings.dynMini || !themedCurrentTrack) {
      setMiniDynamicTint(null);
      return;
    }
    let cancelled = false;
    extractCoverPalette(themedCurrentTrack.cover, themedCurrentTrack.key)
      .then((rawPal) => {
        if (!cancelled) setMiniDynamicTint(rawPal[1] || rawPal[0]);
      })
      .catch(() => {
        if (!cancelled) setMiniDynamicTint(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    prefs.settings.dynMini,
    themedCurrentTrack?.id,
    themedCurrentTrack?.cover,
    themedCurrentTrack?.key,
  ]);

  const surfaceBg = prefs.settings.lightMode
    ? 'bg-transparent text-[#240A10]'
    : 'bg-transparent text-[#F7EFF1]';

  const slideClass =
    slidePhase === 'out'
      ? 'stagger-slide-out'
      : slidePhase === 'in'
      ? 'stagger-slide-in'
      : '';

  const isFullBleedFlow = mode === 'music' && activeTab === 'flow';

  return (
    <div className={`min-h-screen relative ${surfaceBg} flex flex-col`}>
      {/* Hidden persistent audio element — shared safely by Main Player & Flow without ever playing two tracks at once */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          if (activeAudioOwnerRef.current === 'flow') {
            setFlowSessionTime(t);
          } else {
            setCurrentTime(t);
          }
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            if (activeAudioOwnerRef.current === 'flow') {
              setFlowDuration(d);
            } else {
              setDuration(d);
            }
          }
        }}
        onEnded={() => {
          if (activeAudioOwnerRef.current === 'flow') {
            if (flowRepeatOneRef.current && audioRef.current) {
              audioRef.current.currentTime = 0;
              audioRef.current.play().catch(() => {});
            } else {
              setFlowAdvanceTick((n) => n + 1);
            }
          } else if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else {
            handleNext();
          }
        }}
      />

      {/* Silent preload sink for next track in queue */}
      <audio ref={preloadAudioRef} preload="auto" muted className="hidden" aria-hidden="true" />

      {/* Hidden video sink for native Kinetic PiP stream */}
      <video ref={pipVideoRef} muted playsInline className="hidden" />

      {/* Main Content Container */}
      <main
        ref={mainContainerRef}
        className={`relative z-10 flex-1 w-full ${
          isFullBleedFlow
            ? 'max-w-none px-0 pt-0 pb-[66px]'
            : 'max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-36'
        } ${slideClass}`}
      >
        {broadcastBanner?.active &&
          broadcastBanner.text &&
          broadcastBanner.text !== bannerDismissedText && (
            <BroadcastBanner
              text={broadcastBanner.text}
              mode={mode}
              onDismiss={() => setBannerDismissedText(broadcastBanner.text)}
            />
          )}

        {/* MUSIC MODE SCREENS */}
        {mode === 'music' && activeTab === 'home' && (
          <MusicHome
            tracks={themedTracks}
            smartMixes={smartMixes}
            playlistCoverConfigs={prefs.playlist_cover_configs}
            playlistCovers={prefs.playlist_covers}
            likedCount={prefs.liked.length}
            wishlistCount={prefs.wishlist.length}
            jumpBackIn={jumpBackIn}
            currentTrackId={themedCurrentTrack?.id}
            settings={prefs.settings}
            userAvatar={userAvatar}
            userInitial={userInitial}
            sleepLabel={sleepLabel}
            partyActive={partyBoost}
            onOpenFocus={() => setFocusOpen(true)}
            onOpenParty={() => {
              setPartyInitialTab('party');
              setPartySheetOpen(true);
            }}
            onOpenSettings={() => setActiveTab('settings')}
            onSwitchToVideo={() => switchMode('video')}
            onOpenLiked={() =>
              setActiveMixDrawer({
                id: 'liked-songs',
                title: 'Liked Songs',
                subtitle: 'OFFLINE FAVORITES',
                kind: 'playlist',
                cover: withThemeCover(
                  '/api/mix_cover/mood/late_night?title=Liked%20Songs&sub=FAVORITES',
                  lightMode
                ),
                tracks: themedTracks.filter((t) => likedSet.has(t.key)),
              })
            }
            onOpenWishlist={() => setActiveTab('library')}
            onSelectMix={(mix) => setActiveMixDrawer(mix)}
            onPlayTrack={(t, list) => playTrack(t, list, true)}
            onEnsureDriveCover={(t) => maybeExtractDriveCover(t, true)}
            onOpenPinnedPicker={() => setPinnedPickerOpen(true)}
          />
        )}

        {mode === 'music' && activeTab === 'discover' && (
          <MusicDiscover
            query={musicSearchQuery}
            resetToken={discoverResetToken}
            onQueryChange={setMusicSearchQuery}
            tracks={themedTracks}
            moodMixes={moodMixes}
            playlistCoverConfigs={prefs.playlist_cover_configs}
            playlistCovers={prefs.playlist_covers}
            history={prefs.history}
            availableRewindYears={availableRewindYears}
            wishlist={prefs.wishlist}
            personalMusicTaste={prefs.personal_taste.music}
            lightMode={lightMode}
            pinnedGlobeCountries={prefs.world_globe_countries}
            globeTop10={prefs.world_globe_top10}
            globeCityFocus={prefs.world_globe_city_focus}
            onSetGlobeCityFocus={(city) =>
              setPrefs((prev) => ({ ...prev, world_globe_city_focus: city }))
            }
            onTogglePinnedGlobeCountry={(code) =>
              setPrefs((prev) => {
                const cur = prev.world_globe_countries || ['in'];
                const exists = cur.includes(code);
                return {
                  ...prev,
                  world_globe_countries: exists
                    ? cur.filter((c) => c !== code)
                    : [...cur, code],
                };
              })
            }
            onToggleGlobeTop10={(next) =>
              setPrefs((prev) => ({ ...prev, world_globe_top10: next }))
            }
            onSelectMix={(mix) => setActiveMixDrawer(mix)}
            onPlayTrack={(t, list) => playTrack(t, list, true)}
            onPlayOnlinePreview={(item) => playOnlinePreview(item, false)}
            onToggleWishlist={toggleWishlistItem}
            onPauseMainAudio={pauseMainAudio}
            onOpenRewindYear={(yr) => setRewindYear(yr)}
            onOpenSettings={() => setActiveTab('settings')}
            userInitial={userInitial}
            userAvatar={userAvatar}
          />
        )}

        {mode === 'music' && activeTab === 'flow' && (
          <MusicFlow
            tracks={themedTracks}
            audioRef={audioRef}
            flowSessionTrack={flowSessionTrack}
            flowSessionTime={flowSessionTime}
            flowIsPlaying={flowIsPlaying}
            flowDuration={flowDuration}
            flowRepeatOne={flowRepeatOne}
            flowAdvanceTick={flowAdvanceTick}
            flowHandoff={flowHandoff}
            onConsumeFlowHandoff={() => setFlowHandoff(null)}
            onToggleFlowRepeatOne={() => setFlowRepeatOne((r) => !r)}
            onPlayFlowTrack={playFlowSessionTrack}
            onToggleFlowPlay={toggleFlowPlay}
            onSeekFlowAndPlay={seekFlowAndPlay}
            onSeekFlow={seekFlow}
            lyricsStyle={prefs.settings.lyricsStyle}
            flowBg={prefs.settings.flowBg}
            pinnedTrack={pinnedTrack}
            lightMode={prefs.settings.lightMode}
            flowMode={flowMode}
            onSetFlowMode={setFlowMode}
            persistedOfflineDeckIds={flowOfflineDeckIds}
            onPersistOfflineDeckIds={setFlowOfflineDeckIds}
            persistedTrackId={flowActiveTrackId}
            onPersistTrackId={setFlowActiveTrackId}
            inlineLyricsOpen={flowInlineLyricsOpen}
            onSetInlineLyricsOpen={setFlowInlineLyricsOpen}
            romanizeEnabledMap={romanizeEnabledMap}
            onSetRomanizeActive={handleSetRomanizeActive}
            likedKeys={likedSet}
            wishlist={prefs.wishlist}
            personalMusicTaste={prefs.personal_taste.music}
            customLyrics={prefs.custom_lyrics}
            romanizedLyricsMap={prefs.romanized_lyrics}
            trackOffsets={prefs.track_offsets}
            globalLyricsOffset={prefs.settings.lyricsOffset}
            autoFindLyrics={prefs.settings.autoFindLyrics}
            motionLoopUrls={motionLoopUrls}
            onEnsureDriveCover={(t) => maybeExtractDriveCover(t, true)}
            onEnsureMotionLoop={ensureTrackMotionLoopLoaded}
            onPromoteToMainPlayer={handlePromoteFlowToMainPlayer}
            onSaveRomanizedLines={handleSaveRomanizedLines}
            onCycleFlowBg={handleCycleFlowBg}
            onToggleLike={toggleLikeTrack}
            onToggleWishlist={(t) =>
              toggleWishlistItem({
                id: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album,
                cover: t.cover,
                previewUrl: t.previewUrl,
                source: t.source,
              })
            }
            onSaveLyricsRaw={handleSaveLyricsRaw}
            onSetTrackOffset={(trackKey, offsetSec) =>
              setPrefs((prev) => ({
                ...prev,
                track_offsets: { ...prev.track_offsets, [trackKey]: offsetSec },
              }))
            }
            onOpenAddToPlaylist={(t) => setPlaylistModalTrack(t)}
            isFullscreen={flowFullscreen}
            onSetFullscreen={setFlowFullscreen}
            onMinimizeFlow={() => {
              setFlowFullscreen(false);
              setMiniDismissed(false);
              setActiveTab(lastNonFlowTabRef.current || 'home');
            }}
            onToast={showToast}
          />
        )}

        {mode === 'music' && activeTab === 'library' && (
          <MusicLibrary
            tracks={themedTracks}
            likedKeys={likedSet}
            wishlist={prefs.wishlist}
            playlists={prefs.playlists}
            playlistVisibility={prefs.playlist_visibility}
            playlistCovers={prefs.playlist_covers}
            playlistCoverConfigs={prefs.playlist_cover_configs}
            lightMode={lightMode}
            driveConnected={driveConnected}
            driveEmail={user?.email}
            driveDiagnostic={driveDiagnostic}
            driveScanSummary={driveScanSummary}
            driveSubfolders={driveSubfolders}
            selectedDriveFolders={prefs.settings.selectedDriveMusicFolders || []}
            onToggleDriveFolder={handleToggleDriveFolder}
            onRefreshDriveFolders={handleRefreshDriveFolders}
            onConnectDrive={handleGoogleSignIn}
            onSyncDriveFolder={handleSyncDriveMedia}
            onPickZeroCasaDrive={handlePickZeroCasaDrive}
            onDeleteDriveTrack={handleDeleteDriveTrack}
            onImportLocalFiles={handleImportLocalAudio}
            onCreatePlaylist={(name, trackKeys, visibility) => {
              const clean = name.trim();
              if (!clean) return;
              setPrefs((prev) => ({
                ...prev,
                playlists: {
                  ...prev.playlists,
                  [clean]: trackKeys?.length ? trackKeys : prev.playlists[clean] || [],
                },
                playlist_visibility: {
                  ...(prev.playlist_visibility || {}),
                  [clean]: visibility || 'private',
                },
              }));
              showToast(`Created ${visibility || 'private'} playlist "${clean}".`);
            }}
            onImportPublicPlaylist={handleImportPublicPlaylist}
            onOpenMix={(mix) => setActiveMixDrawer(mix)}
            onPlayTrack={(t, list) => playTrack(t, list, true)}
            onRemoveWishlist={(id) =>
              setPrefs((prev) => ({
                ...prev,
                wishlist: prev.wishlist.filter((w) => w.id !== id),
              }))
            }
            onAssignFolder={(trackId, folder) => {
              setTracks((prev) =>
                prev.map((t) => (t.id === trackId ? { ...t, folder } : t))
              );
              showToast(`Moved track to ${folder}.`);
            }}
            onApplyTrackCover={(trackId, coverUrl) => {
              setTracks((prev) =>
                prev.map((t) => (t.id === trackId ? { ...t, cover: coverUrl } : t))
              );
              showToast('Updated album artwork.');
            }}
            onOpenSettings={() => setActiveTab('settings')}
            userInitial={userInitial}
            userAvatar={userAvatar}
          />
        )}

        {/* VIDEO MODE SCREENS */}
        {mode === 'video' && activeTab === 'vhome' && (
          <VideoHome
            localVideos={themedLocalVideos}
            resumeMap={prefs.video_resume}
            privateMode={privateVideoMode}
            avatarUrl={prefs.settings.avatarUrl}
            userPhotoUrl={user?.photoURL}
            tmdbKey={prefs.settings.tmdbKey}
            omdbKey={prefs.settings.omdbKey}
            onTogglePrivate={() => setPrivateVideoMode((v) => !v)}
            onSaveApiKeys={(tmdbKey, omdbKey) => {
              updateSettings({ tmdbKey, omdbKey });
              showToast('Saved TMDB / OMDb API settings.');
            }}
            onSwitchToMusic={() => switchMode('music')}
            onOpenSettings={() => setActiveTab('settings')}
            onPlayVideo={handlePlayVideo}
            onSelectVideo={(v) => setSelectedVideoDetail(v)}
            onRescanVideos={() => showToast(`Scanned ${localVideos.length} local & cloud videos.`)}
            onPickLocalVideos={handleImportLocalVideos}
          />
        )}

        {mode === 'video' && activeTab === 'vdiscover' && (
          <VideoDiscover
            query={videoSearchQuery}
            onQueryChange={setVideoSearchQuery}
            watchlistIds={watchlistIds}
            tmdbKey={prefs.settings.tmdbKey}
            omdbKey={prefs.settings.omdbKey}
            onSelectVideo={(v) => setSelectedVideoDetail(v)}
            onToggleWatchlist={toggleVideoWatchlist}
          />
        )}

        {mode === 'video' && activeTab === 'vflip' && (
          <VideoFlip
            deck={liveFlipDeck}
            skippedIds={prefs.video_skipped}
            watchlistIds={watchlistIds}
            tracks={themedTracks}
            onSwipeWatchlist={(v) => {
              toggleVideoWatchlist(v);
              showToast(`Added "${v.title}" to Watchlist.`);
            }}
            onSwipeSkip={(v) =>
              setPrefs((prev) => ({
                ...prev,
                video_skipped: [...prev.video_skipped, v.id],
              }))
            }
            onResetDeck={() =>
              setPrefs((prev) => ({ ...prev, video_skipped: [] }))
            }
            onSelectVideo={(v) => setSelectedVideoDetail(v)}
            onPlayTrack={(t, list) => playTrack(t, list, true)}
          />
        )}

        {mode === 'video' && activeTab === 'vlibrary' && (
          <VideoLibrary
            localVideos={themedLocalVideos}
            watchlist={prefs.video_watchlist}
            vaultLocked={prefs.settings.videoVaultLock}
            reactions={prefs.video_reactions}
            onPlayVideo={handlePlayVideo}
            onSelectVideo={(v) => setSelectedVideoDetail(v)}
            onRemoveWatchlist={toggleVideoWatchlist}
            onPickLocalVideos={handleImportPersonalVideos}
          />
        )}

        {/* SETTINGS SCREEN (Accessible in both Music & Video Mode) */}
        {activeTab === 'settings' && (
          <SettingsView
            mode={mode}
            prefs={prefs}
            tracks={themedTracks}
            user={user}
            driveConnected={driveConnected}
            termuxConnected={termuxConnected}
            sleepRemainingSec={sleepRemainingSec}
            canInstallPwa={Boolean(installPrompt)}
            pwaInstalled={pwaInstalled}
            onUpdateSettings={updateSettings}
            onSetSleepTimer={(mins) => {
              if (mins === null) {
                setSleepMode('off');
                setSleepRemainingSec(null);
              } else {
                setSleepMode('timer');
                setSleepRemainingSec(mins * 60);
                showToast(`Sleep timer set for ${mins} minutes.`);
              }
            }}
            onEditTaste={(kind) => setOnboardingKind(kind)}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onSyncDriveMedia={handleSyncDriveMedia}
            onPickZeroCasaDrive={handlePickZeroCasaDrive}
            onSavePrefsToDrive={handleSavePrefsToDrive}
            onLoadPrefsFromDrive={handleLoadPrefsFromDrive}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onExportCsv={handleExportCsv}
            onOpenSpaceSaver={() => {
              setMode('music');
              setActiveTab('library');
              showToast('Opened Library tools & Space Saver.');
            }}
            onRescanLibrary={() => {
              checkTermux();
              showToast(`Library ready: ${tracks.length} tracks indexed.`);
            }}
            onInstallPwa={handleInstallPwa}
            onOpenFeedback={() => setFeedbackOpen(true)}
            onOpenHostDashboard={() => setHostDashboardOpen(true)}
          />
        )}
      </main>

      {/* Persistent Mini-Player — remains visible over Playlists & while browsing Video Mode until a video actually plays */}
      {themedCurrentTrack &&
        !nowPlayingOpen &&
        !playingVideo &&
        !miniDismissed &&
        activeTab !== 'flow' &&
        activeTab !== 'vflip' && (
          <MiniPlayer
            track={themedCurrentTrack}
            isPlaying={isPlaying}
            progressPct={progressPct}
            duration={duration}
            liked={likedSet.has(themedCurrentTrack.key)}
            wishlisted={wishlistedIds.has(themedCurrentTrack.id)}
            dynMini={prefs.settings.dynMini}
            dynamicTint={miniDynamicTint}
            dockBottom={Boolean(activeMixDrawer)}
            swipeToSkip={prefs.settings.swipeToSkip}
            lightMode={prefs.settings.lightMode}
            onOpenNowPlaying={() => setNowPlayingOpen(true)}
            onDismiss={() => setMiniDismissed(true)}
            onTogglePlay={togglePlay}
            onToggleLike={() => toggleLikeTrack(themedCurrentTrack)}
            onLongPressHeart={() => setPlaylistModalTrack(themedCurrentTrack)}
            onToggleWishlist={() =>
              toggleWishlistItem({
                id: themedCurrentTrack.id,
                title: themedCurrentTrack.title,
                artist: themedCurrentTrack.artist,
                album: themedCurrentTrack.album,
                cover: themedCurrentTrack.cover,
                previewUrl: themedCurrentTrack.previewUrl,
              })
            }
            onNext={handleNext}
            onPrev={handlePrev}
            onSeek={(sec) => {
              if (audioRef.current && audioLoadedOwnerRef.current === 'main') {
                audioRef.current.currentTime = sec;
              }
              setCurrentTime(sec);
            }}
            onTogglePip={handleTogglePip}
          />
        )}

      {/* Offscreen canvas for native browser Picture-in-Picture stream */}
      {(pipActive || pipFallbackOpen) && (
        <canvas
          ref={pipCanvasRef}
          data-testid="kinetic-pip-canvas"
          className="fixed -left-[9999px] top-0 pointer-events-none opacity-0"
        />
      )}

      {/* Clean Toolbar-less Free-Drag & 2-Finger Pinch-to-Zoom Floating Kinetic Lyrics PiP Window */}
      {pipFallbackOpen && (
        <div
          ref={pipCardRef}
          data-testid="floating-pip-window"
          data-pip-preset={prefs.settings.pipPreset}
          data-pip-scale={pipScale.toFixed(2)}
          role="dialog"
          aria-label="Kinetic Pop-Out Lyrics Window"
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              pipDragRef.current = null;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pipPinchRef.current = {
                startDist: Math.max(10, Math.hypot(dx, dy)),
                startScale: pipScale,
              };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pipPinchRef.current) {
              e.preventDefault();
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy);
              const nextScale = Math.max(
                0.7,
                Math.min(1.65, pipPinchRef.current.startScale * (dist / pipPinchRef.current.startDist))
              );
              setPipScale(Number(nextScale.toFixed(3)));
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pipPinchRef.current = null;
            }
          }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            if (pipPinchRef.current) return;
            e.preventDefault();
            const startX = e.clientX;
            const startY = e.clientY;
            const rectStart = pipCardRef.current?.getBoundingClientRect();
            const origX = rectStart ? Math.round(rectStart.left) : pipPos.x;
            const origY = rectStart ? Math.round(rectStart.top) : pipPos.y;
            pipDragRef.current = { startX, startY, origX, origY, moved: false };
            const onMove = (ev: PointerEvent) => {
              if (pipPinchRef.current) return;
              const drag = pipDragRef.current;
              if (!drag) return;
              const dist = Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY);
              if (dist >= 6) {
                drag.moved = true;
              }
              if (!drag.moved) return;
              const rect = pipCardRef.current?.getBoundingClientRect();
              const cardW = rect?.width || 320;
              const cardH = rect?.height || 150;
              const maxX = Math.max(8, window.innerWidth - cardW - 8);
              const maxY = Math.max(8, window.innerHeight - cardH - 8);
              const nextX = Math.max(8, Math.min(maxX, drag.origX + (ev.clientX - drag.startX)));
              const nextY = Math.max(8, Math.min(maxY, drag.origY + (ev.clientY - drag.startY)));
              setPipPos({ x: Math.round(nextX), y: Math.round(nextY) });
            };
            const onUp = () => {
              const wasTap = Boolean(pipDragRef.current && !pipDragRef.current.moved);
              pipDragRef.current = null;
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onUp);
              if (wasTap) {
                revealPipCloseTemporarily();
              }
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
          }}
          style={(() => {
            const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
            const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
            const baseW =
              prefs.settings.pipPreset === 'compact'
                ? 280
                : prefs.settings.pipPreset === 'vertical'
                ? 240
                : prefs.settings.pipPreset === 'square'
                ? 292
                : 350;
            const baseH =
              prefs.settings.pipPreset === 'compact'
                ? 88
                : prefs.settings.pipPreset === 'vertical'
                ? 368
                : prefs.settings.pipPreset === 'square'
                ? 284
                : 152;
            const w = Math.min(Math.round(baseW * pipScale), Math.max(180, vw - 16));
            const h = Math.min(Math.round(baseH * pipScale), Math.max(80, vh - 16));
            const clampedX = Math.max(8, Math.min(Math.max(8, vw - w - 8), pipPos.x));
            const clampedY = Math.max(8, Math.min(Math.max(8, vh - h - 8), pipPos.y));
            return {
              left: `${clampedX}px`,
              top: `${clampedY}px`,
              width: `${w}px`,
              minHeight: `${h}px`,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: 'calc(100dvh - 16px)',
            };
          })()}
          className={`fixed z-[65] rounded-2xl overflow-hidden border shadow-2xl select-none cursor-grab active:cursor-grabbing touch-none flex flex-col justify-center ${
            lightMode
              ? 'bg-[#F7EFF1]/96 border-[rgba(122,24,43,0.2)]'
              : prefs.settings.amoled
              ? 'bg-black/96 border-white/15'
              : 'bg-[#170A0F]/96 border-[#B66773]/25'
          }`}
        >
          {/* Auto-hiding single-tap PiP controls: dead-center Play/Pause + top-right Close (hidden by default, revealed for 3s on single tap) */}
          <div
            data-testid="floating-pip-controls"
            data-visible={pipCloseVisible ? 'true' : 'false'}
            className={`absolute inset-0 z-20 pointer-events-none transition-opacity duration-200 ${
              pipCloseVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {/* Dead-center translucent circular Play/Pause touch target */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <button
                type="button"
                data-testid="floating-pip-play-btn"
                data-visible={pipCloseVisible ? 'true' : 'false'}
                onClick={(e) => {
                  e.stopPropagation();
                  void togglePlay();
                  revealPipCloseTemporarily();
                }}
                aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
                aria-hidden={!pipCloseVisible}
                tabIndex={pipCloseVisible ? 0 : -1}
                className={`w-12 h-12 rounded-full flex items-center justify-center backdrop-blur-sm border transition-transform active:scale-95 ${
                  pipCloseVisible ? 'pointer-events-auto' : 'pointer-events-none'
                } ${
                  lightMode
                    ? 'bg-black/20 border-black/15 text-zinc-900 hover:bg-black/30'
                    : 'bg-black/65 border-white/15 text-white hover:bg-black/80'
                }`}
              >
                {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </button>
            </div>

            {/* Close (×) strictly top-right */}
            <button
              type="button"
              data-testid="floating-pip-close-btn"
              data-visible={pipCloseVisible ? 'true' : 'false'}
              onClick={(e) => {
                e.stopPropagation();
                handleTogglePip();
              }}
              aria-label="Close Pop-Out Lyrics"
              aria-hidden={!pipCloseVisible}
              tabIndex={pipCloseVisible ? 0 : -1}
              className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                pipCloseVisible ? 'pointer-events-auto' : 'pointer-events-none'
              } ${
                lightMode
                  ? 'bg-black/15 text-zinc-700 hover:bg-black/25'
                  : 'bg-black/75 text-zinc-200 hover:text-white hover:bg-black/95'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {prefs.settings.pipShowTitle && themedCurrentTrack && (
            <div data-testid="floating-pip-title" className="px-3.5 pt-2.5 text-center shrink-0 w-full">
              <div className="font-zoned-heading text-xs text-[#C2465C] leading-tight line-clamp-2 break-words">
                {themedCurrentTrack.title}
                {themedCurrentTrack.artist ? ` — ${themedCurrentTrack.artist}` : ''}
              </div>
            </div>
          )}

          <KineticLyrics
            lines={lyrics}
            transformedLines={activePipRomanizedLines}
            activeIndex={activeLyricIdx}
            currentTime={pipLyricClock.timeSec}
            offsetSec={effectiveOffset}
            lyricsStyle="wordpop"
            synced={lyricsSynced}
            variant="pip"
            pipAnimation={prefs.settings.pipAnimation}
            pipPreset={prefs.settings.pipPreset}
            kineticEnabled={prefs.settings.kineticPip}
            lightMode={lightMode}
            className="flex-1"
          />
        </div>
      )}

      {/* Bottom 4-Tab Navigation Bar (hidden while Flow Fullscreen is active) */}
      {!(mode === 'music' && activeTab === 'flow' && flowFullscreen) && (
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--hairline)] backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 94%, transparent)' }}
      >
        <div className="max-w-xl mx-auto grid grid-cols-4 h-[66px]">
          {mode === 'music' ? (
            <>
              <button
                type="button"
                onClick={handleHomeNavClick}
                aria-current={activeTab === 'home' ? 'page' : undefined}
                title="Double-tap Home to switch to Video Mode"
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'home' ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavHomeIcon size={22} />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'discover') {
                    setMusicSearchQuery('');
                    setDiscoverResetToken((n) => n + 1);
                  } else {
                    setActiveTab('discover');
                  }
                }}
                aria-current={activeTab === 'discover' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'discover' ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavDiscoverIcon size={22} />
                <span>Discover</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('flow')}
                aria-current={activeTab === 'flow' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'flow' ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavFlowIcon size={22} />
                <span>Flow</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                aria-current={activeTab === 'library' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'library' ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavLibraryIcon size={22} />
                <span>Library</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleHomeNavClick}
                aria-current={activeTab === 'vhome' ? 'page' : undefined}
                title="Double-tap Home to switch to Music Mode"
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'vhome' ? 'text-[#B86B89]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavHomeIcon size={22} />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('vdiscover')}
                aria-current={activeTab === 'vdiscover' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'vdiscover' ? 'text-[#B86B89]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavDiscoverIcon size={22} />
                <span>Discover</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('vflip')}
                aria-current={activeTab === 'vflip' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'vflip' ? 'text-[#B86B89]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavFlipIcon size={22} />
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('vlibrary')}
                aria-current={activeTab === 'vlibrary' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  activeTab === 'vlibrary' ? 'text-[#B86B89]' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <NavLibraryIcon size={22} />
                <span>Library</span>
              </button>
            </>
          )}
        </div>
      </nav>
      )}

      {/* Modals & Sheets */}
      <MixPlaylistDrawer
        mix={activeMixDrawer}
        currentTrackId={themedCurrentTrack?.id}
        likedKeys={likedSet}
        lightMode={prefs.settings.lightMode}
        playlistCoverConfigs={prefs.playlist_cover_configs}
        playlistCovers={prefs.playlist_covers}
        recommendationInjector={prefs.settings.recommendationInjector}
        onToggleRecommendationInjector={() =>
          updateSettings({ recommendationInjector: !prefs.settings.recommendationInjector })
        }
        onToggleVisibility={
          activeMixDrawer &&
          activeMixDrawer.kind === 'playlist' &&
          Object.prototype.hasOwnProperty.call(prefs.playlists, activeMixDrawer.title)
            ? () => handleTogglePlaylistVisibility(activeMixDrawer.title)
            : undefined
        }
        onRenamePlaylist={handleRenamePlaylist}
        onUpdatePlaylistCover={handleUpdatePlaylistCover}
        onUpdatePlaylistCoverConfig={handleUpdatePlaylistCoverConfig}
        onBulkSyncPlaylist={handleBulkSyncPlaylist}
        onReorderTracks={handleReorderMixTracks}
        onRemoveTrack={handleRemoveTrackFromMix}
        onPlayNext={handlePlayNext}
        onAddToPlaylist={(t) => setPlaylistModalTrack(t)}
        onGoToArtist={handleGoToArtist}
        onFetchTrackCover={handleFetchTrackCoverOnline}
        onEnsureDriveCover={(t) => maybeExtractDriveCover(t, true)}
        motionLoopUrls={motionLoopUrls}
        onSetTrackMotionLoop={handleSetTrackMotionLoop}
        onToast={showToast}
        onClose={() => setActiveMixDrawer(null)}
        onPlayAll={(list, shouldShuffle, startIndex = 0) => {
          if (!list.length) return;
          if (activeMixDrawer) setActiveSourceMix(activeMixDrawer);
          if (shouldShuffle) {
            const randStart = Math.floor(Math.random() * list.length);
            const { queue: ordered } = shuffleQueuePreservingCurrent(list, randStart);
            setShuffle(true);
            playTrack(ordered[0], ordered, true);
          } else {
            setShuffle(false);
            playTrack(list[startIndex] || list[0], list, true);
          }
          // Keep the open playlist view right in place (NEVER close or redirect!)
        }}
        onToggleLike={toggleLikeTrack}
      />

      <NowPlaying
        open={nowPlayingOpen}
        audioRef={audioRef}
        track={themedCurrentTrack}
        prevTrack={prevTrack ? { ...prevTrack, cover: withThemeCover(prevTrack.cover, lightMode) } : null}
        nextTrack={nextTrack ? { ...nextTrack, cover: withThemeCover(nextTrack.cover, lightMode) } : null}
        sourceMix={resolvedSourceMix}
        queue={queue}
        queueIndex={queueIndex}
        allTracks={themedTracks}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        shuffle={shuffle}
        repeatMode={repeatMode}
        liked={themedCurrentTrack ? likedSet.has(themedCurrentTrack.key) : false}
        wishlisted={themedCurrentTrack ? wishlistedIds.has(themedCurrentTrack.id) : false}
        wishlistedIds={wishlistedIds}
        lyrics={lyrics}
        lyricsSynced={lyricsSynced}
        cachedRomanizedLines={
          themedCurrentTrack ? prefs.romanized_lyrics[themedCurrentTrack.key] : undefined
        }
        romanizeActive={Boolean(themedCurrentTrack && romanizeEnabledMap[themedCurrentTrack.key])}
        onSetRomanizeActive={handleSetRomanizeActive}
        aiCredits={prefs.ai_credits}
        trackOffsets={prefs.track_offsets}
        bookmarks={themedCurrentTrack ? prefs.bookmarks[themedCurrentTrack.key] || [] : []}
        settings={prefs.settings}
        ambientWash={ambientWashPalette}
        sleepLabel={sleepLabel}
        onClose={() => setNowPlayingOpen(false)}
        onOpenSourceMix={() => {
          if (resolvedSourceMix) {
            setNowPlayingOpen(false);
            setActiveMixDrawer(resolvedSourceMix);
          }
        }}
        onTogglePlay={togglePlay}
        onNext={handleNext}
        onPrev={handlePrev}
        onSeek={(sec) => {
          if (audioRef.current && audioLoadedOwnerRef.current === 'main') {
            audioRef.current.currentTime = sec;
          }
          setCurrentTime(sec);
        }}
        onSeekAndPlay={seekAndPlay}
        onSkipDelta={(delta) => {
          const target = Math.max(0, Math.min(duration || 1, currentTime + delta));
          if (audioRef.current && audioLoadedOwnerRef.current === 'main') {
            audioRef.current.currentTime = target;
          }
          setCurrentTime(target);
        }}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={() =>
          setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onToggleLike={() => themedCurrentTrack && toggleLikeTrack(themedCurrentTrack)}
        onToggleWishlistCurrent={() =>
          themedCurrentTrack &&
          toggleWishlistItem({
            id: themedCurrentTrack.id,
            title: themedCurrentTrack.title,
            artist: themedCurrentTrack.artist,
            album: themedCurrentTrack.album,
            cover: themedCurrentTrack.cover,
            previewUrl: themedCurrentTrack.previewUrl,
          })
        }
        onToggleWishlistItem={toggleWishlistItem}
        onPlayTrack={(t, list, fromCurious) =>
          playTrack(t, list, true, { pushToBackStack: Boolean(fromCurious) })
        }
        onPlayOnlinePreview={(item, fromCurious) => playOnlinePreview(item, Boolean(fromCurious))}
        onRemoveFromQueue={handleRemoveFromQueue}
        onReorderQueue={handleReorderQueue}
        onPlayNext={handlePlayNext}
        onAddToPlaylist={(t) => setPlaylistModalTrack(t)}
        onGoToArtist={handleGoToArtist}
        onFetchTrackCover={handleFetchTrackCoverOnline}
        motionLoopUrls={motionLoopUrls}
        onSetTrackMotionLoop={handleSetTrackMotionLoop}
        onTogglePip={handleTogglePip}
        onOpenFxSheet={() => {
          setPartyInitialTab('eq');
          setPartySheetOpen(true);
        }}
        onToggleRecommendationInjector={() =>
          updateSettings({ recommendationInjector: !prefs.settings.recommendationInjector })
        }
        onSetLyricsStyle={(style) => updateSettings({ lyricsStyle: style })}
        onSetTrackOffset={(trackKey, offsetSec) =>
          setPrefs((prev) => ({
            ...prev,
            track_offsets: { ...prev.track_offsets, [trackKey]: offsetSec },
          }))
        }
        onSaveLyricsRaw={handleSaveLyricsRaw}
        hasLyricsOverride={Boolean(themedCurrentTrack && prefs.custom_lyrics[themedCurrentTrack.key])}
        onRevertLyricsToFile={handleRevertLyricsToFile}
        onPlayInFlow={handlePlayInFlow}
        onSaveRomanizedLines={handleSaveRomanizedLines}
        onConsumeAiCredit={handleConsumeAiCredit}
        onAddBookmarkMinus10={() => {
          if (!themedCurrentTrack) return;
          const timeSec = Math.max(0, Math.floor(currentTime - 10));
          const bm = {
            id: `bm-${Date.now()}`,
            timeSec,
            label: `Saved @ ${Math.floor(timeSec / 60)}:${String(timeSec % 60).padStart(2, '0')}`,
            createdAt: Date.now(),
          };
          setPrefs((prev) => ({
            ...prev,
            bookmarks: {
              ...prev.bookmarks,
              [themedCurrentTrack.key]: [bm, ...(prev.bookmarks[themedCurrentTrack.key] || [])],
            },
          }));
          showToast('Saved bookmark (-10s).');
        }}
        onDeleteBookmark={(id) => {
          if (!themedCurrentTrack) return;
          setPrefs((prev) => ({
            ...prev,
            bookmarks: {
              ...prev.bookmarks,
              [themedCurrentTrack.key]: (prev.bookmarks[themedCurrentTrack.key] || []).filter(
                (b) => b.id !== id
              ),
            },
          }));
        }}
        onToast={showToast}
      />

      <RewindModal
        year={rewindYear}
        yearlyPlays={rewindYear ? prefs.yearly_plays[String(rewindYear)] || {} : {}}
        tracks={themedTracks}
        onClose={() => setRewindYear(null)}
        onPlayTopTracks={(list) => {
          if (list.length) playTrack(list[0], list, true);
          setRewindYear(null);
        }}
      />

      <FocusStudio
        open={focusOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        activeLyric={activeLyricText}
        onClose={() => setFocusOpen(false)}
        onTogglePlay={togglePlay}
        onNext={handleNext}
        onPrev={handlePrev}
      />

      <PartySheet
        open={partySheetOpen}
        initialTab={partyInitialTab}
        partyBoost={partyBoost}
        eqBands={eqBands}
        bassBoost={bassBoost}
        playbackSpeed={playbackSpeed}
        slowedReverb={slowedReverb}
        sleepLabel={sleepLabel}
        onClose={() => setPartySheetOpen(false)}
        onTogglePartyBoost={() => setPartyBoost((v) => !v)}
        onStartAutoPartyMix={() => {
          const hype = tracks.filter(
            (t) => t.moods.includes('party') || t.moods.includes('gym') || t.moods.includes('upbeat')
          );
          const list = hype.length ? hype : tracks;
          setPartyBoost(true);
          setEqBands([...EQ_PRESETS.Gym.bands]);
          setBassBoost(EQ_PRESETS.Gym.bass);
          playTrack(list[0], list, true);
          setPartySheetOpen(false);
          showToast('Party Mode & Auto Party Mix active.');
        }}
        onChangeEqBand={(idx, db) =>
          setEqBands((prev) => prev.map((v, i) => (i === idx ? db : v)))
        }
        onApplyEqPreset={(preset) => {
          const p = EQ_PRESETS[preset];
          if (p) {
            setEqBands([...p.bands]);
            setBassBoost(p.bass);
          }
        }}
        onChangeBass={setBassBoost}
        onChangeSpeed={setPlaybackSpeed}
        onToggleSlowedReverb={() => setSlowedReverb((v) => !v)}
        onSetSleepMinutes={(mins) => {
          setSleepMode('timer');
          setSleepRemainingSec(mins * 60);
          showToast(`Sleep timer set for ${mins} minutes.`);
        }}
        onSetSleepEndOfTrack={() => {
          setSleepMode('end_of_track');
          setSleepRemainingSec(null);
          showToast('Will pause at end of current track.');
        }}
        onSetSleepEndOfQueue={() => {
          setSleepMode('end_of_queue');
          setSleepRemainingSec(null);
          showToast('Will pause at end of queue.');
        }}
        onClearSleep={() => {
          setSleepMode('off');
          setSleepRemainingSec(null);
        }}
      />

      <VideoDetailModal
        video={selectedVideoDetail}
        allCatalog={allVideoCatalog}
        tracks={themedTracks}
        isWatchlisted={selectedVideoDetail ? watchlistIds.has(selectedVideoDetail.id) : false}
        reaction={
          selectedVideoDetail ? prefs.video_reactions?.[selectedVideoDetail.id] || null : null
        }
        onClose={() => setSelectedVideoDetail(null)}
        onToggleWatchlist={toggleVideoWatchlist}
        onSetReaction={handleSetVideoReaction}
        onPlayVideo={(v) => {
          setSelectedVideoDetail(null);
          handlePlayVideo(v);
        }}
        onPlayTrack={(t, list) => {
          playTrack(t, list, true);
          showToast(`Playing OST: ${t.title}`);
        }}
        onSelectVideo={(v) => setSelectedVideoDetail(v)}
      />

      <ProVideoPlayer
        video={playingVideo}
        allCatalog={allVideoCatalog}
        tracks={themedTracks}
        settings={prefs.settings}
        resumeSec={playingVideo ? prefs.video_resume[playingVideo.id] || playingVideo.resumeSec || 0 : 0}
        bookmarks={playingVideo ? prefs.video_bookmarks[playingVideo.id] || [] : []}
        privateMode={privateVideoMode}
        isWatchlisted={playingVideo ? watchlistIds.has(playingVideo.id) : false}
        reaction={playingVideo ? prefs.video_reactions?.[playingVideo.id] || null : null}
        onClose={() => setPlayingVideo(null)}
        onUpdateResume={(videoId, sec) =>
          setPrefs((prev) => ({
            ...prev,
            video_resume: { ...prev.video_resume, [videoId]: sec },
          }))
        }
        onAddBookmark={(videoId, timeSec, label) => {
          const bm = { id: `vbm-${Date.now()}`, timeSec, label, createdAt: Date.now() };
          setPrefs((prev) => ({
            ...prev,
            video_bookmarks: {
              ...prev.video_bookmarks,
              [videoId]: [bm, ...(prev.video_bookmarks[videoId] || [])],
            },
          }));
          showToast(`Saved ${label}`);
        }}
        onToggleWatchlist={toggleVideoWatchlist}
        onSetReaction={handleSetVideoReaction}
        onSelectVideo={handlePlayVideo}
        onPlayTrack={(t, list) => {
          playTrack(t, list, true);
          showToast(`Playing OST: ${t.title}`);
        }}
      />

      {/* 1-Tap Add/Remove Playlists Modal (also opened by Mini-Player Heart long-press) */}
      {playlistModalTrack && (
        <div
          data-testid="quick-playlist-modal"
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Playlists for Track"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlaylistModalTrack(null);
          }}
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#101014] border border-[rgba(255,255,255,0.09)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-zoned-heading text-xl text-white">Save to Playlists</h3>
              <button
                type="button"
                onClick={() => setPlaylistModalTrack(null)}
                aria-label="Close playlist picker"
                className="w-8 h-8 rounded-full bg-[#191920] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 truncate">
              {playlistModalTrack.title} — {playlistModalTrack.artist}
            </p>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {Object.keys(prefs.playlists).length === 0 && (
                <p className="text-xs text-zinc-500 py-2">No playlists yet — create one below.</p>
              )}
              {Object.keys(prefs.playlists).map((name) => {
                const list = prefs.playlists[name] || [];
                const inPl = list.includes(playlistModalTrack.key);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setPrefs((prev) => {
                        const existing = prev.playlists[name] || [];
                        const has = existing.includes(playlistModalTrack.key);
                        return {
                          ...prev,
                          playlists: {
                            ...prev.playlists,
                            [name]: has
                              ? existing.filter((k) => k !== playlistModalTrack.key)
                              : [...existing, playlistModalTrack.key],
                          },
                        };
                      });
                      showToast(inPl ? `Removed from "${name}".` : `Added to "${name}".`);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs transition-colors ${
                      inPl
                        ? 'bg-[#7B1E30]/25 border-[#C2465C]/60 text-white'
                        : 'bg-[#17171D] border-white/[0.06] hover:bg-[#1F1F27] text-zinc-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          inPl ? 'bg-[#7B1E30] border-[#C2465C] text-white' : 'border-white/20'
                        }`}
                      >
                        {inPl && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate font-medium">{name}</span>
                    </span>
                    <span className="text-zinc-400 font-mono-num shrink-0">{list.length}</span>
                  </button>
                );
              })}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = newPlaylistName.trim();
                if (!clean) return;
                setPrefs((prev) => ({
                  ...prev,
                  playlists: {
                    ...prev.playlists,
                    [clean]: [playlistModalTrack.key],
                  },
                }));
                setNewPlaylistName('');
                showToast(`Created "${clean}" with track.`);
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.08)] text-xs text-white"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-[#7B1E30] text-xs font-medium text-white z-accent-btn inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Personal Taste Onboarding Modal (Audio 3-Tab / Video 4-Tab) */}
      {onboardingKind && (
        <OnboardingModal
          kind={onboardingKind}
          initialSelected={
            onboardingKind === 'music' ? prefs.personal_taste.music : prefs.personal_taste.video
          }
          initialStructured={
            onboardingKind === 'music'
              ? {
                  languages: prefs.personal_taste.musicLanguages || [],
                  genres: prefs.personal_taste.musicGenres || [],
                  peopleOrArtists: prefs.personal_taste.musicArtists || [],
                }
              : {
                  languages: prefs.personal_taste.videoLanguages || [],
                  genres: prefs.personal_taste.videoGenres || [],
                  peopleOrArtists: prefs.personal_taste.videoPeople || [],
                  titles: prefs.personal_taste.videoTitles || [],
                }
          }
          onSave={(selected, structured) => {
            setPrefs((prev) => ({
              ...prev,
              personal_taste:
                onboardingKind === 'music'
                  ? {
                      ...prev.personal_taste,
                      music: selected,
                      musicLanguages: structured.languages,
                      musicGenres: structured.genres,
                      musicArtists: structured.peopleOrArtists,
                      musicOnboarded: true,
                    }
                  : {
                      ...prev.personal_taste,
                      video: selected,
                      videoLanguages: structured.languages,
                      videoGenres: structured.genres,
                      videoPeople: structured.peopleOrArtists,
                      videoTitles: structured.titles || [],
                      videoOnboarded: true,
                    },
            }));
            setOnboardingKind(null);
            showToast('Personal taste profile saved.');
          }}
          onSkip={() => {
            setPrefs((prev) => ({
              ...prev,
              personal_taste:
                onboardingKind === 'music'
                  ? { ...prev.personal_taste, musicOnboarded: true }
                  : { ...prev.personal_taste, videoOnboarded: true },
            }));
            setOnboardingKind(null);
          }}
        />
      )}

      <FeedbackModal
        open={feedbackOpen}
        user={user}
        activeMode={mode}
        activeTab={activeTab}
        bugLogs={bugLogs}
        onClose={() => setFeedbackOpen(false)}
        onGoogleSignIn={handleGoogleSignIn}
      />

      <HostDashboard
        open={hostDashboardOpen}
        onClose={() => setHostDashboardOpen(false)}
      />

      <BugTrackerPill
        logs={bugLogs}
        visible={prefs.settings.showBugPill}
        onDismiss={() => updateSettings({ showBugPill: false })}
        onReportBug={() => setFeedbackOpen(true)}
      />

      <PinnedSongPickerModal
        open={pinnedPickerOpen}
        tracks={themedTracks}
        pinnedTrackKey={prefs.settings.pinnedTrackKey}
        lightMode={prefs.settings.lightMode}
        onSelect={(trackKey) => updateSettings({ pinnedTrackKey: trackKey })}
        onClose={() => setPinnedPickerOpen(false)}
      />

      {/* 1-Tap Google Drive Session Reconnect Banner (visible right inside Now Playing / Flow / Library) */}
      {driveReconnectBanner && (
        <div
          role="alert"
          data-testid="drive-reconnect-banner"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[95] max-w-[92vw] px-3.5 py-2 rounded-2xl border shadow-xl flex items-center gap-2.5 text-xs ${
            prefs.settings.lightMode
              ? 'bg-[#FBF6F7]/96 border-[#7A182B]/30 text-[#240A10]'
              : 'bg-[#181316]/96 border-[#C2465C]/45 text-zinc-100'
          }`}
        >
          <span className="font-medium leading-snug">Google Drive session expired</span>
          <button
            type="button"
            data-testid="drive-reconnect-banner-btn"
            disabled={driveReconnecting}
            onClick={handleReconnectDriveAndResume}
            className="shrink-0 px-3 py-1 rounded-full bg-[#7A182B] hover:bg-[#912439] disabled:opacity-60 text-[#FBF5F7] z-accent-btn text-[11px] font-semibold transition-colors"
          >
            {driveReconnecting ? 'Reconnecting…' : 'Reconnect'}
          </button>
          <button
            type="button"
            onClick={() => setDriveReconnectBanner(null)}
            aria-label="Dismiss reconnect notice"
            className={`p-1 rounded-full transition-colors ${
              prefs.settings.lightMode ? 'text-[#66434C] hover:bg-black/5' : 'text-zinc-400 hover:bg-white/10'
            }`}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Queue Swipe-to-Remove Undo Toast (4s top matte pill) */}
      {queueUndoToast && !driveReconnectBanner && (
        <div
          role="status"
          data-testid="queue-undo-toast"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[94] px-4 py-2 rounded-full bg-[#15151B]/95 border border-[#C2465C]/50 text-xs font-medium text-zinc-100 shadow-lg flex items-center gap-3"
        >
          <span className="truncate max-w-[200px]">Removed "{queueUndoToast.track.title}"</span>
          <button
            type="button"
            onClick={handleUndoQueueRemove}
            className="px-2.5 py-1 rounded-full bg-[#7A182B] hover:bg-[#912439] text-[#FBF5F7] z-accent-btn text-[11px] font-semibold flex items-center gap-1"
          >
            <RotateCcw size={11} />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Subtle Toast (NEVER triggered by Flow BG cycling!) */}
      {toast && !queueUndoToast && !driveReconnectBanner && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[93] px-4 py-2 rounded-full bg-[#15151B]/95 border border-[rgba(255,255,255,0.12)] text-xs font-medium text-zinc-100 shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
