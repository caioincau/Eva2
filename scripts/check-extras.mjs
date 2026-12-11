// Checks the port's extras that need no browser: the message log, the settings, the records (the quick save, the
// script entries, saves as a file), and the flowchart's data against the scripts.
//   node scripts/check-extras.mjs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MessageLog } from '../public/js/log.js';
import { Settings, VOLUME_STEPS } from '../public/js/settings.js';
import { Records, isStory } from '../public/js/records.js';
import { wordsOf } from '../public/js/ui-words.js';
import { FRONT_WORDS } from '../public/js/front-words.js';
import { phoneLayout, wantsPhonePanel, PHONE } from '../public/js/layout.js';

/** How far the phone panel's plate (279 wide in the art) stops short of its close box. */
const PLATE_ROOM = (lay) => lay.close.x - (lay.x + 279 * lay.ft);

let failed = 0;
let checked = 0;
function same(name, got, want) {
  checked++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a === b) return;
  failed++;
  console.log(`  PROBLEM ${name}: got ${a}, expected ${b}`);
}

const memory = (from = {}) => {
  const map = new Map(Object.entries(from));
  return { map, get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v), remove: (k) => map.delete(k), keys: () => [...map.keys()] };
};

// ---- the log: one entry a window, a print that goes on with a line added to it ----
{
  const log = new MessageLog();
  log.opened();
  log.printed({ en: '@cShinji: I can\'t help it, ', ru: '@cСиндзи: Что поделать, ', ja: '@cシンジ「しかたないだろ、' });
  log.printed({ en: 'I\'m in the back!', ru: 'я же сзади!', ja: '後ろなんだから！」' });
  log.printed({ en: '@cOne row@nand another', ru: '@cСтрока@nи ещё', ja: '@c一行@n二行' });
  log.opened();
  log.printed({ en: 'After the window opened again' });
  same('log, English', log.textsIn('en'), ['Shinji: I can\'t help it, I\'m in the back!', 'One row\nand another', 'After the window opened again']);
  same('log, Russian', log.textsIn('ru'), ['Синдзи: Что поделать, я же сзади!', 'Строка\nи ещё', 'After the window opened again']);
  same('log, Japanese', log.textsIn('ja').slice(0, 2), ['シンジ「しかたないだろ、後ろなんだから！」', '一行\n二行']);
  log.clear();
  same('log, cleared', log.textsIn('en'), []);
}

// ---- the settings: kept, read back, and what is not a setting's value left out ----
{
  const storage = memory();
  const changes = [];
  const s = new Settings(storage, (k, v) => changes.push([k, v]));
  same('settings, defaults', [s.get('auto'), s.get('font'), s.get('layout'), s.get('voice')], [0, 'sans', 'original', VOLUME_STEPS]);
  s.set('font', 'serif');
  s.set('font', 'comic'); // not a font
  s.set('voice', 4);
  s.set('voice', 11); // past the top step
  s.set('layout', 'wide');
  same('settings, changes told', changes, [['font', 'serif'], ['voice', 4], ['layout', 'wide']]);
  const again = new Settings(storage);
  same('settings, read back', [again.get('font'), again.get('voice'), again.get('layout')], ['serif', 4, 'wide']);
  const spoiled = new Settings(memory({ settings: '{"font":"x","voice":"loud","auto":1,"other":3}' }));
  same('settings, bad values left at their defaults', [spoiled.get('font'), spoiled.get('voice'), spoiled.get('auto')], ['sans', VOLUME_STEPS, 1]);
  same('settings, text that is not JSON', new Settings(memory({ settings: 'no' })).get('font'), 'sans');
  const told = [];
  const live = new Settings(storage, (k, v) => told.push([k, v]));
  storage.set('settings', '{"font":"rounded","voice":4,"layout":"wide"}'); // as a save file read in leaves it
  live.reread();
  same('settings, read again after a file came in', [live.get('font'), told], ['rounded', [['font', 'rounded']]]);
}

