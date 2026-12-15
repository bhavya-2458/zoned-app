import type { HistoryEntry } from '../types';

export const BESTU_VARAS_IST_DATES: Record<number, string> = {
  2025: '2025-10-22',
  2026: '2026-11-10',
  2027: '2027-10-30',
  2028: '2028-10-18',
  2029: '2029-11-06',
  2030: '2030-10-27',
  2034: '2034-11-12',
};

// Rewind strictly unlocks for the very first time on Bestu Varas 2027 (2027-10-30 IST).
// Zero Rewind cards, buttons, or archives appear anywhere in the app before this date.
export const MIN_REWIND_LAUNCH_YEAR = 2027;
export const MIN_REWIND_LAUNCH_IST = '2027-10-30';

const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the YYYY-MM-DD calendar date in IST (Asia/Kolkata, UTC+5:30).
 */
export function getISTDateString(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getISTYear(now: Date = new Date()): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return ist.getUTCFullYear();
}

/**
 * Returns the Bestu Varas (Gujarati New Year / Kartak Sud Ekam) unlock date in IST.
 * Uses exact lookup table and lunar-cycle synodic fallback for unlisted years.
 */
export function getBestuVarasDateIST(year: number): string {
  if (BESTU_VARAS_IST_DATES[year]) {
    return BESTU_VARAS_IST_DATES[year];
  }
  const anchorMs = Date.UTC(2025, 9, 22);
  const diffYears = year - 2025;
  const approxMonths = Math.round(diffYears * 12.368267);
  const approxDate = new Date(anchorMs + approxMonths * 29.530588 * 86400000);
  const m = approxDate.getUTCMonth() + 1;
  const d = approxDate.getUTCDate();
  if (m < 10 || (m === 10 && d < 15)) {
    return `${year}-10-25`;
  }
  if (m > 11 || (m === 11 && d > 16)) {
    return `${year}-11-05`;
  }
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Strictly checks whether a given year's Zoned Rewind is unlocked on or after Bestu Varas 2027 (2027-10-30 IST).
 * Any date before 2027-10-30 IST or any year before 2027 is strictly locked and hidden.
 */
export function isRewindYearUnlocked(year: number, now: Date = new Date()): boolean {
  const todayIST = getISTDateString(now);
  if (todayIST < MIN_REWIND_LAUNCH_IST) return false;
  if (year < MIN_REWIND_LAUNCH_YEAR) return false;
  const unlockIST = getBestuVarasDateIST(year);
  return todayIST >= unlockIST;
}

/**
 * Filters available Rewind years to ONLY unlocked years (returns empty array before 2027-10-30 IST).
 */
export function getUnlockedRewindYears(availableYears: number[], now: Date = new Date()): number[] {
  const todayIST = getISTDateString(now);
  if (todayIST < MIN_REWIND_LAUNCH_IST) return [];
  return [...new Set(availableYears)]
    .filter((y) => isRewindYearUnlocked(y, now))
    .sort((a, b) => b - a);
}

/**
 * Automatically prunes plays older than 72 hours.
 */
export function pruneListeningHistory(entries: HistoryEntry[], nowMs: number = Date.now()): HistoryEntry[] {
  const cutoff = nowMs - SEVENTY_TWO_HOURS_MS;
  return (entries || [])
    .filter((e) => typeof e.playedAt === 'number' && e.playedAt >= cutoff && e.playedAt <= nowMs + 60_000)
    .sort((a, b) => b.playedAt - a.playedAt);
}

export interface GroupedHistory {
  today: HistoryEntry[];
  yesterday: HistoryEntry[];
  twoDaysAgo: HistoryEntry[];
}

export function groupListeningHistory(entries: HistoryEntry[], nowMs: number = Date.now()): GroupedHistory {
  const pruned = pruneListeningHistory(entries, nowMs);
  const nowDayStart = new Date(nowMs);
  nowDayStart.setHours(0, 0, 0, 0);
  const todayStart = nowDayStart.getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;

  const grouped: GroupedHistory = { today: [], yesterday: [], twoDaysAgo: [] };
  for (const item of pruned) {
    if (item.playedAt >= todayStart) {
      grouped.today.push(item);
    } else if (item.playedAt >= yesterdayStart) {
      grouped.yesterday.push(item);
    } else {
      grouped.twoDaysAgo.push(item);
    }
  }
  return grouped;
}
