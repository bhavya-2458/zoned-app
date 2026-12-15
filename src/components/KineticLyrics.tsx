import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { LyricLine, LyricsStyle, PipAnimationStyle, PipPreset } from '../types';
import { getEditorialWordStates } from '../utils/lyricsEngine';

export interface KineticLyricsLineProps {
  line: LyricLine;
  lineIndex?: number;
  nextLineTime?: number;
  effectiveTime: number;
  displayText: string;
  lyricsStyle: LyricsStyle;
  variant: 'player' | 'flow' | 'pip' | 'preview';
  pipAnimation?: PipAnimationStyle;
  kineticEnabled?: boolean;
  lightMode?: boolean;
}

/**
 * Exact Termux 4-Tier Mixed Typography & Tilts (when Kinetic ON):
 *  1) w-sm    (stop-words & 1-2 char words): uppercase, tracked 1px, softly dimmed rgba(255,255,255,0.80)
 *  2) w-md    (standard content words): 800 weight, pure white #FFFFFF, subtle alternating tilt ±0.6deg
 *  3) w-hero  (Hero Style A): 900 weight massive bold sans, pale rose-burgundy #FADCE3, tilted -1.5deg
 *  4) w-serif (Hero Style B): 700 weight massive italic serif, soft burgundy-rose #F2B6C4, tilted +1.2deg
 *
 * True Kinetic-OFF mode:
 *  Completely bypasses the 4-tier word renderer and renders clean, uniform plain-text
 *  (single consistent font family, uniform word size, pure white bold active text, zero hero/accent color overrides).
 */
