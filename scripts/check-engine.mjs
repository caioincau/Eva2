// npm run check: the engine core's checks, against the figures in docs/engine-spec.md.
//   1. Expressions: the engine reads left to right (with * / % first); every expression in the scripts gives
//      the same truth as C precedence would, except the known typo lines.
//   2. Text layout: replaying every print in file order gives the spec's wrap and scroll counts; Japanese's (the
//      PS2 edition's text on the English scripts, when its files are there) wraps and never scrolls. Spanish's,
//      when its scripts are there, has the counts it had when it was added. Portuguese's, when its maps are
//      there, keeps every print inside the 250-cell ring.
//   3. Motions, frames and fades: the curves, time tables and bmp.overlap lengths the spec works out.
//   4. The slice, played headless: tinit → start → t1100 → t1101 → t1102 with no errors, missing files or
//      commands not done; Esc skips; Load and Album come back to the start panel.
//   5. A save and its load: the scene comes back to its command bar as it was saved.
//   6. Drawing between frames (public/js/smooth.js) leaves the game as it was: the same lines, waits and random
//      draws with it as without; what stood still between two frames is drawn exactly where it stands; and on the
//      routes played, scrolls, fades and slides do glide.
//   7. The timer's start, the panels between one opening and the next, and a save that no longer fits its script.
import { createStore } from '../server/store.mjs';
import { evaluate, splitAssignment } from '../public/js/core/expr.js';
import { TextWindow } from '../public/js/core/text-window.js';
import { cellsOf } from '../public/js/core/charset.js';
import { japaneseLines } from '../server/japanese.mjs';
import { spanishLines } from '../server/spanish.mjs';
import { portugueseLines } from '../server/portuguese.mjs';
import { Motion, S } from '../public/js/core/motion.js';
import { Stage } from '../public/js/core/stage.js';
import { LOOPS } from '../public/js/core/loops.js';
import { SelectBox, marksOf } from '../public/js/core/select.js';
import { Renderer } from '../public/js/render.js';
import { Game } from '../public/js/core/game.js';
import { FRAME_MS, MENU_MS } from '../public/js/core/timing.js';
import { KEY } from '../public/js/core/panels.js';
import { parseScript } from '../server/script-parser.mjs';
import { play } from './headless-player.mjs';
import { capture, Between } from '../public/js/smooth.js';
import { Timer } from '../public/js/core/timer.js';

const store = createStore();
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures++;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- 1. expressions ----
// the two that work as meant; t1105's three are fixed (server/script-fixes.mjs)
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
if (store.japanese()) {
  let wraps = 0;
  let scrolls = 0;
  let longest = 0;
  for (const stem of [...store.copies.en.scripts.keys()].sort()) {
    const { ja } = japaneseLines(store, stem);
    const w = new TextWindow('ja');
    store.script('en', stem).instructions.forEach((i, k) => {
      if (i.op !== 'command') return;
      if (i.word === 'text.open' || i.word === 'text.clear') w.clear();
      else if (i.word === 'print') {
        const text = (ja[k]?.args || i.args).map((a) => (a.type === 2 ? a.text : a.type === 1 ? '1' : '1 ')).join('');
        longest = Math.max(longest, cellsOf(text, 'ja').length);
        w.add(text);
        w.reveal(-1);
      }
    });
    wraps += w.wraps;
    scrolls += w.scrolled;
  }
  check('text layout ja: wraps and scrolls, and the longest print in the 250-cell ring', same({ wraps, scrolls }, { wraps: 1077, scrolls: 0 }) && longest <= 250, JSON.stringify({ wraps, scrolls, longest }));
}
if (store.spanish()) {
  let wraps = 0;
  let scrolls = 0;
  let longest = 0;
  for (const stem of [...store.copies.en.scripts.keys()].sort()) {
    const { es } = spanishLines(store, stem);
    const w = new TextWindow('es');
    store.script('en', stem).instructions.forEach((i, k) => {
      if (i.op !== 'command') return;
      if (i.word === 'text.open' || i.word === 'text.clear') w.clear();
      else if (i.word === 'print') {
        const text = (es[k]?.args || i.args).map((a) => (a.type === 2 ? a.text : a.type === 1 ? '1' : '1 ')).join('');
        longest = Math.max(longest, cellsOf(text, 'es').length);
        w.add(text);
        w.reveal(-1);
      }
    });
    wraps += w.wraps;
    scrolls += w.scrolled;
  }
  check('text layout es: wraps and scrolls, and the longest print in the 250-cell ring', same({ wraps, scrolls }, { wraps: 25, scrolls: 1 }) && longest <= 250, JSON.stringify({ wraps, scrolls, longest }));
}
if (store.portuguese()) {
  let wraps = 0;
  let scrolls = 0;
  let longest = 0;
  for (const stem of [...store.copies.en.scripts.keys()].sort()) {
    const { pt } = portugueseLines(store, stem);
    const w = new TextWindow('pt');
    store.script('en', stem).instructions.forEach((i, k) => {
      if (i.op !== 'command') return;
      if (i.word === 'text.open' || i.word === 'text.clear') w.clear();
      else if (i.word === 'print') {
        const text = (pt[k]?.args || i.args).map((a) => (a.type === 2 ? a.text : a.type === 1 ? '1' : '1 ')).join('');
        longest = Math.max(longest, cellsOf(text, 'pt').length);
        w.add(text);
        w.reveal(-1);
      }
    });
    wraps += w.wraps;
    scrolls += w.scrolled;
  }
  check('text layout pt: the longest print in the 250-cell ring', longest <= 250, JSON.stringify({ wraps, scrolls, longest }));
}

