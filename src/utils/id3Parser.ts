/**
 * Lightweight zero-dependency binary ID3v2 (v2.2 / v2.3 / v2.4) metadata & cover art parser.
 * Extracts:
 *  - TIT2 / TT2 (Title)
 *  - TPE1 / TP1 (Artist)
 *  - TALB / TAL (Album)
 *  - USLT / ULT (Unsynchronized embedded lyrics)
 *  - APIC / PIC (Embedded cover art with strict truncation validation)
 *
 * Properly handles:
 *  - ID3v2.3 32-bit big-endian frame sizes & ID3v2.4 28-bit synchsafe frame sizes
 *  - Tag/frame unsynchronization (0xFF 0x00 -> 0xFF)
 *  - Exact text encodings:
 *      0x00 = ISO-8859-1 / Windows-1252
 *      0x01 = UTF-16 with BOM (FF FE -> LE, FE FF -> BE)
 *      0x02 = UTF-16BE (no BOM)
 *      0x03 = UTF-8
 *  - Trailing null-terminator stripping ONLY (2-byte aligned for UTF-16 so final ASCII chars like 'm'/'n' are NEVER truncated)
 */

function readSynchsafeInt(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Reverses ID3v2 unsynchronization (`0xFF 0x00` -> `0xFF`) when the unsync flag is active.
 */
function deunsync(bytes: Uint8Array): Uint8Array {
  let hasUnsync = false;
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) {
      hasUnsync = true;
      break;
    }
  }
  if (!hasUnsync) return bytes;
  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i++) {
    out[w++] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  return out.subarray(0, w);
}

function findNullTerminator(bytes: Uint8Array, start: number, end: number, isUtf16: boolean): number {
  if (isUtf16) {
    for (let i = start; i + 1 < end; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) return i + 2;
    }
    return end;
  }
  for (let i = start; i < end; i++) {
    if (bytes[i] === 0) return i + 1;
  }
  return end;
}

/**
 * Decodes an exact ID3 text payload slice according to encoding byte without truncating valid final characters.
 *  - 0x00: ISO-8859-1 / Windows-1252
 *  - 0x01: UTF-16 with BOM
 *  - 0x02: UTF-16BE
 *  - 0x03: UTF-8
 */
function decodeId3Text(bytes: Uint8Array, start: number, end: number, encoding: number): string {
  if (start >= end) return '';
  let slice = bytes.subarray(start, end);
  if (!slice.length) return '';

  const cleanTrailingNulls = (str: string) =>
    str
      .replace(/\u0000+$/g, '')
      .replace(/\u0000+/g, ' / ')
      .trim();

  try {
    if (encoding === 3) {
      // UTF-8: strip ONLY trailing 0x00 bytes
      while (slice.length > 0 && slice[slice.length - 1] === 0) {
        slice = slice.subarray(0, slice.length - 1);
      }
      if (!slice.length) return '';
      return cleanTrailingNulls(new TextDecoder('utf-8', { fatal: false }).decode(slice));
    }

    if (encoding === 1) {
      // UTF-16 with BOM
      let decoderLabel: 'utf-16le' | 'utf-16be' = 'utf-16le';
      if (slice.length >= 2 && slice[0] === 0xfe && slice[1] === 0xff) {
        decoderLabel = 'utf-16be';
        slice = slice.subarray(2);
      } else if (slice.length >= 2 && slice[0] === 0xff && slice[1] === 0xfe) {
        decoderLabel = 'utf-16le';
        slice = slice.subarray(2);
      }
      // If malformed tag has a single stray trailing 0x00 pad byte making byte length odd, drop ONLY that 1 stray byte
      if (slice.length % 2 === 1 && slice[slice.length - 1] === 0) {
        slice = slice.subarray(0, slice.length - 1);
      }
      // Strip ONLY 2-byte aligned trailing UTF-16 null terminators (0x00 0x00)
      while (slice.length >= 2 && slice[slice.length - 2] === 0 && slice[slice.length - 1] === 0) {
        slice = slice.subarray(0, slice.length - 2);
      }
      if (!slice.length) return '';
      return cleanTrailingNulls(new TextDecoder(decoderLabel, { fatal: false }).decode(slice));
    }

    if (encoding === 2) {
      // UTF-16BE without BOM
      if (slice.length % 2 === 1 && slice[slice.length - 1] === 0) {
        slice = slice.subarray(0, slice.length - 1);
      }
      // Strip ONLY 2-byte aligned trailing UTF-16 null terminators (0x00 0x00)
      while (slice.length >= 2 && slice[slice.length - 2] === 0 && slice[slice.length - 1] === 0) {
        slice = slice.subarray(0, slice.length - 2);
      }
      if (!slice.length) return '';
      return cleanTrailingNulls(new TextDecoder('utf-16be', { fatal: false }).decode(slice));
    }

    // 0x00 = ISO-8859-1 / Windows-1252
    while (slice.length > 0 && slice[slice.length - 1] === 0) {
      slice = slice.subarray(0, slice.length - 1);
    }
    if (!slice.length) return '';
    try {
      return cleanTrailingNulls(new TextDecoder('windows-1252').decode(slice));
    } catch {
      return cleanTrailingNulls(new TextDecoder('iso-8859-1').decode(slice));
    }
  } catch {
    while (slice.length > 0 && slice[slice.length - 1] === 0) {
      slice = slice.subarray(0, slice.length - 1);
    }
    return cleanTrailingNulls(readAscii(slice, 0, slice.length));
  }
}

