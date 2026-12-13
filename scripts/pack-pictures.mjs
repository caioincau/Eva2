// npm run pack-pictures -- <folder>: packs upscaled pictures for the server and the static copy to send in place
// of the game's own (server/store.mjs, packedPicture). The game's pictures are small (a scene is 800 x 436); an
// upscaler (waifu2x and the like) makes each twice as wide and as tall, and the page draws such a picture at the
// place and size of the one it stands for (public/js/picture-size.js).
//
//   <folder>/<lang>/<event|face|imgfrm>/<name>.png   one PNG per picture, exactly twice its picture's width and height,
//                                             named as the static copy names it (site-paths.js, fileName)
//
// Each becomes a WebP in game-data/pictures-2x/ (or GOS2_PICTURES_2X_DIR), which git does not hold:
//   - a picture: lossy, at QUALITY. Shown at twice the game's size it is not told from the PNG, at a tenth of
//     its bytes, and black well inside a black area stays black (a layer of light adds what it holds to the scene);
//   - a mask (what `anime.lm` and `anime.LoadAndMask` load beside a picture; picture-roles.mjs lists them from
//     the scripts, since four of them are not named for their picture): lossless, so a sprite's edge is the
//     upscaler's and not the packing's. A mask that is grey in the game is made grey again where the upscaler
//     tinted it, or the page would take it for a coloured one and draw it the costlier way (render.js, masked);
//   - a two-level mask, each pixel of it solid or clear, and the picture it cuts out: along the mask's edge both
//     are the game's own, smoothed to size, since an upscaler makes a saw of such an edge (picture-edges.mjs);
//   - a layer of light (every frame of a layer a script says SetHikariMonoMode on; picture-roles.mjs): lossless,
//     with the black that is well inside the original's black made black again, and pure green where the
//     original has it if the light is of the mode that leaves green out. The upscaler lifts some of it by a few
//     levels (by 27 between a terminal's letters), and what a layer of light holds is added to the scene, so on a
//     dark scene the lift would show as the picture's box;
//   - a picture the upscaler could not keep (television static: brought back to its size it is far from the
//     original): the original with each pixel doubled, lossless, which is the original's look exactly.
// A picture with no PNG in the folder is left out, and the server sends the game's own for it.
//
// The menus' art (imgfrm) is all lossless, since the page keys colours out of it and reads its pixels:
//   - a picture that is grey in the game is a mask (frmslcm1 to 6 and alb1msk have no picture of their name), and
//     is made grey again as the masks above are;
//   - the colours the page keys on are where the original has them and nowhere else. The page tells a pixel that
//     is exactly magenta, one exactly black, and one dark enough for the black round a panel (panel-art.js,
//     clearOutside) from the rest; a pixel the upscaler moved from one of those to another is the original's, so
//     each key cuts the shape it cut, twice the size;
//   - beside magenta, the upscaler blends the key into the picture: the one row of the game's pixels next to
//     the key is the original's too, or a switch would wear a pink edge;
//   - a switch's picture repeats the panel it lies on round the switch, pixel for pixel in the game, so the two
//     join without a seam. Upscaled apart they no longer do (the End switch's pictures hold a piece of the plate
//     under it, and its edge drew a line down the plate), so where a picture is the panel's, two pixels or more
//     from anything of its own, it takes the panel's upscaled pixels (OVERLAYS, joined).
//
// Needs cwebp and dwebp (libwebp) and ffmpeg on the PATH, as build:pages does.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createStore, PACK_DIR, PACKED_ARCHIVES } from '../server/store.mjs';
import { ARCHIVE_FOLDERS, fileName } from '../public/js/site-paths.js';
import { decodeWebp, each, FFMPEG, mb, pamHeader, run, WORKERS } from './pages-lib.mjs';
import { CommandBar, StartPanel, SystemPanel } from '../public/js/core/panels.js';
import { deepBlack, pictureRoles } from './picture-roles.mjs';
import { edgeWeight, smoothedMask, smoothedPicture, twoLevel } from './picture-edges.mjs';

const QUALITY = 90;
const FACTOR = 2;
// Brought back to its size, an upscaled picture is within 2 of its original on average, and the worst that is
// still a picture within 8 (a terminal's green letters on black); television static is past 40.
const LOST_RMS = 16;

