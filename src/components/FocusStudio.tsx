import React, { useEffect, useRef, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type { Track } from '../types';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from './Icons';
import { FocusAmbientEngine } from '../utils/audioEngine';

interface FocusStudioProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  activeLyric: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
}

type ClockFace = 'flip' | 'digital' | 'analog' | 'album';
type TimerMode = 'pomodoro' | 'stopwatch';

export const FocusStudio: React.FC<FocusStudioProps> = ({
  open,
  track,
  isPlaying,
  activeLyric,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
}) => {
  const [face, setFace] = useState<ClockFace>('flip');
  const [dimmed, setDimmed] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [timerMode, setTimerMode] = useState<TimerMode>('pomodoro');
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [ambient, setAmbient] = useState<'off' | 'brown' | 'rain'>('off');
  const ambientRef = useRef<FocusAmbientEngine | null>(null);

  useEffect(() => {
    if (!open) {
      ambientRef.current?.stop();
      setAmbient('off');
      return;
    }
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open || !timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => {
        if (timerMode === 'pomodoro') {
          if (s <= 1) {
            setTimerRunning(false);
            return 0;
          }
          return s - 1;
        }
        return s + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [open, timerRunning, timerMode]);

  useEffect(() => {
    return () => {
      ambientRef.current?.stop();
    };
  }, []);

  if (!open) return null;

  const setAmbientMode = (kind: 'off' | 'brown' | 'rain') => {
    if (!ambientRef.current) ambientRef.current = new FocusAmbientEngine();
    ambientRef.current.start(kind, 0.22);
    setAmbient(kind);
  };

  const hours12 = now.getHours() % 12 || 12;
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
  const hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;
  const minDeg = now.getMinutes() * 6;
  const secDeg = now.getSeconds() * 6;

  const tMin = String(Math.floor(timerSec / 60)).padStart(2, '0');
  const tSec = String(timerSec % 60).padStart(2, '0');

  return (
    <div
      className={`fixed inset-0 z-[80] flex flex-col justify-between p-5 transition-opacity ${
        dimmed ? 'bg-black opacity-75' : 'bg-[#09090B]'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Zoned Focus Studio"
    >
      {/* Top Bar */}
      <div className="max-w-3xl w-full mx-auto flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[38px] px-3.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center gap-1.5"
        >
          <X size={14} />
          <span>Exit Focus</span>
        </button>

        <div className="inline-flex p-1 rounded-full bg-[#141418] border border-white/[0.08]">
          {(['flip', 'digital', 'analog', 'album'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFace(f)}
              className={`px-3 py-1 rounded-full text-xs font-medium capitalize ${
                face === f ? 'bg-[#7B1E30] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setDimmed((d) => !d)}
          className={`min-h-[38px] px-3 rounded-full border text-xs font-medium ${
            dimmed
              ? 'bg-[#7B1E30] border-[#C2465C] text-white'
              : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
          }`}
        >
          OLED Dim
        </button>
      </div>

      {/* Center Clock + Timer + Ambient */}
      <div className="flex-1 flex flex-col items-center justify-center gap-6 my-4">
        {face === 'flip' && (
          <div className="flex items-center gap-3">
            <div className="w-24 sm:w-32 h-28 sm:h-36 rounded-2xl bg-[#111114] border border-white/[0.09] flex items-center justify-center relative overflow-hidden">
              <span className="font-mono-num text-5xl sm:text-6xl font-bold text-zinc-100">
                {String(hours12).padStart(2, '0')}
              </span>
              <div className="absolute inset-x-0 top-1/2 h-[1px] bg-black/70" />
            </div>
            <span className="font-mono-num text-4xl text-[#C2465C]">:</span>
            <div className="w-24 sm:w-32 h-28 sm:h-36 rounded-2xl bg-[#111114] border border-white/[0.09] flex items-center justify-center relative overflow-hidden">
              <span className="font-mono-num text-5xl sm:text-6xl font-bold text-zinc-100">
                {mins}
              </span>
              <div className="absolute inset-x-0 top-1/2 h-[1px] bg-black/70" />
            </div>
            <div className="flex flex-col justify-between h-24 font-mono-num text-xs text-zinc-400">
              <span className="text-[#C2465C] font-semibold">{ampm}</span>
              <span>{secs}</span>
            </div>
          </div>
        )}

        {face === 'digital' && (
          <div className="text-center">
            <div className="font-mono-num text-6xl sm:text-8xl font-bold text-zinc-100 tracking-tight">
              {String(hours12).padStart(2, '0')}:{mins}
            </div>
            <div className="text-xs uppercase tracking-[0.25em] text-zinc-500 mt-2">
              {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </div>
          </div>
        )}

        {face === 'analog' && (
          <svg viewBox="0 0 200 200" className="w-52 h-52">
            <circle cx="100" cy="100" r="92" fill="#111114" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="52"
              stroke="#F4F4F5"
              strokeWidth="4.5"
              strokeLinecap="round"
              transform={`rotate(${hrDeg} 100 100)`}
            />
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="32"
              stroke="#D4D4D8"
              strokeWidth="3"
              strokeLinecap="round"
              transform={`rotate(${minDeg} 100 100)`}
            />
            <line
              x1="100"
              y1="112"
              x2="100"
              y2="24"
              stroke="#C2465C"
              strokeWidth="1.8"
              strokeLinecap="round"
              transform={`rotate(${secDeg} 100 100)`}
            />
            <circle cx="100" cy="100" r="4.5" fill="#C2465C" />
          </svg>
        )}

        {face === 'album' && (
          <div className="w-56 h-56 rounded-2xl overflow-hidden border border-white/[0.1] bg-[#111114]">
            {track ? (
              <img src={track.cover} alt={track.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">
                No track playing
              </div>
            )}
          </div>
        )}

        {/* Pomodoro / Stopwatch & Offline Ambient Noise */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#111114] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                if (timerMode === 'pomodoro') {
                  setTimerMode('stopwatch');
                  setTimerSec(0);
                } else {
                  setTimerMode('pomodoro');
                  setTimerSec(25 * 60);
                }
              }}
              className="text-[11px] font-mono-num uppercase text-zinc-400 hover:text-zinc-200"
            >
              {timerMode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch'}
            </button>
            <span className="font-mono-num text-base text-white font-semibold">
              {tMin}:{tSec}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="px-3 py-1 rounded-lg bg-[#7B1E30] text-white text-xs font-semibold"
            >
              {timerRunning ? 'Pause' : 'Start'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#111114] border border-white/[0.08]">
            <Volume2 size={14} className="text-[#C2465C]" />
            {(['off', 'brown', 'rain'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAmbientMode(k)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize ${
                  ambient === k ? 'bg-[#7B1E30] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {k === 'brown' ? 'Brown Noise' : k}
              </button>
            ))}
          </div>
        </div>

        {activeLyric && (
          <p className="text-sm text-zinc-400 italic text-center max-w-md px-4">{activeLyric}</p>
        )}
      </div>

      {/* Bottom Compact Transport */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between gap-4 px-4 py-3 rounded-2xl bg-[#111114] border border-white/[0.08]">
        <div className="min-w-0 flex-1">
          <div className="font-zoned-heading text-base text-white truncate">
            {track?.title || 'Silent Focus'}
          </div>
          <div className="text-xs text-zinc-400 truncate">{track?.artist || 'Select a song anytime'}</div>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onPrev} aria-label="Previous" className="w-10 h-10 flex items-center justify-center text-zinc-300">
            <PrevIcon size={22} />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center"
          >
            {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
          </button>
          <button type="button" onClick={onNext} aria-label="Next" className="w-10 h-10 flex items-center justify-center text-zinc-300">
            <NextIcon size={22} />
          </button>
        </div>
      </div>
    </div>
  );
};
