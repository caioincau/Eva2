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
import { fitPicture, hasPs2, openPs2, ps2Dir } from './ps2.mjs';
import { editsFile, hasPsp, openPsp, pspFile, readEdits } from './psp.mjs';
import { esDir, hasSpanish, misfit, openSpanish } from './spanish.mjs';
import { ptDir, hasPortuguese, misfitPortuguese, openPortuguese } from './portuguese.mjs';
import { ARCHIVE_FOLDERS, fileName } from '../public/js/site-paths.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOADS = path.join(os.homedir(), 'Downloads');

// Each copy's folder: GOS2_EN_DIR / GOS2_RU_DIR, else game-data/en or game-data/ru in the project, else where the
// copies were unpacked. Japanese is not a copy of its own: it runs the English copy with the
// PS2 edition's text (server/japanese.mjs) and the original pictures (JA_PICTURES, below), when the PS2 files are
// there. Nor is Spanish: it runs the English copy with its own text (server/spanish.mjs), when that is there.
// Nor is Portuguese: it runs the English copy with its own text (server/portuguese.mjs), when that is there.
export const LANGS = ['en', 'ru'];
export const SHOWN_LANGS = ['en', 'ru', 'ja', 'es', 'pt'];
/** Languages that run the English copy's pictures, sound and scripts. */
export const ENGLISH_COPY_LANGS = ['ja', 'es', 'pt'];

/**
 * The pictures Japanese has its own of: the 14 the English patch translated (npm run compare-pictures,
 * data/picture-differences.json, englishPatch.changed), whose originals the English copy hasn't got. The title
 * cards, the chapter cards, two story cards and the copyright notice. The copyright notice, z1, is the Russian
 * copy's, which kept the Windows original (it differs from the PS2 edition's by 1.4 levels a pixel on average);
 * the other 13 are the PS2 edition's, scaled to the Windows sizes, the Russian copy having lettered them.
 */
export const JA_PICTURES = ['c082', 'c233', 'dai0', 'dai0e', 'dai1', 'dai2', 'dai3', 'dai4', 'dai5', 'dai6', 'dai7', 'dai8', 'daieva', 'z1'];
const JA_FROM_RUSSIAN = ['z1'];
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

