// npm run compare-pictures: how the two copies' pictures differ, and which pictures the English patch changed.
// The portraits (FACE) are compared too: the page takes them from the English copy in both languages.
// Writes data/picture-differences.json and prints a summary.
//   - imgfrm (the menus' art) and event (the story pictures): pictures whose pixels differ between the copies,
//     and those only one copy has.
//   - The English patch's picture part, event.xdelta (VCDIFF, RFC 3284), patched the original event.lb5. A
//     picture it left alone is copied from the patch's source file (moved, mostly); one holding bytes the patch
//     itself carries was changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeBp3, readSlice } from '../server/decoders.mjs';
import { createStore } from '../server/store.mjs';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(PROJECT_ROOT, 'data', 'picture-differences.json');
const store = createStore();
const { en, ru } = store.copies;

/** Pictures of `base` whose pixels differ between the copies, and those only one copy has. */
function compareArchive(base) {
  const a = en.archives[base].map;
  const b = ru.archives[base].map;
  const differ = [];
  let sameBytes = 0;
  for (const [stem, ea] of a) {
    const eb = b.get(stem);
    if (!eb) continue;
    const ba = readSlice(en.fds[base], ea.offset, ea.size);
    const bb = readSlice(ru.fds[base], eb.offset, eb.size);
    if (ba.equals(bb)) {
      sameBytes++;
      continue;
    }
    const pa = decodeBp3(ba);
    const pb = decodeBp3(bb);
    if (pa.width !== pb.width || pa.height !== pb.height || !pa.rgba.equals(pb.rgba)) differ.push(ea.name);
  }
  return {
    differ: differ.sort(),
    sameBytes,
    onlyEn: [...a.keys()].filter((s) => !b.has(s)).map((s) => a.get(s).name).sort(),
    onlyRu: [...b.keys()].filter((s) => !a.has(s)).map((s) => b.get(s).name).sort(),
  };
}

// RFC 3284's default code table: [type, size, mode] for up to two instructions per code.
const NOOP = 0, ADD = 1, RUN = 2, COPY = 3;
const CODE_TABLE = [];
{
  const e = (t1, s1, m1, t2 = NOOP, s2 = 0, m2 = 0) => CODE_TABLE.push([[t1, s1, m1], [t2, s2, m2]]);
  e(RUN, 0, 0);
  for (let s = 0; s <= 17; s++) e(ADD, s, 0);
  for (let m = 0; m <= 8; m++) {
    e(COPY, 0, m);
    for (let s = 4; s <= 18; s++) e(COPY, s, m);
  }
  for (let m = 0; m <= 5; m++) for (let a = 1; a <= 4; a++) for (let c = 4; c <= 6; c++) e(ADD, a, 0, COPY, c, m);
  for (let m = 6; m <= 8; m++) for (let a = 1; a <= 4; a++) e(ADD, a, 0, COPY, 4, m);
  for (let m = 0; m <= 8; m++) e(COPY, 4, m, ADD, 1, 0);
  assert.equal(CODE_TABLE.length, 256);
}

/**
 * Reads a VCDIFF patch and tells where each part of its output comes from: a list of runs, in output order, each
 * { at, len, src }, where src is the offset in the original file the run is copied from, or -1 for bytes the patch
 * itself holds (ADD and RUN). A copy from earlier output is followed back to where that output came from.
 */
