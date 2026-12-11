// npm run check-languages: the Russian lines (server/line-map.mjs) against the Russian copy (PLAN.md, phase 5).
//   1. Both copies have the same scripts; every text line of the English scripts has its Russian twin, and every
//      line of the Russian scripts is some English line's twin, but in tinit, which the page runs as it is. The
//      English climax, with the Kaworu-kun Ending Patch taken out (server/script-fixes.mjs), is the Russian copy's
//      instruction for instruction. And every menu picture the page letters in English has its own Russian
//      version, so Russian never shows it.
//   2. Played from the start of every script with the same random picks, once on the Russian copy's own scripts
//      and once on the English scripts showing Russian as the page does, every text added to the text window,
//      every choice offered and every timer wait must be the same. tinit is left out, as the page runs the Russian
//      copy's own. (Random picks rarely leave an exploration loop, so a route from tinit stays in a few scripts.)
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
//   node scripts/check-languages.mjs [--seeds 2] [--frames 20000]
import { createStore } from '../server/store.mjs';
import { lineMap, align, isTextAssign } from '../server/line-map.mjs';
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
console.log(`1. Text lines: ${textLines} in ${store.copies.en.scripts.size} scripts, each with its Russian twin, and every Russian line some English line's twin (tinit runs as the Russian copy has it); the climax, t8101, the Russian copy's instruction for instruction, with two answers`);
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
let switches = 0;
let choiceSwitches = 0;
const switchedIn = new Set();
for (const start of starts) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    // the run in Russian all along: its window after every print, and each choice's items
    const after = [];
    const choices = [];
    play(store, { lang: 'ru', lines: true, pickSeed: seed, start, until: null, frames: FRAMES, stop: (g) => {
      if (!g.patched) {
        const remember = g.text.remember.bind(g.text);
        g.text.remember = (both) => {
          remember(both);
          after.push(typedOut(g.text));
        };
        const open = g.select.open.bind(g.select);
        g.select.open = (items, c) => {
          open(items, c);
          choices.push(items.join(' / '));
        };
        g.patched = true;
      }
      return false;
    } });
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
          if ((n % EVERY === 0 || first) && n < after.length) {
            const where = `${g.current?.stem}:${g.current?.ins.line}`;
            const before = { text: typedOut(g.text), lines: JSON.stringify(g.text.lines), pending: g.text.pending.length };
            g.setLang('ru');
            const ru = typedOut(g.text);
            if (ru !== after[n]) fail(`from ${start}, seed ${seed}, after ${where}: switched to Russian the window holds ${JSON.stringify(ru)}, a run in Russian ${JSON.stringify(after[n])}`);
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
          g.setLang('ru');
          const ru = g.select.items.join(' / ');
          if (c < choices.length && ru !== choices[c]) fail(`from ${start}, seed ${seed}: a choice switched to Russian offers ${JSON.stringify(ru)}, a run in Russian ${JSON.stringify(choices[c])}`);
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
// talbum's prints show over album pictures already unlocked, and a game from the start has none
const UNREACHED = { talbum: 'its text shows over unlocked album pictures only' };
const unswitched = starts.filter((k) => !switchedIn.has(k) && store.script('en', k).instructions.some((i) => i.word === 'print'));
for (const k of unswitched) if (!UNREACHED[k]) fail(`${k}: its text was never switched`);
console.log(`3. Switches mid-scene: ${switches} after a print in ${switchedIn.size} scripts, ${choiceSwitches} at a choice, each to Russian and back; every script with text but ${unswitched.map((k) => `${k} (${UNREACHED[k]})`).join(', ')}`);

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
    const ruWindows = [];
    const ru = record({ lang: 'ru', pickSeed: seed, start, lines: true }, (g) => (ownStageRandom(g), windowsOf(g, ruWindows))).events;
    const enWindows = [];
    const { events } = record({ lang: 'en', pickSeed: seed, start, lines: true }, (g, ev) => {
      ownStageRandom(g);
      windowsOf(g, enWindows);
      if (++frame !== at) return;
      p = ev.filter((e) => e.kind !== 'wait').length;
      strings = g.strings.size;
      const held = [...g.strings].filter(([name, both]) => both.en !== both.ru && g.vars.get(name)?.value === both.en);
      const typing = g.text.pending.length > 0;
      const n = ev.length;
      g.setLang('ru');
      ev.length = n; // the window's text added again by its relayout, not by a line
      for (const [name, both] of held) if (g.vars.get(name)?.value !== both.ru) fail(`from ${start}, seed ${seed}, switched at frame ${at}: ${name} is ${JSON.stringify(g.vars.get(name)?.value)}, not ${JSON.stringify(both.ru)}`);
      const k = enWindows.length - 1;
      if (k >= 0 && enWindows[k] !== null && ruWindows[k] !== undefined) {
        const now = typedOut(g.text);
        if (now !== ruWindows[k]) fail(`from ${start}, seed ${seed}, switched at frame ${at}${typing ? ', while typing' : ''}: the window holds ${JSON.stringify(now)}, the run in Russian all along ${JSON.stringify(ruWindows[k])}`);
        if (!typing && g.text.pending.length) fail(`from ${start}, seed ${seed}, switched at frame ${at}: typed out in English, typing again in Russian`);
        windowsCompared++;
        if (typing) midTyping++;
      }
    });
    if (p === null) continue; // the game ended first
    const x = after_(events, p);
    const y = after_(ru, p);
    const n = Math.min(events.length - x, ru.length - y);
    let k = 0;
    for (; k < n; k++) {
      const e = events[x + k];
      const r = ru[y + k];
      if (e.kind === r.kind && e.stem === r.stem && e.v === r.v) continue;
      fail(`from ${start}, seed ${seed}, switched at frame ${at}: ${k} events on, the run in Russian all along gives ${r.kind} ${JSON.stringify(r.v)} in ${r.stem}, the switched run ${e.kind} ${JSON.stringify(e.v)} in ${e.stem}`);
      break;
    }
    stays++;
    stayEvents += k;
    if (strings) stayStrings++;
  }
}
console.log(`4. Switches that stay: ${stays}; the window as in Russian all along at ${windowsCompared} of them (${midTyping} while text typed), then ${stayEvents} events the same; ${stayStrings} with text variables set before the switch`);
if (!midTyping) fail('no switch that stays came while text typed');
if (!stayStrings) fail('no switch that stays came after a text variable was set');

