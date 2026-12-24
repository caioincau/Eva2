// The hint: picks that take the story on from where the game stands. A second game with no screen or sound is put
// where the real one is and run ahead, trying the command bar's Look, Talk and Move and each item of the choices
// they open, until a line that loads the next script is reached. It reads the real game and changes nothing in it.
// No browser code here: the check (scripts/check-hints.mjs) runs it in Node.
//
// A place the search stops at is a pick: the command bar waiting (the line before is `command.select`) or a choice
// box open (the line before is `select` or `select.ic`). Between picks every wait is cut short, as the original's
// skip cuts them. A script that loads a game over (t99xx) is not the story going on.
//
// The fewest picks are found breadth first: every pick tried from every place, two places being the same when the
// script stands at the same line with the same variables. Each Talk also counts up (the lines change with the count),
// which would make every place new, so the variables a line adds to (x = x + 1) are left out of the comparison.
//
// A scene's way on is often "talk to these seven people, wherever they are", and that search can run long. So a
// rougher way is found first, in a few milliseconds, and given if the fewest picks are not found in time: a leg at
// a time, the fewest picks to the nearest place where a variable the script's branches read takes a value it has not
// had yet (a flag set), or where the next script loads; then on from there. When no flag is left to find it looks
// again with the counters counted, so a line that needs a second or third Talk is found too. Either way is one that
// was run, pick by pick.
import { Game, FRAME_MS } from './core/game.js';

const PICK_WORDS = new Set(['select', 'select.ic']);
const TRANSFERS = new Set(['goto', 'return', 'load', 'call', 'select.goto', 'select.call', 'end', 'stop']);
const QUIET = new Set(['print', 'text', 'wait', 'userwait', 'timer', 'voice', 'music', 'se', 'se2', 'sound', 'bmp', 'anime', 'face', 'event2', 'event3']);
const VERBS = 3; // Look, Talk, Move: System and End are not the story's
const RUN_TICKS = 6000; // from one pick to the next
const MAX_PLACES = 4000; // in one leg
const MAX_LEGS = 120;
const MAX_FEWEST = 400000; // places in the search for the fewest picks, which the time allowed ends sooner
const SLICE_MS = 10;
const DEFAULT_CAP = 3; // a counter no branch compares with a number: its first values still count as new
const isOver = (stem) => /^t99/i.test(stem);

/** A game with no screen, sound or storage, on its own clock, that stops before any `load` line. */
function shadowOf(real, script) {
  const clock = { now: 0 };
  const hit = { load: null };
  const env = {
    now: () => clock.now,
    report: () => {},
    random: () => 0.5,
    storage: { get: () => null, set() {}, remove() {} },
    ready: (needs) => needs.every((n) => n.kind !== 'script' || !!script(n.name)),
    script,
    measure: (t) => t.length * 13,
    beforeLine: (e, g) => {
      if (e.ins.op !== 'command' || e.ins.word !== 'load') return true;
      hit.load = g.str(e, 1);
      return false;
    },
  };
  const game = new Game({ lang: real.lang, catalog: real.catalog, env, settings: { typing: 0 } });
  // what only shows, sounds or waits does nothing here: no line reads it back, and a scene's lines then run from one
  // pick to the next in a frame or two
  for (const word of game.handlers.keys()) if (QUIET.has(word.split('.')[0])) game.handlers.set(word, () => {});
  const realSelect = { select: game.handlers.get('select'), 'select.ic': game.handlers.get('select.ic') };
  // during the search, choices only need their item count; the four languages' labels are read once for the winning path
  const fastSelect = (e) => {
    game.select.open(Array(e.ins.args.length).fill(''), e.ins.word === 'select.ic');
    game.setWait(null, 1);
  };
  game.handlers.set('select', fastSelect);
  game.handlers.set('select.ic', fastSelect);
  return { game, clock, hit, realSelect };
}

const wordBefore = (game) => game.program?.ins[game.pc - 1]?.ins.word;

/** What the game waits on: 'bar', 'select', or null. */
function pickOf(game) {
  if (!game.inFrames) return null;
  if (game.select.state === 1 && PICK_WORDS.has(wordBefore(game))) return 'select';
  if (game.bar.state === 1 && !game.bar.press && game.select.state === 0 && wordBefore(game) === 'command.select') return 'bar';
  return null;
}

/**
 * The bar up before its `command.select` has run, in a wait left over from before it opened (docs/engine-spec.md,
 * Command Bar, A pick doesn't wait for `command.select`).
 */
export function staleBar(game) {
  return game.inFrames && game.bar.state === 1 && !game.bar.press && game.select.state === 0 && game.program?.ins[game.pc]?.ins.word === 'command.select';
}

/** A place to come back to: the fork state with the pick's own line to run again, which opens it as it was. */
function placeOf(game) {
  const s = game.forkState();
  return { ...s, pc: s.pc - 1 };
}