{
  const box = new SelectBox(t => t.length * 20);
  box.open(['short', 'x'.repeat(24)], true);
  const [, tip] = marksOf(box, 1).left;
  check('a long choice moves its marks and hit area together', box.x < 400 && box.x + box.width <= 800
    && box.itemAt(tip, box.y + 70) === 1 && box.itemAt(box.x - 1, box.y + 70) === -1);
  box.relayout(['x'.repeat(60)]);
  check('an oversized choice stays inside the canvas', box.x >= 0 && box.x + box.width <= 800);
  box.relayout(Array(8).fill('x'.repeat(24)));
  check('a wide destination list clears the prompt and keeps its first row visible',
    box.y >= 164 && marksOf(box, 7).y + 11 < 436);
  box.relayout(['short']);
  check('a shorter translation returns to the original anchor', box.x === 400 && box.y === 270);
}

// ---- 3. motions, frames and fades ----
{
  const env = { random: () => 0.5, report: () => {} };
  const sizes = { a: [100, 100], b: [100, 100], big: [800, 600], wide: [1600, 436] };
  const ticks = (st, n, f) => Array.from({ length: n }, () => { st.tick(); return f(st); });

  const pictures = store.catalog('en').pictures.event;
  const reiPan = new Stage(pictures, env);
  reiPan.init();
  reiPan.load('c176');
  reiPan.scroll('a', 0, -443, 0, 0, 300, 3, 0);
  const ys = ticks(reiPan, 301, s => s.drawn[0].y);
  check('c176 covers the previous scene throughout the pan', ys[0] === -433 && ys[300] === 0
    && ys.every(y => y <= 0 && y + pictures.c176[1] >= 436));

  // Record the painted vertical extent, including the train's overscan.
  for (const [name, low, high] of [['c013', -133, -60], ['c171', -489, -450], ['mw002', -3, 3]]) {
    const [width, height] = pictures[name];
    const tops = new Set();
    let covered = true;
    for (const y of [low, low + 0.5, high]) {
      let offset = 0, scale = 1;
      const ctx = {
        save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
        translate(x, dy) { offset = dy; }, scale(x, sy) { scale = sy; },
        drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
          const top = offset + dy * scale;
          tops.add(top);
          covered &&= top <= 0 && top + dh * scale >= 436;
        },
      };
      const renderer = { ctx, pic: (_, n) => n && { width, height }, blit: Renderer.prototype.blit };
      Renderer.prototype.drawScene.call(renderer, { bg: {}, drawn: [{ name, layer: 0, x: 0, y }] });
    }
    check(`${name} moves without exposing a border`, covered && tops.size > 1);
  }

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

  const browser = new Game({ lang: 'en', catalog: store.catalog('en'), env, settings: { separateMenus: true } });
  browser.start('tpick');
  browser.tick();
  const frames = browser.frames;
  browser.menuFrame({ keys: [KEY.down] });
  browser.menuFrame({ keys: [KEY.down] });
  check('60 Hz: two menu ticks move the selection without advancing the story', browser.select.highlight === 1 && browser.frames === frames);
  const phase = browser.select.anim;
  browser.tick();
  check('60 Hz: a story tick does not advance the menu twice', browser.select.anim === phase && browser.frames === frames + 1);
  browser.menuFrame({ enter: true });
  const params = browser.vars.get('param').value;
  check('60 Hz: a pick leaves the next line for the story clock', browser.selectResult === 2 && params[1] === 0);
  browser.tick();
  check('60 Hz: the next story tick runs the pending line once', params[1] === 1 && params[2] === 0);
  const slides = [browser.startPanel, browser.systemPanel, browser.album];
  check('60 Hz: slides retain their duration within half a menu frame', MENU_MS === 1000 / 60 &&
    slides.every((p, i) => Math.abs(p.slide * MENU_MS - [10, 6, 8][i] * FRAME_MS) <= MENU_MS / 2));

  // The port's blink of a pick (core/select.js): the picked row's marks go and come 3 times, 3 frames each way,
  // and the pick is taken then; a cancel and a key in the blink do nothing. Not set, a pick is taken at once (above).
  const blinking = new Game({ lang: 'en', catalog: store.catalog('en'), env, settings: { typing: 1 } });
  blinking.select.blink = 3;
  blinking.start('tpick');
  const marks = [];
  for (let f = 0; f < 26; f++) {
    const input = { keys: [] };
    if (f === 3) input.keys.push(KEY.down);
    if (f === 4) input.enter = true;
    if (f === 8) input.rclick = true;
    if (f === 9) input.keys.push(KEY.down);
    if (f === 12) input.enter = true;
    blinking.tick(input);
    now += 37;
    marks.push(blinking.select.state === 1 ? (blinking.select.marked >= 0 ? 'x' : '.') : '-');
  }
  check('a pick with the blink set: its marks go and come three times, then it is taken', marks.join('') === '-..x...xxx...xxx...xxx----'
    && blinking.selectResult === 1 && blinking.vars.get('param').value[2] === 2, `${marks.join('')}, item ${blinking.selectResult}`);
  const switches = [browser.bar.row.switches[0], browser.systemPanel.row.switches[1], browser.album.switches[0]];
  check('60 Hz: all fourteen lift pictures are present', switches.every(s => s.frames.length === 14 && s.frames.every(name => s.sizes[name])));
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

