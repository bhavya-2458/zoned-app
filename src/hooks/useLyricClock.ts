import { useEffect, useRef, useState } from 'react';
import type { LyricLine } from '../types';
import { getActiveLyricIndex, getEditorialWordStates } from '../utils/lyricsEngine';

export interface LyricClockSnapshot {
  /** Precise playback time in seconds (updated only when active line or revealed word changes, or on seek/pause) */
  timeSec: number;
  activeLineIndex: number;
  revealedWordCount: number;
}

/**
 * Zero-lag `requestAnimationFrame` lyric progression hook:
 * Reads `audioRef.current.currentTime` directly on every animation frame while playing,
 * and triggers a React state update ONLY when `activeLineIndex` or `revealedWordCount`
 * actually changes (eliminating 60Hz unnecessary React re-renders while delivering sub-16ms word-pop timing).
 */
export function useLyricClock(params: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  fallbackTime: number;
  overrideTimeSec?: number | null;
  lines: LyricLine[];
  transformedLines?: string[] | null;
  offsetSec: number;
  synced: boolean;
  kineticEnabled: boolean;
  active: boolean;
}): LyricClockSnapshot {
  const {
    audioRef,
    isPlaying,
    fallbackTime,
    overrideTimeSec = null,
    lines,
    transformedLines,
    offsetSec,
    synced,
    kineticEnabled,
    active,
  } = params;

  // Dedicated mutable ref so live Fine-Tune (±0.5s) nudges take effect on the very next rAF frame
  const lyricOffsetRef = useRef<number>(offsetSec);
  lyricOffsetRef.current = offsetSec;

  const overrideTimeRef = useRef<number | null>(overrideTimeSec);
  overrideTimeRef.current = overrideTimeSec;

  const computeSnapshot = (rawTime: number, liveOffset: number): LyricClockSnapshot => {
    if (!synced || !lines.length) {
      return { timeSec: rawTime, activeLineIndex: -1, revealedWordCount: 0 };
    }
    const lineIdx = getActiveLyricIndex(lines, rawTime, liveOffset);
    if (lineIdx < 0) {
      return { timeSec: rawTime, activeLineIndex: -1, revealedWordCount: 0 };
    }
    let revealedCount = 0;
    if (kineticEnabled) {
      const line = lines[lineIdx];
      const nextTime = lines[lineIdx + 1]?.time;
      const override = transformedLines?.[lineIdx] || line.text;
      const states = getEditorialWordStates(line, nextTime, rawTime + liveOffset, override, lineIdx);
      for (let i = 0; i < states.length; i++) {
        if (states[i].revealed) revealedCount++;
      }
    }
    return { timeSec: rawTime, activeLineIndex: lineIdx, revealedWordCount: revealedCount };
  };

  const [snap, setSnap] = useState<LyricClockSnapshot>(() => {
    const initialTime =
      overrideTimeSec !== null
        ? overrideTimeSec
        : audioRef.current
        ? audioRef.current.currentTime
        : fallbackTime;
    return computeSnapshot(initialTime, offsetSec);
  });

  const lastCommittedRef = useRef<{
    lineIdx: number;
    wordCount: number;
    timeBucket: number;
    offsetSec: number;
  }>({
    lineIdx: snap.activeLineIndex,
    wordCount: snap.revealedWordCount,
    timeBucket: Math.floor(snap.timeSec * 4),
    offsetSec,
  });

  const latestRef = useRef({ lines, transformedLines, synced, kineticEnabled });
  latestRef.current = { lines, transformedLines, synced, kineticEnabled };

  // Re-evaluate immediately when lines, offset, kinetic toggle, explicit seek (fallbackTime), or scrub override changes
  useEffect(() => {
    const rawTime =
      overrideTimeSec !== null
        ? overrideTimeSec
        : audioRef.current
        ? audioRef.current.currentTime
        : fallbackTime;
    const liveOffset = lyricOffsetRef.current;
    const next = computeSnapshot(rawTime, liveOffset);
    lastCommittedRef.current = {
      lineIdx: next.activeLineIndex,
      wordCount: next.revealedWordCount,
      timeBucket: Math.floor(next.timeSec * 4),
      offsetSec: liveOffset,
    };
    setSnap(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, transformedLines, offsetSec, synced, kineticEnabled, fallbackTime, overrideTimeSec, active]);

  // Lightweight rAF loop while playing — reads audioRef.current.currentTime + lyricOffsetRef.current directly!
  useEffect(() => {
    if (!active || !isPlaying || !synced || lines.length === 0) return;

    let rafId = 0;
    const tick = () => {
      const audio = audioRef.current;
      const forcedTime = overrideTimeRef.current;
      if (forcedTime !== null || audio) {
        const t = forcedTime !== null ? forcedTime : audio!.currentTime;
        const liveOffset = lyricOffsetRef.current;
        const cfg = latestRef.current;
        if (cfg.synced && cfg.lines.length > 0) {
          const lineIdx = getActiveLyricIndex(cfg.lines, t, liveOffset);
          let wordCount = 0;
          if (lineIdx >= 0 && cfg.kineticEnabled) {
            const line = cfg.lines[lineIdx];
            const nextTime = cfg.lines[lineIdx + 1]?.time;
            const override = cfg.transformedLines?.[lineIdx] || line.text;
            const states = getEditorialWordStates(line, nextTime, t + liveOffset, override, lineIdx);
            for (let i = 0; i < states.length; i++) {
              if (states[i].revealed) wordCount++;
            }
          }

          const prev = lastCommittedRef.current;
          if (
            lineIdx !== prev.lineIdx ||
            wordCount !== prev.wordCount ||
            liveOffset !== prev.offsetSec
          ) {
            lastCommittedRef.current = {
              lineIdx,
              wordCount,
              timeBucket: Math.floor(t * 4),
              offsetSec: liveOffset,
            };
            setSnap({ timeSec: t, activeLineIndex: lineIdx, revealedWordCount: wordCount });
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, isPlaying, synced, lines.length, audioRef]);

  return snap;
}
