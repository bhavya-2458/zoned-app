import {
  getPersistedTranslation,
  savePersistedTranslation,
} from './dataProvider';

/**
 * Isolated Lyrics Translation Adapter (Clean Rewrite).
 *
 * All client-side translation requests go exclusively through this single module so swapping
 * `LYRICS_TRANSLATE_ENDPOINT` to a Cloudflare Worker URL later is a 1-line change.
 */
export const LYRICS_TRANSLATE_ENDPOINT = '/api/translate-lyrics';
export const LYRICS_TRANSLATE_MODEL = 'gemini-3.5-flash-lite';

export const TRANSLATE_TARGET_LANGUAGES = [
  'English',
  'Hindi',
  'Gujarati',
  'Hinglish',
  'Japanese',
  'Korean',
  'Spanish',
  'French',
  'German',
  'Arabic',
] as const;

export type TranslateTargetLanguage = (typeof TRANSLATE_TARGET_LANGUAGES)[number];

const LS_FALLBACK_PREFIX = 'zoned_lyrics_tx_v3:';
const memoryCache = new Map<string, string[]>();

export interface TranslateLyricsRequest {
  trackKey: string;
  lines: string[];
  targetLang?: TranslateTargetLanguage | string;
  trackTitle?: string;
  artist?: string;
}

export interface TranslateLyricsResponse {
  ok: boolean;
  lines: string[];
  fromCache: boolean;
  error?: string;
}

export function getTranslationCacheKey(trackKey: string, targetLang = 'English'): string {
  const cleanTrack = (trackKey || 'unknown').trim().toLowerCase();
  const cleanLang = (targetLang || 'English').trim().toLowerCase();
  return `${cleanTrack}:${cleanLang}`;
}

export function clearTranslationMemoryCache(): void {
  memoryCache.clear();
}

export function normalizeTranslatedLines(
  originals: string[],
  translated: unknown[] | null | undefined
): string[] {
  const arr = Array.isArray(translated) ? translated : [];
  return originals.map((orig, idx) => {
    const val = typeof arr[idx] === 'string' ? arr[idx].trim() : '';
    return val || orig;
  });
}

export function mapIndexedTranslations(
  originals: string[],
  translations: Array<{ index: number; translated: string }> | null | undefined
): string[] {
  const byIndex = new Map<number, string>();
  if (Array.isArray(translations)) {
    for (const item of translations) {
      if (item && typeof item.index === 'number' && typeof item.translated === 'string') {
        byIndex.set(Math.trunc(item.index), item.translated.trim());
      }
    }
  }
  return originals.map((orig, idx) => {
    const val = byIndex.get(idx);
    return val && val.length > 0 ? val : orig;
  });
}

async function readCachedTranslation(
  cacheKey: string,
  expectedLength: number
): Promise<string[] | null> {
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.length === expectedLength) return mem;

  const idb = await getPersistedTranslation(cacheKey);
  if (idb && idb.length === expectedLength) {
    memoryCache.set(cacheKey, idb);
    return idb;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${LS_FALLBACK_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === expectedLength) {
          const clean = parsed.map((v) => String(v ?? ''));
          memoryCache.set(cacheKey, clean);
          return clean;
        }
      }
    }
  } catch {
    // ignore storage read errors
  }

  return null;
}

async function writeCachedTranslation(cacheKey: string, lines: string[]): Promise<void> {
  memoryCache.set(cacheKey, lines);
  await savePersistedTranslation(cacheKey, lines);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${LS_FALLBACK_PREFIX}${cacheKey}`, JSON.stringify(lines));
    }
  } catch {
    // ignore quota errors
  }
}

export async function translateLyricsAdapter(
  req: TranslateLyricsRequest,
  fetchImpl: typeof fetch = fetch
): Promise<TranslateLyricsResponse> {
  const targetLanguage = String(req.targetLang || 'English').trim() || 'English';
  const lines = Array.isArray(req.lines) ? req.lines.map((l) => String(l ?? '')) : [];

  if (lines.length === 0) {
    return {
      ok: false,
      lines: [],
      fromCache: false,
      error: 'Load lyrics first before translating.',
    };
  }

  const cacheKey = getTranslationCacheKey(req.trackKey, targetLanguage);
  const cached = await readCachedTranslation(cacheKey, lines.length);
  if (cached) {
    return { ok: true, lines: cached, fromCache: true };
  }

  const indexedPayload = lines.map((text, index) => ({ index, text }));

  try {
    const res = await fetchImpl(LYRICS_TRANSLATE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lines: indexedPayload,
        targetLanguage,
        trackTitle: req.trackTitle || undefined,
        artist: req.artist || undefined,
      }),
    });

    const rawBody = await res.text().catch(() => '');
    let data: any = null;
    if (rawBody) {
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      const serverErr =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error.trim()
          : `HTTP ${res.status}: Translation request failed.`;
      return {
        ok: false,
        lines: [],
        fromCache: false,
        error: serverErr,
      };
    }

    const rawTranslations = Array.isArray(data?.translations) ? data.translations : [];
    if (!data || rawTranslations.length === 0) {
      const fallbackErr =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error.trim()
          : 'Translation response was empty or invalid.';
      return {
        ok: false,
        lines: [],
        fromCache: false,
        error: fallbackErr,
      };
    }

    const looksIndexed = rawTranslations.some(
      (item: unknown) =>
        item && typeof item === 'object' && typeof (item as any).index === 'number'
    );
    const mapped = looksIndexed
      ? mapIndexedTranslations(
          lines,
          rawTranslations as Array<{ index: number; translated: string }>
        )
      : normalizeTranslatedLines(lines, rawTranslations);
    await writeCachedTranslation(cacheKey, mapped);
    return { ok: true, lines: mapped, fromCache: false };
  } catch (err: any) {
    const detail = err?.message ? ` (${err.message})` : '';
    return {
      ok: false,
      lines: [],
      fromCache: false,
      error: `Translation network error${detail}.`,
    };
  }
}
