import test from 'node:test';
import assert from 'node:assert/strict';
import { extractId3CoverBytes, extractId3CoverDataUrl, extractId3Metadata, parseId3v2HeaderSize } from './id3Parser';

function buildSyntheticId3v23Apic(mime: string, imagePayload: Uint8Array): ArrayBuffer {
  const encoder = new TextEncoder();
  const mimeBytes = encoder.encode(mime);
  // APIC body: encoding(1) + mime + 0x00 + picType(1) + desc(0x00) + imagePayload
  const bodyLen = 1 + mimeBytes.length + 1 + 1 + 1 + imagePayload.length;
  const frameLen = 10 + bodyLen;
  const totalLen = 10 + frameLen;
  const buf = new ArrayBuffer(totalLen);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  // Header "ID3" v2.3.0
  bytes[0] = 0x49;
  bytes[1] = 0x44;
  bytes[2] = 0x33;
  bytes[3] = 3;
  bytes[4] = 0;
  bytes[5] = 0;
  // Synchsafe tag size
  bytes[6] = (frameLen >> 21) & 0x7f;
  bytes[7] = (frameLen >> 14) & 0x7f;
  bytes[8] = (frameLen >> 7) & 0x7f;
  bytes[9] = frameLen & 0x7f;

  // Frame "APIC"
  bytes[10] = 0x41;
  bytes[11] = 0x50;
  bytes[12] = 0x49;
  bytes[13] = 0x43;
  view.setUint32(14, bodyLen, false);
  bytes[18] = 0;
  bytes[19] = 0;

  let p = 20;
  bytes[p++] = 0; // ISO-8859-1
  bytes.set(mimeBytes, p);
  p += mimeBytes.length;
  bytes[p++] = 0; // mime null
  bytes[p++] = 3; // front cover
  bytes[p++] = 0; // empty description null
  bytes.set(imagePayload, p);

  return buf;
}

test('parseId3v2HeaderSize reads exact synchsafe tag size from 10-byte header', () => {
  const fakeJpeg = new Uint8Array(128);
  fakeJpeg[0] = 0xff;
  fakeJpeg[1] = 0xd8;
  fakeJpeg[2] = 0xff;
  fakeJpeg[126] = 0xff;
  fakeJpeg[127] = 0xd9;
  const mp3Header = buildSyntheticId3v23Apic('image/jpeg', fakeJpeg);
  const first10 = mp3Header.slice(0, 10);
  const tagSize = parseId3v2HeaderSize(first10);
  assert.equal(tagSize, mp3Header.byteLength - 10);
});

test('extractId3CoverBytes extracts complete JPEG APIC artwork from ID3v2.3 header', () => {
  const fakeJpeg = new Uint8Array(64);
  fakeJpeg[0] = 0xff;
  fakeJpeg[1] = 0xd8;
  fakeJpeg[2] = 0xff;
  fakeJpeg[3] = 0xe0;
  for (let i = 4; i < fakeJpeg.length - 2; i++) fakeJpeg[i] = i;
  fakeJpeg[62] = 0xff;
  fakeJpeg[63] = 0xd9;

  const mp3Header = buildSyntheticId3v23Apic('image/jpeg', fakeJpeg);
  const res = extractId3CoverBytes(mp3Header);
  assert.ok(res);
  assert.equal(res.mimeType, 'image/jpeg');
  assert.equal(res.bytes.length, 64);
  assert.equal(res.bytes[0], 0xff);

  const dataUrl = extractId3CoverDataUrl(mp3Header);
  assert.ok(dataUrl?.startsWith('data:image/jpeg;base64,'));
});

test('extractId3CoverBytes rejects truncated APIC frames so half-black covers are never saved', () => {
  const fakeJpeg = new Uint8Array(256);
  fakeJpeg[0] = 0xff;
  fakeJpeg[1] = 0xd8;
  fakeJpeg[2] = 0xff;
  fakeJpeg[254] = 0xff;
  fakeJpeg[255] = 0xd9;
  const mp3Header = buildSyntheticId3v23Apic('image/jpeg', fakeJpeg);
  const truncated = mp3Header.slice(0, 120);
  assert.equal(extractId3CoverBytes(truncated), null);
});

test('extractId3CoverBytes returns null cleanly for non-ID3 audio buffers', () => {
  const raw = new Uint8Array(128).buffer;
  assert.equal(extractId3CoverBytes(raw), null);
});

