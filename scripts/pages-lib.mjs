// What the static copy's build (build-pages.mjs) and its check (check-pages.mjs) share: where the copy goes, what
// its limits are, which sound becomes what, the page as the copy has it, and the tools that decode a file again.
// The check decodes the copy's own files with these and compares them with what the server answers; how the build
// made them is not its business.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readSite, staticPath } from '../public/js/site-paths.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');

// Cloudflare Pages takes at most 20,000 files of at most 25 MiB each (Free plan).
export const MAX_FILES = 20000;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

// The first line of the copy's _headers file: what tells a folder an earlier build made from any other.
export const MARK = '# Made by scripts/build-pages.mjs (npm run build:pages)';

// A picture's or a sound's address has in it an id made from all of them (setId): what is at one never changes,
// and a browser keeps it without asking again. The scripts and the page may change under their names, and are
// asked for each time, as the host has it without a rule.
export const HEADERS = `${MARK}
# The game's pictures and sound: each build that changes any of them puts them all at new addresses
/g/*
  Cache-Control: public, max-age=31536000, immutable
/s/*
  Cache-Control: public, max-age=31536000, immutable
`;

/**
 * The id a set of the copy's files goes under in their addresses (site-paths.js): `files` is each one's name within
 * the set and its bytes' SHA-256, in hex. The same names with the same bytes give the same id whatever their order,
 * and any other set another.
 */
