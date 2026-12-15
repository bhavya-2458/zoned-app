import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, X, ExternalLink, Clock, Disc3, Mic2, ListMusic, Music2 } from 'lucide-react';
import type { HistoryEntry, MixCollection, PlaylistCoverConfig, Track, WishlistItem } from '../types';
import { WorldChartsGlobe, type ChartSong } from './WorldChartsGlobe';
import { PlayIcon, StarIcon } from './Icons';
import {
  PlaylistCoverArt,
  assignUniqueCoverTemplates,
  resolvePlaylistCoverConfig,
} from './PlaylistCoverArt';
import { getUnlockedRewindYears, groupListeningHistory } from '../utils/rewindCalendar';
import { safeFetchApiJson, withThemeCover } from '../services/dataProvider';

type SearchFilter = 'all' | 'lyrics' | 'spotify' | 'ytmusic' | 'apple' | 'jiosaavn' | 'bandcamp';
type RecTab = 'playlists' | 'music' | 'albums' | 'podcasts';

interface OnlineHit {
  id: string;
  collectionId?: string;
  trackCount?: number;
  title: string;
  artist: string;
  album: string;
  cover: string;
  previewUrl?: string;
  snippet?: string;
  source?: string;
  genre?: string;
}

interface MusicDiscoverProps {
  query: string;
  onQueryChange: (q: string) => void;
  resetToken?: number;
  tracks: Track[];
  moodMixes: MixCollection[];
  playlistCoverConfigs?: Record<string, PlaylistCoverConfig>;
  playlistCovers?: Record<string, string>;
  history: HistoryEntry[];
  availableRewindYears: number[];
  wishlist: WishlistItem[];
  personalMusicTaste?: string[];
  onSelectMix: (mix: MixCollection) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onPlayOnlinePreview: (item: OnlineHit) => void;
  onToggleWishlist: (item: { id: string; title: string; artist: string; album: string; cover: string; previewUrl?: string; source?: string }) => void;
  onPauseMainAudio: () => void;
  onOpenRewindYear: (year: number) => void;
  onOpenSettings: () => void;
  userInitial: string;
  userAvatar?: string;
  lightMode?: boolean;
  pinnedGlobeCountries?: string[];
  globeTop10?: boolean;
  globeCityFocus?: string;
  onTogglePinnedGlobeCountry?: (code: string) => void;
  onToggleGlobeTop10?: (next: boolean) => void;
  onSetGlobeCityFocus?: (city: string) => void;
}