export const KineticEditorialLine: React.FC<KineticLyricsLineProps> = ({
  line,
  lineIndex = 0,
  nextLineTime,
  effectiveTime,
  displayText,
  lyricsStyle,
  variant,
  pipAnimation = 'jump',
  kineticEnabled = true,
  lightMode = false,
}) => {
  const isKineticOn = kineticEnabled && (variant === 'pip' || lyricsStyle === 'wordpop');
  const isFlowPoster = variant === 'flow';
  const isPlayer = variant === 'player';

  // TRUE KINETIC-OFF: bypass 4-tier mixed fonts/colors/tilts completely
  if (!isKineticOn) {
    const plainColor = lightMode ? 'text-[#240A10]' : 'text-white';
    return (
      <span
        data-testid={
          variant === 'pip'
            ? 'pip-plain-line'
            : variant === 'flow'
            ? 'flow-plain-line'
            : 'plain-active-line'
        }
        data-kinetic-mode="off"
        className={`font-sans font-bold tracking-normal leading-snug break-words ${plainColor}`}
      >
        {displayText || line.text}
      </span>
    );
  }

  const states = useMemo(
    () => getEditorialWordStates(line, nextLineTime, effectiveTime, displayText, lineIndex),
    [line, lineIndex, nextLineTime, effectiveTime, displayText]
  );

  const animClass =
    variant === 'pip'
      ? pipAnimation === 'bounce'
        ? 'pip-anim-bounce'
        : pipAnimation === 'spotlight'
        ? 'pip-anim-spotlight'
        : 'pip-anim-jump'
      : '';

  const smColor = lightMode ? 'text-[#240A10]/[0.72]' : 'text-white/80';
  const mdColor = lightMode ? 'text-[#240A10]' : 'text-white';
  const heroColor = lightMode ? 'text-[#A8384F]' : 'text-[#FADCE3]';
  const serifColor = lightMode ? 'text-[#B5435A]' : 'text-[#F2B6C4]';

  const gapClass =
    variant === 'flow'
      ? 'gap-x-[0.3em] gap-y-2.5 justify-center'
      : variant === 'pip'
      ? 'gap-x-[0.32em] gap-y-1 justify-center'
      : variant === 'preview'
      ? 'gap-x-[0.3em] gap-y-1 justify-start'
      : 'gap-x-[0.26em] gap-y-1 justify-start';

  return (
    <span
      data-testid={
        variant === 'pip'
          ? 'pip-kinetic-line'
          : variant === 'flow'
          ? 'flow-poster-kinetic-line'
          : 'editorial-kinetic-line'
      }
      data-kinetic-mode="on"
      className={`inline-flex flex-wrap items-baseline max-w-full break-words ${gapClass}`}
    >
      {states.map((w, wi) => {
        const isSpotlightPip = variant === 'pip' && pipAnimation === 'spotlight';
        const visibilityClass = isSpotlightPip
          ? w.revealed
            ? `lyric-word-revealed ${animClass}`
            : 'opacity-25'
          : w.revealed
          ? `lyric-word-revealed ${animClass}`
          : 'lyric-word-hidden';

        if (w.tier === 'hero') {
          return (
            <span
              key={`${line.time}-${wi}-${w.text}`}
              data-tier="hero"
              style={{ ['--word-rest-tilt' as string]: '-1.5deg' }}
              className={`lyric-word-token font-black tracking-[-0.025em] max-w-full break-words ${heroColor} ${
                isFlowPoster
                  ? 'text-[clamp(44px,11.8vw,58px)] leading-[1.03]'
                  : isPlayer
                  ? 'text-[1.18em] leading-[1.08]'
                  : 'text-[1.3em] leading-[1.06]'
              } px-[0.04em] ${visibilityClass}`}
            >
              {w.text}
            </span>
          );
        }

        if (w.tier === 'serif') {
          return (
            <span
              key={`${line.time}-${wi}-${w.text}`}
              data-tier="serif"
              style={{ ['--word-rest-tilt' as string]: '1.2deg' }}
              className={`lyric-word-token font-termux-serif max-w-full break-words ${serifColor} ${
                isFlowPoster
                  ? 'text-[clamp(40px,10.8vw,52px)] leading-[1.03]'
                  : isPlayer
                  ? 'text-[1.14em] leading-[1.08]'
                  : 'text-[1.24em] leading-[1.06]'
              } px-[0.06em] ${visibilityClass}`}
            >
              {w.text}
            </span>
          );
        }

        if (w.tier === 'sm') {
          return (
            <span
              key={`${line.time}-${wi}-${w.text}`}
              data-tier="sm"
              style={{ ['--word-rest-tilt' as string]: '0deg' }}
              className={`lyric-word-token uppercase font-bold tracking-[1px] ${smColor} ${
                isFlowPoster
                  ? 'text-[clamp(20px,5.4vw,25px)] leading-[1.15]'
                  : isPlayer
                  ? 'text-[0.58em] leading-[1.1]'
                  : 'text-[0.62em] leading-none'
              } ${visibilityClass}`}
            >
              {w.text}
            </span>
          );
        }

        const mdTilt = wi % 2 === 0 ? '-0.6deg' : '0.6deg';
        return (
          <span
            key={`${line.time}-${wi}-${w.text}`}
            data-tier="md"
            style={{ ['--word-rest-tilt' as string]: mdTilt }}
            className={`lyric-word-token font-extrabold tracking-[-0.015em] max-w-full break-words ${mdColor} ${
              isFlowPoster
                ? 'text-[clamp(32px,8.6vw,42px)] leading-[1.08]'
                : isPlayer
                ? 'text-[1em] leading-[1.15]'
                : 'text-[1em] leading-[1.14]'
            } ${visibilityClass}`}
          >
            {w.text}
          </span>
        );
      })}
    </span>
  );
};

export interface KineticLyricsProps {
  lines: LyricLine[];
  transformedLines?: string[] | null;
  activeIndex: number;
  currentTime: number;
  offsetSec: number;
  lyricsStyle: LyricsStyle;
  synced: boolean;
  variant: 'player' | 'flow' | 'pip';
  pipAnimation?: PipAnimationStyle;
  pipPreset?: PipPreset;
  kineticEnabled?: boolean;
  lightMode?: boolean;
  /** Optional interactive line selection & A-B loop metadata (used in Full Player) */
  selectedLineIndices?: number[];
  loopA?: number | null;
  loopB?: number | null;
  abSelectMode?: 'off' | 'pickA' | 'pickB';
  onLineClick?: (line: LyricLine, idx: number, e: React.MouseEvent) => void;
  /** Optional scroll container class override */
  className?: string;
}

