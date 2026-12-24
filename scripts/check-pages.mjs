// Checks a static copy made by build-pages.mjs against the port's server: every address the page can ask the
// server for must lead, in the copy (staticPath in public/js/site-paths.js), to a file that holds the same.
//
//   npm run check:pages [-- --out <folder>]      (default: dist)
//
// The server's answers are made here as the server makes them (respond in server/server.mjs, from the game's own
// files), and the copy's files are read and decoded from the folder itself: the build's cache has no part in it.
//   info, catalogs, scripts   the same bytes, in every language the server answers in
//   pictures                  the server's PNG and the copy's WebP decoded: the same size and the same pixels, for
//                             every picture of every archive in every language; where the server
//                             sends an upscaled picture (a WebP, from npm run pack-pictures), the same bytes
//   sound                     the server's WAV and the copy's file decoded: a FLAC the same samples; an Opus file
//                             the same channels, its length within 5 ms and its level within 1 dB
//   the page                  public/ as it is, and index.html as the build makes it from today's public/
//   nothing missing           an address the server answers always has its file
//   nothing extra             an address the server has nothing at has no file, and every file is one of the above
//   the host's limits         Cloudflare Pages: 20,000 files, 25 MiB a file
// Names are compared as the folder has them, letter case and all: this disk ignores case and Pages does not.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createStore, SHOWN_LANGS } from '../server/store.mjs';
import { respond } from '../server/server.mjs';
import { ARCHIVE_FOLDERS, MISSING, readSite, staticPath } from '../public/js/site-paths.js';
import {
  decodeSound, decodeWebp, each, FLAC_EXT, hashOf, HEADERS, LENGTH_SLACK_S, levelDb, MAX_FILE_BYTES, MAX_FILES, mb, NOT_FOUND,
  outDirOf, pageFor, PUBLIC_DIR, publicFiles, setId, walk, wavInfo, WORKERS,
} from './pages-lib.mjs';

const OUT = outDirOf();
const LEVEL_SLACK_DB = 1;
const ROUTES = { event: 'img', imgfrm: 'frm', FACE: 'face' };
const started = Date.now();
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** A PNG's pixels as RGBA: 8-bit truecolour with or without alpha, not interlaced, which is what the server sends. */
function decodePng(png) {
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let p = 8; p + 12 <= png.length;) {
    const len = png.readUInt32BE(p);
    const type = png.toString('latin1', p + 4, p + 8);
    const data = png.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = { 2: 3, 6: 4 }[data[9]];
      if (data[8] !== 8 || !channels || data[12] !== 0) throw new Error('a PNG this check cannot read');
    } else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const row = width * channels;
  if (raw.length !== height * (row + 1)) throw new Error('a PNG of the wrong length');
  const px = Buffer.alloc(height * row);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    const src = y * (row + 1) + 1;
    const dst = y * row;
    if (filter === 0) { // the server's rows are all this kind
      raw.copy(px, dst, src, src + row);
      continue;
    }
    for (let x = 0; x < row; x++) {
      const a = x >= channels ? px[dst + x - channels] : 0;
      const b = y ? px[dst - row + x] : 0;
      const c = y && x >= channels ? px[dst - row + x - channels] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`PNG filter ${filter}`);
      px[dst + x] = (raw[src + x] + pred) & 255;
    }
  }
  if (channels === 4) return { width, height, rgba: px };
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let i = 0, j = 0; i < px.length; i += 3, j += 4) px.copy(rgba, j, i, i + 3);
  return { width, height, rgba };
}