test('extractId3Metadata extracts TIT2, TPE1, TALB, USLT lyrics, and APIC artwork in one pass', () => {
  const enc = new TextEncoder();
  const makeFrame = (id: string, body: Uint8Array) => {
    const out = new Uint8Array(10 + body.length);
    out.set(enc.encode(id), 0);
    const dv = new DataView(out.buffer);
    dv.setUint32(4, body.length, false);
    out.set(body, 10);
    return out;
  };
  const textBody = (s: string) => {
    const b = enc.encode(s);
    const out = new Uint8Array(1 + b.length);
    out[0] = 3; // UTF-8
    out.set(b, 1);
    return out;
  };
  const usltBody = (lyrics: string) => {
    const b = enc.encode(lyrics);
    // encoding(1) + lang('eng', 3) + desc null(1) + lyrics
    const out = new Uint8Array(5 + b.length);
    out[0] = 3;
    out.set(enc.encode('eng'), 1);
    out[4] = 0;
    out.set(b, 5);
    return out;
  };

  const frames = [
    makeFrame('TIT2', textBody('Midnight Echo')),
    makeFrame('TPE1', textBody('Nocturne District')),
    makeFrame('TALB', textBody('Velvet Tape')),
    makeFrame('USLT', usltBody('[00:05.00]City lights dim beneath the glass')),
  ];
  const framesSize = frames.reduce((s, f) => s + f.length, 0);
  const full = new Uint8Array(10 + framesSize);
  full.set(enc.encode('ID3'), 0);
  full[3] = 3; // v2.3
  full[6] = (framesSize >> 21) & 0x7f;
  full[7] = (framesSize >> 14) & 0x7f;
  full[8] = (framesSize >> 7) & 0x7f;
  full[9] = framesSize & 0x7f;
  let offset = 10;
  for (const f of frames) {
    full.set(f, offset);
    offset += f.length;
  }

  const meta = extractId3Metadata(full.buffer);
  assert.equal(meta.title, 'Midnight Echo');
  assert.equal(meta.artist, 'Nocturne District');
  assert.equal(meta.album, 'Velvet Tape');
  assert.equal(meta.lyrics, '[00:05.00]City lights dim beneath the glass');
});

test('UTF-16LE with BOM preserves final ASCII character without truncating ("Dancing in My Room" / "347aidan")', () => {
  const encodeUtf16LeWithBom = (s: string, withTrailingNull: boolean) => {
    const out = new Uint8Array(1 + 2 + s.length * 2 + (withTrailingNull ? 2 : 0));
    out[0] = 1; // UTF-16 with BOM
    out[1] = 0xff;
    out[2] = 0xfe; // LE BOM
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      out[3 + i * 2] = code & 0xff;
      out[3 + i * 2 + 1] = (code >> 8) & 0xff;
    }
    return out;
  };
  const enc = new TextEncoder();
  const makeV23Frame = (id: string, body: Uint8Array) => {
    const out = new Uint8Array(10 + body.length);
    out.set(enc.encode(id), 0);
    new DataView(out.buffer).setUint32(4, body.length, false);
    out.set(body, 10);
    return out;
  };

  const frames = [
    makeV23Frame('TIT2', encodeUtf16LeWithBom('Dancing in My Room', false)),
    makeV23Frame('TPE1', encodeUtf16LeWithBom('347aidan', true)),
    makeV23Frame('TALB', encodeUtf16LeWithBom('Single — 2020', true)),
  ];
  const framesSize = frames.reduce((s, f) => s + f.length, 0);
  const full = new Uint8Array(10 + framesSize);
  full.set(enc.encode('ID3'), 0);
  full[3] = 3;
  full[6] = (framesSize >> 21) & 0x7f;
  full[7] = (framesSize >> 14) & 0x7f;
  full[8] = (framesSize >> 7) & 0x7f;
  full[9] = framesSize & 0x7f;
  let offset = 10;
  for (const f of frames) {
    full.set(f, offset);
    offset += f.length;
  }

  const meta = extractId3Metadata(full.buffer);
  assert.equal(meta.title, 'Dancing in My Room');
  assert.equal(meta.artist, '347aidan');
  assert.equal(meta.album, 'Single — 2020');
  assert.equal(meta.title?.includes('\uFFFD'), false);
});

test('ID3v2.4 synchsafe frame sizes + UTF-16BE + ISO-8859-1/Windows-1252 decode cleanly', () => {
  const enc = new TextEncoder();
  const makeV24Frame = (id: string, body: Uint8Array) => {
    const out = new Uint8Array(10 + body.length);
    out.set(enc.encode(id), 0);
    const len = body.length;
    // 28-bit synchsafe size for ID3v2.4
    out[4] = (len >> 21) & 0x7f;
    out[5] = (len >> 14) & 0x7f;
    out[6] = (len >> 7) & 0x7f;
    out[7] = len & 0x7f;
    out.set(body, 10);
    return out;
  };
  // UTF-16BE without BOM (encoding = 0x02)
  const titleStr = 'Caf\u00E9 Nights';
  const utf16Be = new Uint8Array(1 + titleStr.length * 2 + 2);
  utf16Be[0] = 2;
  for (let i = 0; i < titleStr.length; i++) {
    const c = titleStr.charCodeAt(i);
    utf16Be[1 + i * 2] = (c >> 8) & 0xff;
    utf16Be[1 + i * 2 + 1] = c & 0xff;
  }
  // ISO-8859-1 / Windows-1252 (encoding = 0x00) with smart apostrophe 0x92 and trailing null
  const isoArtist = new Uint8Array([0, 0x44, 0x6f, 0x6e, 0x92, 0x74, 0x20, 0x53, 0x74, 0x6f, 0x70, 0]);

  const frames = [
    makeV24Frame('TIT2', utf16Be),
    makeV24Frame('TPE1', isoArtist),
  ];
  const framesSize = frames.reduce((s, f) => s + f.length, 0);
  const full = new Uint8Array(10 + framesSize);
  full.set(enc.encode('ID3'), 0);
  full[3] = 4; // ID3v2.4
  full[6] = (framesSize >> 21) & 0x7f;
  full[7] = (framesSize >> 14) & 0x7f;
  full[8] = (framesSize >> 7) & 0x7f;
  full[9] = framesSize & 0x7f;
  let offset = 10;
  for (const f of frames) {
    full.set(f, offset);
    offset += f.length;
  }

  const meta = extractId3Metadata(full.buffer);
  assert.equal(meta.title, 'Café Nights');
  assert.equal(meta.artist, 'Don’t Stop');
});