export const KineticLyrics: React.FC<KineticLyricsProps> = ({
  lines,
  transformedLines,
  activeIndex,
  currentTime,
  offsetSec,
  lyricsStyle,
  synced,
  variant,
  pipAnimation = 'jump',
  pipPreset = 'card',
  kineticEnabled = true,
  lightMode = false,
  selectedLineIndices,
  loopA,
  loopB,
  abSelectMode = 'off',
  onLineClick,
  className = '',
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const userScrollingRef = useRef(false);
  const recenterTimerRef = useRef<number | null>(null);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const effectiveTime = currentTime + offsetSec;

  const scrollToLine = useCallback(
    (idx: number) => {
      if (idx < 0) return;
      const container = scrollRef.current;
      const el = lineRefs.current[idx];
      if (!container || !el) return;
      const targetTop =
        el.offsetTop - container.clientHeight * (variant === 'flow' ? 0.42 : 0.4) + el.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    },
    [variant]
  );

  // Schedule 3s auto-recenter after touch/wheel scrolling ends (for Flow Kinetic-OFF static stack)
  const scheduleAutoRecenter = useCallback(() => {
    if (recenterTimerRef.current) {
      window.clearTimeout(recenterTimerRef.current);
    }
    recenterTimerRef.current = window.setTimeout(() => {
      userScrollingRef.current = false;
      recenterTimerRef.current = null;
      scrollToLine(activeIndexRef.current);
    }, 3000);
  }, [scrollToLine]);

  useEffect(() => {
    return () => {
      if (recenterTimerRef.current) {
        window.clearTimeout(recenterTimerRef.current);
      }
    };
  }, []);

  // Smoothly auto-center active line inside scroll container (Player & Static Flow stack)
  useEffect(() => {
    if (variant === 'pip') return;
    if (variant === 'flow' && kineticEnabled && lyricsStyle === 'wordpop') return;
    if (activeIndex < 0) return;
    if (userScrollingRef.current) return;
    scrollToLine(activeIndex);
  }, [activeIndex, variant, kineticEnabled, lyricsStyle, scrollToLine]);

  // --- VARIANT: FLOATING PIP ---
  if (variant === 'pip') {
    const safeIdx = activeIndex >= 0 ? activeIndex : lines.length > 0 ? 0 : -1;
    const activeLine = safeIdx >= 0 ? lines[safeIdx] : null;
    const nextLine = safeIdx >= 0 && safeIdx + 1 < lines.length ? lines[safeIdx + 1] : null;
    const activeText =
      (safeIdx >= 0 && transformedLines?.[safeIdx]) || activeLine?.text || 'No synced lyrics';
    const nextText = (safeIdx >= 0 && transformedLines?.[safeIdx + 1]) || nextLine?.text || '';

    const activeSizeClass =
      pipPreset === 'compact'
        ? 'text-[17px] leading-[1.22]'
        : pipPreset === 'vertical'
        ? 'text-[24px] leading-[1.26]'
        : pipPreset === 'square'
        ? 'text-[23px] leading-[1.24]'
        : 'text-[21px] leading-[1.22]';

    // When Kinetic is ON in PiP: render ONLY the active kinetic line (hide next lyric line below)
    // When Kinetic is OFF in PiP: render uniform plain active text + muted next context line
    const showNextLine = !kineticEnabled && Boolean(nextText) && pipPreset !== 'compact';

    return (
      <div
        data-testid="kinetic-lyrics-pip"
        data-pip-kinetic={kineticEnabled ? 'on' : 'off'}
        className={`flex flex-col items-center justify-center text-center px-3.5 py-3 select-none ${className}`}
      >
        <div className={`w-full ${activeSizeClass}`}>
          {activeLine ? (
            kineticEnabled ? (
              <KineticEditorialLine
                line={activeLine}
                lineIndex={safeIdx}
                nextLineTime={nextLine?.time}
                effectiveTime={effectiveTime}
                displayText={activeText}
                lyricsStyle="wordpop"
                variant="pip"
                pipAnimation={pipAnimation}
                kineticEnabled={synced && activeIndex >= 0}
                lightMode={lightMode}
              />
            ) : (
              <span
                data-testid="pip-plain-line"
                data-kinetic-mode="off"
                className={`font-sans font-bold tracking-normal leading-snug ${
                  lightMode ? 'text-[#181416]' : 'text-white'
                }`}
              >
                {activeText}
              </span>
            )
          ) : (
            <span className={lightMode ? 'text-[#5A4D52] text-sm' : 'text-zinc-400 text-sm'}>
              {activeText}
            </span>
          )}
        </div>
        {showNextLine && (
          <p
            data-testid="pip-next-context-line"
            className={`mt-2 font-sans text-[13px] font-medium leading-snug line-clamp-1 max-w-full ${
              lightMode ? 'text-[#5A4D52]/75' : 'text-white/45'
            }`}
          >
            {nextText}
          </p>
        )}
      </div>
    );
  }

  // --- VARIANT: FLOW (KINETIC ON) — STRICTLY SINGLE ACTIVE LINE DEAD-CENTER POSTER STAGE ---
  if (variant === 'flow' && kineticEnabled && lyricsStyle === 'wordpop') {
    const safeIdx = activeIndex >= 0 ? activeIndex : lines.length > 0 ? 0 : -1;
    const activeLine = safeIdx >= 0 ? lines[safeIdx] : null;
    const nextLine = safeIdx >= 0 && safeIdx + 1 < lines.length ? lines[safeIdx + 1] : null;
    const displayText =
      (safeIdx >= 0 && transformedLines?.[safeIdx]) || activeLine?.text || '';
    const originalSubText =
      safeIdx >= 0 &&
      transformedLines?.[safeIdx] &&
      activeLine?.text &&
      transformedLines[safeIdx] !== activeLine.text
        ? activeLine.text
        : null;

    return (
      <div
        data-testid="flow-kinetic-lyrics"
        data-flow-mode="single-line-poster"
        className={`flex-1 min-h-0 w-full flex flex-col items-center justify-center text-center px-7 sm:px-14 select-none ${className}`}
      >
        {activeLine ? (
          <div
            key={`${activeLine.time}-${safeIdx}-${displayText.slice(0, 12)}`}
            className="w-full max-w-[92%] mx-auto flex flex-col items-center justify-center"
          >
            <KineticEditorialLine
              line={activeLine}
              lineIndex={safeIdx}
              nextLineTime={nextLine?.time}
              effectiveTime={effectiveTime}
              displayText={displayText}
              lyricsStyle="wordpop"
              variant="flow"
              kineticEnabled={synced && activeIndex >= 0}
              lightMode={lightMode}
            />
            {originalSubText && (
              <div
                data-testid="flow-original-script-pill"
                className={`mt-4 px-3.5 py-1 rounded-full border text-xs font-medium max-w-[90%] truncate ${
                  lightMode
                    ? 'bg-white/70 border-[#7B1E30]/20 text-[#240A10]/[0.78]'
                    : 'bg-black/50 border-white/[0.12] text-white/75'
                }`}
              >
                {originalSubText}
              </div>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  // --- VARIANT: FLOW (KINETIC OFF) — UNIFORM CENTERED STATIC MULTI-LINE STACK + 3s TOUCH AUTO-RECENTER ---
  if (variant === 'flow') {
    return (
      <div
        ref={scrollRef}
        data-testid="flow-kinetic-lyrics"
        data-flow-mode="static-stack"
        data-kinetic-mode="off"
        onTouchStart={(e) => {
          e.stopPropagation();
          userScrollingRef.current = true;
          if (recenterTimerRef.current) {
            window.clearTimeout(recenterTimerRef.current);
            recenterTimerRef.current = null;
          }
        }}
        onTouchMove={(e) => {
          e.stopPropagation();
          userScrollingRef.current = true;
        }}
        onTouchEnd={() => {
          scheduleAutoRecenter();
        }}
        onTouchCancel={() => {
          scheduleAutoRecenter();
        }}
        onWheel={() => {
          userScrollingRef.current = true;
          scheduleAutoRecenter();
        }}
        className={`relative overflow-y-auto no-scrollbar space-y-3.5 py-12 px-6 sm:px-12 text-center font-sans ${className}`}
      >
        {lines.map((line, idx) => {
          const displayText = transformedLines?.[idx] || line.text;
          const isActive = synced && idx === activeIndex;
          const isPast = synced && activeIndex >= 0 && idx < activeIndex;
          return (
            <button
              key={`${line.time}-${idx}`}
              ref={(el) => {
                lineRefs.current[idx] = el;
              }}
              type="button"
              data-active={isActive ? 'true' : 'false'}
              data-line-index={idx}
              onClick={(e) => {
                userScrollingRef.current = false;
                onLineClick?.(line, idx, e);
              }}
              className={`block w-full text-center font-sans rounded-xl px-2 py-1 transition-all ${
                isActive
                  ? `text-[22px] sm:text-[24px] font-bold leading-snug ${
                      lightMode ? 'text-[#240A10]' : 'text-white'
                    }`
                  : isPast
                  ? `text-[16px] font-medium leading-relaxed ${
                      lightMode ? 'text-[#240A10]/[0.45]' : 'text-white/35'
                    }`
                  : `text-[16px] font-medium leading-relaxed ${
                      lightMode
                        ? 'text-[#240A10]/[0.45] hover:text-[#240A10]'
                        : 'text-white/50 hover:text-white/80'
                    }`
              }`}
            >
              <span>{displayText}</span>
              {transformedLines?.[idx] && transformedLines[idx] !== line.text && isActive && (
                <span
                  className={`block mt-1 text-xs font-normal ${
                    lightMode ? 'text-[#240A10]/[0.72]' : 'text-white/60'
                  }`}
                >
                  {line.text}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // --- VARIANT: FULL PLAYER MAXIMIZED SCROLLABLE LIST ---
  const isPlayerKineticOn = kineticEnabled && lyricsStyle === 'wordpop';

  return (
    <div
      ref={scrollRef}
      data-testid="player-kinetic-lyrics"
      data-kinetic-mode={isPlayerKineticOn ? 'on' : 'off'}
      className={`relative overflow-y-auto no-scrollbar space-y-4 py-8 ${className}`}
    >
      {lines.map((line, idx) => {
        const displayText = transformedLines?.[idx] || line.text;
        const isActive = synced && idx === activeIndex;
        const isSelected = Boolean(selectedLineIndices?.includes(idx));
        const inLoop =
          loopA !== null &&
          loopA !== undefined &&
          loopB !== null &&
          loopB !== undefined &&
          line.time >= loopA - 0.05 &&
          line.time < loopB - 0.05;

        return (
          <button
            key={`${line.time}-${idx}`}
            ref={(el) => {
              lineRefs.current[idx] = el;
            }}
            type="button"
            data-active={isActive ? 'true' : 'false'}
            data-line-index={idx}
            onClick={(e) => onLineClick?.(line, idx, e)}
            className={`lyric-line-row block w-full text-left rounded-xl px-3 py-1.5 transition-all ${
              isSelected
                ? 'bg-[#7B1E30]/30 ring-1 ring-[#C2465C]'
                : inLoop
                ? 'bg-[#7B1E30]/18 border-l-2 border-[#C2465C]'
                : abSelectMode !== 'off'
                ? 'hover:bg-white/[0.06]'
                : ''
            } ${
              isActive
                ? isPlayerKineticOn
                  ? 'text-[clamp(28px,7.2vw,34px)] leading-[1.16] font-bold opacity-100 break-words max-w-full'
                  : `font-sans text-[21px] sm:text-[23px] leading-[1.32] font-bold break-words ${
                      lightMode ? 'text-[#240A10]' : 'text-white'
                    }`
                : `font-sans text-[16px] leading-[1.48] font-medium ${
                    lightMode
                      ? 'text-[#240A10]/[0.45] hover:text-[#240A10]'
                      : 'text-white/[0.36] hover:text-white/75'
                  }`
            }`}
          >
            {isActive && isPlayerKineticOn ? (
              <KineticEditorialLine
                line={line}
                lineIndex={idx}
                nextLineTime={lines[idx + 1]?.time}
                effectiveTime={effectiveTime}
                displayText={displayText}
                lyricsStyle={lyricsStyle}
                variant="player"
                kineticEnabled={kineticEnabled}
                lightMode={lightMode}
              />
            ) : (
              <span>{displayText}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};
