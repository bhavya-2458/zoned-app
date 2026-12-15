import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearRomanizeMemoryCache,
  hasJapaneseScript,
  romanizeLyricsSmart,
} from './romanizeLyricsAdapter';

test('hasJapaneseScript detects Japanese Kanji/Kana while excluding Hindi/Gujarati/Korean', () => {
  assert.equal(hasJapaneseScript(['君の中で赤と青の線']), true);
  assert.equal(hasJapaneseScript(['すずめの戸締まり']), true);
  assert.equal(hasJapaneseScript(['शाम के साए में']), false);
  assert.equal(hasJapaneseScript(['તારી આંખોમાં']), false);
  assert.equal(hasJapaneseScript(['서울의 밤']), false);
});

test('romanizeLyricsSmart keeps Hindi instant offline without calling /api/romanize-lyrics', async () => {
  clearRomanizeMemoryCache();
  let fetchCalled = false;
  const fakeFetch: typeof fetch = async () => {
    fetchCalled = true;
    throw new Error('Should not fetch for Hindi');
  };

  const res = await romanizeLyricsSmart('test/hindi', ['शाम के साए में'], fakeFetch);
  assert.equal(fetchCalled, false);
  assert.equal(res.engine, 'offline');
  assert.equal(res.lines.length, 1);
  assert.ok(/shaa?m/i.test(res.lines[0]));
});

test('romanizeLyricsSmart routes Japanese Kanji to /api/romanize-lyrics, caches in memory, and falls back offline if server fails', async () => {
  clearRomanizeMemoryCache();
  let calls = 0;
  const fakeFetch: typeof fetch = async (url) => {
    calls++;
    assert.equal(String(url), '/api/romanize-lyrics');
    return new Response(
      JSON.stringify({
        lines: ['kimi no naka de', 'kainarashite ita'],
        engine: 'kuromoji',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const first = await romanizeLyricsSmart(
    'test/suzume',
    ['君の中で', '飼い慣らしていた'],
    fakeFetch
  );
  assert.equal(first.engine, 'kuromoji');
  assert.equal(first.fromCache, false);
  assert.deepEqual(first.lines, ['kimi no naka de', 'kainarashite ita']);
  assert.equal(calls, 1);

  const second = await romanizeLyricsSmart(
    'test/suzume',
    ['君の中で', '飼い慣らしていた'],
    fakeFetch
  );
  assert.equal(second.engine, 'kuromoji');
  assert.equal(second.fromCache, true);
  assert.equal(calls, 1);

  // Offline fallback on network error
  clearRomanizeMemoryCache();
  const failingFetch: typeof fetch = async () => {
    throw new Error('offline');
  };
  const fallback = await romanizeLyricsSmart('test/suzume-offline', ['すずめ'], failingFetch);
  assert.equal(fallback.engine, 'offline-fallback');
  assert.equal(fallback.lines.length, 1);
  assert.ok(/suzume/i.test(fallback.lines[0]));
});
