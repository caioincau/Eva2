// npm run verify: reads both copies of the game the way the port will, and checks them against what the engine
// does (docs/engine-spec.md). It decrypts and parses every script, resolves every picture, portrait, sound,
// script and label the scripts name, checks every sound file, and answers each route of the server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodeBp3, readMpiHeader, readSlice } from '../server/decoders.mjs';
import { EXPRESSION, parseScript, WORD } from '../server/script-parser.mjs';
import { SCRIPT_FIXES } from '../server/script-fixes.mjs';
import { EXE_COMMANDS, MERGED_SCRIPT, NAME_ARGS } from '../public/js/core/commands.js';
import { createStore, PACK_DIR, PACKED_ARCHIVES } from '../server/store.mjs';
import http from 'node:http';
import zlib from 'node:zlib';
import { misfit } from '../server/spanish.mjs';
import { respond, startServer } from '../server/server.mjs';
import { SOUND_RATE } from '../public/js/audio.js';
import { spawnSync } from 'node:child_process';
import { decodeWebp, each, WORKERS } from './pages-lib.mjs';
import { deepBlack, pictureRoles } from './picture-roles.mjs';
import { edgeFault, twoLevel } from './picture-edges.mjs';

// the game's own files: the upscaled pictures packed in their place (PACK_DIR) are checked apart, further down
const store = createStore(undefined, undefined, null);
const failures = [];
let unchecked = ''; // what the last line says was not checked
const check = (ok, message) => {
  if (!ok) failures.push(message);
};
const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

// What each copy must hold.
const EXPECTED = {
  en: {
    archives: { exec: 103, event: 1330, FACE: 166, imgfrm: 322 },
    // the parse of the original scripts, before any fix: the same as the emulation the spec records
    commands: 138, commandLines: 57527, assignments: 1378, ifs: 3797, loops: 15,
    notes: { 'dropped-after-quote': ['t1203:1088'], 'unterminated-string': ['t2203:324'] },
    // arguments per line, for the two commands whose lines vary most
    argCounts: {
      print: { 1: 7594, 2: 4, 3: 7 },
      'select.ic': { 1: 295, 2: 113, 3: 65, 4: 69, 5: 7, 7: 2, 8: 14 },
    },
  },
  ru: {
    archives: { exec: 102, event: 1332, FACE: 166, imgfrm: 322 },
    commands: 138, commandLines: 57258, assignments: 1379, ifs: 3796, loops: 15,
    notes: { 'dropped-after-quote': ['t1203:1088'], 'unterminated-string': ['t2104:1852'] },
    argCounts: {
      print: { 1: 7538, 2: 4, 3: 4, 4: 3 },
      'select.ic': { 1: 295, 2: 113, 3: 65, 4: 69, 5: 7, 7: 2, 8: 14 },
    },
  },
};
const SOUND_COUNTS = { mpi1: 481, mpi2: 2432 };

// Names the original scripts give that neither copy has, all in code that never runs. Anything else missing fails.
const KNOWN_GAPS = [
  {
    match: /^sound aa_(10|27) \((t4102|t4201):\d+ music\)$/,
    reason: 'played only `if flagMusic==1`, and flagMusic is only ever declared 0 (t4102, t4201)',
    // every line that names flagMusic is an `if`, or its declaration `.flagMusic=0`, which both scripts have
    proof: (lang) => {
      const names = (text) => /\bflagMusic\b/i.test(text);
      const scripts = [...store.copies[lang].scripts.values()].map((x) => x.parsed);
      const decls = scripts.flatMap((p) => p.decls.filter((d) => names(d.text)).map((d) => `${p.stem} ${d.text.trim()}`));
      return scripts.every((p) => p.instructions.every((ins) => ins.word === 'if'
        || !names([ins.word, ins.expr || '', ...ins.args.map((a) => a.text)].join(' '))))
        && decls.sort().join('; ') === 't4102 .flagMusic=0; t4201 .flagMusic=0';
    },
  },
];

/** Totals of a set of parsed scripts. */
function totals(parsedList) {
  const words = new Set();
  const t = { commandLines: 0, assignments: 0, labelCalls: 0, ifs: 0, loops: 0, notes: {}, argCounts: {} };
  for (const p of parsedList) {
    for (const n of p.notes) (t.notes[n.note] ??= []).push(`${p.stem}:${n.line}`);
    for (const ins of p.instructions) {
      if (ins.op === 'assign') t.assignments++;
      else if (ins.op === 'labelcall') t.labelCalls++;
      else {
        t.commandLines++;
        words.add(ins.word);
        const counts = (t.argCounts[ins.word] ??= {});
        counts[ins.args.length] = (counts[ins.args.length] || 0) + 1;
        if (ins.word === 'if') t.ifs++;
        if (ins.word === 'loop') t.loops++;
      }
    }
  }
  return { ...t, commands: words.size, words };
}

/**
 * Checks each `if` and `loop` target against the indentation: the line the engine goes to (its indent table)
 * must be the one the indentation means, with nothing but comments and blank lines between them.
 */
