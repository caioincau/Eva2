// npm run check-languages: the Russian lines (server/line-map.mjs) against the Russian copy.
//   1. Both copies have the same scripts; every text line of the English scripts has its Russian twin, and every
//      line of the Russian scripts is some English line's twin, but in tinit, whose cards the page leaves out. The
//      English climax, with the Kaworu-kun Ending Patch taken out (server/script-fixes.mjs), is the Russian copy's
//      instruction for instruction. And every menu picture the page letters in English has its own Russian
//      version, so Russian never shows it.
//   2. Played from the start of every script with the same random picks, once on the Russian copy's own scripts
//      and once on the English scripts showing Russian as the page does, every text added to the text window,
//      every choice offered and every timer wait must be the same. tinit is left out, as the page doesn't run it.
//      (Random picks rarely leave an exploration loop, so a route from tinit stays in a few scripts.)
//   3. A language switch right after a print, on the same routes: the text window, laid out again, holds what a run
//      in the other language all along holds after that print (all of it typed out), an open choice offers its
//      items, and switching back gives the window as it was. Every 5th print, each script's first and every choice is tried.
//   4. A switch that stays, at a random frame of the same routes, often while text types: the window, laid out
//      again, holds what the run in Russian all along held after the same print; text variables that held their
//      English hold their Russian; and from the next text or choice on, every text, choice and wait is the run in
//      Russian all along's. The stage's effects
//      draw random numbers every frame, from the same source as the scripts' rand, so a run whose text takes another
//      number of frames would draw other rands and go another way; here the stage has a source of its own.
//   5. A save made in one language and loaded in the other, in each script that sets text variables from a line:
//      they take the other language's text, and the game goes on without errors.
//   6. Japanese, when the PS2 edition's files are there (server/japanese.mjs): every English text line has its
//      Japanese, and only text lines do, a print with the English's variables and a choice with its number of
//      items; no PS2 speaker tag is left, and the speeches open and close in turn, name「…」, near all (98 % or
//      more) ending where the Russian closes one; a line the English starts with a name opens a speech by one
//      Japanese name, the same for every line of that English name (a check on the unvoiced lines' pairing). Played in Japanese, every route is the English's, at the same
//      lines and times. Then 3, 4 and 5 for Japanese: switches through Russian and Japanese and back, switches to
//      Japanese that stay, and saves across Japanese, with saves from before it showing English in it.
//   7. Spanish, when its scripts are there (server/spanish.mjs): every English text line has its Spanish, and only
//      text lines do, with the English's variables and number of items; the routes are the English's, as for
//      Japanese; and 3, 4 and 5 for Spanish, with saves from before it showing English in it.
//   8. Portuguese, when its line maps are there (server/portuguese.mjs): the same as Spanish.
//   node scripts/check-languages.mjs [--seeds 2] [--frames 20000]
import { createStore } from '../server/store.mjs';
import { lineMap, align, isText, isTextAssign } from '../server/line-map.mjs';
import { japaneseLines, JA_PAIRED } from '../server/japanese.mjs';
import { spanishLines } from '../server/spanish.mjs';
import { portugueseLines } from '../server/portuguese.mjs';
import { STRING } from '../server/script-parser.mjs';
import { play } from './headless-player.mjs';
import { TextWindow } from '../public/js/core/text-window.js';
import { LETTERED } from '../public/js/lettering.js';
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const SEEDS = opt('seeds', 2);
const FRAMES = opt('frames', 20000);
const store = createStore();
let failed = 0;
const fail = (s) => {
  failed++;
  console.log(`FAIL ${s}`);
};

// ---- 1. every text line has its Russian ----
for (const [stem] of store.copies.ru.scripts) if (!store.copies.en.scripts.has(stem)) fail(`${stem}: a Russian script with no English one`);
for (const [stem] of store.copies.en.scripts) if (!store.copies.ru.scripts.has(stem)) fail(`${stem}: an English script with no Russian one`);
let textLines = 0;
for (const [stem] of store.copies.en.scripts) {
  const { lostText } = lineMap(store, stem);
  textLines += store.script('en', stem).instructions.filter((i) => i.word === 'print' || i.word === 'select' || i.word === 'select.ic' || isTextAssign(i)).length;
  if (lostText.length) fail(`${stem}: text lines with no Russian twin: ${lostText.join(' ')}`);
}
// the other way: Russian lines no English line is the twin of
for (const [stem] of store.copies.en.scripts) {
  const en = store.script('en', stem);
  const ru = store.script('ru', stem);
  if (stem === 'tinit') continue;
  const used = new Set(align(en.instructions, ru.instructions).map((p) => p[1]));
  const lines = ru.instructions.filter((_, j) => !used.has(j)).map((i) => i.line);
  if (lines.length) fail(`${stem}: Russian lines with no English twin: ${lines.join(' ')}`);
}
// the climax as the original has it: the same instructions as the Russian copy's, one for one, and two answers
{
  const A = store.script('en', 't8101').instructions;
  const B = store.script('ru', 't8101').instructions;
  const pairs = align(A, B);
  if (A.length !== B.length || pairs.length !== A.length || pairs.some(([i, j]) => i !== j)) fail(`t8101: ${A.length} English instructions, ${B.length} Russian, ${pairs.length} paired; not the Russian copy's one for one`);
  const answers = A.filter((i) => i.word === 'select').map((i) => i.args.length);
  if (JSON.stringify(answers) !== '[2]') fail(`t8101: choices with ${answers.join(', ')} answers, not one with two`);
  if (A.some((i) => /start09/i.test(i.args?.map((a) => a.text).join(' ') || ''))) fail('t8101: still goes to #start09');
}
console.log(`1. Text lines: ${textLines} in ${store.copies.en.scripts.size} scripts, each with its Russian twin, and every Russian line some English line's twin (but in tinit, which the page leaves out); the climax, t8101, the Russian copy's instruction for instruction, with two answers`);
const differences = JSON.parse(fs.readFileSync(new URL('../data/picture-differences.json', import.meta.url), 'utf8'));
const ownRussian = new Set(differences.imgfrm.differInPixels.map((n) => n.replace(/\.[^.]+$/, '').toLowerCase()));
for (const n of LETTERED) if (!ownRussian.has(n)) fail(`${n}: lettered in English, but the Russian copy has no picture of its own, so Russian would show the lettering`);
console.log(`   Menu pictures lettered in English: ${LETTERED.length}, each with its own Russian version`);

