import type {
  MixCollection,
  Track,
  VideoItem,
  ZonedPrefs,
  ZonedSettings,
} from '../types';
import { DEFAULT_LYRICS_LEAD_SEC } from '../utils/lyricsEngine';
import { parseVideoFilename } from '../utils/videoParser';
import { extractId3CoverDataUrl, extractId3Metadata, MAX_ID3_COVER_FETCH_BYTES, parseId3v2HeaderSize } from '../utils/id3Parser';
import { clearCachedDriveToken, getDriveAccessToken, isDriveTokenExpiringSoon, trySilentDriveTokenRefresh } from '../firebase';

const PREFS_STORAGE_KEY = 'zoned_prefs_v2';
const IDB_NAME = 'zoned_offline_media_db';
const IDB_VERSION = 4;
const IDB_STORE = 'pinned_blobs';
const IDB_COVERS_STORE = 'drive_covers';
const IDB_MOTION_LOOPS_STORE = 'motion_loops';
const IDB_DRIVE_LIBRARY_STORE = 'drive_library_cache';
const IDB_TRANSLATIONS_STORE = 'lyrics_translations';
const IDB_LYRICS_CACHE_STORE = 'lyrics_cache';

export type DriveErrorReason =
  | 'accessNotConfigured'
  | 'insufficientPermissions'
  | 'missingFolder'
  | 'authExpired'
  | 'unknown';

export class DriveApiError extends Error {
  status: number;
  reason: DriveErrorReason;
  rawReason: string;
  actionHint: string;

  constructor(status: number, reason: DriveErrorReason, message: string, actionHint: string, rawReason = '') {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
    this.rawReason = rawReason;
    this.actionHint = actionHint;
  }
}

/**
 * Switches procedural `/api/mix_cover/...` URLs seamlessly to warm matte Light Mode palettes
 * (`#E8DCE0` / `#DFCFD4` canvas + dark `#181416` serif text) when Light Mode is active.
 */
export function withThemeCover(url: string, lightMode: boolean): string {
  if (!url) return url;
  if (!url.startsWith('/api/mix_cover/')) return url;
  const cleaned = url.replace(/([?&])theme=(light|dark)(&|$)/, (_m, sep, _val, tail) =>
    tail ? sep : ''
  );
  if (!lightMode) return cleaned;
  return cleaned.includes('?') ? `${cleaned}&theme=light` : `${cleaned}?theme=light`;
}

