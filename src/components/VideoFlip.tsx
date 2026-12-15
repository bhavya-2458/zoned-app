import React, { useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, RotateCcw, X as SkipIcon, Music2 } from 'lucide-react';
import type { Track, VideoItem } from '../types';
import { matchSoundtrackBridge } from '../utils/videoParser';
import { PlayIcon } from './Icons';

interface VideoFlipProps {
  deck: VideoItem[];
  skippedIds: string[];
  watchlistIds: Set<string>;
  tracks: Track[];
  onSwipeWatchlist: (video: VideoItem) => void;
  onSwipeSkip: (video: VideoItem) => void;
  onResetDeck: () => void;
  onSelectVideo: (video: VideoItem) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
}

export const VideoFlip: React.FC<VideoFlipProps> = ({
  deck,
  skippedIds,
  watchlistIds,
  tracks,
  onSwipeWatchlist,
  onSwipeSkip,
  onResetDeck,
  onSelectVideo,
  onPlayTrack,
}) => {
  const [segment, setSegment] = useState<'movie' | 'series'>('movie');
  const [expanded, setExpanded] = useState(false);
  const [dragX, setDragX] = useState(0);
  const startXRef = useRef<number | null>(null);

  const skippedSet = useMemo(() => new Set(skippedIds), [skippedIds]);

  const available = useMemo(
    () =>
      deck.filter(
        (v) => v.kind === segment && !skippedSet.has(v.id) && !watchlistIds.has(v.id)
      ),
    [deck, segment, skippedSet, watchlistIds]
  );

  const current = available[0] || null;
  const soundtrackMatches = useMemo(
    () => (current ? matchSoundtrackBridge(current.title, current.ostKeywords, tracks) : []),
    [current, tracks]
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    startXRef.current = e.clientX;
  };
  const handlePointerMove = (e: React.PointerEvent) => {
    if (startXRef.current === null) return;
    setDragX(e.clientX - startXRef.current);
  };
  const handlePointerUp = () => {
    if (startXRef.current === null || !current) {
      startXRef.current = null;
      setDragX(0);
      return;
    }
    const delta = dragX;
    startXRef.current = null;
    setDragX(0);
    if (delta > 85) {
      setExpanded(false);
      onSwipeWatchlist(current);
    } else if (delta < -85) {
      setExpanded(false);
      onSwipeSkip(current);
    }
  };

  return (
    <div className="space-y-5 pb-8 max-w-xl mx-auto">
      {/* Segmented Top Toggle: Movies | Series */}
      <header className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="zoned-heading text-2xl sm:text-3xl text-white">Flip Deck</h1>
          <p className="text-xs text-zinc-400">Swipe right to Watchlist, left to skip</p>
        </div>

        <div
          className="inline-flex p-1 rounded-2xl bg-[#131317] border border-[rgba(255,255,255,0.08)]"
          role="tablist"
          aria-label="Flip deck media type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'movie'}
            onClick={() => {
              setSegment('movie');
              setExpanded(false);
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              segment === 'movie' ? 'bg-[#6E354B] text-white z-accent-btn' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Movies
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'series'}
            onClick={() => {
              setSegment('series');
              setExpanded(false);
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              segment === 'series' ? 'bg-[#6E354B] text-white z-accent-btn' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Series
          </button>
        </div>
      </header>

      {/* Editorial Flip Card */}
      {current ? (
        <div
          data-stagger-tile
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translateX(${dragX * 0.65}px)`,
            transition: dragX === 0 ? 'transform 220ms cubic-bezier(0.22,1,0.36,1)' : 'none',
          }}
          className="rounded-3xl bg-[#121216] border border-[rgba(255,255,255,0.08)] p-5 space-y-4 select-none touch-pan-y"
        >
          {/* Straight square movie/series poster centered inside matte dark card */}
          <div className="mx-auto w-full max-w-[270px] aspect-square rounded-2xl bg-[#18181E] border border-[rgba(255,255,255,0.08)] p-2">
            <img
              src={current.poster}
              alt={current.title}
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full object-cover rounded-xl"
            />
          </div>

          <div className="space-y-1.5 text-center">
            <div className="flex items-center justify-center gap-2 text-xs text-[#B86B89] font-medium">
              <span>{current.year}</span>
              <span>•</span>
              <span>IMDb {current.imdbRating || current.rating}</span>
              {current.ottIndia?.[0] && (
                <>
                  <span>•</span>
                  <span>{current.ottIndia[0]}</span>
                </>
              )}
            </div>
            <h2 className="zoned-heading text-2xl sm:text-3xl text-white">{current.title}</h2>
            <p className="text-xs sm:text-sm text-zinc-400 line-clamp-2 max-w-md mx-auto">
              {current.summary}
            </p>
          </div>

          {/* Expandable More Drawer */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#18181E] border border-[rgba(255,255,255,0.07)] text-xs font-medium text-zinc-300 hover:text-white"
            >
              <span>{expanded ? 'Hide Details' : 'More'}</span>
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {expanded && (
              <div className="mt-3 p-4 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.07)] space-y-3 text-left">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-zinc-500">Director</p>
                    <p className="text-white font-medium mt-0.5">{current.director}</p>
                  </div>
                  <div>
                    <p className="text-zinc-500">India OTT</p>
                    <p className="text-[#E4C2CF] font-medium mt-0.5">
                      {current.ottIndia.join(' • ') || 'Check JustWatch IN'}
                    </p>
                  </div>
                </div>

                <div className="text-xs">
                  <p className="text-zinc-500 mb-1">Cast</p>
                  <p className="text-zinc-200">{current.cast.join(', ')}</p>
                </div>

                {soundtrackMatches.length > 0 && (
                  <div className="pt-2 border-t border-[rgba(255,255,255,0.06)] space-y-2">
                    <p className="text-[11px] uppercase tracking-wider text-[#B86B89] flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5" />
                      <span>Soundtrack Bridge</span>
                    </p>
                    {soundtrackMatches.slice(0, 2).map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-200 truncate">
                          {t.title} — {t.artist}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(t, soundtrackMatches)}
                          aria-label={`Play soundtrack ${t.title}`}
                          className="w-7 h-7 rounded-full bg-[#6E354B] text-white flex items-center justify-center shrink-0"
                        >
                          <PlayIcon size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onSelectVideo(current)}
                  className="w-full py-2 rounded-xl bg-[#202028] text-xs text-zinc-200 hover:text-white"
                >
                  Open Full Ratings & Filmography
                </button>
              </div>
            )}
          </div>

          {/* Swipe Action Buttons */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onSwipeSkip(current);
              }}
              className="flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#18181E] border border-[rgba(255,255,255,0.08)] text-sm font-medium text-zinc-300 hover:text-white"
            >
              <SkipIcon className="w-4 h-4" />
              <span>Skip</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onSwipeWatchlist(current);
              }}
              className="flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#6E354B] hover:bg-[#7F3E57] text-sm font-medium text-white z-accent-btn"
            >
              <Bookmark className="w-4 h-4" />
              <span>Watchlist</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded-3xl bg-[#121216] border border-[rgba(255,255,255,0.07)] text-center space-y-3">
          <p className="zoned-heading text-xl text-white">Deck Complete</p>
          <p className="text-xs text-zinc-400">
            You’ve flipped through all {segment === 'movie' ? 'movies' : 'series'} in this stack.
          </p>
          <button
            type="button"
            onClick={onResetDeck}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6E354B] text-xs font-medium text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Skipped Cards</span>
          </button>
        </div>
      )}
    </div>
  );
};
