// Japanese, from the PlayStation 2 edition (SLPM-65867, 2004; PLAN.md, Languages, Japanese). Two of its archives,
// read in place: the scripts (RES/002.AFS), the same script language as the Windows ones, in Shift-JIS, of which the
// port reads only the text (server/japanese.mjs); and the pictures (RES/001.AFS), of which it takes the originals
// of 13 the English patch translated, scaled to the Windows copy's sizes (store.mjs, JA_PICTURES).
//
//   NNN.AFS  "AFS\0", the entry count (LE), then each entry's offset and size (LE)
//   NNN.IDX  16 bytes, then 32 per entry: its name (16 bytes, NUL padded), 8 zeros, its size and its offset (BE)
//   a script 16 bytes (its size, BE, then 12 zeros), then the text with every byte XOR 0x80: lines end in two
//            zero bytes, and the text in one 0xFF
//   a picture 16 bytes (its size, width, height and row length in pixels, BE), then RGBA rows, alpha 0x80 opaque
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseScript } from './script-parser.mjs';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** GOS2_JA_DIR, else game-data/ja in the project, else where the disc's two files were copied. */
export function ps2Dir() {
  if (process.env.GOS2_JA_DIR) return process.env.GOS2_JA_DIR;
  const local = path.join(PROJECT_ROOT, 'game-data', 'ja');
  if (fs.existsSync(path.join(local, 'RES', '002.AFS'))) return local;
  return path.join(os.homedir(), 'Downloads', 'Shin Seiki Evangelion - Koutetsu no Girlfriend 2nd (Japan)');
}

/** An archive's table: [{ name, offset, size }], names lowercased. Reads only the table, not the entries. */
export function readAfsTable(afsPath, idxPath) {
  const fd = fs.openSync(afsPath, 'r');
  try {
    const head = Buffer.alloc(8);
    fs.readSync(fd, head, 0, 8, 0);
    if (head.toString('latin1', 0, 4) !== 'AFS\0') throw new Error(`${afsPath}: not an AFS archive`);
    const n = head.readUInt32LE(4);
    const table = Buffer.alloc(8 * n);
    fs.readSync(fd, table, 0, 8 * n, 8);
    const idx = fs.readFileSync(idxPath);
    if ((idx.length - 16) / 32 < n) throw new Error(`${idxPath}: ${(idx.length - 16) / 32} names for ${n} entries`);
    return Array.from({ length: n }, (_, k) => {
      const rec = idx.subarray(16 + 32 * k, 48 + 32 * k);
      const name = rec.subarray(0, 16).toString('latin1').replace(/\0.*$/s, '').toLowerCase();
      const size = table.readUInt32LE(8 * k + 4);
      if (rec.readUInt32BE(24) !== size) throw new Error(`${name}: ${size} bytes in the archive, ${rec.readUInt32BE(24)} in the index`);
      return { name, offset: table.readUInt32LE(8 * k), size };
    });
  } finally {
    fs.closeSync(fd);
  }
}

