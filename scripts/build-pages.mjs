// A static copy of the port for a host with no server of its own, such as Cloudflare Pages, and for the apps:
// the page as public/ has it, and every answer the development server would give it, each a file at an address of
// its own (public/js/site-paths.js says where). The page finds site.json in its own head and fetches from those
// addresses (public/js/site.js).
//
//   npm run build:pages [-- --out <folder>]      (default: dist)
//
// It reads the game as the server does (GOS2_EN_DIR, GOS2_RU_DIR, GOS2_JA_DIR, or the folders listed in README.md) and
// makes the files smaller on the way:
//   pictures   lossless WebP, each decoded again and compared with its source pixel for pixel. English's in full;
//              Russian's and Japanese's only where their pixels are not English's, or English has none. A picture
//              that has an upscaled one packed for it (npm run pack-pictures) is that file instead, as it is: the
//              server sends the same.
//   sound      voices and music as Opus in WebM, sound effects and the music that is loud where it loops as FLAC
//              (pages-lib.mjs, SOUND_FORMATS). Each is decoded again: a FLAC must give back its WAV's samples, an
//              Opus file its WAV's length to 5 ms.
//   scripts, catalogs, info   the server's answers as they are.
// Converted files are kept by their source's content in a cache (.cache/pages, or GOS2_CACHE_DIR), so a second run
// converts only what changed, and a run that was stopped goes on where it was. Each kind's folder there is named
// for the encoder's settings (MADE): change a setting and its name, and that kind is converted anew. The copy itself
// is written afresh each time; the folder is emptied first if an earlier build made it. Nothing is written anywhere
// else.
//
// Needs ffmpeg with libopus, and cwebp and dwebp (libwebp), on the PATH. `npm run check:pages` then compares the
// copy with the server.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createStore, copyDir, LANGS } from '../server/store.mjs';
import { respond } from '../server/server.mjs';
import { mpiToWav } from '../server/decoders.mjs';
import { editsFile } from '../server/psp.mjs';
import { ARCHIVE_FOLDERS, fileName, readSite, staticPath } from '../public/js/site-paths.js';
import {
  decodeSound, decodeWebp, each, edgeLevelDb, FFMPEG, FLAC_EXT, hashOf, HEADERS, LENGTH_SLACK_S, LOOP_EDGE_DB, MARK,
  MAX_FILE_BYTES, MAX_FILES, mb,
  NOT_FOUND, OPUS_EXT, outDirOf, pageFor, pamHeader, PUBLIC_DIR, publicFiles, ROOT, run, setId, SOUND_FORMATS, soundKinds,
  wavInfo, WORKERS,
} from './pages-lib.mjs';

const CACHE = path.resolve(process.env.GOS2_CACHE_DIR || path.join(ROOT, '.cache', 'pages'));
const ARCHIVES = ['event', 'imgfrm', 'FACE'];
// The encoders' settings, as the cache's folders are named for them: the arguments below, said short.
const MADE = { webp: 'webp-z6', flac: 'flac-12', opus: (bitrate) => `opus-${bitrate}-vbr-audio` };
const sha = (...parts) => {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest('hex');
};

/** Null when the tools can do the work, else what is missing. */
function missingTools() {
  const enc = spawnSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf-8' });
  if (enc.error || enc.status !== 0) return `ffmpeg was not found (${FFMPEG}); name it with FFMPEG=/path/to/ffmpeg`;
  // ffmpeg's own Opus encoder is experimental; libopus is the reference one
  if (!/^\s*A\S*\s+libopus\b/m.test(enc.stdout)) return 'this ffmpeg has no libopus encoder';
  if (!/^\s*A\S*\s+flac\b/m.test(enc.stdout)) return 'this ffmpeg has no FLAC encoder';
  for (const tool of ['cwebp', 'dwebp']) if (spawnSync(tool, ['-version']).error) return `${tool} is not on the PATH (it comes with libwebp)`;
  return null;
}

function checkOut(out) {
  const inside = (dir) => out === dir || out.startsWith(dir + path.sep);
  const game = [...LANGS.map(copyDir), CACHE].map((d) => path.resolve(d));
  if (out === ROOT || inside(PUBLIC_DIR) || inside(path.join(ROOT, 'server')) || inside(path.join(ROOT, 'scripts'))
    || game.some(inside) || ROOT.startsWith(out + path.sep)) {
    throw new Error(`Not a folder to build into: ${out}`);
  }
}