function readPatch(p) {
  const varint = (buf, pos) => {
    let v = 0;
    let b;
    do {
      b = buf[pos.i++];
      v = v * 128 + (b & 127);
    } while (b & 128);
    return v;
  };
  const pos = { i: 0 };
  assert.deepEqual([...p.subarray(0, 3)], [0xd6, 0xc3, 0xc4], 'not a VCDIFF patch');
  pos.i = 4;
  const hdr = p[pos.i++];
  assert.equal(hdr & 3, 0, 'the patch uses a secondary compressor or its own code table');
  if (hdr & 4) {
    const appHeader = varint(p, pos); // xdelta's file names
    pos.i += appHeader;
  }
  const runs = [];
  const push = (at, len, src) => {
    const last = runs[runs.length - 1];
    if (last && last.at + last.len === at && (src < 0 ? last.src < 0 : last.src >= 0 && last.src + last.len === src)) {
      last.len += len;
    } else runs.push({ at, len, src });
  };
  // the runs that cover output [from, from + len), in order: binary search for the first
  const covering = (from, len) => {
    let lo = 0;
    let hi = runs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (runs[mid].at <= from) lo = mid;
      else hi = mid - 1;
    }
    const out = [];
    for (let k = lo; k < runs.length && runs[k].at < from + len; k++) {
      const r = runs[k];
      const a = Math.max(from, r.at);
      const b = Math.min(from + len, r.at + r.len);
      if (a < b) out.push({ at: a, len: b - a, src: r.src < 0 ? -1 : r.src + (a - r.at) });
    }
    return out;
  };
  let targetSize = 0;
  const checksums = [];
  while (pos.i < p.length) {
    const win = p[pos.i++];
    assert.equal(win & 2, 0, 'a window copies from the patched file itself');
    let srcSize = 0;
    let srcPos = 0;
    if (win & 1) {
      srcSize = varint(p, pos);
      srcPos = varint(p, pos);
    }
    const deltaLen = varint(p, pos);
    const start = pos.i;
    const len = varint(p, pos);
    assert.equal(p[pos.i++], 0, 'compressed sections');
    const dataLen = varint(p, pos);
    const instLen = varint(p, pos);
    const addrLen = varint(p, pos);
    if (win & 4) {
      checksums.push({ at: targetSize, len: 0, adler: p.readUInt32BE(pos.i) }); // xdelta's Adler-32 of the window
      pos.i += 4;
    }
    const inst = pos.i + dataLen;
    const ap = { i: inst + instLen };
    assert.equal(ap.i + addrLen, start + deltaLen, 'window sections');
    const ip = { i: inst };
    let dataUsed = 0;
    const near = [0, 0, 0, 0];
    let nextSlot = 0;
    const same = new Array(768).fill(0);
    const windowStart = targetSize;
    let t = 0; // position in the window's output
    while (ip.i < inst + instLen) {
      const code = p[ip.i++];
      for (const [type, size0, mode] of CODE_TABLE[code]) {
        if (type === NOOP) continue;
        const size = size0 || varint(p, ip);
        const at = windowStart + t;
        if (type !== COPY) {
          push(at, size, -1);
          dataUsed += type === ADD ? size : 1;
        }
        else {
          const here = srcSize + t;
          let a;
          if (mode === 0) a = varint(p, ap);
          else if (mode === 1) a = here - varint(p, ap);
          else if (mode <= 5) a = near[mode - 2] + varint(p, ap);
          else a = same[(mode - 6) * 256 + p[ap.i++]];
          near[nextSlot] = a;
          nextSlot = (nextSlot + 1) % 4;
          same[a % 768] = a;
          if (a < srcSize) push(at, size, srcPos + a);
          else {
            // from this window's own output; where it overlaps itself it repeats bytes, counted as new
            const from = windowStart + (a - srcSize);
            const whole = Math.min(size, at - from);
            for (const r of covering(from, whole)) push(at + (r.at - from), r.len, r.src);
            if (whole < size) push(at + whole, size - whole, -1);
          }
        }
        t += size;
      }
    }
    assert.equal(t, len, 'window length');
    assert.equal(dataUsed, dataLen, 'window data section');
    assert.equal(ap.i, start + deltaLen, 'window address section');
    if (win & 4) checksums[checksums.length - 1].len = len;
    targetSize += len;
    pos.i = start + deltaLen;
  }
  return { runs, covering, targetSize, checksums };
}