// ---- 6. drawing between frames ----
{
  const stage = new Stage(store.catalog('en').pictures.event, {});
  const game = { stage, separateMenus: true };
  stage.init();
  for (const [i, name] of ['c011', 'c011r2', 'c011r1'].entries()) {
    stage.currentIndex = i;
    stage.load(name);
    stage.scrollEdge(1, 10, 2, 1);
  }
  for (let i = 0; i < 11; i++) stage.tick();
  const before = capture(game);
  stage.tick();
  check('all three speed-line layers advance together through the restart', stage.drawn.length === 3
    && stage.drawn.every(d => d.loop.by[0] === 1126 && new Between(before, 0.5).layer(d)[0] === -1075));

  // At the same restart, ?smooth=0 must draw the source art at the script's offsets.
  const source = { width: 1824, height: 436 };
  const joined = { width: 1926, height: 436 };
  const draws = [];
  const renderer = {
    ctx: { save() {}, restore() {}, beginPath() {}, rect() {}, clip() {} },
    pic: (_, name) => name && source,
    panorama: () => joined,
    blit: (_, d, sx, sy, sw, sh, x, y, img) => draws.push([img === source, x]),
  };
  Renderer.prototype.drawScene.call(renderer, stage, new Between(before, 0.5));
  Renderer.prototype.drawScene.call(renderer, stage, null);
  check('only smoothed loops use the joined panorama', draws.length === 6
    && draws.slice(0, 3).every(([raw, x]) => !raw && x === -1075)
    && draws.slice(3).every(([raw, x]) => raw && x === -1024));
}
{
  // The looping scrolls as the scripts set them, one for each picture that carries on (public/js/core/loops.js).
  const pictures = store.catalog('en').pictures.event;
  const scrolls = [
    ['light9', -1600, 0, 0, 0, 100], ['light9s', 0, 0, -1600, 0, 20], ['light10', 0, 0, -1600, 0, 500],
    ['c041bg1', 0, 0, -275, -62, 4], ['c076bg', 0, -436, 0, 0, 200], ['c148bg1', -1400, 0, 0, 0, 700],
    ['c148h1', -544, 0, 0, 0, 1400, 162], ['c161bb1', 0, -740, 0, 0, 20], ['c189e1', 0, 0, 0, -500, 30],
    ['c212h', -841, 0, 0, 0, 130], ['c212k', -970, 0, 0, 0, 280], ['c002', -1511, 0, 0, 0, 20],
    ['c011', -1024, 0, 0, 0, 10], ['c011r1', -1024, 0, 0, 0, 10], ['c011r2', -1024, 0, 0, 0, 10],
    ['mw001bg', 0, 0, -1200, 0, 800], ['mn006bg', 0, 0, -640, 0, 800, -320],
  ];
  check('loops: every picture that carries on is checked', same(scrolls.map(([n]) => n).sort(), Object.keys(LOOPS).sort()));
  const wrong = [];
  let seams = 0;
  for (const [name, x0, y0, x1, y1, steps, left = 0] of scrolls) {
    const how = LOOPS[name];
    if (how.every) { // the picture does repeat that far on
      const { width, height, rgba } = store.picture('en', 'event', name);
      const [ax, ay] = how.every;
      let sum = 0;
      let n = 0;
      for (let y = 0; y + ay < height; y += 5) {
        for (let x = 0; x + ax < width; x += 5, n++) {
          const [i, j] = [(y * width + x) * 4, ((y + ay) * width + x + ax) * 4];
          sum += Math.max(...[0, 1, 2].map((c) => Math.abs(rgba[i + c] - rgba[j + c])));
        }
      }
      if (sum / n > 3) wrong.push(`${name} differs by ${(sum / n).toFixed(1)} a lap on`);
    }
    const stage = new Stage(pictures, { random: () => 0.5, report: () => {} });
    const game = { stage, separateMenus: true };
    stage.init();
    stage.load(name);
    stage.current.x = left;
    stage.scroll('a', x0, y0, x1, y1, steps, 2, 1);
    const i = Math.abs(x1 - x0) >= Math.abs(y1 - y0) ? 0 : 1;
    const pace = [x1 - x0, y1 - y0][i] / steps / 4; // a quarter of a tick's way
    // the part of the screen the original covers all through the scroll
    const [lo, hi] = [[x0, x1], [y0, y1]][i].sort((a, b) => a - b).map((v) => v + (i ? 0 : left));
    const from = Math.max(0, hi);
    const to = Math.min([800, 436][i], lo + pictures[name][i]);
    let was = null;
    let weight = 1;
    for (let k = 0; k < 2 * steps + 5; k++) {
      const before = capture(game);
      stage.tick();
      const [d] = stage.drawn;
      for (const t of [0, 0.25, 0.5, 0.75]) {
        const between = new Between(before, t);
        const at = between.layer(d)[i];
        const lap = d.loop.by[i];
        if (k && k + t > 1) { // the first tick shows where it starts
          // on from the last draw, or from the same view a lap away: at most a fifth slower (five ticks for four
          // steps, c041bg1), or on its restart two fifths faster (the art of c189e1 repeats 1.4 steps on)
          const step = [at - was, at - was + lap, at - was - lap].sort((a, b) => Math.abs(a - pace) - Math.abs(b - pace))[0];
          if (step / pace < 0.79 || step / pace > 1.45) wrong.push(`${name} tick ${k} + ${t}: ${step.toFixed(2)} for ${pace.toFixed(2)}`);
          if (Math.abs(at - was) > Math.abs(lap) / 2) seams++;
        }
        if (at > from + 0.001 || at + d.loop.size[i] < to - 0.001) wrong.push(`${name} tick ${k} + ${t}: off its picture at ${at.toFixed(2)}`);
        const w = between.oldLap(d);
        const into = k % (steps + 1); // ticks into this lap
        if (how.dissolve && k > steps && into < how.dissolve) {
          const starts = into === 0 && t === 0;
          if (starts ? w !== 1 : w >= weight) wrong.push(`${name} tick ${k} + ${t}: the lap before at ${w}`);
          weight = w;
        } else if (w) wrong.push(`${name} tick ${k} + ${t}: the lap before shows`);
        was = at;
      }
      // a pause or a skip, with no frame to glide from, leaves it where the glide ends, to the game's whole pixel
      const [ends, rests] = [new Between(before, 1), new Between(null, 1)];
      const off = Math.abs(ends.layer(d)[i] - rests.layer(d)[i]);
      if (Math.min(off, Math.abs(off - Math.abs(d.loop.by[i]))) >= 1 || ends.oldLap(d) !== rests.oldLap(d)) wrong.push(`${name} tick ${k}: ${off.toFixed(2)} off when paused`);
    }
  }
  check('loops: each glides at its own pace through its restarts, and stays on its picture', !wrong.length && seams >= scrolls.length, wrong.slice(0, 4).join('; ') || `${seams} restarts`);

  // one slot's restart leaves the other's glide alone (t2102's run: a pan, and a bounce that starts again every 5 ticks)
  const stage = new Stage(pictures, { random: () => 0.5, report: () => {} });
  const game = { stage, separateMenus: true };
  stage.init();
  stage.load('c073a1');
  stage.scroll('a', 54, 0, -310, 0, 30, 2, 0);
  stage.scroll('b', 0, 0, 0, 15, 4, 2, 1);
  const pans = [];
  for (let k = 0; k < 20; k++) {
    const before = capture(game);
    stage.tick();
    if (k) pans.push(new Between(before, 1).layer(stage.drawn[0])[0] - new Between(before, 0).layer(stage.drawn[0])[0]);
  }
  check('loops: a bounce that starts again leaves the pan it rides on gliding', pans.every((v) => Math.abs(v - -12.13) < 0.01), pans.map((v) => v.toFixed(2)).slice(0, 6).join(' '));
}
{
  // Exercise the actual script commands, including each monorail variant and the album replay.
  const scenes = [];
  for (const { parsed } of store.copies.en.scripts.values()) {
    for (const label of Object.keys(parsed.labels)) {
      if (/^monorail\d+$/.test(label) || label === 'c002') scenes.push([parsed.stem, label]);
    }
  }
  for (const [stem, label] of scenes) {
    let now = 0;
    const env = {
      now: () => now, ready: () => true, report: () => {}, measure: t => t.length * 13,
      script: s => store.script('en', s), random: () => 0.5,
    };
    const g = new Game({ lang: 'en', catalog: store.catalog('en'), env });
    g.start(stem);
    // The second train in t1402 returns immediately. Its caller holds the shot during dialogue.
    if (label === 'monorail02') g.pc = g.program.ins.findIndex(e => e.ins.word === 'call' && e.ins.args[0].text === 'DensyaNori01Sengokuhara');
    g.call(label);
    const road = label === 'c002';
    const ticks = road ? 43 : 9;
    let seen = 0;
    let moving = false;
    let correct = true;
    for (let i = 0; i < 60; i++) {
      const prev = capture(g);
      g.tick();
      now += FRAME_MS;
      const d = g.stage.drawn.find(e => road ? e.name === 'c002' : /^mw001[ns]?$/.test(e.name));
      if (!d) continue;
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const draw = new Between(prev, t);
        const [x] = draw.layer(d);
        if (road) {
          if (seen && seen % 21 === 0) {
            moving = true;
            correct &&= x === -1587 + 76 * t && !draw.still(g);
          }
        } else {
          correct &&= x === -800 * (seen % 4);
          const sky = g.stage.drawn.find(e => e.layer === 2);
          if (sky && draw.layer(sky)[0] !== sky.x) moving = true;
        }
      }
      if (++seen === ticks) break;
    }
    check(`${stem} ${label}: ${road ? 'trees advance through both loop boundaries' : 'whole train frames over a gliding background'}`,
      correct && moving && seen === ticks, `${seen} ticks`);
  }
}
{
  /** A play's record: every text, choice and wait, and the frame, line and random state it ends on. */
  const run = (opts, smooth) => {
    const seen = [];
    const glides = { layers: 0, fades: 0, panels: 0, events: 0 };
    let still = 0;
    let moved = 0;
    let before = null;
    const out = play(store, { ...opts, until: null, stop: (g) => {
      if (!g.recording) {
        g.recording = true;
        const add = g.text.add.bind(g.text);
        g.text.add = (t) => (seen.push(`text ${t}`), add(t));
        const open = g.select.open.bind(g.select);
        g.select.open = (...a) => (seen.push(`choice ${a[0]}`), open(...a));
      }
      if (smooth) {
        const now = capture(g); // what the draw on this frame stands on, as the page reads it
        for (const t of [0.25, 0.5, 0.75]) {
          const b = before && new Between(before, t);
          const same = new Between(now, t); // read twice with no frame between: nothing may move
          for (const d of g.stage.drawn) {
            const [x, y] = same.layer(d);
            // a loop that carries on may stand a lap from the game's own place, or a little off it: as still as the rest
            const [rx, ry] = d.loop ? new Between(now, 1).layer(d) : [d.x, d.y];
            if (x !== rx || y !== ry) moved++;
            else still++;
            if (b) {
              const p = b.before.layers.get(d.layer);
              const [bx, by] = b.layer(d);
              if (bx !== d.x || by !== d.y) glides.layers++;
              else if (p && d.slots.some((s) => p.slots.some((q) => q.run === s.run && (q.at[0] !== s.at[0] || q.at[1] !== s.at[1])))) moved++;
            }
          }
          if (g.stage.bg.fade && same.fadeWeight(g.stage.bg) !== g.stage.bg.fade.w) moved++;
          if (b && b.fadeWeight(g.stage.bg) !== (g.stage.bg.fade?.w ?? null)) glides.fades++;
          [g.startPanel, g.systemPanel, g.album].forEach((p, k) => {
            if (same.panelY(p, k) !== p.y) moved++;
            if (b && b.panelY(p, k) !== p.y) glides.panels++;
          });
          for (const k of [0, 1]) {
            const d = g.stage.events[k + 2].drawn();
            if (JSON.stringify(same.event(d, k)) !== JSON.stringify(d)) moved++;
            if (b && JSON.stringify(b.event(d, k)) !== JSON.stringify(d)) glides.events++;
          }
        }
        before = now;
      }
      return false;
    } });
    const g = out.game;
    return { record: `${seen.join('\n')}\n${g.program?.stem}:${g.pc} frame ${g.frames} random ${out.clock.seed}`, glides, still, moved, frames: g.frames };
  };
  const routes = [
    { label: 'tinit to t1102', opts: { frames: 9000 } },
    { label: 't1502, picks at random', opts: { start: 't1502', pickSeed: 3, frames: 9000 } },
    { label: 't1104, picks at random', opts: { start: 't1104', pickSeed: 5, frames: 9000 } },
  ];
  const total = { layers: 0, fades: 0, panels: 0, events: 0 };
  for (const { label, opts } of routes) {
    const plain = run(opts, false);
    const smooth = run(opts, true);
    check(`between frames: ${label}, the same lines, waits and random draws (${smooth.frames} frames)`, plain.record === smooth.record);
    check(`between frames: ${label}, what stood still drawn where it stands (${smooth.still} draws)`, smooth.moved === 0, `${smooth.moved} moved`);
    for (const k of Object.keys(total)) total[k] += smooth.glides[k];
  }
  check('between frames: scrolls, fades and slides glide on the routes played', total.layers > 0 && total.fades > 0 && total.panels > 0,
    `layer draws ${total.layers}, background fades ${total.fades}, panels ${total.panels}, photo windows ${total.events}`);

  // the photo windows, which the routes above don't open: halfway between two frames, each value is halfway
  const st = new Stage({ a: [100, 100], b: [100, 100], wide: [1600, 1200] }, { random: () => 0.5, report: () => {} });
  const shown = { stage: st, startPanel: { y: 0 }, systemPanel: { y: 0 }, album: { y: 0 } };
  const [ev2, ev3] = [st.events[2], st.events[3]];
  ev2.load('wide');
  ev2.open();
  ev2.scroll(0, 50, 2);
  ev2.colourFade(0xffffff, true);
  ev3.load('a');
  ev3.open();
  ev3.overlap('b');
  const half = (a, b) => (a + b) / 2;
  const n = { scroll: 0, colour: 0, overlap: 0, end: 0, wrong: 0 };
  let before = capture(shown);
  for (let k = 0; k < 60; k++) {
    st.tick();
    const between = new Between(before, 0.5);
    const [b2, b3] = before.events;
    const [d2, d3] = [ev2.drawn(), ev3.drawn()];
    const [e2, e3] = [between.event(d2, 0), between.event(d3, 1)];
    if (e2.offset[0] !== d2.offset[0]) e2.offset[0] === half(b2.offset[0], d2.offset[0]) ? n.scroll++ : n.wrong++;
    if (e2.colour && e2.colour.p !== d2.colour.p) e2.colour.p === half(b2.colour.p, d2.colour.p) ? n.colour++ : n.wrong++;
    if (d3.fade !== null && b3.fade === d3.fade) e3.w === half(b3.w, d3.w) ? n.overlap++ : n.wrong++;
    if (d3.fadeEnded !== null) e3.picture === 'a' && e3.next === 'b' && e3.w === half(b3.w, 0) ? n.end++ : n.wrong++;
    before = capture(shown);
  }
  check('between frames: a photo window\'s scroll, colour fade and overlap glide, and the overlap glides out', n.scroll > 0 && n.colour > 0 && n.overlap > 0 && n.end === 1 && !n.wrong,
    `scroll ${n.scroll}, colour ${n.colour}, overlap ${n.overlap}, end ${n.end}, wrong ${n.wrong}`);
}

