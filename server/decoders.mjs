// Readers for Girlfriend of Steel 2nd's files: the .idx/.lb5 archives, the encrypted scripts, BP3 pictures and
// the .mpi sounds. Pure Node, no dependencies. The formats are those of the first game's 2006 edition, apart from
// the sound (see docs/engine-spec.md and PLAN.md, "What Carries Over").
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// The four archives of each copy, each an .idx beside an .lb5.
export const ARCHIVES = ['exec', 'event', 'FACE', 'imgfrm'];
// The two sound folders, in the order the engine looks a name up (girl02.ini's PATHWAVEMPI1, then MPI2).
export const SOUND_DIRS = ['mpi1', 'mpi2'];

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Encodes top-down RGBA (4 bytes a pixel) or RGB (3) as a PNG. */
export function encodePng(width, height, pixels, channels = 4) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  const rowLen = width * channels;
  const raw = Buffer.allocUnsafe(height * (1 + rowLen));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + rowLen)] = 0;
    pixels.copy(raw, y * (1 + rowLen) + 1, y * rowLen, (y + 1) * rowLen);
  }
  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 3 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Reads an .idx/.lb5 archive's index: a count, then 24-byte records (offset, size, a flag byte and a name of up
 * to 15 bytes). `map` is by lowercased stem: the engine opens names ignoring case.
 */
export function readLb5Index(dir, base) {
  const buf = fs.readFileSync(path.join(dir, `${base}.idx`));
  const lb5Path = path.join(dir, `${base}.lb5`);
  const count = buf.readUInt32LE(0);
  const map = new Map();
  const list = [];
  const doubles = [];
  for (let i = 0; i < count; i++) {
    const r = 4 + i * 24;
    let end = r + 9;
    while (end < r + 24 && buf[end] !== 0) end++;
    const name = buf.subarray(r + 9, end).toString('latin1');
    const stem = name.replace(/\.[^.]+$/, '').toLowerCase();
    const entry = { name, stem, offset: buf.readUInt32LE(r), size: buf.readUInt32LE(r + 4), archive: base, lb5Path };
    if (map.has(stem)) doubles.push(stem);
    else map.set(stem, entry);
    list.push(entry);
  }
  return { base, map, list, lb5Path, doubles };
}

export function readSlice(fd, offset, size) {
  const buf = Buffer.allocUnsafe(size);
  fs.readSync(fd, buf, 0, size, offset);
  return buf;
}

/** Decrypts a script: every byte b becomes 0x0E − b, except tab, CR and LF. Returns the bytes. */
export function decryptScript(buf) {
  const out = Buffer.allocUnsafe(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    out[i] = (b === 0x09 || b === 0x0d || b === 0x0a) ? b : ((0x0e - b) & 0xff);
  }
  return out;
}

// The charset each copy's scripts are written in. `fatal` makes a byte that isn't valid in it an error.
export const CHARSETS = { en: 'shift_jis', ru: 'windows-1251', ja: 'shift_jis' };
const decoders = new Map();
export function decodeText(bytes, lang) {
  const charset = CHARSETS[lang];
  if (!charset) throw new Error(`no charset for ${lang}`);
  if (!decoders.has(charset)) decoders.set(charset, new TextDecoder(charset, { fatal: true }));
  return decoders.get(charset).decode(bytes);
}

const BP3_BIT_COUNT = [0, 8, 8, 8, 4, 8, 16, 24];

/**
 * Decodes a BP3 picture (24-bit 0x88888888, or 32-bit 0x88888899) to top-down RGBA. All of this game's pictures
 * are 24-bit. 8 × 8 blocks, each with a mode byte and a base colour, stored bottom-up.
 */
