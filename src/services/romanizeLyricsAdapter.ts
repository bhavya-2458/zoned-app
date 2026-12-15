import {
  getPersistedRomanizedLyrics,
  savePersistedRomanizedLyrics,
} from './dataProvider';
import { romanizeOfflineLyrics } from '../utils/indicRomanizer';

export const LYRICS_ROMANIZE_ENDPOINT = '/api/romanize-lyrics';

const JAPANESE_SCRIPT_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/;
const romajiMemoryCache = new Map<string, string[]>();

export type RomanizeEngine = 'kuromoji' | 'offline' | 'offline-fallback';

export interface SmartRomanizeResult {
  lines: string[];
  engine: RomanizeEngine;
  fromCache: boolean;
}

export function clearRomanizeMemoryCache(): void {
  romajiMemoryCache.clear();
}

export function hasJapaneseScript(lines: string[]): boolean {
  return lines.some((line) => JAPANESE_SCRIPT_RE.test(line || ''));
}

function getCacheKey(trackKey: string): string {
  return (trackKey || 'unknown').trim().toLowerCase();
}

/**
 * Smart hybrid romanization router:
 * - Hindi, Gujarati, Korean, Cyrillic, Greek, Arabic: instant 100% offline client-side phonetic romanizer.
 * - Japanese (Kanji/Hiragana/Katakana): checks memory + IndexedDB first (100% offline on repeat plays),
 *   otherwise calls `/api/romanize-lyrics` (Kuromoji MeCab morphological analyzer) and persists permanently
 *   in IndexedDB. Falls back cleanly to offline client-side romanizer if unreachable.
 */
export async function romanizeLyricsSmart(
  trackKey: string,
  lines: string[],
  fetchImpl: typeof fetch = fetch
): Promise<SmartRomanizeResult> {
  const cleanLines = Array.isArray(lines) ? lines.map((l) => String(l ?? '')) : [];
  if (cleanLines.length === 0) {
    return { lines: [], engine: 'offline', fromCache: false };
  }

  // Non-Japanese scripts stay instant client-side offline
  if (!hasJapaneseScript(cleanLines)) {
    return {
      lines: romanizeOfflineLyrics(cleanLines),
      engine: 'offline',
      fromCache: false,
    };
  }

  const key = getCacheKey(trackKey);

  // 1) In-memory cache hit
  const mem = romajiMemoryCache.get(key);
  if (mem && mem.length === cleanLines.length) {
    return { lines: mem, engine: 'kuromoji', fromCache: true };
  }

  // 2) Permanent IndexedDB cache hit (works 100% offline on repeat plays!)
  const persisted = await getPersistedRomanizedLyrics(key);
  if (persisted && persisted.length === cleanLines.length) {
    romajiMemoryCache.set(key, persisted);
    return { lines: persisted, engine: 'kuromoji', fromCache: true };
  }

  // 3) Server-side Kuromoji MeCab morphological analyzer
  try {
    const res = await fetchImpl(LYRICS_ROMANIZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lines: cleanLines }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.lines) && data.lines.length === cleanLines.length) {
        const normalized = data.lines.map((line: unknown, idx: number) => {
          const val = typeof line === 'string' ? line.trim() : '';
          return val.length > 0 ? val : cleanLines[idx];
        });
        romajiMemoryCache.set(key, normalized);
        await savePersistedRomanizedLyrics(key, normalized);
        return { lines: normalized, engine: 'kuromoji', fromCache: false };
      }
    }
  } catch {
    // Fall through to offline client-side fallback
  }

  // 4) Graceful offline fallback if server is unreachable
  const fallback = romanizeOfflineLyrics(cleanLines);
  return { lines: fallback, engine: 'offline-fallback', fromCache: false };
}