// ---- 7. the timer's start, the panels between openings, a save that no longer fits ----
{
  let clock = 0;
  const t = new Timer(() => clock);
  t.wait(300);
  clock = 60000;
  t.start();
  t.delta(50); // as at t2202:131: half a second from the start, not from a target an hour old
  const held = !t.reached();
  clock += 500;
  check('timer: timer.start puts the target at 0, so the timer.delta after it waits its own time', t.target === 50 && held && t.reached(), `target ${t.target}`);

  const kept = new Map();
  const storage = { get: (k) => kept.get(k) ?? null, set: (k, v) => kept.set(k, v), remove: (k) => kept.delete(k) };
  const atBar = (g) => g.program?.stem === 't1104' && g.bar.state === 1 && g.wait.state !== 0 && g.program.ins[g.pc - 1]?.ins.word === 'command.select';
  const { game: g, reports } = play(store, { until: 'none', stop: atBar, storage, frames: 40000 });
  // a press begun as the bar closed never finishes: its switch is not lit at the next opening, nor after a load
  const bar = g.bar;
  const light = () => {
    bar.press = { index: 0, left: 3 };
    bar.row.switches[0].lit = true;
  };
  light();
  bar.shut();
  const afterShut = bar.row.switches[0].lit;
  light();
  bar.open();
  check('panels: no switch stays lit from one opening to the next', !afterShut && !bar.row.switches[0].lit && bar.press === null);
  bar.openNow();

  // the system panel takes a pick only while it is open: not as it slides in, not as it slides out
  const sys = g.systemPanel;
  sys.start(g.saves.used, true, 1);
  const sliding = sys.input({ rclick: true });
  sys.openNow(g.saves.used);
  sys.row.highlight = 26; // the sound knob
  sys.close();
  const closing = sys.input({ click: true }) || sys.input({ rclick: true });
  check('system panel: no pick and no knob turned while it slides', !sliding && !closing && sys.knobs[0] === true && sys.state === 3, `state ${sys.state}, knobs ${sys.knobs}`);
  sys.openNow(g.saves.used);
  check('system panel: right click is the close box while it is open', sys.input({ rclick: true }) === true && sys.command[0] === 5);
  sys.shut();

  // a save whose savepoint line the script no longer has: reported, and the panel back for another pick
  g.save(3);
  const rec = JSON.parse(kept.get('save3'));
  kept.set('save3', JSON.stringify({ ...rec, at: { pc: 99999, line: 99999, word: 'savepoint' } }));
  const errors = reports.error.length;
  const at = `${g.program.stem}:${g.pc}`;
  g.loadSave(3);
  check('a save that no longer fits: reported, the game where it was, the system panel back', reports.error.length === errors + 1 && `${g.program.stem}:${g.pc}` === at && sys.state === 2 && !sys.held,
    `${reports.error.at(-1)}; panel state ${sys.state}`);
  // with the port's checkpoints: back at the last one (here the scene's savepoint), as a load of it, the panels shut
  sys.shut();
  g.extras = true;
  g.mark(false);
  const sp = g.checkpoint && g.placeIn(g.program, g.checkpoint.at);
  g.vars.setIfPresent('savepoint.flag', 0);
  g.load('t1100'); // as tsystem leaves it: somewhere to come back from
  g.loadSave(3);
  check('a save that no longer fits, with checkpoints: the game back at its last savepoint, no panel up, no wait pending',
    sp !== null && g.program.stem === 't1104' && g.pc === sp && g.jumped === false && g.vars.get('savepoint.flag').value === 1 && sys.state === 0 && g.bar.state === 0 && g.wait.state === 0 && reports.error.length === errors + 2,
    `${g.program.stem}:${g.pc}, savepoint at ${sp}`);

  // a damaged save (what the browser keeps gone bad, a save file edited by hand): an empty slot, refused where a
  // record is put back from outside the scripts, and nothing thrown half way through
  const spoiled = [{ ...rec, stack: undefined }, { ...rec, vars: 'x' }, { ...rec, levels: [[1]] }, { ...rec, levels: 3 }, { ...rec, at: null }, { ...rec, at: { pc: '0' } }, { ...rec, stem: 7 }, { ...rec, strings: [['a']] }, { ...rec, stack: [null] }];
  const place = `${g.program.stem}:${g.pc}`;
  let threw = '';
  const taken = spoiled.map((d) => {
    kept.set('save5', JSON.stringify(d));
    g.saves.rescan();
    try {
      g.loadSave(5);
      return g.saves.used[5] || g.resume(d) || g.fits(d);
    } catch (err) {
      threw = err.message;
      return true;
    }
  });
  kept.set('save5', JSON.stringify(rec));
  g.saves.rescan();
  check('a damaged save: an empty slot, not put back, nothing thrown, the game where it was', !threw && taken.every((t) => t === false) && `${g.program.stem}:${g.pc}` === place && g.saves.used[5] === true,
    `${threw || taken.join(' ')}; a whole one in the slot: ${g.saves.used[5]}`);
  // a variable that is not what its kind says: no name, a value of another kind, an array with something else
  // than numbers in it, a text variable's other language that is no text. Each threw later, when the script read it
  const withVar = (v) => ({ ...rec, vars: [...rec.vars, v] });
  const odd = [withVar({}), withVar({ name: 'param', kind: 'array', value: null }), withVar({ name: 'str1', kind: 'string', value: 123 }),
    withVar({ name: 'c1', kind: 'number', value: '5' }), withVar({ name: 'c1', kind: 'number', value: null }), withVar({ name: 'flags', kind: 'array', value: [1, 'x'] }),
    withVar({ name: 7, kind: 'number', value: 1 }), withVar({ name: 'c1', kind: 'colour', value: 1 }), { ...rec, strings: [['str1', { en: 5 }]] }, { ...rec, strings: [[3, { en: 'a' }]] }, { ...rec, strings: [['str1', { ru: 'x' }]] }, { ...rec, strings: [['str1', {}]] }];
  let oddThrew = '';
  const oddTaken = odd.map((d) => {
    kept.set('save5', JSON.stringify(d));
    g.saves.rescan();
    try {
      g.loadSave(5);
      return g.saves.used[5] || g.resume(d) || g.fits(d);
    } catch (err) {
      oddThrew = err.message;
      return true;
    }
  });
  // and a save as the game writes it is a save still: every kind of variable in it, and one from before Japanese
  const whole = JSON.parse(JSON.stringify(rec));
  const kinds = new Set(whole.vars.map((v) => v.kind));
  const older = { ...whole, strings: [['str1', { en: 'a', ru: 'б' }]] };
  kept.set('save5', JSON.stringify(rec));
  g.saves.rescan();
  check('a save with a variable that is not what its kind says: an empty slot, not put back, nothing thrown', !oddThrew && oddTaken.every((t) => t === false) && `${g.program.stem}:${g.pc}` === place,
    oddThrew || oddTaken.join(' '));
  check('a save as the game writes it is well formed, with each kind of variable, and so is one from before Japanese', g.fits(whole) && g.fits(older) && kinds.size === 3 && g.saves.used[5] === true,
    `${g.fits(whole)} ${g.fits(older)} ${[...kinds]}`);
}