export function setId(files) {
  const h = crypto.createHash('sha256');
  for (const { name, hash } of [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) h.update(`${name}\n${hash}\n`);
  return h.digest('hex').slice(0, 12);
}
export const hashOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// With a 404.html Pages answers an address it has no file for with a 404, as the server does; without one it would
// send the start page instead, and a missing picture would look like a broken one.
export const NOT_FOUND = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Not found</title></head>
<body><p>Not found.</p><p><a href="/">Back to the start page</a></p></body>
</html>
`;

/**
 * The folder named by `--out <folder>` or `--out=<folder>`, else dist/ in the project. Any other argument stops
 * the script: one misread would have it build into, or check, dist/ where another folder was meant.
 */
export function outDirOf(argv = process.argv) {
  let out = null;
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out') out = args[++i] ?? '';
    else if (a.startsWith('--out=')) out = a.slice('--out='.length);
    else throw new Error(`Unknown argument ${a}: the only one is --out <folder>`);
    if (!out) throw new Error('--out needs a folder');
  }
  return path.resolve(out ?? path.join(ROOT, 'dist'));
}

/**
 * Every file under `dir`, as '/a/b.c', by the exact names the folder has them under. Not .DS_Store, which Finder
 * leaves in a folder it has shown: it is no build's, and the host is not sent it (Pages leaves it out too).
 */
export function walk(dir, rel = '', out = []) {
  for (const ent of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    if (ent.name === '.DS_Store') continue;
    const r = `${rel}/${ent.name}`;
    if (ent.isDirectory()) walk(dir, r, out);
    else out.push(r);
  }
  return out;
}

/** The page's own files under public/, as '/a/b.c': what the copy has of the page. Dot files are left out. */
export function publicFiles(rel = '', out = []) {
  for (const ent of fs.readdirSync(path.join(PUBLIC_DIR, rel), { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const r = `${rel}/${ent.name}`;
    if (ent.isDirectory()) publicFiles(r, out);
    else if (ent.isFile()) out.push(r);
  }
  return out;
}

// ---- the page ----

// `import ... from '...'`, `export ... from '...'` and `import '...'`, at the start of a line
const IMPORT = /^[ \t]*(?:import|export)\b(?:[^'";]*?\bfrom)?[ \t]*['"](\.{1,2}\/[^'"]+)['"]/gm;

/** The modules the page's `entry` reaches (addresses under public/, without the entry), nearest first. */
export function pageModules(entry) {
  const seen = new Set([entry]);
  const order = [];
  let level = [entry];
  while (level.length) {
    const next = [];
    for (const rel of level) {
      const src = fs.readFileSync(path.join(PUBLIC_DIR, rel), 'utf-8');
      for (const m of src.matchAll(IMPORT)) {
        const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
        if (to.startsWith('..') || seen.has(to) || !fs.existsSync(path.join(PUBLIC_DIR, to))) continue;
        seen.add(to);
        order.push(to);
        next.push(to);
      }
    }
    level = next;
  }
  return order;
}

/**
 * The start page as the copy has it: public/index.html with
 * - each /api/... address it names itself (the title screen's picture) turned into the copy's, since no script
 *   stands between the browser and those;
 * - site.json itself in its head, which is how the page knows it is a static copy (public/js/site.js): in the page,
 *   not asked for, so it can't fail to come;
 * - the catalog and every module named there. The modules name one another, so a browser finds them a level at a
 *   time, and only after the last does the page ask for the catalog: on a host some way off, each step is a round
 *   trip. Named in the head, they all go out together.
 * `siteJson` is the copy's site.json.
 */
export function pageFor(html, siteJson) {
  const site = readSite(siteJson);
  const entry = /<script\b[^>]*\btype="module"[^>]*\bsrc="\/([^"]+)"/.exec(html);
  if (!entry || !html.includes('</head>')) throw new Error('index.html has no module of its own, or no head');
  const mapped = html.replace(/\b(src|href)="(\/api\/[^"]+)"/g, (_, attr, url) => `${attr}="${staticPath(url, site)}"`);
  const links = [
    // no `<` as it is: nothing in the JSON can end the element early
    `<script id="site" type="application/json">${JSON.stringify(siteJson).replace(/</g, '\\u003c')}</script>`,
    // what fetch() asks for is found again only if the link asked for it in the same way: crossorigin
    `<link rel="preload" href="${staticPath('/api/catalog/en', site)}" as="fetch" crossorigin>`,
    ...pageModules(entry[1]).map((rel) => `<link rel="modulepreload" href="/${rel}">`),
  ];
  return mapped.replace('</head>', `${links.map((l) => `  ${l}\n`).join('')}</head>`);
}

// ---- sound ----

// What each sound becomes. Voices and music are Opus in WebM; the sound effects are FLAC, which is lossless: the
// looping ambients are among them, and the first port kept its effects lossless for the seam a lossy codec can leave
// where a loop starts over. Music loops too, but most of it starts and ends in near silence, where there is nothing
// to leave a seam in; a music file that is loud at either end (LOOP_EDGE_DB) is kept as FLAC with the effects. The
// files are 22,050 Hz, so these rates are generous.
export const SOUND_FORMATS = {
  voice: { codec: 'opus', ext: 'webm', bitrate: { 1: '64k', 2: '96k' } },
  music: { codec: 'opus', ext: 'webm', bitrate: { 1: '80k', 2: '128k' } },
  se: { codec: 'flac', ext: 'flac' },
  unused: { codec: 'opus', ext: 'webm', bitrate: { 1: '64k', 2: '96k' } },
};
export const OPUS_EXT = 'webm';
export const FLAC_EXT = 'flac';
// How far a converted sound's length may be from its WAV's: under a tick of the script's 10 ms clock.
export const LENGTH_SLACK_S = 0.005;
// A music file whose first or last 20 ms is above this level, in dB below full scale, is kept lossless. Measured
// on the 30 music files: 24 are under -55 dB at both ends, 6 are between -22 and -34 dB at one.
export const LOOP_EDGE_DB = -50;
const EDGE_S = 0.02;

const SOUND_WORDS = {
  se: ['se', 1], se2: ['se', 1], 'sound.play': ['se', 2], music: ['music', 1], 'music.continue': ['music', 1],
  voice: ['voice', 1], 'voice.play': ['voice', 1],
};

/**
 * How the scripts of both copies use each sound, by lowered name: 'se' if any line plays it as a sound effect
 * (`se`, `se2`, or `sound.play`, which reaches any channel), else 'music' if any plays it as music, else 'voice'.
 * A sound no line names is 'unused'; the copy has it all the same, as the server has.
 */
export function soundKinds(store) {
  const kinds = new Map();
  const rank = { se: 3, music: 2, voice: 1 };
  for (const copy of Object.values(store.copies)) {
    for (const { parsed } of copy.scripts.values()) {
      for (const ins of parsed.instructions) {
        const use = SOUND_WORDS[ins.word];
        const arg = use && ins.args[use[1] - 1];
        if (!arg) continue;
        const stem = arg.text.toLowerCase().replace(/\.mpi$/i, '');
        if ((rank[kinds.get(stem)] || 0) < rank[use[0]]) kinds.set(stem, use[0]);
      }
    }
  }
  return (stem) => kinds.get(stem) || 'unused';
}

/** A WAV's format and where its samples are: { channels, rate, bits, offset, size, seconds }, or null. */
export function wavInfo(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return null;
  let fmt = null;
  for (let p = 12; p + 8 <= buf.length;) {
    const id = buf.toString('latin1', p, p + 4);
    const len = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(p + 8), channels: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === 'data') {
      if (!fmt) return null;
      const size = Math.min(len, buf.length - p - 8);
      return { ...fmt, offset: p + 8, size, seconds: size / (fmt.rate * fmt.channels * (fmt.bits / 8)) };
    }
    p += 8 + len + (len & 1);
  }
  return null;
}

/** The level of 16-bit samples, in dB below full scale. */
export function levelDb(pcm) {
  let sum = 0;
  const n = pcm.length >> 1;
  for (let i = 0; i < n; i++) {
    const v = pcm.readInt16LE(i * 2);
    sum += v * v;
  }
  return n && sum ? 10 * Math.log10(sum / n / (32768 * 32768)) : -Infinity;
}

/** The louder of a WAV's first and last 20 ms, in dB below full scale: what a loop would join. */
export function edgeLevelDb(wav, info = wavInfo(wav)) {
  const n = Math.min(info.size, Math.round(info.rate * EDGE_S) * info.channels * 2);
  const end = info.offset + info.size;
  return Math.max(levelDb(wav.subarray(info.offset, info.offset + n)), levelDb(wav.subarray(end - n, end)));
}

// ---- tools ----

export const FFMPEG = process.env.FFMPEG || 'ffmpeg';

/** A tool's output for `input` on its stdin; it fails when the tool does. */
export function run(cmd, args, input = null) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out))
      : reject(new Error(`${cmd} failed (${code}): ${Buffer.concat(err).toString().trim().slice(0, 400)}`))));
    p.stdin.on('error', () => {}); // the close event says what went wrong
    p.stdin.end(input ?? undefined);
  });
}

/**
 * Runs `fn` for each item, `limit` at a time. Once one fails no further item is started, and the failure is thrown
 * when those already under way have ended: the rest of a long list is not worked through for nothing, and nothing
 * is still running when the caller hears of it.
 */
export async function each(items, limit, fn) {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        await fn(items[i], i);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  };
  const ended = await Promise.allSettled(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  const first = ended.find((e) => e.status === 'rejected');
  if (first) throw first.reason;
}

export const WORKERS = Math.max(1, (os.availableParallelism?.() ?? os.cpus().length) - 1);

export const pamHeader = (width, height) => Buffer.from(`P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`);

/** A WebP's pixels, decoded by dwebp: { width, height, rgba }. */
export async function decodeWebp(webp) {
  const pam = await run('dwebp', ['-quiet', '-pam', '-o', '-', '--', '-'], webp);
  const end = pam.indexOf('ENDHDR\n');
  const head = pam.toString('latin1', 0, end);
  const width = Number(/WIDTH (\d+)/.exec(head)?.[1]);
  const height = Number(/HEIGHT (\d+)/.exec(head)?.[1]);
  if (end < 0 || !/DEPTH 4\b/.test(head) || !width || !height) throw new Error('dwebp gave no RGBA picture');
  const rgba = pam.subarray(end + 'ENDHDR\n'.length);
  if (rgba.length !== width * height * 4) throw new Error(`dwebp gave ${rgba.length} bytes for ${width} x ${height}`);
  return { width, height, rgba };
}

/**
 * A sound file as it plays, decoded by ffmpeg: { channels, rate, pcm } with 16-bit samples. The encoder's delay at
 * the start and its padding at the end are taken off by the decoder, as a browser's does. `rate` asks for a sample
 * rate; without it the file's own.
 */
export async function decodeSound(file, rate = null) {
  const wav = await run(FFMPEG, ['-v', 'error', '-i', file, ...(rate ? ['-ar', String(rate)] : []), '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1']);
  // written to a pipe, the header's sizes are not filled in: the samples are whatever follows the data chunk's head
  let fmt = null;
  for (let p = 12; p + 8 <= wav.length;) {
    const id = wav.toString('latin1', p, p + 4);
    const len = wav.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { channels: wav.readUInt16LE(p + 10), rate: wav.readUInt32LE(p + 12) };
    if (id === 'data') {
      if (!fmt) break;
      const pcm = wav.subarray(p + 8);
      return { ...fmt, pcm, seconds: pcm.length / 2 / fmt.channels / fmt.rate };
    }
    p += 8 + len + (len & 1);
  }
  throw new Error(`${path.basename(file)} did not decode to a WAV`);
}

export const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