export function decodeBp3(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x88888888 && magic !== 0x88888899) throw new Error(`not a BP3 picture: 0x${magic.toString(16)}`);
  const hasAlpha = magic === 0x88888899;
  const w = buf.readUInt32LE(4);
  const h = buf.readUInt32LE(8);
  const bxCount = ((w + 7) & ~7) >> 3;
  const byCount = ((h + 7) & ~7) >> 3;
  const nb = bxCount * byCount;
  const lpOff = 70; // the 16-byte BP3 header and a 54-byte BMP header
  const cmOff = lpOff + nb;
  const cmStride = hasAlpha ? 4 : 3;
  let pos = cmOff + nb * cmStride;
  const rgba = Buffer.allocUnsafe(w * h * 4);
  let blk = 0;
  for (let by = 0; by < byCount; by++) {
    const y0 = by * 8;
    const cy = Math.min(8, h - y0);
    for (let bx = 0; bx < bxCount; bx++, blk++) {
      const x0 = bx * 8;
      const cx = Math.min(8, w - x0);
      const modeByte = buf[lpOff + blk];
      const rmode = hasAlpha ? (modeByte & 0x0f) : modeByte;
      const amode = hasAlpha ? ((modeByte >> 4) & 0x0f) : -1;
      const c0 = buf[cmOff + blk * cmStride];
      const c1 = buf[cmOff + blk * cmStride + 1];
      const c2 = buf[cmOff + blk * cmStride + 2];
      const c3 = hasAlpha ? buf[cmOff + blk * cmStride + 3] : 255;
      const rgbRowBytes = (BP3_BIT_COUNT[rmode] * cx) >> 3;
      const rgbStart = pos;
      // 4-bit blocks pack their nibbles across the whole block, not per row
      pos += rmode === 4 ? (cx * cy * 4 + 7) >> 3 : rgbRowBytes * cy;
      let alphaStart = -1;
      if (hasAlpha && amode === 2) {
        alphaStart = pos;
        pos += cx * cy;
      }
      for (let ly = 0; ly < cy; ly++) {
        const dstRowBase = ((h - 1 - (y0 + ly)) * w + x0) * 4;
        const srcRow = rgbStart + ly * rgbRowBytes;
        for (let lx = 0; lx < cx; lx++) {
          let b, g, r;
          if (rmode === 0) {
            b = c0; g = c1; r = c2;
          } else if (rmode === 1) {
            const v = buf[srcRow + lx];
            b = ((v & 7) + c0) & 0xff; g = (((v >> 3) & 7) + c1) & 0xff; r = (((v >> 6) & 3) + c2) & 0xff;
          } else if (rmode === 2) {
            const v = buf[srcRow + lx];
            b = ((v & 3) + c0) & 0xff; g = (((v >> 2) & 7) + c1) & 0xff; r = (((v >> 5) & 7) + c2) & 0xff;
          } else if (rmode === 3) {
            const v = buf[srcRow + lx];
            b = ((v & 7) + c0) & 0xff; g = (((v >> 3) & 3) + c1) & 0xff; r = (((v >> 5) & 7) + c2) & 0xff;
          } else if (rmode === 4) {
            const p = ly * cx + lx;
            const byte = buf[rgbStart + (p >> 1)];
            const d = (p & 1) ? (byte >> 4) : (byte & 0x0f);
            b = (c0 + d) & 0xff; g = (c1 + d) & 0xff; r = (c2 + d) & 0xff;
          } else if (rmode === 5) {
            b = g = r = buf[srcRow + lx];
          } else if (rmode === 6) {
            const b0 = buf[srcRow + lx * 2];
            const b1 = buf[srcRow + lx * 2 + 1];
            b = ((b0 & 31) + c0) & 0xff;
            g = ((((b0 & 0xe0) >> 5) + 8 * (b1 & 3)) + c1) & 0xff;
            r = (((b1 & 0x7c) >> 2) + c2) & 0xff;
          } else {
            b = buf[srcRow + lx * 3]; g = buf[srcRow + lx * 3 + 1]; r = buf[srcRow + lx * 3 + 2];
          }
          let a = 255;
          if (hasAlpha) {
            if (amode === 0) a = 0;
            else if (amode === 1) a = c3;
            else if (amode === 2) a = buf[alphaStart + ly * cx + lx];
          }
          const d = dstRowBase + lx * 4;
          rgba[d] = r; rgba[d + 1] = g; rgba[d + 2] = b; rgba[d + 3] = a;
        }
      }
    }
  }
  return { width: w, height: h, rgba, hasAlpha, end: pos };
}

/**
 * Reads an .mpi sound's header. An .mpi is a WAV file with `RIFF` and `WAVE` written as `MOPI` and `GEPO`.
 * Returns the format, or throws if the file is not one.
 */
export function readMpiHeader(buf) {
  if (buf.toString('latin1', 0, 4) !== 'MOPI' || buf.toString('latin1', 8, 12) !== 'GEPO') {
    throw new Error('not an .mpi sound (MOPI/GEPO)');
  }
  let pos = 12;
  let fmt = null;
  let dataSize = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(pos + 8),
        channels: buf.readUInt16LE(pos + 10),
        rate: buf.readUInt32LE(pos + 12),
        bits: buf.readUInt16LE(pos + 22),
      };
    } else if (id === 'data') {
      dataSize = size;
      break;
    }
    pos += 8 + size + (size & 1);
  }
  if (!fmt || dataSize === null) throw new Error('.mpi sound without fmt or data chunk');
  return { ...fmt, dataSize };
}

/** Makes a WAV file of an .mpi sound: the same bytes with the two tags put back. */
export function mpiToWav(buf) {
  readMpiHeader(buf);
  const out = Buffer.from(buf);
  out.write('RIFF', 0, 'latin1');
  out.write('WAVE', 8, 'latin1');
  return out;
}