// ---- 8. `&&` and `||` skip their right side when the left decides it (docs/engine-spec.md, Expressions) ----
{
  const said = [];
  const asked = [];
  const val = (n) => {
    if (/^\d+$/.test(n)) return +n;
    asked.push(n);
    return { x: 0, y: 7, z: 1 }[n] ?? 0;
  };
  const ev = (e) => {
    asked.length = 0;
    return evaluate(e, val, (s) => said.push(s));
  };
  const guarded = ev('(x!=0)&&(y%x)');
  check('&& with 0 on its left: 0, its right side neither looked up nor reported', guarded === 0 && said.length === 0 && !asked.includes('y'), `${guarded}, reports ${said.length}, asked ${asked.join(' ')}`);
  const either = ev('z||y%x');
  check('|| with 1 on its left: 1, its right side neither looked up nor reported', either === 1 && said.length === 0 && !asked.includes('y'), `${either}, reports ${said.length}, asked ${asked.join(' ')}`);
  const on = [ev('x&&y+5'), ev('z||x==0'), ev('x&&(y+(z*3))-2'), ev('z&&y'), ev('x||y')];
  check('one operand or bracket is skipped, and the running value goes on', same(on, [5, 0, -2, 1, 1]), on.join(' '));
  const reached = ev('z&&(y%x)');
  check('a % by 0 that is reached is still reported', reached === 1 && said.length === 1, `${reached}, reports ${said.length}`);
}