const folder = process.argv[2];
if (!folder || !fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
  console.error('npm run pack-pictures -- <folder>: the folder of upscaled PNGs, <lang>/<event|face>/<name>.png');
  process.exit(1);
}
for (const tool of ['cwebp', 'dwebp', FFMPEG]) {
  if (spawnSync(tool, ['-version']).error) {
    console.error(`${tool} is not on the PATH`);
    process.exit(1);
  }
}

/** A PNG's size from its header, and its pixels as RGBA (ffmpeg reads any PNG an upscaler writes). */
async function readPng(file) {
  const head = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, head, 0, 24, 0);
  fs.closeSync(fd);
  if (head.readUInt32BE(0) !== 0x89504e47 || head.toString('latin1', 12, 16) !== 'IHDR') throw new Error(`${file} is not a PNG`);
  const width = head.readUInt32BE(16);
  const height = head.readUInt32BE(20);
  const rgba = await run(FFMPEG, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
  if (rgba.length !== width * height * 4) throw new Error(`${file}: ${rgba.length} bytes for ${width} x ${height}`);
  return { width, height, rgba };
}

/** How far a picture FACTOR times the size is from `pic` once each FACTOR x FACTOR square is averaged: RMS, in levels. */
function distance(pic, big) {
  let sum = 0;
  for (let y = 0; y < pic.height; y++) {
    for (let x = 0; x < pic.width; x++) {
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (let j = 0; j < FACTOR; j++) for (let i = 0; i < FACTOR; i++) v += big.rgba[((y * FACTOR + j) * big.width + x * FACTOR + i) * 4 + c];
        const d = v / (FACTOR * FACTOR) - pic.rgba[(y * pic.width + x) * 4 + c];
        sum += d * d;
      }
    }
  }
  return Math.sqrt(sum / (pic.width * pic.height * 3));
}

/** `pic` with each pixel FACTOR wide and tall. */
function doubled(pic) {
  const width = pic.width * FACTOR;
  const rgba = Buffer.alloc(width * pic.height * FACTOR * 4);
  for (let y = 0; y < pic.height * FACTOR; y++) {
    for (let x = 0; x < width; x++) {
      const from = (Math.floor(y / FACTOR) * pic.width + Math.floor(x / FACTOR)) * 4;
      for (let c = 0; c < 4; c++) rgba[(y * width + x) * 4 + c] = pic.rgba[from + c];
    }
  }
  return { width, height: pic.height * FACTOR, rgba };
}

/**
 * `big` with black where `pic`, the original, is pure black for DEEP pixels around (picture-roles.js, deepBlack):
 * a copy, and how many of its pixels were lifted.
 */
function blackKept(pic, big) {
  const { width: w, height: h } = pic;
  const deep = deepBlack(pic);
  const rgba = Buffer.from(big.rgba);
  let lifted = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!deep[y * w + x]) continue;
      for (let j = 0; j < FACTOR; j++) {
        for (let i = 0; i < FACTOR; i++) {
          const at = ((y * FACTOR + j) * big.width + x * FACTOR + i) * 4;
          if (rgba[at] || rgba[at + 1] || rgba[at + 2]) lifted++;
          rgba[at] = rgba[at + 1] = rgba[at + 2] = 0;
        }
      }
    }
  }
  return { pic: { ...big, rgba }, lifted };
}

/**
 * `big` with pure green exactly where `pic`, the original, has it: a copy. Light in mode 7 leaves pure green out
 * (render.js, blit), so an upscaled picture has to have it where the game's has and nowhere else.
 */
function greenKept(pic, big) {
  const rgba = Buffer.from(big.rgba);
  const green = (d, i) => d[i] === 0 && d[i + 1] === 255 && d[i + 2] === 0;
  for (let y = 0; y < big.height; y++) {
    for (let x = 0; x < big.width; x++) {
      const at = (y * big.width + x) * 4;
      const from = (Math.floor(y / FACTOR) * pic.width + Math.floor(x / FACTOR)) * 4;
      if (green(pic.rgba, from) !== green(rgba, at)) for (let c = 0; c < 3; c++) rgba[at + c] = pic.rgba[from + c];
    }
  }
  return { ...big, rgba };
}