// ---- 5. a save in one language loaded in the other ----
const memory = () => {
  const m = new Map();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) };
};
const setters = starts.filter((k) => Object.values(lineMap(store, k).ru).some((e) => e.expr) && store.script('en', k).instructions.some(isTextAssign));
let loads = 0;
const loadedIn = new Set();
for (const start of setters) {
  for (const [from, to] of [['en', 'ru'], ['ru', 'en']]) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const storage = memory();
      let saved = null;
      play(store, { lang: from, lines: true, pickSeed: seed, start, until: null, frames: FRAMES, storage, stop: (g) => {
        if (saved || !g.lastSavepoint || ![...g.strings.values()].some((both) => both.en !== both.ru)) return false;
        g.save(0);
        saved = [...g.strings].filter(([name, both]) => g.vars.get(name)?.value === both[from]);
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
          if (v !== both[to]) fail(`${start}, saved in ${from}, loaded in ${to}: ${name} is ${JSON.stringify(v)}, not ${JSON.stringify(both[to])}`);
        }
        return false;
      } });
      for (const kind of ['error', 'missing', 'unhandled']) for (const m of out.reports[kind] || []) fail(`${start}, saved in ${from}, loaded in ${to}: ${kind} ${m}`);
      loads++;
      loadedIn.add(start);
    }
  }
}
console.log(`5. Saves loaded in the other language with text variables set: ${loads}, in ${[...loadedIn].join(' ')} of the ${setters.length} scripts that set them (${setters.join(' ')})`);
if (!loads) fail('no save with text variables set was loaded');

if (failed) {
  console.log(`${failed} failed.`);
  process.exit(1);
}
console.log('All language checks passed.');