// ---- 2. the same picks, natively and through the lines ----
/** Every text, choice and wait, with the script it came in, from a play; `each(game, events)` runs every frame. */
function record(opts, each = null) {
  const events = [];
  const patch = (g) => {
    const add = g.text.add.bind(g.text);
    g.text.add = (s) => {
      events.push({ kind: 'text', stem: g.program.stem, v: s, at: `${g.current?.stem}:${g.current?.ins.line}` });
      add(s);
    };
    const open = g.select.open.bind(g.select);
    g.select.open = (items, c) => {
      events.push({ kind: 'choice', stem: g.program.stem, v: items.join(' / ') });
      open(items, c);
    };
    const wait = g.timer.wait.bind(g.timer);
    g.timer.wait = (ms) => {
      events.push({ kind: 'wait', stem: g.program.stem, v: ms });
      wait(ms);
    };
    g.patched = true;
  };
  const out = play(store, { ...opts, until: null, frames: FRAMES, stop: (g) => (g.patched || patch(g), each?.(g, events), false) });
  return { events: events.filter((e) => e.stem !== 'tinit'), out };
}

const compared = new Map(); // stem → events compared
const allRussian = new Map(); // start|seed → the events of the run in Russian through the lines
const printsRun = new Set(); // stem:line of each print compared
const starts = [...store.copies.en.scripts.keys()].filter((k) => !['tinit', 'tsystem'].includes(k));
for (const start of starts) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const a = record({ lang: 'ru', pickSeed: seed, start });
    const b = record({ lang: 'ru', pickSeed: seed, start, lines: true });
    allRussian.set(`${start}|${seed}`, b.events);
    for (const r of [a, b]) for (const kind of ['error', 'missing', 'unhandled']) for (const s of r.out.reports[kind] || []) fail(`${start} seed ${seed}: ${kind} ${s}`);
    const n = Math.min(a.events.length, b.events.length);
    for (let k = 0; k < n; k++) {
      const x = a.events[k];
      const y = b.events[k];
      if (x.kind === y.kind && x.stem === y.stem && x.v === y.v) {
        compared.set(x.stem, (compared.get(x.stem) || 0) + 1);
        if (y.kind === 'text') printsRun.add(y.at);
        continue;
      }
      fail(`from ${start}, seed ${seed}, event ${k}: the Russian copy gives ${x.kind} ${JSON.stringify(x.v)} in ${x.stem}, the lines ${y.kind} ${JSON.stringify(y.v)} in ${y.stem} (${y.at})`);
      break;
    }
  }
}
let prints = 0;
for (const [stem] of store.copies.en.scripts) prints += store.script('en', stem).instructions.filter((i) => i.word === 'print').length;
// the scripts paired by their longest common run, not line for line: their print lines no route reached
const runAligned = [...store.copies.en.scripts.keys()].filter((k) => {
  const ru = store.script('ru', k);
  return align(store.script('en', k).instructions, ru.instructions).some(([i, j]) => i !== j);
});
const unreached = runAligned.flatMap((k) => store.script('en', k).instructions.filter((i) => i.word === 'print' && !printsRun.has(`${k}:${i.line}`)).map((i) => `${k}:${i.line}`));
const total = [...compared.values()].reduce((x, y) => x + y, 0);
console.log(`2. Native Russian against the lines: ${total} events the same in ${compared.size} scripts, from ${starts.length} starts × ${SEEDS} seeds; ${printsRun.size} of ${prints} print lines among them`);
console.log(`   Print lines no route reached in the ${runAligned.length} scripts paired by their longest common run (${runAligned.join(' ')}): ${unreached.length}${process.argv.includes('--list') ? ` ${unreached.join(' ')}` : ''}`);