/** What the page's keys make of a pixel: 1 magenta (render.js, keyed), 2 black (keyed), 3 dark (clearOutside), 0 the rest. */
const keyClass = (r, g, b) => (r === 255 && g === 0 && b === 255 ? 1 : r === 0 && g === 0 && b === 0 ? 2 : r < 10 && g < 10 && b < 10 ? 3 : 0);
/**
 * The pictures the page lays on a panel's picture, and where (core/panels.js; render.js, drawSystemPanel): stem →
 * [{ base, x, y, key }], the place in the panel's picture, and the class of pixel (keyClass) that is cut from the
 * picture, if any, so that the panel shows there. The system panel's rows have one set of pictures for eight
 * switches, so eight places.
 */
const OVERLAYS = new Map();
{
  const lay = (name, base, x, y, key = 0) => {
    const k = name.toLowerCase();
    if (!OVERLAYS.has(k)) OVERLAYS.set(k, []);
    OVERLAYS.get(k).push({ base, x, y, key });
  };
  const MAGENTA = 1;
  const BLACK = 2;
  const pictures = (sw) => [...new Set([sw.pics.closed, sw.pics.open, sw.pics.lit, ...sw.frames])];
  const bar = new CommandBar({}, true);
  bar.row.switches.forEach((sw, i) => {
    const [plate, px, py] = bar.plates[Math.min(i, bar.plates.length - 1)];
    for (const n of pictures(sw)) lay(n, plate, sw.x - px, sw.y - py, BLACK); // on a picture, the black round one is cleared
  });
  const system = new SystemPanel({}, true);
  for (const sw of system.row.switches) if (sw.pics.closed !== 'spanrt1') for (const n of pictures(sw)) lay(n, 'spanel', sw.x, sw.y, BLACK);
  for (let i = 0; i < 8; i++) for (const on of ['on', 'of']) lay(`span${i}${on}`, 'spanel', 128 + 64 * i, 120);
  for (const on of [true, false]) {
    system.knobs = [on, on];
    for (const k of system.knobPictures()) lay(k.name, 'spanel', k.x, k.y);
  }
  const start = new StartPanel({}, true);
  for (const sw of start.row.switches) for (const n of pictures(sw)) lay(n, 'starbase', sw.x - start.x, sw.y, MAGENTA);
}
const JOIN_REACH = 2; // how far from anything of its own, in the game's pixels, a picture is taken for the panel's

/**
 * `out` (a picture as packed, changed in place) with the panel's packed pixels wherever the picture is the
 * panel's in the game and nothing of its own is within JOIN_REACH: how many of the game's pixels that was, at
 * the place of `places` where the most are the panel's. The pixels a key cuts, and what is past the picture's
 * edge, count as the panel's: the panel shows there.
 */
function joined(pic, out, bases, places) {
  const { width: w, height: h } = pic;
  let best = null;
  for (const [i, place] of places.entries()) {
    const base = bases[i];
    if (!base) continue;
    const own = new Uint8Array(w * h); // 1: a pixel of the picture's own, not the panel's there
    const key = new Uint8Array(w * h);
    let shared = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4;
        const c = keyClass(pic.rgba[k], pic.rgba[k + 1], pic.rgba[k + 2]);
        if (c && c === place.key) { key[y * w + x] = 1; continue; }
        const bx = x + place.x;
        const by = y + place.y;
        const b = (by * base.pic.width + bx) * 4;
        const same = bx >= 0 && by >= 0 && bx < base.pic.width && by < base.pic.height
          && pic.rgba[k] === base.pic.rgba[b] && pic.rgba[k + 1] === base.pic.rgba[b + 1] && pic.rgba[k + 2] === base.pic.rgba[b + 2];
        if (same) shared++;
        else own[y * w + x] = 1;
      }
    }
    if (!best || shared > best.shared) best = { place, base, own, key, shared };
  }
  if (!best || !best.shared) return 0;
  const { place, base, own, key } = best;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (own[y * w + x] || key[y * w + x]) continue;
      let clear = true;
      for (let v = Math.max(0, y - JOIN_REACH); clear && v <= Math.min(h - 1, y + JOIN_REACH); v++) {
        for (let u = Math.max(0, x - JOIN_REACH); clear && u <= Math.min(w - 1, x + JOIN_REACH); u++) clear = !own[v * w + u];
      }
      if (!clear) continue;
      n++;
      for (let j = 0; j < FACTOR; j++) {
        const from = (((y + place.y) * FACTOR + j) * base.out.width + (x + place.x) * FACTOR) * 4;
        base.out.rgba.copy(out.rgba, ((y * FACTOR + j) * out.width + x * FACTOR) * 4, from, from + FACTOR * 4);
      }
    }
  }
  return n;
}

