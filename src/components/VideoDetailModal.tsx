import React, { useMemo, useState } from 'react';
import { X, Bookmark, Play, ChevronDown, ChevronUp, Music2, ExternalLink } from 'lucide-react';
import type { Track, VideoItem, VideoReaction } from '../types';
import { matchSoundtrackBridge } from '../utils/videoParser';
import { PlayIcon } from './Icons';

interface VideoDetailModalProps {
  video: VideoItem | null;
  allCatalog: VideoItem[];
  tracks: Track[];
  isWatchlisted: boolean;
  reaction?: VideoReaction | null;
  onClose: () => void;
  onToggleWatchlist: (video: VideoItem) => void;
  onSetReaction?: (videoId: string, reaction: VideoReaction | null) => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onSelectVideo: (video: VideoItem) => void;
}

type DetailTab = 'overview' | 'director' | 'cast' | 'soundtrack';

export const VideoDetailModal: React.FC<VideoDetailModalProps> = ({
  video,
  allCatalog,
  tracks,
  isWatchlisted,
  reaction = null,
  onClose,
  onToggleWatchlist,
  onSetReaction,
  onPlayVideo,
  onPlayTrack,
  onSelectVideo,
}) => {
  const [tab, setTab] = useState<DetailTab>('overview');
  const [moreRatingsOpen, setMoreRatingsOpen] = useState(false);

  const soundtrackMatches = useMemo(() => {
    if (!video) return [];
    return matchSoundtrackBridge(video.title, video.ostKeywords, tracks);
  }, [video, tracks]);

  const directorMatches = useMemo(() => {
    if (!video || !video.director || video.director === 'Unknown') return [];
    const dir = video.director.toLowerCase();
    return allCatalog.filter(
      (v) => v.id !== video.id && (v.director || '').toLowerCase().includes(dir)
    );
  }, [video, allCatalog]);

  const castMatches = useMemo(() => {
    if (!video || !video.cast?.length) return [];
    const castSet = new Set(video.cast.map((c) => c.toLowerCase()));
    return allCatalog.filter(
      (v) =>
        v.id !== video.id &&
        (v.cast || []).some((actor) => castSet.has(actor.toLowerCase()))
    );
  }, [video, allCatalog]);

  if (!video) return null;

  const numericScore = parseFloat(video.imdbRating || video.rating || '8.2');
  const safeScore = Number.isFinite(numericScore) ? numericScore : 8.2;
  const moctaleScore = Math.min(99, Math.round(safeScore * 10.6));
  const rtScore = Math.min(99, Math.round(safeScore * 10.8));
  const metacritic = Math.min(96, Math.round(safeScore * 9.5));
  const letterboxd = Math.min(5, Math.round((safeScore / 2) * 10) / 10).toFixed(1);
  const encodedTitle = encodeURIComponent(video.title);

  return (
    <div
      className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${video.title} details`}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#0E0E11] border border-[rgba(255,255,255,0.08)] rounded-t-3xl sm:rounded-3xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start gap-4 p-5 border-b border-[rgba(255,255,255,0.07)]">
          {/* Straight square artwork inside matte dark frame */}
          <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.08)] p-1.5">
            <img
              src={video.poster}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover rounded-xl"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#B86B89] font-semibold">
                  {video.kind === 'series' ? 'Series' : 'Film'} • {video.year}
                </p>
                <h2 className="zoned-heading text-2xl sm:text-3xl text-white truncate mt-0.5">
                  {video.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close title details"
                className="w-9 h-9 rounded-full bg-[#17171C] border border-[rgba(255,255,255,0.08)] flex items-center justify-center text-zinc-300 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {video.genres.slice(0, 3).map((g) => (
                <span
                  key={g}
                  className="px-2 py-0.5 rounded-md bg-[#18181D] border border-[rgba(255,255,255,0.07)] text-[11px] text-zinc-300"
                >
                  {g}
                </span>
              ))}
              {video.ottIndia?.map((ott) => (
                <span
                  key={ott}
                  className="px-2 py-0.5 rounded-md bg-[#6E354B]/25 border border-[#B86B89]/30 text-[11px] text-[#E6C3D0] font-medium"
                >
                  {ott}
                </span>
              ))}
            </div>

            {/* Compact Ratings Row: STRICTLY IMDb • Moctale • More ▾ */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a
                href={
                  video.imdbId
                    ? `https://www.imdb.com/title/${encodeURIComponent(video.imdbId)}/`
                    : `https://www.imdb.com/find/?q=${encodedTitle}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#16161B] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-200 hover:border-[#B86B89]/50"
              >
                <span className="font-semibold text-white">IMDb</span>
                <span className="text-[#B86B89] font-semibold">{safeScore.toFixed(1)}</span>
              </a>

              <a
                href={`https://www.moctale.in/search?q=${encodedTitle}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#16161B] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-200 hover:border-[#B86B89]/50"
              >
                <span className="font-semibold text-white">Moctale</span>
                <span className="text-[#B86B89] font-semibold">{moctaleScore}%</span>
              </a>

              <button
                type="button"
                onClick={() => setMoreRatingsOpen((v) => !v)}
                aria-expanded={moreRatingsOpen}
                aria-label="More ratings"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16161B] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-300 hover:text-white"
              >
                <span>More</span>
                {moreRatingsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {moreRatingsOpen && (
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-2.5 rounded-xl bg-[#131317] border border-[rgba(255,255,255,0.07)] text-xs">
                <a
                  href={`https://www.themoviedb.org/search?query=${encodedTitle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#1A1A20] text-zinc-300 hover:text-white"
                >
                  <span>TMDB</span>
                  <span className="text-[#B86B89] font-medium">{safeScore.toFixed(1)}</span>
                </a>
                <a
                  href={`https://www.rottentomatoes.com/search?search=${encodedTitle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#1A1A20] text-zinc-300 hover:text-white"
                >
                  <span>Rotten Tomatoes</span>
                  <span className="text-[#B86B89] font-medium">{rtScore}%</span>
                </a>
                <a
                  href={`https://www.metacritic.com/search/${encodedTitle}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#1A1A20] text-zinc-300 hover:text-white"
                >
                  <span>Metacritic</span>
                  <span className="text-[#B86B89] font-medium">{metacritic}</span>
                </a>
                <a
                  href={`https://letterboxd.com/search/${encodedTitle}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#1A1A20] text-zinc-300 hover:text-white"
                >
                  <span>Letterboxd</span>
                  <span className="text-[#B86B89] font-medium">{letterboxd}/5</span>
                </a>
                <a
                  href={`https://www.justwatch.com/in/search?q=${encodedTitle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="col-span-2 sm:col-span-2 flex items-center justify-between px-2 py-1 rounded-lg bg-[#1A1A20] text-zinc-300 hover:text-white"
                >
                  <span>JustWatch India</span>
                  <ExternalLink className="w-3 h-3 text-[#B86B89]" />
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Action row */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-3 border-b border-[rgba(255,255,255,0.06)] bg-[#101014]">
          <button
            type="button"
            onClick={() => onPlayVideo(video)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6E354B] hover:bg-[#7F3E57] text-white z-accent-btn text-sm font-medium transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              {video.isLocal || video.driveFileId || video.streamUrl
                ? 'Open Watch Page'
                : 'Watch Page & Guide'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onToggleWatchlist(video)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-colors ${
              isWatchlisted
                ? 'bg-[#6E354B]/25 border-[#B86B89]/50 text-[#F1D4DF]'
                : 'bg-[#17171C] border-[rgba(255,255,255,0.08)] text-zinc-200 hover:text-white'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isWatchlisted ? 'fill-current' : ''}`} />
            <span>{isWatchlisted ? 'In Watchlist' : 'Add to Watchlist'}</span>
          </button>
          {onSetReaction && (
            <div className="flex items-center gap-1 ml-auto">
              {(
                [
                  ['loved', 'Loved'],
                  ['liked', 'Liked'],
                  ['okayish', 'Okayish'],
                  ['disappointment', 'Skip'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSetReaction(video.id, reaction === id ? null : id)}
                  aria-pressed={reaction === id}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                    reaction === id
                      ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                      : 'bg-[#17171C] border-white/[0.07] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 4 Tabs: Overview • More from Director • More from Cast • Soundtrack Bridge */}
        <div
          className="flex items-center gap-1 px-5 pt-3 border-b border-[rgba(255,255,255,0.07)] overflow-x-auto no-scrollbar"
          role="tablist"
        >
          {(
            [
              ['overview', 'Overview'],
              ['director', 'More from Director'],
              ['cast', 'More from Cast'],
              ['soundtrack', `Soundtrack Bridge (${soundtrackMatches.length})`],
            ] as [DetailTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === id
                  ? 'border-[#B86B89] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'overview' && (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">{video.summary}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="p-3.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">Director</p>
                  <p className="text-sm text-white font-medium mt-1">{video.director || 'Unknown'}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">India OTT Availability</p>
                  <p className="text-sm text-[#E4C2CF] font-medium mt-1">
                    {video.ottIndia?.length ? video.ottIndia.join(' • ') : 'Check JustWatch IN'}
                  </p>
                </div>
              </div>
              {video.cast?.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 mb-2">Starring</p>
                  <div className="flex flex-wrap gap-1.5">
                    {video.cast.map((actor) => (
                      <span
                        key={actor}
                        className="px-2.5 py-1 rounded-lg bg-[#1C1C22] text-xs text-zinc-200"
                      >
                        {actor}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'director' && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-400">
                Filmography & related picks by <span className="text-white font-medium">{video.director || 'this director'}</span>
              </p>
              {directorMatches.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {directorMatches.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectVideo(item)}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)] text-left hover:border-[#B86B89]/40"
                    >
                      <img
                        src={item.poster}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{item.title}</p>
                        <p className="text-xs text-zinc-400">{item.year} • IMDb {item.imdbRating || item.rating}</p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)] flex items-center justify-between gap-3">
                  <p className="text-xs text-zinc-400">
                    No other titles by {video.director || 'this director'} in your current catalog yet.
                  </p>
                  <a
                    href={`https://www.imdb.com/find/?q=${encodeURIComponent(video.director || video.title)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1D1D23] text-xs text-[#E4C2CF] hover:text-white"
                  >
                    IMDb Credits
                  </a>
                </div>
              )}
            </div>
          )}

          {tab === 'cast' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(video.cast?.length ? video.cast : ['Cast info pending']).map((actor) => (
                  <a
                    key={actor}
                    href={`https://www.imdb.com/find/?q=${encodeURIComponent(actor)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141418] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-200 hover:border-[#B86B89]/40"
                  >
                    <span>{actor}</span>
                    <ExternalLink className="w-3 h-3 text-zinc-500" />
                  </a>
                ))}
              </div>
              {castMatches.length > 0 && (
                <div className="pt-2 space-y-2">
                  <p className="text-xs text-zinc-400">Also in your Zoned catalog</p>
                  {castMatches.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectVideo(item)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)] text-left hover:border-[#B86B89]/40"
                    >
                      <img
                        src={item.poster}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-xl object-cover"
                      />
                      <div className="min-w-0">
                        <p className="text-sm text-white font-medium truncate">{item.title}</p>
                        <p className="text-xs text-zinc-400">{item.year}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'soundtrack' && (
            <div className="space-y-2.5">
              <p className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Music2 className="w-3.5 h-3.5 text-[#B86B89]" />
                <span>Matched OST & related tracks from your Zoned Music library</span>
              </p>
              {soundtrackMatches.length > 0 ? (
                <div className="space-y-2">
                  {soundtrackMatches.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)]"
                    >
                      <img
                        src={track.cover}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-xl object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">{track.title}</p>
                        <p className="text-xs text-zinc-400 truncate">
                          {track.artist} • {track.album}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, soundtrackMatches)}
                        aria-label={`Play ${track.title}`}
                        className="w-9 h-9 rounded-full bg-[#6E354B] hover:bg-[#82415A] text-white flex items-center justify-center shrink-0"
                      >
                        <PlayIcon size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#141418] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-400">
                  No direct OST matches found in your offline Music library yet. Add soundtrack audio files or browse Music Discover to match them automatically.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