// ---- 3. switching mid-scene ----
/** The window's text with all of it typed out, without touching the window: its lines, one string each. */
function typedOut(t) {
  const w = Object.assign(Object.create(TextWindow.prototype), t, { lines: t.lines.map((l) => l.slice()), pending: t.pending.slice() });
  w.reveal(-1);
  return w.lines.map((l) => l.map((c) => c.text).join('')).join('\n');
}

const EVERY = 5;
const NAMES = { en: 'English', ru: 'Russian', ja: 'Japanese', es: 'Spanish', pt: 'Portuguese' };
/**
 * Switches after every 5th print, each script's first and every choice of a run in English, through `cycle`'s
 * languages in turn and back to English: the window and choice in each as a run in it all along has them.
 */
function switchesMidScene(cycle) {
  let switches = 0;
  let choiceSwitches = 0;
  const switchedIn = new Set();
  for (const start of starts) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      // the runs in each language all along: their window after every print, and each choice's items
      const after = {};
      const choices = {};
      for (const lang of cycle) {
        after[lang] = [];
        choices[lang] = [];
        play(store, { lang, lines: true, pickSeed: seed, start, until: null, frames: FRAMES, stop: (g) => {
          if (!g.patched) {
            const remember = g.text.remember.bind(g.text);
            g.text.remember = (both) => {
              remember(both);
              after[lang].push(typedOut(g.text));
            };
            const open = g.select.open.bind(g.select);
            g.select.open = (items, c) => {
              open(items, c);
              choices[lang].push(items.join(' / '));
            };
            g.patched = true;
          }
          return false;
        } });
      }
      // the run in English, switched after the same prints
      play(store, { lang: 'en', lines: true, pickSeed: seed, start, until: null, frames: FRAMES, stop: (g) => {
        if (!g.patched) {
          let n = 0;
          let c = 0;
          const firsts = new Set();
          const remember = g.text.remember.bind(g.text);
          g.text.remember = (both) => {
            remember(both);
            const first = !firsts.has(g.program.stem);
            firsts.add(g.program.stem);
            if ((n % EVERY === 0 || first) && cycle.every((l) => n < after[l].length)) {
              const where = `${g.current?.stem}:${g.current?.ins.line}`;
              const before = { text: typedOut(g.text), lines: JSON.stringify(g.text.lines), pending: g.text.pending.length };
              for (const lang of cycle) {
                g.setLang(lang);
                const now = typedOut(g.text);
                if (now !== after[lang][n]) fail(`from ${start}, seed ${seed}, after ${where}: switched to ${NAMES[lang]} the window holds ${JSON.stringify(now)}, a run in ${NAMES[lang]} ${JSON.stringify(after[lang][n])}`);
              }
              g.setLang('en');
              if (typedOut(g.text) !== before.text || g.text.pending.length !== before.pending || JSON.stringify(g.text.lines) !== before.lines) fail(`from ${start}, seed ${seed}, after ${where}: switched back, the window isn't as it was`);
              switches++;
              switchedIn.add(g.program.stem);
            }
            n++;
          };
          const open = g.select.open.bind(g.select);
          g.select.open = (items, k) => {
            open(items, k);
            for (const lang of cycle) {
              g.setLang(lang);
              const now = g.select.items.join(' / ');
              if (c < choices[lang].length && now !== choices[lang][c]) fail(`from ${start}, seed ${seed}: a choice switched to ${NAMES[lang]} offers ${JSON.stringify(now)}, a run in ${NAMES[lang]} ${JSON.stringify(choices[lang][c])}`);
            }
            g.setLang('en');
            if (g.select.items.join(' / ') !== items.join(' / ')) fail(`from ${start}, seed ${seed}: a choice switched back offers ${JSON.stringify(g.select.items)}`);
            c++;
            choiceSwitches++;
          };
          g.patched = true;
        }
        return false;
      } });
    }
  }
  const unswitched = starts.filter((k) => !switchedIn.has(k) && store.script('en', k).instructions.some((i) => i.word === 'print'));
  for (const k of unswitched) if (!UNREACHED[k]) fail(`${k}: its text was never switched`);
  return { switches, choiceSwitches, switchedIn, unswitched };
}
// talbum's prints show over album pictures already unlocked, and a game from the start has none
const UNREACHED = { talbum: 'its text shows over unlocked album pictures only' };
{
  const { switches, choiceSwitches, switchedIn, unswitched } = switchesMidScene(['ru']);
  console.log(`3. Switches mid-scene: ${switches} after a print in ${switchedIn.size} scripts, ${choiceSwitches} at a choice, each to Russian and back; every script with text but ${unswitched.map((k) => `${k} (${UNREACHED[k]})`).join(', ')}`);
}