function checkBlocks(p) {
  const real = (k) => k >= 0 && k < p.lineInfo.length && p.lineInfo[k].kind !== 'blank' && p.lineInfo[k].kind !== 'comment';
  const bad = [];
  for (const ins of p.instructions) {
    if (ins.op !== 'command' || (ins.word !== 'if' && ins.word !== 'loop')) continue;
    const i = ins.line - 1;
    let want;
    if (ins.word === 'if') {
      want = -1;
      for (let k = i + 1; k < p.lineInfo.length; k++) {
        if (real(k) && p.lineInfo[k].indent <= ins.indent) { want = k; break; }
      }
    } else {
      let j = i - 1;
      while (j >= 0 && (!real(j) || p.lineInfo[j].indent > ins.indent)) j--;
      want = j + 1;
      while (want < i && !real(want)) want++;
    }
    const got = ins.targetLine - 1;
    if (got === want) continue;
    if (got < 0 || want < 0) {
      bad.push(`${p.stem}:${ins.line}`);
      continue;
    }
    for (let k = Math.min(got, want); k < Math.max(got, want); k++) {
      if (real(k)) {
        bad.push(`${p.stem}:${ins.line}`);
        break;
      }
    }
  }
  return bad;
}

// 1. The archives and the sounds of each copy.
const info = store.info();
for (const [lang, want] of Object.entries(EXPECTED)) {
  const c = store.copies[lang];
  console.log(`${lang.toUpperCase()}: ${c.dir}`);
  assert.deepEqual(info[lang].archives, want.archives, `${lang}: archive sizes`);
  for (const base of Object.keys(want.archives)) {
    check(!c.archives[base].doubles.length, `${lang}: ${base} has names twice: ${c.archives[base].doubles.join(', ')}`);
  }
  assert.deepEqual(c.soundDirs, SOUND_COUNTS, `${lang}: sound files`);
  check(!c.inBoth.length, `${lang}: sounds in both mpi1 and mpi2: ${c.inBoth.join(', ')}`);
}
{
  // compare sound files across both copies by name and size
  const en = store.copies.en.sounds;
  const ru = store.copies.ru.sounds;
  check(en.size === ru.size && [...en].every(([stem, s]) => ru.has(stem) && ru.get(stem).dir === s.dir
    && fs.statSync(ru.get(stem).file).size === fs.statSync(s.file).size), 'the two copies\' sounds differ');
  // every sound is a WAV under another name, 22,050 Hz, 16-bit PCM
  const channels = { 1: 0, 2: 0 };
  for (const s of en.values()) {
    const fd = fs.openSync(s.file, 'r');
    const head = readSlice(fd, 0, 256);
    fs.closeSync(fd);
    let h;
    try {
      h = readMpiHeader(head);
    } catch (err) {
      check(false, `${s.name}: ${err.message}`);
      continue;
    }
    // the page decodes every sound at this rate (audio.js): one at another would be made over on its way in
    check(h.format === 1 && h.rate === SOUND_RATE && h.bits === 16 && (h.channels === 1 || h.channels === 2),
      `${s.name}: ${JSON.stringify(h)}`);
    channels[h.channels]++;
  }
  console.log(`Sounds: ${plural(en.size, 'file')} in each copy, the same; ${channels[1]} mono, ${channels[2]} stereo, all 22,050 Hz 16-bit.`);
  check(channels[1] === 2802 && channels[2] === 111, 'mono/stereo counts');
}

// 2. The scripts as the original reads them, before any fix: the parse must give the totals of the emulation
// the spec was written from.
for (const [lang, want] of Object.entries(EXPECTED)) {
  const c = store.copies[lang];
  const original = c.originals.map(({ name, raw }) => parseScript(name, raw, lang));
  const t = totals(original);
  for (const key of ['commands', 'commandLines', 'assignments', 'ifs', 'loops']) {
    check(t[key] === want[key], `${lang}: ${key} ${t[key]}, expected ${want[key]}`);
  }
  check(t.labelCalls === 0, `${lang}: ${t.labelCalls} bare-label calls`);
  for (const [word, want_] of Object.entries(want.argCounts)) {
    assert.deepEqual(t.argCounts[word], want_, `${lang}: arguments per ${word} line`);
  }
  assert.deepEqual(t.notes, want.notes, `${lang}: the lines the tokenizer flags`);
  const unknown = [...t.words].filter((w) => !EXE_COMMANDS.has(w));
  check(!unknown.length, `${lang}: commands the exe doesn't know: ${unknown.join(', ')}`);
  console.log(`${lang.toUpperCase()} scripts: ${c.originals.length}, ${plural(t.commandLines, 'command line')} using ${t.commands} commands, `
    + `${plural(t.assignments, 'assignment')}, ${t.ifs} if, ${t.loops} loop.`);
}

