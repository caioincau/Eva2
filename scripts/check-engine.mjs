// npm run check: the engine core's checks, against the figures in docs/engine-spec.md.
//   1. Expressions: the engine reads left to right (with * / % first); every expression in the scripts gives
//      the same truth as C precedence would, except the known typo lines.
//   2. Text layout: replaying every print in file order gives the spec's wrap and scroll counts.
//   3. Motions, frames and fades: the curves, time tables and bmp.overlap lengths the spec works out.
//   4. The slice, played headless: tinit → start → t1100 → t1101 → t1102 with no errors, missing files or
//      commands not done; Esc skips; Load and Album come back to the start panel.
import { createStore } from '../server/store.mjs';
import { evaluate, splitAssignment } from '../public/js/core/expr.js';
import { TextWindow } from '../public/js/core/text-window.js';
import { Motion, S } from '../public/js/core/motion.js';
import { Stage } from '../public/js/core/stage.js';
import { Game } from '../public/js/core/game.js';
import { KEY } from '../public/js/core/panels.js';
import { parseScript } from '../server/script-parser.mjs';
import { play } from './headless-player.mjs';

const store = createStore();
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures++;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- 1. expressions ----
// the two that work as meant; t1105's three are fixed (server/script-fixes.mjs, PLAN Decision 5)
const KNOWN_TYPOS = ['t2104:113', 't3102:1102'];
{
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
  const exprs = new Map();
  for (const { parsed: p } of store.copies.en.scripts.values()) {
    for (const i of p.instructions) {
      let e = null;
      if (i.op === 'command' && (i.word === 'if' || i.word === 'loop') && i.args[0]?.type === 3) e = i.args[0].text;
      else if (i.op === 'assign' && !i.expr.includes('"')) e = splitAssignment(i.expr)?.value;
      if (e == null) continue;
      const k = e.split(';')[0].trim();
      if (!exprs.has(k)) exprs.set(k, `${p.stem}:${i.line}`);
    }
  }
  const differ = [];
  for (const [e, where] of exprs) {
    for (let trial = 0; trial < 200; trial++) {
      const vals = {};
      const val = (n) => (/^\d+$/.test(n) ? +n : (vals[n] ??= [0, 1, 2, 3, 4, 5, 10, -1, Math.floor(rand() * 40)][Math.floor(rand() * 9)]));
      const ours = evaluate(e, val);
      const js = e.replace(/[A-Za-z_][\w.]*(\[[^\]]*\])?|\d+/g, (m) => `val(${JSON.stringify(m)})`);
      let c;
      try {
        c = Number(Function('val', `return (${js});`)(val));
      } catch {
        c = NaN;
      }
      if (Boolean(ours) !== Boolean(c)) {
        differ.push(where);
        break;
      }
    }
  }
  check('expressions: only the typo lines read differently from C', same(differ.sort(), [...KNOWN_TYPOS].sort()),
    `${exprs.size} distinct, differing at ${differ.join(', ') || 'none'}`);
}

// ---- 2. text layout ----
for (const [lang, want] of [['en', { wraps: 63, scrolls: 29 }], ['ru', { wraps: 96, scrolls: 18 }]]) {
  let wraps = 0;
  let scrolls = 0;
  for (const stem of [...store.copies[lang].scripts.keys()].sort()) {
    const w = new TextWindow(lang);
    for (const i of store.script(lang, stem).instructions) {
      if (i.op !== 'command') continue;
      if (i.word === 'text.open' || i.word === 'text.clear') w.clear();
      else if (i.word === 'print') {
        w.add(i.args.map((a) => (a.type === 2 ? a.text : a.type === 1 ? '1' : '1 ')).join(''));
        w.reveal(-1);
      }
    }
    wraps += w.wraps;
    scrolls += w.scrolled;
  }
  check(`text layout ${lang}: wraps and scrolls`, same({ wraps, scrolls }, want), JSON.stringify({ wraps, scrolls }));
}