/** Runs to the next pick, a load, or the end: 'bar', 'select', 'load' or 'dead'. */
function run(shadow) {
  const { game, clock, hit } = shadow;
  for (let n = 0; n < RUN_TICKS; n++) {
    if (hit.load !== null) return 'load';
    if (game.ended) return 'dead';
    const pick = pickOf(game);
    if (pick) return pick;
    if (staleBar(game)) { // a first pick here only ends the wait the bar came up in; the next is the one that counts
      choose(shadow, 'bar', 0);
      continue;
    }
    game.tick(game.select.state === 0 ? { keys: [], rclick: true, click: true } : { keys: [] });
    clock.now += FRAME_MS;
  }
  return hit.load !== null ? 'load' : 'dead';
}

/** Makes pick `k` at the pick the game waits on. */
function choose(shadow, kind, k) {
  const { game, clock } = shadow;
  if (kind === 'bar') {
    game.bar.row.highlight = k;
    game.bar.row.keyboard = true;
  } else {
    game.select.highlight = k;
    game.select.keyboard = true;
  }
  game.tick({ keys: [], enter: true });
  clock.now += FRAME_MS;
}

// ---- what a script's lines say about its variables ----

const NAME = /[A-Za-z_][\w.]*/g;
const read = new WeakMap();

/**
 * For a program: `counters`, the variables a line adds to (x = x + 1); `flags`, those a line sets otherwise and a
 * branch that goes somewhere reads; `set`, every variable a line sets; and `caps`, the largest number each is
 * compared with. Names in lower case; an array counts as one name.
 */
function variablesOf(program) {
  if (read.has(program)) return read.get(program);
  const counters = new Set();
  const set = new Set();
  const branching = new Set();
  const caps = new Map();
  program.ins.forEach((e, i) => {
    const { ins } = e;
    if (ins.op === 'assign') {
      const m = /^\s*([A-Za-z_][\w.]*)\s*(?:\[[^\]]*\])?\s*=(?!=)(.*)$/.exec(ins.expr || '');
      if (!m) return;
      const name = m[1].toLowerCase();
      set.add(name);
      if ((m[2].toLowerCase().match(NAME) || []).includes(name)) counters.add(name);
      return;
    }
    if (ins.word !== 'if') return;
    const cond = (ins.args[0]?.text || '').toLowerCase();
    const names = cond.match(NAME) || [];
    const top = Math.max(0, ...(cond.match(/\d+/g) || []).map(Number));
    for (const n of names) caps.set(n, Math.max(caps.get(n) || 0, top));
    const end = e.base + (ins.target ?? i + 1 - e.base);
    for (let k = i + 1; k < end && k < program.ins.length; k++) {
      if (TRANSFERS.has(program.ins[k].ins.word)) {
        for (const n of names) branching.add(n);
        break;
      }
    }
  });
  const flags = new Set([...set].filter((n) => !counters.has(n) && branching.has(n)));
  const out = { counters, flags, set, caps };
  read.set(program, out);
  return out;
}

/** What a place's variables say, as `name=value` and `name[i]=value`, for the names in `names`. */
function atomsOf(place, names, { counters, caps }) {
  const out = [];
  for (const v of place.vars) {
    const name = v.name.toLowerCase();
    if (!names.has(name) || v.kind === 'string') continue;
    const counted = counters.has(name);
    const cap = caps.get(name) || DEFAULT_CAP;
    const add = (label, value) => {
      if (!counted || (value >= 0 && value <= cap)) out.push(`${label}=${value}`);
    };
    if (Array.isArray(v.value)) v.value.forEach((x, i) => add(`${name}[${i}]`, x));
    else add(name, v.value);
  }
  return out;
}

const keyOf = (s, skip) => {
  let key = `${s.stem}|${s.pc}|${s.stack.join(',')}`;
  for (const v of s.vars) {
    if (skip && skip.has(v.name.toLowerCase())) continue;
    key += `|${Array.isArray(v.value) ? v.value.join('.') : v.value}`;
  }
  return key;
};

const hasBar = (game) => game.program.ins.some((e) => e.stem === game.program.stem && e.ins.word === 'command.select');

/**
 * Looks ahead from where `real` stands. Resolves to one of:
 *   { kind: 'story' }   nothing to pick before the story goes on
 *   { kind: 'choice' }  a choice of the story's own, which is the player's
 *   { kind: 'steps', steps: [{ verb: 0–2 or -1, items: [{ k, en, ru, ja, es, pt }] }], to }  the picks, in order (k: the item's
 *                       place in its choice); `to` is the script they lead to
 *                       `rough: true` when the fewest picks were not found in time and the rougher way is given
 *   { kind: 'none' }    no way on found within the search's bounds
 * `script(stem)` gives a loaded script, as env.script does, the same object each time; `budget` is the most time to
 * spend, in ms. `fewest: false` gives the rougher way without looking for the fewest picks (for the check of it).
 */
