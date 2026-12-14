// English, from the PlayStation Portable edition as its English translation patched it (BLACKLABEL, 2016).
// One file of the disc, read in place: the scripts (PSP_GAME/USRDIR/SCRIPT.THFS), the same script language as the
// Windows ones, in Shift-JIS, of which the port reads only the text (server/english.mjs).
//
//   SCRIPT.THFS  "THFS", the file's size and the entry count (LE), 4 zeros, then 64 bytes per entry: 8 bytes the
//                port has no use for, the name (40 bytes, NUL padded), then the entry's offset, its packed size, 1,
//                and its real size (LE)
//   a script     zlib; lines end in CR LF, and some scripts in one 0xFF
//
// The file is looked for on its own or inside the disc's image (ISO 9660: the volume descriptor in sector 16 names
// the root directory, and each directory is a run of records giving a name, a sector and a size).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseScript } from './script-parser.mjs';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IN_DISC = ['PSP_GAME', 'USRDIR', 'SCRIPT.THFS'];
const SECTOR = 2048;

/** GOS2_PSP_FILE (SCRIPT.THFS or the disc's image), else game-data/psp/SCRIPT.THFS in the project, else the image. */
export function pspFile() {
  if (process.env.GOS2_PSP_FILE) return process.env.GOS2_PSP_FILE;
  const local = path.join(PROJECT_ROOT, 'game-data', 'psp', 'SCRIPT.THFS');
  if (fs.existsSync(local)) return local;
  return path.join(os.homedir(), 'Downloads', 'blt-gfos_II_eng.iso');
}

function read(fd, offset, size) {
  const buf = Buffer.alloc(size);
  if (fs.readSync(fd, buf, 0, size, offset) !== size) throw new Error(`${size} bytes at ${offset} are past the file's end`);
  return buf;
}

/** A file of a disc image by its path's parts, upper case as the disc has them: its bytes. */
function fromImage(fd, parts) {
  const volume = read(fd, 16 * SECTOR, SECTOR);
  if (volume.toString('latin1', 1, 6) !== 'CD001') throw new Error('not a disc image');
  let at = { sector: volume.readUInt32LE(156 + 2), size: volume.readUInt32LE(156 + 10) };
  for (const part of parts) {
    const dir = read(fd, at.sector * SECTOR, at.size);
    let found = null;
    for (let p = 0; p < dir.length && !found;) {
      const n = dir[p];
      if (!n) { // records don't cross sectors: the rest of this one is empty
        p = (Math.floor(p / SECTOR) + 1) * SECTOR;
        continue;
      }
      const name = dir.toString('latin1', p + 33, p + 33 + dir[p + 32]).replace(/;\d+$/, '');
      if (name.toUpperCase() === part) found = { sector: dir.readUInt32LE(p + 2), size: dir.readUInt32LE(p + 10) };
      p += n;
    }
    if (!found) throw new Error(`no ${parts.join('/')} on the disc`);
    at = found;
  }
  return read(fd, at.sector * SECTOR, at.size);
}

/** The bytes of SCRIPT.THFS, from the file itself or from the disc's image. */
function archiveBytes(file) {
  const fd = fs.openSync(file, 'r');
  try {
    if (read(fd, 0, 4).toString('latin1') === 'THFS') return fs.readFileSync(file);
    return fromImage(fd, IN_DISC);
  } finally {
    fs.closeSync(fd);
  }
}

/** An archive's scripts: Map(stem → the script's bytes), names lowercased. */
export function readThfs(bytes) {
  if (bytes.toString('latin1', 0, 4) !== 'THFS') throw new Error('not a THFS archive');
  if (bytes.readUInt32LE(4) !== bytes.length) throw new Error(`${bytes.length} bytes, and the archive says ${bytes.readUInt32LE(4)}`);
  const out = new Map();
  for (let k = 0; k < bytes.readUInt32LE(8); k++) {
    const e = bytes.subarray(16 + 64 * k, 80 + 64 * k);
    const name = e.toString('latin1', 8, 48).replace(/\0.*$/s, '').toLowerCase();
    const packed = bytes.subarray(e.readUInt32LE(48), e.readUInt32LE(48) + e.readUInt32LE(52));
    const raw = zlib.inflateSync(packed);
    if (raw.length !== e.readUInt32LE(60)) throw new Error(`${name}: ${raw.length} bytes unpacked, ${e.readUInt32LE(60)} in the index`);
    let end = raw.length;
    while (end && (raw[end - 1] === 0xff || raw[end - 1] === 0x0d || raw[end - 1] === 0x0a)) end--;
    out.set(name, raw.subarray(0, end));
  }
  return out;
}

/** The PSP edition's scripts: { file, raws: Map(stem → bytes), scripts: Map(stem → parsed) }. */
export function openPsp(file = pspFile()) {
  const raws = readThfs(archiveBytes(file));
  const scripts = new Map();
  for (const [stem, raw] of raws) scripts.set(stem, parseScript(`${stem}.txt`, raw, 'en'));
  return { file, raws, scripts };
}

/** Whether the PSP edition's scripts are there. */
export function hasPsp(file = pspFile()) {
  return fs.existsSync(file);
}