// ---- the main menu's music, the port's: begun as the menu opens, kept under Load's panel, gone with a pick ----
{
  let now = 0;
  const told = [];
  const audio = new Proxy({}, { get: (_, word) => (n, name, loop, how) => told.push([word, n, name, loop, how?.fadeIn].filter((x) => x !== undefined).join(' ')) });
  const kept = new Map();
  const storage = { get: (k) => kept.get(k) ?? null, set: (k, v) => kept.set(k, v), remove: (k) => kept.delete(k) };
  const env = { now: () => now, ready: () => true, report: () => {}, measure: (t) => t.length * 13, random: () => 0.5, script: (stem) => store.script('en', stem), audio, storage };
  const run = (g, frames, input = () => ({})) => {
    for (let f = 0; f < frames; f++) {
      g.tick({ keys: [], ...input(f) });
      now += 37;
    }
  };
  const heard = () => told.filter((t) => /^(play|fadeOut|stop) 4/.test(t));
  const silent = new Game({ lang: 'en', catalog: store.catalog('en'), env, settings: { typing: 1 } });
  silent.start('start');
  run(silent, 30);
  check('the menu without a track named is silent, as the game has it', silent.startPanel.state === 1 && heard().length === 0, heard().join(', '));
  told.length = 0;
  const g = new Game({ lang: 'en', catalog: store.catalog('en'), env, settings: { typing: 1, menuMusic: 'm107' } });
  g.start('start');
  run(g, 30);
  check('the menu opens with its track, looped and faded in at 400', g.startPanel.state === 1 && same(heard(), ['play 4 m107 true true']) && g.sound.ch(4).volume === 400
    && told.indexOf('fadeIn 4') >= 0 && told.indexOf('fadeIn 4') < told.indexOf('play 4 m107 true true'), told.join(', '));
  g.playMenuMusic();
  check('and it is not begun again while it plays', heard().length === 1);
  g.playMenuMusic(true);
  check('but for when its file has only now come in', heard().length === 2);
  // Load: the second switch. Its panel comes beside the menu and is closed again
  told.length = 0;
  const until = (done, input = () => ({})) => {
    for (let f = 0; f < 400 && !done(); f++) run(g, 1, () => input(f));
    run(g, 5);
  };
  until(() => g.systemPanel.state === 1, (f) => (f === 0 || f === 1 ? { keys: [KEY.down] } : f === 2 ? { enter: true } : {}));
  const underPanel = { number: g.startPanel.number, panel: g.systemPanel.state, heard: heard().join(', '), on: g.sound.musicOn };
  until(() => g.systemPanel.state === 0 && g.startPanel.state === 1, (f) => (f === 0 ? { rclick: true } : {}));
  check('Load keeps it, and the menu come back does not begin it again', underPanel.number === 2 && underPanel.panel === 1 && underPanel.on && g.startPanel.state === 1 && g.systemPanel.state === 0 && heard().length === 0,
    `${JSON.stringify(underPanel)}; then menu ${g.startPanel.state}, panel ${g.systemPanel.state}, heard ${heard().join(', ') || 'nothing'}`);
  // Start: the first switch. The track fades out as the menu closes, and the first scene plays its own
  told.length = 0;
  until(() => g.startPanel.state !== 1, (f) => (f === 0 ? { keys: [KEY.up] } : f === 1 ? { enter: true } : {}));
  const picked = g.startPanel.number;
  until(() => /^t11/.test(g.program.stem) && heard().length > 1);
  check('Start fades it out with the menu, and the scene\'s own music follows', picked === 1 && heard()[0] === 'fadeOut 4' && /^play 4 m109/i.test(heard()[1] || ''), `picked ${picked}; ${heard().join(', ')}`);
  // A save with no music named, taken while a fade-out is still under way (the wait on black cut short by a right
  // click): its load clears the fade, and what was fading would play on at full, the menu's track into the scene.
  told.length = 0;
  g.saves.write(0, g.recordOf({ stem: 't1101', pc: 0, depth: 0, levels: g.sound.levels() }, ''));
  g.sound.fadeOut(4);
  g.loadSave(0);
  check('a save with no music, loaded in a fade-out, stops what was fading', same(heard(), ['fadeOut 4', 'stop 4']) && !g.sound.musicOn && g.program.stem === 't1101', heard().join(', '));
}

