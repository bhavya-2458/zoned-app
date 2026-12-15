import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupVideosBySeries,
  matchSoundtrackBridge,
  parseVideoFilename,
  srtToWebVtt,
} from './videoParser';
import { SEED_TRACKS, SEED_VIDEOS } from '../services/dataProvider';

test('parseVideoFilename parses S01E02 series episodes and cleans movie filenames', () => {
  const ep = parseVideoFilename('Tokyo.Rain.S01E02.1080p.WEB-DL.x265.mkv');
  assert.equal(ep.isEpisode, true);
  assert.equal(ep.seriesName, 'Tokyo Rain');
  assert.equal(ep.season, 1);
  assert.equal(ep.episode, 2);

  const movie = parseVideoFilename('Interstellar.2014.2160p.BluRay.HEVC.mp4');
  assert.equal(movie.isEpisode, false);
  assert.equal(movie.cleanTitle, 'Interstellar');
  assert.equal(movie.year, '2014');
});

test('groupVideosBySeries groups episodes under series collections and leaves movies standalone', () => {
  const { seriesGroups, movies } = groupVideosBySeries(SEED_VIDEOS);
  assert.equal(seriesGroups.length, 1);
  assert.equal(seriesGroups[0].name, 'Tokyo Rain');
  assert.equal(seriesGroups[0].episodes.length, 2);
  assert.equal(movies.length, 2);
});

test('srtToWebVtt converts comma decimals to WebVTT dots', () => {
  const vtt = srtToWebVtt('1\n00:00:01,250 --> 00:00:04,500\nHello world\n');
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:01.250 --> 00:00:04.500'));
});

test('matchSoundtrackBridge matches OST tracks from local music library', () => {
  const hits = matchSoundtrackBridge('Tokyo Rain', ['Shinjuku', 'Kaito'], SEED_TRACKS);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].title, 'Neon Shinjuku Drift');
});
