import React, { useEffect, useState } from 'react';
import { Search, X, Bookmark, Loader2 } from 'lucide-react';
import type { VideoItem } from '../types';
import { SEED_FLIP_DECK, safeFetchApiJson } from '../services/dataProvider';

interface VideoDiscoverProps {
  query: string;
  onQueryChange: (q: string) => void;
  watchlistIds: Set<string>;
  tmdbKey: string;
  omdbKey: string;
  onSelectVideo: (video: VideoItem) => void;
  onToggleWatchlist: (video: VideoItem) => void;
}

type FilterType = 'all' | 'movie' | 'series';

export const VideoDiscover: React.FC<VideoDiscoverProps> = ({
  query,
  onQueryChange,
  watchlistIds,
  tmdbKey,
  omdbKey,
  onSelectVideo,
  onToggleWatchlist,
}) => {
  const [filter, setFilter] = useState<FilterType>('all');
  const [remoteItems, setRemoteItems] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Fetch live discovery on BOTH empty default catalog (real posters!) AND active search queries (e.g., "Dhurandhar")
  useEffect(() => {
    const trimmed = query.trim();
    let cancelled = false;
    const delay = trimmed ? 300 : 0;

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const headers: Record<string, string> = {};
        if (tmdbKey) headers['x-tmdb-key'] = tmdbKey;
        if (omdbKey) headers['x-omdb-key'] = omdbKey;
        const url = `/api/video/discover?q=${encodeURIComponent(trimmed)}&kind=${filter}`;
        const data = await safeFetchApiJson<{ items?: VideoItem[] }>(url, { headers });
        if (!cancelled) {
          setRemoteItems(Array.isArray(data?.items) ? data.items : []);
        }
      } catch {
        if (!cancelled) setRemoteItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, filter, tmdbKey, omdbKey]);

  const trimmed = query.trim().toLowerCase();
  const seedFiltered = SEED_FLIP_DECK.filter((v) => {
    if (filter !== 'all' && v.kind !== filter) return false;
    if (!trimmed) return true;
    return (
      v.title.toLowerCase().includes(trimmed) ||
      v.director.toLowerCase().includes(trimmed) ||
      v.genres.some((g) => g.toLowerCase().includes(trimmed)) ||
      v.ottIndia.some((o) => o.toLowerCase().includes(trimmed))
    );
  });

  const combined: VideoItem[] = [];
  const seen = new Set<string>();
  for (const item of [...remoteItems, ...seedFiltered]) {
    const key = `${item.title.toLowerCase()}-${item.kind}`;
    if (seen.has(key)) continue;
    if (filter !== 'all' && item.kind !== filter) continue;
    seen.add(key);
    combined.push(item);
  }

  return (
    <div className="space-y-5 pb-8">
      {/* Header — STRICTLY NO "Surprise Me" button */}
      <header className="pt-1 space-y-1">
        <h1 className="zoned-heading text-2xl sm:text-3xl text-white">Discover Cinema</h1>
        <p className="text-xs text-zinc-400">
          India OTT availability, IMDb &amp; Moctale scores, and Soundtrack Bridge matches.
        </p>
      </header>

      {/* Search & Filter (type="text" inputMode="search" prevents duplicate browser clear X) */}
      <div className="space-y-3" data-stagger-tile>
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search films, series, directors, or India OTT..."
            aria-label="Search films and series"
            className="w-full pl-10 pr-10 py-3 rounded-2xl bg-[#131317] border border-[rgba(255,255,255,0.08)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B86B89]"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Clear video search"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#1C1C22] flex items-center justify-center text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(
            [
              ['all', 'All'],
              ['movie', 'Movies'],
              ['series', 'Series'],
            ] as [FilterType, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                filter === id
                  ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                  : 'bg-[#141418] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
          {loading && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B86B89]" />
              <span>Searching...</span>
            </span>
          )}
        </div>
      </div>

      {/* Editorial Grid — straight square real poster inside matte card */}
      <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5" data-stagger-tile>
        {combined.map((item) => {
          const inWatchlist = watchlistIds.has(item.id);
          return (
            <div
              key={item.id}
              className="rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] p-3 flex flex-col justify-between hover:border-[#B86B89]/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectVideo(item)}
                className="text-left block w-full"
              >
                <div className="w-full aspect-square rounded-xl overflow-hidden bg-[#1A1A20] border border-[rgba(255,255,255,0.06)]">
                  <img
                    src={item.poster}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-[#B86B89] font-semibold">
                    IMDb {item.imdbRating || item.rating || '—'}
                  </span>
                  <span className="text-zinc-500">{item.year}</span>
                </div>
                <h3 className="text-sm font-semibold text-white truncate mt-0.5">{item.title}</h3>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {item.ottIndia?.length ? item.ottIndia.join(' • ') : item.genres.join(' • ')}
                </p>
              </button>

              <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-[rgba(255,255,255,0.05)]">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                  {item.kind === 'series' ? 'Series' : 'Movie'}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(item)}
                  aria-label={inWatchlist ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    inWatchlist
                      ? 'bg-[#6E354B]/30 border-[#B86B89]/50 text-[#F1D4DF]'
                      : 'bg-[#19191F] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {combined.length === 0 && !loading && (
        <div className="p-8 rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] text-center text-sm text-zinc-400">
          No matching titles found for “{query}”. Try another film, series, or genre.
        </div>
      )}
    </div>
  );
};