// 3. The fixes: each applies, and the English quote is closed.
{
  const applied = Object.values(store.copies).flatMap((c) => c.fixes.applied);
  const failed = Object.values(store.copies).flatMap((c) => c.fixes.failed);
  for (const { fix, found } of failed) {
    check(false, `fix ${fix.lang} ${fix.script}:${fix.line} no longer matches: ${JSON.stringify(found)}`);
  }
  check(applied.length === SCRIPT_FIXES.length, `${applied.length} of ${SCRIPT_FIXES.length} script fixes applied`);
  const fixedNotes = totals([...store.copies.en.scripts.values()].map((s) => s.parsed)).notes;
  assert.deepEqual(fixedNotes, { 'dropped-after-quote': ['t1203:1088'] }, 'en: the lines flagged after the fixes');
  const t2203 = store.script('en', 't2203').instructions.find((x) => x.line === 324);
  assert.deepEqual(t2203.args, [{ text: "@cKensuke: We mustn't turn back. Let's keep@nmoving ahead.", type: 2 }]);
  console.log(`Fixes: ${applied.map((f) => `${f.lang} ${f.script}:${f.line}`).join(', ')}.`);
}

// 4. Blocks: every if and loop goes where its indentation means.
for (const lang of Object.keys(EXPECTED)) {
  const bad = [...store.copies[lang].scripts.values()].flatMap((s) => checkBlocks(s.parsed));
  check(!bad.length, `${lang}: if/loop targets off their blocks: ${bad.slice(0, 10).join(', ')}`);
}
console.log('Blocks: every if and loop goes where its indentation means, in both copies.');

// Every picture in the three picture archives decodes, and its data ends where the archive says.
{
  let n = 0;
  for (const c of Object.values(store.copies)) {
    for (const base of ['event', 'FACE', 'imgfrm']) {
      for (const e of c.archives[base].list) {
        const buf = readSlice(c.fds[base], e.offset, e.size);
        try {
          const pic = decodeBp3(buf);
          check(pic.end === buf.length && !pic.hasAlpha, `${c.lang} ${base} ${e.name}: ${buf.length - pic.end} bytes left over`);
        } catch (err) {
          check(false, `${c.lang} ${base} ${e.name}: ${err.message}`);
        }
        n++;
      }
    }
  }
  console.log(`Pictures: all ${n.toLocaleString('en')} in both copies decode (24-bit BP3).`);
}

// 5. Every name the scripts give: pictures, portraits, sounds, scripts and labels.
const references = {};
for (const lang of Object.keys(EXPECTED)) {
  const c = store.copies[lang];
  const merged = store.script(lang, MERGED_SCRIPT);
  // string variables: those the scripts assign text to, and the two the album sets
  const stringVars = new Set(['s1', 's2']);
  for (const { parsed } of c.scripts.values()) {
    const texts = [...parsed.instructions.filter((ins) => ins.op === 'assign').map((ins) => ins.expr), ...parsed.decls.map((d) => d.text)];
    for (const text of texts) {
      const m = /^\s*\.?([A-Za-z_][\w.]*)\s*=\s*"/.exec(text);
      if (m) stringVars.add(m[1].toLowerCase());
    }
  }
  if (lang === 'en') console.log(`String variables: ${[...stringVars].sort().join(', ')}.`);
  const r = { checked: 0, byKind: {}, missing: [], dynamic: [], notNames: [], caseDiffers: 0, missingArgs: [] };
  const resolve = (from, name, parsed) => {
    if (from === 'event' || from === 'FACE') return store.entry(lang, from, name);
    if (from === 'sound') return store.sound(lang, name);
    if (from === 'script') return store.script(lang, name);
    const key = name.toLowerCase();
    return key in parsed.labels || key in merged.labels;
  };
  for (const { parsed } of c.scripts.values()) {
    for (const ins of parsed.instructions) {
      const specs = ins.op === 'command' && NAME_ARGS[ins.word];
      if (!specs) continue;
      const where = `${parsed.stem}:${ins.line}`;
      for (const spec of specs) {
        const picked = spec.rest ? ins.args.slice(spec.arg - 1) : [ins.args[spec.arg - 1]].filter(Boolean);
        if (!picked.length && !spec.optional) r.missingArgs.push(`${where} ${ins.word}`);
        for (const arg of picked) {
          if (arg.type === EXPRESSION) {
            r.notNames.push(`${where} ${ins.word} ${arg.text}`);
            continue;
          }
          if (spec.read === 'string' && arg.type === WORD && stringVars.has(arg.text.toLowerCase())) {
            r.dynamic.push(`${where} ${ins.word} ${arg.text}`);
            continue;
          }
          const names = spec.mask ? [arg.text, arg.text + spec.mask] : [arg.text];
          for (const name of names) {
            r.checked++;
            r.byKind[spec.from] = (r.byKind[spec.from] || 0) + 1;
            const found = resolve(spec.from, name, parsed);
            if (!found) r.missing.push(`${spec.from} ${name} (${where} ${ins.word})`);
            else if (typeof found === 'object' && found.name && found.name.replace(/\.[^.]+$/, '') !== name.replace(/\.[^.]+$/, '')) {
              r.caseDiffers++;
            }
          }
        }
      }
    }
  }
  references[lang] = r;
  const kinds = Object.entries(r.byKind).map(([k, n]) => `${n.toLocaleString('en')} ${k}`).join(', ');
  console.log(`${lang.toUpperCase()} names: ${r.checked.toLocaleString('en')} checked (${kinds}); ${r.missing.length} missing; `
    + `${r.caseDiffers.toLocaleString('en')} written in another case than the file; ${r.dynamic.length} from a variable.`);
  const known = new Map();
  for (const m of r.missing) {
    const gap = KNOWN_GAPS.find((g) => g.match.test(m) && (!g.lang || g.lang === lang));
    if (gap) {
      known.set(gap, (known.get(gap) || 0) + 1);
      check(gap.proof(lang), `${lang}: the reason no longer holds: ${gap.reason}`);
    }
    else check(false, `${lang}: missing ${m}`);
  }
  for (const [gap, n] of known) console.log(`  ${plural(n, 'name')} never needed: ${gap.reason}`);
  for (const d of r.dynamic) console.log(`  from a variable: ${d}`);
  check(!r.notNames.length, `${lang}: expressions where a name goes: ${r.notNames.slice(0, 5).join('; ')}`);
  check(!r.missingArgs.length, `${lang}: commands without their name: ${r.missingArgs.slice(0, 5).join('; ')}`);
}

