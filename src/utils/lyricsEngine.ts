import type { LyricLine, LyricWord, PipPreset } from '../types';

export const DEFAULT_LYRICS_LEAD_SEC = 0.15;
export const MIN_LYRICS_OFFSET = -15;
export const MAX_LYRICS_OFFSET = 15;

export interface PipPresetSpec {
  id: PipPreset;
  label: string;
  width: number;
  height: number;
  maxCharsPerLine: number;
  maxRows: number;
  baseFontPx: number;
}

export const PIP_PRESET_SPECS: Record<PipPreset, PipPresetSpec> = {
  compact: {
    id: 'compact',
    label: 'Compact',
    width: 480,
    height: 180,
    maxCharsPerLine: 28,
    maxRows: 2,
    baseFontPx: 26,
  },
  card: {
    id: 'card',
    label: 'Card',
    width: 560,
    height: 315,
    maxCharsPerLine: 28,
    maxRows: 3,
    baseFontPx: 34,
  },
  square: {
    id: 'square',
    label: 'Square',
    width: 480,
    height: 480,
    maxCharsPerLine: 20,
    maxRows: 3,
    baseFontPx: 38,
  },
  vertical: {
    id: 'vertical',
    label: 'Vertical',
    width: 360,
    height: 640,
    maxCharsPerLine: 15,
    maxRows: 4,
    baseFontPx: 42,
  },
};

export function sanitizeForLyrics(rawTitle: string, rawArtist: string): { title: string; artist: string } {
  const title = (rawTitle || '')
    .replace(/[\(\[\{【][^)\]}】]*[\)\]\}】]/g, ' ')
    .replace(/\s*[-–—|~]\s*(?:(?:19|20)\d{2}\s*)?(?:official|lyric|audio|video|remastered|remaster|radio\s*edit|acoustic|live).*$/i, '')
    .replace(
      /\b(official\s*music\s*video|official\s*video|official\s*audio|official\s*mv|lyric\s*video|lyrics|visualizer|hd|4k|8k|remastered|remaster|slowed|reverb|sped\s*up|full\s*song|full\s*version|op\s*\d+|ed\s*\d+|opening\s*\d+|ending\s*\d+)\b/gi,
      ' '
    )
    .replace(/\b(feat\.?|ft\.?|featuring)\b.*$/i, ' ')
    .replace(/\s*[-–—|~]\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const artistClean = (rawArtist || '')
    .replace(/\b(feat\.?|ft\.?|featuring|&|,|\bx\b)\b.*$/i, '')
    .replace(/[\(\[\{][^)\]\}]*[\)\]\}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const artist = artistClean.toLowerCase() === 'unknown artist' ? '' : artistClean;
  return { title: title || rawTitle.trim(), artist };
}

function parseTimestampToken(minsStr: string, secsStr: string, fracStr?: string): number {
  const mins = parseInt(minsStr, 10);
  const secs = parseInt(secsStr, 10);
  const frac = parseInt((fracStr || '0').padEnd(3, '0').slice(0, 3), 10) / 1000;
  return Math.round((mins * 60 + secs + frac) * 1000) / 1000;
}