/** Buffers by key, the least recently used dropped once they pass `maxBytes` together. */
class ByteCache {
  constructor(maxBytes) {
    this.max = maxBytes;
    this.bytes = 0;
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
    const old = this.map.get(key);
    if (old) this.bytes -= old.length;
    this.map.delete(key);
    this.map.set(key, v);
    this.bytes += v.length;
    for (const [k, b] of this.map) {
      if (this.bytes <= this.max || k === key) break;
      this.map.delete(k);
      this.bytes -= b.length;
    }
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

/** Both copies, with the PS2 edition's Japanese and the Spanish if their files are there. `dirs`: copyDir() for each. */
// The upscaled pictures (npm run pack-pictures): GOS2_PICTURES_2X_DIR, else game-data/pictures-2x in the project.
// Each is a WebP twice as wide and as tall as the picture it stands for, at <lang>/<event|face>/<name>.webp, sent
// in that picture's place; the catalog still gives the game's own sizes, which is how the page knows one from the
// other (public/js/picture-size.js). Without the folder, or for a picture it lacks, the game's own is sent.
export const PACK_DIR = process.env.GOS2_PICTURES_2X_DIR || path.join(PROJECT_ROOT, 'game-data', 'pictures-2x');
// The archives whose pictures may be packed. The menus' art (imgfrm) with them: the page cuts it up at fixed places
// and keys colours out of it, and does both at the size a picture comes (picture-size.js).
export const PACKED_ARCHIVES = ['event', 'FACE', 'imgfrm'];
const bytesOf = (pic) => Buffer.from(pic.rgba.buffer, pic.rgba.byteOffset, pic.rgba.byteLength);

export function createStore(dirs = Object.fromEntries(LANGS.map((l) => [l, copyDir(l)])), japaneseDir = ps2Dir(), packDir = PACK_DIR, englishFile = pspFile(), spanishDir = esDir(), portugueseDir = ptDir()) {
  const copies = {};
  for (const [lang, dir] of Object.entries(dirs)) copies[lang] = openCopy(lang, dir);
  const pictures = new LruCache(200);
  // A picture's PNG, kept: made again for every request, a large one took the server 150 ms each time, and the
  // small ones behind it waited. Japanese's pictures that are English's share English's.
  const pngs = new ByteCache(192 * 1024 * 1024);
  const keyOf = new WeakMap(); // a decoded picture → the key it is kept under
  let ps2;
  let ps2Problem = null;
  /**
   * The PS2 edition (server/ps2.mjs), opened when first asked for, or null without its files. Files that are there
   * and can't be read are null too, said once: thrown from here, the English and Russian catalogs and scripts,
   * which ask for it, answered 500 every time. japaneseProblem() says so to the build and the checks, which stop.
   */
  const japanese = () => {
    if (ps2 !== undefined) return ps2;
    ps2 = null;
    if (!hasPs2(japaneseDir)) return ps2;
    try {
      ps2 = openPs2(japaneseDir);
    } catch (err) {
      ps2Problem = `The PS2 edition's files in ${japaneseDir} can't be read (${err.message})`;
      console.error(`${ps2Problem}: going on without Japanese`);
    }
    return ps2;
  };
  /** Why there is no Japanese though its files are there, or null. */
  const japaneseProblem = () => {
    japanese();
    return ps2Problem;
  };

  let pspScripts;
  let pspProblem = null;
  /**
   * The PSP edition's scripts (server/psp.mjs), whose English translation is the English text (server/english.mjs):
   * opened when first asked for, or null without the file, when English is the Windows copy's own. A file that is
   * there and can't be read is null too, said once, as with the PS2 edition's above. With them come the lines this
   * version words otherwise; a file of those that can't be read leaves the translation as it was, said once.
   */
  const psp = () => {
    if (pspScripts !== undefined) return pspScripts;
    pspScripts = null;
    if (!englishFile || !hasPsp(englishFile)) return pspScripts;
    try {
      pspScripts = openPsp(englishFile);
    } catch (err) {
      pspProblem = `The PSP edition's scripts in ${englishFile} can't be read (${err.message})`;
      console.error(`${pspProblem}: going on with the Windows copy's English`);
      return pspScripts;
    }
    try {
      pspScripts.edits = readEdits();
    } catch (err) {
      pspProblem = `The reworded lines in ${editsFile()} can't be read (${err.message})`;
      console.error(`${pspProblem}: going on without them`);
    }
    return pspScripts;
  };
  /** Why English is not the PSP translation, or not as reworded, though the file for it is there, or null. */
  const englishProblem = () => {
    psp();
    return pspProblem;
  };

  let esScripts;
  let esProblem = null;
  /**
   * The Spanish scripts (server/spanish.mjs), opened when first asked for, or null without the files. Files that are
   * there and can't be read, or don't fit the English scripts, are null too, said once, as with the PS2 edition's
   * above: every language's scripts are served with their Spanish lines, and would all fail with them.
   */
  const spanish = () => {
    if (esScripts !== undefined) return esScripts;
    esScripts = null;
    if (!hasSpanish(spanishDir)) return esScripts;
    try {
      const opened = openSpanish(spanishDir);
      const why = misfit(opened.scripts, copy('en').scripts);
      if (why) esProblem = `The Spanish scripts in ${spanishDir} don't fit the English ones (${why})`;
      else esScripts = opened;
    } catch (err) {
      esProblem = `The Spanish scripts in ${spanishDir} can't be read (${err.message})`;
    }
    if (esProblem) console.error(`${esProblem}: going on without Spanish`);
    return esScripts;
  };
  /** Why there is no Spanish though its files are there, or null. */
  const spanishProblem = () => {
    spanish();
    return esProblem;
  };

  let ptScripts;
  let ptProblem = null;
  /**
   * The Portuguese line maps (server/portuguese.mjs), opened when first asked for, or null without the files.
   * Files that are there and can't be read, or don't fit the English scripts, are null too, said once.
   */
  const portuguese = () => {
    if (ptScripts !== undefined) return ptScripts;
    ptScripts = null;
    if (!hasPortuguese(portugueseDir)) return ptScripts;
    try {
      const opened = openPortuguese(portugueseDir);
      const why = misfitPortuguese(opened.scripts, copy('en').scripts);
      if (why) ptProblem = `The Portuguese lines in ${portugueseDir} don't fit the English scripts (${why})`;
      else ptScripts = opened;
    } catch (err) {
      ptProblem = `The Portuguese lines in ${portugueseDir} can't be read (${err.message})`;
    }
    if (ptProblem) console.error(`${ptProblem}: going on without Portuguese`);
    return ptScripts;
  };
  /** Why there is no Portuguese though its files are there, or null. */
  const portugueseProblem = () => {
    portuguese();
    return ptProblem;
  };

  const copy = (lang) => {
    const c = copies[lang];
    if (!c) throw new Error(`no ${lang} copy`);
    return c;
  };

  /** An archive entry by name, ignoring case and any extension, or null. */
  function entry(lang, archive, name) {
    return copy(lang).archives[archive].map.get(name.replace(/\.[^.]+$/, '').toLowerCase()) || null;
  }

  /**
   * A picture from `archive` ('event', 'FACE', 'imgfrm'), decoded: { width, height, rgba }, or null. Japanese's
   * are the English copy's, but for JA_PICTURES, and Spanish's and Portuguese's all are.
   */
  function picture(lang, archive, name) {
    if (lang === 'es' || lang === 'pt') return picture('en', archive, name);
    if (lang === 'ja') {
      const stem = name.replace(/\.[^.]+$/, '').toLowerCase();
      const en = entry('en', archive, name);
      if (archive !== 'event' || !JA_PICTURES.includes(stem) || !en || !japanese()) return picture('en', archive, name);
      if (JA_FROM_RUSSIAN.includes(stem) && copies.ru) return picture('ru', archive, name);
      const key = `ja/${archive}/${stem}`;
      let pic = pictures.get(key);
      if (!pic) {
        const [w, h] = catalog('en').pictures.event[en.stem];
        pic = fitPicture(japanese().picture(stem), w, h);
        pictures.set(key, pic);
        keyOf.set(pic, key);
      }
      return pic;
    }
    const e = entry(lang, archive, name);
    if (!e) return null;
    const key = `${lang}/${archive}/${e.stem}`;
    let pic = pictures.get(key);
    if (!pic) {
      pic = decodeBp3(readSlice(copy(lang).fds[archive], e.offset, e.size));
      pictures.set(key, pic);
      keyOf.set(pic, key);
    }
    return pic;
  }

  /** The same picture as a PNG, or null. */
  function picturePng(lang, archive, name) {
    const pic = picture(lang, archive, name);
    if (!pic) return null;
    const key = keyOf.get(pic);
    let png = pngs.get(key);
    if (!png) {
      png = encodePng(pic.width, pic.height, pic.rgba);
      pngs.set(key, png);
    }
    return png;
  }

  const sameAsEnglish = new Map(); // 'archive/stem' → whether Russian's picture has English's pixels
  const unpacked = new Set(); // the packed files looked for and not there: the pack is read as it stood at the start
  /**
   * The upscaled picture packed for this one (PACK_DIR), as WebP bytes, or null. A language is sent its own where
   * its picture is not English's (Russian's signs and cards, Japanese's 14), else English's, as the static copy
   * has one file for both; its own that is not packed is null, never English's.
   */
  function packedPicture(lang, archive, name) {
    if (!packDir || !PACKED_ARCHIVES.includes(archive)) return null;
    const e = entry(lang === 'ja' || lang === 'es' || lang === 'pt' ? 'en' : lang, archive, name);
    if (!e) return null;
    const stem = e.stem.toLowerCase();
    let from = 'en';
    if (lang === 'ja') {
      if (archive === 'event' && JA_PICTURES.includes(stem) && japanese()) from = 'ja';
    } else if (lang !== 'en' && lang !== 'es' && lang !== 'pt' && copies.en) {
      const k = `${lang}/${archive}/${stem}`;
      let same = sameAsEnglish.get(k);
      if (same === undefined) {
        const en = picture('en', archive, name);
        const own = picture(lang, archive, name);
        same = !!en && en.width === own.width && en.height === own.height && bytesOf(en).equals(bytesOf(own));
        sameAsEnglish.set(k, same);
      }
      if (!same) from = lang;
    }
    const key = `2x/${from}/${archive}/${stem}`;
    if (unpacked.has(key)) return null;
    let webp = pngs.get(key);
    if (!webp) {
      const file = path.join(packDir, from, ARCHIVE_FOLDERS[archive], `${fileName(stem)}.webp`);
      if (!fs.existsSync(file)) {
        unpacked.add(key);
        return null;
      }
      webp = fs.readFileSync(file);
      pngs.set(key, webp);
    }
    return webp;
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

  return { copies, japanese, japaneseProblem, psp, englishProblem, spanish, spanishProblem, portuguese, portugueseProblem, entry, picture, picturePng, packedPicture, sound, soundWav, script, info, catalog };
}