/**
 * Whether a build may replace `dir`: it is not there, or empty, or an earlier build made it, which the first line
 * of its _headers says (written first, so even a build that stopped part way left it).
 */
function ours(dir) {
  if (!fs.existsSync(dir)) return true;
  const names = fs.readdirSync(dir).filter((n) => n !== '.DS_Store');
  return !names.length || (names.includes('_headers') && fs.readFileSync(path.join(dir, '_headers'), 'utf-8').split('\n')[0] === MARK);
}

/**
 * The copy is written beside `out`, in a folder of its own, and takes `out`'s place only when it is whole
 * (putInPlace): a build that fails while writing leaves the last good copy as it was, where it used to leave it
 * emptied. Gives the two folders beside `out`: the one to write in, new and empty, and the one the old copy is
 * moved to for the moment of the change. Each of the three must be one a build may replace; any other is refused.
 */
function prepare(out) {
  const beside = { work: `${out}.building`, old: `${out}.replaced` };
  for (const dir of [out, beside.work, beside.old]) {
    checkOut(dir);
    if (!ours(dir)) throw new Error(`${dir} has files no build put there; give an empty or new folder with --out`);
  }
  for (const dir of [beside.work, beside.old]) fs.rmSync(dir, { recursive: true, force: true }); // what a stopped build left
  fs.mkdirSync(beside.work, { recursive: true });
  return beside;
}

function putInPlace(out, { work, old }) {
  if (fs.existsSync(out)) fs.renameSync(out, old);
  fs.renameSync(work, out);
  fs.rmSync(old, { recursive: true, force: true });
}

class Output {
  constructor(dir) {
    this.dir = dir;
    this.paths = new Set();
    this.kinds = {}; // kind → { files, bytes }
    this.count = 0;
    this.bytes = 0;
    this.largest = { rel: '', size: 0 };
  }

  /** Notes a file at `rel`; two files at one address (in any case: a host may tell case apart or not) stop the build. */
  note(rel, size, kind) {
    const key = rel.toLowerCase();
    if (this.paths.has(key)) throw new Error(`Two files at ${rel}`);
    if (size > MAX_FILE_BYTES) throw new Error(`${rel} is ${size} bytes, over the 25 MiB a file may have`);
    this.paths.add(key);
    const k = this.kinds[kind] ||= { files: 0, bytes: 0 };
    k.files++;
    k.bytes += size;
    this.count++;
    this.bytes += size;
    if (size > this.largest.size) this.largest = { rel, size };
    const file = path.join(this.dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return file;
  }

  write(rel, data, kind) {
    fs.writeFileSync(this.note(rel, typeof data === 'string' ? Buffer.byteLength(data) : data.length, kind), data);
  }

  /** A converted file from the cache: cloned where the disk can, so the copy takes no room of its own. */
  copy(rel, from, kind) {
    fs.copyFileSync(from, this.note(rel, fs.statSync(from).size, kind), fs.constants.COPYFILE_FICLONE);
  }
}

// ---- conversion, kept by the source's content ----

const making = new Map(); // cache file → the promise making it
/** The file at `rel` in the cache, made by `make()` (which gives its bytes, checked) unless it is there. */
function cached(rel, make, counts) {
  const file = path.join(CACHE, rel);
  if (making.has(file)) return making.get(file);
  const p = (async () => {
    if (fs.existsSync(file)) {
      counts.kept++;
      return file;
    }
    const data = await make();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file); // in place only whole and checked
    counts.made++;
    return file;
  })();
  making.set(file, p);
  return p;
}

/** A picture's pixels as lossless WebP, once decoding it again has given back the same bytes. */
async function toWebp(pic, what) {
  const pixels = Buffer.from(pic.rgba.buffer, pic.rgba.byteOffset, pic.rgba.byteLength);
  if (pixels.length !== pic.width * pic.height * 4) throw new Error(`${what}: ${pixels.length} bytes for ${pic.width} x ${pic.height}`);
  // -exact keeps the colour under transparent pixels, should a picture ever have any
  const webp = await run('cwebp', ['-quiet', '-lossless', '-exact', '-z', '6', '-o', '-', '--', '-'], Buffer.concat([pamHeader(pic.width, pic.height), pixels]));
  const back = await decodeWebp(webp);
  if (back.width !== pic.width || back.height !== pic.height || !back.rgba.equals(pixels)) throw new Error(`${what}: its WebP does not decode to the same pixels`);
  return webp;
}

