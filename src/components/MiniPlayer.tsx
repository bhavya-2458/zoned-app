import React, { useRef, useState } from 'react';
import type { Track } from '../types';
import { HeartIcon, PauseIcon, PipIcon, PlayIcon, StarIcon } from './Icons';

interface MiniPlayerProps {
  track: Track | null;
  isPlaying: boolean;
  progressPct: number;
  duration: number;
  liked: boolean;
  wishlisted: boolean;
  dynMini: boolean;
  dynamicTint?: string | null;
  dockBottom?: boolean;
  swipeToSkip: boolean;
  lightMode?: boolean;
  onOpenNowPlaying: () => void;
  onDismiss: () => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onToggleLike: () => void;
  onLongPressHeart?: () => void;
  onToggleWishlist: () => void;
  onNext: () => void;
  onPrev: () => void;
  onTogglePip: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  track,
  isPlaying,
  progressPct,
  duration,
  liked,
  wishlisted,
  dynMini,
  dynamicTint = null,
  dockBottom = false,
  swipeToSkip,
  lightMode = false,
  onOpenNowPlaying,
  onDismiss,
  onTogglePlay,
  onSeek,
  onToggleLike,
  onLongPressHeart,
  onToggleWishlist,
  onNext,
  onPrev,
  onTogglePip,
}) => {
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const heartTimerRef = useRef<number | null>(null);
  const heartLongPressedRef = useRef(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubPct, setScrubPct] = useState<number | null>(null);

  if (!track) return null;

  const effectiveDuration = Math.max(1, duration || track.duration || 30);

  const clearHeartTimer = () => {
    if (heartTimerRef.current) {
      window.clearTimeout(heartTimerRef.current);
      heartTimerRef.current = null;
    }
  };

  const startHeartPress = () => {
    clearHeartTimer();
    heartLongPressedRef.current = false;
    if (!onLongPressHeart) return;
    heartTimerRef.current = window.setTimeout(() => {
      heartLongPressedRef.current = true;
      heartTimerRef.current = null;
      onLongPressHeart();
    }, 520);
  };

  const computeScrubPct = (clientX: number): number => {
    const el = scrubRef.current;
    if (!el) return progressPct;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return progressPct;
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  };

  const beginDrag = (x: number, y: number) => {
    if (scrubbing) return;
    dragStart.current = { x, y };
    setDragging(true);
  };

  const moveDrag = (x: number, y: number) => {
    if (scrubbing || !dragStart.current) return;
    const dx = x - dragStart.current.x;
    const dy = y - dragStart.current.y;
    if (Math.abs(dy) >= Math.abs(dx)) {
      setDragOffset({ x: 0, y: Math.max(-36, Math.min(84, dy)) });
    } else if (swipeToSkip) {
      setDragOffset({ x: Math.max(-72, Math.min(72, dx)), y: 0 });
    }
  };

  const endDrag = (x: number, y: number) => {
    if (scrubbing || !dragStart.current) return;
    const dx = x - dragStart.current.x;
    const dy = y - dragStart.current.y;
    dragStart.current = null;
    setDragging(false);
    setDragOffset({ x: 0, y: 0 });

    if (dy > 44 && Math.abs(dy) > Math.abs(dx)) {
      onDismiss();
      return;
    }
    if (dy < -42 && Math.abs(dy) > Math.abs(dx)) {
      onOpenNowPlaying();
      return;
    }
    if (swipeToSkip && Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) onNext();
      else onPrev();
    }
  };

  const fadeOpacity = dragOffset.y > 0 ? Math.max(0.35, 1 - dragOffset.y / 95) : 1;
  const shownPct = scrubPct !== null ? scrubPct : Math.min(100, Math.max(0, progressPct));

  const miniCardStyle: React.CSSProperties | undefined =
    dynMini && dynamicTint
      ? {
          backgroundColor: lightMode
            ? `color-mix(in srgb, ${dynamicTint} 16%, var(--card))`
            : `color-mix(in srgb, ${dynamicTint} 34%, var(--card))`,
          borderColor: lightMode
            ? `color-mix(in srgb, ${dynamicTint} 26%, var(--hairline))`
            : `color-mix(in srgb, ${dynamicTint} 36%, var(--hairline))`,
        }
      : {
          backgroundColor: 'color-mix(in srgb, var(--card) 96%, transparent)',
          borderColor: 'var(--hairline)',
        };

  return (
    <div
      data-testid="mini-player"
      data-docked-bottom={dockBottom ? 'true' : 'false'}
      className={`fixed left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[min(640px,calc(100%-2rem))] ${
        dockBottom ? 'bottom-3' : 'bottom-[74px]'
      } z-40 touch-none transition-[bottom] duration-200`}
      style={{
        transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
        opacity: fadeOpacity,
        transition: dragging
          ? 'none'
          : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, bottom 200ms ease',
      }}
      onTouchStart={(e) => {
        if ((e.target as HTMLElement).closest('[data-mini-scrubber="true"]')) return;
        if ((e.target as HTMLElement).closest('button')) return;
        beginDrag(e.touches[0].clientX, e.touches[0].clientY);
      }}
      onTouchMove={(e) => {
        if (scrubbing) return;
        moveDrag(e.touches[0].clientX, e.touches[0].clientY);
      }}
      onTouchEnd={(e) => {
        if (scrubbing) return;
        endDrag(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-mini-scrubber="true"]')) return;
        if (e.pointerType === 'mouse' && (e.target as HTMLElement).closest('button')) return;
        if (e.pointerType === 'mouse') beginDrag(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && dragStart.current && !scrubbing) moveDrag(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'mouse' && dragStart.current && !scrubbing) endDrag(e.clientX, e.clientY);
      }}
    >
      <div
        className={`relative rounded-2xl overflow-hidden border backdrop-blur-md ${
          lightMode ? 'shadow-sm' : ''
        }`}
        style={miniCardStyle}
      >
        <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5">
          <button
            type="button"
            onClick={onOpenNowPlaying}
            className="flex-1 min-w-0 flex items-center gap-3 text-left"
            aria-label={`Open Now Playing for ${track.title}`}
          >
            <img
              src={track.cover}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-white/[0.08] shrink-0 bg-[#09090B]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-zoned-heading text-sm text-white truncate">
                  {track.title}
                </span>
                {track.isOnlinePreview && (
                  <span className="font-mono-num text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#7B1E30] text-white z-accent-btn shrink-0">
                    30s
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onTogglePip}
            aria-label="Toggle Pop-Out Lyrics"
            title="Pop-Out Lyrics"
            className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-300 hover:text-white flex items-center justify-center"
          >
            <PipIcon size={18} />
          </button>

          {track.isOnlinePreview ? (
            <button
              type="button"
              onClick={onToggleWishlist}
              aria-label={wishlisted ? 'Remove from Wishlist' : 'Save preview to Wishlist'}
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center ${
                wishlisted ? 'text-[#C2465C]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <StarIcon filled={wishlisted} size={19} />
            </button>
          ) : (
            <button
              type="button"
              data-testid="mini-heart-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                startHeartPress();
              }}
              onPointerUp={() => clearHeartTimer()}
              onPointerLeave={() => clearHeartTimer()}
              onPointerCancel={() => clearHeartTimer()}
              onContextMenu={(e) => {
                if (onLongPressHeart) {
                  e.preventDefault();
                  clearHeartTimer();
                  onLongPressHeart();
                }
              }}
              onClick={() => {
                if (heartLongPressedRef.current) {
                  heartLongPressedRef.current = false;
                  return;
                }
                onToggleLike();
              }}
              title="Tap to Like • Hold to manage Playlists"
              aria-label={liked ? 'Unlike current track (hold for playlists)' : 'Like current track (hold for playlists)'}
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center select-none ${
                liked ? 'text-[#C2465C]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <HeartIcon filled={liked} size={19} />
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className={`min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
              lightMode
                ? 'bg-[#A8384F] text-[#FBF5F7] hover:bg-[#B5435A] z-accent-btn'
                : 'bg-white text-[#09090B] hover:bg-zinc-200 keep-dark'
            }`}
          >
            {isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
          </button>
        </div>

        {/* Interactive Scrubbable Bottom Progress Bar (tap or drag horizontally without opening Now Playing) */}
        <div
          ref={scrubRef}
          data-mini-scrubber="true"
          data-testid="mini-player-scrubber"
          role="slider"
          aria-label="Seek track progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(shownPct)}
          tabIndex={0}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragStart.current = null;
            setDragging(false);
            setScrubbing(true);
            const p = computeScrubPct(e.clientX);
            setScrubPct(p);
          }}
          onPointerMove={(e) => {
            if (!scrubbing) return;
            e.stopPropagation();
            setScrubPct(computeScrubPct(e.clientX));
          }}
          onPointerUp={(e) => {
            if (!scrubbing) return;
            e.stopPropagation();
            const p = computeScrubPct(e.clientX);
            setScrubbing(false);
            setScrubPct(null);
            onSeek((p / 100) * effectiveDuration);
          }}
          onPointerCancel={() => {
            setScrubbing(false);
            setScrubPct(null);
          }}
          className="relative h-3.5 -mt-2 flex items-end cursor-pointer touch-none select-none group"
        >
          <div className={`w-full transition-all ${scrubbing ? 'h-[5px]' : 'h-[3px] group-hover:h-[4px]'} bg-white/[0.1]`}>
            <div
              className="h-full bg-[#C2465C] relative"
              style={{ width: `${shownPct}%` }}
            >
              {scrubbing && (
                <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#C2465C]" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