/**
 * `big` with the original's pixel wherever the keys would take the upscaled one for something else, and along the
 * row of pixels next to magenta: a copy, opaque, and how many of its pixels are the original's.
 */
function keysKept(pic, big) {
  const { width: w, height: h } = pic;
  const cls = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) cls[i] = keyClass(pic.rgba[i * 4], pic.rgba[i * 4 + 1], pic.rgba[i * 4 + 2]);
  const rgba = Buffer.from(big.rgba);
  let kept = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = cls[y * w + x];
      let beside = false;
      if (c !== 1) {
        for (let v = Math.max(0, y - 1); !beside && v <= Math.min(h - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); !beside && u <= Math.min(w - 1, x + 1); u++) beside = cls[v * w + u] === 1;
        }
      }
      const from = (y * w + x) * 4;
      for (let j = 0; j < FACTOR; j++) {
        for (let i = 0; i < FACTOR; i++) {
          const at = ((y * FACTOR + j) * big.width + x * FACTOR + i) * 4;
          if (beside || keyClass(rgba[at], rgba[at + 1], rgba[at + 2]) !== c) {
            rgba[at] = pic.rgba[from];
            rgba[at + 1] = pic.rgba[from + 1];
            rgba[at + 2] = pic.rgba[from + 2];
            kept++;
          }
          rgba[at + 3] = 255;
        }
      }
    }
  }
  return { pic: { ...big, rgba }, kept };
}

const isGrey = (pic) => {
  for (let i = 0; i < pic.rgba.length; i += 4) if (pic.rgba[i] !== pic.rgba[i + 1] || pic.rgba[i] !== pic.rgba[i + 2]) return false;
  return true;
};

