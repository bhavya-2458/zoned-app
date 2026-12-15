/**
 * Lightweight zero-dependency cover artwork color-palette extractor for Flow `Bg: Dynamic Color`.
 * Extracts 3 distinct matte dark-calibrated tones `[dominant, vibrantAccent, deepShadow]`
 * from cover artwork via a tiny 24x24 offscreen canvas, with deterministic rich fallback palettes
 * when an image is cross-origin or SVG.
 */

export type CoverPalette = [string, string, string];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const hr = clampByte(r).toString(16).padStart(2, '0');
  const hg = clampByte(g).toString(16).padStart(2, '0');
  const hb = clampByte(b).toString(16).padStart(2, '0');
  return `#${hr}${hg}${hb}`;
}

function rgbSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function calibrateMatteTone(r: number, g: number, b: number, targetLuma: number): string {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const scale = luma > 6 ? targetLuma / luma : 1;
  // Blend slightly toward matte charcoal so text remains ultra-legible with zero neon glare
  const nr = clampByte(r * scale * 0.85 + 14 * 0.15);
  const ng = clampByte(g * scale * 0.85 + 12 * 0.15);
  const nb = clampByte(b * scale * 0.85 + 16 * 0.15);
  return rgbToHex(nr, ng, nb);
}

/**
 * Pure pixel-bucket palette analyzer (easily unit-tested in Node without DOM).
 */
export function computePaletteFromRgba(data: Uint8ClampedArray): CoverPalette {
  const buckets = new Map<string, { r: number; g: number; b: number; count: number; sat: number }>();

  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 100) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Quantize into 32-step color cubes
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const existing = buckets.get(key);
    const sat = rgbSaturation(r, g, b);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
      existing.sat = Math.max(existing.sat, sat);
    } else {
      buckets.set(key, { r, g, b, count: 1, sat });
    }
  }

  const entries = Array.from(buckets.values()).map((b) => {
    const ar = b.r / b.count;
    const ag = b.g / b.count;
    const ab = b.b / b.count;
    return { r: ar, g: ag, b: ab, count: b.count, sat: rgbSaturation(ar, ag, ab) };
  });

  if (entries.length === 0) {
    return ['#3B1520', '#5E2034', '#0D0B10'];
  }

  // 1. Dominant non-near-black color
  const byDominance = [...entries].sort((a, b) => b.count * (0.6 + b.sat) - a.count * (0.6 + a.sat));
  const dom = byDominance[0];

  // 2. Vibrant distinct accent (prefer high saturation & distance from dominant)
  const byAccent = [...entries].sort((a, b) => {
    const distA = Math.hypot(a.r - dom.r, a.g - dom.g, a.b - dom.b);
    const distB = Math.hypot(b.r - dom.r, b.g - dom.g, b.b - dom.b);
    return b.sat * 120 + distB * 0.55 - (a.sat * 120 + distA * 0.55);
  });
  const acc = byAccent[0] || dom;

  // 3. Deep shadow anchor
  const byShadow = [...entries].sort((a, b) => {
    const lumaA = 0.299 * a.r + 0.587 * a.g + 0.114 * a.b;
    const lumaB = 0.299 * b.r + 0.587 * b.g + 0.114 * b.b;
    return lumaA - lumaB;
  });
  const sh = byShadow[0] || dom;

  return [
    calibrateMatteTone(dom.r, dom.g, dom.b, 56),
    calibrateMatteTone(acc.r, acc.g, acc.b, 78),
    calibrateMatteTone(sh.r, sh.g, sh.b, 20),
  ];
}

const FALLBACK_MATTE_PALETTES: CoverPalette[] = [
  ['#461724', '#6E2439', '#0E0A0D'],
  ['#1E2C3E', '#3A4F6B', '#0A0D14'],
  ['#37213B', '#5E345A', '#0D0A10'],
  ['#1D332D', '#2F574C', '#0A100E'],
  ['#45281C', '#6E3F2B', '#110C09'],
  ['#2B2440', '#4D3D6E', '#0B0A12'],
];