// ---- 4. a switch that stays ----
/** The index of the event after the first `p` texts and choices. */
const after_ = (events, p) => {
  let c = 0;
  for (let k = 0; k < events.length; k++) if (events[k].kind !== 'wait' && c++ === p) return k;
  return events.length;
};
/** A run whose scripts' rand doesn't depend on how many frames passed: the stage draws from its own numbers. */
const ownStageRandom = (g) => {
  if (g.stageOwn) return;
  let s = 7;
  g.stage.random = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x80000000;
  };
  g.stageOwn = true;
};
/** Every window a run's prints leave, in order, and its windows' opens and closes counted in. */
const windowsOf = (g, out) => {
  if (g.windowed) return;
  g.windowed = true;
  const remember = g.text.remember.bind(g.text);
  g.text.remember = (both) => {
    remember(both);
    out.push(typedOut(g.text));
  };
  for (const m of ['open', 'close']) {
    const f = g.text[m].bind(g.text);
    g.text[m] = (...a) => {
      f(...a);
      out.push(null); // no print's window to compare with until the next print
    };
  }
};
/** A switch from English to `to` at a random frame of each route, compared with a run in `to` all along. */
function staysIn(to) {
  let stays = 0;
  let stayEvents = 0;
  let stayStrings = 0;
  let midTyping = 0;
  let windowsCompared = 0;
  for (const start of starts) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const at = 300 + ((seed * 7919 + [...start].reduce((h, c) => h * 31 + c.charCodeAt(0), 0)) % (FRAMES - 600)); // the switch's frame
      let frame = 0;
      let p = null;
      let strings = 0;
      const toWindows = [];
      const other = record({ lang: to, pickSeed: seed, start, lines: true }, (g) => (ownStageRandom(g), windowsOf(g, toWindows))).events;
      const enWindows = [];
      const { events } = record({ lang: 'en', pickSeed: seed, start, lines: true }, (g, ev) => {
        ownStageRandom(g);
        windowsOf(g, enWindows);
        if (++frame !== at) return;
        p = ev.filter((e) => e.kind !== 'wait').length;
        strings = g.strings.size;
        const held = [...g.strings].filter(([name, both]) => both.en !== both[to] && g.vars.get(name)?.value === both.en);
        const typing = g.text.pending.length > 0;
        const n = ev.length;
        g.setLang(to);
        ev.length = n; // the window's text added again by its relayout, not by a line
        for (const [name, both] of held) if (g.vars.get(name)?.value !== both[to]) fail(`from ${start}, seed ${seed}, switched to ${NAMES[to]} at frame ${at}: ${name} is ${JSON.stringify(g.vars.get(name)?.value)}, not ${JSON.stringify(both[to])}`);
        const k = enWindows.length - 1;
        if (k >= 0 && enWindows[k] !== null && toWindows[k] !== undefined) {
          const now = typedOut(g.text);
          if (now !== toWindows[k]) fail(`from ${start}, seed ${seed}, switched to ${NAMES[to]} at frame ${at}${typing ? ', while typing' : ''}: the window holds ${JSON.stringify(now)}, the run in ${NAMES[to]} all along ${JSON.stringify(toWindows[k])}`);
          if (!typing && g.text.pending.length) fail(`from ${start}, seed ${seed}, switched at frame ${at}: typed out in English, typing again in ${NAMES[to]}`);
          windowsCompared++;
          if (typing) midTyping++;
        }
      });
      if (p === null) continue; // the game ended first
      const x = after_(events, p);
      const y = after_(other, p);
      const n = Math.min(events.length - x, other.length - y);
      let k = 0;
      for (; k < n; k++) {
        const e = events[x + k];
        const r = other[y + k];
        if (e.kind === r.kind && e.stem === r.stem && e.v === r.v) continue;
        fail(`from ${start}, seed ${seed}, switched to ${NAMES[to]} at frame ${at}: ${k} events on, the run in ${NAMES[to]} all along gives ${r.kind} ${JSON.stringify(r.v)} in ${r.stem}, the switched run ${e.kind} ${JSON.stringify(e.v)} in ${e.stem}`);
        break;
      }
      stays++;
      stayEvents += k;
      if (strings) stayStrings++;
    }
  }
  if (!midTyping) fail(`no switch to ${NAMES[to]} that stays came while text typed`);
  if (!stayStrings) fail(`no switch to ${NAMES[to]} that stays came after a text variable was set`);
  return { stays, stayEvents, stayStrings, midTyping, windowsCompared };
}
{
  const { stays, stayEvents, stayStrings, midTyping, windowsCompared } = staysIn('ru');
  console.log(`4. Switches that stay: ${stays}; the window as in Russian all along at ${windowsCompared} of them (${midTyping} while text typed), then ${stayEvents} events the same; ${stayStrings} with text variables set before the switch`);
}

// ---- 5. a save in one language loaded in the other ----
const memory = () => {
  const m = new Map();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) };
};
/**
 * Saves made in one language and loaded in another, from each of `setters` once a line set a text variable whose
 * texts differ. `old`: the save is made as a save from before Japanese and Spanish, its text variables in English
 * and Russian only; loaded in either, they show the English, and switched to Russian, the Russian.
 */