// ---- 3. motions, frames and fades ----
{
  const env = { random: () => 0.5, report: () => {} };
  const sizes = { a: [100, 100], b: [100, 100], big: [800, 600], wide: [1600, 436] };
  const ticks = (st, n, f) => Array.from({ length: n }, () => { st.tick(); return f(st); });

  let st = new Stage(sizes, env);
  st.init();
  st.load('a');
  st.scroll('a', -10, 0, 0, 0, 100, 2, 0);
  const xs = ticks(st, 102, (s) => s.drawn[0].x);
  check('SetScroll02 -10,0,0,0,100,2: −10 on tick 1, 0 from tick 101', xs[0] === -10 && xs[1] === -9 && xs[100] === 0 && xs[101] === 0);

  st = new Stage(sizes, env);
  st.init();
  st.load('a');
  st.load('b');
  st.setTimeCount([2, 2]);
  check('SetTimeCount 2,2: entry 0 lasts dur + 1 on the first pass', ticks(st, 9, (s) => s.drawn[0].name).join('') === 'aaabbaabb');

  const m = new Motion(7, 0, 0, 0, 4096, 20);
  const es = [];
  for (let t = 0; t < 30; t++) {
    const a = m.A;
    m.tick();
    if (m.finished) m.restart();
    if (m.A !== a) es.push(S(Math.trunc(m.A / 100)));
  }
  check('looping SetJoGeDo, 20 steps: the envelope', same(es.filter((_, i) => i % 4 === 0).slice(0, 6), [4082, 3784, 3113, 2138, 952, -320]));

  const frames = [1, 2, 3, 4, 6, 10, 20].map((speed) => {
    st = new Stage(sizes, env);
    st.bmpOverlap('a', speed);
    let n = 0;
    while (st.bg.fade) {
      st.tick();
      n++;
    }
    return n;
  });
  check('bmp.overlap frames at speeds 1, 2, 3, 4, 6, 10, 20', same(frames, [101, 51, 35, 26, 18, 11, 6]), frames.join(' '));

  st = new Stage(sizes, env);
  st.bmpLoad('big', 0);
  st.tick();
  const pan = st.layers[0].a.motion;
  check('bmp.load of an 800 × 600 picture pans bottom to top on layer 0', st.drawn[0].y === -164 && pan.y0 === -164 && pan.y1 === 0 && pan.type === 6 && pan.steps === 70);
  st = new Stage(sizes, env);
  st.load('a');
  st.tick();
  check('a layer starts hidden: nothing draws before anime.init', st.drawn.length === 0);
}

// ---- after a choice: the next line runs at once, the one after it when the box has closed ----
{
  const src = 'select.ic "a","b"\r\nparam[1]=1\r\nparam[2]=2\r\nend\r\n';
  const parsed = parseScript('tpick', Buffer.from(src, 'latin1'), 'en');
  let now = 0;
  const env = {
    now: () => now, ready: () => true, report: () => {}, measure: (t) => t.length * 13, random: () => 0.5,
    script: (stem) => (stem === 'tpick' ? parsed : store.script('en', stem)),
  };
  const g = new Game({ lang: 'en', catalog: store.catalog('en'), env, settings: { typing: 1 } });
  g.start('tpick');
  const seen = [];
  for (let f = 0; f < 10; f++) {
    const input = { keys: [] };
    if (f === 3) input.keys.push(KEY.down);
    if (f === 4) input.enter = true;
    g.tick(input);
    now += 37;
    const p = g.vars.get('param').value;
    seen.push(`${p[1]}${p[2]}`);
  }
  check('after a pick: the next line at once, the one after it 2 frames later', seen.slice(3, 8).join(' ') === '00 10 10 12 12', seen.join(' '));
}