function readEntry(afsPath, { offset, size }) {
  const fd = fs.openSync(afsPath, 'r');
  try {
    const buf = Buffer.alloc(size);
    fs.readSync(fd, buf, 0, size, offset);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

/** An entry's script text as the Windows scripts store it: Shift-JIS lines ending in CR LF. */
export function decodePs2Script(bytes) {
  if (bytes.readUInt32BE(0) !== bytes.length) throw new Error('a script entry whose header gives another size');
  const body = Buffer.from(bytes.subarray(16).map((b) => b ^ 0x80));
  const end = body.at(-1) === 0xff ? body.length - 1 : body.length;
  const lines = [];
  let start = 0;
  for (let i = 0; i + 1 < end; i++) {
    if (body[i] === 0 && body[i + 1] === 0) {
      lines.push(body.subarray(start, i));
      start = i + 2;
      i++;
    }
  }
  lines.push(body.subarray(start, end));
  return Buffer.concat(lines.flatMap((l, k) => (k ? [Buffer.from('\r\n'), l] : [l])));
}

/** A picture entry decoded: { width, height, rgba }, alpha made 0–255. */
export function decodePs2Picture(bytes) {
  const [size, width, height, row] = [0, 4, 8, 12].map((k) => bytes.readUInt32BE(k));
  if (size !== bytes.length || row !== width || bytes.length !== 16 + width * height * 4) throw new Error('not a PS2 picture entry');
  const rgba = Buffer.from(bytes.subarray(16));
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.min(255, rgba[i] * 2);
  return { width, height, rgba };
}

const cubic = (x) => { // Catmull-Rom
  const a = Math.abs(x);
  return a < 1 ? 1.5 * a ** 3 - 2.5 * a ** 2 + 1 : a < 2 ? -0.5 * a ** 3 + 2.5 * a ** 2 - 4 * a + 2 : 0;
};

/** Resamples rows or columns of `src` (RGBA) to `n` along one axis, bicubic, edges clamped. */
function resampleAxis(src, w, h, n, horizontal) {
  const len = horizontal ? w : h;
  const other = horizontal ? h : w;
  const out = new Float32Array((horizontal ? n * h : w * n) * 4);
  const scale = len / n;
  const wide = Math.max(1, scale); // widen the kernel when shrinking
  for (let j = 0; j < n; j++) {
    const centre = (j + 0.5) * scale - 0.5;
    const lo = Math.floor(centre - 2 * wide);
    const hi = Math.ceil(centre + 2 * wide);
    const taps = [];
    let sum = 0;
    for (let k = lo; k <= hi; k++) {
      const wt = cubic((k - centre) / wide);
      if (wt) {
        taps.push([Math.min(len - 1, Math.max(0, k)), wt]);
        sum += wt;
      }
    }
    for (let o = 0; o < other; o++) {
      const acc = [0, 0, 0, 0];
      for (const [k, wt] of taps) {
        const i = (horizontal ? o * w + k : k * w + o) * 4;
        for (let c = 0; c < 4; c++) acc[c] += src[i + c] * wt;
      }
      const t = (horizontal ? o * n + j : j * w + o) * 4;
      for (let c = 0; c < 4; c++) out[t + c] = acc[c] / sum;
    }
  }
  return out;
}

/**
 * `pic` scaled into `width` × `height`: to fill it where the shapes differ by under 1 % (640 × 348 to 800 × 436),
 * else to fit, centred on black (the title cards, 640 × 480, are white on black).
 */
export function fitPicture(pic, width, height) {
  const sx = width / pic.width;
  const sy = height / pic.height;
  const fill = Math.abs(sx / sy - 1) < 0.01;
  const s = Math.min(sx, sy);
  const w = fill ? width : Math.round(pic.width * s);
  const h = fill ? height : Math.round(pic.height * s);
  const across = resampleAxis(pic.rgba, pic.width, pic.height, w, true);
  const scaled = resampleAxis(across, w, pic.height, h, false);
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const x0 = Math.floor((width - w) / 2);
  const y0 = Math.floor((height - h) / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s4 = (y * w + x) * 4;
      const t4 = ((y + y0) * width + x + x0) * 4;
      for (let c = 0; c < 4; c++) rgba[t4 + c] = Math.max(0, Math.min(255, Math.round(scaled[s4 + c])));
    }
  }
  return { width, height, rgba };
}

/**
 * The PS2 edition: { dir, scripts: Map(stem → parsed), raws: Map(stem → bytes), picture(stem) }. The scripts are
 * read at once (2 MB); a picture when asked for.
 */
export function openPs2(dir = ps2Dir()) {
  const scripts = new Map();
  const raws = new Map();
  const res = (f) => path.join(dir, 'RES', f);
  for (const e of readAfsTable(res('002.AFS'), res('002.IDX'))) {
    const stem = e.name.replace(/\.dat$/, '');
    const raw = decodePs2Script(readEntry(res('002.AFS'), e));
    raws.set(stem, raw);
    scripts.set(stem, parseScript(`${stem}.txt`, raw, 'ja'));
  }
  let pictures = null;
  const picture = (stem) => {
    pictures ??= new Map(readAfsTable(res('001.AFS'), res('001.IDX')).map((e) => [e.name.replace(/\.dat$/, ''), e]));
    const e = pictures.get(String(stem).toLowerCase());
    return e ? decodePs2Picture(readEntry(res('001.AFS'), e)) : null;
  };
  return { dir, scripts, raws, picture };
}

/** Whether the PS2 files are there. */
export function hasPs2(dir = ps2Dir()) {
  return ['001.AFS', '001.IDX', '002.AFS', '002.IDX'].every((f) => fs.existsSync(path.join(dir, 'RES', f)));
}