function savesAcross(pairs, setters, { old = false } = {}) {
  let loads = 0;
  const loadedIn = new Set();
  for (const start of setters) {
    for (const [from, to] of pairs) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const storage = memory();
        let saved = null;
        play(store, { lang: from, lines: true, pickSeed: seed, start, until: null, frames: FRAMES, storage, stop: (g) => {
          if (saved || !g.lastSavepoint || ![...g.strings.values()].some((both) => both.en !== both[from === 'en' ? to : from])) return false;
          g.save(0);
          saved = [...g.strings].filter(([name, both]) => g.vars.get(name)?.value === both[from]);
          if (old) {
            const rec = JSON.parse(storage.get('save0'));
            rec.strings = rec.strings.map(([name, both]) => [name, { en: both.en, ru: both.ru }]);
            storage.set('save0', JSON.stringify(rec));
          }
          return true;
        } });
        if (!saved) continue;
        let loaded = false;
        const out = play(store, { lang: to, lines: true, pickSeed: seed, start: 'start', until: null, frames: 3000, storage, stop: (g) => {
          if (loaded) return false;
          loaded = true;
          g.loadSave(0);
          for (const [name, both] of saved) {
            const v = g.vars.get(name)?.value;
            const want = old && (to === 'ja' || to === 'es' || to === 'pt') ? both.en : both[to];
            if (v !== want) fail(`${start}, saved in ${from}${old ? ' (with English and Russian only)' : ''}, loaded in ${to}: ${name} is ${JSON.stringify(v)}, not ${JSON.stringify(want)}`);
          }
          if (old) {
            g.setLang('ru');
            for (const [name, both] of saved) if (g.vars.get(name)?.value !== both.ru) fail(`${start}, saved with English and Russian only, loaded in ${to}, switched to Russian: ${name} is ${JSON.stringify(g.vars.get(name)?.value)}, not ${JSON.stringify(both.ru)}`);
            g.setLang(to);
          }
          return false;
        } });
        for (const kind of ['error', 'missing', 'unhandled']) for (const m of out.reports[kind] || []) fail(`${start}, saved in ${from}, loaded in ${to}: ${kind} ${m}`);
        loads++;
        loadedIn.add(start);
      }
    }
  }
  return { loads, loadedIn };
}
{
  const setters = starts.filter((k) => Object.values(lineMap(store, k).ru).some((e) => e.expr) && store.script('en', k).instructions.some(isTextAssign));
  const { loads, loadedIn } = savesAcross([['en', 'ru'], ['ru', 'en']], setters);
  console.log(`5. Saves loaded in the other language with text variables set: ${loads}, in ${[...loadedIn].join(' ')} of the ${setters.length} scripts that set them (${setters.join(' ')})`);
  if (!loads) fail('no save with text variables set was loaded');
}