// No argument outside NAME_ARGS names a file: a command that reads a name the table doesn't list would show here.
for (const lang of Object.keys(EXPECTED)) {
  const stray = [];
  for (const { parsed } of store.copies[lang].scripts.values()) {
    for (const ins of parsed.instructions) {
      if (ins.op !== 'command') continue;
      const listed = new Set();
      for (const spec of NAME_ARGS[ins.word] || []) {
        for (let k = spec.arg; k <= (spec.rest ? ins.args.length : spec.arg); k++) listed.add(k);
      }
      ins.args.forEach((arg, k) => {
        if (listed.has(k + 1) || arg.type === EXPRESSION) return;
        const n = arg.text;
        if (store.entry(lang, 'event', n) || store.entry(lang, 'FACE', n) || store.sound(lang, n) || store.script(lang, n)) {
          stray.push(`${parsed.stem}:${ins.line} ${ins.word} arg ${k + 1} ${n}`);
        }
      });
    }
  }
  check(!stray.length, `${lang}: arguments outside the name table that name a file: ${stray.slice(0, 8).join('; ')}`);
}
console.log('No argument outside the name table names a file.');

// The one name from a variable, `bmp.load s1` in talbum, shows the album entry just picked: s1 is one of the
// album.prefile names, which were all resolved above.
for (const lang of Object.keys(EXPECTED)) {
  const other = references[lang].dynamic.filter((d) => !/^talbum:\d+ bmp\.load s1$/.test(d));
  check(!other.length, `${lang}: names from variables not accounted for: ${other.join('; ')}`);
}