function detectImageMime(bytes: Uint8Array, declaredMime: string): string {
  if (bytes.length >= 4) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45
    ) {
      return 'image/webp';
    }
  }
  const clean = declaredMime.toLowerCase().trim();
  if (clean === 'image/jpg' || clean === 'jpg') return 'image/jpeg';
  if (clean.startsWith('image/')) return clean;
  return 'image/jpeg';
}

export interface ExtractedCoverArt {
  mimeType: string;
  bytes: Uint8Array;
}

export interface ExtractedId3Metadata {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  cover?: ExtractedCoverArt | null;
  coverDataUrl?: string | null;
}

export const MAX_ID3_COVER_FETCH_BYTES = Math.round(1.5 * 1024 * 1024); // Safe 1.5 MB cap for large APIC / PIC / USLT headers

/**
 * Reads the 10-byte ID3v2 header (`Range: bytes=0-9`), verifies `"ID3"`, and returns the exact
 * 28-bit synchsafe tag payload size (excluding the 10-byte header itself), or null if not ID3v2.
 */
export function parseId3v2HeaderSize(buffer: ArrayBuffer): number | null {
  if (!buffer || buffer.byteLength < 10) return null;
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return null;
  }
  const majorVersion = bytes[3];
  if (majorVersion < 2 || majorVersion > 4) return null;
  const view = new DataView(buffer);
  const tagSize = readSynchsafeInt(view, 6);
  return tagSize > 0 ? tagSize : null;
}

function isLikelyTruncatedImage(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 48) return true;
  if (mime === 'image/jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
    // Scan tail window for JPEG EOI marker (FF D9); some encoders append trailing EXIF/padding bytes
    const scanStart = Math.max(2, bytes.length - 128);
    for (let i = bytes.length - 2; i >= scanStart; i--) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
        return false;
      }
    }
    return true;
  }
  if (mime === 'image/png') {
    const scanStart = Math.max(8, bytes.length - 64);
    for (let i = bytes.length - 8; i >= scanStart; i--) {
      if (bytes[i] === 0x49 && bytes[i + 1] === 0x45 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x44) {
        return false;
      }
    }
    return true;
  }
  return false;
}

function bytesToDataUrl(art: ExtractedCoverArt): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < art.bytes.length; i += chunkSize) {
    const sub = art.bytes.subarray(i, Math.min(i + chunkSize, art.bytes.length));
    binary += String.fromCharCode(...sub);
  }
  const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(art.bytes).toString('base64');
  return `data:${art.mimeType};base64,${base64}`;
}

function isValidFrameId4(bytes: Uint8Array, pos: number, limit: number): boolean {
  if (pos >= limit) return true; // cleanly hit end of tag / padding
  if (bytes[pos] === 0) return true; // cleanly hit zero padding
  if (pos + 4 > limit) return false;
  for (let i = 0; i < 4; i++) {
    const c = bytes[pos + i];
    const ok = (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39);
    if (!ok) return false;
  }
  return true;
}

/**
 * Extracts full ID3v2 metadata (`TIT2`, `TPE1`, `TALB`, `USLT`, `APIC`/`PIC`) in one pass.
 */
