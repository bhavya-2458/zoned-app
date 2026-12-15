import type {
  PlaylistCoverConfig,
  PlaylistCoverTemplateId,
  PlaylistCoverTheme,
} from '../types';

export interface PlaylistCoverTemplateMeta {
  id: PlaylistCoverTemplateId;
  label: string;
  tagline: string;
}

export const PLAYLIST_COVER_TEMPLATES: ReadonlyArray<PlaylistCoverTemplateMeta> = [
  { id: 'ripples', label: 'Ripples', tagline: 'Concentric arcs' },
  { id: 'lattice', label: 'Lattice', tagline: 'Stepped wave' },
  { id: 'wave', label: 'Wave', tagline: 'Flowing valley' },
  { id: 'ramp', label: 'Ramp', tagline: 'Rising grid' },
  { id: 'vinyl', label: 'Vinyl', tagline: 'Orbital grooves' },
  { id: 'echoes', label: 'Echoes', tagline: 'Elliptical rings' },
  { id: 'frequency', label: 'Frequency', tagline: 'Pin-dot stems' },
  { id: 'phase', label: 'Phase', tagline: 'Ribbon pinch' },
  { id: 'tempo', label: 'Tempo', tagline: 'Beat matrix' },
  { id: 'isometric', label: 'Isometric', tagline: 'Wireframe cube' },
] as const;

const TEMPLATE_IDS: readonly PlaylistCoverTemplateId[] = PLAYLIST_COVER_TEMPLATES.map((t) => t.id);
const VALID_TEMPLATE_SET = new Set<string>(TEMPLATE_IDS);

export interface CoverPalette {
  bg: string;
  strokePrimary: string;
  strokeSecondary: string;
  text: string;
}

const COVER_PLATE_FILENAMES: Record<PlaylistCoverTemplateId, string> = {
  ripples: 'ripples.png',
  lattice: 'lattice.png',
  wave: 'wave.png',
  ramp: 'ramp.png',
  vinyl: 'vinyl.png',
  echoes: 'echo.png',
  frequency: 'frequency.png',
  phase: 'phase.png',
  tempo: 'tempo.png',
  isometric: 'isometric.png',
};

export function getCoverPlateUrl(templateId: PlaylistCoverTemplateId): string {
  const fileName = COVER_PLATE_FILENAMES[templateId] || `${templateId}.png`;
  return `/covers/${fileName}`;
}

export function getCoverPalette(
  theme: PlaylistCoverTheme,
  lightMode = false
): CoverPalette {
  if (lightMode) {
    if (theme === 'dark') {
      return {
        bg: '#E9E5E6',
        strokePrimary: '#5A494E',
        strokeSecondary: '#7B686E',
        text: '#1F181A',
      };
    }
    return {
      bg: '#ECDCE0',
      strokePrimary: '#7B2436',
      strokeSecondary: '#9B485A',
      text: '#380D16',
    };
  }
  if (theme === 'dark') {
    return {
      bg: '#151214',
      strokePrimary: '#A05A66',
      strokeSecondary: '#7B424D',
      text: '#EFE3D5',
    };
  }
  return {
    bg: '#450F18',
    strokePrimary: '#B66773',
    strokeSecondary: '#8E4954',
    text: '#EFE3D5',
  };
}

export function isValidCoverTemplateId(val: unknown): val is PlaylistCoverTemplateId {
  return typeof val === 'string' && VALID_TEMPLATE_SET.has(val);
}