// 6. The server's routes.
{
  const get = (p) => respond(store, p);
  const infoRes = get('/api/info');
  assert.equal(infoRes.status, 200);
  const served = JSON.parse(infoRes.body);
  assert.deepEqual(served.en.archives, EXPECTED.en.archives);
  assert.deepEqual(served.ru.sounds, SOUND_COUNTS);
  const png = (p, w, h) => {
    const res = get(p);
    assert.equal(res.status, 200, p);
    assert.equal(res.type, 'image/png', p);
    assert.deepEqual([res.body.readUInt32BE(16), res.body.readUInt32BE(20)], [w, h], `${p}: size`);
  };
  png('/api/img/en/black', 800, 436);
  png('/api/img/ru/DAI0', 800, 436);
  png('/api/img/en/c001a1', 689, 471);
  png('/api/frm/en/albm01', 800, 600);
  png('/api/frm/ru/alb1sj1', 240, 32);
  const face = get('/api/face/en/' + store.copies.en.archives.FACE.list[0].stem);
  assert.equal(face.status, 200);
  const wav = get('/api/audio/en/BIRDS');
  assert.equal(wav.status, 200);
  assert.equal(wav.body.toString('latin1', 0, 4) + wav.body.toString('latin1', 8, 12), 'RIFFWAVE');
  const script = JSON.parse(get('/api/script/ru/T6100').body);
  assert.equal(script.stem, 't6100');
  assert.equal(get('/api/img/en/nosuchpicture').status, 404);
  assert.equal(get('/api/script/xx/t6100').status, 404);
  // names every object has are no language and no route, and a % with no code after it is a bad address
  for (const p of ['/api/catalog/__proto__', '/api/catalog/constructor', '/api/constructor/en/x', '/api/__proto__/en/x', '/api/img/__proto__/x']) assert.equal(get(p).status, 404, p);
  for (const p of ['/api/img/en/%zz', '/api/script/en/%', '/api/%E0%A4%A/en/x']) assert.equal(get(p).status, 400, p);
  // the PS2 edition's files there but not to be read: English and Russian answer as ever, Japanese is not served,
  // and the store says why, once
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gos2-verify-ja-'));
    fs.mkdirSync(path.join(dir, 'RES'));
    for (const f of ['001.AFS', '001.IDX', '002.AFS', '002.IDX']) fs.writeFileSync(path.join(dir, 'RES', f), 'not the game\'s');
    const said = [];
    const error = console.error;
    console.error = (s) => said.push(String(s));
    try {
      const lame = createStore(undefined, dir);
      assert.equal(respond(lame, '/api/catalog/en').status, 200);
      assert.equal(JSON.parse(respond(lame, '/api/catalog/en').body).languages.ja, undefined);
      assert.equal(JSON.parse(respond(lame, '/api/script/en/t1101').body).stem, 't1101');
      assert.equal(respond(lame, '/api/script/ru/t1101').status, 200);
      assert.equal(respond(lame, '/api/img/ja/dai1').status, 404);
      assert.match(lame.japaneseProblem(), /can't be read/);
      assert.equal(said.length, 1);
    } finally {
      console.error = error;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  // Japanese, when the PS2 edition's files are there: the English copy's files, with the PS2 title cards at the
  // English sizes, and the English scripts carrying their Japanese lines. Files that are there and can't be read
  // are a failure; without them the last line says Japanese was not checked.
  assert.equal(store.japaneseProblem(), null);
  if (store.japanese()) {
    png('/api/img/ja/DAI1', 800, 436);
    png('/api/img/ja/z1', 800, 600);
    png('/api/img/ja/c001a1', 689, 471);
    png('/api/frm/ja/syspnl01', 232, 145);
    assert.notDeepEqual(get('/api/img/ja/dai1').body, get('/api/img/en/dai1').body, 'ja dai1: the PS2 original');
    assert.deepEqual(get('/api/img/ja/c001a1').body, get('/api/img/en/c001a1').body, 'ja c001a1: the English copy\'s');
    assert.equal(get('/api/audio/ja/BIRDS').status, 200);
    const ja = JSON.parse(get('/api/script/ja/t1101').body);
    assert.equal(ja.stem, 't1101');
    assert.ok(Object.values(ja.lines.ja).some((e) => e.args?.some((a) => a.text.includes('アスカ「'))), 'ja t1101: Asuka speaks');
    const catalog = JSON.parse(get('/api/catalog/en').body);
    assert.equal(catalog.languages.ja.differ.event.length, 14);
    console.log('Routes: info, script, img, frm, face and audio answer, in Japanese too (the PS2 edition\'s files are there).');
  } else {
    unchecked = ' Japanese was not checked: the PS2 edition\'s files are not there.';
    console.log('Routes: info, script, img, frm, face and audio answer; no Japanese (the PS2 edition\'s files are not there).');
  }
  // Spanish, when its scripts are there: the English copy's pictures and sound, and the English scripts carrying their Spanish lines.
  // Files that can't be read, or don't fit the English scripts, leave the other languages as they were.
  for (const [file, problem] of [['not json', /can't be read/], ['{"instructions":[]}', /don't fit/]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gos2-verify-es-'));
    fs.writeFileSync(path.join(dir, 't1101.json'), file);
    const said = [];
    const error = console.error;
    console.error = (s) => said.push(String(s));
    try {
      const lame = createStore(undefined, undefined, null, undefined, dir);
      assert.equal(respond(lame, '/api/catalog/en').status, 200);
      assert.equal(JSON.parse(respond(lame, '/api/catalog/en').body).languages.es, undefined);
      assert.equal(respond(lame, '/api/script/es/t1101').status, 404);
      assert.equal(respond(lame, '/api/script/en/t1101').status, 200);
      assert.match(lame.spanishProblem(), problem);
      assert.equal(said.length, 1);
    } finally {
      console.error = error;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  {
    const english = store.copies.en.scripts;
    const spanishWith = (change) => new Map([...english].map(([stem, { parsed }]) => [stem, { instructions: stem === 't1101' ? change([...parsed.instructions]) : parsed.instructions }]));
    assert.equal(misfit(spanishWith((list) => list), english), null);
    assert.match(misfit(spanishWith((list) => list.slice(1)), english), /^t1101\.json has \d+ instructions/);
    assert.match(misfit(spanishWith((list) => [...list.slice(1), list[0]]), english), /^t1101\.json has another instruction/);
  }
  assert.equal(store.spanishProblem(), null);
  if (store.spanish()) {
    png('/api/img/es/DAI1', 800, 436);
    png('/api/frm/es/syspnl01', 232, 145);
    assert.deepEqual(get('/api/img/es/dai1').body, get('/api/img/en/dai1').body, 'es dai1: the English copy\'s');
    assert.equal(get('/api/audio/es/BIRDS').status, 200);
    const es = JSON.parse(get('/api/script/es/t1101').body);
    assert.equal(es.stem, 't1101');
    assert.ok(Object.values(es.lines.es).some((e) => e.args?.some((a) => a.text.includes('Asuka:'))), 'es t1101: Asuka speaks');
    const catalog = JSON.parse(get('/api/catalog/en').body);
    assert.deepEqual(catalog.languages.es, { differ: { event: [], imgfrm: [] }, only: { event: {}, imgfrm: {} } });
    console.log('Routes: Spanish answers with the Spanish lines and the English copy\'s pictures and sound.');
  } else {
    unchecked += ' Spanish was not checked: the Spanish scripts are not there.';
    console.log('Routes: no Spanish (the Spanish scripts are not there).');
  }
  assert.equal(store.portugueseProblem(), null);
  if (store.portuguese()) {
    png('/api/img/pt/DAI1', 800, 436);
    png('/api/frm/pt/syspnl01', 232, 145);
    assert.deepEqual(get('/api/img/pt/dai1').body, get('/api/img/en/dai1').body, 'pt dai1: the English copy\'s');
    assert.equal(get('/api/audio/pt/BIRDS').status, 200);
    const pt = JSON.parse(get('/api/script/pt/t1101').body);
    assert.equal(pt.stem, 't1101');
    assert.ok(Object.values(pt.lines.pt).some((e) => e.args?.some((a) => a.text.includes('Asuka:'))), 'pt t1101: Asuka speaks');
    const catalog = JSON.parse(get('/api/catalog/en').body);
    assert.deepEqual(catalog.languages.pt, { differ: { event: [], imgfrm: [] }, only: { event: {}, imgfrm: {} } });
    console.log('Routes: Portuguese answers with the Portuguese lines and the English copy\'s pictures and sound.');
  } else {
    unchecked += ' Portuguese was not checked: the Portuguese lines are not there.';
    console.log('Routes: no Portuguese (the Portuguese lines are not there).');
  }
}

// ---- the server itself, over HTTP: what a browser may keep, and what is sent packed ----
{
  assert.equal(SOUND_RATE, 22050);
  assert.equal(store.picturePng('en', 'event', 'c041bg2'), store.picturePng('en', 'event', 'C041BG2'), 'a picture\'s PNG is made once');
  const log = console.log;
  console.log = () => {};
  const server = startServer(0, store);
  await new Promise((done) => server.once('listening', done));
  console.log = log;
  const ask = (pathname, headers = {}) => new Promise((done, fail) => {
    http.get({ port: server.address().port, path: pathname, headers }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', fail);
  });
  try {
    for (const at of ['/api/img/en/c041bg2', '/api/audio/en/BIRDS', '/api/script/en/t1101', '/js/main.js', '/']) {
      const first = await ask(at);
      assert.equal(first.status, 200, at);
      assert.ok(first.headers.etag, `${at}: a tag`);
      assert.equal(first.headers['cache-control'], 'no-cache', `${at}: asked about each time`);
      const again = await ask(at, { 'If-None-Match': first.headers.etag });
      assert.deepEqual([again.status, again.body.length, again.headers.etag], [304, 0, first.headers.etag], `${at}: not sent again to a browser that has it`);
      assert.equal((await ask(at, { 'If-None-Match': '"other"' })).status, 200, `${at}: sent to one that has another`);
    }
    const plain = await ask('/api/script/en/t1101');
    const packed = await ask('/api/script/en/t1101', { 'Accept-Encoding': 'gzip, br' });
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(packed.headers['content-encoding'], 'gzip');
    assert.equal(packed.headers.vary, 'Accept-Encoding');
    assert.ok(packed.body.length < plain.body.length / 4, 'a script packed is under a quarter of it');
    assert.deepEqual(zlib.gunzipSync(packed.body), plain.body, 'and unpacks to the same');
    assert.deepEqual(plain.body, respond(store, '/api/script/en/t1101').body);
    const picture = await ask('/api/img/en/c041bg2', { 'Accept-Encoding': 'gzip' });
    assert.equal(picture.headers['content-encoding'], undefined, 'a picture is packed already');
    assert.deepEqual(picture.body, respond(store, '/api/img/en/c041bg2').body);
    const whole = respond(store, '/api/audio/en/BIRDS').body;
    const part = await ask('/api/audio/en/BIRDS', { Range: 'bytes=100-199', 'Accept-Encoding': 'gzip' });
    assert.deepEqual([part.status, part.headers['content-range'], part.headers['content-encoding']], [206, `bytes 100-199/${whole.length}`, undefined]);
    assert.deepEqual(part.body, whole.subarray(100, 200));
    const none = await ask('/api/img/en/nosuch');
    assert.deepEqual([none.status, none.headers.etag], [404, undefined]);
    console.log('The server: a tag on each answer and 304 to a browser that has it, text gzipped, a part of a file as it is.');
  } finally {
    server.close();
  }
}

// ---- the upscaled pictures, where they are packed (npm run pack-pictures) ----
{
  /** A WebP's width and height, from its first chunk: lossy, lossless or extended. */
  const webpSize = (b) => {
    assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', 'not a WebP file');
    const chunk = b.toString('latin1', 12, 16);
    if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    if (chunk === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    throw new Error(`a WebP of an unknown kind (${chunk})`);
  };
  const packed = createStore();
  const counts = {};
  const menus = []; // the menus' art that is packed, each file once
  const roles = pictureRoles(packed.copies);
  const cast = []; // the packed scene pictures a script uses as a mask or as a layer of light, each file once
  for (const lang of ['en', 'ru', ...(packed.japanese() ? ['ja'] : [])]) {
    const sizes = packed.catalog(lang === 'ja' ? 'en' : lang).pictures;
    for (const archive of PACKED_ARCHIVES) {
      for (const e of packed.copies[lang === 'ja' ? 'en' : lang].archives[archive].list) {
        const webp = packed.packedPicture(lang, archive, e.stem);
        if (!webp) continue;
        counts[lang] = (counts[lang] || 0) + 1;
        const [w, h] = sizes[archive][e.stem];
        const got = webpSize(webp);
        check(got[0] === 2 * w && got[1] === 2 * h, `${lang} ${archive}/${e.stem}: packed at ${got.join(' x ')}, where twice ${w} x ${h} is wanted`);
        // a language is sent English's file where its pixels are English's, and its own where they are not
        const en = lang === 'en' ? null : packed.picture('en', archive, e.stem);
        const own = lang === 'en' ? null : packed.picture(lang, archive, e.stem);
        const same = !!en && en.width === own.width && en.height === own.height && Buffer.from(en.rgba.buffer, en.rgba.byteOffset, en.rgba.byteLength).equals(Buffer.from(own.rgba.buffer, own.rgba.byteOffset, own.rgba.byteLength));
        if (en) check(same === (webp === packed.packedPicture('en', archive, e.stem)), `${lang} ${archive}/${e.stem}: ${same ? 'English\'s pixels, but not English\'s packed file' : 'its own pixels, but English\'s packed file'}`);
        if (archive === 'imgfrm' && lang !== 'ja' && !same) menus.push({ lang, stem: e.stem, webp });
        if (archive === 'event' && lang !== 'ja' && !same && (roles.masks.has(e.stem.toLowerCase()) || roles.lights.has(e.stem.toLowerCase()))) cast.push({ lang, stem: e.stem, webp });
      }
    }
  }
  // The page keys colours out of the menus' art and reads its pixels (render.js, keyed; panel-art.js, clearOutside):
  // an upscaled one has each key where the game's has it and nowhere else, so every cut is the game's, twice the
  // size. A mask, grey in the game, is grey.
  if (menus.length && spawnSync('dwebp', ['-version']).error) unchecked += ' The keys of the upscaled menus\' art were not checked: dwebp (libwebp) is not on the PATH.';
  else if (menus.length) {
    const keyClass = (d, i) => (d[i] === 255 && d[i + 1] === 0 && d[i + 2] === 255 ? 1 : d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0 ? 2 : d[i] < 10 && d[i + 1] < 10 && d[i + 2] < 10 ? 3 : 0);
    const isGrey = (d) => { for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) return false; return true; };
    await each(menus, WORKERS, async ({ lang, stem, webp }) => {
      const pic = packed.picture(lang, 'imgfrm', stem);
      const big = await decodeWebp(webp);
      if (big.width !== 2 * pic.width || big.height !== 2 * pic.height) return; // told above
      if (isGrey(pic.rgba)) return check(isGrey(big.rgba), `${lang} imgfrm/${stem}: a mask, grey in the game, is packed with colour in it`);
      let off = 0;
      for (let y = 0; y < big.height; y++) {
        for (let x = 0; x < big.width; x++) {
          const at = (y * big.width + x) * 4;
          if (big.rgba[at + 3] !== 255 || keyClass(big.rgba, at) !== keyClass(pic.rgba, ((y >> 1) * pic.width + (x >> 1)) * 4)) off++;
        }
      }
      check(off === 0, `${lang} imgfrm/${stem}: ${off} of its packed pixels are keyed otherwise than the game's`);
    });
    console.log(`Upscaled menus' art: ${menus.length} pictures, each keyed where the game's is.`);
  }
  // A mask and a layer of light are known from the scripts, not from their names (picture-roles.mjs). Each is
  // packed lossless. A mask that is grey in the game is grey, or the page takes it for a coloured one and draws it
  // the costlier way (render.js, masked). A layer of light is black wherever the game's is black well inside black,
  // since what it holds is added to the scene; and one of the mode that leaves pure green out has pure green
  // exactly where the game's has.
  if (cast.length && spawnSync('dwebp', ['-version']).error) unchecked += ' The upscaled masks and layers of light were not checked: dwebp (libwebp) is not on the PATH.';
  else if (cast.length) {
    const isGrey = (d) => { for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) return false; return true; };
    const green = (d, i) => d[i] === 0 && d[i + 1] === 255 && d[i + 2] === 0;
    const told = { masks: 0, lights: 0, green: 0 };
    await each(cast, WORKERS, async ({ lang, stem, webp }) => {
      const name = stem.toLowerCase();
      check(webp.toString('latin1', 12, 16) === 'VP8L', `${lang} event/${stem}: a ${roles.masks.has(name) ? 'mask' : 'layer of light'}, and not packed lossless`);
      const pic = packed.picture(lang, 'event', stem);
      const big = await decodeWebp(webp);
      if (big.width !== 2 * pic.width || big.height !== 2 * pic.height) return; // told above
      if (roles.masks.has(name)) {
        told.masks++;
        if (isGrey(pic.rgba)) check(isGrey(big.rgba), `${lang} event/${stem}: a mask, grey in the game, is packed with colour in it`);
      }
      if (!roles.lights.has(name)) return;
      told.lights++;
      const deep = deepBlack(pic);
      let lifted = 0;
      let moved = 0;
      for (let y = 0; y < big.height; y++) {
        for (let x = 0; x < big.width; x++) {
          const at = (y * big.width + x) * 4;
          const from = (y >> 1) * pic.width + (x >> 1);
          if (deep[from] && (big.rgba[at] || big.rgba[at + 1] || big.rgba[at + 2])) lifted++;
          if (roles.green.has(name) && green(big.rgba, at) !== green(pic.rgba, from * 4)) moved++;
        }
      }
      check(lifted === 0, `${lang} event/${stem}: a layer of light with ${lifted} pixels lit where the game's is black well inside black`);
      if (roles.green.has(name)) {
        told.green++;
        check(moved === 0, `${lang} event/${stem}: light that leaves pure green out, with ${moved} pixels green where the game's is not, or not where it is`);
      }
    });
    console.log(`Upscaled masks and layers of light: ${told.masks} masks, ${told.lights} layers of light (${told.green} leaving green out), each lossless and as the page reads the game's.`);
  }
  // The edge a two-level mask cuts (picture-edges.mjs): an upscaler makes a saw of it, so the packer puts the
  // game's own edge there, smoothed to size. Laid over a ground of one colour through its mask, the packed picture
  // is then within a few levels of the game's laid the same way and smoothed; as the upscaler leaves it, 15 to 22
  // away on a light ground. The pairs are the packer's: a mask whose every picture is shown through it alone.
  {
    const EDGE_FAULT = 8; // levels, the mean along the edge
    const cutBy = new Map();
    for (const [picture, masks] of roles.masked) for (const m of masks) cutBy.set(m, [...(cutBy.get(m) || []), picture]);
    const pairs = [];
    for (const lang of ['en', 'ru', ...(packed.japanese() ? ['ja'] : [])]) {
      for (const [m, pictures] of cutBy) {
        const maskWebp = packed.packedPicture(lang, 'event', m);
        const mask = maskWebp && packed.picture(lang, 'event', m);
        if (!mask || !twoLevel(mask)) continue;
        if (pictures.some((p) => roles.masked.get(p).size > 1 || roles.bare.has(p) || roles.lights.has(p))) continue;
        for (const p of pictures) {
          const webp = packed.packedPicture(lang, 'event', p);
          const pic = webp && packed.picture(lang, 'event', p);
          if (!pic || pic.width !== mask.width || pic.height !== mask.height) continue;
          // a language whose two files are English's was checked as English
          if (lang !== 'en' && webp === packed.packedPicture('en', 'event', p) && maskWebp === packed.packedPicture('en', 'event', m)) continue;
          pairs.push({ lang, p, m, pic, mask, webp, maskWebp });
        }
      }
    }
    if (pairs.length && spawnSync('dwebp', ['-version']).error) unchecked += ' The edges that two-level masks cut were not checked: dwebp (libwebp) is not on the PATH.';
    else if (pairs.length) {
      let told = 0;
      await each(pairs, WORKERS, async ({ lang, p, m, pic, mask, webp, maskWebp }) => {
        const [big, bigMask] = await Promise.all([decodeWebp(webp), decodeWebp(maskWebp)]);
        if (big.width !== 2 * pic.width || bigMask.width !== 2 * pic.width || big.height !== 2 * pic.height || bigMask.height !== 2 * pic.height) return; // told above
        for (const [ground, name] of [[[150, 200, 255], 'light'], [[30, 30, 40], 'dark']]) {
          const fault = edgeFault(pic, mask, big, bigMask, ground);
          if (fault === null) return; // a mask with no edge
          check(fault <= EDGE_FAULT, `${lang} event/${p} through ${m}, a two-level mask: its edge is ${fault.toFixed(1)} levels from the game's own on a ${name} ground, where ${EDGE_FAULT} is the most`);
        }
        told++;
      });
      console.log(`Upscaled figures cut by a two-level mask: ${told}, each with the game's own edge.`);
    }
  }
  if (Object.keys(counts).length) {
    const stem = packed.copies.en.archives.event.list.find((e) => packed.packedPicture('en', 'event', e.stem)).stem;
    const res = respond(packed, `/api/img/en/${encodeURIComponent(stem)}`);
    assert.equal(res.type, 'image/webp', 'a packed picture is sent as WebP');
    assert.equal(res.body, packed.packedPicture('en', 'event', stem.toUpperCase()), 'a packed picture is read once');
    assert.equal(respond(packed, '/api/frm/en/albm01').type, packed.packedPicture('en', 'imgfrm', 'albm01') ? 'image/webp' : 'image/png', 'the menus\' art is the packed one where there is one');
    assert.equal(respond(createStore(undefined, undefined, path.join(os.tmpdir(), 'no-such-pack')), '/api/frm/en/albm01').type, 'image/png', 'without the pack, the menus\' art is the game\'s own');
    assert.equal(respond(packed, '/api/img/en/nosuchpicture').status, 404);
    assert.equal(respond(createStore(undefined, undefined, path.join(os.tmpdir(), 'no-such-pack')), `/api/img/en/${encodeURIComponent(stem)}`).type, 'image/png', 'without the pack, the game\'s own');
    console.log(`Upscaled pictures (${PACK_DIR}): ${Object.entries(counts).map(([l, n]) => `${l} ${n}`).join(', ')}, each twice its picture's size and sent as WebP; a language's own where its pixels are not English's.`);
  } else console.log('Upscaled pictures: none are packed; the game\'s own are sent.');
}

if (failures.length) {
  console.error(`\n${plural(failures.length, 'check')} failed:`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`\nverify: all checks passed.${unchecked}`);
