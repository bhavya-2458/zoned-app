import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignWordsToLrc,
  DEFAULT_LYRICS_LEAD_SEC,
  getActiveLyricIndex,
  getWordProgressList,
  isLatinScriptOnly,
  parseLrc,
  resolveEffectiveOffset,
  sanitizeForLyrics,
  serializeElrc,
  wrapPipLyricLines,
} from './lyricsEngine';

test('sanitizeForLyrics strips Official Video, Lyrics, OP numbers, feat., and remaster tags', () => {
  const res1 = sanitizeForLyrics('KICK BACK (Official Video) [OP 12] feat. Daiki Tsuneta', 'Kenshi Yonezu feat. Someone');
  assert.equal(res1.title, 'KICK BACK');
  assert.equal(res1.artist, 'Kenshi Yonezu');

  const res2 = sanitizeForLyrics('Bohemian Rhapsody - Remastered 2011 [Lyrics]', 'Queen');
  assert.equal(res2.title, 'Bohemian Rhapsody');
  assert.equal(res2.artist, 'Queen');
});

test('parseLrc parses sorted synced lines, ELRC inline word tags, and plain lyrics fallback', () => {
  const synced = parseLrc('[00:12.50]Second line\n[00:04.20]First line\n[00:18.00]');
  assert.equal(synced.synced, true);
  assert.equal(synced.hasWordSync, false);
  assert.equal(synced.lines.length, 3);
  assert.equal(synced.lines[0].text, 'First line');
  assert.equal(synced.lines[0].time, 4.2);
  assert.equal(synced.lines[2].text, '♪');

  const elrc = parseLrc('[00:05.00] <00:05.00>Velvet <00:05.60>midnight <00:06.25>rain');
  assert.equal(elrc.synced, true);
  assert.equal(elrc.hasWordSync, true);
  assert.equal(elrc.lines[0].text, 'Velvet midnight rain');
  assert.equal(elrc.lines[0].words?.length, 3);
  assert.equal(elrc.lines[0].words?.[1].time, 5.6);

  const roundTrip = serializeElrc(elrc.lines);
  assert.ok(roundTrip.includes('<00:05.60>midnight'));

  const plain = parseLrc('Line one\nLine two');
  assert.equal(plain.synced, false);
  assert.equal(plain.lines.length, 2);
});

test('alignWordsToLrc attaches ASR timestamps without overwriting original spelling', () => {
  const { lines } = parseLrc('[00:02.00]Neon lights over Shinjuku\n[00:06.00]Midnight drift');
  const aligned = alignWordsToLrc(lines, [
    { word: 'neon', start: 2.1, end: 2.5 },
    { word: 'lights', start: 2.6, end: 3.1 },
    { word: 'shinjuku', start: 4.1, end: 5.0 },
    { word: 'midnight', start: 6.2, end: 6.9 },
  ]);
  assert.equal(aligned[0].text, 'Neon lights over Shinjuku');
  assert.equal(aligned[0].words?.map((w) => w.text).join(' '), 'Neon lights over Shinjuku');
  assert.equal(aligned[0].words?.[0].time, 2.1);
  assert.equal(aligned[0].words?.[3].time, 4.1);
  assert.equal(aligned[1].words?.[0].time, 6.2);
});

test('isLatinScriptOnly skips pure English tracks and detects Japanese/Hindi scripts', () => {
  assert.equal(isLatinScriptOnly(['Midnight velvet skyline', 'Echoes in the rain']), true);
  assert.equal(isLatinScriptOnly(['ネオンの光が街を照らす']), false);
  assert.equal(isLatinScriptOnly(['शाम-ए-सुकून में खो गए हम']), false);
});

test('getWordProgressList uses ELRC word timestamps smoothly', () => {
  const { lines } = parseLrc('[00:05.00] <00:05.00>One <00:06.00>Two <00:07.00>Three');
  const list = getWordProgressList(lines[0], 8.0, 6.5);
  assert.equal(list[0].progress, 1);
  assert.equal(list[1].progress, 0.5);
  assert.equal(list[2].progress, 0);
});

test('resolveEffectiveOffset defaults to +0.15s and honors per-track offset override clamped to [-15, +15]', () => {
  assert.equal(resolveEffectiveOffset(undefined, undefined, 'a'), DEFAULT_LYRICS_LEAD_SEC);
  assert.equal(resolveEffectiveOffset(0.2, { 'song/a': -2.5 }, 'song/a'), -2.5);
  assert.equal(resolveEffectiveOffset(0.2, { 'song/a': 22.0 }, 'song/a'), 15);
  assert.equal(resolveEffectiveOffset(-19.0, {}, 'song/b'), -15);
});

test('getActiveLyricIndex applies +0.15s early lead-time accurately', () => {
  const { lines } = parseLrc('[00:05.00]Start\n[00:10.00]Next');
  assert.equal(getActiveLyricIndex(lines, 4.86, 0.15), 0);
  assert.equal(getActiveLyricIndex(lines, 4.8, 0.15), -1);
  assert.equal(getActiveLyricIndex(lines, 9.86, 0.15), 1);
});

import {
  classifyEditorialWords,
  encodeZonedShareCode,
  fisherYatesShuffle,
  getEditorialWordStates,
  getLyricLineEndTime,
  getWordTimingWeight,
  parseImportedPlaylist,
  shuffleQueuePreservingCurrent,
} from './lyricsEngine';

test('wrapPipLyricLines preserves EVERY word of a long lyric across 2-3 rows without truncation', () => {
  const longLine = 'Tracing every velvet heartbeat slowly across the quiet midnight windowpane tonight';
  const wrapped = wrapPipLyricLines(longLine, 26, 3);
  assert.ok(wrapped.length >= 2 && wrapped.length <= 3);
  assert.equal(wrapped.join(' '), longLine);
});

