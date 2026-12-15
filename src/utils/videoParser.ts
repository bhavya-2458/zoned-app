import type { Track, VideoItem } from '../types';

export interface ParsedVideoMeta {
  cleanTitle: string;
  seriesName?: string;
  season?: number;
  episode?: number;
  isEpisode: boolean;
  year?: string;
}

export function parseVideoFilename(filename: string): ParsedVideoMeta {
  const stem = (filename || '').replace(/\.[^/.]+$/, '');
  const normalized = stem.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Match S01E02 / s1e2 / 1x02 / Season 1 Episode 2
  const epMatch =
    normalized.match(/^(.*?)\s*[sS](\d{1,2})\s*[eE](\d{1,3})\b/) ||
    normalized.match(/^(.*?)\s*(\d{1,2})x(\d{1,3})\b/) ||
    normalized.match(/^(.*?)\s*Season\s*(\d{1,2})\s*Episode\s*(\d{1,3})\b/i);

  const yearMatch = normalized.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : undefined;

  const stripJunk = (s: string) =>
    s
      .replace(/\b(2160p|1080p|720p|480p|4k|uhd|hdr|bluray|bdrip|webrip|web-dl|webdl|hdtv|x264|x265|hevc|10bit|aac|dts|dual\s*audio|hindi|english|esub|subbed|dubbed)\b.*$/gi, '')
      .replace(/[\(\[\{][^)\]\}]*[\)\]\}]/g, ' ')
      .replace(/\b(19\d{2}|20\d{2})\b/g, '')
      .replace(/[-–—]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  if (epMatch) {
    const seriesName = stripJunk(epMatch[1]) || 'Untitled Series';
    const season = parseInt(epMatch[2], 10);
    const episode = parseInt(epMatch[3], 10);
    return {
      cleanTitle: `${seriesName} — S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`,
      seriesName,
      season,
      episode,
      isEpisode: true,
      year,
    };
  }

  return {
    cleanTitle: stripJunk(normalized) || stem,
    isEpisode: false,
    year,
  };
}

export interface VideoSeriesGroup {
  name: string;
  poster: string;
  episodes: VideoItem[];
}

export function groupVideosBySeries(videos: VideoItem[]): {
  seriesGroups: VideoSeriesGroup[];
  movies: VideoItem[];
} {
  const map = new Map<string, VideoItem[]>();
  const movies: VideoItem[] = [];

  for (const v of videos) {
    if (v.kind === 'series' || v.seriesName) {
      const key = (v.seriesName || v.title).trim();
      const list = map.get(key) || [];
      list.push(v);
      map.set(key, list);
    } else {
      movies.push(v);
    }
  }

  const seriesGroups: VideoSeriesGroup[] = Array.from(map.entries()).map(([name, eps]) => {
    const sorted = [...eps].sort((a, b) => {
      const sa = a.season ?? 0;
      const sb = b.season ?? 0;
      if (sa !== sb) return sa - sb;
      return (a.episode ?? 0) - (b.episode ?? 0);
    });
    return {
      name,
      poster: sorted[0]?.poster || '',
      episodes: sorted,
    };
  });

  return { seriesGroups, movies };
}

/**
 * Converts SRT subtitle text into standard WebVTT format for HTML5 <track>.
 */
export function srtToWebVtt(srt: string): string {
  const cleaned = (srt || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) return 'WEBVTT\n\n';
  if (cleaned.startsWith('WEBVTT')) return cleaned;

  const converted = cleaned
    .replace(/\r\n/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${converted}\n`;
}

/**
 * Matches a movie/series against the user's Music library to power the Soundtrack Bridge.
 */
export function matchSoundtrackBridge(
  videoTitle: string,
  extraKeywords: string[] | undefined,
  tracks: Track[]
): Track[] {
  const tokens = [
    videoTitle,
    ...(extraKeywords || []),
  ]
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'from', 'part', 'movie', 'season'].includes(w));

  if (!tokens.length) return [];

  const scored = tracks
    .map((track) => {
      const hay = `${track.title} ${track.artist} ${track.album} ${track.genre}`.toLowerCase();
      let score = 0;
      if (hay.includes(videoTitle.toLowerCase())) score += 5;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { track, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 8).map((x) => x.track);
}
