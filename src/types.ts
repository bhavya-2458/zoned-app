export type AppMode = 'music' | 'video';
export type MusicTab = 'home' | 'discover' | 'flow' | 'library' | 'settings';
export type VideoTab = 'vhome' | 'vdiscover' | 'vflip' | 'vlibrary' | 'settings';
export type ActiveTab = MusicTab | VideoTab;

export type FlowBgStyle = 'art' | 'dynamic' | 'pinned' | 'burgundy' | 'matte' | 'amoled' | 'motion';
export type AppBgMode = 'wash' | 'dynamic' | 'pinned';
export type LyricsStyle = 'wordpop' | 'fullline';
export type PipAnimationStyle = 'jump' | 'bounce' | 'spotlight';
export type PipPreset = 'compact' | 'card' | 'square' | 'vertical';
export type ModeSwitchSpeed = 'snappy' | 'normal' | 'cinematic';
export type DataSourceMode = 'auto' | 'web' | 'termux';
export type VideoReaction = 'loved' | 'liked' | 'okayish' | 'disappointment';
export type PlaylistVisibility = 'private' | 'public';

export type PlaylistCoverTemplateId =
  | 'ripples'
  | 'lattice'
  | 'wave'
  | 'ramp'
  | 'vinyl'
  | 'echoes'
  | 'frequency'
  | 'phase'
  | 'tempo'
  | 'isometric';

export type PlaylistCoverTheme = 'burgundy' | 'dark';

export interface PlaylistCoverConfig {
  templateId?: PlaylistCoverTemplateId;
  theme?: PlaylistCoverTheme;
  customImage?: string | null;
}

export interface LyricWord {
  time: number;
  endTime?: number;
  text: string;
}

export interface LyricLine {
  time: number;
  text: string;
  words?: LyricWord[];
}

export interface Track {
  id: string;
  key: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  genre: string;
  folder: string;
  duration: number;
  cover: string;
  streamUrl?: string;
  previewUrl?: string;
  viewUrl?: string;
  isOnlinePreview?: boolean;
  isCloud?: boolean;
  isLocalFile?: boolean;
  driveFileId?: string;
  lrcDriveFileId?: string;
  pinnedOffline?: boolean;
  lyricsRaw?: string;
  moods: string[];
  year?: string;
  bitrate?: number;
  sizeMb?: number;
  source?: string;
  addedAt?: number;
  hasOfficialCover?: boolean;
  isDemo?: boolean;
}

export interface VideoSubtitleTrack {
  id: string;
  label: string;
  lang: string;
  vttUrl: string;
}

export interface VideoItem {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  year: string;
  rating: string;
  imdbRating?: string;
  imdbId?: string;
  poster: string;
  summary: string;
  genres: string[];
  director: string;
  cast: string[];
  ottIndia: string[];
  streamUrl?: string;
  previewUrl?: string;
  folder?: string;
  seriesName?: string;
  franchise?: string;
  season?: number;
  episode?: number;
  duration?: number;
  resumeSec?: number;
  driveFileId?: string;
  isLocal?: boolean;
  isPersonal?: boolean;
  sizeMb?: number;
  subtitles?: VideoSubtitleTrack[];
  ostKeywords?: string[];
  source?: string;
}

export interface WishlistItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  previewUrl?: string;
  addedAt: number;
  source?: string;
}

export interface HistoryEntry {
  trackKey: string;
  trackId: string;
  title: string;
  artist: string;
  cover: string;
  playedAt: number;
  durationSec: number;
}

export interface Bookmark {
  id: string;
  timeSec: number;
  label: string;
  createdAt: number;
}

export interface PublicPlaylistTrackMeta {
  title: string;
  artist: string;
  album?: string;
  cover?: string;
  previewUrl?: string;
  duration?: number;
}

export interface PublicPlaylistShare {
  version: 1;
  name: string;
  visibility: 'public';
  createdBy?: string;
  tracks: PublicPlaylistTrackMeta[];
}

export interface PersonalTaste {
  music: string[];
  video: string[];
  musicLanguages?: string[];
  musicGenres?: string[];
  musicArtists?: string[];
  videoLanguages?: string[];
  videoGenres?: string[];
  videoPeople?: string[];
  videoTitles?: string[];
  musicOnboarded: boolean;
  videoOnboarded: boolean;
}