export function hashCoverSeed(seed: string): number {
  let hash = 2166136261;
  const clean = (seed || 'zoned').trim().toLowerCase();
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const SEMANTIC_TEMPLATE_HINTS: ReadonlyArray<[RegExp, PlaylistCoverTemplateId]> = [
  [/gujarati|garba|folk/i, 'ripples'],
  [/^hindi$|\bhindi\b|bollywood/i, 'lattice'],
  [/asian|j-?pop|k-?pop|anime|tokyo|seoul/i, 'wave'],
  [/^english$|\benglish\b|indie|pop/i, 'ramp'],
  [/heavy[\s_-]*rotation|rotation|vinyl|classic|liked/i, 'vinyl'],
  [/echo|desi|monsoon|late[\s_-]*night|after[\s_-]*hours|melancholy|sad/i, 'echoes'],
  [/frequency|chill|lofi|lo-fi|focus/i, 'frequency'],
  [/phase|drive|kinetic|drift|synth|rock/i, 'phase'],
  [/tempo|gym|energy|workout|party|hype|upbeat|feel[\s_-]*good/i, 'tempo'],
  [/acoustic|unplugged|isometric|ambient/i, 'isometric'],
];

/**
 * Deterministically picks a fitting default template for a single playlist/folder/mix key.
 */
export function getDefaultCoverTemplate(seed: string): PlaylistCoverTemplateId {
  const clean = (seed || '').trim();
  for (const [pattern, tpl] of SEMANTIC_TEMPLATE_HINTS) {
    if (pattern.test(clean)) return tpl;
  }
  const h = hashCoverSeed(clean || 'zoned');
  return TEMPLATE_IDS[h % TEMPLATE_IDS.length];
}

/**
 * Allocates templates deterministically across a visible shelf or grid so neighboring
 * folders, playlists, and mixes NEVER display duplicate cover graphics.
 * - Preserves user-chosen overrides first.
 * - Guarantees 100% distinct templates for up to 10 items, and never places duplicates adjacent when >10.
 */
export function assignUniqueCoverTemplates(
  items: ReadonlyArray<{ id: string; title?: string }>,
  overrides?: Record<string, PlaylistCoverConfig | undefined>
): Record<string, PlaylistCoverTemplateId> {
  const result: Record<string, PlaylistCoverTemplateId> = {};
  const usedInCycle = new Set<PlaylistCoverTemplateId>();
  let lastAssigned: PlaylistCoverTemplateId | null = null;

  // Pass 1: lock in explicit user-selected template overrides
  const overrideMap = new Map<string, PlaylistCoverTemplateId>();
  for (const item of items) {
    const cfg = overrides?.[item.id] || (item.title ? overrides?.[item.title] : undefined);
    if (cfg && isValidCoverTemplateId(cfg.templateId)) {
      overrideMap.set(item.id, cfg.templateId);
      usedInCycle.add(cfg.templateId);
    }
  }

  // Pass 2: assign in visible order with zero collisions in each 10-card cycle
  for (const item of items) {
    const locked = overrideMap.get(item.id);
    if (locked) {
      result[item.id] = locked;
      lastAssigned = locked;
      continue;
    }

    if (usedInCycle.size >= TEMPLATE_IDS.length) {
      usedInCycle.clear();
    }

    const preferred = getDefaultCoverTemplate(item.title || item.id);
    const startIdx = TEMPLATE_IDS.indexOf(preferred);
    let chosen: PlaylistCoverTemplateId = preferred;

    if (usedInCycle.has(preferred) || preferred === lastAssigned) {
      for (let offset = 1; offset <= TEMPLATE_IDS.length; offset++) {
        const candidate = TEMPLATE_IDS[(startIdx + offset) % TEMPLATE_IDS.length];
        if (!usedInCycle.has(candidate) && candidate !== lastAssigned) {
          chosen = candidate;
          break;
        }
      }
    }

    result[item.id] = chosen;
    usedInCycle.add(chosen);
    lastAssigned = chosen;
  }

  return result;
}

export interface ResolvedPlaylistCover {
  templateId: PlaylistCoverTemplateId;
  theme: PlaylistCoverTheme;
  customImage: string | null;
}

export function resolvePlaylistCoverConfig(
  id: string,
  title: string,
  configs?: Record<string, PlaylistCoverConfig>,
  legacyCovers?: Record<string, string>,
  allocatedTemplate?: PlaylistCoverTemplateId
): ResolvedPlaylistCover {
  const saved = configs?.[id] || configs?.[title];
  const legacyImg = legacyCovers?.[id] || legacyCovers?.[title] || null;

  const customImage =
    saved && saved.customImage !== undefined
      ? saved.customImage || null
      : legacyImg;

  const templateId =
    saved && isValidCoverTemplateId(saved.templateId)
      ? saved.templateId
      : allocatedTemplate || getDefaultCoverTemplate(title || id);

  const theme: PlaylistCoverTheme = saved?.theme === 'dark' ? 'dark' : 'burgundy';

  return { templateId, theme, customImage };
}

/**
 * Formats a dynamic playlist title cleanly in uppercase with balanced wrapping
 * so both short ("Hindi") and long ("Desi & Folk Echoes") names never clip.
 */
export function formatCoverTitleLines(
  rawTitle: string,
  maxCharsPerLine = 15,
  maxLines = 2
): string[] {
  const cleaned = String(rawTitle || 'ZONED')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  if (!cleaned) return ['ZONED'];
  if (maxLines <= 1 || cleaned.length <= maxCharsPerLine) {
    if (cleaned.length > maxCharsPerLine + 10) {
      return [`${cleaned.slice(0, maxCharsPerLine + 8).trim()}…`];
    }
    return [cleaned];
  }

  const words = cleaned.split(' ');
  if (words.length === 1) {
    if (cleaned.length > maxCharsPerLine + 4) {
      return [`${cleaned.slice(0, maxCharsPerLine + 2)}…`];
    }
    return [cleaned];
  }

  // Split into 2 balanced lines near midpoint, avoiding dangling connectors like '&' or '/'
  let bestSplit = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ');
    const right = words.slice(i).join(' ');
    const maxLen = Math.max(left.length, right.length);
    const diff = Math.abs(left.length - right.length);
    const danglingPenalty = /[&/\-–—]$/.test(left) ? 3 : 0;
    const score = maxLen * 2 + diff + danglingPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestSplit = i;
    }
  }

  let line1 = words.slice(0, bestSplit).join(' ');
  let line2 = words.slice(bestSplit).join(' ');
  const hardLimit = maxCharsPerLine + 5;
  if (line1.length > hardLimit) line1 = `${line1.slice(0, hardLimit - 1).trim()}…`;
  if (line2.length > hardLimit) line2 = `${line2.slice(0, hardLimit - 1).trim()}…`;

  return [line1, line2];
}
