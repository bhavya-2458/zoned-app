import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_OUTBOUND_HOSTS = new Set([
  'itunes.apple.com',
  'rss.applemarketingtools.com',
  'lrclib.net',
  'api.tvmaze.com',
  'api.themoviedb.org',
  'www.omdbapi.com',
  'rest.opensubtitles.org',
  'en.wikipedia.org',
  'api.deezer.com',
]);

async function safeFetchJson(rawUrl: string, headers: Record<string, string> = {}, timeoutMs = 8000): Promise<any> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !ALLOWED_OUTBOUND_HOSTS.has(parsed.hostname)) {
    throw new Error(`Blocked outbound host: ${parsed.hostname}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'ZonedPWA/3.0 (legal-metadata-client)',
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeTrackQuery(raw: string): string {
  return (raw || '')
    .replace(/[\(\[\{【][^)\]}】]*[\)\]\}】]/g, ' ')
    .replace(/\b(official\s*video|official\s*audio|official\s*mv|lyric\s*video|lyrics|audio|video|hd|4k|8k|remastered|remaster|slowed|reverb|sped\s*up|full\s*song|full\s*version|op\s*\d+|ed\s*\d+|opening\s*\d+|ending\s*\d+|feat\.?.*|ft\.?.*|featuring.*)\b/gi, ' ')
    .replace(/\s*[-–—|~]\s*(official|lyric|audio|video|remaster).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeArtistName(raw: string): string {
  const cleaned = (raw || '')
    .replace(/\b(feat\.?|ft\.?|featuring|&|,|x)\b.*$/i, '')
    .replace(/[\(\[\{][^)\]\}]*[\)\]\}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.toLowerCase() === 'unknown artist') return '';
  return cleaned;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildMixCoverSvg(kind: string, slug: string, title: string, sub: string, theme: 'dark' | 'light' = 'dark'): string {
  const isVideo = kind === 'video';
  const isLight = theme === 'light';
  const pinnedVariants: Record<string, number> = {
    heavy_rotation: 0,
    after_hours: 5,
    desi_echoes: 8,
    kinetic_drive: 7,
    late_night: 4,
    high_energy: 6,
    gym: 6,
    chill: 5,
    acoustic: 10,
    feel_good: 3,
    upbeat: 8,
    focus: 11,
    heartbreak: 2,
    desi: 9,
    party: 1,
    anime: 7,
    folk: 0,
    rock: 6,
  };
  let hash = 2166136261;
  const seedStr = `${kind}:${slug}:${title}:${sub}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const absHash = Math.abs(hash >>> 0);
  const slugNorm = slug.toLowerCase().replace(/[^a-z0-9_]/g, '');
  const variant = slugNorm in pinnedVariants ? pinnedVariants[slugNorm] : absHash % 12;

  const palettes = isLight
    ? isVideo
      ? [
          { bg: '#E8DCE0', accent: '#6E354B', hi: '#6E354B', sec: '#D7C4CC', text: '#181416', hairline: 'rgba(110,53,75,0.16)' },
          { bg: '#E5D8DD', accent: '#5E3046', hi: '#5E3046', sec: '#D4BFC8', text: '#181416', hairline: 'rgba(94,48,70,0.16)' },
          { bg: '#EAE0E4', accent: '#753B48', hi: '#753B48', sec: '#DAC8CE', text: '#181416', hairline: 'rgba(117,59,72,0.16)' },
        ]
      : [
          { bg: '#E8DCE0', accent: '#7B1E30', hi: '#7B1E30', sec: '#DFCFD4', text: '#181416', hairline: 'rgba(123,30,48,0.16)' },
          { bg: '#DFCFD4', accent: '#6E2034', hi: '#6E2034', sec: '#D3BFC6', text: '#181416', hairline: 'rgba(110,32,52,0.16)' },
          { bg: '#EBE0E3', accent: '#852437', hi: '#852437', sec: '#DCC9CF', text: '#181416', hairline: 'rgba(133,36,55,0.16)' },
          { bg: '#E4D5DA', accent: '#661D2C', hi: '#661D2C', sec: '#D6C2C9', text: '#181416', hairline: 'rgba(102,29,44,0.16)' },
        ]
    : isVideo
    ? [
        { bg: '#121014', accent: '#6E354B', hi: '#B86B89', sec: '#3A1F2B', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#101216', accent: '#5A3650', hi: '#B07AA1', sec: '#272030', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#141112', accent: '#753B48', hi: '#C47B8C', sec: '#332026', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#0F1113', accent: '#543A4E', hi: '#A7849F', sec: '#221C24', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
      ]
    : [
        { bg: '#111014', accent: '#7B1E30', hi: '#C2465C', sec: '#36131C', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#121113', accent: '#6B2438', hi: '#B85B73', sec: '#2E161E', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#0F1115', accent: '#7A2932', hi: '#C7616B', sec: '#2B171B', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#141012', accent: '#661D2C', hi: '#B54B60', sec: '#2E1219', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#111216', accent: '#5C263B', hi: '#AD6480', sec: '#241720', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
        { bg: '#131110', accent: '#73282E', hi: '#BF626A', sec: '#30191B', text: '#F4F4F5', hairline: 'rgba(255,255,255,0.08)' },
      ];
  const pal = palettes[absHash % palettes.length];
  const safeTitle = escapeXml((title || slug || 'Zoned').slice(0, 26));
  const safeSub = escapeXml((sub || kind.toUpperCase()).slice(0, 28));
  const initial = escapeXml((title || slug || 'Z').trim().charAt(0).toUpperCase());

  const opA = isLight ? '0.24' : '0.32';
  const opB = isLight ? '0.34' : '0.38';

  const motifs: string[] = [
    `<circle cx="455" cy="155" r="145" fill="${pal.accent}" fill-opacity="${opA}"/><circle cx="455" cy="155" r="96" fill="none" stroke="${pal.hi}" stroke-opacity="${opB}" stroke-width="2"/><line x1="48" y1="368" x2="552" y2="368" stroke="${pal.hairline}" stroke-width="1.5"/>`,
    `<rect x="320" y="56" width="224" height="224" rx="20" fill="${pal.accent}" fill-opacity="${opA}" stroke="${pal.hi}" stroke-opacity="${opB}" stroke-width="2"/><rect x="366" y="102" width="132" height="132" rx="12" fill="none" stroke="${pal.hairline}" stroke-width="1.5"/>`,
    `<path d="M0 320 L600 160 L600 600 L0 600 Z" fill="${pal.accent}" fill-opacity="0.16"/><path d="M56 112 H260 M56 148 H200 M56 184 H140" stroke="${pal.hi}" stroke-opacity="0.46" stroke-width="4" stroke-linecap="round"/>`,
    `<circle cx="145" cy="145" r="92" fill="${pal.accent}" fill-opacity="${opA}"/><circle cx="475" cy="445" r="165" fill="${pal.sec}" fill-opacity="0.65"/><rect x="44" y="44" width="512" height="512" rx="20" fill="none" stroke="${pal.hairline}" stroke-width="1.5"/>`,
    `<g stroke="${pal.hi}" stroke-opacity="0.28" stroke-width="2" fill="none"><circle cx="300" cy="230" r="180"/><circle cx="300" cy="230" r="130"/><circle cx="300" cy="230" r="80"/></g><circle cx="300" cy="230" r="28" fill="${pal.accent}"/>`,
    `<path d="M52 290 Q175 130 300 260 T548 220" fill="none" stroke="${pal.hi}" stroke-opacity="0.52" stroke-width="5" stroke-linecap="round"/><path d="M52 330 Q175 170 300 300 T548 260" fill="none" stroke="${pal.accent}" stroke-opacity="0.42" stroke-width="3" stroke-linecap="round"/>`,
    `<rect x="52" y="56" width="120" height="290" rx="14" fill="${pal.sec}"/><rect x="192" y="106" width="120" height="240" rx="14" fill="${pal.accent}" fill-opacity="0.35"/><rect x="332" y="156" width="216" height="190" rx="14" fill="${pal.accent}" fill-opacity="0.18" stroke="${pal.hi}" stroke-opacity="0.26" stroke-width="2"/>`,
    `<polygon points="300,54 532,336 68,336" fill="${pal.accent}" fill-opacity="0.20" stroke="${pal.hi}" stroke-opacity="0.32" stroke-width="2"/><polygon points="300,116 462,312 138,312" fill="none" stroke="${pal.hairline}" stroke-width="1.5"/>`,
    `<g fill="${pal.accent}" fill-opacity="0.30"><rect x="64" y="88" width="44" height="180" rx="22"/><rect x="132" y="138" width="44" height="130" rx="22"/><rect x="200" y="64" width="44" height="204" rx="22" fill="${pal.hi}" fill-opacity="0.42"/><rect x="268" y="114" width="44" height="154" rx="22"/><rect x="336" y="164" width="44" height="104" rx="22"/></g>`,
    `<text x="415" y="295" text-anchor="middle" fill="${pal.accent}" fill-opacity="0.28" font-family="'Cormorant Upright', Georgia, serif" font-weight="700" font-size="270">${initial}</text><line x1="52" y1="364" x2="548" y2="364" stroke="${pal.hi}" stroke-opacity="0.3" stroke-width="2"/>`,
    `<rect x="64" y="64" width="220" height="220" rx="110" fill="${pal.sec}" stroke="${pal.hi}" stroke-opacity="0.3" stroke-width="2"/><rect x="220" y="128" width="220" height="220" rx="110" fill="${pal.accent}" fill-opacity="0.26" stroke="${pal.hairline}" stroke-width="1.5"/>`,
    `<path d="M52 80 L548 80 M52 130 L548 130 M52 180 L548 180 M52 230 L548 230 M52 280 L548 280" stroke="${pal.hairline}" stroke-width="1.5"/><rect x="320" y="80" width="228" height="200" rx="16" fill="${pal.accent}" fill-opacity="0.30"/>`,
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <rect width="600" height="600" fill="${pal.bg}"/>
  ${motifs[variant]}
  <text x="52" y="468" fill="${pal.text}" font-family="'Cormorant Upright', Georgia, 'Times New Roman', serif" font-weight="700" font-size="46">${safeTitle}</text>
  <text x="52" y="514" fill="${pal.hi}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="600" font-size="18" letter-spacing="3">${safeSub}</text>
</svg>`;
}

// Helper: Legal zero-key Wikipedia search + REST summary API for Indian/upcoming/world cinema titles
async function searchWikipediaMedia(query: string, kind: string): Promise<any[]> {
  try {
    const wikiHeaders = { 'User-Agent': 'ZonedPWA/3.0 (https://zoned.app)' };
    const suffix = kind === 'series' ? 'TV series' : 'film';
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      `${query} ${suffix}`
    )}&srlimit=6&format=json&origin=*`;
    const searchData = await safeFetchJson(searchUrl, wikiHeaders, 5500);
    const hits = (searchData?.query?.search || []).slice(0, 5);
    const results: any[] = [];

    await Promise.allSettled(
      hits.map(async (h: any) => {
        const pageTitle = String(h.title || '');
        if (!pageTitle) return;
        const summary = await safeFetchJson(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            pageTitle.replace(/\s+/g, '_')
          )}`,
          wikiHeaders,
          4500
        );
        const desc = String(summary?.description || '').toLowerCase();
        const extract = String(summary?.extract || '');
        const isPersonBio =
          /\b(actor|actress|filmmaker|director|singer|composer|screenwriter|producer|politician|cricketer|footballer|model|journalist|writer|musician)\b/i.test(
            desc
          ) || /\bis an? [a-z\s-]+(actor|actress|singer|filmmaker|director)\b/i.test(extract.slice(0, 140));
        if (isPersonBio) return;

        const isFilmOrSeries =
          /\b(film|movie|cinema|series|television|tv|anime|season|miniseries|drama|thriller|action|comedy)\b/i.test(
            `${desc} ${extract.slice(0, 220)}`
          );
        if (!isFilmOrSeries) return;

        const mediaKind: 'movie' | 'series' =
          /series|television|tv show|miniseries|sitcom|anime series/i.test(`${desc} ${extract.slice(0, 180)}`)
            ? 'series'
            : 'movie';
        if (kind !== 'all' && kind !== mediaKind) return;

        const yearMatch = `${desc} ${extract.slice(0, 160)}`.match(/\b(19\d{2}|20\d{2})\b/);
        const cleanTitle = pageTitle.replace(/\s*\([^)]*(film|series|TV|anime)[^)]*\)\s*$/i, '').trim();
        const poster =
          summary?.originalimage?.source ||
          summary?.thumbnail?.source ||
          `/api/mix_cover/video/${encodeURIComponent(cleanTitle)}?title=${encodeURIComponent(
            cleanTitle
          )}&sub=${encodeURIComponent(yearMatch ? `${yearMatch[1]} • ${mediaKind.toUpperCase()}` : mediaKind.toUpperCase())}`;

        results.push({
          id: `wiki-${summary?.pageid || encodeURIComponent(cleanTitle)}`,
          title: cleanTitle,
          kind: mediaKind,
          year: yearMatch ? yearMatch[1] : 'Upcoming',
          rating: '—',
          poster,
          summary: extract.slice(0, 420),
          genres: mediaKind === 'series' ? ['Series', 'Spotlight'] : ['Cinema', 'Spotlight'],
          director: summary?.description || '',
          cast: [],
          ottIndia: ['Theatrical / OTT'],
          source: 'wikipedia',
        });
      })
    );

    const qLower = query.trim().toLowerCase();
    results.sort((a, b) => {
      const aExact = a.title.toLowerCase().includes(qLower) ? 1 : 0;
      const bExact = b.title.toLowerCase().includes(qLower) ? 1 : 0;
      return bExact - aExact;
    });

    return results;
  } catch {
    return [];
  }
}

const FALLBACK_CHART_SONGS: Record<string, Array<{ title: string; artist: string; album: string; cover: string; previewUrl: string; duration: number }>> = {
  in: [
    { title: 'Kesariya', artist: 'Arijit Singh & Pritam', album: 'Brahmastra', cover: '/api/mix_cover/mood/desi?title=Kesariya&sub=INDIA%20TOP%2010', previewUrl: '', duration: 268 },
    { title: 'Apna Bana Le', artist: 'Arijit Singh', album: 'Bhediya', cover: '/api/mix_cover/mood/late_night?title=Apna%20Bana%20Le&sub=INDIA%20TOP%2010', previewUrl: '', duration: 261 },
    { title: 'Khalasi', artist: 'Aditya Gadhvi & Achint', album: 'Coke Studio Bharat', cover: '/api/mix_cover/mood/folk?title=Khalasi&sub=INDIA%20TOP%2010', previewUrl: '', duration: 254 },
    { title: 'Husn', artist: 'Anuv Jain', album: 'Husn - Single', cover: '/api/mix_cover/mood/chill?title=Husn&sub=INDIA%20TOP%2010', previewUrl: '', duration: 217 },
    { title: 'Tauba Tauba', artist: 'Karan Aujla', album: 'Bad Newz', cover: '/api/mix_cover/mood/party?title=Tauba%20Tauba&sub=INDIA%20TOP%2010', previewUrl: '', duration: 207 },
    { title: 'Tum Hi Ho', artist: 'Arijit Singh & Mithoon', album: 'Aashiqui 2', cover: '/api/mix_cover/mood/heartbreak?title=Tum%20Hi%20Ho&sub=INDIA%20TOP%2010', previewUrl: '', duration: 262 },
    { title: 'Softly', artist: 'Karan Aujla & Ikky', album: 'Making Memories', cover: '/api/mix_cover/mood/upbeat?title=Softly&sub=INDIA%20TOP%2010', previewUrl: '', duration: 155 },
    { title: 'Sajni', artist: 'Arijit Singh & Ram Sampath', album: 'Laapataa Ladies', cover: '/api/mix_cover/mood/acoustic?title=Sajni&sub=INDIA%20TOP%2010', previewUrl: '', duration: 170 },
    { title: 'Chaleya', artist: 'Arijit Singh & Shilpa Rao', album: 'Jawan', cover: '/api/mix_cover/mood/feel_good?title=Chaleya&sub=INDIA%20TOP%2010', previewUrl: '', duration: 200 },
    { title: 'Kun Faya Kun', artist: 'A.R. Rahman & Mohit Chauhan', album: 'Rockstar', cover: '/api/mix_cover/mood/focus?title=Kun%20Faya%20Kun&sub=INDIA%20TOP%2010', previewUrl: '', duration: 473 },
  ],
  jp: [
    { title: 'Idol', artist: 'YOASOBI', album: 'THE BOOK 3', cover: '/api/mix_cover/mood/anime?title=Idol&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 213 },
    { title: 'KICK BACK', artist: 'Kenshi Yonezu', album: 'LOST CORNER', cover: '/api/mix_cover/mood/rock?title=KICK%20BACK&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 193 },
    { title: 'Bling-Bang-Bang-Born', artist: 'Creepy Nuts', album: 'Mashle OST', cover: '/api/mix_cover/mood/party?title=Bling-Bang&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 169 },
    { title: 'Shinunoga E-Wa', artist: 'Fujii Kaze', album: 'HELP EVER HURT NEVER', cover: '/api/mix_cover/mood/late_night?title=Shinunoga%20E-Wa&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 185 },
    { title: 'Sparkle', artist: 'RADWIMPS', album: 'Your Name.', cover: '/api/mix_cover/mood/chill?title=Sparkle&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 408 },
    { title: 'Yoru ni Kakeru', artist: 'YOASOBI', album: 'THE BOOK', cover: '/api/mix_cover/mood/upbeat?title=Yoru%20ni%20Kakeru&sub=JAPAN%20TOP%2010', previewUrl: '', duration: 261 },
  ],
  us: [
    { title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', cover: '/api/mix_cover/mood/late_night?title=Blinding%20Lights&sub=USA%20TOP%2010', previewUrl: '', duration: 200 },
    { title: 'Birds of a Feather', artist: 'Billie Eilish', album: 'HIT ME HARD AND SOFT', cover: '/api/mix_cover/mood/chill?title=Birds%20of%20a%20Feather&sub=USA%20TOP%2010', previewUrl: '', duration: 210 },
    { title: 'Not Like Us', artist: 'Kendrick Lamar', album: 'Not Like Us - Single', cover: '/api/mix_cover/mood/high_energy?title=Not%20Like%20Us&sub=USA%20TOP%2010', previewUrl: '', duration: 274 },
    { title: 'Espresso', artist: 'Sabrina Carpenter', album: "Short n' Sweet", cover: '/api/mix_cover/mood/feel_good?title=Espresso&sub=USA%20TOP%2010', previewUrl: '', duration: 175 },
    { title: 'Die With A Smile', artist: 'Lady Gaga & Bruno Mars', album: 'Single', cover: '/api/mix_cover/mood/acoustic?title=Die%20With%20A%20Smile&sub=USA%20TOP%2010', previewUrl: '', duration: 251 },
  ],
};

function safeExtractJsonObject(rawText: string): any {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Invalid JSON returned by AI model');
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'web-beta', version: '3.0.0' });
  });

  // Geometric matte SVG covers (supports ?theme=light for warm matte Light Mode)
  app.get('/api/mix_cover/:kind/:slug', (req, res) => {
    const kind = String(req.params.kind || 'mood').slice(0, 24);
    const slug = String(req.params.slug || 'mix').slice(0, 48);
    const title = String(req.query.title || slug);
    const sub = String(req.query.sub || kind.toUpperCase());
    const theme = req.query.theme === 'light' ? 'light' : 'dark';
    const svg = buildMixCoverSvg(kind, slug, title, sub, theme);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(svg);
  });

  // Gemini API (@google/genai) — Fast Multi-Language Lyrics Translation (gemini-3.5-flash-lite)
  const handleGeminiLyricsTransform = async (req: express.Request, res: express.Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          ok: false,
          error: 'Gemini API key is not configured in server secrets.',
        });
        return;
      }

      const body = req.body || {};
      const lines = Array.isArray(body.lines)
        ? body.lines.map((l: unknown) => String(l ?? '').slice(0, 300)).slice(0, 220)
        : [];
      const mode = body.mode === 'romanize' ? 'romanize' : 'translate';
      const targetLang = String(body.targetLang || 'English').slice(0, 40);

      if (lines.length === 0) {
        res.status(400).json({ ok: false, error: 'No lyric lines supplied.' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const targetLangInstruction =
        targetLang.toLowerCase() === 'hinglish'
          ? 'natural, conversational Hinglish (Hindi written in clean Latin/English alphabet)'
          : `natural, poetic ${targetLang}`;

      const prompt =
        mode === 'romanize'
          ? `Convert each lyric line below into clean, natural sing-along phonetic Latin-script romanization (for Japanese Kanji/Kana Romaji, Korean, Hindi, Gujarati, Arabic, etc.). Preserve word spacing cleanly so sing-along word timing aligns 1-to-1. If a line is already Latin script or instrumental ("♪" or empty), keep it intact. Return a JSON array of EXACTLY ${lines.length} strings in the exact same order.\n\nLines:\n${JSON.stringify(lines)}`
          : `Translate each lyric line below into ${targetLangInstruction}. Preserve emotional tone and rhythm. Keep instrumental markers ("♪" or empty lines) as-is. Return a JSON array of EXACTLY ${lines.length} strings in the exact same order.\n\nLines:\n${JSON.stringify(lines)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      });

      const rawText = (response.text || '[]').trim();
      let parsedArr: unknown = null;
      try {
        parsedArr = JSON.parse(rawText);
      } catch {
        const obj = safeExtractJsonObject(rawText);
        if (Array.isArray(obj?.lines)) parsedArr = obj.lines;
      }

      const resultLines: string[] = Array.isArray(parsedArr)
        ? parsedArr.map((x: unknown) => String(x ?? ''))
        : [];
      while (resultLines.length < lines.length) {
        resultLines.push(lines[resultLines.length]);
      }

      res.json({ ok: true, mode, targetLang, lines: resultLines.slice(0, lines.length) });
    } catch (err: any) {
      const rawMsg = String(err?.message || err || '');
      console.error('Gemini /api/gemini/lyrics error:', rawMsg);
      const label = req.body?.mode === 'romanize' ? 'Phonetic Romanize' : 'Lyrics Translate';
      let userReason = `${label} failed: upstream model error. Please retry.`;
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
        userReason = `${label} rate limit reached (429). Please wait a moment and try again.`;
      } else if (/403|PERMISSION_DENIED|API_KEY_INVALID|401/i.test(rawMsg)) {
        userReason = `${label} rejected the Gemini API key. Check Settings > Secrets.`;
      } else if (/404|NOT_FOUND/i.test(rawMsg)) {
        userReason = `${label} model (gemini-3.5-flash-lite) was not found for this key.`;
      } else if (/ENOTFOUND|ECONNREFUSED|fetch failed|network|timeout/i.test(rawMsg)) {
        userReason = `${label} could not reach Gemini API (network offline or timed out).`;
      }
      res.status(502).json({
        ok: false,
        error: userReason,
      });
    }
  };
  app.post('/api/gemini/lyrics', handleGeminiLyricsTransform);

  // Clean Lyrics Translation Endpoint (POST /api/translate-lyrics)
  // Uses @google/genai with gemini-3.5-flash-lite (single fallback to gemini-3.1-flash-lite-preview ONLY on 404)
  app.post('/api/translate-lyrics', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      console.error('[translate-lyrics] Missing GEMINI_API_KEY on server environment');
      res.status(503).json({
        error: 'Missing GEMINI_API_KEY on server environment',
      });
      return;
    }

    const body = req.body || {};
    const rawLines = Array.isArray(body.lines) ? body.lines : [];
    const targetLanguage = String(body.targetLanguage || body.targetLang || 'English')
      .trim()
      .slice(0, 48);
    const trackTitle = typeof body.trackTitle === 'string' ? body.trackTitle.trim().slice(0, 140) : '';
    const artist = typeof body.artist === 'string' ? body.artist.trim().slice(0, 140) : '';

    const inputTexts: string[] = rawLines.slice(0, 260).map((item: any) => {
      if (typeof item === 'string') return item.slice(0, 320);
      return String(item?.text ?? '').slice(0, 320);
    });

    if (inputTexts.length === 0) {
      res.status(400).json({ error: 'HTTP 400: No lyric lines supplied for translation.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const langDirective =
      targetLanguage.toLowerCase() === 'hinglish'
        ? 'natural, singable Hinglish (Hindi written cleanly in the Latin/English alphabet)'
        : `natural, poetic ${targetLanguage}`;

    const trackContext =
      trackTitle || artist
        ? `Song context: "${trackTitle || 'Unknown'}" by ${artist || 'Unknown'}.\n`
        : '';

    const prompt = [
      `Translate every lyric line into ${langDirective}.`,
      trackContext,
      'Rules:',
      `- Return a JSON object with a single key "translations" containing an array of EXACTLY ${inputTexts.length} strings in the exact same order.`,
      '- Preserve emotional tone, singable rhythm, and natural meaning.',
      '- Keep empty lines, instrumental markers (like "♪"), and vocalizations (like "Ru ru ru", "La la la", "Whoa") intact in their exact positions.',
      '- Do NOT merge, split, drop, or reorder lines.',
      '',
      `Input lines JSON (${inputTexts.length} items):\n${JSON.stringify(inputTexts)}`,
    ].join('\n');

    const invokeModel = async (modelName: string) =>
      ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['translations'],
          },
          maxOutputTokens: 8192,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
        },
      });

    const sanitizeJsonText = (raw: string): string => {
      let cleaned = String(raw || '').trim();
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      return cleaned;
    };

    const extractUpstreamErrorDetails = (err: any): { statusCode: number; cleanMessage: string; rawBody: string } => {
      const rawBody = String(err?.message || err || 'Unknown upstream error');
      let statusCode = Number(err?.status || err?.code || 0);
      let cleanMessage = rawBody;

      const jsonStart = rawBody.indexOf('{');
      const jsonEnd = rawBody.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd > jsonStart) {
        try {
          const parsedErr = JSON.parse(rawBody.slice(jsonStart, jsonEnd + 1));
          const inner = parsedErr?.error || parsedErr;
          if (!statusCode && Number.isFinite(Number(inner?.code))) {
            statusCode = Number(inner.code);
          }
          if (typeof inner?.message === 'string' && inner.message.trim()) {
            cleanMessage = inner.message.trim();
          }
        } catch {
          // keep rawBody if not valid JSON
        }
      }

      if (!statusCode) {
        if (/\b403\b|PERMISSION_DENIED/i.test(rawBody)) statusCode = 403;
        else if (/\b401\b|UNAUTHENTICATED|API_KEY_INVALID/i.test(rawBody)) statusCode = 401;
        else if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(rawBody)) statusCode = 429;
        else if (/\b404\b|NOT_FOUND/i.test(rawBody)) statusCode = 404;
      }

      return { statusCode, cleanMessage: cleanMessage.slice(0, 240), rawBody };
    };

    let modelUsed = 'gemini-3.5-flash-lite';
    try {
      let response;
      try {
        response = await invokeModel(modelUsed);
      } catch (primaryErr: any) {
        const primaryInfo = extractUpstreamErrorDetails(primaryErr);
        if (primaryInfo.statusCode === 404) {
          console.warn(
            `[translate-lyrics] ${modelUsed} returned 404 (${primaryInfo.cleanMessage}), falling back once to gemini-3.1-flash-lite-preview`
          );
          modelUsed = 'gemini-3.1-flash-lite-preview';
          response = await invokeModel(modelUsed);
        } else {
          throw primaryErr;
        }
      }

      const finishReason =
        response?.candidates?.[0]?.finishReason ||
        (response as any)?.promptFeedback?.blockReason ||
        'UNKNOWN';
      const rawText = typeof response.text === 'string' ? response.text : '';
      const cleanedText = sanitizeJsonText(rawText);

      let parsed: any = null;
      try {
        parsed = JSON.parse(cleanedText);
      } catch {
        parsed = safeExtractJsonObject(cleanedText);
      }

      let rawArray: unknown[] = [];
      if (Array.isArray(parsed?.translations)) {
        rawArray = parsed.translations;
      } else if (Array.isArray(parsed)) {
        rawArray = parsed;
      }

      // Normalize both string[] and legacy { index, translated }[] into aligned string[]
      const aligned: string[] = [];
      if (rawArray.length > 0) {
        const looksIndexed = rawArray.some(
          (item) => item && typeof item === 'object' && typeof (item as any).index === 'number'
        );
        if (looksIndexed) {
          const byIndex = new Map<number, string>();
          for (const item of rawArray) {
            if (item && typeof item === 'object' && typeof (item as any).index === 'number') {
              byIndex.set(Math.trunc((item as any).index), String((item as any).translated ?? '').trim());
            }
          }
          for (let i = 0; i < inputTexts.length; i++) {
            const val = byIndex.get(i);
            aligned.push(val && val.length > 0 ? val : inputTexts[i]);
          }
        } else {
          for (let i = 0; i < inputTexts.length; i++) {
            const entry = rawArray[i];
            const str =
              typeof entry === 'string'
                ? entry.trim()
                : entry && typeof entry === 'object'
                ? String((entry as any).translated ?? (entry as any).text ?? '').trim()
                : '';
            aligned.push(str.length > 0 ? str : inputTexts[i]);
          }
        }
      }

      if (aligned.length === 0) {
        console.error('[translate-lyrics] Empty/unparseable JSON from model:', {
          modelUsed,
          finishReason,
          lineCount: inputTexts.length,
          rawPreview: rawText.slice(0, 400),
        });
        res.status(502).json({
          error: `HTTP 502: Translation output invalid (${modelUsed}, finishReason=${finishReason}).`,
        });
        return;
      }

      res.json({
        model: modelUsed,
        targetLanguage,
        translations: aligned,
      });
    } catch (err: any) {
      const { statusCode, cleanMessage, rawBody } = extractUpstreamErrorDetails(err);
      console.error('[translate-lyrics] Upstream Gemini error:', {
        statusCode: statusCode || 502,
        modelUsed,
        upstreamMessage: cleanMessage,
        rawBody,
      });

      if (statusCode === 429) {
        res.status(429).json({
          error: `HTTP 429: ${cleanMessage}`,
        });
        return;
      }
      if (statusCode === 401 || statusCode === 403) {
        res.status(statusCode).json({
          error: `HTTP ${statusCode}: ${cleanMessage}`,
        });
        return;
      }
      if (statusCode === 404) {
        res.status(404).json({
          error: `HTTP 404: ${cleanMessage}`,
        });
        return;
      }
      res.status(502).json({
        error: `HTTP ${statusCode || 502}: ${cleanMessage}`,
      });
    }
  });

  // Full-Kanji Japanese Morphological Romanization Endpoint (POST /api/romanize-lyrics)
  // Lazy-initializes Kuromoji MeCab dictionary once in memory & caches converted lines for instant repeat plays.
  let kuroshiroInstancePromise: Promise<any> | null = null;
  const kuromojiLineCache = new Map<string, string>();
  const JAPANESE_SCRIPT_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/;

  const getKuroshiro = async () => {
    if (!kuroshiroInstancePromise) {
      kuroshiroInstancePromise = (async () => {
        const kuroshiroMod: any = await import('kuroshiro');
        const analyzerMod: any = await import('kuroshiro-analyzer-kuromoji');
        const KuroshiroCtor =
          kuroshiroMod?.default?.default || kuroshiroMod?.default || kuroshiroMod;
        const KuromojiAnalyzerCtor =
          analyzerMod?.default?.default || analyzerMod?.default || analyzerMod;
        const instance = new KuroshiroCtor();
        const dictPath = path.join(__dirname, 'node_modules', 'kuromoji', 'dict');
        await instance.init(new KuromojiAnalyzerCtor({ dictPath }));
        return instance;
      })().catch((err) => {
        kuroshiroInstancePromise = null;
        throw err;
      });
    }
    return kuroshiroInstancePromise;
  };

  const cleanRomajiSpacing = (text: string): string =>
    String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.\?!:;'"\)\]}、。！？])/g, '$1')
      .replace(/([(\[{「『])\s+/g, '$1')
      .trim();

  app.post('/api/romanize-lyrics', async (req, res) => {
    const body = req.body || {};
    const rawLines = Array.isArray(body.lines) ? body.lines : [];
    const inputTexts: string[] = rawLines.slice(0, 320).map((item: any) =>
      typeof item === 'string' ? item.slice(0, 320) : String(item?.text ?? '').slice(0, 320)
    );

    if (inputTexts.length === 0) {
      res.status(400).json({ error: 'No lyric lines supplied for romanization.' });
      return;
    }

    try {
      const kuroshiro = await getKuroshiro();
      const output: string[] = [];

      for (const rawLine of inputTexts) {
        const trimmed = rawLine.trim();
        if (!trimmed || !JAPANESE_SCRIPT_RE.test(trimmed)) {
          output.push(rawLine);
          continue;
        }
        const cached = kuromojiLineCache.get(trimmed);
        if (cached !== undefined) {
          output.push(cached);
          continue;
        }
        const converted = await kuroshiro.convert(trimmed, {
          to: 'romaji',
          mode: 'spaced',
          romajiSystem: 'hepburn',
        });
        const clean = cleanRomajiSpacing(converted) || rawLine;
        if (kuromojiLineCache.size >= 4000) {
          const oldest = kuromojiLineCache.keys().next().value;
          if (oldest !== undefined) kuromojiLineCache.delete(oldest);
        }
        kuromojiLineCache.set(trimmed, clean);
        output.push(clean);
      }

      res.json({
        ok: true,
        engine: 'kuromoji',
        lines: output,
      });
    } catch (err: any) {
      console.error('[romanize-lyrics] Kuromoji conversion error:', err?.message || err);
      res.status(500).json({
        error: `Japanese romanizer failed: ${err?.message || 'Unknown error'}`,
      });
    }
  });

  // Gemini API (@google/genai) — AI Word-Sync Transcription (gemini-3.5-transcribe)
  app.post('/api/lyrics/wordsync', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({ ok: false, error: 'AI service key is not configured on the server.' });
        return;
      }

      const body = req.body || {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const mimeType = typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/') ? body.mimeType : 'audio/mpeg';
      const lines = Array.isArray(body.lines) ? body.lines.slice(0, 180) : [];

      if (!audioBase64 || audioBase64.length < 32) {
        res.status(400).json({ ok: false, error: 'Vocal audio payload is required for AI Word-Sync.' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = `Transcribe the spoken/sung words in this audio with precise word-level timestamps in seconds. Reference lyric lines (preserve exact lyric timing windows where possible): ${JSON.stringify(
        lines.slice(0, 40).map((l: any) => l?.text || '')
      )}. Return ONLY valid JSON: { "words": [ { "word": "string", "start": 0.0, "end": 0.5 } ] }.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              words: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    start: { type: Type.NUMBER },
                    end: { type: Type.NUMBER },
                  },
                  required: ['word', 'start'],
                },
              },
            },
            required: ['words'],
          },
        },
      });

      const parsed = safeExtractJsonObject(response.text || '{}');
      const words = Array.isArray(parsed?.words)
        ? parsed.words
            .filter((w: any) => w && typeof w.word === 'string' && Number.isFinite(Number(w.start)))
            .map((w: any) => ({
              word: String(w.word),
              start: Number(w.start),
              end: Number.isFinite(Number(w.end)) ? Number(w.end) : Number(w.start) + 0.35,
            }))
        : [];

      res.json({ ok: true, words });
    } catch (err: any) {
      console.error('Gemini /api/lyrics/wordsync error:', err?.message || err);
      res.status(502).json({
        ok: false,
        error: err?.message ? `AI Word-Sync failed: ${err.message}` : 'AI Word-Sync unavailable right now.',
      });
    }
  });

  // Apple iTunes Search API (30s legal previews + albums + podcasts metadata)
  app.get('/api/itunes/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 140);
      const country = String(req.query.country || 'IN').replace(/[^a-zA-Z]/g, '').slice(0, 2) || 'IN';
      const rawEntity = String(req.query.entity || 'song').replace(/[^a-zA-Z]/g, '').slice(0, 20) || 'song';
      const entityMap: Record<string, string> = {
        song: 'song',
        album: 'album',
        podcast: 'podcast',
        movie: 'movie',
        musicartist: 'musicArtist',
      };
      const entity = entityMap[rawEntity.toLowerCase()] || 'song';
      const limit = Math.min(45, Math.max(1, Number(req.query.limit) || 20));

      if (!q) {
        res.json({ results: [] });
        return;
      }

      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=${country}&entity=${entity}&limit=${limit}`;
      const data = await safeFetchJson(url);
      const results = (data?.results || []).map((r: any) => ({
        id: String(r.trackId || r.collectionId || Math.random().toString(36).slice(2)),
        collectionId: r.collectionId ? String(r.collectionId) : undefined,
        trackCount: typeof r.trackCount === 'number' ? r.trackCount : undefined,
        wrapperType: r.wrapperType || entity,
        title: r.trackName || r.collectionName || 'Untitled',
        artist: r.artistName || 'Unknown Artist',
        album: r.collectionName || '',
        genre: r.primaryGenreName || 'Music',
        cover: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
        previewUrl: r.previewUrl || '',
        duration: Math.round((r.trackTimeMillis || 30000) / 1000),
        releaseYear: r.releaseDate ? String(r.releaseDate).slice(0, 4) : '',
        source: 'apple',
        viewUrl: r.trackViewUrl || r.collectionViewUrl || '',
      }));

      res.json({ results });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'iTunes search unavailable', results: [] });
    }
  });

  // Real Artist Bio & Metadata: Wikipedia REST Summary API + Apple iTunes Artist metadata
  app.get('/api/artist/about', async (req, res) => {
    const rawName = String(req.query.artist || req.query.name || '').trim().slice(0, 120);
    const rawTitle = String(req.query.title || '').trim().toLowerCase();
    const rawGenre = String(req.query.genre || '').trim().slice(0, 80);
    if (!rawName) {
      res.status(400).json({ error: 'Artist name is required' });
      return;
    }

    const cleanName = rawName.split(/[,&]|feat\.?|ft\.?/i)[0].trim() || rawName;
    let bio = '';
    let description = '';
    let wikiUrl = '';
    let thumbnail = '';
    let primaryGenre = rawGenre;
    let artistLinkUrl = '';

    const isRemixOrCover = (title: string) =>
      /\b(remix|slowed|reverb|sped\s*up|karaoke|instrumental|cover|tribute|lo-?fi\s+version|8d\s+audio)\b/i.test(title);

    const normalizeTitle = (title: string) =>
      title
        .toLowerCase()
        .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const tryWikiSummary = async (title: string): Promise<boolean> => {
      try {
        const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
        const data = await safeFetchJson(url, { Accept: 'application/json' }, 5000);
        if (data?.extract && data.type !== 'disambiguation' && data.type !== 'no-extract') {
          bio = String(data.extract).trim();
          description = String(data.description || '').trim();
          wikiUrl = String(data.content_urls?.desktop?.page || '');
          thumbnail = String(data.thumbnail?.source || data.originalimage?.source || '');
          return true;
        }
      } catch {
        // try next candidate
      }
      return false;
    };

    const [wikiDone, itunesResult, itunesArtistSongsRes] = await Promise.allSettled([
      (async () => {
        const candidates = [
          `${cleanName} (singer)`,
          `${cleanName} (musician)`,
          `${cleanName} (band)`,
          cleanName,
        ];
        for (const c of candidates) {
          if (await tryWikiSummary(c)) return;
        }
        try {
          const searchData = await safeFetchJson(
            `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`${cleanName} musician OR singer OR band`)}&utf8=1&format=json&srlimit=3`,
            {},
            4500
          );
          const firstTitle = searchData?.query?.search?.[0]?.title;
          if (firstTitle) await tryWikiSummary(firstTitle);
        } catch {
          // ignore
        }
      })(),
      safeFetchJson(
        `https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=musicArtist&limit=3`,
        {},
        5000
      ),
      safeFetchJson(
        `https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&country=IN&entity=song&limit=16`,
        {},
        5000
      ),
    ]);

    if (itunesResult.status === 'fulfilled') {
      const match =
        (itunesResult.value?.results || []).find(
          (r: any) => String(r.artistName || '').toLowerCase() === cleanName.toLowerCase()
        ) || itunesResult.value?.results?.[0];
      if (match) {
        primaryGenre = String(match.primaryGenreName || primaryGenre || '');
        artistLinkUrl = String(match.artistLinkUrl || '');
      }
    }

    const mapSong = (r: any, prefix: string) => ({
      id: `${prefix}-${r.trackId}`,
      title: String(r.trackName || ''),
      artist: String(r.artistName || ''),
      album: String(r.collectionName || ''),
      cover: String(r.artworkUrl100 || '').replace('100x100bb', '300x300bb'),
      previewUrl: r.previewUrl ? String(r.previewUrl) : undefined,
      duration: Math.round((Number(r.trackTimeMillis) || 30000) / 1000),
    });

    const curNormTitle = normalizeTitle(rawTitle);
    const seenArtist = new Set<string>(curNormTitle ? [curNormTitle] : []);
    const artistTracks: Array<ReturnType<typeof mapSong>> = [];
    if (itunesArtistSongsRes.status === 'fulfilled') {
      for (const r of itunesArtistSongsRes.value?.results || []) {
        const tName = String(r.trackName || '').trim();
        const aName = String(r.artistName || '').trim();
        if (!tName || !r.previewUrl) continue;
        if (!aName.toLowerCase().includes(cleanName.toLowerCase())) continue;
        const norm = normalizeTitle(tName);
        if (!norm || seenArtist.has(norm) || isRemixOrCover(tName)) continue;
        seenArtist.add(norm);
        if (!thumbnail && r.artworkUrl100) {
          thumbnail = String(r.artworkUrl100).replace('100x100bb', '600x600bb');
        }
        artistTracks.push(mapSong(r, 'art'));
        if (artistTracks.length >= 8) break;
      }
    }

    const similarTracks: Array<ReturnType<typeof mapSong>> = [];
    const similarQuery = primaryGenre && !/^unknown|other$/i.test(primaryGenre)
      ? `${primaryGenre} top songs`
      : `${cleanName} radio`;
    try {
      const simRes = await safeFetchJson(
        `https://itunes.apple.com/search?term=${encodeURIComponent(similarQuery)}&country=IN&entity=song&limit=20`,
        {},
        5000
      );
      const seenSim = new Set<string>(seenArtist);
      for (const r of simRes?.results || []) {
        const tName = String(r.trackName || '').trim();
        const aName = String(r.artistName || '').trim();
        if (!tName || !r.previewUrl) continue;
        if (aName.toLowerCase() === cleanName.toLowerCase()) continue;
        if (isRemixOrCover(tName)) continue;
        const norm = normalizeTitle(tName);
        if (!norm || seenSim.has(norm)) continue;
        seenSim.add(norm);
        similarTracks.push(mapSong(r, 'sim'));
        if (similarTracks.length >= 8) break;
      }
    } catch {
      // ignore
    }

    void wikiDone;
    res.json({
      name: cleanName,
      bio:
        bio ||
        (primaryGenre
          ? `${cleanName} is a ${primaryGenre} artist featured on Apple Music.`
          : `${cleanName} — explore tracks and discography below.`),
      photo: thumbnail,
      thumbnail,
      description,
      primaryGenre,
      wikiUrl,
      artistLinkUrl,
      artistTracks,
      similarTracks,
    });
  });

  // Live Autocomplete Search for Audio & Video Taste Profiles (+ Add with name + thumbnail)
  app.get('/api/taste/search', async (req, res) => {
    const mode = String(req.query.mode || 'music').toLowerCase();
    const kind = String(req.query.kind || 'artist').toLowerCase();
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (!q || q.length < 2) {
      res.json({ results: [] });
      return;
    }

    try {
      const results: Array<{ id: string; name: string; subtitle: string; image: string }> = [];
      const seen = new Set<string>();
      const pushUnique = (item: { id: string; name: string; subtitle: string; image: string }) => {
        const k = item.name.toLowerCase().trim();
        if (!k || seen.has(k)) return;
        seen.add(k);
        results.push(item);
      };

      if (mode === 'music') {
        const data = await safeFetchJson(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=IN&entity=song&limit=14`,
          {},
          5000
        );
        for (const r of data?.results || []) {
          const name = String(r.artistName || '').trim();
          if (!name) continue;
          pushUnique({
            id: `art-${r.artistId || name}`,
            name,
            subtitle: `${r.primaryGenreName || 'Artist'} • ${r.trackName || ''}`.trim(),
            image: String(r.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
          });
        }
      } else if (kind === 'people') {
        const [tvPeople, itunesPeople] = await Promise.allSettled([
          safeFetchJson(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(q)}`, {}, 5000),
          safeFetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=movie&limit=6`, {}, 4500),
        ]);
        if (tvPeople.status === 'fulfilled' && Array.isArray(tvPeople.value)) {
          for (const row of tvPeople.value.slice(0, 8)) {
            const p = row?.person;
            if (!p?.name) continue;
            pushUnique({
              id: `tvm-p-${p.id}`,
              name: p.name,
              subtitle: p.country?.name ? `Actor / Creator • ${p.country.name}` : 'Actor / Creator',
              image: p.image?.medium || p.image?.original || '',
            });
          }
        }
        if (itunesPeople.status === 'fulfilled') {
          for (const m of itunesPeople.value?.results || []) {
            if (m.artistName && String(m.artistName).toLowerCase().includes(q.toLowerCase())) {
              pushUnique({
                id: `dir-${m.artistName}`,
                name: String(m.artistName),
                subtitle: `Director • ${m.trackName || ''}`,
                image: String(m.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
              });
            }
          }
        }
      } else {
        // Video Titles (Movies + Series)
        const [tvShows, itunesMovies] = await Promise.allSettled([
          safeFetchJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, {}, 5000),
          safeFetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=IN&entity=movie&limit=8`, {}, 5000),
        ]);
        if (itunesMovies.status === 'fulfilled') {
          for (const m of itunesMovies.value?.results || []) {
            if (!m.trackName) continue;
            pushUnique({
              id: `mov-${m.trackId}`,
              name: String(m.trackName),
              subtitle: `Movie • ${String(m.releaseDate || '').slice(0, 4)} • ${m.primaryGenreName || ''}`,
              image: String(m.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
            });
          }
        }
        if (tvShows.status === 'fulfilled' && Array.isArray(tvShows.value)) {
          for (const row of tvShows.value.slice(0, 8)) {
            const s = row?.show;
            if (!s?.name) continue;
            pushUnique({
              id: `tv-${s.id}`,
              name: s.name,
              subtitle: `Series • ${String(s.premiered || '').slice(0, 4)} • ${(s.genres || []).slice(0, 2).join(', ')}`,
              image: s.image?.medium || s.image?.original || '',
            });
          }
        }
      }

      res.json({ results: results.slice(0, 10) });
    } catch {
      res.json({ results: [] });
    }
  });

  // Apple iTunes Album Tracklist Lookup
  app.get('/api/itunes/album/:id', async (req, res) => {
    const id = String(req.params.id || '').replace(/[^0-9]/g, '').slice(0, 24);
    if (!id) {
      res.status(400).json({ error: 'Invalid album id', tracks: [] });
      return;
    }
    try {
      const data = await safeFetchJson(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&country=IN`,
        {},
        6500
      );
      const rows = Array.isArray(data?.results) ? data.results : [];
      const col = rows.find((r: any) => r.wrapperType === 'collection') || rows[0];
      const tracks = rows
        .filter((r: any) => r.wrapperType === 'track')
        .map((r: any) => ({
          id: String(r.trackId || Math.random().toString(36).slice(2)),
          title: r.trackName || 'Track',
          artist: r.artistName || col?.artistName || 'Unknown Artist',
          album: r.collectionName || col?.collectionName || '',
          cover: (r.artworkUrl100 || col?.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
          previewUrl: r.previewUrl || '',
          duration: Math.round((r.trackTimeMillis || 30000) / 1000),
          viewUrl: r.trackViewUrl || '',
          source: 'apple',
        }));

      res.json({
        album: col
          ? {
              id: String(col.collectionId || id),
              title: col.collectionName || 'Album',
              artist: col.artistName || 'Artist',
              cover: (col.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
              genre: col.primaryGenreName || 'Music',
            }
          : null,
        tracks,
      });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Album lookup failed', tracks: [] });
    }
  });

  // Apple Country Charts RSS + 30s Preview Enrichment (supports ?limit=5 or ?limit=10; guaranteed authentic India storefront)
  app.get('/api/itunes/chart/:country', async (req, res) => {
    const code = String(req.params.country || 'in').toLowerCase().replace(/[^a-z]/g, '').slice(0, 2) || 'in';
    const label = String(req.query.label || code.toUpperCase()).slice(0, 48);
    const limit = Math.min(10, Math.max(5, Number(req.query.limit) || 5));

    try {
      const rssUrl = `https://rss.applemarketingtools.com/api/v2/${code}/music/most-played/${Math.max(10, limit)}/songs.json`;
      const rss = await safeFetchJson(rssUrl, {}, 6500);
      const feedCountry = String(rss?.feed?.country || '').toLowerCase();
      const rawItems = (rss?.feed?.results || []).slice(0, limit);

      // Guard against Apple RSS misrouting storefront locale (e.g. returning FR when IN requested)
      if (feedCountry && feedCountry !== code && !(code === 'gb' && feedCountry === 'uk')) {
        throw new Error(`Storefront mismatch: expected ${code}, got ${feedCountry}`);
      }

      const enriched = await Promise.all(
        rawItems.map(async (item: any, idx: number) => {
          const base = {
            rank: idx + 1,
            id: String(item.id || `${code}-${idx}`),
            title: item.name || 'Chart Track',
            artist: item.artistName || 'Artist',
            album: item.collectionName || '',
            cover: (item.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
            previewUrl: '',
            viewUrl: item.url || '',
            duration: 30,
          };
          try {
            const lookup = await safeFetchJson(
              `https://itunes.apple.com/lookup?id=${encodeURIComponent(base.id)}&country=${code.toUpperCase()}`,
              {},
              4500
            );
            const hit = lookup?.results?.[0];
            if (hit?.previewUrl) {
              base.previewUrl = hit.previewUrl;
              base.duration = Math.round((hit.trackTimeMillis || 30000) / 1000);
              base.viewUrl = hit.trackViewUrl || base.viewUrl;
              if (hit.artworkUrl100) base.cover = hit.artworkUrl100.replace('100x100bb', '600x600bb');
            }
          } catch {
            // Keep RSS metadata if lookup times out
          }
          return base;
        })
      );

      if (enriched.length > 0) {
        res.json({ country: code, label, tracks: enriched });
        return;
      }
      throw new Error('Empty RSS chart');
    } catch {
      try {
        const localizedQueryMap: Record<string, string> = {
          in: 'Arijit Singh',
          jp: 'YOASOBI',
          kr: 'NewJeans',
          fr: 'Stromae',
          br: 'Anitta',
          mx: 'Bad Bunny',
          gb: 'Dua Lipa',
          us: 'The Weeknd',
          de: 'Apache 207',
          es: 'Rosalia',
          au: 'Tame Impala',
          ng: 'Burna Boy',
          ca: 'Drake',
          it: 'Maneskin',
          ar: 'Bizarrap',
          se: 'Zara Larsson',
          id: 'Tulus',
          tr: 'Tarkan',
          za: 'Tyla',
          ph: 'SB19',
        };
        const secondaryQueryMap: Record<string, string> = {
          in: 'Bollywood',
          jp: 'J-Pop',
          kr: 'K-Pop',
          fr: 'French Pop',
          br: 'Sertanejo',
          mx: 'Musica Mexicana',
          gb: 'UK Pop',
          us: 'Pop',
          ng: 'Afrobeats',
        };
        const mapResults = (results: any[]) =>
          results
            .filter((r: any) => r?.trackName && r?.artistName)
            .map((r: any, idx: number) => ({
              rank: idx + 1,
              id: String(r.trackId || `${code}-${idx}`),
              title: r.trackName || 'Top Track',
              artist: r.artistName || 'Artist',
              album: r.collectionName || '',
              cover: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
              previewUrl: r.previewUrl || '',
              viewUrl: r.trackViewUrl || '',
              duration: Math.round((r.trackTimeMillis || 30000) / 1000),
            }));

        const term = localizedQueryMap[code] || `${label} hits`;
        const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${code.toUpperCase()}&entity=song&limit=${Math.max(limit, 10)}`;
        const data = await safeFetchJson(searchUrl, {}, 5500);
        let tracks = mapResults(data?.results || []);

        if (tracks.length < limit) {
          const fallbackTerm = secondaryQueryMap[code] || 'top hits';
          try {
            const extra = await safeFetchJson(
              `https://itunes.apple.com/search?term=${encodeURIComponent(fallbackTerm)}&country=${code.toUpperCase()}&entity=song&limit=${Math.max(limit, 10)}`,
              {},
              4500
            );
            const seen = new Set(tracks.map((t: any) => t.id));
            for (const item of mapResults(extra?.results || [])) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                tracks.push(item);
              }
            }
          } catch {
            // Keep primary tracks
          }
        }

        tracks = tracks.slice(0, limit).map((t: any, idx: number) => ({ ...t, rank: idx + 1 }));
        if (tracks.length > 0) {
          res.json({ country: code, label, tracks });
          return;
        }
      } catch {
        // Offline snapshot fallback
      }
      const fb = (FALLBACK_CHART_SONGS[code] || FALLBACK_CHART_SONGS.in).slice(0, limit).map((t, idx) => ({
        rank: idx + 1,
        id: `${code}-fb-${idx}`,
        ...t,
      }));
      res.json({ country: code, label, tracks: fb, fallback: true });
    }
  });

  // LRCLIB Reliable Auto-Find Lyrics Online
  app.get('/api/lyrics/autofind', async (req, res) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawArtist = String(req.query.artist || '').trim();
    const duration = Number(req.query.duration) || 0;

    const cleanTitle = sanitizeTrackQuery(rawTitle) || rawTitle;
    const cleanArtist = sanitizeArtistName(rawArtist);

    if (!cleanTitle) {
      res.status(400).json({ error: 'Missing track title' });
      return;
    }

    try {
      if (cleanArtist) {
        try {
          const getParams = new URLSearchParams({
            track_name: cleanTitle,
            artist_name: cleanArtist,
          });
          if (duration > 10) getParams.set('duration', String(Math.round(duration)));
          const hit = await safeFetchJson(`https://lrclib.net/api/get?${getParams.toString()}`, {}, 6000);
          if (hit?.syncedLyrics || hit?.plainLyrics) {
            res.json({
              ok: true,
              synced: Boolean(hit.syncedLyrics),
              raw: hit.syncedLyrics || hit.plainLyrics,
              matchedTitle: hit.trackName || cleanTitle,
              matchedArtist: hit.artistName || cleanArtist,
              duration: hit.duration || duration,
            });
            return;
          }
        } catch {
          // Proceed to search fallback
        }
      }

      const queries = [
        cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle,
        cleanTitle,
      ];

      for (const q of queries) {
        try {
          const list = await safeFetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {}, 6500);
          if (Array.isArray(list) && list.length > 0) {
            const withLyrics = list.filter((it: any) => it.syncedLyrics || it.plainLyrics);
            if (withLyrics.length > 0) {
              withLyrics.sort((a: any, b: any) => {
                const aSync = a.syncedLyrics ? 0 : 1;
                const bSync = b.syncedLyrics ? 0 : 1;
                if (aSync !== bSync) return aSync - bSync;
                if (duration > 10) {
                  return Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration);
                }
                return 0;
              });
              const best = withLyrics[0];
              res.json({
                ok: true,
                synced: Boolean(best.syncedLyrics),
                raw: best.syncedLyrics || best.plainLyrics,
                matchedTitle: best.trackName || cleanTitle,
                matchedArtist: best.artistName || cleanArtist,
                duration: best.duration || duration,
              });
              return;
            }
          }
        } catch {
          // Try next query variant
        }
      }

      res.json({ ok: false, synced: false, raw: '', error: 'No lyrics match found on LRCLIB.' });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err?.message || 'LRCLIB lookup failed.' });
    }
  });

  // LRCLIB Search (Discover By Lyrics & Choose Synced Version Picker)
  app.get('/api/lyrics/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 140);
    if (!q) {
      res.json({ results: [] });
      return;
    }
    try {
      const list = await safeFetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {}, 6500);
      const results = (Array.isArray(list) ? list : [])
        .filter((it: any) => it?.syncedLyrics || it?.plainLyrics)
        .slice(0, 20)
        .map((it: any) => {
          const previewLines = String(it.syncedLyrics || it.plainLyrics || '')
            .replace(/\[\d+:\d+(?:\.\d+)?\]/g, '')
            .replace(/<\d+:\d+(?:\.\d+)?>/g, '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 2);
          return {
            id: String(it.id || Math.random().toString(36).slice(2)),
            title: it.trackName || 'Untitled',
            artist: it.artistName || 'Unknown Artist',
            album: it.albumName || '',
            duration: Math.round(it.duration || 0),
            synced: Boolean(it.syncedLyrics),
            raw: it.syncedLyrics || it.plainLyrics || '',
            snippetLines: previewLines,
            snippet: previewLines.join(' \n '),
          };
        });
      res.json({ results });
    } catch (err: any) {
      res.status(502).json({ results: [], error: err?.message || 'LRCLIB search failed' });
    }
  });

  // Artist Info (Curious? Panel: bio + circular photo + 30s online previews)
  app.get('/api/artist_info', async (req, res) => {
    const name = sanitizeArtistName(String(req.query.name || ''));
    if (!name) {
      res.json({ name: '', bio: '', photo: '', similarTracks: [] });
      return;
    }

    let bio = '';
    let photo = '';
    let similarTracks: any[] = [];

    await Promise.allSettled([
      (async () => {
        const wiki = await safeFetchJson(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/\s+/g, '_'))}`,
          {},
          5000
        );
        if (wiki?.extract) bio = String(wiki.extract).slice(0, 620);
        if (wiki?.thumbnail?.source) photo = wiki.thumbnail.source;
      })(),
      (async () => {
        const itunes = await safeFetchJson(
          `https://itunes.apple.com/search?term=${encodeURIComponent(name)}&country=IN&entity=song&limit=10`,
          {},
          5500
        );
        const hits = itunes?.results || [];
        if (!photo && hits[0]?.artworkUrl100) {
          photo = hits[0].artworkUrl100.replace('100x100bb', '600x600bb');
        }
        similarTracks = hits.slice(0, 8).map((r: any) => ({
          id: String(r.trackId),
          title: r.trackName || 'Track',
          artist: r.artistName || name,
          album: r.collectionName || '',
          cover: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
          previewUrl: r.previewUrl || '',
          viewUrl: r.trackViewUrl || '',
          duration: Math.round((r.trackTimeMillis || 30000) / 1000),
          source: 'apple',
        }));
      })(),
    ]);

    res.json({
      name,
      bio: bio || `${name} — explore more tracks and similar previews below.`,
      photo,
      similarTracks,
    });
  });

  // Legal TVMaze Season & Episode Guide (metadata-only for Watch Page Series Online tab)
  app.get('/api/video/tvmaze/episodes', async (req, res) => {
    const title = String(req.query.title || '').trim().slice(0, 120);
    if (!title) {
      res.json({ show: null, seasons: {}, episodes: [] });
      return;
    }
    try {
      const searchHits = await safeFetchJson(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`,
        {},
        5500
      );
      const best = Array.isArray(searchHits) ? searchHits[0]?.show : null;
      if (!best?.id) {
        res.json({ show: null, seasons: {}, episodes: [] });
        return;
      }
      const rawEps = await safeFetchJson(
        `https://api.tvmaze.com/shows/${encodeURIComponent(String(best.id))}/episodes`,
        {},
        6000
      );
      const episodes = (Array.isArray(rawEps) ? rawEps : []).slice(0, 120).map((ep: any) => ({
        id: String(ep.id),
        season: Number(ep.season) || 1,
        number: Number(ep.number) || 1,
        name: ep.name || 'Episode',
        runtime: Number(ep.runtime) || 45,
        airdate: ep.airdate || '',
        summary: String(ep.summary || '').replace(/<[^>]+>/g, '').trim(),
        image: ep.image?.medium || ep.image?.original || best.image?.medium || '',
      }));

      res.json({
        show: {
          id: best.id,
          name: best.name,
          rating: best.rating?.average || null,
          network: best.webChannel?.name || best.network?.name || 'TVMaze',
          imdbId: best.externals?.imdb || '',
        },
        episodes,
        attribution: 'Data provided by TVMaze',
      });
    } catch (err: any) {
      res.json({ show: null, episodes: [], error: err?.message || 'TVMaze unavailable' });
    }
  });

  // Expanded Video Flip Deck (Movies + Series with live legal Apple iTunes + TVMaze posters)
  app.get('/api/video/flip_deck', async (req, res) => {
    const kind = String(req.query.kind || 'movie').toLowerCase() === 'series' ? 'series' : 'movie';
    const items: any[] = [];
    const seen = new Set<string>();

    const push = (it: any) => {
      if (!it?.title) return;
      const k = it.title.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      items.push(it);
    };

    try {
      if (kind === 'movie') {
        const queries = [
          { term: 'Sci-Fi Thriller', country: 'US' },
          { term: 'Hindi Bollywood Drama', country: 'IN' },
          { term: 'Christopher Nolan Denis Villeneuve', country: 'US' },
          { term: 'Anime Makoto Shinkai Studio Ghibli', country: 'US' },
        ];
        const settled = await Promise.allSettled(
          queries.map((q) =>
            safeFetchJson(
              `https://itunes.apple.com/search?term=${encodeURIComponent(q.term)}&country=${q.country}&entity=movie&limit=8`,
              {},
              5500
            )
          )
        );
        for (const r of settled) {
          if (r.status !== 'fulfilled') continue;
          for (const m of r.value?.results || []) {
            if (!m?.trackName || !m?.artworkUrl100) continue;
            push({
              id: `flip-m-${m.trackId}`,
              title: m.trackName,
              kind: 'movie',
              year: String(m.releaseDate || '').slice(0, 4),
              rating: '8.1',
              imdbRating: '8.1',
              poster: String(m.artworkUrl100).replace('100x100bb', '600x600bb'),
              summary: m.longDescription || m.shortDescription || '',
              genres: m.primaryGenreName ? [m.primaryGenreName, 'Cinema'] : ['Cinema'],
              director: m.artistName || '',
              cast: [],
              ottIndia: ['Apple TV', 'Prime Video IN'],
              previewUrl: m.previewUrl || '',
              source: 'itunes',
            });
          }
        }
      } else {
        const pages = [0, 1];
        const settled = await Promise.allSettled(
          pages.map((p) => safeFetchJson(`https://api.tvmaze.com/shows?page=${p}`, {}, 5500))
        );
        for (const r of settled) {
          if (r.status !== 'fulfilled') continue;
          const shows = Array.isArray(r.value) ? r.value : [];
          // Pick highly rated shows with posters
          const sorted = shows
            .filter((s: any) => s?.image?.original && (s?.rating?.average || 0) >= 7.8)
            .slice(0, 18);
          for (const s of sorted) {
            push({
              id: `flip-s-${s.id}`,
              title: s.name,
              kind: 'series',
              year: String(s.premiered || '').slice(0, 4),
              rating: s.rating?.average ? String(s.rating.average) : '8.2',
              imdbRating: s.rating?.average ? String(s.rating.average) : '8.2',
              imdbId: s.externals?.imdb || '',
              poster: s.image?.original || s.image?.medium || '',
              summary: String(s.summary || '').replace(/<[^>]+>/g, '').trim(),
              genres: Array.isArray(s.genres) && s.genres.length ? s.genres : ['Series'],
              director: s.webChannel?.name || s.network?.name || '',
              cast: [],
              ottIndia: [s.webChannel?.name || 'Netflix', 'JioHotstar'],
              source: 'tvmaze',
            });
          }
        }
      }
      res.json({ kind, items: items.slice(0, 32), attribution: kind === 'series' ? 'TVMaze' : 'Apple iTunes' });
    } catch (err: any) {
      res.json({ kind, items: [], error: err?.message || 'Flip deck unavailable' });
    }
  });

  // Video Mode Legal Discover (TMDB/OMDb -> Zero-Key Apple iTunes IN+US + TVMaze + Wikipedia)
  app.get('/api/video/discover', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const kind = String(req.query.kind || req.query.type || 'all').toLowerCase();
    const tmdbKey = String(req.headers['x-tmdb-key'] || '').trim().slice(0, 128);
    const omdbKey = String(req.headers['x-omdb-key'] || '').trim().slice(0, 64);

    const items: any[] = [];
    const seen = new Set<string>();
    const pushUnique = (item: any) => {
      if (!item?.title) return;
      const k = `${String(item.title).toLowerCase()}-${item.kind || 'movie'}`;
      if (seen.has(k)) return;
      seen.add(k);
      items.push(item);
    };

    try {
      if (tmdbKey) {
        const endpoint = q
          ? `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(q)}&region=IN`
          : `https://api.themoviedb.org/3/trending/all/week?api_key=${encodeURIComponent(tmdbKey)}&region=IN`;
        try {
          const td = await safeFetchJson(endpoint, {}, 6000);
          for (const r of (td?.results || []).slice(0, 18)) {
            if (r.media_type === 'person') continue;
            const mediaKind = r.media_type === 'tv' || r.first_air_date ? 'series' : 'movie';
            if (kind !== 'all' && kind !== mediaKind) continue;
            pushUnique({
              id: `tmdb-${mediaKind}-${r.id}`,
              title: r.title || r.name || 'Untitled',
              kind: mediaKind,
              year: String(r.release_date || r.first_air_date || '').slice(0, 4),
              rating: r.vote_average ? Number(r.vote_average).toFixed(1) : '7.8',
              imdbRating: r.vote_average ? Number(r.vote_average).toFixed(1) : '7.8',
              poster: r.poster_path
                ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
                : `/api/mix_cover/video/${encodeURIComponent(r.title || r.name || 'film')}?title=${encodeURIComponent(r.title || r.name || 'Film')}`,
              summary: r.overview || '',
              genres: [],
              director: '',
              cast: [],
              ottIndia: ['Prime Video', 'Netflix', 'JioHotstar'],
              source: 'tmdb',
            });
          }
        } catch {
          // Fallback cleanly
        }
      }

      if (omdbKey && q) {
        try {
          const omdbSearch = await safeFetchJson(
            `https://www.omdbapi.com/?apikey=${encodeURIComponent(omdbKey)}&s=${encodeURIComponent(q)}`,
            {},
            4500
          );
          for (const r of (omdbSearch?.Search || []).slice(0, 6)) {
            const mediaKind = r.Type === 'series' ? 'series' : 'movie';
            if (kind !== 'all' && kind !== mediaKind) continue;
            pushUnique({
              id: `omdb-${r.imdbID}`,
              title: r.Title,
              kind: mediaKind,
              year: r.Year || '',
              rating: '—',
              imdbId: r.imdbID,
              poster:
                r.Poster && r.Poster !== 'N/A'
                  ? r.Poster
                  : `/api/mix_cover/video/${encodeURIComponent(r.Title)}?title=${encodeURIComponent(r.Title)}`,
              summary: `${r.Title} (${r.Year}).`,
              genres: [mediaKind === 'series' ? 'Series' : 'Cinema'],
              director: '',
              cast: [],
              ottIndia: ['Check OTT India'],
              source: 'omdb',
            });
          }
        } catch {
          // Non-fatal
        }
      }

      if (items.length < 12) {
        const promises: Promise<void>[] = [];
        if (kind === 'all' || kind === 'movie') {
          promises.push(
            (async () => {
              const movieTerm = q || 'Dune Interstellar Oppenheimer Inception';
              const [inRes, usRes] = await Promise.allSettled([
                safeFetchJson(
                  `https://itunes.apple.com/search?term=${encodeURIComponent(q || 'Hindi Bollywood')}&country=IN&entity=movie&limit=10`,
                  {},
                  5500
                ),
                safeFetchJson(
                  `https://itunes.apple.com/search?term=${encodeURIComponent(movieTerm)}&country=US&entity=movie&limit=10`,
                  {},
                  5500
                ),
              ]);
              const combined = [
                ...(inRes.status === 'fulfilled' ? inRes.value?.results || [] : []),
                ...(usRes.status === 'fulfilled' ? usRes.value?.results || [] : []),
              ];
              for (const r of combined) {
                if (!r?.trackName) continue;
                pushUnique({
                  id: `itunes-m-${r.trackId}`,
                  title: r.trackName,
                  kind: 'movie',
                  year: String(r.releaseDate || '').slice(0, 4),
                  rating: '8.0',
                  imdbRating: '8.0',
                  poster: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
                  summary: r.longDescription || r.shortDescription || '',
                  genres: r.primaryGenreName ? [r.primaryGenreName] : ['Cinema'],
                  director: r.artistName || '',
                  cast: [],
                  ottIndia: ['Apple TV', 'Prime Video IN'],
                  previewUrl: r.previewUrl || '',
                  source: 'itunes',
                });
              }
            })()
          );
        }

        if (kind === 'all' || kind === 'series') {
          promises.push(
            (async () => {
              const tvUrl = q
                ? `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`
                : `https://api.tvmaze.com/shows?page=0`;
              const data = await safeFetchJson(tvUrl, {}, 5500);
              const list = Array.isArray(data) ? data.slice(0, 12) : [];
              for (const entry of list) {
                const s = entry.show || entry;
                if (!s?.name) continue;
                pushUnique({
                  id: `tvmaze-s-${s.id}`,
                  title: s.name,
                  kind: 'series',
                  year: String(s.premiered || '').slice(0, 4),
                  rating: s.rating?.average ? String(s.rating.average) : '8.1',
                  imdbRating: s.rating?.average ? String(s.rating.average) : '8.1',
                  poster: s.image?.original || s.image?.medium || '',
                  summary: String(s.summary || '').replace(/<[^>]+>/g, '').trim(),
                  genres: Array.isArray(s.genres) && s.genres.length ? s.genres : ['Series'],
                  director: s.network?.name || s.webChannel?.name || '',
                  cast: [],
                  imdbId: s.externals?.imdb || '',
                  ottIndia: [s.webChannel?.name || 'Netflix', 'JioHotstar'],
                  source: 'tvmaze',
                });
              }
            })()
          );
        }

        if (q) {
          promises.push(
            (async () => {
              const wikiHits = await searchWikipediaMedia(q, kind);
              for (const w of wikiHits) {
                pushUnique(w);
              }
            })()
          );
        }

        await Promise.allSettled(promises);
      }

      if (omdbKey && q && items[0]) {
        try {
          const omdb = await safeFetchJson(
            `https://www.omdbapi.com/?apikey=${encodeURIComponent(omdbKey)}&t=${encodeURIComponent(items[0].title)}`,
            {},
            4500
          );
          if (omdb && omdb.Response === 'True') {
            items[0].imdbRating = omdb.imdbRating;
            items[0].imdbId = omdb.imdbID || items[0].imdbId;
            items[0].director = omdb.Director !== 'N/A' ? omdb.Director : items[0].director;
            items[0].cast = omdb.Actors && omdb.Actors !== 'N/A' ? omdb.Actors.split(',').map((s: string) => s.trim()) : items[0].cast;
            items[0].ratings = omdb.Ratings || [];
          }
        } catch {
          // Optional enrichment
        }
      }

      res.json({ items });
    } catch (err: any) {
      res.status(502).json({ items: [], error: err?.message || 'Video discover failed' });
    }
  });

  // Video Subtitles Search (OpenSubtitles public REST fallback)
  app.get('/api/video/subtitles/search', async (req, res) => {
    const query = String(req.query.query || '').trim().slice(0, 120);
    const lang = String(req.query.lang || 'eng').replace(/[^a-zA-Z]/g, '').slice(0, 5) || 'eng';
    if (!query) {
      res.json({ results: [] });
      return;
    }
    try {
      const url = `https://rest.opensubtitles.org/search/query-${encodeURIComponent(query)}/sublanguageid-${encodeURIComponent(lang)}`;
      const data = await safeFetchJson(url, { 'X-User-Agent': 'TemporaryUserAgent' }, 7000);
      const results = (Array.isArray(data) ? data : []).slice(0, 12).map((r: any) => ({
        name: r.SubFileName || 'Subtitle',
        lang: r.LanguageName || lang,
        downloads: r.SubDownloadsCnt || '',
        downloadUrl: r.SubDownloadLink || '',
      }));
      res.json({ results });
    } catch (err: any) {
      res.json({ results: [], note: `OpenSubtitles lookup unavailable: ${err?.message || 'offline'}` });
    }
  });

  // Strict JSON 404 guard for any unmatched /api/* route
  app.all('/api/*', (req, res) => {
    res.status(404).json({ ok: false, error: `Unknown API route: ${req.method} ${req.path}` });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8 still invokes transport.connect() inside /@vite/client even with ws: false;
    // disable that single call so hosted preview never hits a failing WebSocket handshake
    // while keeping updateStyle, createHotContext, and ErrorOverlay exports intact.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code
            .replace(/transport\.connect\(createHMRHandler\(handleMessage\)\);?/g, '/* HMR WebSocket disabled */')
            .replace(/console\.debug\("\[vite\] connecting\.\.\."\);?/g, '');
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
          return;
        }
      } catch {
        // Fall back to default Vite middleware on unexpected transform error
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zoned server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Zoned server:', err);
  process.exit(1);
});