export interface ZonedSettings {
  // 1. Appearance & Personalization
  bannerUrl: string;
  avatarUrl: string;
  pinnedTrackKey: string;
  amoled: boolean;
  lightMode: boolean;
  burgundyWash: boolean;
  dynamicBg: boolean;
  pinnedBg: boolean;
  appBgMode?: AppBgMode;
  meshBg: boolean;
  dynMini: boolean;
  flowBg: FlowBgStyle;

  // 2. Audio Playback & Controls
  crossfadeSec: number;
  crossfadeEnabled: boolean;
  sleepTimerEnabled: boolean;
  sleepTimerMinutes: number;
  swipeToSkip: boolean;
  rememberLastTrack: boolean;
  queueTapBehavior: 'replace' | 'merge';
  modeSwitchSpeed: ModeSwitchSpeed;
  autoFindLyrics: boolean;
  aiWifiAutoSync: boolean;
  lyricsStyle: LyricsStyle;
  lyricsOffset: number;
  recommendationInjector: boolean;

  // 3. Pop-Out Lyrics (PiP)
  kineticPip: boolean;
  pipAnimation: PipAnimationStyle;
  pipPreset: PipPreset;
  pipShowTitle: boolean;

  // 4. Video Mode Specific Settings
  videoDefaultSpeed: number;
  videoSubtitleSize: 'small' | 'medium' | 'large';
  videoSubtitleBackdrop: boolean;
  videoAutoResume: boolean;
  videoDoubleTapSeek: 5 | 10 | 15;
  videoVaultLock: boolean;

  // 5. Safety, Data & Library
  confirmExit: boolean;
  dataSourceMode: DataSourceMode;
  termuxUrl: string;
  showBugPill: boolean;
  tmdbKey: string;
  omdbKey: string;
  selectedDriveMusicFolders?: string[];
}

export interface ZonedPrefs {
  not_interested: string[];
  hearted_online: string[];
  lyrics_offset: number;
  track_offsets: Record<string, number>;
  lyrics_style: LyricsStyle;
  personal_taste: PersonalTaste;
  liked: string[];
  wishlist: WishlistItem[];
  playlists: Record<string, string[]>;
  playlist_visibility: Record<string, PlaylistVisibility>;
  playlist_covers?: Record<string, string>;
  playlist_cover_configs?: Record<string, PlaylistCoverConfig>;
  custom_track_covers?: Record<string, string>;
  bookmarks: Record<string, Bookmark[]>;
  history: HistoryEntry[];
  plays: Record<string, number>;
  yearly_plays: Record<string, Record<string, number>>;
  video_watchlist: VideoItem[];
  video_skipped: string[];
  video_reactions: Record<string, VideoReaction>;
  video_resume: Record<string, number>;
  video_bookmarks: Record<string, Bookmark[]>;
  custom_lyrics: Record<string, string>;
  romanized_lyrics: Record<string, string[]>;
  ai_credits: number;
  world_globe_countries?: string[];
  world_globe_city_focus?: string;
  world_globe_top10?: boolean;
  last_track_key?: string;
  last_track_time?: number;
  settings: ZonedSettings;
}

export interface MixCollection {
  id: string;
  title: string;
  subtitle: string;
  kind: 'smart' | 'mood' | 'genre' | 'folder' | 'playlist';
  cover: string;
  coverConfig?: PlaylistCoverConfig;
  tracks: Track[];
  visibility?: PlaylistVisibility;
}

export interface BugLogEntry {
  id: string;
  time: string;
  level: 'error' | 'warn' | 'info';
  message: string;
}

export interface BetaUserDoc {
  uid: string;
  email: string;
  name: string;
  photoURL: string;
  last_seen: any;
  device_os: string;
  app_version: string;
}

export interface FeedbackReportDoc {
  id: string;
  uid: string;
  email: string;
  name: string;
  type: 'bug' | 'suggestion';
  message: string;
  active_mode: AppMode;
  active_tab: string;
  device_os: string;
  app_version: string;
  bug_logs: string[];
  status: 'open' | 'fixed';
  createdAt: any;
  updatedAt: any;
}

export interface BroadcastBannerDoc {
  text: string;
  active: boolean;
  updatedBy: string;
  updatedAt?: any;
}
