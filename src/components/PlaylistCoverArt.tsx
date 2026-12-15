import React, { useEffect, useState } from 'react';
import type {
  PlaylistCoverConfig,
  PlaylistCoverTemplateId,
  PlaylistCoverTheme,
} from '../types';
import {
  PLAYLIST_COVER_TEMPLATES,
  assignUniqueCoverTemplates,
  formatCoverTitleLines,
  getCoverPalette,
  getCoverPlateUrl,
  getDefaultCoverTemplate,
  resolvePlaylistCoverConfig,
  type CoverPalette,
} from '../utils/playlistCoverAllocation';

export {
  PLAYLIST_COVER_TEMPLATES,
  assignUniqueCoverTemplates,
  formatCoverTitleLines,
  getCoverPalette,
  getCoverPlateUrl,
  getDefaultCoverTemplate,
  resolvePlaylistCoverConfig,
};

const SERIF_FONT = "'Cinzel', 'Cormorant Garamond', Georgia, serif";

/* -------------------------------------------------------------------------- */
/* Cached Offscreen <canvas> Luminance-to-Alpha Plate Tinting Pipeline        */
/* -------------------------------------------------------------------------- */
const PLATE_RENDER_SIZE = 512;
const tintedPlateCache = new Map<string, string>();
const tintedPlateInFlight = new Map<string, Promise<string | null>>();

