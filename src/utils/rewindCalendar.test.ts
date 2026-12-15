import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBestuVarasDateIST,
  getUnlockedRewindYears,
  groupListeningHistory,
  isRewindYearUnlocked,
  pruneListeningHistory,
} from './rewindCalendar';

test('Bestu Varas IST calendar dates match Gujarati Diwali New Year table', () => {
  assert.equal(getBestuVarasDateIST(2025), '2025-10-22');
  assert.equal(getBestuVarasDateIST(2026), '2026-11-10');
  assert.equal(getBestuVarasDateIST(2027), '2027-10-30');
  assert.equal(getBestuVarasDateIST(2034), '2034-11-12');
});

test('isRewindYearUnlocked strictly hides ALL Rewind years before 2027-10-30 IST and unlocks on/after Bestu Varas 2027', () => {
  // Even on 2026-12-08, Rewind MUST remain strictly hidden until 2027-10-30 IST
  const dec2026 = new Date('2026-12-08T12:00:00Z');
  assert.equal(isRewindYearUnlocked(2025, dec2026), false);
  assert.equal(isRewindYearUnlocked(2026, dec2026), false);
  assert.equal(isRewindYearUnlocked(2027, dec2026), false);
  assert.deepEqual(getUnlockedRewindYears([2025, 2026, 2027], dec2026), []);

  // 2027-10-29 18:00 UTC is 2027-10-29 23:30 IST (still locked!)
  const before2027Unlock = new Date('2027-10-29T18:00:00Z');
  assert.equal(isRewindYearUnlocked(2027, before2027Unlock), false);
  assert.deepEqual(getUnlockedRewindYears([2026, 2027, 2028], before2027Unlock), []);

  // 2027-10-29 19:00 UTC is 2027-10-30 00:30 IST (2027 Bestu Varas unlocked!)
  const on2027Unlock = new Date('2027-10-29T19:00:00Z');
  assert.equal(isRewindYearUnlocked(2027, on2027Unlock), true);
  assert.equal(isRewindYearUnlocked(2028, on2027Unlock), false);
  assert.deepEqual(getUnlockedRewindYears([2026, 2027, 2028], on2027Unlock), [2027]);
});

test('pruneListeningHistory strips plays older than 72 hours and groups into Today/Yesterday/2 Days Ago', () => {
  const now = new Date('2026-12-07T18:00:00Z').getTime();
  const entries = [
    { trackKey: 'a', trackId: '1', title: 'A', artist: 'X', cover: '', playedAt: now - 3600_000, durationSec: 180 },
    { trackKey: 'b', trackId: '2', title: 'B', artist: 'Y', cover: '', playedAt: now - 30 * 3600_000, durationSec: 180 },
    { trackKey: 'c', trackId: '3', title: 'C', artist: 'Z', cover: '', playedAt: now - 55 * 3600_000, durationSec: 180 },
    { trackKey: 'old', trackId: '4', title: 'Old', artist: 'O', cover: '', playedAt: now - 75 * 3600_000, durationSec: 180 },
  ];
  const pruned = pruneListeningHistory(entries, now);
  assert.equal(pruned.length, 3);
  assert.equal(pruned.some((x) => x.trackKey === 'old'), false);

  const grouped = groupListeningHistory(entries, now);
  assert.equal(grouped.today.length, 1);
  assert.equal(grouped.yesterday.length, 1);
  assert.equal(grouped.twoDaysAgo.length, 1);
});