export async function safeFetchApiJson<T = any>(
  url: string,
  init?: RequestInit
): Promise<T | null> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new Error(`Unexpected non-JSON response (${res.status}) from ${url}`);
  }
  const data = (await res.json()) as T;
  if (!res.ok) {
    const errMsg = (data as any)?.error || `API request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data;
}

/**
 * Clean Gemini lyrics Translate & Romanize helper — never hits legacy `/api/translate` or `/api/romanize`,
 * validates Content-Type strictly so HTML 200 fallbacks never throw raw parser errors, and returns clean inline messages.
 */
export async function transformLyricsWithGemini(
  lines: string[],
  mode: 'translate' | 'romanize',
  targetLang = 'English'
): Promise<{ ok: true; lines: string[] } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/gemini/lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lines, mode, targetLang }),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        error: `AI ${mode === 'romanize' ? 'Romanize' : 'Translate'} backend unavailable in this preview environment.`,
      };
    }
    const data = await res.json();
    if (!res.ok || !data?.ok || !Array.isArray(data.lines)) {
      const label = mode === 'romanize' ? 'AI Romanize' : 'AI Translate';
      const rawErr = typeof data?.error === 'string' ? data.error : '';
      const cleanErr =
        !rawErr || rawErr.includes('{') || /api key|permission_denied/i.test(rawErr)
          ? `${label} is temporarily unavailable. Please try again later.`
          : rawErr;
      return {
        ok: false,
        error: cleanErr,
      };
    }
    return { ok: true, lines: data.lines.map((l: unknown) => String(l ?? '')) };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || `AI ${mode === 'romanize' ? 'Romanize' : 'Translate'} failed. Please retry.`,
    };
  }
}

export const DEFAULT_SETTINGS: ZonedSettings = {
  bannerUrl: '',
  avatarUrl: '',
  pinnedTrackKey: '',
  amoled: false,
  lightMode: false,
  burgundyWash: true,
  dynamicBg: false,
  pinnedBg: false,
  appBgMode: 'wash',
  meshBg: true,
  dynMini: true,
  flowBg: 'art',

  crossfadeSec: 2,
  crossfadeEnabled: true,
  sleepTimerEnabled: false,
  sleepTimerMinutes: 30,
  swipeToSkip: true,
  rememberLastTrack: true,
  queueTapBehavior: 'replace',
  modeSwitchSpeed: 'normal',
  autoFindLyrics: true,
  aiWifiAutoSync: false,
  lyricsStyle: 'wordpop',
  lyricsOffset: DEFAULT_LYRICS_LEAD_SEC,
  recommendationInjector: false,

  kineticPip: true,
  pipAnimation: 'jump',
  pipPreset: 'card',
  pipShowTitle: true,

  videoDefaultSpeed: 1,
  videoSubtitleSize: 'medium',
  videoSubtitleBackdrop: true,
  videoAutoResume: true,
  videoDoubleTapSeek: 10,
  videoVaultLock: false,

  confirmExit: false,
  dataSourceMode: 'auto',
  termuxUrl: 'http://localhost:8550',
  showBugPill: false,
  tmdbKey: '',
  omdbKey: '',
};

export const SEED_TRACKS: Track[] = [
  {
    id: 'seed-1',
    key: 'English/Midnight Velvet.mp3',
    title: 'Midnight Velvet',
    artist: 'Nocturne District',
    artists: ['Nocturne District'],
    album: 'After Hours Matte',
    genre: 'Indie & Pop',
    folder: 'English',
    duration: 214,
    cover: '/api/mix_cover/mood/late_night?title=Midnight%20Velvet&sub=NOCTURNE%20DISTRICT',
    moods: ['late_night', 'chill', 'pop_indie'],
    year: '2025',
    bitrate: 320,
    sizeMb: 8.2,
    isDemo: true,
    lyricsRaw: `[00:02.00] <00:02.00>City <00:02.50>lights <00:03.10>dim <00:03.70>beneath <00:04.40>the <00:04.90>crimson <00:05.70>glass\n[00:07.50] <00:07.50>Shadows <00:08.20>drift <00:08.90>slowly <00:09.70>as <00:10.20>the <00:10.70>night <00:11.40>trains <00:12.10>pass\n[00:13.20]Hold the quiet static on the midnight wire\n[00:19.00]Every velvet echo pulls the silence higher\n[00:25.40]We stay zoned in until the morning rain\n[00:31.00]Tracing every heartbeat through the windowpane`,
  },
  {
    id: 'seed-2',
    key: 'Hindi/Shaam-e-Sukoon.mp3',
    title: 'Shaam-e-Sukoon',
    artist: 'Aarav Mehra',
    artists: ['Aarav Mehra'],
    album: 'Monsoon Letters',
    genre: 'Bollywood & Desi',
    folder: 'Hindi',
    duration: 248,
    cover: '/api/mix_cover/mood/desi?title=Shaam-e-Sukoon&sub=AARAV%20MEHRA',
    moods: ['desi', 'chill', 'late_night', 'sad'],
    year: '2024',
    bitrate: 320,
    sizeMb: 9.4,
    isDemo: true,
    lyricsRaw: `[00:02.40]शाम के साए में खामोशी बोलती है\n[00:08.10]भीगी हवाओं में यादें घुलती हैं\n[00:14.00]दिल के कोने में एक दीया जलता रहा\n[00:20.20]वक्त धीरे-धीरे हाथों से फिसलता रहा\n[00:26.80]बस सुकून चाहिए इस रात के सफ़र में`,
  },
  {
    id: 'seed-3',
    key: 'Asian/Neon Shinjuku Drift.mp3',
    title: 'Neon Shinjuku Drift',
    artist: 'Kaito & Yoru',
    artists: ['Kaito', 'Yoru'],
    album: 'Tokyo Rain OST',
    genre: 'J-Pop & Anime',
    folder: 'Asian',
    duration: 196,
    cover: '/api/mix_cover/mood/anime?title=Shinjuku%20Drift&sub=KAITO%20%26%20YORU',
    moods: ['anime', 'upbeat', 'party'],
    year: '2025',
    bitrate: 320,
    sizeMb: 7.6,
    isDemo: true,
    lyricsRaw: `[00:01.80]新宿の夜の街を駆け抜けていく\n[00:06.90]光る雨粒がフロントガラスを叩く\n[00:12.40]止められない鼓動とネオンのスピード\n[00:18.20]君と見た青い夢はまだ消えない\n[00:24.00]終電のベルが遠くで鳴り響く\n[00:29.80]静かな風の中で名前を呼んだ\n[00:35.50]夜明けまでこのまま走り続けよう`,
  },
  {
    id: 'seed-4',
    key: 'Gujarati/Rangtaali Raat.mp3',
    title: 'Rangtaali Raat',
    artist: 'Devanshi Desai',
    artists: ['Devanshi Desai'],
    album: 'Navratri Folk Sessions',
    genre: 'Garba & Folk',
    folder: 'Gujarati',
    duration: 232,
    cover: '/api/mix_cover/mood/folk?title=Rangtaali%20Raat&sub=DEVANSHI%20DESAI',
    moods: ['folk', 'desi', 'party', 'upbeat'],
    year: '2025',
    bitrate: 320,
    sizeMb: 8.9,
    isDemo: true,
    lyricsRaw: `[00:02.00]રંગતાળી રાત આજ આંગણે આવી છે\n[00:08.00]ઢોલના તાલે સૌને ઝૂમાવી છે\n[00:14.20]ચાંદની રાતમાં ગરબાની રમઝટ\n[00:20.50]દિલમાં ગુંજે છે મીઠો આ સંગીત સૂર`,
  },
  {
    id: 'seed-5',
    key: 'English/Iron Pulse.mp3',
    title: 'Iron Pulse',
    artist: 'Vexor',
    artists: ['Vexor'],
    album: 'Overdrive Protocol',
    genre: 'Phonk & Bass',
    folder: 'English',
    duration: 174,
    cover: '/api/mix_cover/mood/gym?title=Iron%20Pulse&sub=VEXOR',
    moods: ['gym', 'phonk', 'party'],
    year: '2025',
    bitrate: 320,
    sizeMb: 6.8,
    isDemo: true,
    lyricsRaw: `[00:02.00]Heavy bass drops when the engine starts\n[00:07.00]No hesitation in the darkened lanes\n[00:12.50]Push through the static break every chain\n[00:18.00]Pure adrenaline running through the veins`,
  },
  {
    id: 'seed-6',
    key: 'English/Paper Satellites.mp3',
    title: 'Paper Satellites',
    artist: 'Nocturne District',
    artists: ['Nocturne District'],
    album: 'Interstellar Echoes',
    genre: 'Rock & Alt',
    folder: 'English',
    duration: 262,
    cover: '/api/mix_cover/mood/rock?title=Paper%20Satellites&sub=NOCTURNE%20DISTRICT',
    moods: ['rock', 'late_night', 'sad'],
    year: '2024',
    bitrate: 320,
    sizeMb: 10.1,
    isDemo: true,
    lyricsRaw: `[00:02.50]Folding maps of distant constellations\n[00:08.40]Waiting on a signal from the quiet shore\n[00:14.80]Paper satellites drift beyond our orbit\n[00:21.00]Carrying the songs we never played before`,
  },
  {
    id: 'seed-7',
    key: 'Hindi/Dhoop Kinare.mp3',
    title: 'Dhoop Kinare',
    artist: 'Aarav Mehra',
    artists: ['Aarav Mehra'],
    album: 'Acoustic Courtyard',
    genre: 'Chill & Acoustic',
    folder: 'Hindi',
    duration: 205,
    cover: '/api/mix_cover/mood/chill?title=Dhoop%20Kinare&sub=AARAV%20MEHRA',
    moods: ['chill', 'desi', 'upbeat'],
    year: '2025',
    bitrate: 320,
    sizeMb: 7.9,
    isDemo: true,
    lyricsRaw: `[00:02.00]सुबह की पहली धूप किनारे बैठी है\n[00:07.80]हल्की सी मुस्कान लबों पर ठहरी है\n[00:13.60]चाय की खुशबू और गिटार के तार\n[00:19.40]हर लम्हा लगता है नया सा त्योहार`,
  },
  {
    id: 'seed-8',
    key: 'Asian/Seoul Midnight Walk.mp3',
    title: 'Seoul Midnight Walk',
    artist: 'Mina Park',
    artists: ['Mina Park'],
    album: 'Han River Tape',
    genre: 'Indie & Pop',
    folder: 'Asian',
    duration: 221,
    cover: '/api/mix_cover/mood/pop_indie?title=Seoul%20Midnight&sub=MINA%20PARK',
    moods: ['anime', 'late_night', 'chill', 'pop_indie'],
    year: '2025',
    bitrate: 320,
    sizeMb: 8.5,
    isDemo: true,
    lyricsRaw: `[00:02.10]한강 위로 번지는 불빛 따라\n[00:08.00]조용히 걸어가는 새벽 두 시\n[00:14.00]이어폰 너머 흐르는 멜로디\n[00:20.20]이 밤이 끝나지 않길 바래`,
  },
];

const SEED_TRACK_KEYS = new Set(SEED_TRACKS.map((t) => t.key));

/** Returns true if a track is a built-in demo/placeholder sample track */
export function isDemoTrack(track: Track | null | undefined): boolean {
  if (!track) return false;
  if (track.isDemo) return true;
  if (track.id.startsWith('seed-')) return true;
  if (SEED_TRACK_KEYS.has(track.key) && !track.driveFileId && !track.isLocalFile && !track.streamUrl) {
    return true;
  }
  return false;
}

/**
 * Strips all built-in demo/placeholder tracks whenever the user has ANY real Google Drive,
 * Local, or Termux audio track. Demo tracks are ONLY returned in a completely empty first-run state.
 */
export function resolveLibraryTracks(candidateTracks: Track[]): Track[] {
  const realUserTracks = candidateTracks.filter((t) => !isDemoTrack(t) && !t.isOnlinePreview);
  if (realUserTracks.length > 0) {
    return realUserTracks;
  }
  return SEED_TRACKS;
}

export const SEED_VIDEOS: VideoItem[] = [
  {
    id: 'vid-local-1',
    title: 'Interstellar Echoes — Director Cut',
    kind: 'movie',
    franchise: 'Interstellar Archive',
    year: '2024',
    rating: '8.7',
    imdbRating: '8.7',
    imdbId: 'tt0816692',
    poster: '/api/mix_cover/video/interstellar?title=Interstellar%20Echoes&sub=2024%20%E2%80%A2%20SCI-FI',
    summary: 'An atmospheric deep-space odyssey tracing a lone radio archivist searching for lost human transmissions.',
    genres: ['Sci-Fi', 'Drama'],
    director: 'Christopher Nolan',
    cast: ['Matthew McConaughey', 'Anne Hathaway', 'Jessica Chastain'],
    ottIndia: ['Prime Video', 'Netflix'],
    folder: 'Movies',
    duration: 7840,
    resumeSec: 1420,
    isLocal: true,
    sizeMb: 1840,
    ostKeywords: ['Interstellar', 'Paper Satellites', 'Nocturne'],
  },
  {
    id: 'vid-local-2',
    title: 'Tokyo Rain — S01E01',
    kind: 'series',
    seriesName: 'Tokyo Rain',
    season: 1,
    episode: 1,
    year: '2025',
    rating: '8.9',
    imdbRating: '8.9',
    imdbId: 'tt5311514',
    poster: '/api/mix_cover/video/tokyo_rain?title=Tokyo%20Rain&sub=S01E01%20%E2%80%A2%20ANIME',
    summary: 'Two night-shift couriers in Shinjuku discover a cassette player that replays memories from alternate timelines.',
    genres: ['Anime', 'Mystery'],
    director: 'Makoto Shinkai',
    cast: ['Kaito Ishikawa', 'Mone Kamishiraishi'],
    ottIndia: ['Crunchyroll', 'Netflix'],
    folder: 'Anime',
    duration: 1440,
    resumeSec: 490,
    isLocal: true,
    sizeMb: 420,
    ostKeywords: ['Tokyo Rain', 'Shinjuku', 'Kaito'],
  },
  {
    id: 'vid-local-3',
    title: 'Tokyo Rain — S01E02',
    kind: 'series',
    seriesName: 'Tokyo Rain',
    season: 1,
    episode: 2,
    year: '2025',
    rating: '9.0',
    imdbRating: '9.0',
    imdbId: 'tt5311514',
    poster: '/api/mix_cover/video/tokyo_rain_2?title=Tokyo%20Rain&sub=S01E02%20%E2%80%A2%20ANIME',
    summary: 'The static signal leads them beneath Shibuya Station where the lost studio master was recorded.',
    genres: ['Anime', 'Mystery'],
    director: 'Makoto Shinkai',
    cast: ['Kaito Ishikawa', 'Mone Kamishiraishi'],
    ottIndia: ['Crunchyroll', 'Netflix'],
    folder: 'Anime',
    duration: 1460,
    resumeSec: 0,
    isLocal: true,
    sizeMb: 435,
    ostKeywords: ['Tokyo Rain', 'Shinjuku'],
  },
  {
    id: 'vid-local-4',
    title: 'Monsoon Letters',
    kind: 'movie',
    franchise: 'Monsoon Anthology',
    year: '2024',
    rating: '8.4',
    imdbRating: '8.4',
    imdbId: 'tt1187043',
    poster: '/api/mix_cover/video/monsoon?title=Monsoon%20Letters&sub=2024%20%E2%80%A2%20DRAMA',
    summary: 'Across three rainy seasons in Mumbai and Ahmedabad, an indie composer reconstructs his grandfather’s vinyl archive.',
    genres: ['Drama', 'Musical'],
    director: 'Vikramaditya Motwane',
    cast: ['Vikrant Massey', 'Triptii Dimri', 'Aarav Mehra'],
    ottIndia: ['JioHotstar', 'Netflix'],
    folder: 'Movies',
    duration: 7120,
    resumeSec: 215,
    isLocal: true,
    sizeMb: 1560,
    ostKeywords: ['Monsoon Letters', 'Shaam-e-Sukoon', 'Aarav Mehra'],
  },
];

export const SEED_FLIP_DECK: VideoItem[] = [
  {
    id: 'flip-m-1',
    title: 'Dune: Part Two',
    kind: 'movie',
    franchise: 'Dune',
    year: '2024',
    rating: '8.6',
    imdbRating: '8.6',
    imdbId: 'tt15239678',
    poster: '/api/mix_cover/video/dune2?title=Dune%3A%20Part%20Two&sub=2024%20%E2%80%A2%20SCI-FI',
    summary: 'Paul Atreides unites with the Fremen on a warpath across Arrakis while confronting a future only he can foresee.',
    genres: ['Sci-Fi', 'Adventure'],
    director: 'Denis Villeneuve',
    cast: ['Timothee Chalamet', 'Zendaya', 'Rebecca Ferguson', 'Javier Bardem'],
    ottIndia: ['JioHotstar', 'Prime Video Rent'],
    ostKeywords: ['Dune', 'Hans Zimmer', 'Pulse'],
  },
  {
    id: 'flip-m-2',
    title: 'Laapataa Ladies',
    kind: 'movie',
    year: '2024',
    rating: '8.4',
    imdbRating: '8.4',
    imdbId: 'tt21626284',
    poster: '/api/mix_cover/video/laapataa?title=Laapataa%20Ladies&sub=2024%20%E2%80%A2%20COMEDY',
    summary: 'Two newlywed brides accidentally swap trains in rural India, sparking an unforgettable journey of self-discovery.',
    genres: ['Comedy', 'Drama'],
    director: 'Kiran Rao',
    cast: ['Nitanshi Goel', 'Pratibha Ranta', 'Sparsh Shrivastava', 'Ravi Kishan'],
    ottIndia: ['Netflix'],
    ostKeywords: ['Arijit', 'Desi', 'Hindi'],
  },
  {
    id: 'flip-m-3',
    title: 'Past Lives',
    kind: 'movie',
    year: '2023',
    rating: '7.9',
    imdbRating: '7.9',
    imdbId: 'tt13238346',
    poster: '/api/mix_cover/video/past_lives?title=Past%20Lives&sub=2023%20%E2%80%A2%20ROMANCE',
    summary: 'Childhood sweethearts separated between Seoul and New York reunite two decades later for one quiet week.',
    genres: ['Romance', 'Drama'],
    director: 'Celine Song',
    cast: ['Greta Lee', 'Teo Yoo', 'John Magaro'],
    ottIndia: ['Lionsgate Play', 'Prime Video'],
    ostKeywords: ['Seoul', 'Midnight', 'Mina'],
  },
  {
    id: 'flip-m-4',
    title: 'Spider-Man: Across the Spider-Verse',
    kind: 'movie',
    franchise: 'Spider-Verse',
    year: '2023',
    rating: '8.6',
    imdbRating: '8.6',
    imdbId: 'tt9362722',
    poster: '/api/mix_cover/video/spiderverse?title=Across%20Spider-Verse&sub=2023%20%E2%80%A2%20ANIMATION',
    summary: 'Miles Morales leaps across the Multiverse and collides with an elite society of Spider-People over what it means to be a hero.',
    genres: ['Animation', 'Action'],
    director: 'Joaquim Dos Santos',
    cast: ['Shameik Moore', 'Hailee Steinfeld', 'Oscar Isaac'],
    ottIndia: ['Netflix', 'Zee5'],
    ostKeywords: ['Iron Pulse', 'Neon', 'Nocturne'],
  },
  {
    id: 'flip-m-5',
    title: '12th Fail',
    kind: 'movie',
    year: '2023',
    rating: '8.8',
    imdbRating: '8.8',
    imdbId: 'tt23849204',
    poster: '/api/mix_cover/video/12thfail?title=12th%20Fail&sub=2023%20%E2%80%A2%20BIOGRAPHY',
    summary: 'Inspired by real events, Manoj Kumar Sharma restarts his academic journey from Chambal to attempt the world’s toughest exam.',
    genres: ['Biography', 'Drama'],
    director: 'Vidhu Vinod Chopra',
    cast: ['Vikrant Massey', 'Medha Shankr'],
    ottIndia: ['JioHotstar'],
    ostKeywords: ['Hindi', 'Desi'],
  },
  {
    id: 'flip-m-6',
    title: 'Oppenheimer',
    kind: 'movie',
    year: '2023',
    rating: '8.3',
    imdbRating: '8.3',
    imdbId: 'tt15398776',
    poster: '/api/mix_cover/video/oppenheimer?title=Oppenheimer&sub=2023%20%E2%80%A2%20THRILLER',
    summary: 'Physicist J. Robert Oppenheimer leads the Manhattan Project in a race that alters the course of human history.',
    genres: ['Drama', 'History', 'Thriller'],
    director: 'Christopher Nolan',
    cast: ['Cillian Murphy', 'Emily Blunt', 'Robert Downey Jr.'],
    ottIndia: ['JioHotstar', 'Prime Video'],
    ostKeywords: ['Paper Satellites', 'Nocturne'],
  },
  {
    id: 'flip-s-1',
    title: 'Severance',
    kind: 'series',
    seriesName: 'Severance',
    year: '2022',
    rating: '8.7',
    imdbRating: '8.7',
    imdbId: 'tt11280740',
    poster: '/api/mix_cover/video/severance?title=Severance&sub=SERIES%20%E2%80%A2%20THRILLER',
    summary: 'Office employees whose work and personal memories are surgically divided begin unearthing the truth behind Lumon.',
    genres: ['Sci-Fi', 'Thriller'],
    director: 'Ben Stiller',
    cast: ['Adam Scott', 'Britt Lower', 'Zach Cherry', 'John Turturro'],
    ottIndia: ['Apple TV+'],
    ostKeywords: ['Midnight Velvet', 'Paper Satellites'],
  },
  {
    id: 'flip-s-2',
    title: 'Panchayat',
    kind: 'series',
    seriesName: 'Panchayat',
    year: '2020',
    rating: '9.0',
    imdbRating: '9.0',
    imdbId: 'tt12004706',
    poster: '/api/mix_cover/video/panchayat?title=Panchayat&sub=SERIES%20%E2%80%A2%20COMEDY',
    summary: 'An engineering graduate reluctantly takes a job as secretary of a village panchayat in Phulera and finds unexpected warmth.',
    genres: ['Comedy', 'Drama'],
    director: 'Deepak Kumar Mishra',
    cast: ['Jitendra Kumar', 'Raghubir Yadav', 'Neena Gupta'],
    ottIndia: ['Prime Video'],
    ostKeywords: ['Dhoop Kinare', 'Shaam-e-Sukoon'],
  },
  {
    id: 'flip-s-3',
    title: 'Frieren: Beyond Journey’s End',
    kind: 'series',
    seriesName: 'Frieren',
    year: '2023',
    rating: '9.1',
    imdbRating: '9.1',
    imdbId: 'tt22248376',
    poster: '/api/mix_cover/video/frieren?title=Frieren&sub=ANIME%20%E2%80%A2%20FANTASY',
    summary: 'After a ten-year quest to defeat the Demon King ends, an elven mage sets out to truly understand mortal time and memory.',
    genres: ['Anime', 'Fantasy'],
    director: 'Keiichiro Saito',
    cast: ['Atsumi Tanezaki', 'Kana Ichinose', 'Chiaki Kobayashi'],
    ottIndia: ['Crunchyroll', 'Netflix'],
    ostKeywords: ['Shinjuku', 'Tokyo Rain', 'Kaito'],
  },
  {
    id: 'flip-s-4',
    title: 'Shogun',
    kind: 'series',
    seriesName: 'Shogun',
    year: '2024',
    rating: '8.7',
    imdbRating: '8.7',
    imdbId: 'tt2788316',
    poster: '/api/mix_cover/video/shogun?title=Shogun&sub=SERIES%20%E2%80%A2%20HISTORY',
    summary: 'In feudal Japan on the brink of civil war, Lord Yoshii Toranaga navigates deadly court intrigue and a stranded English pilot.',
    genres: ['Drama', 'History'],
    director: 'Jonathan van Tulleken',
    cast: ['Hiroyuki Sanada', 'Cosmo Jarvis', 'Anna Sawai'],
    ottIndia: ['JioHotstar'],
    ostKeywords: ['Tokyo', 'Kaito', 'Neon'],
  },
  {
    id: 'flip-s-5',
    title: 'Dark',
    kind: 'series',
    seriesName: 'Dark',
    year: '2017',
    rating: '8.7',
    imdbRating: '8.7',
    imdbId: 'tt5753856',
    poster: '/api/mix_cover/video/dark?title=Dark&sub=SERIES%20%E2%80%A2%20SCI-FI',
    summary: 'A missing child sets four interconnected families in the German town of Winden on a frantic hunt spanning generations.',
    genres: ['Sci-Fi', 'Mystery', 'Thriller'],
    director: 'Baran bo Odar',
    cast: ['Louis Hofmann', 'Lisa Vicari'],
    ottIndia: ['Netflix'],
    ostKeywords: ['Midnight Velvet', 'Paper Satellites'],
  },
  {
    id: 'flip-s-6',
    title: 'Mirzapur',
    kind: 'series',
    seriesName: 'Mirzapur',
    year: '2018',
    rating: '8.5',
    imdbRating: '8.5',
    imdbId: 'tt6473300',
    poster: '/api/mix_cover/video/mirzapur?title=Mirzapur&sub=SERIES%20%E2%80%A2%20CRIME',
    summary: 'A shocking incident at a wedding procession ignites a chain of events entangling two families in the lawless heartland.',
    genres: ['Crime', 'Thriller', 'Action'],
    director: 'Karan Anshuman',
    cast: ['Pankaj Tripathi', 'Ali Fazal', 'Divyenndu'],
    ottIndia: ['Prime Video'],
    ostKeywords: ['Hindi', 'Desi'],
  },
];

export const MOOD_MIX_DEFINITIONS: Array<{ id: string; title: string; subtitle: string; kind: 'mood' | 'genre' }> = [
  { id: 'late_night', title: 'Late Night', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'chill', title: 'Chill & Acoustic', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'gym', title: 'Gym / High Energy', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'party', title: 'Party / Hype', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'upbeat', title: 'Feel Good', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'sad', title: 'Melancholy', subtitle: 'MOOD MIX', kind: 'mood' },
  { id: 'desi', title: 'Bollywood & Desi', subtitle: 'GENRE MIX', kind: 'genre' },
  { id: 'anime', title: 'J-Pop & Anime', subtitle: 'GENRE MIX', kind: 'genre' },
  { id: 'folk', title: 'Garba & Folk', subtitle: 'GENRE MIX', kind: 'genre' },
  { id: 'pop_indie', title: 'Indie & Pop', subtitle: 'GENRE MIX', kind: 'genre' },
  { id: 'rock', title: 'Rock & Alt', subtitle: 'GENRE MIX', kind: 'genre' },
];

export function createDefaultPrefs(): ZonedPrefs {
  const now = Date.now();
  return {
    not_interested: [],
    hearted_online: [],
    lyrics_offset: DEFAULT_LYRICS_LEAD_SEC,
    track_offsets: {},
    lyrics_style: 'wordpop',
    personal_taste: {
      music: [],
      video: [],
      musicLanguages: [],
      musicGenres: [],
      musicArtists: [],
      videoLanguages: [],
      videoGenres: [],
      videoPeople: [],
      musicOnboarded: false,
      videoOnboarded: false,
    },
    liked: ['English/Midnight Velvet.mp3', 'Hindi/Shaam-e-Sukoon.mp3', 'Asian/Neon Shinjuku Drift.mp3'],
    wishlist: [
      {
        id: 'wl-seed-1',
        title: 'Starboy',
        artist: 'The Weeknd',
        album: 'Starboy',
        cover: '/api/mix_cover/mood/late_night?title=Starboy&sub=WISHLIST',
        addedAt: now - 3600_000,
        source: 'apple',
      },
    ],
    playlists: {
      'Late Drive': ['English/Midnight Velvet.mp3', 'English/Paper Satellites.mp3', 'Asian/Seoul Midnight Walk.mp3'],
      'Monsoon Chai': ['Hindi/Shaam-e-Sukoon.mp3', 'Hindi/Dhoop Kinare.mp3'],
    },
    playlist_visibility: {
      'Late Drive': 'public',
      'Monsoon Chai': 'private',
    },
    bookmarks: {
      'English/Midnight Velvet.mp3': [
        { id: 'bm-1', timeSec: 19, label: 'Chorus drop', createdAt: now - 86400_000 },
      ],
    },
    history: [
      {
        trackKey: 'English/Midnight Velvet.mp3',
        trackId: 'seed-1',
        title: 'Midnight Velvet',
        artist: 'Nocturne District',
        cover: SEED_TRACKS[0].cover,
        playedAt: now - 15 * 60_000,
        durationSec: 214,
      },
      {
        trackKey: 'Hindi/Shaam-e-Sukoon.mp3',
        trackId: 'seed-2',
        title: 'Shaam-e-Sukoon',
        artist: 'Aarav Mehra',
        cover: SEED_TRACKS[1].cover,
        playedAt: now - 26 * 3600_000,
        durationSec: 248,
      },
      {
        trackKey: 'Gujarati/Rangtaali Raat.mp3',
        trackId: 'seed-4',
        title: 'Rangtaali Raat',
        artist: 'Devanshi Desai',
        cover: SEED_TRACKS[3].cover,
        playedAt: now - 51 * 3600_000,
        durationSec: 232,
      },
    ],
    plays: {
      'English/Midnight Velvet.mp3': 42,
      'Hindi/Shaam-e-Sukoon.mp3': 35,
      'Asian/Neon Shinjuku Drift.mp3': 29,
      'Gujarati/Rangtaali Raat.mp3': 24,
      'English/Iron Pulse.mp3': 18,
    },
    yearly_plays: {
      [String(new Date().getFullYear())]: {
        'English/Midnight Velvet.mp3': 42,
        'Hindi/Shaam-e-Sukoon.mp3': 35,
        'Asian/Neon Shinjuku Drift.mp3': 29,
        'Gujarati/Rangtaali Raat.mp3': 24,
      },
    },
    video_watchlist: [SEED_FLIP_DECK[0], SEED_FLIP_DECK[6]],
    video_skipped: [],
    video_reactions: {},
    video_resume: {
      'vid-local-1': 1420,
      'vid-local-2': 490,
    },
    video_bookmarks: {},
    custom_lyrics: {},
    romanized_lyrics: {},
    playlist_covers: {},
    playlist_cover_configs: {},
    custom_track_covers: {},
    ai_credits: 25,
    world_globe_countries: [],
    world_globe_city_focus: '',
    world_globe_top10: false,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadLocalPrefs(): ZonedPrefs {
  const def = createDefaultPrefs();
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const mergedSettings: ZonedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
    if (typeof mergedSettings.burgundyWash !== 'boolean') {
      mergedSettings.burgundyWash = true;
    }
    if (!['compact', 'card', 'square', 'vertical'].includes(mergedSettings.pipPreset)) {
      mergedSettings.pipPreset = 'card';
    }
    // Migrate legacy appBgMode into independent dynamicBg / pinnedBg switches
    if (parsed.settings && parsed.settings.dynamicBg === undefined && parsed.settings.pinnedBg === undefined) {
      if (mergedSettings.appBgMode === 'dynamic') {
        mergedSettings.dynamicBg = true;
        mergedSettings.pinnedBg = false;
      } else if (mergedSettings.appBgMode === 'pinned') {
        mergedSettings.pinnedBg = true;
        mergedSettings.dynamicBg = false;
      }
    }
    if (mergedSettings.dynamicBg && mergedSettings.pinnedBg) {
      mergedSettings.pinnedBg = false;
    }
    if (!Number.isFinite(mergedSettings.sleepTimerMinutes) || mergedSettings.sleepTimerMinutes < 1) {
      mergedSettings.sleepTimerMinutes = 30;
    }
    const yearly: Record<string, Record<string, number>> = { ...(parsed.yearly_plays || def.yearly_plays) };
    if (
      yearly['2025'] &&
      yearly['2025']['English/Midnight Velvet.mp3'] === 26 &&
      yearly['2025']['Hindi/Shaam-e-Sukoon.mp3'] === 22
    ) {
      delete yearly['2025'];
    }
    return {
      ...def,
      ...parsed,
      yearly_plays: yearly,
      playlist_visibility: { ...def.playlist_visibility, ...(parsed.playlist_visibility || {}) },
      playlist_covers: { ...(parsed.playlist_covers || {}) },
      playlist_cover_configs: { ...(parsed.playlist_cover_configs || {}) },
      custom_track_covers: { ...(parsed.custom_track_covers || {}) },
      romanized_lyrics: { ...(parsed.romanized_lyrics || {}) },
      video_reactions: { ...(parsed.video_reactions || {}) },
      world_globe_city_focus:
        typeof parsed.world_globe_city_focus === 'string' ? parsed.world_globe_city_focus : '',
      ai_credits: typeof parsed.ai_credits === 'number' ? parsed.ai_credits : def.ai_credits,
      personal_taste: { ...def.personal_taste, ...(parsed.personal_taste || {}) },
      settings: mergedSettings,
    };
  } catch {
    return def;
  }
}

export function saveLocalPrefs(prefs: ZonedPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

// --- IndexedDB Offline Pinning, Persistent Covers, Drive Library Metadata & Multi-Lang Translations ---
function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_COVERS_STORE)) {
        db.createObjectStore(IDB_COVERS_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_MOTION_LOOPS_STORE)) {
        db.createObjectStore(IDB_MOTION_LOOPS_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_DRIVE_LIBRARY_STORE)) {
        db.createObjectStore(IDB_DRIVE_LIBRARY_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_TRANSLATIONS_STORE)) {
        db.createObjectStore(IDB_TRANSLATIONS_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_LYRICS_CACHE_STORE)) {
        db.createObjectStore(IDB_LYRICS_CACHE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function pinBlobOffline(key: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPinnedBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function savePersistedCoverDataUrl(driveFileId: string, dataUrl: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_COVERS_STORE, 'readwrite');
      tx.objectStore(IDB_COVERS_STORE).put(dataUrl, driveFileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function getPersistedCoverDataUrl(driveFileId: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_COVERS_STORE, 'readonly');
      const req = tx.objectStore(IDB_COVERS_STORE).get(driveFileId);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getAllPersistedCoverDataUrls(): Promise<Record<string, string>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const out: Record<string, string> = {};
      const tx = db.transaction(IDB_COVERS_STORE, 'readonly');
      const req = tx.objectStore(IDB_COVERS_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            out[cursor.key] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => resolve(out);
    });
  } catch {
    return {};
  }
}

export interface CachedDriveLibraryPayload {
  tracks: Track[];
  videos: VideoItem[];
  subfolders: DriveSubfolderInfo[];
  scanSummary: string | null;
  updatedAt: number;
}

const DRIVE_LIBRARY_CACHE_KEY = 'default';

export async function saveCachedDriveLibrary(payload: Omit<CachedDriveLibraryPayload, 'updatedAt'>): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_DRIVE_LIBRARY_STORE, 'readwrite');
      tx.objectStore(IDB_DRIVE_LIBRARY_STORE).put(
        { ...payload, updatedAt: Date.now() } satisfies CachedDriveLibraryPayload,
        DRIVE_LIBRARY_CACHE_KEY
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function loadCachedDriveLibrary(): Promise<CachedDriveLibraryPayload | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_DRIVE_LIBRARY_STORE, 'readonly');
      const req = tx.objectStore(IDB_DRIVE_LIBRARY_STORE).get(DRIVE_LIBRARY_CACHE_KEY);
      req.onsuccess = () => resolve((req.result as CachedDriveLibraryPayload) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearCachedDriveLibrary(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_DRIVE_LIBRARY_STORE, 'readwrite');
      tx.objectStore(IDB_DRIVE_LIBRARY_STORE).delete(DRIVE_LIBRARY_CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function savePersistedTranslation(key: string, lines: string[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_TRANSLATIONS_STORE, 'readwrite');
      tx.objectStore(IDB_TRANSLATIONS_STORE).put(lines, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getPersistedTranslation(key: string): Promise<string[] | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_TRANSLATIONS_STORE, 'readonly');
      const req = tx.objectStore(IDB_TRANSLATIONS_STORE).get(key);
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? req.result.map((v) => String(v ?? '')) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

const ROMANIZE_CACHE_PREFIX = 'rom_v2:';

export async function savePersistedRomanizedLyrics(
  trackKey: string,
  lines: string[]
): Promise<void> {
  const cleanKey = (trackKey || '').trim().toLowerCase();
  if (!cleanKey || !Array.isArray(lines) || lines.length === 0) return;
  await savePersistedTranslation(`${ROMANIZE_CACHE_PREFIX}${cleanKey}`, lines);
}

export async function getPersistedRomanizedLyrics(
  trackKey: string
): Promise<string[] | null> {
  const cleanKey = (trackKey || '').trim().toLowerCase();
  if (!cleanKey) return null;
  return getPersistedTranslation(`${ROMANIZE_CACHE_PREFIX}${cleanKey}`);
}

export interface PersistedLyricsEntry {
  raw: string;
  synced: boolean;
  /** True when explicitly chosen by user via "Replace Lyrics Online" or manual LRC edit (always beats embedded file lyrics) */
  isOverride: boolean;
  updatedAt: number;
}

const sessionLyricsNotFoundSet = new Set<string>();

export function markLyricsNotFoundInSession(trackKey: string): void {
  if (trackKey) sessionLyricsNotFoundSet.add(trackKey);
}

export function isLyricsNotFoundInSession(trackKey: string): boolean {
  return Boolean(trackKey && sessionLyricsNotFoundSet.has(trackKey));
}

export function clearLyricsNotFoundInSession(trackKey: string): void {
  if (trackKey) sessionLyricsNotFoundSet.delete(trackKey);
}

export async function savePersistedLyricsEntry(
  trackKey: string,
  entry: Omit<PersistedLyricsEntry, 'updatedAt'>
): Promise<void> {
  if (!trackKey || typeof indexedDB === 'undefined') return;
  clearLyricsNotFoundInSession(trackKey);
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_LYRICS_CACHE_STORE, 'readwrite');
      tx.objectStore(IDB_LYRICS_CACHE_STORE).put(
        { ...entry, updatedAt: Date.now() } satisfies PersistedLyricsEntry,
        trackKey
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function getPersistedLyricsEntry(trackKey: string): Promise<PersistedLyricsEntry | null> {
  if (!trackKey || typeof indexedDB === 'undefined') return null;
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_LYRICS_CACHE_STORE, 'readonly');
      const req = tx.objectStore(IDB_LYRICS_CACHE_STORE).get(trackKey);
      req.onsuccess = () => resolve((req.result as PersistedLyricsEntry) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deletePersistedLyricsEntry(trackKey: string): Promise<void> {
  if (!trackKey || typeof indexedDB === 'undefined') return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_LYRICS_CACHE_STORE, 'readwrite');
      tx.objectStore(IDB_LYRICS_CACHE_STORE).delete(trackKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getAllCustomLyricsOverrides(): Promise<Record<string, string>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const out: Record<string, string> = {};
      const tx = db.transaction(IDB_LYRICS_CACHE_STORE, 'readonly');
      const req = tx.objectStore(IDB_LYRICS_CACHE_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as PersistedLyricsEntry | undefined;
          if (typeof cursor.key === 'string' && val?.isOverride && typeof val.raw === 'string' && val.raw.trim()) {
            out[cursor.key] = val.raw;
          }
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => resolve(out);
    });
  } catch {
    return {};
  }
}

export async function saveTrackMotionLoop(trackKey: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_MOTION_LOOPS_STORE, 'readwrite');
    tx.objectStore(IDB_MOTION_LOOPS_STORE).put(blob, trackKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getTrackMotionLoopBlob(trackKey: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_MOTION_LOOPS_STORE, 'readonly');
      const req = tx.objectStore(IDB_MOTION_LOOPS_STORE).get(trackKey);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteTrackMotionLoop(trackKey: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_MOTION_LOOPS_STORE, 'readwrite');
      tx.objectStore(IDB_MOTION_LOOPS_STORE).delete(trackKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

// --- Termux Local Bridge Detection ---
export async function detectTermuxBridge(
  baseUrl = 'http://localhost:8550',
  forceProbe = false
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const isTermuxOrigin =
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    window.location.port === '8550';
  if (!isTermuxOrigin && !forceProbe) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/tracks`, {
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchTermuxTracks(baseUrl: string): Promise<Track[]> {
  const clean = baseUrl.replace(/\/$/, '');
  const res = await fetch(`${clean}/api/tracks`);
  if (!res.ok) throw new Error(`Termux bridge error ${res.status}`);
  const data = await res.json();
  return (data.tracks || []).map((t: any) => ({
    id: String(t.id),
    key: String(t.key || `${t.folder}/${t.title}`),
    title: t.title || 'Untitled',
    artist: t.artist || 'Unknown Artist',
    artists: Array.isArray(t.artists) ? t.artists : [t.artist || 'Unknown Artist'],
    album: t.album || t.folder || 'Library',
    genre: t.genre || t.folder || 'Music',
    folder: t.folder || 'Music',
    duration: Number(t.duration) || 0,
    cover: `${clean}/api/art/${t.id}`,
    streamUrl: `${clean}/api/stream/${t.id}`,
    moods: [],
    bitrate: t.bitrate,
    sizeMb: t.size ? Math.round((t.size / 1048576) * 100) / 100 : undefined,
    source: 'termux',
  }));
}

// --- Google Drive BYOD (Structured 403 Diagnostics + Recursive BFS Folder Scanner + Zero-CASA) ---
async function driveFetch(url: string, init: RequestInit = {}, allowSilentRetry = true): Promise<Response> {
  let token = getDriveAccessToken();
  if ((!token || isDriveTokenExpiringSoon()) && allowSilentRetry) {
    const fresh = await trySilentDriveTokenRefresh(true);
    if (fresh) token = fresh;
  }
  if (!token) {
    throw new DriveApiError(
      401,
      'authExpired',
      'Google Drive session token is missing or expired.',
      'Tap "Reconnect" to sign in again and allow Google Drive read access.'
    );
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let rawReason = '';
    let apiMessage = `Google Drive API error (${res.status})`;
    try {
      const errJson = await res.json();
      rawReason = String(errJson?.error?.errors?.[0]?.reason || errJson?.error?.status || '');
      if (errJson?.error?.message) {
        apiMessage = String(errJson.error.message);
      }
    } catch {
      // ignore non-json error body
    }

    if (res.status === 401) {
      clearCachedDriveToken();
      if (allowSilentRetry) {
        const refreshed = await trySilentDriveTokenRefresh(true);
        if (refreshed) {
          return driveFetch(url, init, false);
        }
      }
      throw new DriveApiError(
        401,
        'authExpired',
        'Google Drive OAuth token expired.',
        'Tap "Reconnect" to refresh your Google Drive access token.',
        rawReason
      );
    }

    if (res.status === 403) {
      if (rawReason === 'accessNotConfigured' || /has not been used in project|is disabled/i.test(apiMessage)) {
        throw new DriveApiError(
          403,
          'accessNotConfigured',
          'Google Drive API is not enabled on this Google Cloud project (403 accessNotConfigured).',
          'Enable the Google Drive API in Google Cloud Console for this project, or use Local Device Picker / Zero-CASA files.',
          rawReason
        );
      }
      const isAuthLike403 =
        rawReason === 'insufficientPermissions' ||
        rawReason === 'insufficientFilePermissions' ||
        rawReason === 'authError' ||
        /insufficient authentication scopes|token|expired|credential|unauthorized|permission/i.test(apiMessage);
      if (isAuthLike403) {
        clearCachedDriveToken();
        if (allowSilentRetry) {
          const refreshed = await trySilentDriveTokenRefresh(true);
          if (refreshed) {
            return driveFetch(url, init, false);
          }
        }
        throw new DriveApiError(
          403,
          'insufficientPermissions',
          'Google Drive read permission expired or was not granted (403).',
          'Tap "Reconnect" and make sure Google Drive read access is granted.',
          rawReason
        );
      }
      throw new DriveApiError(
        403,
        'unknown',
        `Google Drive returned 403 (${rawReason || 'forbidden'}): ${apiMessage}`,
        'Verify your Zoned_Cloud folder exists in My Drive and tap "Reconnect" with Drive read access checked.',
        rawReason
      );
    }

    throw new DriveApiError(res.status, 'unknown', apiMessage, 'Check your internet connection and retry.', rawReason);
  }
  return res;
}

export async function findZonedCloudFolder(): Promise<string | null> {
  const q = encodeURIComponent(
    "name = 'Zoned_Cloud' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const listRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`
  );
  const listData = await listRes.json();
  if (listData.files && listData.files.length > 0) {
    return listData.files[0].id;
  }
  return null;
}

export async function findOrCreateZonedCloudFolder(): Promise<string> {
  const existing = await findZonedCloudFolder();
  if (existing) return existing;

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Zoned_Cloud',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = await createRes.json();
  return created.id;
}

async function listFolderChildrenPaged(folderId: string): Promise<Array<{ id: string; name: string; mimeType: string; size?: string }>> {
  const results: Array<{ id: string; name: string; mimeType: string; size?: string }> = [];
  let pageToken = '';
  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,mimeType,size)&pageSize=1000${
      pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
    }`;
    const res = await driveFetch(url);
    const data = await res.json();
    if (Array.isArray(data.files)) {
      results.push(...data.files);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return results;
}

function classifyFolderMoods(folderName: string): string[] {
  const f = folderName.toLowerCase();
  if (/hindi|bollywood|desi|punjabi/.test(f)) return ['desi', 'chill', 'late_night'];
  if (/gujarati|garba|folk/.test(f)) return ['folk', 'desi', 'party'];
  if (/asian|anime|jp|japanese|korean|kpop|jpop/.test(f)) return ['anime', 'upbeat', 'late_night'];
  if (/gym|workout|phonk|hype/.test(f)) return ['gym', 'party', 'upbeat'];
  return ['late_night', 'chill', 'pop_indie'];
}

export interface DriveSubfolderInfo {
  id: string;
  name: string;
  path: string;
  underMusic: boolean;
}

/**
 * Lists subfolders inside `Zoned_Cloud` (highlighting `Zoned_Cloud/Music/*` subfolders)
 * so the user can check/uncheck which Google Drive folders to scan for Music.
 */
export async function listDriveMusicSubfolders(): Promise<DriveSubfolderInfo[]> {
  const rootId = await findZonedCloudFolder();
  if (!rootId) return [];

  const found: DriveSubfolderInfo[] = [];
  const topChildren = await listFolderChildrenPaged(rootId);
  const topFolders = topChildren.filter((f) => f.mimeType === 'application/vnd.google-apps.folder');

  for (const tf of topFolders) {
    const isMusicRoot = /^music$/i.test(tf.name.trim());
    if (isMusicRoot) {
      const subChildren = await listFolderChildrenPaged(tf.id);
      const musicSubs = subChildren.filter((c) => c.mimeType === 'application/vnd.google-apps.folder');
      if (musicSubs.length > 0) {
        for (const ms of musicSubs) {
          found.push({
            id: ms.id,
            name: ms.name,
            path: `Zoned_Cloud/Music/${ms.name}`,
            underMusic: true,
          });
        }
      } else {
        found.push({
          id: tf.id,
          name: tf.name,
          path: `Zoned_Cloud/${tf.name}`,
          underMusic: true,
        });
      }
    } else if (!/^videos?$/i.test(tf.name.trim())) {
      found.push({
        id: tf.id,
        name: tf.name,
        path: `Zoned_Cloud/${tf.name}`,
        underMusic: false,
      });
    }
  }
  return found;
}

export interface DriveScanResult {
  tracks: Track[];
  videos: VideoItem[];
  foldersScanned: number;
  lrcMatched: number;
  discoveredSubfolders: DriveSubfolderInfo[];
}

/**
 * Recursive BFS scanner for `Zoned_Cloud` (supports nested Music/English, Hindi, Asian, Gujarati, Videos, etc.)
 * - Defaults to scanning `Zoned_Cloud/Music/*` when a `Music` folder exists (unless specific `selectedFolderIds` are provided)
 * - Always discovers available subfolders so the user can customize folder selection in Library
 * - Pairs sidecar `.lrc` lyric files in the same folder by matching base filename
 * - Maps immediate parent folder name as track `.folder` so folders appear as playlists
 */
export async function listDriveZonedCloudMedia(selectedFolderIds?: string[]): Promise<DriveScanResult> {
  const rootId = await findZonedCloudFolder();
  if (!rootId) {
    throw new DriveApiError(
      404,
      'missingFolder',
      'No "Zoned_Cloud" folder was found in your Google Drive.',
      'Create a folder named "Zoned_Cloud" in My Drive (or upload music inside Zoned_Cloud/Music/English, Hindi, Asian, Gujarati) and re-scan.'
    );
  }

  const discoveredSubfolders = await listDriveMusicSubfolders().catch(() => []);
  const musicFolders = discoveredSubfolders.filter((f) => f.underMusic);

  // Determine which folders to scan for audio:
  // 1. User's explicit checked folder IDs (if non-empty)
  // 2. Otherwise default to Zoned_Cloud/Music/* if a Music subfolder exists
  // 3. Otherwise scan all of Zoned_Cloud recursively
  const explicitIds = Array.isArray(selectedFolderIds) ? selectedFolderIds.filter(Boolean) : [];
  const queue: Array<{ id: string; name: string; depth: number; audioOnly?: boolean }> = [];
  const visited = new Set<string>();

  if (explicitIds.length > 0) {
    const byId = new Map(discoveredSubfolders.map((f) => [f.id, f]));
    for (const id of explicitIds) {
      const info = byId.get(id);
      if (info && !visited.has(id)) {
        visited.add(id);
        queue.push({ id: info.id, name: info.name, depth: 1, audioOnly: true });
      }
    }
  }

  // Fallback when none of the selected IDs matched or none selected
  if (queue.length === 0) {
    if (musicFolders.length > 0) {
      for (const mf of musicFolders) {
        if (!visited.has(mf.id)) {
          visited.add(mf.id);
          queue.push({ id: mf.id, name: mf.name, depth: 1, audioOnly: true });
        }
      }
      // Also scan Videos folder (if present) for Video Library
      const topChildren = await listFolderChildrenPaged(rootId);
      for (const f of topChildren) {
        if (f.mimeType === 'application/vnd.google-apps.folder' && /^videos?$/i.test(f.name.trim()) && !visited.has(f.id)) {
          visited.add(f.id);
          queue.push({ id: f.id, name: f.name, depth: 1 });
        }
      }
    } else {
      visited.add(rootId);
      queue.push({ id: rootId, name: 'Zoned_Cloud', depth: 0 });
    }
  }

  const tracks: Track[] = [];
  const videos: VideoItem[] = [];
  let foldersScanned = 0;
  let lrcMatched = 0;

  while (queue.length > 0 && foldersScanned < 100) {
    const current = queue.shift()!;
    foldersScanned++;
    const children = await listFolderChildrenPaged(current.id);

    // Index sidecar .lrc files inside this exact folder by lowercase stem
    const lrcByStem = new Map<string, string>();
    for (const f of children) {
      if (/\.lrc$/i.test(f.name)) {
        const stem = f.name.replace(/\.lrc$/i, '').trim().toLowerCase();
        lrcByStem.set(stem, f.id);
      }
    }

    for (const f of children) {
      const mime = f.mimeType || '';
      if (mime === 'application/vnd.google-apps.folder') {
        if (!visited.has(f.id) && current.depth < 6) {
          visited.add(f.id);
          queue.push({ id: f.id, name: f.name, depth: current.depth + 1, audioOnly: current.audioOnly });
        }
        continue;
      }

      const sizeMb = f.size ? Math.round((Number(f.size) / 1048576) * 100) / 100 : undefined;
      const isAudio = mime.startsWith('audio/') || /\.(mp3|m4a|flac|ogg|wav|opus)$/i.test(f.name);
      const isVideo = mime.startsWith('video/') || /\.(mp4|mkv|webm|mov|m4v)$/i.test(f.name);

      if (isAudio) {
        const stem = f.name.replace(/\.[^/.]+$/, '').trim();
        const parts = stem.includes(' - ') ? stem.split(' - ', 2) : ['', stem];
        const artist = parts[0] ? parts[0].trim() : current.name;
        const title = parts[1] ? parts[1].trim() : stem;
        const folderLabel = current.name === 'Zoned_Cloud' ? 'Zoned_Cloud' : current.name;
        const matchedLrcId = lrcByStem.get(stem.toLowerCase());
        if (matchedLrcId) lrcMatched++;

        tracks.push({
          id: `gdrive-${f.id}`,
          key: `${folderLabel}/${f.name}`,
          title,
          artist,
          artists: [artist],
          album: folderLabel,
          genre: folderLabel,
          folder: folderLabel,
          duration: 210,
          cover: `/api/mix_cover/folder/${encodeURIComponent(folderLabel)}?title=${encodeURIComponent(title)}&sub=${encodeURIComponent(folderLabel.toUpperCase())}`,
          driveFileId: f.id,
          lrcDriveFileId: matchedLrcId,
          isCloud: true,
          moods: classifyFolderMoods(folderLabel),
          sizeMb,
          source: 'gdrive',
        });
      } else if (isVideo && !current.audioOnly) {
        const parsed = parseVideoFilename(f.name);
        const folderLabel = current.name === 'Zoned_Cloud' ? 'Zoned_Cloud' : current.name;
        videos.push({
          id: `gdrive-v-${f.id}`,
          title: parsed.cleanTitle,
          kind: parsed.isEpisode ? 'series' : 'movie',
          seriesName: parsed.seriesName,
          season: parsed.season,
          episode: parsed.episode,
          year: parsed.year || '2025',
          rating: '—',
          poster: `/api/mix_cover/video/${encodeURIComponent(f.id)}?title=${encodeURIComponent(parsed.cleanTitle)}&sub=${encodeURIComponent(folderLabel.toUpperCase())}`,
          summary: `Streamed directly from your personal Google Drive (${folderLabel}).`,
          genres: ['Personal Drive'],
          director: folderLabel,
          cast: [],
          ottIndia: ['Personal Drive'],
          folder: folderLabel,
          driveFileId: f.id,
          sizeMb,
          source: 'gdrive',
        });
      }
    }
  }

  return { tracks, videos, foldersScanned, lrcMatched, discoveredSubfolders };
}

/**
 * Zero-CASA fallback (`drive.file` scope): lists audio & video files directly accessible to Zoned
 * without requiring full Drive folder traversal.
 */
export async function listDriveZeroCasaFiles(): Promise<{ tracks: Track[]; videos: VideoItem[] }> {
  const q = encodeURIComponent(
    "trashed = false and (mimeType contains 'audio/' or mimeType contains 'video/' or name contains '.mp3' or name contains '.m4a' or name contains '.flac' or name contains '.mp4')"
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size)&pageSize=200`
  );
  const data = await res.json();
  const tracks: Track[] = [];
  const videos: VideoItem[] = [];

  for (const f of data.files || []) {
    const mime = f.mimeType || '';
    const sizeMb = f.size ? Math.round((Number(f.size) / 1048576) * 100) / 100 : undefined;
    if (mime.startsWith('audio/') || /\.(mp3|m4a|flac|ogg|wav|opus)$/i.test(f.name)) {
      const stem = f.name.replace(/\.[^/.]+$/, '');
      const parts = stem.includes(' - ') ? stem.split(' - ', 2) : ['', stem];
      const artist = parts[0] ? parts[0].trim() : 'Drive File';
      const title = parts[1] ? parts[1].trim() : stem;
      tracks.push({
        id: `gdrive-${f.id}`,
        key: `Drive_Picked/${f.name}`,
        title,
        artist,
        artists: [artist],
        album: 'Picked Drive Files',
        genre: 'Cloud Audio',
        folder: 'Drive Files',
        duration: 210,
        cover: `/api/mix_cover/folder/drive?title=${encodeURIComponent(title)}&sub=DRIVE%20FILE`,
        driveFileId: f.id,
        isCloud: true,
        moods: ['late_night', 'chill'],
        sizeMb,
        source: 'gdrive',
      });
    } else if (mime.startsWith('video/') || /\.(mp4|mkv|webm|mov|m4v)$/i.test(f.name)) {
      const parsed = parseVideoFilename(f.name);
      videos.push({
        id: `gdrive-v-${f.id}`,
        title: parsed.cleanTitle,
        kind: parsed.isEpisode ? 'series' : 'movie',
        seriesName: parsed.seriesName,
        season: parsed.season,
        episode: parsed.episode,
        year: parsed.year || '2025',
        rating: '—',
        poster: `/api/mix_cover/video/${encodeURIComponent(f.id)}?title=${encodeURIComponent(parsed.cleanTitle)}&sub=DRIVE%20VIDEO`,
        summary: 'Streamed via Zero-CASA Google Drive file access.',
        genres: ['Personal Drive'],
        director: 'Drive File',
        cast: [],
        ottIndia: ['Personal Drive'],
        folder: 'Drive Files',
        driveFileId: f.id,
        sizeMb,
        source: 'gdrive',
      });
    }
  }
  return { tracks, videos };
}

export async function fetchDriveTextFile(fileId: string): Promise<string> {
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  return await res.text();
}

// --- Drive Audio Stream Pre-Buffer LRU Cache (Kills 2–5s Track-Change Gap) ---
const DRIVE_STREAM_LRU_LIMIT = 4;
const driveStreamBlobCache = new Map<string, string>();
const driveStreamInflight = new Map<string, Promise<string>>();

function rememberDriveBlobUrl(fileId: string, objectUrl: string): void {
  if (driveStreamBlobCache.has(fileId)) {
    driveStreamBlobCache.delete(fileId);
  }
  driveStreamBlobCache.set(fileId, objectUrl);
  while (driveStreamBlobCache.size > DRIVE_STREAM_LRU_LIMIT) {
    const oldestKey = driveStreamBlobCache.keys().next().value;
    if (!oldestKey) break;
    const oldUrl = driveStreamBlobCache.get(oldestKey);
    driveStreamBlobCache.delete(oldestKey);
    if (oldUrl) {
      try {
        URL.revokeObjectURL(oldUrl);
      } catch {
        // ignore
      }
    }
  }
}

export function getCachedDriveMediaBlobUrl(fileId: string): string | null {
  const hit = driveStreamBlobCache.get(fileId);
  if (!hit) return null;
  // Refresh LRU recency
  driveStreamBlobCache.delete(fileId);
  driveStreamBlobCache.set(fileId, hit);
  return hit;
}

export async function fetchDriveMediaBlobUrl(fileId: string): Promise<string> {
  const memHit = getCachedDriveMediaBlobUrl(fileId);
  if (memHit) return memHit;

  const inflight = driveStreamInflight.get(fileId);
  if (inflight) return inflight;

  const task = (async () => {
    const pinned = await getPinnedBlob(`gdrive:${fileId}`);
    if (pinned) {
      const url = URL.createObjectURL(pinned);
      rememberDriveBlobUrl(fileId, url);
      return url;
    }
    const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    rememberDriveBlobUrl(fileId, url);
    return url;
  })();

  driveStreamInflight.set(fileId, task);
  try {
    return await task;
  } finally {
    driveStreamInflight.delete(fileId);
  }
}

export function prefetchDriveMediaBlobUrl(fileId: string): void {
  if (!fileId || driveStreamBlobCache.has(fileId) || driveStreamInflight.has(fileId)) return;
  if (!getDriveAccessToken()) return;
  fetchDriveMediaBlobUrl(fileId).catch(() => {
    // Silent background prefetch failure
  });
}

const driveId3CoverCache = new Map<string, string | null>();
const driveCoverInflight = new Map<string, Promise<string | null>>();

// 5-Concurrent Priority + Background Trickle Queue (visible/active tracks jump to front immediately)
const COVER_QUEUE_CONCURRENCY = 5;
interface CoverQueueJob {
  fileId: string;
  priority: boolean;
  resolve: (val: string | null) => void;
}
const driveCoverQueue: CoverQueueJob[] = [];
let driveCoverActiveWorkers = 0;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableDriveError(err: unknown): boolean {
  if (err instanceof DriveApiError) {
    return err.status === 429 || err.status >= 500;
  }
  return true; // transient network / abort / fetch errors
}

async function driveRangeFetchWithRetry(url: string, rangeHeader: string, maxRetries = 2): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      return await driveFetch(url, { headers: { Range: rangeHeader } });
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableDriveError(err)) {
        throw err;
      }
      const backoffMs = 400 * Math.pow(3, attempt) + Math.floor(Math.random() * 140);
      attempt++;
      await sleepMs(backoffMs);
    }
  }
}

function pumpDriveCoverQueue() {
  while (driveCoverActiveWorkers < COVER_QUEUE_CONCURRENCY && driveCoverQueue.length > 0) {
    const job = driveCoverQueue.shift()!;
    driveCoverActiveWorkers++;
    runExtractDriveMp3CoverArt(job.fileId)
      .then((res) => job.resolve(res))
      .catch(() => job.resolve(null))
      .finally(() => {
        driveCoverActiveWorkers--;
        pumpDriveCoverQueue();
      });
  }
}

/**
 * Promotes an already-queued background cover job to the front of the queue when its row becomes visible.
 */
export function promoteDriveCoverPriority(fileId: string): boolean {
  const idx = driveCoverQueue.findIndex((j) => j.fileId === fileId);
  if (idx < 0) return false;
  const [job] = driveCoverQueue.splice(idx, 1);
  job.priority = true;
  driveCoverQueue.unshift(job);
  return true;
}

async function compressCoverDataUrl(rawDataUrl: string, maxDim = 512): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return rawDataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.86);
        resolve(compressed.length > 64 ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function runExtractDriveMp3CoverArt(fileId: string): Promise<string | null> {
  if (!fileId) return null;
  if (driveId3CoverCache.has(fileId)) {
    return driveId3CoverCache.get(fileId) ?? null;
  }

  // Check persistent IndexedDB cache first (instant across reloads & all views)
  const persisted = await getPersistedCoverDataUrl(fileId);
  if (persisted) {
    driveId3CoverCache.set(fileId, persisted);
    return persisted;
  }

  if (!getDriveAccessToken()) {
    const refreshed = await trySilentDriveTokenRefresh();
    if (!refreshed) return null;
  }

  try {
    const baseUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
    // Step 1: 10-byte ID3v2 header probe with exponential backoff retry on 429/5xx
    const headerRes = await driveRangeFetchWithRetry(baseUrl, 'bytes=0-9', 2);
    const headerBuf = await headerRes.arrayBuffer();
    const tagSize = parseId3v2HeaderSize(headerBuf);
    if (!tagSize) {
      driveId3CoverCache.set(fileId, null);
      return null;
    }

    // Step 2: Fetch exact ID3v2 header range (10 + synchsafeSize, capped safely at 1.5 MB)
    const totalFetchBytes = Math.min(MAX_ID3_COVER_FETCH_BYTES, 10 + tagSize);
    const tagRes = await driveRangeFetchWithRetry(baseUrl, `bytes=0-${totalFetchBytes - 1}`, 2);
    const tagBuf = await tagRes.arrayBuffer();
    const rawDataUrl = extractId3CoverDataUrl(tagBuf);
    if (!rawDataUrl) {
      driveId3CoverCache.set(fileId, null);
      return null;
    }

    // Step 3: Compress to clean persistent data URL & store in IndexedDB
    const compressedUrl = await compressCoverDataUrl(rawDataUrl);
    driveId3CoverCache.set(fileId, compressedUrl);
    await savePersistedCoverDataUrl(fileId, compressedUrl);
    return compressedUrl;
  } catch {
    // Do not permanently poison cache on transient network / rate-limit errors
    return null;
  }
}

/**
 * Queued 2-step exact ID3v2 APIC/PIC cover extraction for ALL Google Drive MP3s:
 * - Visible tracks (`priority = true`) jump to the front of the 5-concurrent queue (even if already queued as background).
 * - Background trickle (`priority = false`) fills the rest of the Drive library smoothly 5 at a time.
 * - Persisted in IndexedDB by `driveFileId`.
 */
export function extractDriveMp3CoverArt(fileId: string, priority = true): Promise<string | null> {
  if (!fileId) return Promise.resolve(null);
  if (driveId3CoverCache.has(fileId)) {
    return Promise.resolve(driveId3CoverCache.get(fileId) ?? null);
  }
  const existing = driveCoverInflight.get(fileId);
  if (existing) {
    if (priority) {
      promoteDriveCoverPriority(fileId);
    }
    return existing;
  }

  const promise = new Promise<string | null>((resolve) => {
    const job: CoverQueueJob = { fileId, priority, resolve };
    if (priority) {
      // Insert right at the front ahead of queued background trickle jobs
      driveCoverQueue.unshift(job);
    } else {
      driveCoverQueue.push(job);
    }
    pumpDriveCoverQueue();
  }).finally(() => {
    driveCoverInflight.delete(fileId);
  });

  driveCoverInflight.set(fileId, promise);
  return promise;
}

export async function extractLocalFileCoverArt(file: File): Promise<string | null> {
  try {
    const headerBuf = await file.slice(0, 10).arrayBuffer();
    const tagSize = parseId3v2HeaderSize(headerBuf);
    const byteCount = tagSize ? Math.min(MAX_ID3_COVER_FETCH_BYTES, 10 + tagSize) : 262144;
    const buf = await file.slice(0, byteCount).arrayBuffer();
    const rawDataUrl = extractId3CoverDataUrl(buf);
    if (!rawDataUrl) return null;
    return await compressCoverDataUrl(rawDataUrl);
  } catch {
    return null;
  }
}

export async function extractLocalAudioMetadata(file: File): Promise<{
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  coverDataUrl?: string | null;
}> {
  try {
    const headerBuf = await file.slice(0, 10).arrayBuffer();
    const tagSize = parseId3v2HeaderSize(headerBuf);
    const byteCount = tagSize ? Math.min(MAX_ID3_COVER_FETCH_BYTES, 10 + tagSize) : 262144;
    const buf = await file.slice(0, byteCount).arrayBuffer();
    const meta = extractId3Metadata(buf);
    let coverDataUrl: string | null = null;
    if (meta.coverDataUrl) {
      coverDataUrl = await compressCoverDataUrl(meta.coverDataUrl);
    }
    return {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      lyrics: meta.lyrics,
      coverDataUrl,
    };
  } catch {
    return {};
  }
}

export async function syncPrefsToGoogleDrive(prefs: ZonedPrefs): Promise<string> {
  const folderId = await findOrCreateZonedCloudFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and name = 'zoned_prefs.json' and trashed = false`);
  const searchRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`);
  const searchData = await searchRes.json();
  const existingId = searchData.files?.[0]?.id;
  const content = JSON.stringify(prefs, null, 2);

  if (existingId) {
    await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
    return existingId;
  }

  const boundary = 'zoned_prefs_boundary';
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: 'zoned_prefs.json', parents: [folderId], mimeType: 'application/json' }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
    content +
    `\r\n--${boundary}--`;

  const createRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    }
  );
  const created = await createRes.json();
  return created.id;
}

export async function loadPrefsFromGoogleDrive(): Promise<Partial<ZonedPrefs> | null> {
  const folderId = await findZonedCloudFolder();
  if (!folderId) return null;
  const q = encodeURIComponent(`'${folderId}' in parents and name = 'zoned_prefs.json' and trashed = false`);
  const searchRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
  const searchData = await searchRes.json();
  const fileId = searchData.files?.[0]?.id;
  if (!fileId) return null;
  const dlRes = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  return await dlRes.json();
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

// --- Smart & Offline Mood Mix Builders (NEVER 0 songs, Light Mode aware covers) ---
export function buildSmartMixes(tracks: Track[], prefs: ZonedPrefs, lightMode = false): MixCollection[] {
  const byPlays = [...tracks].sort((a, b) => (prefs.plays[b.key] || 0) - (prefs.plays[a.key] || 0));
  const lateNight = tracks.filter((t) => t.moods.includes('late_night') || t.moods.includes('chill'));
  const desiMix = tracks.filter((t) => t.folder === 'Hindi' || t.folder === 'Gujarati' || t.moods.includes('desi'));
  const hypeMix = tracks.filter((t) => t.moods.includes('gym') || t.moods.includes('party') || t.moods.includes('upbeat'));

  const mixes: MixCollection[] = [
    {
      id: 'smart-heavy-rotation',
      title: 'Heavy Rotation',
      subtitle: 'SMART MIX',
      kind: 'smart',
      cover: withThemeCover('/api/mix_cover/smart/heavy_rotation?title=Heavy%20Rotation&sub=SMART%20MIX', lightMode),
      tracks: byPlays.slice(0, 12),
    },
    {
      id: 'smart-after-hours',
      title: 'After Hours Matte',
      subtitle: 'SMART MIX',
      kind: 'smart',
      cover: withThemeCover('/api/mix_cover/smart/after_hours?title=After%20Hours&sub=SMART%20MIX', lightMode),
      tracks: lateNight.length ? lateNight : tracks.slice(0, 6),
    },
    {
      id: 'smart-desi-pulse',
      title: 'Desi & Folk Echoes',
      subtitle: 'SMART MIX',
      kind: 'smart',
      cover: withThemeCover('/api/mix_cover/smart/desi_echoes?title=Desi%20Echoes&sub=SMART%20MIX', lightMode),
      tracks: desiMix.length ? desiMix : tracks.slice(0, 6),
    },
    {
      id: 'smart-kinetic',
      title: 'Kinetic Drive',
      subtitle: 'SMART MIX',
      kind: 'smart',
      cover: withThemeCover('/api/mix_cover/smart/kinetic_drive?title=Kinetic%20Drive&sub=SMART%20MIX', lightMode),
      tracks: hypeMix.length ? hypeMix : tracks.slice(0, 6),
    },
  ];

  return mixes.filter((m) => m.tracks.length > 0);
}

export function buildMoodGenreMixes(tracks: Track[], lightMode = false): MixCollection[] {
  return MOOD_MIX_DEFINITIONS.map((def) => {
    const matched = tracks.filter((t) => t.moods.includes(def.id));
    return {
      id: `mood-${def.id}`,
      title: def.title,
      subtitle: def.subtitle,
      kind: def.kind,
      cover: withThemeCover(
        `/api/mix_cover/mood/${def.id}?title=${encodeURIComponent(def.title)}&sub=${encodeURIComponent(
          `${matched.length} SONGS`
        )}`,
        lightMode
      ),
      tracks: matched,
    };
  }).filter((m) => m.tracks.length > 0);
}

export function createLocalAudioTrackFromFile(file: File, pinnedOffline = false): Track {
  const url = URL.createObjectURL(file);
  const stem = file.name.replace(/\.[^/.]+$/, '');
  const parts = stem.includes(' - ') ? stem.split(' - ', 2) : ['', stem];
  const artist = parts[0] ? parts[0].trim() : 'Local Device';
  const title = parts[1] ? parts[1].trim() : stem;
  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    key: `Local/${file.name}`,
    title,
    artist,
    artists: [artist],
    album: 'Local Device',
    genre: 'Local',
    folder: 'Local',
    duration: 0,
    cover: `/api/mix_cover/folder/local?title=${encodeURIComponent(title)}&sub=LOCAL%20FILE`,
    streamUrl: url,
    isLocalFile: true,
    pinnedOffline,
    moods: ['late_night', 'chill'],
    sizeMb: Math.round((file.size / 1048576) * 100) / 100,
    source: 'local',
    addedAt: Date.now(),
  };
}

export function createLocalVideoFromFile(file: File, isPersonal = false): VideoItem {
  const url = URL.createObjectURL(file);
  const parsed = parseVideoFilename(file.name);
  return {
    id: `local-vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: parsed.cleanTitle,
    kind: parsed.isEpisode ? 'series' : 'movie',
    seriesName: parsed.seriesName,
    season: parsed.season,
    episode: parsed.episode,
    year: parsed.year || String(new Date().getFullYear()),
    rating: '—',
    poster: `/api/mix_cover/video/${encodeURIComponent(parsed.cleanTitle)}?title=${encodeURIComponent(
      parsed.cleanTitle
    )}&sub=${isPersonal ? 'PERSONAL%20CLIP' : 'LOCAL%20VIDEO'}`,
    summary: isPersonal
      ? `Personal video clip (${Math.round((file.size / 1048576) * 10) / 10} MB).`
      : `Local device video (${Math.round((file.size / 1048576) * 10) / 10} MB).`,
    genres: [isPersonal ? 'Personal Video' : 'Local Video'],
    director: isPersonal ? 'Personal Vault' : 'Local Storage',
    cast: [],
    ottIndia: ['Offline'],
    streamUrl: url,
    folder: isPersonal ? 'Personal Videos' : parsed.isEpisode ? 'Series' : 'Local Videos',
    isLocal: true,
    isPersonal,
    sizeMb: Math.round((file.size / 1048576) * 10) / 10,
    source: 'local',
  };
}