export function formatLrcTimestamp(sec: number, angle = false): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const centis = Math.min(99, Math.round((rem - whole) * 100));
  const body = `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  return angle ? `<${body}>` : `[${body}]`;
}

/**
 * Parses standard LRC `[mm:ss.xx]` and Enhanced LRC (ELRC) inline word timestamps `<mm:ss.xx>word`.
 */
export function parseLrc(raw: string): { lines: LyricLine[]; synced: boolean; hasWordSync: boolean } {
  if (!raw || !raw.trim()) {
    return { lines: [], synced: false, hasWordSync: false };
  }

  const parsed: LyricLine[] = [];
  const rawLines = raw.split(/\r?\n/);
  let hasWordSync = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Match one or more [mm:ss.xx] tags at start of line
    const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(trimmed)) !== null) {
      timestamps.push(parseTimestampToken(match[1], match[2], match[3]));
    }

    const body = trimmed.replace(tagRegex, '').trim();
    if (timestamps.length > 0) {
      // Parse Enhanced LRC inline word tags `<mm:ss.xx>word`
      const elrcRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;
      let words: LyricWord[] | undefined;
      if (/<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/.test(body)) {
        const extracted: LyricWord[] = [];
        let wm: RegExpExecArray | null;
        while ((wm = elrcRegex.exec(body)) !== null) {
          const wTime = parseTimestampToken(wm[1], wm[2], wm[3]);
          const wText = wm[4].trim();
          if (wText) {
            const subTokens = wText.split(/\s+/).filter(Boolean);
            subTokens.forEach((tok, idx) => {
              extracted.push({ time: wTime + idx * 0.08, text: tok });
            });
          }
        }
        if (extracted.length > 0) {
          for (let i = 0; i < extracted.length; i++) {
            if (i + 1 < extracted.length) {
              extracted[i].endTime = Math.max(extracted[i].time + 0.12, extracted[i + 1].time);
            }
          }
          words = extracted;
          hasWordSync = true;
        }
      }

      const cleanText = body.replace(/<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g, ' ').replace(/\s+/g, ' ').trim();
      for (const ts of timestamps) {
        parsed.push({
          time: ts,
          text: cleanText || '♪',
          ...(words ? { words } : {}),
        });
      }
    }
  }

  if (parsed.length > 0) {
    parsed.sort((a, b) => a.time - b.time);
    return { lines: parsed, synced: true, hasWordSync };
  }

  // Plain unsynced lyrics fallback
  const plainLines = rawLines
    .map((l) => l.trim())
    .filter(Boolean)
    .map((text, idx) => ({ time: idx * 4, text }));

  return { lines: plainLines, synced: false, hasWordSync: false };
}

export function serializeElrc(lines: LyricLine[]): string {
  return lines
    .map((line) => {
      const prefix = formatLrcTimestamp(line.time, false);
      if (line.words && line.words.length > 0) {
        const inline = line.words.map((w) => `${formatLrcTimestamp(w.time, true)}${w.text}`).join(' ');
        return `${prefix} ${inline}`;
      }
      return `${prefix} ${line.text}`;
    })
    .join('\n');
}

function normalizeToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u0900-\u097f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g, '');
}

/**
 * Fuzzy-aligns ASR word timestamps onto existing clean `.lrc` lines WITHOUT ever altering
 * the original lyric spelling or line count.
 */
export function alignWordsToLrc(
  lines: LyricLine[],
  asrWords: Array<{ word: string; start: number; end?: number }>
): LyricLine[] {
  if (!lines.length) return [];
  if (!asrWords.length) return lines;

  const sortedAsr = [...asrWords]
    .filter((w) => Number.isFinite(w.start))
    .sort((a, b) => a.start - b.start);

  let cursor = 0;

  return lines.map((line, lineIdx) => {
    const tokens = line.text.split(/\s+/).filter(Boolean);
    if (!tokens.length || line.text === '♪') return line;

    const lineStart = line.time;
    const nextLineStart = lineIdx + 1 < lines.length ? lines[lineIdx + 1].time : lineStart + Math.max(2.5, tokens.length * 0.45);
    const windowStart = Math.max(0, lineStart - 1.5);
    const windowEnd = nextLineStart + 1.2;

    const aligned: LyricWord[] = [];
    let lastTime = lineStart;

    for (let ti = 0; ti < tokens.length; ti++) {
      const normTok = normalizeToken(tokens[ti]);
      let matchedIdx = -1;

      const searchLimit = Math.min(sortedAsr.length, cursor + 14);
      for (let j = cursor; j < searchLimit; j++) {
        const cand = sortedAsr[j];
        if (cand.start < windowStart) continue;
        if (cand.start > windowEnd) break;
        const normCand = normalizeToken(cand.word);
        if (normTok && normCand && (normCand === normTok || normCand.includes(normTok) || normTok.includes(normCand))) {
          matchedIdx = j;
          break;
        }
      }

      if (matchedIdx !== -1) {
        const hit = sortedAsr[matchedIdx];
        const t = Math.max(lastTime, Math.min(nextLineStart - 0.05, hit.start));
        aligned.push({ time: Math.round(t * 100) / 100, endTime: hit.end, text: tokens[ti] });
        lastTime = t;
        cursor = matchedIdx + 1;
      } else {
        // Smooth proportional interpolation inside line window
        const frac = tokens.length > 1 ? ti / tokens.length : 0;
        const est = Math.max(lastTime, lineStart + frac * Math.max(0.5, nextLineStart - lineStart));
        aligned.push({ time: Math.round(est * 100) / 100, text: tokens[ti] });
        lastTime = est;
      }
    }

    for (let i = 0; i < aligned.length; i++) {
      if (!aligned[i].endTime) {
        aligned[i].endTime = i + 1 < aligned.length ? Math.max(aligned[i].time + 0.12, aligned[i + 1].time) : nextLineStart;
      }
    }

    return {
      ...line,
      words: aligned,
    };
  });
}

/**
 * Returns true if the supplied lyric lines contain ONLY basic Latin script (no Devanagari, CJK, Kana, Hangul, Cyrillic, Arabic, Gujarati, etc.)
 * so AI Romanization can cleanly skip English/Latin tracks locally without wasting an AI credit.
 */
export function isLatinScriptOnly(lines: string[]): boolean {
  const joined = lines.join(' ').trim();
  if (!joined) return true;
  // Detect any non-Latin script block (Japanese, Chinese, Korean, Hindi/Devanagari, Gujarati, Arabic, Cyrillic, Thai, Greek, etc.)
  return !/[\u0370-\u03ff\u0400-\u04ff\u0590-\u06ff\u0900-\u0dff\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(joined);
}

/**
 * Computes per-word duration weight so short/stop words pop briskly while stretched vocalizations
 * ("oh", "ooh", "ah", "yeah", "woah", repeated vowels, or trailing words before long gaps)
 * absorb more reveal time.
 */
export function getWordTimingWeight(
  rawWord: string,
  idx: number,
  totalWords: number,
  lineDurationSec: number
): number {
  const clean = stripWordPunct(rawWord);
  if (!clean) return 0.6;

  // Held / stretched vocalizations
  if (
    /^(oh+|ooh+|ah+|aah+|hey+|yeah+|yea+|woah+|whoa+|mm+|hmm+|la+|na+|ha+|uh+|ay+|aye+)$/i.test(clean) ||
    /(.)\1{2,}/i.test(clean) ||
    /[~—–]/.test(rawWord)
  ) {
    return 1.9;
  }

  let weight = 1.0;
  if (clean.length <= 2 || STOP_WORDS.has(clean)) {
    weight = 0.62;
  } else {
    weight = 1.0 + Math.min(0.36, Math.max(0, clean.length - 4) * 0.055);
  }

  // Trailing word before a long instrumental/vocal hold absorbs extra time
  if (idx === totalWords - 1 && lineDurationSec > 3.2) {
    weight = Math.max(weight, 1.55);
  }

  return weight;
}

/**
 * Computes continuous [0..1] highlight progress for each word in the active line,
 * using true ELRC word timestamps when available or Termux dynamic weighted pacing otherwise:
 *   revealSpan = clamp(0.75, (lineEnd - lineStart) * 0.78, 5.5) seconds.
 */
export function getWordProgressList(
  line: LyricLine,
  nextLineTime: number | undefined,
  effectiveTime: number,
  displayTextOverride?: string
): Array<{ text: string; progress: number }> {
  const displayTokens = (displayTextOverride || line.text || '').split(/\s+/).filter(Boolean);
  if (!displayTokens.length) return [];

  const lineStart = line.time;
  const lineEnd =
    nextLineTime !== undefined && nextLineTime > lineStart
      ? nextLineTime
      : lineStart + Math.max(2.2, displayTokens.length * 0.44);
  const rawDur = Math.max(0.45, lineEnd - lineStart);

  if (line.words && line.words.length > 0) {
    // Map display tokens proportionally to ELRC word timestamps (1-to-1 when counts match, interpolated for Romanized)
    return displayTokens.map((tok, idx) => {
      const mappedIdx =
        displayTokens.length === line.words!.length
          ? idx
          : Math.min(line.words!.length - 1, Math.floor((idx / displayTokens.length) * line.words!.length));
      const w = line.words![mappedIdx];
      const wStart = w.time;
      const nextW = line.words![mappedIdx + 1];
      const wEnd = w.endTime || (nextW ? nextW.time : lineEnd);
      const dur = Math.max(0.14, wEnd - wStart);
      const p = Math.max(0, Math.min(1, (effectiveTime - wStart) / dur));
      return { text: tok, progress: p };
    });
  }

  const revealSpan = Math.max(0.75, Math.min(5.5, rawDur * 0.78));
  const weights = displayTokens.map((tok, idx) => getWordTimingWeight(tok, idx, displayTokens.length, rawDur));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  const elapsed = Math.max(0, effectiveTime - lineStart);

  let accWeight = 0;
  return displayTokens.map((tok, idx) => {
    const wStart = (accWeight / totalWeight) * revealSpan;
    const wDur = Math.max(0.08, (weights[idx] / totalWeight) * revealSpan);
    accWeight += weights[idx];
    const progress = Math.max(0, Math.min(1, (elapsed - wStart) / wDur));
    return { text: tok, progress };
  });
}

export function clampLyricsOffset(offset: number): number {
  if (!Number.isFinite(offset)) return DEFAULT_LYRICS_LEAD_SEC;
  return Math.round(Math.max(MIN_LYRICS_OFFSET, Math.min(MAX_LYRICS_OFFSET, offset)) * 100) / 100;
}

export function resolveEffectiveOffset(
  globalOffset: number | undefined,
  trackOffsets: Record<string, number> | undefined,
  trackKey: string | undefined
): number {
  if (trackKey && trackOffsets && typeof trackOffsets[trackKey] === 'number') {
    return clampLyricsOffset(trackOffsets[trackKey]);
  }
  if (typeof globalOffset === 'number' && Number.isFinite(globalOffset)) {
    return clampLyricsOffset(globalOffset);
  }
  return DEFAULT_LYRICS_LEAD_SEC;
}

export function getActiveLyricIndex(lines: LyricLine[], currentTimeSec: number, offsetSec: number): number {
  if (!lines.length) return -1;
  const effectiveTime = currentTimeSec + offsetSec;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= effectiveTime) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

/**
 * Wraps the FULL lyric line cleanly across 2-4 balanced centered rows for Kinetic PiP
 * without ever truncating a line to 3-4 words.
 */
export function wrapPipLyricLines(text: string, maxCharsPerLine: number, maxRows = 3): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxCharsPerLine) return [cleaned];

  const words = cleaned.split(' ');
  const rows: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      rows.push(current);
      current = word;
    }
  }
  if (current) rows.push(current);

  if (rows.length > maxRows) {
    const targetLen = Math.ceil(cleaned.length / maxRows);
    const balanced: string[] = [];
    let buf = '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const next = buf ? `${buf} ${w}` : w;
      if (buf && next.length > targetLen && balanced.length < maxRows - 1) {
        balanced.push(buf);
        buf = w;
      } else {
        buf = next;
      }
    }
    if (buf) balanced.push(buf);
    return balanced;
  }

  return rows;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Exact Termux 4-Tier Mixed Typography:
 * - 'sm': stop-words & 1-2 char words (uppercase, tracked, softly dimmed)
 * - 'md': standard bold white content words (subtle alternating tilt ±0.6deg)
 * - 'hero': Hero Style A — massive bold sans, pale rose-burgundy #FADCE3, tilted -1.5deg
 * - 'serif': Hero Style B — massive italic serif, soft burgundy-rose #F2B6C4, tilted +1.2deg
 */
export type EditorialWordTier = 'sm' | 'md' | 'hero' | 'serif';

export interface EditorialWordState {
  text: string;
  tier: EditorialWordTier;
  revealed: boolean;
  progress: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'so', 'in', 'my', 'it', 'was', 'were', 'we', 'i', 'to', 'of',
  'and', 'for', 'is', 'on', 'at', 'but', 'or', 'as', 'by', 'me', 'you', 'your',
  'our', 'be', 'are', 'that', 'this', 'with', 'from', 'not', 'no', 'if', 'up',
  'do', 'all', 'its', "it's", "i'm", "we're", 'he', 'she', 'us', 'am', 'out',
  "'til", 'til', 'until', 'into', 'onto', 'over', 'then', 'than', 'his', 'her',
  'has', 'had', 'did', 'can', 'got', 'too',
  // Hindi / Devanagari & Hinglish stop-words
  'है', 'हैं', 'हूँ', 'का', 'की', 'के', 'में', 'को', 'से', 'पर', 'ने', 'भी', 'ही',
  'तो', 'और', 'या', 'ये', 'वो', 'इस', 'उस', 'एक', 'तू', 'तु', 'मैं', 'हम',
  'hai', 'hain', 'ka', 'ki', 'ke', 'mein', 'me', 'ko', 'se', 'pe', 'par', 'ne', 'bhi', 'hi', 'toh', 'aur', 'ya',
]);

function stripWordPunct(w: string): string {
  return w
    .toLowerCase()
    .replace(
      /^[^a-z0-9\u0900-\u0dff\u3040-\u9fff\uac00-\ud7af']+|[^a-z0-9\u0900-\u0dff\u3040-\u9fff\uac00-\ud7af']+$/gi,
      ''
    );
}

function scoreHeroCandidate(cleanWord: string, idx: number, totalWords: number, isStop: boolean): number {
  if (!cleanWord) return -100;
  let score = cleanWord.length * 2.2;
  if (isStop) score -= 24;
  // Subtle preference for expressive/closing punch words without overriding clearly stronger words
  if (idx === totalWords - 1 && !isStop) score += 1.8;
  // Slightly penalize pure contractions / filler auxiliaries
  if (/^(could|would|should|just|like|when|what|where|there|here|they|them|been|will|don't|can't|won't)$/.test(cleanWord)) {
    score -= 3.5;
  }
  return score;
}

/**
 * Classifies words in a lyric line into the exact Termux 4-tier poster typography:
 * - Lines with < 7 words: highlight 1 highest-scoring content word (alternating 'hero' & 'serif' by lineIndex).
 * - Lines with >= 7 words: highlight EXACTLY 2 highest-scoring content words that are NEVER consecutive
 *   (`Math.abs(idxA - idxB) >= 2`), assigning DIFFERENT styles ('hero' and 'serif') to the two words!
 */
export function classifyEditorialWords(
  words: string[],
  lineIndex = 0
): Array<{ text: string; tier: EditorialWordTier }> {
  if (!words.length) return [];
  const cleanTokens = words.map(stripWordPunct);
  const isSmall = cleanTokens.map((c) => c.length <= 2 || STOP_WORDS.has(c));
  const scores = cleanTokens.map((c, i) => scoreHeroCandidate(c, i, words.length, isSmall[i]));

  const primaryStyle: 'hero' | 'serif' = lineIndex % 2 === 0 ? 'hero' : 'serif';
  const secondaryStyle: 'hero' | 'serif' = primaryStyle === 'hero' ? 'serif' : 'hero';

  const heroMap = new Map<number, 'hero' | 'serif'>();

  // Rank candidates by score descending (tie-break toward later/climax position)
  const rankedIndices = words
    .map((_, i) => i)
    .sort((a, b) => scores[b] - scores[a] || b - a);

  const nonStopRanked = rankedIndices.filter((i) => !isSmall[i] && cleanTokens[i].length > 0);
  const pool = nonStopRanked.length > 0 ? nonStopRanked : rankedIndices;

  if (words.length >= 7) {
    // Pick best non-consecutive pair (|idxA - idxB| >= 2) maximizing combined score
    let bestPair: [number, number] | null = null;
    let bestSum = -Infinity;
    const candidates = nonStopRanked.length >= 2 ? nonStopRanked : rankedIndices;
    for (let a = 0; a < candidates.length; a++) {
      for (let b = a + 1; b < candidates.length; b++) {
        const idxA = candidates[a];
        const idxB = candidates[b];
        if (Math.abs(idxA - idxB) < 2) continue;
        const sum = scores[idxA] + scores[idxB];
        if (sum > bestSum) {
          bestSum = sum;
          bestPair = [idxA, idxB];
        }
      }
    }
    if (bestPair) {
      // Assign DIFFERENT hero styles to the two highlighted words on the same line
      const [firstIdx, secondIdx] = bestPair[0] < bestPair[1] ? bestPair : [bestPair[1], bestPair[0]];
      heroMap.set(firstIdx, primaryStyle);
      heroMap.set(secondIdx, secondaryStyle);
    } else if (pool.length > 0) {
      heroMap.set(pool[0], primaryStyle);
    }
  } else if (pool.length > 0) {
    heroMap.set(pool[0], primaryStyle);
  }

  return words.map((text, idx) => {
    const heroTier = heroMap.get(idx);
    if (heroTier) return { text, tier: heroTier };
    if (isSmall[idx]) return { text, tier: 'sm' };
    return { text, tier: 'md' };
  });
}

/**
 * Computes progressive reveal state for Termux editorial word-by-word lyrics.
 * Future words stay hidden (`revealed: false`, opacity 0) until their ELRC/weighted timestamp arrives.
 */
export function getEditorialWordStates(
  line: LyricLine,
  nextLineTime: number | undefined,
  effectiveTime: number,
  displayTextOverride?: string,
  lineIndex = 0
): EditorialWordState[] {
  const progressList = getWordProgressList(line, nextLineTime, effectiveTime, displayTextOverride);
  if (!progressList.length) return [];
  const tiers = classifyEditorialWords(
    progressList.map((p) => p.text),
    lineIndex
  );
  return progressList.map((item, idx) => ({
    text: item.text,
    tier: tiers[idx]?.tier || 'md',
    // Always reveal first word immediately once the line becomes active so line never looks blank
    revealed: idx === 0 ? true : item.progress > 0.01,
    progress: item.progress,
  }));
}

/**
 * Returns the exact END timestamp of lyric line `idx` for A-B Loop Point B:
 * `lines[idx + 1]?.time` when a next line exists, otherwise `trackDuration` (or `line.time + 4`).
 */
export function getLyricLineEndTime(
  lines: LyricLine[],
  idx: number,
  trackDuration: number
): number {
  if (!lines.length || idx < 0 || idx >= lines.length) {
    return Math.max(0, Number.isFinite(trackDuration) ? trackDuration : 0);
  }
  const nextLine = lines[idx + 1];
  if (nextLine && Number.isFinite(nextLine.time) && nextLine.time > lines[idx].time) {
    return nextLine.time;
  }
  if (Number.isFinite(trackDuration) && trackDuration > lines[idx].time) {
    return trackDuration;
  }
  return lines[idx].time + 4;
}

/**
 * Unbiased Fisher-Yates shuffle across an entire array (used for cross-folder Flow randomization).
 */
export function fisherYatesShuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Genuine Fisher-Yates shuffle that keeps the active track at index 0 (if valid)
 * and guarantees remaining tracks are randomized so Next never loops back to the same song.
 */
export function shuffleQueuePreservingCurrent<T extends { id?: string; key?: string }>(
  items: T[],
  currentIdx: number,
  rng: () => number = Math.random
): { queue: T[]; currentIndex: number } {
  if (items.length <= 1) return { queue: [...items], currentIndex: items.length ? 0 : -1 };
  const validCurrent = currentIdx >= 0 && currentIdx < items.length;
  const active = validCurrent ? items[currentIdx] : null;
  const rest = validCurrent ? items.filter((_, i) => i !== currentIdx) : [...items];

  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }

  // Guarantee order actually changed when >= 2 remaining items exist
  if (!validCurrent && rest.length >= 2) {
    const unchanged = rest.every((item, idx) => item === items[idx]);
    if (unchanged) {
      const first = rest.shift()!;
      rest.push(first);
    }
  } else if (validCurrent && rest.length >= 2) {
    const origRest = items.filter((_, i) => i !== currentIdx);
    const unchanged = rest.every((item, idx) => item === origRest[idx]);
    if (unchanged) {
      const first = rest.shift()!;
      rest.push(first);
    }
  }

  if (active) {
    return { queue: [active, ...rest], currentIndex: 0 };
  }
  return { queue: rest, currentIndex: 0 };
}

export interface ParsedImportedPlaylist {
  name: string;
  tracks: Array<{ title: string; artist: string; album?: string; cover?: string; previewUrl?: string; duration?: number }>;
}

/**
 * Encodes a metadata-only PublicPlaylistShare into a compact 1-tap copyable `ZONED1:...` Share Code.
 */
export function encodeZonedShareCode(payload: {
  name: string;
  tracks: Array<{ title: string; artist: string; album?: string; cover?: string; previewUrl?: string; duration?: number }>;
}): string {
  const compact = {
    v: 1,
    n: payload.name,
    t: payload.tracks.slice(0, 100).map((t) => [t.title, t.artist, t.album || '', t.previewUrl || '', t.cover || '']),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64'))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `ZONED1:${b64}`;
}

function decodeBase64Url(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses a Zoned Share Code (`ZONED1:...`), `.m3u`/`.m3u8` file, `.csv` file, or legacy JSON playlist.
 */
export function parseImportedPlaylist(rawText: string, filename = ''): ParsedImportedPlaylist | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // 1. Zoned 1-tap Share Code
  if (trimmed.startsWith('ZONED1:')) {
    try {
      const json = decodeBase64Url(trimmed.slice(7).trim());
      const parsed = JSON.parse(json);
      if (parsed && Array.isArray(parsed.t)) {
        const tracks = parsed.t
          .filter((row: any) => Array.isArray(row) && row[0])
          .map((row: any) => ({
            title: String(row[0]),
            artist: String(row[1] || 'Unknown Artist'),
            album: row[2] ? String(row[2]) : undefined,
            previewUrl: row[3] ? String(row[3]) : undefined,
            cover: row[4] ? String(row[4]) : undefined,
          }));
        if (tracks.length > 0) {
          return { name: String(parsed.n || 'Imported Playlist'), tracks };
        }
      }
    } catch {
      return null;
    }
  }

  // 2. M3U / M3U8 format
  if (/\.m3u8?$/i.test(filename) || trimmed.includes('#EXTM3U') || trimmed.includes('#EXTINF:')) {
    const lines = trimmed.split(/\r?\n/);
    const tracks: ParsedImportedPlaylist['tracks'] = [];
    for (const ln of lines) {
      const s = ln.trim();
      if (s.startsWith('#EXTINF:')) {
        const commaIdx = s.indexOf(',');
        const label = commaIdx >= 0 ? s.slice(commaIdx + 1).trim() : '';
        if (label) {
          const dashIdx = label.indexOf(' - ');
          if (dashIdx > 0) {
            tracks.push({
              artist: label.slice(0, dashIdx).trim(),
              title: label.slice(dashIdx + 3).trim(),
            });
          } else {
            tracks.push({ title: label, artist: 'Unknown Artist' });
          }
        }
      }
    }
    if (tracks.length > 0) {
      const baseName = filename.replace(/\.[^/.]+$/, '').trim() || 'Imported M3U Playlist';
      return { name: baseName, tracks };
    }
  }

  // 3. Legacy JSON share payload
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && Array.isArray(parsed.tracks)) {
        const tracks = parsed.tracks
          .filter((t: any) => t?.title)
          .map((t: any) => ({
            title: String(t.title),
            artist: String(t.artist || 'Unknown Artist'),
            album: t.album ? String(t.album) : undefined,
            cover: t.cover ? String(t.cover) : undefined,
            previewUrl: t.previewUrl ? String(t.previewUrl) : undefined,
            duration: Number(t.duration) || undefined,
          }));
        if (tracks.length > 0) {
          return { name: String(parsed.name || 'Imported Playlist'), tracks };
        }
      }
    } catch {
      // fall through to CSV
    }
  }

  // 4. CSV format (`Title,Artist,Album` or `Track Name,Artist Name`)
  const csvLines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (csvLines.length >= 1) {
    const firstCols = parseCsvLine(csvLines[0]).map((c) => c.toLowerCase());
    const hasHeader = firstCols.some((c) => /title|track|song|name|artist/.test(c));
    const titleIdx = Math.max(0, firstCols.findIndex((c) => /title|track|song/.test(c)));
    const artistIdx = firstCols.findIndex((c) => /artist|singer|creator/.test(c));
    const albumIdx = firstCols.findIndex((c) => /album|collection/.test(c));

    const dataRows = hasHeader ? csvLines.slice(1) : csvLines;
    const tracks: ParsedImportedPlaylist['tracks'] = [];
    for (const row of dataRows) {
      const cols = parseCsvLine(row);
      const t = (cols[hasHeader ? titleIdx : 0] || '').trim();
      const a = (cols[hasHeader ? (artistIdx >= 0 ? artistIdx : 1) : 1] || 'Unknown Artist').trim();
      const alb = hasHeader && albumIdx >= 0 ? (cols[albumIdx] || '').trim() : (cols[2] || '').trim();
      if (t) {
        tracks.push({ title: t, artist: a || 'Unknown Artist', album: alb || undefined });
      }
    }
    if (tracks.length > 0) {
      const baseName = filename.replace(/\.[^/.]+$/, '').trim() || 'Imported CSV Playlist';
      return { name: baseName, tracks };
    }
  }

  return null;
}