/** Adler-32 of a file's bytes [at, at + len). */
function adler32(fd, at, len) {
  let a = 1;
  let b = 0;
  const buf = Buffer.alloc(1 << 20);
  for (let done = 0; done < len;) {
    const n = fs.readSync(fd, buf, 0, Math.min(buf.length, len - done), at + done);
    for (let k = 0; k < n; k++) {
      a += buf[k];
      b += a;
      if ((k & 4095) === 4095) {
        a %= 65521;
        b %= 65521;
      }
    }
    a %= 65521;
    b %= 65521;
    done += n;
  }
  return ((b << 16) | a) >>> 0;
}

const imgfrm = compareArchive('imgfrm');
const event = compareArchive('event');
const face = compareArchive('FACE');
assert.equal(face.differ.length + face.onlyEn.length + face.onlyRu.length, 0, 'the portraits differ between the copies');

// The English patch: a picture it left alone is copied whole, in one piece, from the patch's source file (the
// release it was made for). One with any byte the patch holds itself was changed. One copied in pieces is reported
// apart.
const patch = readPatch(fs.readFileSync(path.join(en.dir, 'event.xdelta')));
assert.equal(patch.targetSize, fs.statSync(en.archives.event.lb5Path).size, 'the patch makes the English event.lb5');
{
  const fd = fs.openSync(en.archives.event.lb5Path, 'r');
  const bad = patch.checksums.filter((c) => adler32(fd, c.at, c.len) !== c.adler);
  fs.closeSync(fd);
  assert.equal(patch.checksums.length, 69);
  assert.equal(bad.length, 0, `${bad.length} of the patch's windows don't match the English event.lb5`);
}
const patched = [];
const pieced = [];
for (const e of en.archives.event.list) {
  const parts = patch.covering(e.offset, e.size);
  const newBytes = parts.filter((r) => r.src < 0).reduce((n, r) => n + r.len, 0);
  if (newBytes) patched.push({ name: e.name, newBytes, size: e.size });
  else if (new Set(parts.map((r) => r.src - r.at)).size > 1) pieced.push(e.name);
}
patched.sort((x, y) => x.name.localeCompare(y.name));
const patchedNames = patched.map((x) => x.name);
const outside = patchedNames.filter((n) => !event.differ.includes(n));
const unpatchedDiffer = event.differ.filter((n) => !patchedNames.includes(n));

const result = {
  imgfrm: { differInPixels: imgfrm.differ, sameBytes: imgfrm.sameBytes, onlyEn: imgfrm.onlyEn, onlyRu: imgfrm.onlyRu },
  event: { differInPixels: event.differ, sameBytes: event.sameBytes, onlyEn: event.onlyEn, onlyRu: event.onlyRu },
  FACE: { differInPixels: face.differ, sameBytes: face.sameBytes, onlyEn: face.onlyEn, onlyRu: face.onlyRu },
  englishPatch: { changed: patched, copiedInPieces: pieced.sort(), changedButSameInRussian: outside, differFromRussianButNotChanged: unpatchedDiffer },
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(result, null, 1)}\n`);

console.log(`imgfrm: ${imgfrm.differ.length} of 322 pictures differ in pixels between the copies; ${imgfrm.sameBytes} are the same bytes.`);
console.log(`event: ${event.differ.length} pictures differ in pixels; ${event.sameBytes} are the same bytes; `
  + `only English: ${event.onlyEn.join(', ') || 'none'}; only Russian: ${event.onlyRu.join(', ') || 'none'}.`);
console.log(`The English patch (its ${patch.checksums.length} windows all match the English event.lb5) changed ${patched.length} event pictures: `
  + `${patchedNames.join(', ')}; ${pieced.length} more were copied from the source in pieces.`);
console.log(`  changed but the same bytes in the Russian copy: ${outside.join(', ') || 'none'}`);
console.log(`  differ from the Russian copy but not changed: ${unpatchedDiffer.join(', ') || 'none'}`);
console.log(`Written to ${path.relative(PROJECT_ROOT, OUT)}.`);