// ---- 4. the slice ----
{
  const r = play(store, { until: 't1102' });
  const route = r.visited.map((v) => v.stem).join(' → ');
  check('slice: reaches t1102 through the opening', route.startsWith('tinit → start → t1100 → t1101 → t1102'), route);
  check('slice: no errors', !r.reports.error.length, r.reports.error.slice(0, 3).join('; '));
  check('slice: no missing files', !r.reports.missing.length, r.reports.missing.slice(0, 3).join('; '));
  check('slice: every command done', !r.game.unhandled.size, [...r.game.unhandled.keys()].join(', '));
  for (const esc of ['t1100', 't1101']) {
    const s = play(store, { until: 't1102', esc });
    const path = s.visited.map((v) => v.stem);
    check(`slice: Esc in ${esc} skips to t1102`, path.indexOf('t1102') === path.indexOf(esc) + 1 && !s.reports.error.length, path.join(' → '));
  }
  {
    const s = play(store, { until: 't1102', startPick: 1 });
    const path = s.visited.map((v) => v.stem).join(' → ');
    check('slice: Load opens the system panel, and its close box goes back to the start panel', path.startsWith('tinit → start → t1100') && s.systemCloses === 1 && !s.reports.error.length, `${path}; closes ${s.systemCloses}`);
  }
  {
    const s = play(store, { until: 't1102', startPick: 2 });
    const path = s.visited.map((v) => v.stem).join(' → ');
    check('slice: Album opens the album, and its close box goes back to the start panel', path.startsWith('tinit → start → talbum → start → t1100') && s.albumCloses === 1 && !s.reports.error.length, `${path}; closes ${s.albumCloses}`);
  }
}

// ---- 5. a save and its load: the scene comes back to its command bar as it was saved ----
{
  const kept = new Map();
  const storage = { get: (k) => kept.get(k) ?? null, set: (k, v) => kept.set(k, v), remove: (k) => kept.delete(k) };
  const atBar = (g) => g.program?.stem === 't1104' && g.bar.state === 1 && g.wait.state !== 0 && g.program.ins[g.pc - 1]?.ins.word === 'command.select';
  const first = play(store, { until: 'none', stop: atBar, storage, frames: 40000 });
  const g = first.game;
  const before = { stem: g.program.stem, pc: g.pc, stack: g.stack.join(','), vars: JSON.stringify(g.vars.snapshot()) };
  g.save(3);
  const rec = JSON.parse(kept.get('save3') || 'null');
  const sp = rec && g.programOf(rec.stem).ins[rec.at.pc];
  check('save: slot 3 holds the scene\'s last savepoint', sp?.ins.word === 'savepoint' && rec.stem === 't1104', JSON.stringify(rec?.at));
  g.load('t1100'); // somewhere else entirely
  g.vars.setIfPresent('savepoint.flag', 0);
  g.loadSave(3);
  check('load: savepoint.flag is 1 and the script is the saved one', g.vars.get('savepoint.flag').value === 1 && g.program.stem === 't1104');
  g.clearWait();
  g.lineDue = false;
  g.inFrames = false;
  const back = play(store, { until: 'none', stop: atBar, from: first, frames: 20000 });
  const after = { stem: back.game.program.stem, pc: back.game.pc, stack: back.game.stack.join(','), vars: JSON.stringify(back.game.vars.snapshot()) };
  const diff = JSON.parse(before.vars).filter((v, i) => JSON.stringify(v) !== JSON.stringify(JSON.parse(after.vars)[i])).map((v) => v.name);
  check('load: back at the same command bar with the same variables', before.stem === after.stem && before.pc === after.pc && before.stack === after.stack && !diff.length, `${after.stem}:${after.pc} vs ${before.pc}; differ: ${diff.join(', ')}`);
  check('save and load: no errors', !back.reports.error.length, back.reports.error.slice(0, 3).join('; '));
}

console.log(failures ? `${failures} check(s) failed.` : 'All checks passed.');
if (failures) process.exitCode = 1;