export async function findHint(real, { script, budget = 4000, pause = () => new Promise((r) => setTimeout(r)), fewest: wanted = true }) {
  if (!real.program) return { kind: 'none' };
  const shadow = shadowOf(real, script);
  const { game, hit, realSelect } = shadow;
  const start = real.forkState();
  // a pick the real game waits on is opened again by running its line again
  const waiting = real.inFrames && ((real.select.state !== 0 && PICK_WORDS.has(wordBefore(real))) || (real.bar.state !== 0 && wordBefore(real) === 'command.select'));
  const goTo = (place) => {
    hit.load = null;
    game.restoreFork(place);
  };
  goTo(waiting ? { ...start, pc: start.pc - 1 } : start);
  const first = run(shadow);
  if (first === 'load') return isOver(hit.load) ? { kind: 'none' } : { kind: 'story' };
  if (first === 'dead') return { kind: 'none' };
  if (first === 'select' && !hasBar(game)) return { kind: 'choice' };
  let kind = first;
  if (kind === 'select' && game.select.cancellable) { // a bar's choice left open: the search starts from the bar it goes back to
    game.tick({ keys: [], rclick: true });
    shadow.clock.now += FRAME_MS;
    kind = run(shadow);
    if (kind !== 'bar') return { kind: 'none' };
  }
  const about = variablesOf(game.program);
  const deadline = Date.now() + budget;
  let slice = Date.now();
  const known = new Set(); // what the variables have said so far along the way
  const learn = (place) => {
    for (const a of atomsOf(place, about.set, about)) known.add(a);
  };

  /**
   * One leg, breadth first from `from`: the fewest picks to a load, or to a place whose variables in `names` say
   * something new. `skip`: variables left out of what makes two places the same.
   */
  async function seek(from, names, skip, most = MAX_PLACES) {
    const seen = new Set([keyOf(from.place, skip)]);
    let queue = [from];
    let places = 1;
    while (queue.length) {
      const next = [];
      for (const node of queue) {
        goTo(node.place);
        if (run(shadow) !== node.kind) continue;
        const count = node.kind === 'bar' ? VERBS : game.select.items.length;
        for (let k = 0; k < count; k++) {
          if (Date.now() - slice > SLICE_MS) {
            if (Date.now() > deadline) return { timeout: true };
            await pause();
            slice = Date.now();
          }
          if (k > 0) {
            goTo(node.place);
            if (run(shadow) !== node.kind) break;
          }
          // a step is a bar pick and the choices it opens
          const step = node.kind === 'bar'
            ? { verb: k, items: [] }
            : { verb: node.open.verb, items: [...node.open.items, k] };
          const steps = [...(node.kind === 'bar' ? node.steps : node.steps.slice(0, -1)), step];
          choose(shadow, node.kind, k);
          const result = run(shadow);
          if (result === 'load') {
            if (!isOver(hit.load)) return { load: hit.load, steps };
            continue;
          }
          if (result === 'dead') continue;
          const place = placeOf(game);
          const child = { place, kind: result, steps, open: result === 'select' ? step : null };
          if (atomsOf(place, names, about).some((a) => !known.has(a))) return { node: child };
          const key = keyOf(place, skip);
          if (seen.has(key) || places >= most) continue;
          seen.add(key);
          places++;
          next.push(child);
        }
      }
      queue = next;
    }
    return null;
  }

  let node = { place: placeOf(game), kind, steps: [], open: kind === 'select' ? { verb: -1, items: [] } : null };
  if (node.open) node.steps = [node.open];
  learn(node.place);
  const root = node;
  const answer = (found) => {
    game.handlers.set('select', realSelect.select);
    game.handlers.set('select.ic', realSelect['select.ic']);
    goTo(root.place);
    const steps = [];
    for (const s of found.steps.filter((x) => x.verb >= 0 || x.items.length)) {
      if (s.verb >= 0) {
        run(shadow);
        choose(shadow, 'bar', s.verb);
      }
      const items = [];
      for (const k of s.items) {
        run(shadow);
        const texts = game.select.texts;
        items.push({ k, ...Object.fromEntries(Object.entries(texts).map(([l, list]) => [l, list[k]])) });
        choose(shadow, 'select', k);
      }
      steps.push({ verb: s.verb, items });
    }
    return { kind: 'steps', steps, to: found.load };
  };
  // a way on, a leg at a time
  let rough = null;
  for (let leg = 0; leg < MAX_LEGS && !rough; leg++) {
    let found = await seek(node, about.flags, about.counters);
    if (!found) found = await seek(node, about.set, null);
    if (!found || found.timeout) break;
    if (found.load) rough = found;
    else {
      learn(found.node.place);
      node = found.node;
    }
  }
  // the fewest picks, if they are found in time
  const fewest = wanted ? await seek(root, new Set(), about.counters, MAX_FEWEST) : null;
  if (fewest?.load) return answer(fewest);
  return rough ? { ...answer(rough), rough: true } : { kind: 'none' };
}