// ---- 6. Japanese, the PS2 edition's text on the English scripts (server/japanese.mjs) ----
// Without the files Japanese can't be checked, and the last line says so: "passed" alone read as if it had been.
// Files that are there and can't be read are a failure.
let unchecked = '';
if (store.japaneseProblem()) fail(`6. Japanese: ${store.japaneseProblem()}`);
else if (!store.japanese()) {
  console.log('6. Japanese: the PS2 edition\'s files are not there (server/ps2.mjs, ps2Dir), so the page offers no Japanese; not checked');
  unchecked = ' Japanese was not checked: the PS2 edition\'s files are not there.';
} else {
  // the lines: every English text line has its Japanese, text lines only, with the English's variables and items
  let jaLines = 0;
  let speeches = 0;
  let ruCloses = 0;
  let paired = 0;
  let written = 0;
  const shape = (args) => JSON.stringify(args.filter((a) => a.type !== STRING).map((a) => [a.type, a.text.toLowerCase()]));
  // a witness for the unvoiced lines' pairing: a line the English starts with a name opens a speech by one Japanese
  // name, the same for every line of that English name
  const NAME_EXCEPTIONS = {}; // a line the English names the wrong speaker in: none since the t5101 fix
  const speakers = new Map(); // English name → Japanese name → lines
  let named = 0;
  for (const [stem] of store.copies.en.scripts) {
    const m = japaneseLines(store, stem);
    const E = store.script('en', stem).instructions;
    if (m.lost.length) fail(`${stem}: text lines with no Japanese: ${m.lost.join(' ')}`);
    written += m.written.length;
    paired += JA_PAIRED.filter((x) => x.script === stem).length;
    const ru = lineMap(store, stem).ru;
    const ruText = (k) => (ru[k]?.args || E[k].args).map((a) => a.text).join('');
    let open = false;
    for (const k of Object.keys(m.ja).map(Number).sort((a, b) => a - b)) {
      const e = m.ja[k];
      const x = E[k];
      const where = `${stem}:${x.line}`;
      if (!isText(x)) {
        fail(`${where}: Japanese on a line that isn't text (${x.word || x.op})`);
        continue;
      }
      jaLines++;
      if (isTextAssign(x)) {
        if (e.expr === undefined) fail(`${where}: a text assignment with no Japanese expression`);
        continue;
      }
      if (x.word === 'print' ? shape(e.args) !== shape(x.args) : e.args.length !== x.args.length) fail(`${where}: Japanese ${x.word} ${JSON.stringify(e.args.map((a) => a.text))}, English ${JSON.stringify(x.args.map((a) => a.text))}`);
      const t = e.args.map((a) => a.text).join('');
      if (/@\[|@\]/.test(t)) fail(`${where}: a PS2 speaker tag left in ${JSON.stringify(t)}`);
      if (t.includes('♀')) fail(`${where}: ♀, which the engine draws from heart1: ${JSON.stringify(t)}`);
      if (x.word !== 'print') continue;
      const enName = /^(?:@[cn])*\s*([A-Z][A-Za-z.\-'& ]{0,30}?):\s/.exec(x.args.map((a) => a.text).join(''));
      if (enName && !NAME_EXCEPTIONS[where]) {
        const jaName = /^(?:@[cn])*\s*([^「」@]{1,16})「/.exec(t);
        if (!jaName) fail(`${where}: the English names ${enName[1]}, the Japanese opens no speech: ${JSON.stringify(t)}`);
        else {
          named++;
          const by = speakers.get(enName[1].toLowerCase()) || new Map();
          by.set(jaName[1], [...(by.get(jaName[1]) || []), where]);
          speakers.set(enName[1].toLowerCase(), by);
        }
      }
      for (const ch of t.match(/[「」]/g) || []) {
        if ((ch === '「') === open) fail(`${where}: ${ch} ${open ? 'inside' : 'outside'} a speech: ${JSON.stringify(t)}`);
        open = ch === '「';
        if (!open) {
          speeches++;
          if (/»/.test(ruText(k))) ruCloses++;
        }
      }
    }
    if (open) fail(`${stem}: a speech never closed`);
  }
  if (ruCloses < speeches * 0.98) fail(`Japanese speeches end where the Russian closes one at ${ruCloses} of ${speeches}, under 98 %`);
  for (const [en, by] of speakers) if (by.size > 1) fail(`the English ${en} speaks as ${[...by].map(([n, w]) => `${n} (${w.length}, at ${w[0]})`).join(' and ')} in Japanese`);
  console.log(`6. Japanese: ${jaLines} text lines with their Japanese (${paired} paired by hand, ${written} the port's own), every one of ${textLines} but the ${textLines - jaLines} that print a text variable; ${speeches} speeches, each name「…」, ${ruCloses} ending where the Russian closes one`);
  console.log(`   ${named} lines the English starts with a name, each opening a speech by that name in Japanese, ${speakers.size} English names to one Japanese name each${Object.keys(NAME_EXCEPTIONS).length ? `; but ${Object.entries(NAME_EXCEPTIONS).map(([w, why]) => `${w} (${why})`).join(', ')}` : ''}`);

  // the same routes and timing as English: only the text differs
  let jaEvents = 0;
  for (const start of starts) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      // Japanese types in fewer frames, so the stage draws from numbers of its own, as in 4
      const a = record({ lang: 'en', pickSeed: seed, start, lines: true }, ownStageRandom);
      const b = record({ lang: 'ja', pickSeed: seed, start }, ownStageRandom);
      for (const kind of ['error', 'missing', 'unhandled']) for (const s of b.out.reports[kind] || []) fail(`${start} seed ${seed}, in Japanese: ${kind} ${s}`);
      const n = Math.min(a.events.length, b.events.length); // in as many frames, Japanese gets further
      for (let k = 0; k < n; k++) {
        const x = a.events[k];
        const y = b.events[k];
        const same = x.kind === y.kind && x.stem === y.stem && (x.kind === 'wait' ? x.v === y.v : x.kind === 'choice' ? x.v.split(' / ').length === y.v.split(' / ').length : x.at === y.at);
        if (same) continue;
        fail(`from ${start}, seed ${seed}, event ${k}: English gives ${x.kind} ${JSON.stringify(x.v)} in ${x.stem} (${x.at}), Japanese ${y.kind} ${JSON.stringify(y.v)} in ${y.stem} (${y.at})`);
        break;
      }
      jaEvents += n;
    }
  }
  console.log(`   The same routes as in English: ${jaEvents} texts, choices and waits from ${starts.length} starts × ${SEEDS} seeds, at the same lines and with the same waits`);

  const sw = switchesMidScene(['ru', 'ja']);
  console.log(`   Switches mid-scene: ${sw.switches} after a print in ${sw.switchedIn.size} scripts, ${sw.choiceSwitches} at a choice, each through Russian and Japanese and back`);
  const st = staysIn('ja');
  console.log(`   Switches that stay: ${st.stays}; the window as in Japanese all along at ${st.windowsCompared} of them (${st.midTyping} while text typed), then ${st.stayEvents} events the same; ${st.stayStrings} with text variables set before the switch`);
  const setters = starts.filter((k) => Object.values(japaneseLines(store, k).ja).some((e) => e.expr) && store.script('en', k).instructions.some(isTextAssign));
  const sv = savesAcross([['en', 'ja'], ['ja', 'en'], ['ru', 'ja'], ['ja', 'ru']], setters);
  const old = savesAcross([['en', 'ja'], ['ru', 'ja']], setters, { old: true });
  console.log(`   Saves loaded across Japanese with text variables set: ${sv.loads}, in ${[...sv.loadedIn].join(' ')}; saves from before Japanese loaded in it: ${old.loads}, their text variables in English, and in Russian after a switch`);
  if (!sv.loads || !old.loads) fail('no save with text variables set was loaded in or from Japanese');
}

