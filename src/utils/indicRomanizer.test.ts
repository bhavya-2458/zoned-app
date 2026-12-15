import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CJK_OFFLINE_ROMANIZE_CAPTION,
  hasCjkOrJapaneseScript,
  hasIndicScript,
  hasUncoveredCjkKanji,
  romanizeIndicLine,
  romanizeIndicLyrics,
  romanizeOfflineLine,
  romanizeOfflineLyrics,
} from './indicRomanizer';

test('hasIndicScript detects Devanagari, Gujarati, and Gurmukhi cleanly', () => {
  assert.equal(hasIndicScript(['Hello world']), false);
  assert.equal(hasIndicScript(['शाम के साए में']), true);
  assert.equal(hasIndicScript(['રંગતાળી રાત']), true);
  assert.equal(hasIndicScript(['ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ']), true);
});

test('romanizeIndicLine transliterates Devanagari (Hindi) cleanly offline', () => {
  const out = romanizeIndicLine('शाम के साए में खामोशी बोलती है');
  assert.match(out, /sham/i);
  assert.match(out, /ke/i);
  assert.match(out, /khamoshee|khamoshi/i);
  assert.equal(hasIndicScript([out]), false);
});

test('romanizeIndicLine transliterates Gujarati cleanly offline', () => {
  const out = romanizeIndicLine('રંગતાળી રાત આજ આંગણે આવી છે');
  assert.match(out, /rang/i);
  assert.match(out, /rat/i);
  assert.equal(hasIndicScript([out]), false);
});

test('romanizeIndicLine transliterates Gurmukhi (Punjabi) with addak & tippi', () => {
  const out = romanizeIndicLine('ਦਿਲ ਵਿੱਚ ਪਿਆਰ ਹੈ');
  assert.match(out, /dil/i);
  assert.match(out, /vicch|vich/i);
  assert.equal(hasIndicScript([out]), false);
});

test('romanizeIndicLyrics preserves line count and leaves Latin lines untouched', () => {
  const input = ['City lights dim', 'दिल के कोने में', 'રંગતાળી રાત'];
  const out = romanizeIndicLyrics(input);
  assert.equal(out.length, 3);
  assert.equal(out[0], 'City lights dim');
  assert.equal(hasIndicScript(out), false);
});

test('romanizeOfflineLine transliterates Korean Hangul, Japanese Kana, Cyrillic, Greek, and Arabic offline', () => {
  const ko = romanizeOfflineLine('서울의 밤 빛이 내려와');
  assert.match(ko, /seo|ul/i);
  assert.equal(/[\uAC00-\uD7A3]/.test(ko), false);

  const jp = romanizeOfflineLine('さくらがさいた');
  assert.match(jp, /sakuragasaita/i);
  assert.equal(/[\u3040-\u30FF]/.test(jp), false);

  const cy = romanizeOfflineLine('Привет мир');
  assert.match(cy, /privet mir/i);

  const gr = romanizeOfflineLine('καλημέρα');
  assert.match(gr, /kalimera/i);

  const ar = romanizeOfflineLine('سلام');
  assert.match(ar, /slam/i);
});

test('romanizeOfflineLine handles Japanese Kana digraphs, sokuon, prolonged vowels, and J-Pop Kanji compounds offline', () => {
  // Digraphs + sokuon + prolonged vowel
  const kana = romanizeOfflineLine('きっとスタートしよう ヴァイオリン');
  assert.match(kana, /kitto/i);
  assert.match(kana, /sutaato/i);
  assert.match(kana, /shiyou/i);
  assert.match(kana, /vaiorin/i);

  // Common J-Pop Kanji compounds & readings
  const lyric1 = romanizeOfflineLine('夜空の星を見上げて');
  assert.match(lyric1, /yozora/i);
  assert.match(lyric1, /hoshi/i);
  assert.match(lyric1, /miagete/i);

  const lyric2 = romanizeOfflineLine('君と見た未来の笑顔');
  assert.match(lyric2, /kimi/i);
  assert.match(lyric2, /mirai/i);
  assert.match(lyric2, /egao/i);

  assert.equal(hasCjkOrJapaneseScript(['夜空の星を見上げて']), true);
  assert.equal(hasCjkOrJapaneseScript(['शाम के साए में']), false);
  assert.match(CJK_OFFLINE_ROMANIZE_CAPTION, /Offline phonetic preview/i);
});

test('hasUncoveredCjkKanji distinguishes Han/Kanji from Kana/Hangul/Indic', () => {
  assert.equal(hasUncoveredCjkKanji(['서울의 밤', 'さくらがさいた', 'शाम के साए में']), false);
  assert.equal(hasUncoveredCjkKanji(['夜空の星を見上げて']), true);
  const out = romanizeOfflineLyrics(['서울의 밤', 'Hello']);
  assert.equal(out.length, 2);
  assert.equal(out[1], 'Hello');
});

