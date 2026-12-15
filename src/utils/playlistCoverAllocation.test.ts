import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYLIST_COVER_TEMPLATES,
  assignUniqueCoverTemplates,
  formatCoverTitleLines,
  getCoverPalette,
  getCoverPlateUrl,
  resolvePlaylistCoverConfig,
} from './playlistCoverAllocation';

test('PLAYLIST_COVER_TEMPLATES defines all 10 distinct matte vector templates', () => {
  assert.equal(PLAYLIST_COVER_TEMPLATES.length, 10);
  const uniqueIds = new Set(PLAYLIST_COVER_TEMPLATES.map((t) => t.id));
  assert.equal(uniqueIds.size, 10);
});

test('getCoverPlateUrl maps all 10 templates to /covers/*.png with echoes -> /covers/echo.png', () => {
  assert.equal(getCoverPlateUrl('echoes'), '/covers/echo.png');
  assert.equal(getCoverPlateUrl('ripples'), '/covers/ripples.png');
  assert.equal(getCoverPlateUrl('ramp'), '/covers/ramp.png');
  assert.equal(getCoverPlateUrl('isometric'), '/covers/isometric.png');
  for (const tpl of PLAYLIST_COVER_TEMPLATES) {
    assert.match(getCoverPlateUrl(tpl.id), /^\/covers\/[a-z]+\.png$/);
  }
});

test('getCoverPalette returns exact Dark Mode and Light Mode hex palettes for burgundy and dark studio themes', () => {
  const darkBurgundy = getCoverPalette('burgundy', false);
  assert.equal(darkBurgundy.bg, '#450F18');
  assert.equal(darkBurgundy.strokePrimary, '#B66773');
  assert.equal(darkBurgundy.text, '#EFE3D5');

  const darkStudio = getCoverPalette('dark', false);
  assert.equal(darkStudio.bg, '#151214');
  assert.equal(darkStudio.strokePrimary, '#A05A66');
  assert.equal(darkStudio.text, '#EFE3D5');

  const lightBurgundy = getCoverPalette('burgundy', true);
  assert.equal(lightBurgundy.bg, '#ECDCE0');
  assert.equal(lightBurgundy.strokePrimary, '#7B2436');
  assert.equal(lightBurgundy.text, '#380D16');

  const lightStudio = getCoverPalette('dark', true);
  assert.equal(lightStudio.bg, '#E9E5E6');
  assert.equal(lightStudio.strokePrimary, '#5A494E');
  assert.equal(lightStudio.text, '#1F181A');
});

test('assignUniqueCoverTemplates gives distinct covers to up to 10 folders/mixes with zero duplicates', () => {
  const items = [
    { id: 'folder-Gujarati', title: 'Gujarati' },
    { id: 'folder-Hindi', title: 'Hindi' },
    { id: 'folder-Asian', title: 'Asian' },
    { id: 'folder-English', title: 'English' },
    { id: 'mix-heavy', title: 'Heavy Rotation' },
    { id: 'mix-echoes', title: 'Desi & Folk Echoes' },
    { id: 'mix-freq', title: 'After Hours' },
    { id: 'mix-phase', title: 'Kinetic Drive' },
    { id: 'mix-tempo', title: 'Gym / High Energy' },
    { id: 'mix-acoustic', title: 'Chill & Acoustic' },
  ];

  const assigned = assignUniqueCoverTemplates(items);
  const values = items.map((i) => assigned[i.id]);
  assert.equal(new Set(values).size, 10);
});

test('assignUniqueCoverTemplates avoids collisions even when items share identical semantic hints', () => {
  const items = [
    { id: 'pl-1', title: 'Hindi Classics' },
    { id: 'pl-2', title: 'Hindi Lo-Fi' },
    { id: 'pl-3', title: 'Hindi Roadtrip' },
    { id: 'pl-4', title: 'Hindi Acoustic' },
    { id: 'pl-5', title: 'Hindi Late Night' },
  ];

  const assigned = assignUniqueCoverTemplates(items);
  const values = items.map((i) => assigned[i.id]);
  assert.equal(new Set(values).size, 5);
});

test('assignUniqueCoverTemplates respects user overrides and prevents neighbors from duplicating them', () => {
  const items = [
    { id: 'folder-Hindi', title: 'Hindi' },
    { id: 'folder-Asian', title: 'Asian' },
    { id: 'folder-English', title: 'English' },
  ];
  const overrides = {
    'folder-Asian': { templateId: 'lattice' as const, theme: 'dark' as const },
  };
  const assigned = assignUniqueCoverTemplates(items, overrides);
  assert.equal(assigned['folder-Asian'], 'lattice');
  assert.notEqual(assigned['folder-Hindi'], 'lattice');
  assert.notEqual(assigned['folder-English'], 'lattice');
});

test('resolvePlaylistCoverConfig defaults to Burgundy Wash and preserves Dark Studio + custom image overrides', () => {
  const def = resolvePlaylistCoverConfig('folder-Hindi', 'Hindi', {}, {}, 'lattice');
  assert.equal(def.theme, 'burgundy');
  assert.equal(def.templateId, 'lattice');
  assert.equal(def.customImage, null);

  const custom = resolvePlaylistCoverConfig(
    'folder-Hindi',
    'Hindi',
    { 'folder-Hindi': { templateId: 'vinyl', theme: 'dark', customImage: null } },
    { 'folder-Hindi': 'data:image/png;base64,old' },
    'lattice'
  );
  assert.equal(custom.theme, 'dark');
  assert.equal(custom.templateId, 'vinyl');
  assert.equal(custom.customImage, null);
});

test('formatCoverTitleLines keeps short titles on 1 line and splits long multi-word titles cleanly', () => {
  assert.deepEqual(formatCoverTitleLines('Hindi'), ['HINDI']);
  assert.deepEqual(formatCoverTitleLines('Desi & Folk Echoes', 13, 2), ['DESI & FOLK', 'ECHOES']);
  assert.deepEqual(formatCoverTitleLines('Late Night Drive', 13, 2), ['LATE NIGHT', 'DRIVE']);
});