// ---- 7. Spanish, the Spanish scripts on the English scripts (server/spanish.mjs) ----
if (store.spanishProblem()) fail(`7. Spanish: ${store.spanishProblem()}`);
else if (!store.spanish()) {
  console.log('7. Spanish: the Spanish scripts are not there (server/spanish.mjs, esDir), so the page offers no Spanish; not checked');
  unchecked += ' Spanish was not checked: the Spanish scripts are not there.';
} else {
  let esLines = 0;
  const shape = (args) => JSON.stringify(args.filter((a) => a.type !== STRING).map((a) => [a.type, a.text.toLowerCase()]));
  for (const [stem] of store.copies.en.scripts) {
    const m = spanishLines(store, stem);
    const E = store.script('en', stem).instructions;
    if (m.lost.length) fail(`${stem}: text lines with no Spanish: ${m.lost.join(' ')}`);
    for (const k of Object.keys(m.es).map(Number).sort((a, b) => a - b)) {
      const e = m.es[k];
      const x = E[k];
      const where = `${stem}:${x.line}`;
      if (!isText(x)) {
        fail(`${where}: Spanish on a line that isn't text (${x.word || x.op})`);
        continue;
      }
      esLines++;
      if (isTextAssign(x)) {
        if (e.expr === undefined) fail(`${where}: a text assignment with no Spanish expression`);
        continue;
      }
      if (x.word === 'print' ? shape(e.args) !== shape(x.args) : e.args.length !== x.args.length) {
        fail(`${where}: Spanish ${x.word} ${JSON.stringify(e.args.map((a) => a.text))}, English ${JSON.stringify(x.args.map((a) => a.text))}`);
      }
    }
  }
  console.log(`7. Spanish: ${esLines} text lines with their Spanish, every one of ${textLines} but the ${textLines - esLines} that print a text variable`);

  let esEvents = 0;
  for (const start of starts) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const a = record({ lang: 'en', pickSeed: seed, start, lines: true }, ownStageRandom);
      const b = record({ lang: 'es', pickSeed: seed, start }, ownStageRandom);
      for (const kind of ['error', 'missing', 'unhandled']) for (const s of b.out.reports[kind] || []) fail(`${start} seed ${seed}, in Spanish: ${kind} ${s}`);
      const n = Math.min(a.events.length, b.events.length);
      for (let k = 0; k < n; k++) {
        const x = a.events[k];
        const y = b.events[k];
        const same = x.kind === y.kind && x.stem === y.stem && (x.kind === 'wait' ? x.v === y.v : x.kind === 'choice' ? x.v.split(' / ').length === y.v.split(' / ').length : x.at === y.at);
        if (same) continue;
        fail(`from ${start}, seed ${seed}, event ${k}: English gives ${x.kind} ${JSON.stringify(x.v)} in ${x.stem} (${x.at}), Spanish ${y.kind} ${JSON.stringify(y.v)} in ${y.stem} (${y.at})`);
        break;
      }
      esEvents += n;
    }
  }
  console.log(`   The same routes as in English: ${esEvents} texts, choices and waits from ${starts.length} starts × ${SEEDS} seeds, at the same lines and with the same waits`);

  const cycle = store.japanese() ? ['ru', 'ja', 'es'] : ['ru', 'es'];
  const sw = switchesMidScene(cycle);
  console.log(`   Switches mid-scene: ${sw.switches} after a print in ${sw.switchedIn.size} scripts, ${sw.choiceSwitches} at a choice, each through ${cycle.map((l) => NAMES[l]).join(', ')} and back`);
  const st = staysIn('es');
  console.log(`   Switches that stay: ${st.stays}; the window as in Spanish all along at ${st.windowsCompared} of them (${st.midTyping} while text typed), then ${st.stayEvents} events the same; ${st.stayStrings} with text variables set before the switch`);
  const setters = starts.filter((k) => Object.values(spanishLines(store, k).es).some((e) => e.expr) && store.script('en', k).instructions.some(isTextAssign));
  const pairs = [['en', 'es'], ['es', 'en'], ['ru', 'es'], ['es', 'ru'], ...(store.japanese() ? [['ja', 'es'], ['es', 'ja']] : [])];
  const sv = savesAcross(pairs, setters);
  const old = savesAcross([['en', 'es'], ['ru', 'es']], setters, { old: true });
  console.log(`   Saves loaded across Spanish with text variables set: ${sv.loads}, in ${[...sv.loadedIn].join(' ')}; saves from before Spanish loaded in it: ${old.loads}, their text variables in English, and in Russian after a switch`);
  if (!sv.loads || !old.loads) fail('no save with text variables set was loaded in or from Spanish');
}