test('classifyEditorialWords applies 4-tier Termux hierarchy (sm/md/hero/serif) and non-consecutive dual heroes with different styles on 7+ word lines', () => {
  const shortEven = classifyEditorialWords(['Shadows', 'in', 'the', 'night'], 0);
  assert.equal(shortEven[1].tier, 'sm');
  assert.equal(shortEven[2].tier, 'sm');
  const shortHeroesEven = shortEven.filter((w) => w.tier === 'hero' || w.tier === 'serif');
  assert.equal(shortHeroesEven.length, 1);
  assert.equal(shortHeroesEven[0].tier, 'hero');

  const shortOdd = classifyEditorialWords(['Shadows', 'in', 'the', 'night'], 1);
  const shortHeroesOdd = shortOdd.filter((w) => w.tier === 'hero' || w.tier === 'serif');
  assert.equal(shortHeroesOdd.length, 1);
  assert.equal(shortHeroesOdd[0].tier, 'serif');

  const longRes = classifyEditorialWords(
    ['If', 'I', 'could', 'only', 'find', 'a', 'note', 'to', 'make', 'you', 'understand'],
    0
  );
  assert.equal(longRes[0].tier, 'sm');
  assert.equal(longRes[1].tier, 'sm');
  assert.equal(longRes[5].tier, 'sm');
  assert.equal(longRes[7].tier, 'sm');
  const heroIndices = longRes
    .map((w, idx) => ({ w, idx }))
    .filter(({ w }) => w.tier === 'hero' || w.tier === 'serif');
  assert.equal(heroIndices.length, 2);
  // Strictly non-consecutive
  assert.ok(Math.abs(heroIndices[0].idx - heroIndices[1].idx) >= 2);
  // Strictly DIFFERENT font styles (one hero sans, one serif italic)
  const styles = new Set(heroIndices.map(({ w }) => w.tier));
  assert.equal(styles.has('hero'), true);
  assert.equal(styles.has('serif'), true);
});

test('getWordTimingWeight gives shorter weight to stop words and longer weight to held/stretched vocals', () => {
  const stopW = getWordTimingWeight('the', 0, 5, 3.0);
  const contentW = getWordTimingWeight('understand', 2, 5, 3.0);
  const stretchedW = getWordTimingWeight('oooh', 3, 5, 3.0);
  assert.ok(stopW < contentW);
  assert.ok(stretchedW > contentW);
});

test('getEditorialWordStates hides future words until their timestamp arrives', () => {
  const { lines } = parseLrc('[00:05.00] <00:05.00>City <00:06.00>lights <00:07.00>fade');
  const states = getEditorialWordStates(lines[0], 8.0, 6.2, undefined, 0);
  assert.equal(states[0].revealed, true);
  assert.equal(states[1].revealed, true);
  assert.equal(states[2].revealed, false);
});

test('getLyricLineEndTime returns next line start time for A-B Loop Point B and track duration on final line', () => {
  const { lines } = parseLrc('[00:05.00]First line\n[00:11.50]Second line\n[00:18.00]Final line');
  assert.equal(getLyricLineEndTime(lines, 0, 210), 11.5);
  assert.equal(getLyricLineEndTime(lines, 1, 210), 18);
  assert.equal(getLyricLineEndTime(lines, 2, 210), 210);
});

test('fisherYatesShuffle shuffles across all folders without losing any items', () => {
  const library = [
    { id: '1', folder: 'English' },
    { id: '2', folder: 'Hindi' },
    { id: '3', folder: 'Asian' },
    { id: '4', folder: 'Gujarati' },
    { id: '5', folder: 'English' },
  ];
  let seed = 0.13;
  const deterministicRng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const shuffled = fisherYatesShuffle(library, deterministicRng);
  assert.equal(shuffled.length, library.length);
  assert.deepEqual(
    shuffled.map((x) => x.id).sort(),
    library.map((x) => x.id).sort()
  );
  assert.notEqual(
    shuffled.map((x) => x.id).join(','),
    library.map((x) => x.id).join(',')
  );
});

test('shuffleQueuePreservingCurrent keeps active track at 0 and genuinely randomizes remaining tracks', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const res = shuffleQueuePreservingCurrent(tracks, 1, () => 0.99);
  assert.equal(res.currentIndex, 0);
  assert.equal(res.queue[0].id, 'b');
  assert.equal(res.queue.length, 4);
  assert.notEqual(res.queue.slice(1).map((t) => t.id).join(','), 'a,c,d');
});

test('parseImportedPlaylist supports Zoned Share Code, CSV, and M3U formats', () => {
  const code = encodeZonedShareCode({
    name: 'Late Matte',
    tracks: [{ title: 'Midnight Velvet', artist: 'Nocturne District' }],
  });
  assert.ok(code.startsWith('ZONED1:'));
  const decoded = parseImportedPlaylist(code);
  assert.equal(decoded?.name, 'Late Matte');
  assert.equal(decoded?.tracks[0].title, 'Midnight Velvet');

  const csv = parseImportedPlaylist('Title,Artist,Album\nShaam-e-Sukoon,Aarav Mehra,Monsoon Letters', 'desi.csv');
  assert.equal(csv?.name, 'desi');
  assert.equal(csv?.tracks[0].artist, 'Aarav Mehra');

  const m3u = parseImportedPlaylist('#EXTM3U\n#EXTINF:210,Kaito & Yoru - Neon Shinjuku Drift\ntrack.mp3', 'anime.m3u');
  assert.equal(m3u?.name, 'anime');
  assert.equal(m3u?.tracks[0].title, 'Neon Shinjuku Drift');
});