export function fallbackPaletteForKey(seed: string): CoverPalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  }
  return FALLBACK_MATTE_PALETTES[Math.abs(hash) % FALLBACK_MATTE_PALETTES.length];
}

const paletteCache = new Map<string, CoverPalette>();

export interface AmbientWashPalette {
  topWash: string;
  midWash: string;
  base: string;
  accent: string;
  accentSoft: string;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (hex || '#450F18').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [69, 15, 24];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    clampByte(a[0] * (1 - k) + b[0] * k),
    clampByte(a[1] * (1 - k) + b[1] * k),
    clampByte(a[2] * (1 - k) + b[2] * k),
  ];
}

/**
 * Tone-maps an extracted 3-color cover palette into a flat matte Termux-style ambient wash:
 * - Dark Mode: rich moody darkened tones anchored to obsidian matte base (never neon).
 * - Light Mode: soft editorial pastel wash anchored to warm alabaster-blush (#F7EFF1)
 *   with a deep high-contrast accent tone so dark wine ink (#240A10) stays crisp.
 */
export function toneMapPaletteForMode(
  palette: CoverPalette,
  lightMode: boolean
): AmbientWashPalette {
  const dom = hexToRgbTuple(palette[0]);
  const acc = hexToRgbTuple(palette[1]);
  const sh = hexToRgbTuple(palette[2]);

  if (lightMode) {
    const alabaster: [number, number, number] = [247, 239, 241]; // #F7EFF1
    // Lift hue cleanly toward soft matte pastel (zero muddiness)
    const topRgb = mixRgb(acc, alabaster, 0.72);
    const midRgb = mixRgb(dom, alabaster, 0.85);
    const baseRgb = mixRgb(sh, alabaster, 0.94);
    const richAccentRgb = mixRgb(acc, [42, 12, 20], 0.34);
    const softAccentRgb = mixRgb(acc, alabaster, 0.64);
    return {
      topWash: rgbToHex(...topRgb),
      midWash: rgbToHex(...midRgb),
      base: rgbToHex(...baseRgb),
      accent: rgbToHex(...richAccentRgb),
      accentSoft: rgbToHex(...softAccentRgb),
    };
  }

  // Dark Mode: deep velvety matte tones flowing into dark obsidian base
  const obsidian: [number, number, number] = [14, 9, 11]; // #0E090B
  const topRgb = mixRgb(acc, obsidian, 0.36);
  const midRgb = mixRgb(dom, obsidian, 0.62);
  const baseRgb = mixRgb(sh, obsidian, 0.78);
  const accentRgb = mixRgb(acc, [242, 208, 216], 0.14);
  const accentSoftRgb = mixRgb(dom, obsidian, 0.42);
  return {
    topWash: rgbToHex(...topRgb),
    midWash: rgbToHex(...midRgb),
    base: rgbToHex(...baseRgb),
    accent: rgbToHex(...accentRgb),
    accentSoft: rgbToHex(...accentSoftRgb),
  };
}

export async function extractCoverPalette(src: string, fallbackKey = src): Promise<CoverPalette> {
  if (!src) return fallbackPaletteForKey(fallbackKey);
  const hit = paletteCache.get(src);
  if (hit) return hit;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const fb = fallbackPaletteForKey(fallbackKey);
    paletteCache.set(src, fb);
    return fb;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          const fb = fallbackPaletteForKey(fallbackKey);
          paletteCache.set(src, fb);
          resolve(fb);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        const palette = computePaletteFromRgba(imgData.data);
        paletteCache.set(src, palette);
        resolve(palette);
      } catch {
        const fb = fallbackPaletteForKey(fallbackKey);
        paletteCache.set(src, fb);
        resolve(fb);
      }
    };
    img.onerror = () => {
      const fb = fallbackPaletteForKey(fallbackKey);
      paletteCache.set(src, fb);
      resolve(fb);
    };
    img.src = src;
  });
}
