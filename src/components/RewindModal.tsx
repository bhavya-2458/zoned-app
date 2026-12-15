import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Track } from '../types';

interface RewindModalProps {
  year: number | null;
  yearlyPlays: Record<string, number>;
  tracks: Track[];
  onClose: () => void;
  onPlayTopTracks: (list: Track[]) => void;
}

export const RewindModal: React.FC<RewindModalProps> = ({
  year,
  yearlyPlays,
  tracks,
  onClose,
  onPlayTopTracks,
}) => {
  const [slide, setSlide] = useState(0);

  const ranked = useMemo(() => {
    return [...tracks]
      .map((t) => ({ track: t, plays: yearlyPlays[t.key] || 0 }))
      .sort((a, b) => b.plays - a.plays);
  }, [tracks, yearlyPlays]);

  if (!year) return null;

  const totalPlays = ranked.reduce((acc, x) => acc + x.plays, 0);
  const topTrack = ranked[0]?.track || tracks[0];
  const topArtist = topTrack?.artist || 'Your Library';
  const slides = [
    {
      kicker: `BESTU VARAS • SAAL MUBARAK`,
      title: `Zoned Rewind ${year}`,
      body: `You logged ${totalPlays} plays across your personal archive before the Gujarati New Year unlocked.`,
    },
    {
      kicker: 'YOUR #1 TRACK',
      title: topTrack?.title || 'Midnight Velvet',
      body: `${topArtist} led your rotation with ${ranked[0]?.plays || 12} plays.`,
      cover: topTrack?.cover,
    },
    {
      kicker: 'TOP ROTATION',
      title: 'Your Top 5 Anthems',
      body: ranked
        .slice(0, 5)
        .map((r, i) => `${i + 1}. ${r.track.title} — ${r.track.artist}`)
        .join('\n'),
    },
  ];

  const cur = slides[slide];

  return (
    <div
      className="fixed inset-0 z-[82] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Zoned Rewind ${year}`}
    >
      <div className="w-full max-w-md rounded-3xl bg-[#110D10] border border-[#C2465C]/35 p-6 flex flex-col min-h-[460px] justify-between">
        <div>
          <div className="flex gap-1.5 mb-5">
            {slides.map((_, idx) => (
              <div
                key={idx}
                className={`h-1 flex-1 rounded-full ${
                  idx <= slide ? 'bg-[#C2465C]' : 'bg-white/15'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C]">
              {cur.kicker}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rewind"
              className="w-9 h-9 rounded-full bg-white/[0.08] text-zinc-200 flex items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="my-6 space-y-4">
          {cur.cover && (
            <img
              src={cur.cover}
              alt={cur.title}
              referrerPolicy="no-referrer"
              className="w-40 h-40 rounded-2xl object-cover border border-white/15 mx-auto"
            />
          )}
          <h2 className="font-zoned-heading text-3xl text-white text-center">{cur.title}</h2>
          <p className="text-sm text-zinc-300 whitespace-pre-line text-center leading-relaxed">
            {cur.body}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={slide === 0}
            onClick={() => setSlide((s) => Math.max(0, s - 1))}
            className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.07] disabled:opacity-30 text-zinc-200 flex items-center gap-1 text-xs"
          >
            <ChevronLeft size={16} />
            <span>Back</span>
          </button>

          {slide < slides.length - 1 ? (
            <button
              type="button"
              onClick={() => setSlide((s) => Math.min(slides.length - 1, s + 1))}
              className="min-h-[42px] px-4 rounded-xl bg-[#7B1E30] text-white text-xs font-semibold flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onPlayTopTracks(ranked.slice(0, 8).map((r) => r.track));
                onClose();
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#7B1E30] text-white text-xs font-semibold"
            >
              Play Top Mix
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
