import type { LyricLine, PipAnimationStyle, PipPreset } from '../types';
import {
  classifyEditorialWords,
  getWordProgressList,
  PIP_PRESET_SPECS,
  wrapPipLyricLines,
} from './lyricsEngine';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: Record<string, { bands: number[]; bass: number }> = {
  Flat: { bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: 0 },
  Bass: { bands: [7, 6, 4, 2, 0, 0, 0, 1, 2, 2], bass: 6 },
  Gym: { bands: [6, 5, 3, 1, 0, 1, 3, 4, 4, 3], bass: 6 },
  Vocal: { bands: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1], bass: 0 },
  Soft: { bands: [2, 1, 0, -1, 0, 1, 1, 0, -2, -3], bass: 1 },
};

/**
 * Generates a warm melodic WAV data URL for offline Web Beta demo tracks
 * so playback, seek, lyrics sync, EQ, and sleep fade work offline cleanly.
 */
export function createSeedAudioWavUrl(seedKey: string, durationSec = 42): string {
  const sampleRate = 8000;
  const clampedDur = Math.min(45, Math.max(28, durationSec));
  const numSamples = sampleRate * clampedDur;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = ((hash << 5) - hash + seedKey.charCodeAt(i)) | 0;
  }
  const progressions = [
    [
      [220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66],
      [174.61, 220.0, 261.63],
      [164.81, 196.0, 246.94],
    ],
    [
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ],
    [
      [146.83, 220.0, 293.66],
      [164.81, 246.94, 329.63],
      [174.61, 261.63, 349.23],
      [130.81, 196.0, 261.63],
    ],
  ];
  const prog = progressions[Math.abs(hash) % progressions.length];
  const barSamples = sampleRate * 4;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(i / barSamples) % prog.length;
    const chord = prog[barIdx];
    const barPos = (i % barSamples) / barSamples;
    const env = Math.min(1, barPos * 10) * Math.max(0.25, 1 - barPos * 0.65);

    let sample = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      sample += Math.sin(2 * Math.PI * f * t) * 0.14;
      sample += Math.sin(2 * Math.PI * f * 2 * t) * 0.03;
    }
    const beat = Math.exp(-((t % 0.75) * 9));
    sample += Math.sin(2 * Math.PI * (chord[0] * 0.5) * t) * beat * 0.12;
    const fadeOut = i > numSamples - sampleRate ? (numSamples - i) / sampleRate : 1;
    const val = Math.max(-1, Math.min(1, sample * env * fadeOut * 0.7));
    view.setInt16(44 + i * 2, Math.round(val * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

/**
 * Web Audio Ambient Noise Generator for Focus Studio (offline Brown Noise / Rain)
 */
export class FocusAmbientEngine {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private currentKind: 'off' | 'brown' | 'rain' = 'off';

  public start(kind: 'off' | 'brown' | 'rain', volume = 0.25) {
    this.stop();
    this.currentKind = kind;
    if (kind === 'off' || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const sr = this.ctx.sampleRate;
    const length = sr * 4;
    const buf = this.ctx.createBuffer(1, length, sr);
    const data = buf.getChannelData(0);

    if (kind === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      }
    } else {
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.08) * 0.65;
      }
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'brown' ? 420 : 1800;

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.source = src;
    this.gain = gain;
  }

  public setVolume(v: number) {
    if (this.gain) {
      this.gain.gain.value = Math.max(0, Math.min(1, v));
    }
  }

  public getKind() {
    return this.currentKind;
  }

  public stop() {
    try {
      this.source?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.source = null;
    this.gain = null;
    this.ctx = null;
    this.currentKind = 'off';
  }
}

/**
 * Renders a frame of Pop-Out Lyrics (PiP) onto a canvas.
 * - Proportional dynamic font scaling per preset (Vertical, Square, Card, Compact)
 * - Supports ELRC word-sync timestamps & Romanized text override
 * - Honors `kineticEnabled`: false renders calm static synced lines; true enables smooth rAF Word Pop float.
 */
export function drawKineticPipFrame(
  ctx: CanvasRenderingContext2D,
  options: {
    preset: PipPreset;
    animation: PipAnimationStyle;
    kineticEnabled?: boolean;
    showTitle: boolean;
    trackTitle: string;
    trackArtist: string;
    lines: LyricLine[];
    romanizedLines?: string[] | null;
    activeIdx: number;
    currentTime: number;
    offsetSec: number;
    accentColor: string;
    accentHi: string;
    amoled: boolean;
    lightMode?: boolean;
  }
) {
  const spec = PIP_PRESET_SPECS[options.preset] || PIP_PRESET_SPECS.card;
  const width = ctx.canvas.width || spec.width;
  const height = ctx.canvas.height || spec.height;
  const kinetic = options.kineticEnabled !== false;
  ctx.clearRect(0, 0, width, height);

  const isLight = Boolean(options.lightMode && !options.amoled);

  // Flat matte background (zero gloss, zero shine)
  ctx.fillStyle = isLight ? '#F5F1F2' : options.amoled ? '#000000' : '#09090B';
  ctx.fillRect(0, 0, width, height);

  // Subtle matte accent wash
  const wash = ctx.createRadialGradient(
    width * 0.5,
    height * 0.14,
    8,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.62
  );
  wash.addColorStop(0, isLight ? `${options.accentColor}1E` : `${options.accentColor}2C`);
  wash.addColorStop(1, isLight ? 'rgba(245,241,242,0)' : 'rgba(9,9,11,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  // Hairline inner border
  ctx.strokeStyle = isLight ? 'rgba(123,30,48,0.16)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Larger, tighter editorial base font scaled to preset canvas
  const areaScale = Math.sqrt((width * height) / (560 * 315));
  const scaledBaseFont = Math.round(
    Math.max(24, Math.min(54, spec.baseFontPx * 1.16 * Math.max(0.92, Math.min(1.22, areaScale))))
  );

  // Tight top padding & optional compact track title (full width, up to 2 wrapped lines)
  let topContentY = Math.round(height * 0.05);
  if (options.showTitle) {
    const titlePx = Math.max(13, Math.round(scaledBaseFont * 0.36));
    const titleMaxChars = Math.max(20, Math.round((width * 0.94) / (titlePx * 0.54)));
    const fullTitle = options.trackArtist
      ? `${options.trackTitle} — ${options.trackArtist}`
      : options.trackTitle;
    const titleRows = wrapPipLyricLines(fullTitle, titleMaxChars, 2);
    ctx.fillStyle = isLight ? options.accentColor : options.accentHi;
    ctx.font = `600 ${titlePx}px "Cormorant Upright", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const titleTop = Math.round(height * 0.032);
    const titleLh = Math.round(titlePx * 1.18);
    titleRows.forEach((tr, ti) => {
      ctx.fillText(tr, width / 2, titleTop + ti * titleLh);
    });
    topContentY = titleTop + titleRows.length * titleLh + Math.round(height * 0.022);
  }

  const effectiveIdx =
    options.activeIdx >= 0
      ? options.activeIdx
      : options.lines.length > 0
      ? 0
      : -1;
  const activeLine = effectiveIdx >= 0 ? options.lines[effectiveIdx] : null;
  const nextLine =
    effectiveIdx >= 0 && effectiveIdx + 1 < options.lines.length
      ? options.lines[effectiveIdx + 1]
      : null;

  const activeText =
    (effectiveIdx >= 0 && options.romanizedLines?.[effectiveIdx]) ||
    activeLine?.text ||
    options.trackTitle ||
    'Zoned';
  const nextText =
    (effectiveIdx >= 0 && options.romanizedLines?.[effectiveIdx + 1]) ||
    nextLine?.text ||
    '';

  // Hide next lyric line when PiP Kinetic is ON; show it only in static Kinetic-OFF mode
  const showNextLine = !kinetic && Boolean(nextText) && options.preset !== 'compact';

  const maxAllowedRows = Math.max(2, spec.maxRows);
  const rows = wrapPipLyricLines(activeText, spec.maxCharsPerLine, maxAllowedRows);

  // Tight vertical packing with minimal wasted margin
  const bottomMargin = Math.round(height * 0.045);
  const availableH = Math.max(88, height - topContentY - bottomMargin);
  const nextReserve = showNextLine ? Math.round(availableH * 0.22) : 0;
  const activeAreaH = Math.max(66, availableH - nextReserve);

  let fontSize =
    rows.length >= 4
      ? Math.round(scaledBaseFont * 0.76)
      : rows.length === 3
      ? Math.round(scaledBaseFont * 0.86)
      : rows.length === 2
      ? Math.round(scaledBaseFont * 0.96)
      : scaledBaseFont;

  if (rows.length * fontSize * 1.26 > activeAreaH) {
    fontSize = Math.max(17, Math.floor(activeAreaH / (rows.length * 1.26)));
  }

  const maxRowWidth = width * 0.9;
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
  for (const row of rows) {
    const measured = ctx.measureText(row).width * 1.06;
    if (measured > maxRowWidth && measured > 0) {
      fontSize = Math.max(17, Math.floor(fontSize * (maxRowWidth / measured)));
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    }
  }

  const lineHeight = Math.round(fontSize * 1.26);
  const blockHeight = rows.length * lineHeight;
  const centerY = topContentY + activeAreaH * 0.5;
  const startY = centerY - blockHeight / 2 + fontSize * 0.5;

  const mdColor = isLight ? '#181416' : '#FFFFFF';

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  if (!kinetic) {
    // TRUE KINETIC-OFF: uniform plain bold sans text, zero mixed fonts/tilts/accent overrides
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillStyle = mdColor;
    rows.forEach((row, rowIdx) => {
      const y = startY + rowIdx * lineHeight;
      ctx.fillText(row, width / 2, y);
    });
  } else {
    const allWords = activeText.split(/\s+/).filter(Boolean);
    const tiers = classifyEditorialWords(allWords, Math.max(0, effectiveIdx));
    const heroColor = isLight ? '#7B1E30' : '#FADCE3';
    const serifColor = isLight ? '#8E2438' : '#F2B6C4';
    const smColor = isLight ? 'rgba(90,77,82,0.86)' : 'rgba(255,255,255,0.80)';

    const effectiveTime = options.currentTime + options.offsetSec;
    const wordStates =
      activeLine && options.activeIdx >= 0
        ? getWordProgressList(activeLine, nextLine?.time, effectiveTime, activeText)
        : allWords.map((text) => ({ text, progress: 1 }));

    let runningWordIdx = 0;

    rows.forEach((row, rowIdx) => {
      const y = startY + rowIdx * lineHeight;
      const words = row.split(' ').filter(Boolean);

      // Pre-measure each token with its editorial 4-tier font so the row centers crisply
      const measuredTokens = words.map((rawWord, wi) => {
        const idx = runningWordIdx + wi;
        const tier = tiers[idx]?.tier || 'md';
        const displayWord = tier === 'sm' ? rawWord.toUpperCase() : rawWord;
        const tokenFont =
          tier === 'hero'
            ? `900 ${Math.round(fontSize * 1.28)}px "Plus Jakarta Sans", -apple-system, sans-serif`
            : tier === 'serif'
            ? `italic 700 ${Math.round(fontSize * 1.22)}px "Cormorant Upright", "Cormorant Garamond", Georgia, serif`
            : tier === 'sm'
            ? `700 ${Math.max(11, Math.round(fontSize * 0.6))}px "Plus Jakarta Sans", -apple-system, sans-serif`
            : `800 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        ctx.font = tokenFont;
        const spaceW = wi < words.length - 1 ? Math.round(fontSize * 0.28) : 0;
        const w = ctx.measureText(displayWord).width;
        const restTilt =
          tier === 'hero'
            ? -0.026
            : tier === 'serif'
            ? 0.021
            : tier === 'md'
            ? idx % 2 === 0
              ? -0.01
              : 0.01
            : 0;
        return { displayWord, tier, tokenFont, w, spaceW, idx, restTilt };
      });

      const totalW = measuredTokens.reduce((sum, t) => sum + t.w + t.spaceW, 0);
      let cursorX = (width - totalW) / 2;

      measuredTokens.forEach((tok) => {
        const progress = wordStates[tok.idx]?.progress ?? 1;
        const revealed = options.activeIdx < 0 || tok.idx === 0 || progress > 0.01;
        const activeBell = progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) : 0;

        let dy = 0;
        let scale = 1;
        let rot = tok.restTilt;
        let alpha = revealed ? 1 : 0;

        if (options.activeIdx >= 0) {
          if (options.animation === 'jump') {
            dy = revealed ? -activeBell * Math.round(fontSize * 0.24) : 12;
            alpha = revealed ? Math.min(1, 0.35 + progress * 0.9) : 0;
          } else if (options.animation === 'bounce') {
            const overshoot = progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) * 0.16 : 0;
            scale = revealed ? 1 + overshoot : 0.76;
            dy = revealed ? -activeBell * Math.round(fontSize * 0.14) : 8;
            alpha = revealed ? 1 : 0;
          } else {
            alpha = progress >= 1 ? 0.98 : progress > 0 ? 0.45 + progress * 0.55 : 0.22;
          }
        }

        if (alpha > 0.02) {
          ctx.save();
          ctx.font = tok.tokenFont;
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.translate(cursorX + tok.w / 2, y + dy);
          if (rot !== 0) ctx.rotate(rot);
          if (scale !== 1) ctx.scale(scale, scale);

          if (options.animation === 'spotlight' && options.activeIdx >= 0 && progress > 0 && progress < 1) {
            const clipX = -tok.w / 2;
            ctx.fillStyle = isLight ? 'rgba(90,77,82,0.34)' : 'rgba(255,255,255,0.24)';
            ctx.fillText(tok.displayWord, 0, 0);
            ctx.beginPath();
            ctx.rect(clipX, -fontSize, tok.w * Math.min(1, progress), fontSize * 2);
            ctx.clip();
          }

          ctx.fillStyle =
            tok.tier === 'hero'
              ? heroColor
              : tok.tier === 'serif'
              ? serifColor
              : tok.tier === 'sm'
              ? smColor
              : mdColor;
          ctx.fillText(tok.displayWord, 0, 0);
          ctx.restore();
        }

        cursorX += tok.w + tok.spaceW;
      });

      runningWordIdx += words.length;
    });
  }

  if (showNextLine) {
    const nextFont = Math.max(12, Math.round(fontSize * 0.52));
    const nextRows = wrapPipLyricLines(nextText, Math.max(20, spec.maxCharsPerLine + 8), 1);
    ctx.font = `500 ${nextFont}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillStyle = isLight ? 'rgba(90,77,82,0.72)' : 'rgba(255,255,255,0.44)';
    ctx.textAlign = 'center';
    const baseNextY = Math.min(height - bottomMargin - nextFont * 0.5, startY + blockHeight + Math.round(height * 0.03));
    nextRows.forEach((nr) => {
      ctx.fillText(nr, width / 2, baseNextY);
    });
  }
}
