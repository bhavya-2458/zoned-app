import test from 'node:test';
import assert from 'node:assert/strict';
import { computePaletteFromRgba, toneMapPaletteForMode } from './colorPalette';

test('computePaletteFromRgba extracts 3 matte dark-calibrated hex tones from vibrant cover pixels', () => {
  // 4x4 synthetic cover with teal + warm crimson accents
  const data = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < 8; i++) {
    data[i * 4] = 28;
    data[i * 4 + 1] = 176;
    data[i * 4 + 2] = 192;
    data[i * 4 + 3] = 255;
  }
  for (let i = 8; i < 16; i++) {
    data[i * 4] = 214;
    data[i * 4 + 1] = 48;
    data[i * 4 + 2] = 92;
    data[i * 4 + 3] = 255;
  }

  const [c0, c1, c2] = computePaletteFromRgba(data);
  assert.match(c0, /^#[0-9a-f]{6}$/i);
  assert.match(c1, /^#[0-9a-f]{6}$/i);
  assert.match(c2, /^#[0-9a-f]{6}$/i);
  assert.notEqual(c0, c2);
});

test('computePaletteFromRgba falls back gracefully on empty transparent data', () => {
  const empty = new Uint8ClampedArray(16 * 4);
  const [c0, c1, c2] = computePaletteFromRgba(empty);
  assert.equal(c0, '#3B1520');
  assert.match(c1, /^#[0-9a-f]{6}$/i);
  assert.match(c2, /^#[0-9a-f]{6}$/i);
});

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

test('toneMapPaletteForMode produces high-luminance pastel wash in Light Mode and low-luminance moody wash in Dark Mode', () => {
  const sample: [string, string, string] = ['#461724', '#6E2439', '#0E0A0D'];
  const light = toneMapPaletteForMode(sample, true);
  const dark = toneMapPaletteForMode(sample, false);

  assert.match(light.topWash, /^#[0-9a-f]{6}$/i);
  assert.match(light.base, /^#[0-9a-f]{6}$/i);
  assert.match(dark.topWash, /^#[0-9a-f]{6}$/i);
  assert.match(dark.base, /^#[0-9a-f]{6}$/i);

  assert.ok(hexLuminance(light.base) > 220, 'Light base should stay soft alabaster-blush');
  assert.ok(hexLuminance(light.topWash) > 180, 'Light topWash should stay airy pastel');
  assert.ok(hexLuminance(dark.base) < 35, 'Dark base should stay deep matte obsidian');
  assert.ok(hexLuminance(dark.topWash) < 95, 'Dark topWash should stay moody and never neon');
});