export function clearCoverPlateCache(): void {
  tintedPlateCache.clear();
  tintedPlateInFlight.clear();
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [182, 103, 115];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function loadTintedPlateDataUrl(
  templateId: PlaylistCoverTemplateId,
  lineColor: string
): Promise<string | null> {
  const cacheKey = `${templateId}:${lineColor.toLowerCase()}`;
  const cached = tintedPlateCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = tintedPlateInFlight.get(cacheKey);
  if (existing) return existing;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  const plateUrl = getCoverPlateUrl(templateId);
  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = PLATE_RENDER_SIZE;
        canvas.height = PLATE_RENDER_SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }

        ctx.clearRect(0, 0, PLATE_RENDER_SIZE, PLATE_RENDER_SIZE);
        ctx.drawImage(img, 0, 0, PLATE_RENDER_SIZE, PLATE_RENDER_SIZE);
        const imageData = ctx.getImageData(0, 0, PLATE_RENDER_SIZE, PLATE_RENDER_SIZE);
        const data = imageData.data;

        const [tr, tg, tb] = parseHexColor(lineColor);
        const markCutX = Math.floor(PLATE_RENDER_SIZE * 0.88);
        const markCutY = Math.floor(PLATE_RENDER_SIZE * 0.88);

        for (let y = 0; y < PLATE_RENDER_SIZE; y++) {
          const inBottomBand = y > markCutY;
          const rowOffset = y * PLATE_RENDER_SIZE;
          for (let x = 0; x < PLATE_RENDER_SIZE; x++) {
            const idx = (rowOffset + x) * 4;
            // Cleanly erase tiny bottom-right corner mark
            if (inBottomBand && x > markCutX) {
              data[idx + 3] = 0;
              continue;
            }

            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            // Bright artwork strokes on #000000 black background
            const lum = r > g ? (r > b ? r : b) : g > b ? g : b;
            if (lum <= 10) {
              data[idx + 3] = 0;
            } else {
              const norm = Math.min(1, (lum - 10) / 145);
              const alpha = Math.round(Math.pow(norm, 0.85) * 255);
              data[idx] = tr;
              data[idx + 1] = tg;
              data[idx + 2] = tb;
              data[idx + 3] = alpha;
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        // Release temporary canvas memory immediately
        canvas.width = 0;
        canvas.height = 0;
        tintedPlateCache.set(cacheKey, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      resolve(null);
    };

    img.src = plateUrl;
  }).finally(() => {
    tintedPlateInFlight.delete(cacheKey);
  });

  tintedPlateInFlight.set(cacheKey, promise);
  return promise;
}

function useTintedCoverPlate(
  templateId: PlaylistCoverTemplateId,
  lineColor: string,
  disabled: boolean
): string | null {
  const cacheKey = `${templateId}:${lineColor.toLowerCase()}`;
  const [plateDataUrl, setPlateDataUrl] = useState<string | null>(() =>
    disabled ? null : tintedPlateCache.get(cacheKey) ?? null
  );

  useEffect(() => {
    if (disabled) {
      setPlateDataUrl(null);
      return;
    }
    const immediate = tintedPlateCache.get(cacheKey);
    if (immediate) {
      setPlateDataUrl(immediate);
      return;
    }
    let cancelled = false;
    loadTintedPlateDataUrl(templateId, lineColor).then((url) => {
      if (!cancelled) {
        setPlateDataUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [templateId, lineColor, cacheKey, disabled]);

  return plateDataUrl;
}

/* -------------------------------------------------------------------------- */
/* Per-Character Proportional Glyph Layout & Horizontal Auto-Fit Engine       */
/* -------------------------------------------------------------------------- */

export interface FittedTitleLayout {
  lines: string[];
  fontSize: number;
  lineHeightPx: number;
}

const MIN_COVER_FONT_PX = 16;
const LINE_HEIGHT_RATIO = 1.12;

function normalizeCoverTitle(title: string): string {
  const clean = String(title || 'ZONED')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  return clean || 'ZONED';
}

/**
 * Proportional character-width advance weight for uppercase Cinzel (weight 500)
 * so hand-placed glyphs have natural editorial kerning instead of monospace spacing.
 */
function charAdvanceWeight(ch: string): number {
  if (ch === ' ') return 0.42;
  if ("IJ1|!':.,;".includes(ch)) return 0.42;
  if ('LTFEPZS7-/'.includes(ch)) return 0.72;
  if ('MW'.includes(ch)) return 1.12;
  if ('OQGDCHU&'.includes(ch)) return 0.92;
  return 0.8;
}

interface GlyphTrackLayout {
  chars: string[];
  centerOffsets: number[]; // offset from string midpoint in unit-fontSize space
  totalUnits: number;
}

function buildGlyphTrack(
  text: string,
  trackingEm: number,
  sizeMultipliers?: number[]
): GlyphTrackLayout {
  const chars = Array.from(text);
  const centerOffsets: number[] = [];
  let cursor = 0;

  for (let i = 0; i < chars.length; i++) {
    const mult = sizeMultipliers ? sizeMultipliers[i] : 1;
    const adv = charAdvanceWeight(chars[i]) * mult;
    centerOffsets.push(cursor + adv / 2);
    cursor += adv + (i < chars.length - 1 ? trackingEm : 0);
  }

  const half = cursor / 2;
  for (let i = 0; i < centerOffsets.length; i++) {
    centerOffsets[i] -= half;
  }

  return { chars, centerOffsets, totalUnits: Math.max(0.1, cursor) };
}

/**
 * Computes auto-scaled fontSize from `heroSize` down toward `minSize` (and further
 * only for extreme 20+ character strings) so 100% of characters fit inside `maxSpan`
 * with zero clipping.
 */
function solveScaledFontSize(
  totalUnits: number,
  heroSize: number,
  minSize: number,
  maxSpan: number
): number {
  const fit = Math.floor((maxSpan / Math.max(0.1, totalUnits)) * 10) / 10;
  return Math.max(minSize, Math.min(heroSize, fit));
}

/* ---- Arc-Length Table Sample Point (Used by Echoes Lower Pocket) ---- */
interface CurveSample {
  s: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

function sampleArcTableAt(samples: CurveSample[], targetS: number): CurveSample {
  if (samples.length === 0) return { s: 0, x: 200, y: 200, tx: 1, ty: 0 };
  if (targetS <= samples[0].s) return samples[0];
  const last = samples[samples.length - 1];
  if (targetS >= last.s) return last;

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= targetS) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(1e-6, b.s - a.s);
  const f = (targetS - a.s) / span;
  return {
    s: targetS,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: a.tx + (b.tx - a.tx) * f,
    ty: a.ty + (b.ty - a.ty) * f,
  };
}

/* ---- Ellipse Arc-Length Sampler (Used by Echoes Lower Pocket) ---- */
function buildEllipseArcTable(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  maxHalfRad: number,
  steps = 60
): { samples: CurveSample[]; totalLen: number } {
  const samples: CurveSample[] = [];
  const tStart = Math.PI / 2 + maxHalfRad;
  const tEnd = Math.PI / 2 - maxHalfRad;
  let acc = 0;
  let prevX = 0;
  let prevY = 0;

  for (let i = 0; i <= steps; i++) {
    const t = tStart + ((tEnd - tStart) * i) / steps;
    const x = cx + rx * Math.cos(t);
    const y = cy + ry * Math.sin(t);
    // True left-to-right ellipse tangent (dt < 0)
    const tx = rx * Math.sin(t);
    const ty = -ry * Math.cos(t);
    if (i > 0) {
      acc += Math.hypot(x - prevX, y - prevY);
    }
    samples.push({ s: acc, x, y, tx, ty });
    prevX = x;
    prevY = y;
  }

  return { samples, totalLen: acc };
}

/* ---- Horizontal Fit Helpers (Used by Untouched Lattice / Frequency / Tempo) ---- */
function computeHeroFontSize(charCount: number, heroSize: number): number {
  const scale =
    charCount <= 6
      ? 1.0
      : charCount <= 9
      ? 0.88
      : charCount <= 13
      ? 0.74
      : charCount <= 18
      ? 0.6
      : 0.5;
  return Math.round(heroSize * scale);
}

function cinzelGlyphAdvance(ch: string): number {
  if (ch === ' ') return 0.3;
  if ("IJL1|!':.,;".includes(ch)) return 0.38;
  if ('FPTESZ7-/'.includes(ch)) return 0.6;
  if ('WMQOGD&CHU…'.includes(ch)) return 0.82;
  return 0.68;
}

function estimateCinzelUnitWidth(text: string, letterSpacingEm: number): number {
  if (!text) return 0;
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    sum += cinzelGlyphAdvance(text[i]);
  }
  const tracking = Math.max(0, text.length - 1) * letterSpacingEm;
  return sum + tracking;
}

function splitBalancedTwoLines(normalized: string, letterSpacingEm: number): string[] {
  const words = normalized.split(' ').filter(Boolean);
  if (words.length < 2) return [normalized];

  let bestSplit = 1;
  let bestMaxWidth = Number.POSITIVE_INFINITY;

  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    const worst = Math.max(
      estimateCinzelUnitWidth(l1, letterSpacingEm),
      estimateCinzelUnitWidth(l2, letterSpacingEm)
    );
    if (worst < bestMaxWidth) {
      bestMaxWidth = worst;
      bestSplit = i;
    }
  }

  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

function clampFontToSpan(
  lines: string[],
  desiredFontSize: number,
  maxSpanWidth: number,
  letterSpacingEm: number
): number {
  const longestUnit = Math.max(
    0.1,
    ...lines.map((l) => estimateCinzelUnitWidth(l, letterSpacingEm))
  );
  const maxFit = Math.floor(maxSpanWidth / longestUnit);
  return Math.max(MIN_COVER_FONT_PX, Math.min(desiredFontSize, maxFit));
}

function trimLineIfOverflow(
  line: string,
  maxSpanWidth: number,
  fontSize: number,
  letterSpacingEm: number
): string {
  if (estimateCinzelUnitWidth(line, letterSpacingEm) * fontSize <= maxSpanWidth) return line;
  let cut = line.length - 1;
  while (cut > 2) {
    const candidate = `${line.slice(0, cut).trimEnd()}…`;
    if (estimateCinzelUnitWidth(candidate, letterSpacingEm) * fontSize <= maxSpanWidth) {
      return candidate;
    }
    cut -= 1;
  }
  return `${line.slice(0, 2)}…`;
}

/**
 * Fits a horizontal cover title using the hero formula, wrapping to 2 balanced lines
 * cleanly above `wrapCharThreshold` when multi-word (used by Lattice, Frequency, Tempo).
 */
export function fitTitleLines(
  title: string,
  maxWidth: number,
  maxHeight: number,
  heroSize: number,
  letterSpacingEm: number,
  maxLines: 1 | 2,
  wrapCharThreshold = 14
): FittedTitleLayout {
  const clean = normalizeCoverTitle(title);
  const words = clean.split(' ').filter(Boolean);

  const shouldWrap = maxLines === 2 && words.length >= 2 && clean.length > wrapCharThreshold;
  const lines = shouldWrap ? splitBalancedTwoLines(clean, letterSpacingEm) : [clean];

  const desired = shouldWrap
    ? Math.min(
        computeHeroFontSize(Math.max(...lines.map((l) => l.length)), Math.round(heroSize * 0.66)),
        Math.floor(maxHeight / (2 * LINE_HEIGHT_RATIO))
      )
    : computeHeroFontSize(clean.length, heroSize);

  const fontSize = clampFontToSpan(lines, desired, maxWidth, letterSpacingEm);
  const clampedLines = lines.map((l) =>
    trimLineIfOverflow(l, maxWidth, fontSize, letterSpacingEm)
  );

  return {
    lines: clampedLines,
    fontSize,
    lineHeightPx: Math.round(fontSize * LINE_HEIGHT_RATIO),
  };
}

export interface PlaylistCoverArtProps {
  title: string;
  templateId?: PlaylistCoverTemplateId;
  seedKey?: string;
  theme?: PlaylistCoverTheme;
  lightMode?: boolean;
  compact?: boolean;
  customImage?: string | null;
  config?: PlaylistCoverConfig;
  className?: string;
}

/**
 * Hybrid 10-plate editorial matte cover art for playlists, folders, and mixes.
 * Renders luminance-tinted transparent artwork plates from `/covers/{id}.png`
 * over adaptive Dark/Light matte palettes with per-character geometric Cinzel serif typography,
 * gracefully falling back to procedural vector geometry if a PNG fails to load.
 */
export const PlaylistCoverArt: React.FC<PlaylistCoverArtProps> = ({
  title,
  templateId,
  seedKey,
  theme,
  lightMode = false,
  compact = false,
  customImage,
  config,
  className = '',
}) => {
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [autoCompact, setAutoCompact] = useState(false);

  useEffect(() => {
    if (compact || customImage) return;
    const el = svgRef.current;
    if (!el || typeof window === 'undefined') return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setAutoCompact(w < 72);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact, customImage]);

  const resolvedCustomImage =
    customImage !== undefined ? customImage : config?.customImage ?? null;

  const resolvedTheme: PlaylistCoverTheme =
    theme || config?.theme || 'burgundy';
  const resolvedTemplate: PlaylistCoverTemplateId =
    templateId || config?.templateId || getDefaultCoverTemplate(seedKey || title);

  const pal = getCoverPalette(resolvedTheme, lightMode);
  const plateDataUrl = useTintedCoverPlate(
    resolvedTemplate,
    pal.strokePrimary,
    Boolean(resolvedCustomImage)
  );

  if (resolvedCustomImage) {
    return (
      <img
        src={resolvedCustomImage}
        alt={title}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-cover block ${className}`}
      />
    );
  }

  const hideText = compact || autoCompact;
  const cleanTitle = normalizeCoverTitle(title);
  const hasPlate = Boolean(plateDataUrl);

  // Vinyl renders at 100% natural position (orbital-gap layout); Tempo nudged up -4% (16px) & scale 0.93
  const plateTransform =
    resolvedTemplate === 'tempo'
      ? 'translate(200 184) scale(0.93) translate(-200 -200)'
      : undefined;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 400 400"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      data-cover-template={resolvedTemplate}
      data-cover-theme={resolvedTheme}
      data-cover-mode={lightMode ? 'light' : 'dark'}
      data-cover-engine={hasPlate ? 'plate' : 'vector'}
      data-cover-compact={hideText ? 'true' : 'false'}
      className={`w-full h-full block select-none ${className}`}
    >
      {/* Flat matte borderless canvas — zero frames, zero borders, zero gloss */}
      <rect width="400" height="400" fill={pal.bg} />

      {/* Luminance-tinted PNG artwork plate when loaded */}
      {plateDataUrl && (
        <image
          href={plateDataUrl}
          x="0"
          y="0"
          width="400"
          height="400"
          transform={plateTransform}
          preserveAspectRatio="xMidYMid slice"
        />
      )}

      {resolvedTemplate === 'ripples' && (
        <RipplesTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'lattice' && (
        <LatticeTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'wave' && (
        <WaveTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'ramp' && (
        <RampTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'vinyl' && (
        <VinylTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'echoes' && (
        <EchoesTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'frequency' && (
        <FrequencyTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'phase' && (
        <PhaseTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'tempo' && (
        <TempoTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
      {resolvedTemplate === 'isometric' && (
        <IsometricTemplate pal={pal} title={cleanTitle} showVector={!hasPlate} hideText={hideText} />
      )}
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/* 1. RIPPLES (Ref: GUJARATI) — True Concentric Circle (cx=200, cy=166, R=148)*/
/* -------------------------------------------------------------------------- */
const RIPPLE_RINGS: ReadonlyArray<{ r: number; dash: string; rot: number; op: number; w: number }> = [
  { r: 19, dash: '18 14 26 16', rot: 22, op: 0.72, w: 1.45 },
  { r: 32, dash: '34 15 24 18 28 14', rot: -15, op: 0.76, w: 1.4 },
  { r: 46, dash: '48 16 32 14 40 20', rot: 40, op: 0.72, w: 1.35 },
  { r: 60, dash: '62 18 44 16 52 22', rot: -32, op: 0.68, w: 1.3 },
  { r: 74, dash: '70 22 48 18 58 24', rot: 14, op: 0.62, w: 1.25 },
  { r: 88, dash: '82 26 52 22 64 26', rot: -48, op: 0.54, w: 1.2 },
  { r: 102, dash: '68 30 46 28 54 32', rot: 28, op: 0.44, w: 1.1 },
  { r: 114, dash: '52 38 36 34 44 40', rot: -12, op: 0.34, w: 1.0 },
];

const RipplesTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const cx = 200;
  const cy = 166;
  const R = 148;
  const maxHalfRad = 0.84;
  const maxArcLen = 2 * R * maxHalfRad;

  const trackingEm = title.length <= 10 ? 0.06 : 0.04;
  const track = buildGlyphTrack(title, trackingEm);
  const fontSize = solveScaledFontSize(track.totalUnits, 48, 20, maxArcLen);
  const actualArcWidth = Math.min(maxArcLen, track.totalUnits * fontSize);
  const halfSpan = Math.min(maxHalfRad, actualArcWidth / 2 / R);

  return (
    <g>
      {showVector && (
        <g transform={`translate(${cx}, ${cy})`} fill="none" strokeLinecap="round">
          {RIPPLE_RINGS.map((ring, idx) => (
            <circle
              key={idx}
              cx="0"
              cy="0"
              r={ring.r}
              stroke={idx % 2 === 0 ? pal.strokePrimary : pal.strokeSecondary}
              strokeOpacity={ring.op}
              strokeWidth={ring.w}
              strokeDasharray={ring.dash}
              transform={`rotate(${ring.rot})`}
            />
          ))}
        </g>
      )}
      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1] left-to-right
          const theta = Math.PI / 2 - norm * halfSpan;
          const x = cx + R * Math.cos(theta);
          const y = cy + R * Math.sin(theta);
          const rotDeg = (theta * 180) / Math.PI - 90;
          return (
            <text
              key={idx}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`rotate(${rotDeg} ${x} ${y})`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fontSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. LATTICE (Ref: HINDI) — Horizontal layout UNTOUCHED                      */
/* -------------------------------------------------------------------------- */
const LATTICE_STEPS: ReadonlyArray<[number, number]> = [
  [52, 0],
  [82, 0],
  [82, 16],
  [98, 16],
  [98, 36],
  [114, 36],
  [114, 18],
  [132, 18],
  [132, 62],
  [150, 62],
  [150, 26],
  [168, 26],
  [168, 48],
  [184, 48],
  [184, 86],
  [216, 86],
  [216, 48],
  [232, 48],
  [232, 26],
  [250, 26],
  [250, 62],
  [268, 62],
  [268, 18],
  [286, 18],
  [286, 36],
  [302, 36],
  [302, 16],
  [318, 16],
  [318, 0],
  [348, 0],
];

const LATTICE_INNER_TICKS: ReadonlyArray<[number, number]> = [
  [92, 6], [104, 12], [116, 8], [126, 16], [138, 24], [148, 14], [160, 18],
  [172, 22], [184, 30], [192, 36], [200, 42], [208, 36], [216, 30], [228, 22],
  [240, 18], [252, 14], [262, 24], [274, 16], [284, 8], [296, 12], [308, 6],
];

const LatticeTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const cy = 152;
  const upperPath = LATTICE_STEPS.map(([x, h], i) => `${i === 0 ? 'M' : 'L'} ${x} ${cy - h}`).join(' ');
  const lowerPath = LATTICE_STEPS.map(([x, h], i) => `${i === 0 ? 'M' : 'L'} ${x} ${cy + h}`).join(' ');

  const innerUpper = LATTICE_STEPS.slice(2, -2)
    .map(([x, h], i) => `${i === 0 ? 'M' : 'L'} ${x} ${cy - Math.round(h * 0.56)}`)
    .join(' ');
  const innerLower = LATTICE_STEPS.slice(2, -2)
    .map(([x, h], i) => `${i === 0 ? 'M' : 'L'} ${x} ${cy + Math.round(h * 0.56)}`)
    .join(' ');

  const letterSpacingEm = 0.06;
  const fitted = fitTitleLines(title, 336, 62, 58, letterSpacingEm, 2, 12);
  const isTwoLine = fitted.lines.length > 1;

  return (
    <g>
      {showVector && (
        <>
          <line
            x1="44"
            y1={cy}
            x2="356"
            y2={cy}
            stroke={pal.strokeSecondary}
            strokeOpacity="0.45"
            strokeWidth="1.1"
          />
          <path d={upperPath} fill="none" stroke={pal.strokePrimary} strokeOpacity="0.78" strokeWidth="1.5" />
          <path d={lowerPath} fill="none" stroke={pal.strokePrimary} strokeOpacity="0.78" strokeWidth="1.5" />
          <path d={innerUpper} fill="none" stroke={pal.strokeSecondary} strokeOpacity="0.52" strokeWidth="1.1" />
          <path d={innerLower} fill="none" stroke={pal.strokeSecondary} strokeOpacity="0.52" strokeWidth="1.1" />
          <g stroke={pal.strokePrimary} strokeOpacity="0.55" strokeWidth="1.1" strokeLinecap="round">
            {LATTICE_INNER_TICKS.map(([x, h], i) => (
              <line key={i} x1={x} y1={cy - h} x2={x} y2={cy + h} />
            ))}
          </g>
        </>
      )}

      {!hideText &&
        (isTwoLine ? (
          <text
            x="200"
            y="278"
            textAnchor="middle"
            fill={pal.text}
            stroke="none"
            fontFamily={SERIF_FONT}
            fontSize={fitted.fontSize}
            fontWeight={500}
            letterSpacing={`${letterSpacingEm}em`}
          >
            <tspan x="200" y="278">{fitted.lines[0]}</tspan>
            <tspan x="200" y="310">{fitted.lines[1]}</tspan>
          </text>
        ) : (
          <text
            x="200"
            y="302"
            textAnchor="middle"
            fill={pal.text}
            stroke="none"
            fontFamily={SERIF_FONT}
            fontSize={fitted.fontSize}
            fontWeight={500}
            letterSpacing={`${letterSpacingEm}em`}
          >
            {fitted.lines[0]}
          </text>
        ))}

      {showVector && (
        <g transform="translate(0, 342)" stroke={pal.strokePrimary} strokeOpacity="0.58" strokeWidth="1.1" strokeLinecap="round">
          <line x1="112" y1="0" x2="288" y2="0" strokeOpacity="0.38" />
          {[
            [128, 3], [136, 6], [144, 4], [152, 9], [160, 5], [168, 12],
            [176, 7], [184, 14], [192, 9], [200, 16], [208, 9], [216, 14],
            [224, 7], [232, 12], [240, 5], [248, 9], [256, 4], [264, 6], [272, 3],
          ].map(([x, h], idx) => (
            <line key={idx} x1={x} y1={-h} x2={x} y2={h} />
          ))}
        </g>
      )}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. WAVE (Ref: ASIAN) — Letters Seated Directly ON the Lowest Wave Ribbon   */
/* -------------------------------------------------------------------------- */
function waveY(x: number): number {
  return 216 + 26 * Math.cos(((x - 255) * Math.PI) / 110);
}

function waveSlope(x: number): number {
  return -26 * (Math.PI / 110) * Math.sin(((x - 255) * Math.PI) / 110);
}

const WaveTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const isShort = title.length <= 6;
  const xCenter = isShort ? 204 : 200;
  const maxWidth = 256; // keeps all glyphs strictly inside x ∈ [72, 328]
  const trackingEm = title.length <= 8 ? 0.08 : 0.05;

  const track = buildGlyphTrack(title, trackingEm);
  const fontSize = solveScaledFontSize(track.totalUnits, 48, 30, maxWidth);
  const naturalW = track.totalUnits * fontSize;
  const sx = naturalW > maxWidth ? Math.max(0.68, maxWidth / naturalW) : 1;
  const actualSpan = Math.min(maxWidth, naturalW * sx);

  return (
    <g>
      {showVector && (
        <g fill="none" strokeLinecap="round">
          <path
            d="M -10 198 C 58 228, 98 156, 152 166 C 204 176, 212 222, 260 206 C 306 190, 336 132, 410 144"
            stroke={pal.strokeSecondary}
            strokeOpacity="0.40"
            strokeWidth="1.2"
          />
          <path
            d="M -10 186 C 52 216, 102 142, 156 164 C 206 184, 218 214, 264 196 C 312 178, 344 150, 410 170"
            stroke={pal.strokePrimary}
            strokeOpacity="0.82"
            strokeWidth="1.65"
          />
          <path
            d="M -10 218 C 56 244, 104 174, 160 186 C 210 196, 224 234, 274 218 C 322 202, 354 182, 410 208"
            stroke={pal.strokeSecondary}
            strokeOpacity="0.34"
            strokeWidth="1.1"
          />
          <path
            d="M -10 192 C 58 220, 108 152, 162 170 C 212 186, 224 218, 270 202 C 318 184, 348 160, 410 180"
            stroke={pal.strokePrimary}
            strokeOpacity="0.46"
            strokeWidth="1.05"
          />
        </g>
      )}

      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1]
          const x = Math.max(72, Math.min(328, xCenter + norm * (actualSpan / 2)));
          const y = waveY(x);
          const rotDeg = ((Math.atan(waveSlope(x)) * 180) / Math.PI) * 0.6;
          return (
            <text
              key={idx}
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`translate(${x}, ${y}) rotate(${rotDeg}) scale(${sx}, 1)`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fontSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. RAMP (Ref: ENGLISH) — Bold Full-Height Upright Tapered Letters          */
/* -------------------------------------------------------------------------- */
function rampY(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  return 242 - 102 * (0.5 - 0.5 * Math.cos(Math.PI * clamped));
}

const RampTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const chars = Array.from(title);
  const count = chars.length;
  const mults = chars.map((_, idx) => {
    if (idx === 0) return 1.5;
    const frac = count > 1 ? idx / (count - 1) : 0;
    return 1.1 - 0.32 * frac;
  });
  // Tight 0.90 advance on the hero initial so the 2nd letter hugs closely with zero gap
  const advMults = mults.map((m, idx) => (idx === 0 ? m * 0.9 : m));

  const trackingEm = count <= 10 ? 0.03 : 0.02;
  const track = buildGlyphTrack(title, trackingEm, advMults);
  const baseSize = count <= 9 ? 46 : count <= 14 ? 40 : 36;
  const maxWidth = 274; // spans boldly inside x ∈ [58, 334] without clipping right grid edge
  const naturalTotalW = track.totalUnits * baseSize;
  const sx = Math.max(0.5, Math.min(1, maxWidth / naturalTotalW));
  const actualSpan = Math.min(maxWidth, naturalTotalW * sx);
  const xCenter = 196;

  const gridCols = [56, 86, 116, 146, 176, 206, 236, 266, 296, 326, 354];
  const gridRows = [110, 134, 158, 182, 206, 230, 254, 274];
  const tickXs: number[] = [];
  for (let x = 56; x <= 354; x += 14) tickXs.push(x);

  return (
    <g>
      {showVector && (
        <>
          <g stroke={pal.strokeSecondary} strokeOpacity="0.24" strokeWidth="0.95">
            {gridCols.map((x) => (
              <line key={`vc-${x}`} x1={x} y1="102" x2={x} y2="282" />
            ))}
            {gridRows.map((y) => (
              <line key={`hr-${y}`} x1="56" y1={y} x2="354" y2={y} />
            ))}
          </g>
          <g stroke={pal.strokePrimary} strokeOpacity="0.22" strokeWidth="0.8">
            {[221, 251, 281, 311, 340].map((x) => (
              <line key={`dv-${x}`} x1={x} y1="168" x2={x} y2="282" />
            ))}
            {[194, 218, 242, 264].map((y) => (
              <line key={`dh-${y}`} x1="176" y1={y} x2="354" y2={y} />
            ))}
          </g>
          <line
            x1="0"
            y1="210"
            x2="400"
            y2="210"
            stroke={pal.strokePrimary}
            strokeOpacity="0.58"
            strokeWidth="1.2"
          />
          <path
            d="M 56 266 C 166 266, 238 228, 354 156"
            fill="none"
            stroke={pal.strokePrimary}
            strokeOpacity="0.72"
            strokeWidth="1.5"
          />
          <g stroke={pal.strokePrimary} strokeOpacity="0.6" strokeWidth="1.15">
            <line x1="56" y1="284" x2="354" y2="284" />
            {tickXs.map((x, idx) => (
              <line
                key={x}
                x1={x}
                y1={idx % 4 === 0 ? 278 : 280}
                x2={x}
                y2={idx % 4 === 0 ? 290 : 288}
              />
            ))}
          </g>
        </>
      )}

      {/* Strictly upright (rotate = 0°) bold full-height characters climbing the rising S-curve */}
      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1]
          const x = Math.max(58, Math.min(334, xCenter + norm * (actualSpan / 2)));
          const u = (x - 52) / 296;
          const y = idx === 0 ? rampY(u) + 7 : rampY(u) - 5;
          const glyphSize = Math.round(baseSize * mults[idx] * 10) / 10;
          return (
            <text
              key={idx}
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`translate(${x}, ${y}) scale(${sx}, 1)`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={glyphSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. VINYL — Name Seated Directly Inside the Outer Orbital Ring Gap          */
/* -------------------------------------------------------------------------- */
const VinylTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const cx = 200;
  const cy = 188;
  const rOrbit = 146;
  const thetaMid = 1.867; // 107° center of bottom orbital gap (155°..59°)
  const maxHalfRad = 0.78; // ±44.7° (keeps all glyphs safely inside 151.7°..62.3°)
  const maxArcLen = 2 * maxHalfRad * rOrbit;

  const trackingEm = title.length <= 10 ? 0.06 : 0.04;
  const track = buildGlyphTrack(title, trackingEm);
  const fontSize = solveScaledFontSize(track.totalUnits, 36, 17, maxArcLen);
  const rBase = rOrbit + fontSize * 0.355;
  const actualArcWidth = Math.min(maxArcLen, track.totalUnits * fontSize);
  const halfSpan = Math.min(maxHalfRad, actualArcWidth / 2 / rOrbit);

  const grooveRadii = [52, 60, 68, 76, 84, 92, 100, 108, 116];

  return (
    <g>
      {showVector && (
        <g transform="translate(200, 188)" fill="none">
          {grooveRadii.map((r, idx) => (
            <circle
              key={r}
              cx="0"
              cy="0"
              r={r}
              stroke={idx % 2 === 0 ? pal.strokePrimary : pal.strokeSecondary}
              strokeOpacity={0.3 + (idx % 3) * 0.12}
              strokeWidth="1.05"
            />
          ))}
          <circle cx="0" cy="0" r="36" stroke={pal.strokePrimary} strokeOpacity="0.72" strokeWidth="1.35" />
          <circle cx="0" cy="0" r="7" stroke={pal.strokePrimary} strokeOpacity="0.82" strokeWidth="1.35" />
          <path
            d="M -142 33 A 146 146 0 0 1 -6 -146"
            stroke={pal.strokePrimary}
            strokeOpacity="0.55"
            strokeWidth="1.6"
            strokeDasharray="2 7.5"
            strokeLinecap="round"
          />
          <path
            d="M 0 -146 A 146 146 0 0 1 99 107"
            stroke={pal.strokePrimary}
            strokeOpacity="0.82"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M 104 -102 C 148 -40, 144 52, 99 107"
            stroke={pal.strokePrimary}
            strokeOpacity="0.62"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <line
            x1="104"
            y1="-102"
            x2="66"
            y2="82"
            stroke={pal.strokeSecondary}
            strokeOpacity="0.42"
            strokeWidth="1.0"
          />
          <circle cx="104" cy="-102" r="4.5" fill={pal.strokePrimary} fillOpacity="0.9" />
          <circle cx="99" cy="107" r="6" fill={pal.strokePrimary} fillOpacity="0.88" />
        </g>
      )}

      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1] left-to-right
          const theta = thetaMid - norm * halfSpan;
          const x = cx + rBase * Math.cos(theta);
          const y = cy + rBase * Math.sin(theta);
          const rotDeg = (theta * 180) / Math.PI - 90;
          return (
            <text
              key={idx}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`rotate(${rotDeg} ${x} ${y})`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fontSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. ECHOES (Ref: ECHOES) — Concentric Ellipse (cx=200, cy=198, Rx=225, Ry=128)*/
/* -------------------------------------------------------------------------- */
const ECHOES_ARC_TABLE = buildEllipseArcTable(200, 198, 225, 128, 0.45, 60);

const EchoesTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const maxArcLen = ECHOES_ARC_TABLE.totalLen;
  const trackingEm = title.length <= 9 ? 0.06 : 0.03;
  const track = buildGlyphTrack(title, trackingEm);
  const fontSize = solveScaledFontSize(track.totalUnits, 42, 21, maxArcLen);
  const actualSpan = Math.min(maxArcLen, track.totalUnits * fontSize);
  const midS = maxArcLen / 2;

  return (
    <g>
      {showVector && (
        <>
          <g transform="translate(200, 198)" fill="none">
            <ellipse cx="0" cy="0" rx="44" ry="20" stroke={pal.strokePrimary} strokeOpacity="0.72" strokeWidth="1.3" />
            <ellipse cx="0" cy="0" rx="66" ry="32" stroke={pal.strokePrimary} strokeOpacity="0.68" strokeWidth="1.4" strokeDasharray="2.2 5.5" strokeLinecap="round" />
            <ellipse cx="0" cy="0" rx="90" ry="46" stroke={pal.strokePrimary} strokeOpacity="0.64" strokeWidth="1.25" />
            <ellipse cx="0" cy="0" rx="116" ry="62" stroke={pal.strokeSecondary} strokeOpacity="0.52" strokeWidth="1.1" />
            <ellipse cx="0" cy="0" rx="146" ry="82" stroke={pal.strokePrimary} strokeOpacity="0.72" strokeWidth="1.45" strokeDasharray="2.2 6.5" strokeLinecap="round" />
            <ellipse cx="0" cy="0" rx="176" ry="102" stroke={pal.strokePrimary} strokeOpacity="0.58" strokeWidth="1.2" />
            <ellipse cx="0" cy="0" rx="208" ry="124" stroke={pal.strokeSecondary} strokeOpacity="0.46" strokeWidth="1.1" />
            <ellipse cx="0" cy="0" rx="242" ry="152" stroke={pal.strokePrimary} strokeOpacity="0.65" strokeWidth="1.5" strokeDasharray="2.2 7" strokeLinecap="round" />
            <circle cx="-102" cy="-76" r="3" fill={pal.strokePrimary} fillOpacity="0.88" />
            <circle cx="-88" cy="-84" r="2.2" fill={pal.strokePrimary} fillOpacity="0.72" />
            <circle cx="102" cy="-76" r="3" fill={pal.strokePrimary} fillOpacity="0.88" />
            <circle cx="88" cy="-84" r="2.2" fill={pal.strokePrimary} fillOpacity="0.72" />
            <circle cx="-110" cy="126" r="2.4" fill={pal.strokePrimary} fillOpacity="0.72" />
            <circle cx="110" cy="126" r="2.4" fill={pal.strokePrimary} fillOpacity="0.72" />
          </g>
          <ellipse cx="200" cy="322" rx="108" ry="28" fill={pal.bg} />
        </>
      )}

      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1]
          const s = midS + norm * (actualSpan / 2);
          const pt = sampleArcTableAt(ECHOES_ARC_TABLE.samples, s);
          const rotDeg = (Math.atan2(pt.ty, pt.tx) * 180) / Math.PI;
          return (
            <text
              key={idx}
              x={pt.x}
              y={pt.y}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`rotate(${rotDeg} ${pt.x} ${pt.y})`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fontSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. FREQUENCY (Ref: FREQUENCY) — Horizontal layout UNTOUCHED                */
/* -------------------------------------------------------------------------- */
const FREQUENCY_STEMS: ReadonlyArray<{ x: number; up: number; down: number; dotTop?: boolean; dotBot?: boolean }> = [
  { x: 52, up: 8, down: 8 },
  { x: 66, up: 24, down: 20, dotTop: true },
  { x: 78, up: 14, down: 34, dotBot: true },
  { x: 90, up: 46, down: 42, dotTop: true },
  { x: 102, up: 28, down: 18 },
  { x: 114, up: 16, down: 30, dotBot: true },
  { x: 128, up: 10, down: 12 },
  { x: 140, up: 42, down: 48, dotBot: true },
  { x: 152, up: 66, down: 58, dotTop: true },
  { x: 164, up: 86, down: 84, dotTop: true, dotBot: true },
  { x: 176, up: 36, down: 46 },
  { x: 188, up: 62, down: 52, dotTop: true },
  { x: 200, up: 24, down: 26 },
  { x: 212, up: 44, down: 38 },
  { x: 224, up: 32, down: 42, dotBot: true },
  { x: 236, up: 48, down: 40 },
  { x: 248, up: 68, down: 62, dotTop: true, dotBot: true },
  { x: 260, up: 54, down: 44 },
  { x: 274, up: 22, down: 24 },
  { x: 286, up: 38, down: 34, dotTop: true },
  { x: 298, up: 52, down: 46, dotBot: true },
  { x: 310, up: 28, down: 26 },
  { x: 322, up: 40, down: 36, dotTop: true },
  { x: 334, up: 16, down: 18 },
  { x: 346, up: 8, down: 8 },
];

const FrequencyTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const cy = 192;
  const letterSpacingEm = 0.09;
  const fitted = fitTitleLines(title, 336, 62, 48, letterSpacingEm, 2, 14);
  const isTwoLine = fitted.lines.length > 1;

  return (
    <g>
      {showVector && (
        <>
          <line
            x1="0"
            y1={cy}
            x2="400"
            y2={cy}
            stroke={pal.strokePrimary}
            strokeOpacity="0.68"
            strokeWidth="1.25"
          />
          {FREQUENCY_STEMS.map((stem, idx) => (
            <g key={idx}>
              <line
                x1={stem.x}
                y1={cy - stem.up}
                x2={stem.x}
                y2={cy + stem.down}
                stroke={idx % 2 === 0 ? pal.strokePrimary : pal.strokeSecondary}
                strokeOpacity={0.55 + (idx % 3) * 0.12}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              {stem.dotTop && (
                <circle cx={stem.x} cy={cy - stem.up} r="2.7" fill={pal.strokePrimary} fillOpacity="0.9" />
              )}
              {stem.dotBot && (
                <circle cx={stem.x} cy={cy + stem.down} r="2.7" fill={pal.strokePrimary} fillOpacity="0.9" />
              )}
            </g>
          ))}
        </>
      )}

      {!hideText &&
        (isTwoLine ? (
          <text
            x="200"
            y="322"
            textAnchor="middle"
            fill={pal.text}
            stroke="none"
            fontFamily={SERIF_FONT}
            fontSize={fitted.fontSize}
            fontWeight={500}
            letterSpacing={`${letterSpacingEm}em`}
          >
            <tspan x="200" y="322">{fitted.lines[0]}</tspan>
            <tspan x="200" y="352">{fitted.lines[1]}</tspan>
          </text>
        ) : (
          <text
            x="200"
            y="338"
            textAnchor="middle"
            fill={pal.text}
            stroke="none"
            fontFamily={SERIF_FONT}
            fontSize={fitted.fontSize}
            fontWeight={500}
            letterSpacing={`${letterSpacingEm}em`}
          >
            {fitted.lines[0]}
          </text>
        ))}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. PHASE (Ref: PHASE) — True "~" Tilde Sine Wave Across Center Pinch       */
/* -------------------------------------------------------------------------- */
function phaseY(x: number): number {
  return 222 + 24 * Math.sin(((x - 200) * Math.PI) / 96);
}

function phaseSlope(x: number): number {
  return 24 * (Math.PI / 96) * Math.cos(((x - 200) * Math.PI) / 96);
}

const PhaseTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const maxWidth = 264; // keeps all glyphs strictly inside x ∈ [66, 334]
  const trackingEm = title.length <= 7 ? 0.16 : title.length <= 11 ? 0.08 : 0.04;
  const track = buildGlyphTrack(title, trackingEm);
  const fontSize = solveScaledFontSize(track.totalUnits, 46, 30, maxWidth);
  const naturalW = track.totalUnits * fontSize;
  const sx = Math.max(0.62, Math.min(1, maxWidth / naturalW));
  const actualSpan = Math.min(maxWidth, naturalW * sx);

  const strands = showVector
    ? Array.from({ length: 14 }, (_, i) => {
        const t = i / 13;
        const leftY = 82 + t * 210;
        const ctrl1Y = 38 + t * 260;
        const midY = 168 + (t - 0.5) * 40;
        const ctrl2Y = 292 - t * 235;
        const rightY = 290 - t * 210;
        const op = 0.28 + Math.sin(t * Math.PI) * 0.44;
        return {
          d: `M -12 ${leftY} C 92 ${ctrl1Y}, 148 ${midY}, 200 ${midY} C 254 ${midY}, 308 ${ctrl2Y}, 412 ${rightY}`,
          op,
          stroke: i % 2 === 0 ? pal.strokePrimary : pal.strokeSecondary,
        };
      })
    : [];

  return (
    <g>
      {showVector && (
        <g fill="none">
          {strands.map((s, idx) => (
            <path
              key={idx}
              d={s.d}
              stroke={s.stroke}
              strokeOpacity={s.op}
              strokeWidth="1.15"
            />
          ))}
        </g>
      )}

      {!hideText &&
        track.chars.map((ch, idx) => {
          if (ch === ' ') return null;
          const norm = track.centerOffsets[idx] / (track.totalUnits / 2); // [-1, +1]
          const x = Math.max(66, Math.min(334, 200 + norm * (actualSpan / 2)));
          const y = phaseY(x);
          const rotDeg = ((Math.atan(phaseSlope(x)) * 180) / Math.PI) * 0.58;
          return (
            <text
              key={idx}
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              transform={`translate(${x}, ${y}) rotate(${rotDeg}) scale(${sx}, 1)`}
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fontSize}
              fontWeight={500}
            >
              {ch}
            </text>
          );
        })}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 9. TEMPO (Ref: TEMPO) — Horizontal layout UNTOUCHED                        */
/* -------------------------------------------------------------------------- */
const TempoTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const letterSpacingEm = title.length <= 9 ? 0.24 : title.length <= 14 ? 0.14 : 0.08;
  const fitted = fitTitleLines(title, 336, 62, 48, letterSpacingEm, 2, 18);
  const isTwoLine = fitted.lines.length > 1;

  const dotCoords: ReadonlyArray<[number, number, number]> = [
    [128, 72, 2.5], [218, 72, 2.5], [278, 72, 2.5],
    [164, 90, 2.2], [202, 90, 2.5], [298, 90, 2.5],
    [54, 114, 2.2], [116, 114, 2.8], [262, 114, 2.2],
    [146, 134, 2.6], [184, 134, 2.2], [240, 134, 2.6], [326, 134, 2.5],
    [76, 158, 2.4], [198, 158, 2.4], [284, 158, 2.4], [344, 158, 2.2],
    [54, 184, 2.5], [128, 184, 2.5], [164, 184, 2.2], [238, 184, 2.5], [312, 184, 2.5],
    [94, 208, 2.4], [146, 208, 2.2], [218, 208, 2.6], [278, 208, 2.2],
    [54, 232, 2.4], [116, 232, 2.6], [198, 232, 2.4], [262, 232, 2.6], [336, 232, 2.4],
  ];

  const segments: ReadonlyArray<[number, number, number]> = [
    [54, 96, 98], [134, 188, 98], [226, 276, 98], [306, 344, 98],
    [76, 110, 146], [192, 228, 146], [288, 322, 146],
    [54, 112, 170], [140, 212, 170], [238, 304, 170], [316, 346, 170],
    [62, 104, 218], [160, 198, 218], [244, 286, 218], [302, 344, 218],
  ];

  const ticks: ReadonlyArray<[number, number]> = [
    [54, 98], [96, 98], [134, 98], [188, 98], [226, 98], [276, 98], [306, 98], [344, 98],
    [54, 170], [82, 170], [112, 170], [140, 170], [176, 170], [212, 170], [238, 170], [270, 170], [304, 170], [346, 170],
    [90, 246], [122, 246], [238, 246], [272, 246],
  ];

  const headerDotCount = Math.min(7, Math.max(4, fitted.lines[0].length));
  const dotSpan = Math.min(204, headerDotCount * 32);

  return (
    <g>
      {showVector && (
        <g transform="translate(200 184) scale(0.93) translate(-200 -200)">
          <g stroke={pal.strokeSecondary} strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round">
            {segments.map(([x1, x2, y], idx) => (
              <line key={idx} x1={x1} y1={y} x2={x2} y2={y} strokeDasharray={idx % 3 === 0 ? '4 4' : undefined} />
            ))}
            <line x1="90" y1="246" x2="122" y2="246" />
            <line x1="238" y1="246" x2="272" y2="246" />
          </g>
          <g stroke={pal.strokePrimary} strokeOpacity="0.62" strokeWidth="1.2">
            {ticks.map(([x, y], idx) => (
              <line key={idx} x1={x} y1={y - 5} x2={x} y2={y + 5} />
            ))}
          </g>
          <g fill={pal.strokePrimary} fillOpacity="0.86">
            {dotCoords.map(([x, y, r], idx) => (
              <circle key={idx} cx={x} cy={y} r={r} />
            ))}
          </g>
        </g>
      )}

      {!hideText && (
        <>
          <g fill={pal.strokePrimary} fillOpacity="0.85">
            {Array.from({ length: headerDotCount }, (_, i) => {
              const x =
                headerDotCount === 1
                  ? 200
                  : 200 - dotSpan / 2 + (i * dotSpan) / (headerDotCount - 1);
              return <circle key={i} cx={x} cy={296} r="2" />;
            })}
          </g>

          {isTwoLine ? (
            <text
              x="200"
              y="328"
              textAnchor="middle"
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fitted.fontSize}
              fontWeight={500}
              letterSpacing={`${letterSpacingEm}em`}
            >
              <tspan x="200" y="328">{fitted.lines[0]}</tspan>
              <tspan x="200" y="358">{fitted.lines[1]}</tspan>
            </text>
          ) : (
            <text
              x="200"
              y="344"
              textAnchor="middle"
              fill={pal.text}
              stroke="none"
              fontFamily={SERIF_FONT}
              fontSize={fitted.fontSize}
              fontWeight={500}
              letterSpacing={`${letterSpacingEm}em`}
            >
              {fitted.lines[0]}
            </text>
          )}
        </>
      )}
    </g>
  );
};

/* -------------------------------------------------------------------------- */
/* 10. ISOMETRIC (Ref: ACOUSTIC) — Full-Height Channel Fill at Exact -28.1°   */
/* -------------------------------------------------------------------------- */
const IsometricTemplate: React.FC<{
  pal: CoverPalette;
  title: string;
  showVector: boolean;
  hideText: boolean;
}> = ({ pal, title, showVector, hideText }) => {
  const trackingEm = 0.06;
  const maxChannelW = 248;
  const track = buildGlyphTrack(title, trackingEm);

  let fontSize = title.length <= 12 ? 52 : 46;
  const naturalW = track.totalUnits * fontSize * 1.06;
  let sx = Math.min(1, maxChannelW / naturalW);

  if (sx < 0.48) {
    sx = 0.48;
    const needed = Math.floor((maxChannelW / (track.totalUnits * 1.06 * 0.48)) * 10) / 10;
    // Keep bold >= 42px vertical cap-height for normal multi-word titles; step down smoothly only for extreme 24+ char names
    fontSize = title.length >= 24 ? Math.max(28, Math.min(fontSize, needed)) : Math.max(42, Math.min(fontSize, needed));
  }

  return (
    <g>
      {showVector && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polygon
            points="200,56 326,128 326,272 200,344 74,272 74,128"
            stroke={pal.strokePrimary}
            strokeOpacity="0.78"
            strokeWidth="1.5"
          />
          <polygon
            points="200,82 304,142 304,258 200,318 96,258 96,142"
            stroke={pal.strokeSecondary}
            strokeOpacity="0.45"
            strokeWidth="1.05"
          />
          <line x1="200" y1="56" x2="200" y2="344" stroke={pal.strokePrimary} strokeOpacity="0.58" strokeWidth="1.2" />
          <line x1="74" y1="128" x2="326" y2="272" stroke={pal.strokeSecondary} strokeOpacity="0.42" strokeWidth="1.05" />
          <line x1="326" y1="128" x2="74" y2="272" stroke={pal.strokeSecondary} strokeOpacity="0.42" strokeWidth="1.05" />
          <line x1="48" y1="112" x2="200" y2="200" stroke={pal.strokeSecondary} strokeOpacity="0.34" strokeWidth="1" />
          <line x1="352" y1="112" x2="200" y2="200" stroke={pal.strokeSecondary} strokeOpacity="0.34" strokeWidth="1" />
          <line x1="118" y1="74" x2="118" y2="210" stroke={pal.strokeSecondary} strokeOpacity="0.34" strokeWidth="1" />
          <line x1="282" y1="74" x2="282" y2="278" stroke={pal.strokeSecondary} strokeOpacity="0.34" strokeWidth="1" />
          <polyline points="118,104 160,128 160,168" stroke={pal.strokePrimary} strokeOpacity="0.5" strokeWidth="1.1" />
          <polyline points="200,98 292,150 292,188" stroke={pal.strokePrimary} strokeOpacity="0.46" strokeWidth="1.05" />
          <polyline points="200,300 282,254 282,222" stroke={pal.strokePrimary} strokeOpacity="0.52" strokeWidth="1.1" />
          <polyline points="132,272 200,310 268,272" stroke={pal.strokeSecondary} strokeOpacity="0.44" strokeWidth="1.05" />
        </g>
      )}

      {showVector && (
        <g transform="translate(200, 211) rotate(-28.1)">
          <rect x="-154" y="-31" width="308" height="62" fill={pal.bg} />
          <line x1="-150" y1="-31" x2="150" y2="-31" stroke={pal.strokePrimary} strokeOpacity="0.78" strokeWidth="1.35" />
          <line x1="-150" y1="31" x2="150" y2="31" stroke={pal.strokePrimary} strokeOpacity="0.78" strokeWidth="1.35" />
        </g>
      )}

      {/* Exact -28.1° parallel rail angle with full-height cap-height centering and horizontal-only condensation */}
      {!hideText && (
        <g transform={`translate(200, 211) rotate(-28.1) scale(${sx}, 1)`}>
          <text
            x="0"
            y={fontSize * 0.355}
            textAnchor="middle"
            dominantBaseline="alphabetic"
            fill={pal.text}
            stroke="none"
            fontFamily={SERIF_FONT}
            fontSize={fontSize}
            fontWeight={500}
            letterSpacing={`${trackingEm}em`}
          >
            {title}
          </text>
        </g>
      )}
    </g>
  );
};