export const MusicDiscover: React.FC<MusicDiscoverProps> = ({
  query,
  onQueryChange,
  resetToken = 0,
  tracks,
  moodMixes,
  playlistCoverConfigs = {},
  playlistCovers = {},
  history,
  availableRewindYears,
  wishlist,
  personalMusicTaste = [],
  onSelectMix,
  onPlayTrack,
  onPlayOnlinePreview,
  onToggleWishlist,
  onPauseMainAudio,
  onOpenRewindYear,
  onOpenSettings,
  userInitial,
  userAvatar,
  lightMode = false,
  pinnedGlobeCountries,
  globeTop10,
  globeCityFocus,
  onTogglePinnedGlobeCountry,
  onToggleGlobeTop10,
  onSetGlobeCityFocus,
}) => {
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [moreOpen, setMoreOpen] = useState(false);
  const [onlineSongs, setOnlineSongs] = useState<OnlineHit[]>([]);
  const [lyricHits, setLyricHits] = useState<OnlineHit[]>([]);
  const [searching, setSearching] = useState(false);

  // Tabbed Recommendations: Playlists • Music • Albums • Podcasts
  const [recTab, setRecTab] = useState<RecTab>('playlists');
  const [recMusic, setRecMusic] = useState<OnlineHit[]>([]);
  const [recFreshMusic, setRecFreshMusic] = useState<OnlineHit[]>([]);
  const [recAlbums, setRecAlbums] = useState<OnlineHit[]>([]);
  const [recPodcasts, setRecPodcasts] = useState<OnlineHit[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [loadingAlbumId, setLoadingAlbumId] = useState<string | null>(null);

  const allocatedMoodTemplates = useMemo(
    () =>
      assignUniqueCoverTemplates(
        moodMixes.map((m) => ({ id: m.id, title: m.title })),
        playlistCoverConfigs
      ),
    [moodMixes, playlistCoverConfigs]
  );

  // Reset Discover search cleanly when user taps Discover nav tab while already active
  useEffect(() => {
    if (resetToken <= 0) return;
    onQueryChange('');
    setOnlineSongs([]);
    setLyricHits([]);
    setSearching(false);
    setFilter('all');
    setMoreOpen(false);
  }, [resetToken, onQueryChange]);

  const wishlistedIds = useMemo(() => new Set(wishlist.map((w) => w.id)), [wishlist]);

  const tasteSeed = useMemo(() => {
    if (personalMusicTaste.length > 0) {
      return personalMusicTaste.slice(0, 2).join(' ');
    }
    return 'Arijit Singh indie chill';
  }, [personalMusicTaste]);

  const secondarySeed = useMemo(() => {
    if (personalMusicTaste.length > 2) {
      return personalMusicTaste.slice(2, 4).join(' ');
    }
    if (personalMusicTaste.length > 1) {
      return `${personalMusicTaste[1]} acoustic`;
    }
    return 'Prateek Kuhad lo-fi indie pop';
  }, [personalMusicTaste]);

  // Load live tabbed recommendation shelves (15-40 tracks per online playlist) from Apple iTunes Search
  useEffect(() => {
    let cancelled = false;
    const fetchRecs = async () => {
      setLoadingRecs(true);
      try {
        const songQ = encodeURIComponent(tasteSeed);
        const freshQ = encodeURIComponent(secondarySeed);
        const albumQ = encodeURIComponent(personalMusicTaste[0] || 'Hindi Bollywood indie');
        const podQ = encodeURIComponent(
          personalMusicTaste.some((t) => /hindi|bollywood|punjabi|indian/i.test(t))
            ? 'Indian music stories podcast'
            : 'music production stories podcast'
        );
        const [songsData, freshData, albumsData, podsData] = await Promise.all([
          safeFetchApiJson<{ results?: OnlineHit[] }>(`/api/itunes/search?q=${songQ}&entity=song&limit=40`),
          safeFetchApiJson<{ results?: OnlineHit[] }>(`/api/itunes/search?q=${freshQ}&entity=song&limit=35`),
          safeFetchApiJson<{ results?: OnlineHit[] }>(`/api/itunes/search?q=${albumQ}&entity=album&limit=12`),
          safeFetchApiJson<{ results?: OnlineHit[] }>(`/api/itunes/search?q=${podQ}&entity=podcast&limit=10`),
        ]);
        if (cancelled) return;
        const dedupeHits = (list: OnlineHit[]) => {
          const seen = new Set<string>();
          return list.filter((item) => {
            const sig = `${(item.title || '').toLowerCase().trim()}::${(item.artist || '').toLowerCase().trim()}`;
            if (!item.title || seen.has(sig)) return false;
            seen.add(sig);
            return true;
          });
        };
        setRecMusic(dedupeHits(songsData?.results || []));
        setRecFreshMusic(dedupeHits(freshData?.results || []));
        setRecAlbums(albumsData?.results || []);
        setRecPodcasts(podsData?.results || []);
      } finally {
        if (!cancelled) setLoadingRecs(false);
      }
    };
    fetchRecs();
    return () => {
      cancelled = true;
    };
  }, [tasteSeed, secondarySeed, personalMusicTaste]);

  // Build clickable Playlists combining rich 15-40 track iTunes mixes + local mood mixes
  const recPlaylists = useMemo<MixCollection[]>(() => {
    const out: MixCollection[] = [];
    const toTrack = (h: OnlineHit, prefix: string): Track => ({
      id: `${prefix}-${h.id}`,
      key: `Online/${h.artist} - ${h.title}`,
      title: h.title,
      artist: h.artist,
      artists: [h.artist],
      album: h.album || 'Recommended',
      genre: h.genre || 'Discover',
      folder: 'Discover Playlists',
      duration: 30,
      cover: h.cover,
      previewUrl: h.previewUrl,
      streamUrl: h.previewUrl,
      isOnlinePreview: true,
      moods: [],
      source: 'apple',
    });

    const primaryMapped = recMusic.map((h) => toTrack(h, 'pl'));
    const secondaryMapped = recFreshMusic.map((h) => toTrack(h, 'fresh'));

    if (primaryMapped.length > 0) {
      const tasteList = primaryMapped.slice(0, 32);
      out.push({
        id: 'rec-pl-taste',
        title: personalMusicTaste[0] ? `${personalMusicTaste[0]} Radio` : 'For Your Taste',
        subtitle: `30S ONLINE PLAYLIST • ${tasteList.length} TRACKS`,
        kind: 'playlist',
        cover:
          tasteList[0]?.cover ||
          withThemeCover(
            '/api/mix_cover/smart/top_played?title=For%20Your%20Taste&sub=ONLINE%20PLAYLIST',
            lightMode
          ),
        tracks: tasteList,
      });
    }

    const freshPool =
      secondaryMapped.length >= 15
        ? secondaryMapped.slice(0, 28)
        : [...secondaryMapped, ...primaryMapped.slice(6)].slice(0, 28);
    if (freshPool.length > 0) {
      out.push({
        id: 'rec-pl-late',
        title: 'Fresh Finds',
        subtitle: `CURATED PREVIEWS • ${freshPool.length} TRACKS`,
        kind: 'playlist',
        cover:
          freshPool[0]?.cover ||
          withThemeCover(
            '/api/mix_cover/mood/late_night?title=Fresh%20Finds&sub=CURATED',
            lightMode
          ),
        tracks: freshPool,
      });
    }

    const combinedPool = [...primaryMapped.slice(8), ...secondaryMapped.slice(4)].slice(0, 25);
    if (combinedPool.length >= 10) {
      out.push({
        id: 'rec-pl-evening',
        title: 'Late Night Rotation',
        subtitle: `DISCOVER MIX • ${combinedPool.length} TRACKS`,
        kind: 'playlist',
        cover:
          combinedPool[0]?.cover ||
          withThemeCover(
            '/api/mix_cover/mood/chill?title=Late%20Night%20Rotation&sub=DISCOVER',
            lightMode
          ),
        tracks: combinedPool,
      });
    }

    for (const m of moodMixes.slice(0, 4)) {
      out.push(m);
    }
    return out;
  }, [recMusic, recFreshMusic, moodMixes, personalMusicTaste, lightMode]);

  const handleOpenAlbum = async (album: OnlineHit) => {
    const cid = album.collectionId || album.id;
    setLoadingAlbumId(cid);
    try {
      const data = await safeFetchApiJson<{
        album?: { title?: string; artist?: string; cover?: string; genre?: string };
        tracks?: Array<{
          id: string;
          title: string;
          artist: string;
          album: string;
          cover: string;
          previewUrl?: string;
          duration?: number;
        }>;
      }>(`/api/itunes/album/${encodeURIComponent(cid)}`);
      const albumTracks: Track[] = (data?.tracks || []).map((t) => ({
        id: `alb-${t.id}`,
        key: `Online/${t.artist} - ${t.title}`,
        title: t.title,
        artist: t.artist,
        artists: [t.artist],
        album: t.album || album.title,
        genre: album.genre || 'Album',
        folder: album.title,
        duration: t.duration || 30,
        cover: t.cover || album.cover,
        previewUrl: t.previewUrl,
        streamUrl: t.previewUrl,
        isOnlinePreview: true,
        moods: [],
        source: 'apple',
      }));
      onSelectMix({
        id: `album-${cid}`,
        title: data?.album?.title || album.title,
        subtitle: `ALBUM • ${data?.album?.artist || album.artist}`,
        kind: 'playlist',
        cover: data?.album?.cover || album.cover,
        tracks: albumTracks,
      });
    } finally {
      setLoadingAlbumId(null);
    }
  };

  const offlineMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return tracks.filter((t) =>
      `${t.title} ${t.artist} ${t.album} ${t.genre} ${t.lyricsRaw || ''}`.toLowerCase().includes(q)
    );
  }, [query, tracks]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setOnlineSongs([]);
      setLyricHits([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const [itunesRes, lrcRes] = await Promise.allSettled([
          safeFetchApiJson<{ results?: OnlineHit[] }>(`/api/itunes/search?q=${encodeURIComponent(q)}&limit=16`),
          safeFetchApiJson<{ results?: any[] }>(`/api/lyrics/search?q=${encodeURIComponent(q)}`),
        ]);
        if (itunesRes.status === 'fulfilled') {
          setOnlineSongs(itunesRes.value?.results || []);
        }
        if (lrcRes.status === 'fulfilled') {
          setLyricHits(
            (lrcRes.value?.results || []).map((r: any) => ({
              id: `lrc-${r.id}`,
              title: r.title,
              artist: r.artist,
              album: r.album || '',
              cover: withThemeCover(
                `/api/mix_cover/mood/late_night?title=${encodeURIComponent(r.title)}&sub=LYRICS`,
                lightMode
              ),
              snippet: r.snippet,
              source: 'lrclib',
            }))
          );
        }
      } finally {
        setSearching(false);
      }
    }, 360);

    return () => clearTimeout(timer);
  }, [query]);

  const unlockedRewindYears = useMemo(
    () => getUnlockedRewindYears(availableRewindYears, new Date()),
    [availableRewindYears]
  );

  const groupedHistory = useMemo(() => groupListeningHistory(history), [history]);

  const displayedOnline = filter === 'lyrics' ? lyricHits : onlineSongs;
  const activeSearch = query.trim().length > 0;

  const externalLinkForPlatform = () => {
    const qEnc = encodeURIComponent(query.trim());
    if (filter === 'spotify') return { label: `Search "${query.trim()}" on Spotify`, href: `https://open.spotify.com/search/${qEnc}` };
    if (filter === 'ytmusic') return { label: `Search "${query.trim()}" on YT Music`, href: `https://music.youtube.com/search?q=${qEnc}` };
    if (filter === 'apple') return { label: `Search "${query.trim()}" on Apple Music`, href: `https://music.apple.com/in/search?term=${qEnc}` };
    if (filter === 'jiosaavn') return { label: `Search "${query.trim()}" on JioSaavn`, href: `https://www.jiosaavn.com/search/song/${qEnc}` };
    if (filter === 'bandcamp') return { label: `Search "${query.trim()}" on Bandcamp`, href: `https://bandcamp.com/search?q=${qEnc}` };
    return null;
  };

  const extLink = externalLinkForPlatform();

  return (
    <div className="space-y-6 pb-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-zoned-heading text-2xl sm:text-3xl text-zinc-100">Discover</h1>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="w-10 h-10 rounded-full overflow-hidden border border-white/[0.12] bg-[#1A1A1F] text-sm font-semibold text-zinc-100 flex items-center justify-center"
        >
          {userAvatar ? (
            <img src={userAvatar} alt="Profile" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <span>{userInitial}</span>
          )}
        </button>
      </div>

      {/* Persistent Search Bar (single custom clear button, zero native browser X) */}
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
        <input
          type="text"
          inputMode="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search songs, artists, or lyrics..."
          aria-label="Search songs, artists, or lyrics"
          className="w-full h-12 pl-11 pr-11 rounded-2xl bg-[#111114] border border-white/[0.08] focus:border-[#C2465C]/60 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors"
        />
        {activeSearch && (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              setFilter('all');
              setMoreOpen(false);
            }}
            aria-label="Clear search query"
            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Active Search View */}
      {activeSearch ? (
        <div className="space-y-5">
          {/* Single Compact Online Search Filter Bar (ONLY visible during active search) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['all', 'All'],
                  ['lyrics', 'By Lyrics'],
                  ['spotify', 'Spotify'],
                  ['ytmusic', 'YT Music'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium border transition-colors ${
                    filter === key
                      ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                      : 'bg-[#111114] border-white/[0.08] text-zinc-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium border flex items-center gap-1 transition-colors ${
                  moreOpen || ['apple', 'jiosaavn', 'bandcamp'].includes(filter)
                    ? 'bg-white/[0.1] border-white/[0.18] text-white'
                    : 'bg-[#111114] border-white/[0.08] text-zinc-300 hover:bg-white/[0.06]'
                }`}
              >
                <span>More</span>
                <ChevronDown size={13} className={moreOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
            </div>

            {moreOpen && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {(
                  [
                    ['apple', 'Apple Music'],
                    ['jiosaavn', 'JioSaavn'],
                    ['bandcamp', 'Bandcamp'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`min-h-[34px] px-3 rounded-full text-xs font-medium border transition-colors ${
                      filter === key
                        ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                        : 'bg-[#141418] border-white/[0.07] text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Offline matches first */}
          {offlineMatches.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-mono-num uppercase tracking-widest text-zinc-400">
                  In Your Library
                </h2>
                <span className="text-xs text-zinc-500 font-mono-num">{offlineMatches.length}</span>
              </div>
              <div className="space-y-1.5">
                {offlineMatches.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onPlayTrack(t, offlineMatches)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-[#111114] hover:bg-[#16161B] border border-white/[0.06] text-left"
                  >
                    <img
                      src={t.cover}
                      alt={t.title}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover border border-white/[0.07] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-zinc-100 truncate">{t.title}</div>
                      <div className="text-xs text-zinc-400 truncate">
                        {t.artist} • {t.folder}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Online Results */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-mono-num uppercase tracking-widest text-zinc-400">
                {filter === 'lyrics' ? 'Matched by Lyrics (LRCLIB)' : 'Online Previews (30s)'}
              </h2>
              {searching && <span className="text-xs text-[#C2465C]">Searching...</span>}
            </div>

            {extLink && (
              <a
                href={extLink.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-3 flex items-center justify-between px-4 py-3 rounded-xl bg-[#7B1E30]/20 border border-[#C2465C]/35 text-xs font-medium text-[#F4D3DA] hover:bg-[#7B1E30]/35 transition-colors"
              >
                <span>{extLink.label}</span>
                <ExternalLink size={14} />
              </a>
            )}

            <div className="space-y-1.5">
              {displayedOnline.map((hit) => {
                const saved = wishlistedIds.has(hit.id);
                return (
                  <div
                    key={hit.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111114] border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayOnlinePreview(hit)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      <img
                        src={hit.cover}
                        alt={hit.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover border border-white/[0.07] shrink-0 bg-[#18181C]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-zinc-100 truncate">
                          {hit.title}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">{hit.artist}</div>
                        {hit.snippet && (
                          <div className="text-[11px] italic text-zinc-500 truncate mt-0.5">
                            “{hit.snippet}”
                          </div>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(hit)}
                      aria-label={saved ? `Remove ${hit.title} from Wishlist` : `Save ${hit.title} to Wishlist`}
                      className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg ${
                        saved ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <StarIcon filled={saved} size={18} />
                    </button>
                    {hit.previewUrl && (
                      <button
                        type="button"
                        onClick={() => onPlayOnlinePreview(hit)}
                        aria-label={`Preview ${hit.title}`}
                        className="min-h-[38px] min-w-[38px] rounded-full bg-white/[0.07] hover:bg-[#7B1E30] text-white z-accent-btn flex items-center justify-center"
                      >
                        <PlayIcon size={15} />
                      </button>
                    )}
                  </div>
                );
              })}

              {!searching && displayedOnline.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500 rounded-2xl bg-[#111114] border border-white/[0.06]">
                  No online matches yet for “{query.trim()}”.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Default Discover Canvas */
        <div className="space-y-7">
          {/* Interactive 3D Wireframe Globe Resting on India + Preloaded Top 5 / Top 10 */}
          <WorldChartsGlobe
            onPauseMainAudio={onPauseMainAudio}
            wishlistedIds={wishlistedIds}
            lightMode={lightMode}
            pinnedCountries={pinnedGlobeCountries}
            top10Mode={globeTop10}
            cityFocus={globeCityFocus}
            onTogglePinnedCountry={onTogglePinnedGlobeCountry}
            onToggleTop10={onToggleGlobeTop10}
            onSetCityFocus={onSetGlobeCityFocus}
            onAddWishlist={(song: ChartSong) =>
              onToggleWishlist({
                id: song.id,
                title: song.title,
                artist: song.artist,
                album: song.album,
                cover: song.cover,
                previewUrl: song.previewUrl,
                source: 'apple-chart',
              })
            }
          />

          {/* Offline Mood & Genre Mixes */}
          <section aria-label="Offline Mood and Genre Mixes">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100">
                Offline Mood &amp; Genre Mixes
              </h2>
              <span className="font-mono-num text-[10px] uppercase tracking-widest text-[#C2465C]">
                OFFLINE READY
              </span>
            </div>

            <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:overflow-visible">
              {moodMixes.map((mix) => {
                const resolvedCover = resolvePlaylistCoverConfig(
                  mix.id,
                  mix.title,
                  playlistCoverConfigs,
                  playlistCovers,
                  allocatedMoodTemplates[mix.id]
                );
                return (
                  <button
                    key={mix.id}
                    type="button"
                    onClick={() => onSelectMix({ ...mix, coverConfig: resolvedCover })}
                    className="shrink-0 w-40 sm:w-auto text-left rounded-2xl p-2.5 bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors"
                  >
                    <div className="w-full aspect-square rounded-xl overflow-hidden">
                      <PlaylistCoverArt
                        title={mix.title}
                        templateId={resolvedCover.templateId}
                        theme={resolvedCover.theme}
                        lightMode={lightMode}
                        customImage={resolvedCover.customImage}
                      />
                    </div>
                    <div className="mt-2.5 px-0.5">
                      <div className="font-zoned-heading text-sm text-zinc-100 truncate">
                        {mix.title}
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-400 mt-0.5">
                        {mix.tracks.length} {mix.tracks.length === 1 ? 'song' : 'songs'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Tabbed Recommendations: Playlists • Music • Albums • Podcasts */}
          <section aria-label="Explore Recommendations" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100">
                Explore &amp; Picks
              </h2>
              <div
                className="inline-flex p-1 rounded-xl bg-[#131317] border border-white/[0.08]"
                role="tablist"
                aria-label="Recommendation categories"
              >
                {(
                  [
                    ['playlists', 'Playlists', ListMusic],
                    ['music', 'Music', Music2],
                    ['albums', 'Albums', Disc3],
                    ['podcasts', 'Podcasts', Mic2],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={recTab === id}
                    onClick={() => setRecTab(id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      recTab === id
                        ? 'bg-[#7B1E30] text-white z-accent-btn'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {recTab === 'playlists' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {recPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onSelectMix(pl)}
                    className="text-left rounded-2xl p-2.5 bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors"
                  >
                    <div className="w-full aspect-square rounded-xl overflow-hidden border border-white/[0.07] bg-[#18181D]">
                      <img
                        src={pl.cover}
                        alt={pl.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="mt-2.5 px-0.5">
                      <div className="font-zoned-heading text-sm text-zinc-100 truncate">
                        {pl.title}
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-400 mt-0.5 truncate">
                        {pl.tracks.length} tracks • Tap to open
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {recTab === 'music' && (
              <div className="space-y-1.5">
                {loadingRecs && recMusic.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-400">Loading music picks...</div>
                ) : (
                  recMusic.slice(0, 8).map((hit) => {
                    const saved = wishlistedIds.has(hit.id);
                    return (
                      <div
                        key={hit.id}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111114] border border-white/[0.06]"
                      >
                        <button
                          type="button"
                          onClick={() => onPlayOnlinePreview(hit)}
                          className="flex-1 min-w-0 flex items-center gap-3 text-left"
                        >
                          <img
                            src={hit.cover}
                            alt={hit.title}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-lg object-cover border border-white/[0.07] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-zinc-100 truncate">{hit.title}</div>
                            <div className="text-xs text-zinc-400 truncate">
                              {hit.artist} • {hit.album}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWishlist(hit)}
                          aria-label={saved ? `Remove ${hit.title} from Wishlist` : `Save ${hit.title} to Wishlist`}
                          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg ${
                            saved ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-100'
                          }`}
                        >
                          <StarIcon filled={saved} size={17} />
                        </button>
                        {hit.previewUrl && (
                          <button
                            type="button"
                            onClick={() => onPlayOnlinePreview(hit)}
                            aria-label={`Preview ${hit.title}`}
                            className="min-h-[36px] min-w-[36px] rounded-full bg-white/[0.08] hover:bg-[#7B1E30] text-white z-accent-btn flex items-center justify-center"
                          >
                            <PlayIcon size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {recTab === 'albums' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {loadingRecs && recAlbums.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-xs text-zinc-400">
                    Loading recommended albums...
                  </div>
                ) : (
                  recAlbums.map((alb) => {
                    const cid = alb.collectionId || alb.id;
                    const busy = loadingAlbumId === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => handleOpenAlbum(alb)}
                        className="text-left rounded-2xl p-2.5 bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors"
                      >
                        <div className="w-full aspect-square rounded-xl overflow-hidden border border-white/[0.07] bg-[#18181D]">
                          <img
                            src={alb.cover}
                            alt={alb.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="mt-2.5 px-0.5">
                          <div className="text-sm font-semibold text-zinc-100 truncate">
                            {alb.title}
                          </div>
                          <div className="text-xs text-zinc-400 truncate mt-0.5">
                            {busy ? 'Opening tracklist...' : alb.artist}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {recTab === 'podcasts' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {loadingRecs && recPodcasts.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-xs text-zinc-400">
                    Loading podcasts...
                  </div>
                ) : (
                  recPodcasts.map((pod) => (
                    <div
                      key={pod.id}
                      className="rounded-2xl p-2.5 bg-[#111114] border border-white/[0.07] flex flex-col justify-between"
                    >
                      <div>
                        <div className="w-full aspect-square rounded-xl overflow-hidden border border-white/[0.07] bg-[#18181D]">
                          <img
                            src={pod.cover}
                            alt={pod.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="mt-2.5 px-0.5">
                          <div className="text-sm font-semibold text-zinc-100 truncate">
                            {pod.title}
                          </div>
                          <div className="text-xs text-zinc-400 truncate mt-0.5">{pod.artist}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(pod)}
                        className="mt-2.5 w-full py-1.5 rounded-lg bg-[#1A1A20] border border-white/[0.06] text-[11px] text-zinc-300 hover:text-white inline-flex items-center justify-center gap-1"
                      >
                        <StarIcon filled={wishlistedIds.has(pod.id)} size={13} />
                        <span>{wishlistedIds.has(pod.id) ? 'Saved' : 'Save Podcast'}</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>

          {/* Zoned Rewind Archive (Strictly Hidden until Bestu Varas unless real past year exists) */}
          {unlockedRewindYears.length > 0 && (
            <section aria-label="Zoned Rewind Archive">
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100">
                  Zoned Rewind
                </h2>
                <span className="font-mono-num text-[10px] uppercase tracking-widest text-zinc-500">
                  BESTU VARAS ARCHIVE
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {unlockedRewindYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => onOpenRewindYear(yr)}
                    className="text-left rounded-2xl p-4 bg-[#141115] hover:bg-[#1C1419] border border-[#7B1E30]/40 transition-colors flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C]">
                        GUJARATI NEW YEAR EDITION
                      </div>
                      <div className="font-zoned-heading text-2xl text-zinc-100 mt-1">
                        Rewind {yr}
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Tap to replay your unlocked year
                      </div>
                    </div>
                    <span className="w-10 h-10 rounded-full bg-[#7B1E30] text-white z-accent-btn flex items-center justify-center shrink-0">
                      <PlayIcon size={16} />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 3-Day Listening History at the VERY BOTTOM of Discover */}
          <section aria-label="3-Day Listening History" className="pt-2 border-t border-white/[0.06]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-[#C2465C]" />
                <h2 className="font-zoned-heading text-xl text-zinc-100">Listening History</h2>
              </div>
              <span className="font-mono-num text-[10px] uppercase tracking-widest text-zinc-500">
                LAST 72 HOURS
              </span>
            </div>

            {[
              { label: 'Today', items: groupedHistory.today },
              { label: 'Yesterday', items: groupedHistory.yesterday },
              { label: '2 Days Ago', items: groupedHistory.twoDaysAgo },
            ].map(
              (group) =>
                group.items.length > 0 && (
                  <div key={group.label} className="mb-4">
                    <div className="font-mono-num text-[11px] uppercase tracking-wider text-zinc-500 mb-2">
                      {group.label}
                    </div>
                    <div className="space-y-1.5">
                      {group.items.slice(0, 6).map((item, idx) => (
                        <button
                          key={`${item.trackKey}-${item.playedAt}-${idx}`}
                          type="button"
                          onClick={() => {
                            const found = tracks.find((t) => t.key === item.trackKey);
                            if (found) onPlayTrack(found, tracks);
                          }}
                          className="w-full flex items-center gap-3 p-2 rounded-xl bg-[#111114] hover:bg-[#16161B] border border-white/[0.06] text-left"
                        >
                          <img
                            src={item.cover}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm text-zinc-100 truncate">{item.title}</div>
                            <div className="text-xs text-zinc-400 truncate">{item.artist}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )
            )}
          </section>
        </div>
      )}
    </div>
  );
};