async function main() {
  if (!fs.existsSync(path.join(OUT, 'site.json'))) throw new Error(`${OUT} is not a static copy (npm run build:pages makes one)`);
  const store = createStore();
  const siteJson = JSON.parse(fs.readFileSync(path.join(OUT, 'site.json'), 'utf-8'));
  const site = readSite(siteJson);
  const names = walk(OUT);
  const files = new Set(names);
  const read = (rel) => fs.readFileSync(path.join(OUT, rel));
  const reached = new Set(); // the copy's files some lookup led to, or that are the page's or the host's
  const wrong = [];
  const counts = { lookups: 0, json: 0, pictures: 0, upscaled: 0, sounds: 0, absent: 0 };

  /** The server's answer at `url` (null for none), and the copy's file for it (null for none). */
  const lookup = (url) => {
    counts.lookups++;
    const a = respond(store, url);
    const at = staticPath(url, site);
    const has = at !== MISSING && files.has(at);
    if (a?.status !== 200) {
      counts.absent++;
      if (has) wrong.push(`${url}: the server has nothing, the copy has ${at}`);
      return null;
    }
    if (!has) {
      wrong.push(`${url}: the copy has no file (${at})`);
      return null;
    }
    reached.add(at);
    return { body: a.body, type: a.type, at };
  };

  // ---- the host's files and the page ----
  const same = (rel, want, what) => {
    if (!files.has(rel)) return wrong.push(`${rel}: not in the copy`);
    reached.add(rel);
    if (!read(rel).equals(Buffer.from(want))) wrong.push(`${rel}: not ${what}`);
    return null;
  };
  same('/_headers', HEADERS, 'the build\'s');
  same('/404.html', NOT_FOUND, 'the build\'s');
  reached.add('/site.json');
  for (const rel of publicFiles()) {
    const data = fs.readFileSync(path.join(PUBLIC_DIR, rel.slice(1)));
    if (rel === '/index.html') same(rel, pageFor(data.toString('utf-8'), siteJson), 'the start page as public/ has it now, with the copy\'s addresses');
    else same(rel, data, 'as public/ has it now');
  }
  const html = read('/index.html').toString('utf-8');
  for (const m of html.matchAll(/\b(?:src|href)="(\/[^"]*)"/g)) {
    if (m[1] !== '/' && !files.has(m[1])) wrong.push(`index.html names ${m[1]}, which the copy has not got`);
  }
  if (/"\/api\//.test(html)) wrong.push('index.html still names an /api/ address');

  // ---- info, catalogs, scripts: the same bytes ----
  const json = (url) => {
    const hit = lookup(url);
    if (!hit) return;
    counts.json++;
    if (!read(hit.at).equals(hit.body)) wrong.push(`${url}: ${hit.at} is not what the server sends`);
  };
  const langs = [...SHOWN_LANGS, 'xx'];
  json('/api/info');
  for (const lang of langs) json(`/api/catalog/${lang}`);
  // every script either copy's archive has (the one the port leaves out among them), as named and in capitals
  const scripts = new Set(['nosuchscript']);
  for (const copy of Object.values(store.copies)) for (const e of copy.archives.exec.list) scripts.add(e.stem).add(e.stem.toUpperCase());
  for (const lang of langs) for (const name of scripts) json(`/api/script/${lang}/${encodeURIComponent(name)}`);

  // ---- pictures: the same pixels ----
  const decoded = new Map(); // a copy's address → the promise of its pixels' { width, height, hash }
  const pixelsAt = (at) => {
    if (!decoded.has(at)) {
      decoded.set(at, (async () => {
        const webp = read(at);
        if (webp.toString('latin1', 0, 4) !== 'RIFF' || webp.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
        const pic = await decodeWebp(webp);
        return { width: pic.width, height: pic.height, hash: sha(pic.rgba) };
      })());
    }
    return decoded.get(at);
  };
  const pictureJobs = [];
  for (const [archive, route] of Object.entries(ROUTES)) {
    const stems = new Set(['nosuchpicture']);
    for (const copy of Object.values(store.copies)) for (const e of copy.archives[archive].list) stems.add(e.stem);
    const first = store.copies.en.archives[archive].list[0];
    stems.add(first.name).add(first.name.toUpperCase()).add(first.stem.toUpperCase()); // with its extension, and in capitals
    for (const name of stems) for (const lang of langs) pictureJobs.push({ url: `/api/${route}/${lang}/${encodeURIComponent(name)}` });
  }
  let tick = 0;
  await each(pictureJobs, WORKERS, async ({ url }) => {
    const hit = lookup(url);
    if (++tick % 1500 === 0) console.log(`  pictures: ${tick} of ${pictureJobs.length} lookups`);
    if (!hit) return;
    if (hit.type === 'image/webp') { // an upscaled picture: the pack's file, as the server sends it
      counts.upscaled++;
      if (!read(hit.at).equals(hit.body)) wrong.push(`${url}: ${hit.at} is not the upscaled picture the server sends`);
      return;
    }
    counts.pictures++;
    try {
      const want = decodePng(hit.body);
      const got = await pixelsAt(hit.at);
      if (got.width !== want.width || got.height !== want.height) wrong.push(`${url}: ${hit.at} is ${got.width} x ${got.height}, the server's is ${want.width} x ${want.height}`);
      else if (got.hash !== sha(want.rgba)) wrong.push(`${url}: ${hit.at} has other pixels than the server's`);
    } catch (err) {
      wrong.push(`${url}: ${hit.at}: ${err.message}`);
    }
  });

  // ---- sound: the same samples, or the same length and level ----
  const heard = new Map(); // a copy's address + the WAV's hash → the promise of what is wrong with it, or null
  let worstLength = 0;
  let worstLevel = 0;
  const soundAt = (at, wav) => {
    const key = `${at} ${sha(wav)}`;
    if (!heard.has(key)) {
      heard.set(key, (async () => {
        const info = wavInfo(wav);
        if (!info) return 'the server\'s answer is not a WAV';
        const head = read(at).subarray(0, 4);
        const flac = at.endsWith(`.${FLAC_EXT}`);
        if (flac ? head.toString('latin1') !== 'fLaC' : head.readUInt32BE(0) !== 0x1a45dfa3) return `not a ${flac ? 'FLAC' : 'WebM'} file`;
        const back = await decodeSound(path.join(OUT, at));
        if (back.channels !== info.channels) return `${back.channels} channels, the WAV has ${info.channels}`;
        const samples = wav.subarray(info.offset, info.offset + info.size);
        if (flac) return back.rate === info.rate && back.pcm.equals(samples) ? null : 'its samples are not the WAV\'s';
        const off = Math.abs(back.seconds - info.seconds);
        worstLength = Math.max(worstLength, off);
        if (off > LENGTH_SLACK_S) return `${back.seconds.toFixed(4)} s long, the WAV is ${info.seconds.toFixed(4)} s`;
        const level = levelDb(samples);
        if (level > -60 && info.seconds > 0.2) { // a sound that is there to be heard
          const by = Math.abs(levelDb(back.pcm) - level);
          worstLevel = Math.max(worstLevel, by);
          if (by > LEVEL_SLACK_DB) return `${by.toFixed(2)} dB from the WAV's level`;
        }
        return null;
      })());
    }
    return heard.get(key);
  };
  const soundNames = new Set(['nosuchsound']);
  for (const copy of Object.values(store.copies)) for (const s of copy.sounds.values()) soundNames.add(s.stem);
  const firstSound = store.copies.en.sounds.values().next().value;
  soundNames.add(firstSound.name).add(firstSound.stem.toUpperCase()); // with its extension, and in capitals
  const soundJobs = [];
  for (const name of soundNames) for (const lang of langs) soundJobs.push(`/api/audio/${lang}/${encodeURIComponent(name)}`);
  tick = 0;
  await each(soundJobs, WORKERS, async (url) => {
    const hit = lookup(url);
    if (++tick % 3000 === 0) console.log(`  sound: ${tick} of ${soundJobs.length} lookups`);
    if (!hit) return;
    counts.sounds++;
    try {
      const bad = await soundAt(hit.at, hit.body);
      if (bad) wrong.push(`${url}: ${hit.at}: ${bad}`);
    } catch (err) {
      wrong.push(`${url}: ${hit.at}: ${err.message}`);
    }
  });

  // ---- the copy's own list against the page's ----
  // The page asks for a language's own picture only where the catalog says it has one (assets.js, sourceOf). So a
  // picture the copy holds for a language must be on the catalog's list, or the page would never show it.
  const catalog = JSON.parse(respond(store, '/api/catalog/en').body);
  for (const [lang, by] of Object.entries(siteJson.pictures.own)) {
    for (const [folder, stems] of Object.entries(by)) {
      const archive = Object.keys(ARCHIVE_FOLDERS).find((a) => ARCHIVE_FOLDERS[a] === folder);
      const d = catalog.languages?.[lang];
      const listed = new Set([...(d?.differ[archive] || []), ...Object.keys(d?.only[archive] || {})]);
      const unlisted = stems.filter((s) => !listed.has(s));
      if (unlisted.length) wrong.push(`${lang} ${archive}: the copy has its own ${unlisted.join(', ')}, which the catalog does not list for it`);
    }
  }
  // ---- the ids in the addresses ----
  // The host tells a browser to keep a picture or a sound for good. That holds only if an address never has other
  // bytes: so the id in it must be the one these very files give, worked out here from the folder.
  for (const [folder, kind, what] of [['g', 'pictures', 'pictures'], ['s', 'sounds', 'sounds']]) {
    const id = siteJson[kind]?.id;
    if (!/^[0-9a-f]{12}$/.test(id || '')) {
      wrong.push(`site.json has no id for the ${what}: they would be at addresses that say nothing of what they hold`);
      continue;
    }
    const at = `/${folder}/${id}/`;
    const held = names.filter((f) => f.startsWith(at));
    const from = setId(held.map((f) => ({ name: f.slice(at.length), hash: hashOf(read(f)) })));
    if (from !== id) wrong.push(`the ${what} are under ${at}, and are not the ones that id is of (theirs is ${from}): a browser that has an earlier build's would keep them`);
  }
  if (String(siteJson.languages) !== String(SHOWN_LANGS.filter((l) => (l !== 'ja' || store.japanese()) && (l !== 'es' || store.spanish()) && (l !== 'pt' || store.portuguese())))) wrong.push(`site.json's languages are ${siteJson.languages}`);
  if (store.japaneseProblem()) wrong.push(`Japanese was not compared: ${store.japaneseProblem()}`);
  if (store.spanishProblem()) wrong.push(`Spanish was not compared: ${store.spanishProblem()}`);
  if (store.portugueseProblem()) wrong.push(`Portuguese was not compared: ${store.portugueseProblem()}`);

  // ---- nothing extra, and the host's limits ----
  const extra = names.filter((f) => !reached.has(f));
  if (extra.length) wrong.push(`${extra.length} files no address leads to: ${extra.slice(0, 12).join(', ')}${extra.length > 12 ? ', ...' : ''}`);
  const lower = new Map();
  for (const f of names) {
    const k = f.toLowerCase();
    if (lower.has(k)) wrong.push(`${f} and ${lower.get(k)} differ only in case`);
    lower.set(k, f);
  }
  const groups = {};
  let total = 0;
  let largest = { rel: '', size: 0 };
  for (const f of names) {
    const size = fs.statSync(path.join(OUT, f)).size;
    total += size;
    if (size > largest.size) largest = { rel: f, size };
    const parts = f.split('/');
    const group = parts[1] === 'g' ? `pictures, ${parts[3]} ${parts[4]}` : parts[1] === 's' ? `sound, ${path.extname(f).slice(1)}`
      : parts[1] === 'data' ? (parts[2] === 'script' ? `scripts, ${parts[3]}` : 'catalogs and info') : 'the page and the host\'s files';
    const g = groups[group] ||= { files: 0, bytes: 0 };
    g.files++;
    g.bytes += size;
  }
  if (names.length > MAX_FILES) wrong.push(`${names.length} files: Cloudflare Pages takes ${MAX_FILES}`);
  if (largest.size > MAX_FILE_BYTES) wrong.push(`${largest.rel} is ${mb(largest.size)}: Cloudflare Pages takes 25 MiB a file`);

  for (const [group, g] of Object.entries(groups).sort()) console.log(`  ${group.padEnd(30)} ${String(g.files).padStart(5)} files ${mb(g.bytes).padStart(9)}`);
  console.log(`[check-pages] ${OUT}: ${names.length} files of ${MAX_FILES} allowed, ${mb(total)}; the largest is ${largest.rel}, ${mb(largest.size)} of 25 allowed`);
  console.log(`[check-pages] ${counts.lookups} lookups: ${counts.json} answers the same bytes, ${counts.pictures} pictures the same pixels (${decoded.size} files decoded), ${counts.upscaled} upscaled pictures the same bytes, `
    + `${counts.sounds} sounds (${heard.size} files decoded; an Opus file at most ${(worstLength * 1000).toFixed(2)} ms and ${worstLevel.toFixed(2)} dB from its WAV), `
    + `${counts.absent} the server has nothing at and neither has the copy; ${((Date.now() - started) / 1000).toFixed(0)} s`);
  if (wrong.length) {
    console.error(`[check-pages] ${wrong.length} wrong:\n  ${wrong.slice(0, 40).join('\n  ')}${wrong.length > 40 ? '\n  ...' : ''}`);
    process.exitCode = 1;
  } else {
    console.log('[check-pages] Every address finds in the copy what the server sends, and the copy has nothing else.');
  }
}

main().catch((err) => {
  console.error(`[check-pages] ${err.stack || err.message}`);
  process.exitCode = 1;
});
