// The game's files of each copy, read in place: the four archives, the two sound folders and the parsed scripts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCHIVES, SOUND_DIRS, decodeBp3, decryptScript, encodePng, mpiToWav, readLb5Index, readMpiHeader, readSlice,
} from './decoders.mjs';
import { parseScript } from './script-parser.mjs';
import { applyScriptFixes } from './script-fixes.mjs';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOADS = path.join(os.homedir(), 'Downloads');

// Each copy's folder: GOS2_EN_DIR / GOS2_RU_DIR, else game-data/en or game-data/ru in the project, else where the
// copies were unpacked (PLAN.md, What We Have).
export const LANGS = ['en', 'ru'];
const DEFAULT_DIRS = {
  en: path.join(DOWNLOADS, 'Neon Genesis Evangelion Girlfriend of Steel 2nd'),
  ru: path.join(DOWNLOADS, 'Neon Genesis Evangelion Girlfriend of Steel 2nd RU'),
};
export function copyDir(lang) {
  const env = process.env[`GOS2_${lang.toUpperCase()}_DIR`];
  if (env) return env;
  const local = path.join(PROJECT_ROOT, 'game-data', lang);
  return fs.existsSync(path.join(local, 'exec.idx')) ? local : DEFAULT_DIRS[lang];
}

class LruCache {
  constructor(max) {
    this.max = max;
    this.map = new Map();
  }
  get(key) {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key, v) {
    this.map.delete(key);
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}

/** One copy: its archives, sounds and scripts. Throws if the folder is not a copy of the game. */
function openCopy(lang, dir) {
  for (const base of ARCHIVES) {
    for (const ext of ['idx', 'lb5']) {
      if (!fs.existsSync(path.join(dir, `${base}.${ext}`))) throw new Error(`${base}.${ext} not found in ${dir}`);
    }
  }
  const archives = {};
  const fds = {};
  for (const base of ARCHIVES) {
    archives[base] = readLb5Index(dir, base);
    fds[base] = fs.openSync(archives[base].lb5Path, 'r');
  }
  // sounds by lowercased stem; the engine looks in mpi1, then mpi2
  const sounds = new Map();
  const soundDirs = {};
  const inBoth = [];
  for (const sub of SOUND_DIRS) {
    const files = fs.readdirSync(path.join(dir, sub)).filter((f) => /\.mpi$/i.test(f));
    soundDirs[sub] = files.length;
    for (const file of files) {
      const stem = file.replace(/\.mpi$/i, '').toLowerCase();
      if (sounds.has(stem)) inBoth.push(stem);
      else sounds.set(stem, { name: file, stem, dir: sub, file: path.join(dir, sub, file) });
    }
  }
  // the scripts, decrypted, fixed and parsed; `originals` keeps every script as the archive has it
  const scripts = new Map();
  const originals = [];
  const fixes = { applied: [], failed: [], dropped: [] };
  for (const entry of archives.exec.list) {
    const raw = decryptScript(readSlice(fds.exec, entry.offset, entry.size));
    const stem = entry.stem;
    originals.push({ name: entry.name, raw });
    const fixed = applyScriptFixes(lang, stem, raw);
    fixes.applied.push(...fixed.applied);
    fixes.failed.push(...fixed.failed);
    if (fixed.dropped) fixes.dropped.push(stem);
    else scripts.set(stem, { raw, parsed: parseScript(entry.name, fixed.bytes, lang) });
  }
  return { lang, dir, archives, fds, sounds, soundDirs, inBoth, scripts, originals, fixes };
}

/** Both copies. `dirs` defaults to copyDir() for each language. */
export function createStore(dirs = Object.fromEntries(LANGS.map((l) => [l, copyDir(l)]))) {
  const copies = {};
  for (const [lang, dir] of Object.entries(dirs)) copies[lang] = openCopy(lang, dir);
  const pictures = new LruCache(200);

  const copy = (lang) => {
    const c = copies[lang];
    if (!c) throw new Error(`no ${lang} copy`);
    return c;
  };

  /** An archive entry by name, ignoring case and any extension, or null. */
  function entry(lang, archive, name) {
    return copy(lang).archives[archive].map.get(name.replace(/\.[^.]+$/, '').toLowerCase()) || null;
  }

  /** A picture from `archive` ('event', 'FACE', 'imgfrm'), decoded: { width, height, rgba }, or null. */
  function picture(lang, archive, name) {
    const e = entry(lang, archive, name);
    if (!e) return null;
    const key = `${lang}/${archive}/${e.stem}`;
    let pic = pictures.get(key);
    if (!pic) {
      pic = decodeBp3(readSlice(copy(lang).fds[archive], e.offset, e.size));
      pictures.set(key, pic);
    }
    return pic;
  }

  /** The same picture as a PNG, or null. */
  function picturePng(lang, archive, name) {
    const pic = picture(lang, archive, name);
    return pic ? encodePng(pic.width, pic.height, pic.rgba) : null;
  }

  /** A sound by name (as the scripts write it), or null: { name, stem, dir, file }. */
  function sound(lang, name) {
    return copy(lang).sounds.get(name.replace(/\.mpi$/i, '').toLowerCase()) || null;
  }

  /** A sound as a WAV file, or null. */
  function soundWav(lang, name) {
    const s = sound(lang, name);
    return s ? mpiToWav(fs.readFileSync(s.file)) : null;
  }

  /** A parsed script by name, ignoring case, or null. */
  function script(lang, name) {
    return copy(lang).scripts.get(name.toLowerCase())?.parsed || null;
  }

  /**
   * The sizes of every picture and the length of every sound, from their headers: { pictures: { event, FACE,
   * imgfrm: { stem: [width, height] } }, sounds: { stem: ms } }. A sound's length is its data over its byte rate.
   */
  const catalogs = {};
  function catalog(lang) {
    if (catalogs[lang]) return catalogs[lang];
    const c = copy(lang);
    const pictures = {};
    const head = Buffer.alloc(12);
    for (const base of ['event', 'FACE', 'imgfrm']) {
      pictures[base] = {};
      for (const e of c.archives[base].list) {
        fs.readSync(c.fds[base], head, 0, 12, e.offset);
        pictures[base][e.stem] = [head.readUInt32LE(4), head.readUInt32LE(8)];
      }
    }
    const sounds = {};
    const buf = Buffer.alloc(256);
    for (const s of c.sounds.values()) {
      const fd = fs.openSync(s.file, 'r');
      const n = fs.readSync(fd, buf, 0, 256, 0);
      fs.closeSync(fd);
      const h = readMpiHeader(buf.subarray(0, n));
      sounds[s.stem] = Math.round((h.dataSize * 1000) / (h.rate * h.channels * (h.bits / 8)));
    }
    catalogs[lang] = { pictures, sounds };
    return catalogs[lang];
  }

  /** What each copy holds. */
  function info() {
    return Object.fromEntries(Object.values(copies).map((c) => [c.lang, {
      archives: Object.fromEntries(ARCHIVES.map((b) => [b, c.archives[b].list.length])),
      sounds: c.soundDirs,
      scripts: c.scripts.size,
      fixes: c.fixes.applied.map((f) => `${f.script}:${f.line}`),
    }]));
  }

  return { copies, entry, picture, picturePng, sound, soundWav, script, info, catalog };
}