// ---- 8. Portuguese, the Portuguese line maps on the English scripts (server/portuguese.mjs) ----
if (store.portugueseProblem()) fail(`8. Portuguese: ${store.portugueseProblem()}`);
else if (!store.portuguese()) {
  console.log('8. Portuguese: the Portuguese lines are not there (server/portuguese.mjs, ptDir), so the page offers no Portuguese; not checked');
  unchecked += ' Portuguese was not checked: the Portuguese lines are not there.';
} else {
  let ptLines = 0;
  const shape = (args) => JSON.stringify(args.filter((a) => a.type !== STRING).map((a) => [a.type, a.text.toLowerCase()]));
  for (const [stem] of store.copies.en.scripts) {
    const m = portugueseLines(store, stem);
    const E = store.script('en', stem).instructions;
    if (m.lost.length) fail(`${stem}: text lines with no Portuguese: ${m.lost.join(' ')}`);
    for (const k of Object.keys(m.pt).map(Number).sort((a, b) => a - b)) {
      const e = m.pt[k];
      const x = E[k];
      const where = `${stem}:${x.line}`;
      if (!isText(x)) {
        fail(`${where}: Portuguese on a line that isn't text (${x.word || x.op})`);
        continue;
      }
      ptLines++;
      if (isTextAssign(x)) {
        if (e.expr === undefined) fail(`${where}: a text assignment with no Portuguese expression`);
        continue;
      }
      if (x.word === 'print' ? shape(e.args) !== shape(x.args) : e.args.length !== x.args.length) {
        fail(`${where}: Portuguese ${x.word} ${JSON.stringify(e.args.map((a) => a.text))}, English ${JSON.stringify(x.args.map((a) => a.text))}`);
      }
    }
  }
  console.log(`8. Portuguese: ${ptLines} text lines with their Portuguese, every one of ${textLines} but the ${textLines - ptLines} that print a text variable`);

  let ptEvents = 0;
  for (const start of starts) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const a = record({ lang: 'en', pickSeed: seed, start, lines: true }, ownStageRandom);
      const b = record({ lang: 'pt', pickSeed: seed, start }, ownStageRandom);
      for (const kind of ['error', 'missing', 'unhandled']) for (const s of b.out.reports[kind] || []) fail(`${start} seed ${seed}, in Portuguese: ${kind} ${s}`);
      const n = Math.min(a.events.length, b.events.length);
      for (let k = 0; k < n; k++) {
        const x = a.events[k];
        const y = b.events[k];
        const same = x.kind === y.kind && x.stem === y.stem && (x.kind === 'wait' ? x.v === y.v : x.kind === 'choice' ? x.v.split(' / ').length === y.v.split(' / ').length : x.at === y.at);
        if (same) continue;
        fail(`from ${start}, seed ${seed}, event ${k}: English gives ${x.kind} ${JSON.stringify(x.v)} in ${x.stem} (${x.at}), Portuguese ${y.kind} ${JSON.stringify(y.v)} in ${y.stem} (${y.at})`);
        break;
      }
      ptEvents += n;
    }
  }
  console.log(`   The same routes as in English: ${ptEvents} texts, choices and waits from ${starts.length} starts × ${SEEDS} seeds, at the same lines and with the same waits`);

  const cycle = [...(store.japanese() ? ['ru', 'ja'] : ['ru']), ...(store.spanish() ? ['es'] : []), 'pt'];
  const sw = switchesMidScene(cycle);
  console.log(`   Switches mid-scene: ${sw.switches} after a print in ${sw.switchedIn.size} scripts, ${sw.choiceSwitches} at a choice, each through ${cycle.map((l) => NAMES[l]).join(', ')} and back`);
  const st = staysIn('pt');
  console.log(`   Switches that stay: ${st.stays}; the window as in Portuguese all along at ${st.windowsCompared} of them (${st.midTyping} while text typed), then ${st.stayEvents} events the same; ${st.stayStrings} with text variables set before the switch`);
  const setters = starts.filter((k) => Object.values(portugueseLines(store, k).pt).some((e) => e.expr) && store.script('en', k).instructions.some(isTextAssign));
  const pairs = [['en', 'pt'], ['pt', 'en'], ['ru', 'pt'], ['pt', 'ru'], ...(store.japanese() ? [['ja', 'pt'], ['pt', 'ja']] : []), ...(store.spanish() ? [['es', 'pt'], ['pt', 'es']] : [])];
  const sv = savesAcross(pairs, setters);
  const old = savesAcross([['en', 'pt'], ['ru', 'pt']], setters, { old: true });
  console.log(`   Saves loaded across Portuguese with text variables set: ${sv.loads}, in ${[...sv.loadedIn].join(' ')}; saves from before Portuguese loaded in it: ${old.loads}, their text variables in English, and in Russian after a switch`);
  if (!sv.loads || !old.loads) fail('no save with text variables set was loaded in or from Portuguese');
}

if (failed) {
  console.log(`${failed} failed.`);
  process.exit(1);
}
console.log(`All language checks passed.${unchecked}`);