/** A WAV as FLAC, once decoding it again has given back the same samples. */
async function toFlac(wav, info, tmp, what) {
  await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'wav', '-i', 'pipe:0', '-map_metadata', '-1', '-c:a', 'flac', '-compression_level', '12', '-f', 'flac', tmp], wav);
  try {
    const back = await decodeSound(tmp);
    if (back.channels !== info.channels || back.rate !== info.rate || !back.pcm.equals(wav.subarray(info.offset, info.offset + info.size))) {
      throw new Error(`${what}: its FLAC does not decode to the same samples`);
    }
    return fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** A WAV as Opus in WebM, once decoding it again has given back its length and channels; null if it does not. */
async function toOpus(wav, info, bitrate, tmp) {
  await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'wav', '-i', 'pipe:0', '-map_metadata', '-1',
    '-c:a', 'libopus', '-b:a', bitrate, '-vbr', 'on', '-application', 'audio', '-ar', '48000', '-f', 'webm', tmp], wav);
  try {
    const back = await decodeSound(tmp);
    return back.channels === info.channels && Math.abs(back.seconds - info.seconds) <= LENGTH_SLACK_S ? fs.readFileSync(tmp) : null;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function main() {
  const started = Date.now();
  const out = outDirOf();
  checkOut(out);
  const missing = missingTools();
  if (missing) throw new Error(`${missing}. Nothing was built.`);

  const store = createStore();
  // files that are there and can't be read: the server goes on without Japanese, a copy must not be made without it
  if (store.japaneseProblem()) throw new Error(`${store.japaneseProblem()}. Nothing was built.`);
  if (store.englishProblem()) throw new Error(`${store.englishProblem()}. Nothing was built.`);
  if (store.spanishProblem()) throw new Error(`${store.spanishProblem()}. Nothing was built.`);
  if (store.portugueseProblem()) throw new Error(`${store.portugueseProblem()}. Nothing was built.`);
  const japanese = !!store.japanese();
  const spanish = !!store.spanish();
  const portuguese = !!store.portuguese();
  const langs = ['en', 'ru', ...(japanese ? ['ja'] : []), ...(spanish ? ['es'] : []), ...(portuguese ? ['pt'] : [])];
  console.log(`[build-pages] English from ${copyDir('en')}`);
  // the English is the PSP translation's: a copy is not made with the Windows copy's own text in its place
  if (!store.psp() || !japanese) throw new Error('The PSP edition\'s SCRIPT.THFS (GOS2_PSP_FILE, or game-data/psp/) or the PS2 edition\'s files, which its lines are paired through, were not found. Nothing was built.');
  console.log(`[build-pages] English text from the PSP edition's translation (${store.psp().file})`);
  const reworded = [...store.psp().edits.values()].reduce((n, lines) => n + lines.size, 0);
  console.log(reworded ? `[build-pages] ${reworded} of its lines reworded (${editsFile()})` : `[build-pages] NO REWORDED LINES: ${editsFile()} was not found, so this copy has the translation as it is`);
  console.log(`[build-pages] Russian from ${copyDir('ru')}`);
  console.log(japanese ? '[build-pages] Japanese from the PS2 edition\'s files'
    : '[build-pages] NO JAPANESE: the PS2 edition\'s files were not found (GOS2_JA_DIR), so this copy has English and Russian only');
  console.log(spanish ? `[build-pages] Spanish from ${store.spanish().dir}`
    : '[build-pages] NO SPANISH: the Spanish scripts were not found (GOS2_ES_DIR)');
  console.log(portuguese ? `[build-pages] Portuguese from ${store.portuguese().dir}`
    : '[build-pages] NO PORTUGUESE: the Portuguese lines were not found (GOS2_PT_DIR, or data/pt)');
  fs.mkdirSync(CACHE, { recursive: true });
  const tmpDir = path.join(CACHE, 'tmp');
  fs.rmSync(tmpDir, { recursive: true, force: true }); // what a stopped run left
  fs.mkdirSync(tmpDir, { recursive: true });

  // ---- pictures: English's in full, another language's where its pixels are not English's ----
  const pictureCounts = { made: 0, kept: 0 };
  let upscaled = 0;
  const pictures = []; // { name: its place among the pictures, file, kind }
  const own = Object.fromEntries(langs.filter((l) => l !== 'en').map((l) => [l, {}]));
  let t = Date.now();
  for (const archive of ARCHIVES) {
    const folder = ARCHIVE_FOLDERS[archive];
    const stems = [...new Set(LANGS.flatMap((l) => store.copies[l].archives[archive].list.map((e) => e.stem)))];
    let done = 0;
    await each(stems, WORKERS, async (stem) => {
      let english = null;
      for (const lang of langs) {
        const pic = store.picture(lang, archive, stem);
        if (!pic) continue;
        const head = Buffer.alloc(8);
        head.writeUInt32LE(pic.width, 0);
        head.writeUInt32LE(pic.height, 4);
        const key = sha(head, pic.rgba);
        if (lang === 'en') english = key;
        else if (key === english) continue; // English's pixels: the copy sends English's file
        else (own[lang][folder] ||= []).push(stem);
        const what = `${lang} ${archive}/${stem}`;
        // the upscaled picture packed for it, which is a WebP already and goes in as it is
        const packed = store.packedPicture(lang, archive, stem);
        if (packed) upscaled++;
        const file = packed ? await cached(`pictures/2x/${sha(packed).slice(0, 2)}/${sha(packed)}.webp`, () => packed, pictureCounts)
          : await cached(`pictures/${MADE.webp}/${key.slice(0, 2)}/${key}.webp`, () => toWebp(pic, what), pictureCounts);
        pictures.push({ name: `${lang}/${folder}/${fileName(stem)}.webp`, file, kind: `pictures, ${lang} ${archive}` });
      }
      if (++done % 200 === 0) console.log(`  ${archive}: ${done} of ${stems.length}`);
    });
  }
  for (const by of Object.values(own)) for (const names of Object.values(by)) names.sort();
  console.log(`[build-pages] pictures: ${pictures.length}, ${upscaled} of them upscaled ones as they are packed (${pictureCounts.made} converted, ${pictureCounts.kept} from the cache) in ${((Date.now() - t) / 1000).toFixed(0)} s`);

  // ---- sound: one set for every language, each file as its use says ----
  t = Date.now();
  const kindOf = soundKinds(store);
  const soundCounts = { made: 0, kept: 0 };
  const sounds = []; // { name: its place among the sounds, file, kind, stem, ext }
  const fellBack = [];
  const list = [...store.copies.en.sounds.values()];
  // the copy has one file a sound: that holds only while the two copies' sounds are the same, as they are
  const russian = store.copies.ru.sounds;
  if (russian.size !== list.length) throw new Error(`The copies do not have the same sounds: ${list.length} English, ${russian.size} Russian`);
  let done = 0;
  await each(list, WORKERS, async (s) => {
    const mpi = fs.readFileSync(s.file);
    const key = sha(mpi);
    const ru = russian.get(s.stem);
    if (!ru || sha(fs.readFileSync(ru.file)) !== key) throw new Error(`The sound ${s.stem} is not the same in the Russian copy`);
    const wav = mpiToWav(mpi);
    const info = wavInfo(wav);
    if (!info || info.format !== 1 || info.bits !== 16) throw new Error(`The sound ${s.stem} is not 16-bit PCM`);
    let kind = kindOf(s.stem);
    if (kind === 'music' && edgeLevelDb(wav, info) > LOOP_EDGE_DB) kind = 'music, loud at an end'; // where a loop joins: lossless
    const fmt = SOUND_FORMATS[kind] || SOUND_FORMATS.se;
    const tmp = path.join(tmpDir, `${key}.${process.pid}`);
    const flac = () => cached(`sounds/${MADE.flac}/${key.slice(0, 2)}/${key}.${FLAC_EXT}`, () => toFlac(wav, info, `${tmp}.${FLAC_EXT}`, s.stem), soundCounts);
    let file;
    let ext = fmt.ext;
    if (fmt.codec === 'flac') {
      file = await flac();
    } else {
      const bitrate = fmt.bitrate[info.channels] || fmt.bitrate[2];
      const rel = `sounds/${MADE.opus(bitrate)}/${key.slice(0, 2)}/${key}.${OPUS_EXT}`;
      const none = path.join(CACHE, `${rel}.none`); // noted when its Opus was not its WAV's length, so it is not tried again
      let opus = null;
      if (!fs.existsSync(none)) {
        opus = await cached(rel, async () => {
          const data = await toOpus(wav, info, bitrate, `${tmp}.${OPUS_EXT}`);
          if (!data) throw Object.assign(new Error('length'), { length: true });
          return data;
        }, soundCounts).catch((err) => {
          if (!err.length) throw err;
          fs.mkdirSync(path.dirname(none), { recursive: true });
          fs.writeFileSync(none, '');
          return null;
        });
      }
      if (opus) file = opus;
      else {
        fellBack.push(s.stem);
        ext = FLAC_EXT;
        file = await flac();
      }
    }
    sounds.push({ name: `${fileName(s.stem)}.${ext}`, file, kind: `sound, ${kind} (${ext === FLAC_EXT ? 'FLAC' : 'Opus'})`, stem: s.stem, ext });
    if (++done % 500 === 0) console.log(`  sound: ${done} of ${list.length}`);
  });
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`[build-pages] sounds: ${sounds.length} (${soundCounts.made} converted, ${soundCounts.kept} from the cache) in ${((Date.now() - t) / 1000).toFixed(0)} s`);
  if (fellBack.length) console.log(`[build-pages] kept as FLAC, their Opus not being their WAV's length: ${fellBack.sort().join(', ')}`);

  // ---- the copy ----
  // the pictures' addresses have an id made from them all in them, and the sounds' one from theirs (pages-lib.mjs,
  // setId): the files are read once more for it
  const idOf = (set) => setId(set.map((p) => ({ name: p.name, hash: hashOf(fs.readFileSync(p.file)) })));
  const siteJson = {
    version: 1,
    languages: langs,
    pictures: { ext: 'webp', own, id: idOf(pictures) },
    sounds: { ext: OPUS_EXT, other: { [FLAC_EXT]: sounds.filter((s) => s.ext === FLAC_EXT).map((s) => s.stem).sort() }, id: idOf(sounds) },
  };
  const site = readSite(siteJson);
  const beside = prepare(out);
  const o = new Output(beside.work);
  o.write('_headers', HEADERS, 'the host\'s');
  o.write('404.html', NOT_FOUND, 'the host\'s');
  o.write('site.json', JSON.stringify(siteJson), 'data');
  for (const rel of publicFiles()) {
    const data = fs.readFileSync(path.join(PUBLIC_DIR, rel));
    o.write(rel.slice(1), rel === '/index.html' ? pageFor(data.toString('utf-8'), siteJson) : data, 'the page');
  }
  // the server's own answers, as they are
  const answer = (url, kind) => {
    const a = respond(store, url);
    if (!a || a.status !== 200) throw new Error(`The server has no answer at ${url}`);
    o.write(staticPath(url, site).slice(1), a.body, kind);
  };
  answer('/api/info', 'data');
  for (const lang of LANGS) answer(`/api/catalog/${lang}`, 'data');
  for (const lang of LANGS) for (const stem of store.copies[lang].scripts.keys()) answer(`/api/script/${lang}/${encodeURIComponent(stem)}`, `scripts, ${lang}`);
  const placed = [...pictures.map((p) => ({ ...p, rel: `g/${siteJson.pictures.id}/${p.name}` })), ...sounds.map((s) => ({ ...s, rel: `s/${siteJson.sounds.id}/${s.name}` }))];
  for (const p of placed.sort((a, b) => (a.rel < b.rel ? -1 : 1))) o.copy(p.rel, p.file, p.kind);

  if (o.count > MAX_FILES) throw new Error(`${o.count} files: Cloudflare Pages takes ${MAX_FILES}`);
  putInPlace(out, beside);
  for (const [kind, k] of Object.entries(o.kinds).sort()) console.log(`  ${kind.padEnd(26)} ${String(k.files).padStart(5)} files ${mb(k.bytes).padStart(9)}`);
  console.log(`[build-pages] ${out}: ${o.count} files, ${mb(o.bytes)}; the largest is ${o.largest.rel}, ${mb(o.largest.size)}; ${((Date.now() - started) / 1000).toFixed(0)} s`);
  console.log('[build-pages] npm run check:pages compares it with the server.');
}

main().catch((err) => {
  console.error(`[build-pages] ${err.stack && !/^Error: /.test(err.stack) ? err.stack : err.message}`);
  process.exitCode = 1;
});
