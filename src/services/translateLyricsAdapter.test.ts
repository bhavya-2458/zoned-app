import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LYRICS_TRANSLATE_ENDPOINT,
  LYRICS_TRANSLATE_MODEL,
  TRANSLATE_TARGET_LANGUAGES,
  clearTranslationMemoryCache,
  getTranslationCacheKey,
  mapIndexedTranslations,
  normalizeTranslatedLines,
  translateLyricsAdapter,
} from './translateLyricsAdapter';
import { SEED_TRACKS, isDemoTrack, resolveLibraryTracks } from './dataProvider';
import type { Track } from '../types';

test('adapter targets /api/translate-lyrics with gemini-3.5-flash-lite and all 10 supported target languages', () => {
  assert.equal(LYRICS_TRANSLATE_ENDPOINT, '/api/translate-lyrics');
  assert.equal(LYRICS_TRANSLATE_MODEL, 'gemini-3.5-flash-lite');
  for (const lang of [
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
  ] as const) {
    assert.ok(TRANSLATE_TARGET_LANGUAGES.includes(lang));
  }
});

test('getTranslationCacheKey scopes cache per trackKey and normalized targetLang', () => {
  const k1 = getTranslationCacheKey('Hindi/Shaam-e-Sukoon', 'English');
  const k2 = getTranslationCacheKey('Hindi/Shaam-e-Sukoon', 'english ');
  const k3 = getTranslationCacheKey('Hindi/Shaam-e-Sukoon', 'Japanese');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.equal(k1, 'hindi/shaam-e-sukoon:english');
});

test('normalizeTranslatedLines and mapIndexedTranslations preserve exact line order and fall back per missing index', () => {
  const originals = ['Line 1', 'Line 2', 'Line 3'];
  assert.deepEqual(normalizeTranslatedLines(originals, ['Translated 1', '']), [
    'Translated 1',
    'Line 2',
    'Line 3',
  ]);
  assert.deepEqual(
    mapIndexedTranslations(originals, [
      { index: 2, translated: 'Third translated' },
      { index: 0, translated: 'First translated' },
    ]),
    ['First translated', 'Line 2', 'Third translated']
  );
});

test('translateLyricsAdapter sends indexed lines to /api/translate-lyrics, maps by index, and caches per language', async () => {
  clearTranslationMemoryCache();
  let calls = 0;
  let lastUrl = '';
  let lastPayload: any = null;
  const fakeFetch: typeof fetch = async (url, init) => {
    calls++;
    lastUrl = String(url);
    lastPayload = JSON.parse(String(init?.body || '{}'));
    const lang = lastPayload.targetLanguage;
    return new Response(
      JSON.stringify({
        translations:
          lang === 'Hinglish'
            ? [
                { index: 1, translated: 'Khamoshi bolti hai' },
                { index: 0, translated: 'Shaam ke saaye mein' },
              ]
            : [
                { index: 0, translated: 'In the evening shadows' },
                { index: 1, translated: 'Silence speaks softly' },
              ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const first = await translateLyricsAdapter(
    {
      trackKey: 'test/shaam',
      lines: ['शाम के साए में', 'खामोशी बोलती है'],
      targetLang: 'English',
      trackTitle: 'Shaam',
      artist: 'Test Artist',
    },
    fakeFetch
  );
  assert.equal(first.ok, true);
  assert.equal(lastUrl, '/api/translate-lyrics');
  assert.equal(lastPayload?.targetLanguage, 'English');
  assert.deepEqual(lastPayload?.lines, [
    { index: 0, text: 'शाम के साए में' },
    { index: 1, text: 'खामोशी बोलती है' },
  ]);
  assert.equal(first.fromCache, false);
  assert.deepEqual(first.lines, ['In the evening shadows', 'Silence speaks softly']);
  assert.equal(calls, 1);

  const second = await translateLyricsAdapter(
    {
      trackKey: 'test/shaam',
      lines: ['शाम के साए में', 'खामोशी बोलती है'],
      targetLang: 'English',
    },
    fakeFetch
  );
  assert.equal(second.ok, true);
  assert.equal(second.fromCache, true);
  assert.deepEqual(second.lines, ['In the evening shadows', 'Silence speaks softly']);
  assert.equal(calls, 1);

  // Switching to Hinglish hits backend once and maps out-of-order index items cleanly
  const hinglish = await translateLyricsAdapter(
    {
      trackKey: 'test/shaam',
      lines: ['शाम के साए में', 'खामोशी बोलती है'],
      targetLang: 'Hinglish',
    },
    fakeFetch
  );
  assert.equal(hinglish.ok, true);
  assert.equal(calls, 2);
  assert.equal(hinglish.fromCache, false);
  assert.deepEqual(hinglish.lines, ['Shaam ke saaye mein', 'Khamoshi bolti hai']);
});

test('translateLyricsAdapter surfaces exact server error message on 503 or 429 failure', async () => {
  clearTranslationMemoryCache();
  const fakeFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: 'Missing GEMINI_API_KEY on server environment' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });

  const res = await translateLyricsAdapter(
    {
      trackKey: 'test/error-case',
      lines: ['서울의 밤'],
      targetLang: 'English',
    },
    fakeFetch
  );
  assert.equal(res.ok, false);
  assert.equal(res.error, 'Missing GEMINI_API_KEY on server environment');
});

test('translateLyricsAdapter handles compact string[] translations array returned by server', async () => {
  clearTranslationMemoryCache();
  const fakeFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        translations: ['Your hand was still trembling', 'Inside the quiet dusk'],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const res = await translateLyricsAdapter(
    {
      trackKey: 'test/suzume-compact',
      lines: ['君の手はまだ震えていた', '静かな夕暮れの中で'],
      targetLang: 'English',
    },
    fakeFetch
  );
  assert.equal(res.ok, true);
  assert.deepEqual(res.lines, ['Your hand was still trembling', 'Inside the quiet dusk']);
});

test('resolveLibraryTracks strips all demo tracks whenever any real Drive or Local track exists', () => {
  assert.ok(SEED_TRACKS.every((t) => isDemoTrack(t)));

  // Empty first-run state falls back to SEED_TRACKS
  const emptyResolved = resolveLibraryTracks([]);
  assert.equal(emptyResolved.length, SEED_TRACKS.length);
  assert.ok(emptyResolved.every((t) => isDemoTrack(t)));

  // Real user Drive/Local track completely excludes every demo track
  const realDriveTrack: Track = {
    id: 'drive-real-1',
    key: 'English/Real Song',
    title: 'Real Song',
    artist: 'Real Artist',
    artists: ['Real Artist'],
    album: 'Real Album',
    genre: 'Pop',
    folder: 'English',
    duration: 210,
    cover: '/cover.png',
    moods: ['late_night'],
    source: 'drive',
    driveFileId: 'abc123',
  };

  const mixed = resolveLibraryTracks([...SEED_TRACKS, realDriveTrack]);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].id, 'drive-real-1');
  assert.equal(isDemoTrack(mixed[0]), false);
});