// The system panel can be open while another tab deletes a save or a file brings in new ones.
{
  let now = 0;
  const kept = new Map();
  const storage = { get: k => kept.get(k) ?? null, set: (k, v) => kept.set(k, v), remove: k => kept.delete(k) };
  const errors = [];
  const env = { now: () => now, storage, script: s => store.script('en', s), ready: () => true, report: (_, msg) => errors.push(msg) };
  const options = { lang: 'en', env, catalog: store.catalog('en'), settings: { extras: true, separateMenus: true } };
  const broken = new Game({ ...options, env: { ...env, script: () => null } });
  broken.start('start');
  check('missing start script stops without trying to checkpoint', broken.ended && !broken.checkpoint && errors.length === 1);
  const g = new Game(options);
  const tick = (input = {}) => {
    now += FRAME_MS;
    g.menuFrame(input);
    g.menuFrame();
    g.tick(input);
  };
  const until = (done) => {
    for (let i = 0; i < 400 && !done(); i++) tick();
  };
  const sys = g.systemPanel;
  const chooseLoad = { keys: [KEY.down, KEY.down], enter: true };
  g.start('start');
  until(() => g.startPanel.state === 1);
  tick(chooseLoad);
  until(() => sys.state === 1 && !sys.held);
  const at = g.programOf('t1104').ins.findIndex(e => e.ins.word === 'savepoint');
  const record = g.recordOf({ stem: 't1104', pc: at, depth: 0, levels: g.sound.levels() }, '');
  kept.set('save0', JSON.stringify({ version: 1, ...record }));
  g.refreshSlots();
  check('an import updates an open Load panel', sys.state === 1 && sys.enabled(9) && sys.lamps[0]);
  tick(chooseLoad);
  until(() => g.select.state === 1);
  kept.delete('save0');
  tick({ keys: [KEY.down], enter: true });
  until(() => g.wait.click);
  tick({ click: true });
  until(() => g.startPanel.state === 1);
  check('slot deleted during Load returns to the menu instead of repeating the confirmation',
    g.startPanel.state === 1 && !g.select.state && !sys.lamps[0] && errors.at(-1).includes('no longer available'));
}

console.log(failures ? `${failures} check(s) failed.` : 'All checks passed.');
if (failures) process.exitCode = 1;