export function extractId3Metadata(buffer: ArrayBuffer): ExtractedId3Metadata {
  const result: ExtractedId3Metadata = {};
  if (!buffer || buffer.byteLength < 16) return result;
  const rawBytes = new Uint8Array(buffer);
  const rawView = new DataView(buffer);

  if (rawBytes[0] !== 0x49 || rawBytes[1] !== 0x44 || rawBytes[2] !== 0x33) {
    return result;
  }

  const majorVersion = rawBytes[3]; // 2, 3, or 4
  const flags = rawBytes[5];
  const tagUnsync = (flags & 0x80) !== 0;
  const tagSize = readSynchsafeInt(rawView, 6);
  const rawEnd = Math.min(rawBytes.length, 10 + tagSize);

  // For ID3v2.2 / v2.3, tag-level unsync applies to the entire tag body
  let bytes: Uint8Array;
  let view: DataView;
  let offset: number;
  let maxOffset: number;

  if (tagUnsync && majorVersion < 4) {
    const decodedBody = deunsync(rawBytes.subarray(10, rawEnd));
    bytes = decodedBody;
    view = new DataView(decodedBody.buffer, decodedBody.byteOffset, decodedBody.byteLength);
    offset = 0;
    maxOffset = decodedBody.length;
  } else {
    bytes = rawBytes;
    view = rawView;
    offset = 10;
    maxOffset = rawEnd;
  }

  // Skip optional extended header (bit 6 of flags)
  if ((flags & 0x40) !== 0 && offset + 4 <= maxOffset) {
    const extSize = majorVersion === 4 ? readSynchsafeInt(view, offset) : view.getUint32(offset, false);
    offset += majorVersion === 4 ? extSize : 4 + extSize;
  }

  while (offset < maxOffset) {
    if (majorVersion === 2) {
      if (offset + 6 > maxOffset) break;
      const frameId = readAscii(bytes, offset, 3);
      if (frameId === '\0\0\0' || !/^[A-Z0-9]{3}$/.test(frameId)) break;
      const frameSize = (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5];
      offset += 6;
      if (frameSize <= 0) break;
      const clampedEnd = Math.min(bytes.length, offset + frameSize);
      const isCompleteFrame = offset + frameSize <= bytes.length;
      if (!isCompleteFrame && frameId !== 'PIC') break;
      const frameEnd = clampedEnd;

      if (frameId === 'TT2' || frameId === 'TP1' || frameId === 'TAL') {
        const encoding = bytes[offset];
        const val = decodeId3Text(bytes, offset + 1, frameEnd, encoding);
        if (val) {
          if (frameId === 'TT2') result.title = val;
          else if (frameId === 'TP1') result.artist = val;
          else if (frameId === 'TAL') result.album = val;
        }
      } else if (frameId === 'ULT' && frameSize > 5) {
        const encoding = bytes[offset];
        const isUtf16 = encoding === 1 || encoding === 2;
        const textStart = findNullTerminator(bytes, offset + 4, frameEnd, isUtf16);
        const lyr = decodeId3Text(bytes, textStart, frameEnd, encoding);
        if (lyr) result.lyrics = lyr;
      } else if (frameId === 'PIC' && (!result.cover || bytes[offset + 4] === 3)) {
        if (offset + 5 < frameEnd) {
          const encoding = bytes[offset];
          const imgFmt = readAscii(bytes, offset + 1, 3).toLowerCase();
          const isUtf16 = encoding === 1 || encoding === 2;
          const imgStart = findNullTerminator(bytes, offset + 5, frameEnd, isUtf16);
          if (imgStart < frameEnd) {
            const imgBytes = bytes.slice(imgStart, frameEnd);
            const fallbackMime =
              imgFmt === 'png' ? 'image/png' : imgFmt === 'web' ? 'image/webp' : 'image/jpeg';
            const mime = detectImageMime(imgBytes, fallbackMime);
            if (imgBytes.length > 32 && !isLikelyTruncatedImage(imgBytes, mime)) {
              result.cover = { mimeType: mime, bytes: imgBytes };
            }
          }
        }
      }
      if (!isCompleteFrame) break;
      offset += frameSize;
    } else {
      if (offset + 10 > maxOffset) break;
      const frameId = readAscii(bytes, offset, 4);
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;

      let frameSize: number;
      if (majorVersion === 4) {
        const hasHighBit =
          (bytes[offset + 4] & 0x80) !== 0 ||
          (bytes[offset + 5] & 0x80) !== 0 ||
          (bytes[offset + 6] & 0x80) !== 0 ||
          (bytes[offset + 7] & 0x80) !== 0;
        const synchSize = readSynchsafeInt(view, offset + 4);
        const u32Size = view.getUint32(offset + 4, false);
        if (hasHighBit) {
          // Non-compliant ID3v2.4 tagger wrote a 32-bit big-endian frame size
          frameSize = u32Size;
        } else if (
          synchSize !== u32Size &&
          offset + 10 + u32Size <= maxOffset &&
          !isValidFrameId4(bytes, offset + 10 + synchSize, maxOffset) &&
          isValidFrameId4(bytes, offset + 10 + u32Size, maxOffset)
        ) {
          frameSize = u32Size;
        } else {
          frameSize = synchSize;
        }
      } else {
        // ID3v2.3 strictly uses 32-bit big-endian frame sizes
        frameSize = view.getUint32(offset + 4, false);
      }

      const frameFlags2 = bytes[offset + 9];
      offset += 10;
      if (frameSize <= 0) break;

      const isCompleteFrame = offset + frameSize <= bytes.length;
      // Reject incomplete non-cover frames; for APIC allow inspecting clamped slice ONLY if image EOI/IEND is intact
      if (!isCompleteFrame && frameId !== 'APIC') {
        break;
      }

      const rawFrameSlice = bytes.subarray(offset, Math.min(bytes.length, offset + frameSize));
      const isFrameUnsync = majorVersion === 4 && (tagUnsync || (frameFlags2 & 0x02) !== 0);
      const hasDataLengthIndicator = majorVersion === 4 && (frameFlags2 & 0x01) !== 0;

      let payload = rawFrameSlice;
      let pos = 0;
      if (hasDataLengthIndicator && payload.length >= 4) {
        pos = 4;
      }
      if (isFrameUnsync) {
        payload = deunsync(payload.subarray(pos));
        pos = 0;
      }
      const frameEnd = payload.length;

      if (frameId === 'TIT2' || frameId === 'TPE1' || frameId === 'TALB') {
        if (pos < frameEnd) {
          const encoding = payload[pos++];
          const val = decodeId3Text(payload, pos, frameEnd, encoding);
          if (val) {
            if (frameId === 'TIT2') result.title = val;
            else if (frameId === 'TPE1') result.artist = val;
            else if (frameId === 'TALB') result.album = val;
          }
        }
      } else if (frameId === 'USLT' && !result.lyrics) {
        if (pos + 4 < frameEnd) {
          const encoding = payload[pos++];
          pos += 3; // 3-byte language code (e.g. "eng")
          const isUtf16 = encoding === 1 || encoding === 2;
          const textStart = findNullTerminator(payload, pos, frameEnd, isUtf16);
          const lyr = decodeId3Text(payload, textStart, frameEnd, encoding);
          if (lyr) result.lyrics = lyr;
        }
      } else if (frameId === 'APIC') {
        if (pos < frameEnd) {
          const encoding = payload[pos++];
          const mimeEnd = findNullTerminator(payload, pos, frameEnd, false);
          const declaredMime = readAscii(payload, pos, Math.max(0, mimeEnd - pos - 1));
          pos = mimeEnd;
          if (pos < frameEnd) {
            const picType = payload[pos++]; // 3 = Front Cover
            if (!result.cover || picType === 3) {
              const isUtf16 = encoding === 1 || encoding === 2;
              const imgStart = findNullTerminator(payload, pos, frameEnd, isUtf16);
              if (imgStart < frameEnd) {
                const imgBytes = payload.slice(imgStart, frameEnd);
                const mime = detectImageMime(imgBytes, declaredMime);
                if (imgBytes.length > 32 && !isLikelyTruncatedImage(imgBytes, mime)) {
                  result.cover = { mimeType: mime, bytes: imgBytes };
                }
              }
            }
          }
        }
      }
      if (!isCompleteFrame) break;
      offset += frameSize;
    }
  }

  if (result.cover) {
    result.coverDataUrl = bytesToDataUrl(result.cover);
  }
  return result;
}

export function extractId3CoverBytes(buffer: ArrayBuffer): ExtractedCoverArt | null {
  return extractId3Metadata(buffer).cover ?? null;
}

export function extractId3CoverDataUrl(buffer: ArrayBuffer): string | null {
  return extractId3Metadata(buffer).coverDataUrl ?? null;
}