// ---- the records ----
{
  const storage = memory({ save0: '{"a":1}', lang: 'ru', album: '[1,2]', other: 'not ours' });
  const records = new Records(storage);
  const rec = { lang: 'en', stem: 'T1102', at: { pc: 0 }, stack: [], music: 'm01', levels: [[1000, 0]], vars: [['a', 1], ['b', 2], ['own', 3]], strings: [], entry: true };
  records.entered('T1102', rec, 2);
  records.entered('tsystem', rec, 2); // not a scene
  same('records, an entry keeps the built-ins only', records.entry('t1102')?.vars, [['a', 1], ['b', 2]]);
  same('records, no entry for what is not a scene', [records.visited('tsystem'), isStory('tsystem'), isStory('t1102')], [false, false, true]);
  same('records, entries read back', new Records(storage).entry('t1102')?.music, 'm01');
  same('records, no quick save yet', records.quick, null);
  records.setQuick({ ...rec, entry: false });
  same('records, the quick save', [records.quick?.stem, records.quick?.entry], ['T1102', false]);
  const text = records.exportText();
  const file = JSON.parse(text);
  same('file, what it holds', Object.keys(file.keys).sort(), ['album', 'entries', 'lang', 'quick', 'save0']);
  const other = memory({ save0: 'old', save3: 'stays' });
  const there = new Records(other);
  same('file, read into another browser', there.importText(text), true);
  same('file, its saves replace those kept', [other.get('save0'), other.get('save3'), other.get('lang'), other.get('other')], ['{"a":1}', 'stays', 'ru', null]);
  same('file, entries and quick save in hand', [there.visited('t1102'), there.quick?.stem], [true, 'T1102']);
  same('file, not JSON', there.importText('hello'), false);
  same('file, another program\'s', there.importText('{"app":"x","version":1,"keys":{"save0":"z"}}'), false);
  same('file, nothing of ours in it', there.importText(JSON.stringify({ app: file.app, version: file.version, keys: { evil: 'x' } })), false);
  same('file, a refused file changes nothing', other.get('save0'), '{"a":1}');
}

// ---- the words: every language has every key English has ----
{
  const keysOf = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keysOf(v, `${at}${k}.`) : [`${at}${k}${Array.isArray(v) ? `[${v.length}]` : ''}`]));
  const en = keysOf(wordsOf('en')).sort();
  for (const lang of ['ru', 'ja']) same(`panel words, ${lang}`, keysOf(wordsOf(lang)).sort(), en);
  same('start page words, ja has what ru has', Object.keys(FRONT_WORDS.ja).sort(), Object.keys(FRONT_WORDS.ru).sort());
  const dashes = [...['en', 'ru', 'ja'].map((l) => JSON.stringify(wordsOf(l))), JSON.stringify(FRONT_WORDS)].filter((t) => t.includes('—')).length;
  same('words, no em dashes', dashes, 0);
}

// ---- the phone's Pause Panel: at every screen, each control a finger's size, on the screen, clear of the others ----
{
  const sizes = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [568, 320], [667, 320], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768]];
  for (const [W, H] of sizes) {
    const lay = phoneLayout(W, H);
    const controls = { close: lay.close, back: lay.back, prev: lay.prev, next: lay.next };
    const faults = [];
    for (const [name, r] of Object.entries(controls)) {
      if (r.w < PHONE.tap || r.h < PHONE.tap) faults.push(`${name} is ${Math.round(r.w)} × ${Math.round(r.h)}`);
      if (r.x < 0 || r.y < 0 || r.x + r.w > W + 0.01 || r.y + r.h > H + 0.01) faults.push(`${name} is off the screen`);
    }
    const names = Object.keys(controls);
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const a = controls[names[i]];
        const b = controls[names[j]];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) faults.push(`${names[i]} lies over ${names[j]}`);
      }
    }
    const rows = Math.floor((lay.row.bottom - lay.row.top) / lay.row.pitch);
    if (lay.row.pitch < PHONE.tap) faults.push(`rows are ${lay.row.pitch} tall`);
    if (rows < 4) faults.push(`only ${rows} rows show`);
    if (lay.row.w < 240) faults.push(`rows are ${lay.row.w} wide`);
    if (lay.digits[1].x + lay.digits[1].w > lay.next.x || lay.digits[0].x < lay.prev.x + lay.prev.w) faults.push('the digits lie under a switch');
    if (PLATE_ROOM(lay) < 0) faults.push('the plate runs under the close box');
    same(`phone panel at ${W} × ${H}`, faults, []);
  }
  same('phone panel, when', [wantsPhonePanel(375, 667, true), wantsPhonePanel(844, 390, true), wantsPhonePanel(1024, 768, true), wantsPhonePanel(1366, 1024, true), wantsPhonePanel(375, 667, false)], [true, true, true, false, false]);
}

// ---- the flowchart's data is what the scripts give now ----
{
  checked++;
  try {
    execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'build-flow.mjs'), '--check'], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.log(`  PROBLEM flowchart data: ${String(err.stdout || err.message).trim()}`);
  }
}

console.log(failed ? `Extras: ${failed} of ${checked} checks failed.` : `Extras: all ${checked} checks passed.`);
process.exit(failed ? 1 : 0);