test('ID3v2.2 PIC frame and unsynchronised ID3v2.3 APIC frame extract artwork cleanly under 1.5MB cap', async () => {
  const { MAX_ID3_COVER_FETCH_BYTES } = await import('./id3Parser');
  assert.equal(MAX_ID3_COVER_FETCH_BYTES, Math.round(1.5 * 1024 * 1024));

  // Build synthetic ID3v2.2 PIC frame (3-byte frame ID "PIC", 3-byte size, encoding + "JPG" + picType + desc\0 + JPEG)
  const fakeJpeg = new Uint8Array(48);
  fakeJpeg[0] = 0xff;
  fakeJpeg[1] = 0xd8;
  fakeJpeg[2] = 0xff;
  fakeJpeg[3] = 0xe0;
  fakeJpeg[46] = 0xff;
  fakeJpeg[47] = 0xd9;

  const picBodyLen = 1 + 3 + 1 + 1 + fakeJpeg.length;
  const frameLen = 6 + picBodyLen;
  const v22 = new Uint8Array(10 + frameLen);
  v22[0] = 0x49;
  v22[1] = 0x44;
  v22[2] = 0x33;
  v22[3] = 2; // ID3v2.2
  v22[6] = (frameLen >> 21) & 0x7f;
  v22[7] = (frameLen >> 14) & 0x7f;
  v22[8] = (frameLen >> 7) & 0x7f;
  v22[9] = frameLen & 0x7f;
  // "PIC"
  v22[10] = 0x50;
  v22[11] = 0x49;
  v22[12] = 0x43;
  v22[13] = (picBodyLen >> 16) & 0xff;
  v22[14] = (picBodyLen >> 8) & 0xff;
  v22[15] = picBodyLen & 0xff;
  let p = 16;
  v22[p++] = 0; // ISO-8859-1
  v22[p++] = 0x4a; // J
  v22[p++] = 0x50; // P
  v22[p++] = 0x47; // G
  v22[p++] = 3; // Front cover
  v22[p++] = 0; // empty desc
  v22.set(fakeJpeg, p);

  const picRes = extractId3CoverBytes(v22.buffer);
  assert.ok(picRes);
  assert.equal(picRes.mimeType, 'image/jpeg');
  assert.equal(picRes.bytes.length, 48);

  // Build unsynchronised ID3v2.3 tag (flags = 0x80) where 0xFF 0xD8 becomes 0xFF 0x00 0xD8
  const rawV23 = new Uint8Array(buildSyntheticId3v23Apic('image/jpeg', fakeJpeg));
  const unsyncBody: number[] = [];
  for (let i = 10; i < rawV23.length; i++) {
    unsyncBody.push(rawV23[i]);
    if (rawV23[i] === 0xff && i + 1 < rawV23.length && ((rawV23[i + 1] & 0xe0) === 0xe0 || rawV23[i + 1] === 0x00)) {
      unsyncBody.push(0x00);
    }
  }
  const unsyncTag = new Uint8Array(10 + unsyncBody.length);
  unsyncTag.set(rawV23.slice(0, 10), 0);
  unsyncTag[5] = 0x80; // tag-level unsynchronisation flag
  unsyncTag[6] = (unsyncBody.length >> 21) & 0x7f;
  unsyncTag[7] = (unsyncBody.length >> 14) & 0x7f;
  unsyncTag[8] = (unsyncBody.length >> 7) & 0x7f;
  unsyncTag[9] = unsyncBody.length & 0x7f;
  unsyncTag.set(unsyncBody, 10);

  const unsyncRes = extractId3CoverBytes(unsyncTag.buffer);
  assert.ok(unsyncRes);
  assert.equal(unsyncRes.mimeType, 'image/jpeg');
  assert.equal(unsyncRes.bytes[0], 0xff);
  assert.equal(unsyncRes.bytes[1], 0xd8);
});