/** Each pixel's three colours made their average, the picture opaque. */
function greyed(pic) {
  const rgba = Buffer.from(pic.rgba);
  for (let i = 0; i < rgba.length; i += 4) {
    const v = Math.round((rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3);
    rgba[i] = rgba[i + 1] = rgba[i + 2] = v;
    rgba[i + 3] = 255;
  }
  return { ...pic, rgba };
}

/** Pixels as lossless WebP, once decoding it again has given the same pixels back. */
async function lossless(pic, what) {
  const webp = await run('cwebp', ['-quiet', '-lossless', '-exact', '-z', '6', '-o', '-', '--', '-'], Buffer.concat([pamHeader(pic.width, pic.height), pic.rgba]));
  const back = await decodeWebp(webp);
  if (back.width !== pic.width || back.height !== pic.height || !back.rgba.equals(pic.rgba)) throw new Error(`${what}: its WebP does not decode to the same pixels`);
  return webp;
}

const store = createStore();
const langs = ['en', 'ru', ...(store.japanese() ? ['ja'] : [])].filter((l) => l === 'ja' || store.copies[l]);
// which pictures the scripts use as masks and add to the scene as light (picture-roles.mjs)
const roles = pictureRoles(store.copies);
if (roles.carried.size) console.warn(`[pack-pictures] ${[...roles.carried].join(', ')}: a picture loaded before any anime.init; counted as light, since a layer may come lit from the script before`);
const jobs = [];
const unknown = [];
for (const lang of langs) {
  for (const archive of PACKED_ARCHIVES) {
    const dir = path.join(folder, lang, ARCHIVE_FOLDERS[archive]);
    if (!fs.existsSync(dir)) continue;
    const list = store.copies[lang === 'ja' ? 'en' : lang].archives[archive].list;
    const byFile = new Map(list.map((e) => [fileName(e.stem.toLowerCase()), e.stem]));
    for (const f of fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.png')).sort()) {
      const stem = byFile.get(f.slice(0, -4));
      if (stem) jobs.push({ lang, archive, stem, file: path.join(dir, f), name: `${lang}/${ARCHIVE_FOLDERS[archive]}/${f.slice(0, -4)}` });
      else unknown.push(path.join(lang, ARCHIVE_FOLDERS[archive], f));
    }
  }
}
if (!jobs.length) {
  console.error(`No picture of the game's was found under ${folder}`);
  process.exit(1);
}

// The edges to repair (picture-edges.mjs): each two-level mask of the game's with the pictures the scripts load
// with it, where both are among the pictures being packed and the picture is shown no other way. A picture also
// loaded with no mask, or with another, or as light, shows what lies outside this mask, and is left as it is.
const names = new Set(jobs.map((j) => `${j.lang}/${j.archive}/${j.stem.toLowerCase()}`));
const edgeNotes = [];
const cutBy = new Map(); // mask → the pictures it cuts out
for (const [picture, masks] of roles.masked) for (const m of masks) cutBy.set(m, [...(cutBy.get(m) || []), picture]);
const edged = new Map(); // mask → { mask, weight }, the English one's, for the masks whose edge is repaired
for (const [m, pictures] of cutBy) {
  const mask = store.picture('en', 'event', m);
  if (!mask || !twoLevel(mask)) continue;
  const weight = edgeWeight(mask);
  if (!weight) continue; // all solid or all clear
  const why = !names.has(`en/event/${m}`) ? 'it is not among the pictures to pack' : pictures.map((p) => {
    const pic = store.picture('en', 'event', p);
    if (!pic || !names.has(`en/event/${p}`)) return `${p} is not among the pictures to pack`;
    if (pic.width !== mask.width || pic.height !== mask.height) return `${p} is of another size`;
    if (roles.masked.get(p).size > 1) return `${p} is loaded with another mask too`;
    if (roles.bare.has(p)) return `${p} is loaded with no mask too`;
    if (roles.lights.has(p)) return `${p} is a layer of light`;
    return null;
  }).find(Boolean);
  if (why) edgeNotes.push(`event/${m}: a two-level mask whose edge is left as the upscaler made it: ${why}`);
  else edged.set(m, { mask, weight });
}
/** What repairs the edge of `job`'s picture: { mask, weight }, the game's mask in the job's language, or null. */
function edgeFor(job, maskStem, size) {
  if (job.archive !== 'event' || !edged.has(maskStem)) return null;
  if (job.lang === 'en') return edged.get(maskStem);
  // a language's own picture or mask of such a pair: by its own mask, which has to be two-level and of this size as well
  const mask = store.picture(job.lang, 'event', maskStem);
  const weight = mask && twoLevel(mask) && mask.width === size.width && mask.height === size.height ? edgeWeight(mask) : null;
  if (!weight) edgeNotes.push(`${job.name}: ${job.lang}'s own, of a pair whose edge English has repaired, and left as the upscaler made it`);
  return weight ? { mask, weight } : null;
}

const out = PACK_DIR;
const made = { lossy: 0, mask: 0, light: 0, doubled: 0, menu: 0 };
const bytes = { lossy: 0, mask: 0, light: 0, doubled: 0, menu: 0 };
let keyed = 0;
let joins = 0;
let relit = 0;
let edges = 0;
// The menus' art as packed, each picture worked out once: a switch's picture needs its panel's (joined).
const menuJobs = new Map(jobs.filter((j) => j.archive === 'imgfrm').map((j) => [`${j.lang}/${j.stem.toLowerCase()}`, j]));
const menuMade = new Map();
/** { pic, out, kept, joined }: the game's picture, the packed one, and how much of it is the original's and its panel's. */
function menuPicture(lang, stem) {
  // a language without a picture of its own has English's pixels, and so English's packed picture
  const job = menuJobs.get(`${lang}/${stem.toLowerCase()}`) || menuJobs.get(`en/${stem.toLowerCase()}`);
  if (!job) return null;
  const id = `${job.lang}/${job.stem.toLowerCase()}`;
  if (!menuMade.has(id)) {
    menuMade.set(id, (async () => {
      const pic = store.picture(job.lang, 'imgfrm', job.stem);
      if (!pic) throw new Error(`${job.name}: the game has no such picture in ${job.lang}`);
      const big = await readPng(job.file);
      if (big.width !== pic.width * FACTOR || big.height !== pic.height * FACTOR) {
        throw new Error(`${job.name}: ${big.width} x ${big.height}, where twice its ${pic.width} x ${pic.height} is wanted`);
      }
      if (isGrey(pic)) return { pic, out: greyed(big), kept: 0, joined: 0 };
      const { pic: out, kept } = keysKept(pic, big);
      const places = OVERLAYS.get(job.stem.toLowerCase());
      const bases = places ? await Promise.all(places.map((place) => menuPicture(job.lang, place.base))) : [];
      return { pic, out, kept, joined: places ? joined(pic, out, bases, places) : 0 };
    })());
  }
  return menuMade.get(id);
}
const notes = [];
let done = 0;
const t = Date.now();
await each(jobs, WORKERS, async (job) => {
  const pic = store.picture(job.lang, job.archive, job.stem);
  if (!pic) throw new Error(`${job.name}: the game has no such picture in ${job.lang}`);
  const big = await readPng(job.file);
  if (big.width !== pic.width * FACTOR || big.height !== pic.height * FACTOR) {
    throw new Error(`${job.name}: ${big.width} x ${big.height}, where twice its ${pic.width} x ${pic.height} is wanted`);
  }
  const partner = job.stem.toLowerCase().endsWith('m') && store.entry(job.lang === 'ja' ? 'en' : job.lang, job.archive, job.stem.slice(0, -1));
  const rms = distance(pic, big);
  let kind;
  let webp;
  if (job.archive === 'imgfrm') {
    kind = 'menu';
    if (rms > LOST_RMS) notes.push(`${job.name}: ${rms.toFixed(1)} from its original once brought back to size`);
    const menu = await menuPicture(job.lang, job.stem);
    if (menu.kept) keyed++;
    if (menu.joined) joins++;
    webp = await lossless(menu.out, job.name);
  } else if (rms > LOST_RMS) {
    kind = 'doubled';
    webp = await lossless(doubled(pic), job.name);
    notes.push(`${job.name}: ${rms.toFixed(1)} from its original once brought back to size; the original is doubled instead`);
  } else if (partner || (job.archive === 'event' && roles.masks.has(job.stem.toLowerCase()))) {
    kind = 'mask';
    const grey = isGrey(pic);
    if (grey && !isGrey(big)) notes.push(`${job.name}: a grey mask the upscaler tinted, made grey again`);
    const edge = edgeFor(job, job.stem.toLowerCase(), pic);
    webp = await lossless(edge ? smoothedMask(edge.mask, greyed(big), edge.weight) : grey ? greyed(big) : big, job.name);
  } else if (job.archive === 'event' && roles.lights.has(job.stem.toLowerCase())) {
    kind = 'light';
    const kept = blackKept(pic, big);
    if (kept.lifted) relit++;
    webp = await lossless(roles.green.has(job.stem.toLowerCase()) ? greenKept(pic, kept.pic) : kept.pic, job.name);
  } else {
    kind = 'lossy';
    const maskStem = job.archive === 'event' ? [...(roles.masked.get(job.stem.toLowerCase()) || [])][0] : null;
    const edge = maskStem ? edgeFor(job, maskStem, pic) : null;
    if (edge) {
      edges++;
      const smooth = smoothedPicture(pic, edge.mask, big, edge.weight);
      webp = await run('cwebp', ['-quiet', '-q', String(QUALITY), '-m', '6', '-sharp_yuv', '-noalpha', '-o', '-', '--', '-'], Buffer.concat([pamHeader(smooth.width, smooth.height), smooth.rgba]));
    } else webp = await run('cwebp', ['-quiet', '-q', String(QUALITY), '-m', '6', '-sharp_yuv', '-o', '-', '--', job.file]);
    const back = await decodeWebp(webp);
    if (back.width !== big.width || back.height !== big.height) throw new Error(`${job.name}: its WebP is ${back.width} x ${back.height}`);
  }
  const file = path.join(out, `${job.name}.webp`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, webp);
  fs.renameSync(`${file}.part`, file);
  made[kind]++;
  bytes[kind] += webp.length;
  if (++done % 200 === 0) console.log(`  ${done} of ${jobs.length}`);
});

notes.push(...new Set(edgeNotes));
notes.sort();
for (const n of notes) console.log(`  ${n}`);
if (unknown.length) console.log(`  not the game's, left alone: ${unknown.length} (${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ', …' : ''})`);
const total = bytes.lossy + bytes.mask + bytes.light + bytes.doubled + bytes.menu;
console.log(`[pack-pictures] ${jobs.length} pictures in ${out}: ${made.lossy} at quality ${QUALITY} (${mb(bytes.lossy)}), ${edges} of them with the game's own edge along a two-level mask, ${made.mask} masks lossless (${mb(bytes.mask)}), `
  + `${made.light} layers of light lossless (${mb(bytes.light)}), ${relit} of them with black the upscaler had lifted made black again, `
  + `${made.doubled} doubled from the original (${mb(bytes.doubled)}), ${made.menu} of the menus' art lossless (${mb(bytes.menu)}), ${keyed} of them with pixels of the original's for the keys and ${joins} joined to the panel they lie on; ${mb(total)} in all, ${((Date.now() - t) / 1000).toFixed(0)} s`);
