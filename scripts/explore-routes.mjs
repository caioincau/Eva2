// npm run explore: follows every route through the scripts with the real engine (public/js/core), headless.
//
// The engine runs frame by frame as a player would play it: text shows at once, a click ends a click wait, and a
// right click cuts timer and voice waits short. Before each decision line it pauses and forks: one branch per
// choice item (and the cancel of a select.ic), per command-bar switch, per start-panel switch, per system-panel
// pick (Save, Load, Void, End, the close box), per album entry and the album's close box, per value of `random`;
// and at Esc where an on.skip target is set. A fork is the script, the line, the call stack, every variable, the
// skip target and the last choice number (Game.forkState); a state already seen isn't run again. System and End
// are taken at one command bar only. Every leg starts with the same saves (slot 0 holds one made at t1104's first
// bar), and the album has every entry unlocked. A route ends when a script loads `start` again (after an ending or
// a game over) or the game ends.
//
// Order: each way into a script (a new state there reached from another script) starts a context with its own
// stack of branches. Contexts are worked through in the order they start, each depth first, so a script's
// choices come before the scripts after it, and every way into a script gets its turn. A context whose last
// PLATEAU branches turned up no line not run before, no new state in another script and no new ending is parked
// (after PLATEAU / 10 for ways into a script past its first FULL_WAYS on the same route). Then random walks from
// the parked contexts look for ways out that lie deeper than the search went (an exploration loop's exit often
// takes hundreds of picks); a new state they find in another script starts a context, and the search goes on.
//
// Checks on the way: at each command bar's first visit, a save, its load and the run back to the bar, compared
// variable by variable; the album's pictures, each of which some route should show in play.
//
// It reports the scripts reached and not reached (against the `load` graph from tinit), the endings and game
// overs reached, the parked scripts and what they leave, the save and load check, the album, every command line
// not run with its reason (unrun-reasons.mjs: dead code the original can't run either, or the test or pick no
// route followed got past), and every error, missing file, command not done and stub run, each with the picks
// that lead to it. "Every branch followed" is claimed only for scripts no parked script can reach. The search is
// bounded (parking, the walks, --max-states), so "on the routes followed" is all a dynamic reason claims.
// It exits 1 on a problem: an error, a missing file, a command not done, a stub, a stuck leg, a script not
// reached, a save and load difference other than a bumped counter, an album entry not picked or picture not
// shown, or a merge audit mismatch.
//   node scripts/explore-routes.mjs [--lang en] [--max-states 800000] [--plateau 5000] [--walks 40] [--quiet]
//                                   [--audit N] [--diagnose] [--dump file.json] [--reasons file.txt]
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createStore } from '../server/store.mjs';
import { Game, FRAME_MS } from '../public/js/core/game.js';
import { KEY } from '../public/js/core/panels.js';
import { MERGED_SCRIPT } from '../public/js/core/commands.js';
import { Variables } from '../public/js/core/vars.js';
import { routeKeys } from './route-keys.mjs';
import { unrunReasons } from './unrun-reasons.mjs';
import { play } from './headless-player.mjs';
import { THUMBS, ALBUM_PICTURES } from '../public/js/core/album.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const lang = opt('lang', 'en');
const MAX_STATES = Number(opt('max-states', '800000'));
const PLATEAU = Number(opt('plateau', '5000')); // branches without anything new before a context is parked
// ways into a script after its first FULL_WAYS on the same route (param[1], which girl's story it is) park after
// PLATEAU / 10: by then the script's lines have been run from several states on that route, and what a later way
// in adds is mostly variety further on
const FULL_WAYS = 8;
const LEG_FRAMES = 40000; // a leg from one decision to the next that runs longer than this is stuck
const quiet = args.includes('--quiet');
const diagnose = args.includes('--diagnose');
const AUDIT = Number(opt('audit', '0')); // merged states to check against the state they were merged into
const DUMP = opt('dump', ''); // a file to write the lines run to, as JSON
const REASONS = opt('reasons', ''); // a file to write every line not run to, with its reason
const WALK_PLATEAU = Number(opt('walks', '40')); // random walks in a row with nothing new before a parked context is left
const WALK_MAX = 400; // random walks from one parked context at most
const WALK_PICKS = 600; // picks in one random walk at most
const ROUNDS = 6; // rounds of search and walks at most

const store = createStore();
const DECISIONS = new Set(['select', 'select.ic', 'command.select', 'startpanel.select', 'random', 'systempanel.select', 'album.select']);
const BAR_NAMES = ['Look', 'Talk', 'Move', 'System', 'End'];
const START_NAMES = ['Start', 'Load', 'Album'];
// the system panel's branches: Save to slot 1 (empty), Load and Void slot 0 (the fixed save), End, the close box
const SYSTEM_PICKS = [['Save 1', 2], ['Load 0', 9], ['Void 0', 17], ['End', 0], ['close box', -1]];

// ---- the engine, headless ----
let now = 0;
let randomValue = 0;
let leg = null; // what the current leg is doing: { resume, paused, terminal }
const problems = new Map(); // kind:message → { kind, message, node, count }
let currentNode = -1;
const report = (kind, message) => {
  if (kind === 'notice') kind = 'stub';
  const k = `${kind}:${message}`;
  const p = problems.get(k);
  if (p) p.count++;
  else problems.set(k, { kind, message, node: currentNode, count: 1 });
};
const covered = new Set(); // stem:instruction index of every line run
const recent = []; // the last lines run, for a stuck leg's report
const visitedStems = new Map(); // stem → states seen in it
// Saves: every leg starts with the same storage, slot 0 holding a save made at the first command bar of t1104,
// so a branch that saves, loads or deletes changes nothing the next leg sees.
let fixed = new Map();
let kept = new Map();
const storage = { get: (k) => kept.get(k) ?? null, set: (k, v) => kept.set(k, v), remove: (k) => kept.delete(k) };
const env = {
  storage,
  now: () => now,
  ready: () => true,
  script: (stem) => store.script(lang, stem),
  report,
  measure: (t) => t.length * 13,
  random: () => randomValue,
  beforeLine(e, game) {
    if (leg.resume) {
      leg.resume = false;
    } else if (e.ins.op === 'command' && DECISIONS.has(e.ins.word)) {
      leg.paused = true;
      return false;
    } else if (e.ins.word === 'load' && game.program.stem !== 'tinit' && game.str(e, 1).toLowerCase() === 'start') {
      leg.terminal = `${game.program.stem} → start`;
      covered.add(`${e.stem}:${game.pc - e.base}`); // the line runs; the route ends with it
      return false;
    }
    if (!covered.has(`${e.stem}:${game.pc - e.base}`)) leg.novel = true;
    covered.add(`${e.stem}:${game.pc - e.base}`);
    leg.lines.add(`${e.stem}:${game.pc - e.base}`);
    if (e.ins.word === 'command.open' && game.wait.state !== 0) leftover.set(`${e.stem}:${e.ins.line}`, (leftover.get(`${e.stem}:${e.ins.line}`) || 0) + 1);
    recent.push(`${e.stem}:${e.ins.line} ${e.ins.word || e.ins.op}`);
    if (recent.length > 12) recent.shift();
    return true;
  },
};
const game = new Game({ lang, catalog: store.catalog(lang), env, settings: { typing: 0 } });
game.album.unlockAll(); // the album with every entry, as album.DebugAllShow would have it
// the album as a check on the search: every picture it lists is shown somewhere in play, so each one no route
// shows (outside talbum, which shows them all) is a route the search didn't take
const albumShown = new Set();
const albumPicked = new Set();
game.album.seen = (name) => {
  if (game.program?.stem !== 'talbum') albumShown.add(String(name).toLowerCase());
};
{
  const first = play(store, { lang, until: 'none', storage, frames: 40000, stop: (g) => g.program?.stem === 't1104' && g.bar.state === 1 && g.program.ins[g.pc - 1]?.ins.word === 'command.select' });
  if (first.game.program?.stem !== 't1104') throw new Error('the fixed save: no command bar reached in t1104');
  first.game.save(0);
  fixed = new Map(kept);
}
const keys = routeKeys(store, lang, [...new Variables().map.values()].map((v) => v.name));

// ---- forks, packed small: the variables' names follow from the script, so only their values are kept ----
const names = new Map(); // stem → [{ name, kind }]
function pack(f) {
  if (!names.has(f.stem)) names.set(f.stem, f.vars.map((v) => ({ name: v.name, kind: v.kind })));
  return JSON.stringify([f.stem, f.pc, f.stack, f.vars.map((v) => v.value), f.skipTarget, f.selectResult, f.lastSavepoint, f.musicName]);
}
function unpack(s) {
  const [stem, pc, stack, values, skipTarget, selectResult, lastSavepoint, musicName] = JSON.parse(s);
  const vars = names.get(stem).map((v, k) => ({ ...v, value: values[k] }));
  return { stem, pc, stack, vars, skipTarget, selectResult, lastSavepoint, musicName };
}
const hash = (text) => createHash('sha1').update(text).digest('base64');

/**
 * What decides the route from a fork about to run `word` (route-keys.mjs): `route`, the hash of the place and the
 * values that steer the route, without the variable the decision overwrites; and `counters`, the inert counters.
 */
function keyOf(f, word) {
  const drop = (word === 'command.select' ? 'command.number' : word.startsWith('select') ? 'select.number' : '').toLowerCase();
  const parts = keys.keyParts(f.stem, f.pc, f.vars);
  const values = parts.route.map((x, k) => (f.vars[k].name.toLowerCase() === drop ? null : x));
  const counters = drop ? parts.counters.filter((c) => !c.startsWith(`${drop}=`)) : parts.counters;
  const sel = word.startsWith('select') ? null : f.selectResult;
  return { route: hash(JSON.stringify([word, f.stem, f.pc, f.stack, values, f.skipTarget, sel])), counters, values };
}

// ---- the search ----
// A state is new if its route key is, or if one of its inert counters has a value not seen with that route key:
// those counters only change text their own tests guard, so each value of each is followed once per route.
const nodes = []; // { parent, label, stem, line }
const seenCounters = new Map(); // route key → the inert counter values seen with it
let states = 0;
let merged = 0;
// a context: { stem, items (last in first out), legs, lastNew, parked }; a branch: { node, packed, action, ctx }
const contexts = [];
let current = 0; // contexts before this one are done or parked: only the current one and new ones get branches
let queued = 0;
const waysIn = new Map(); // stem → contexts started in it
function newContext(stem, f) {
  const param = f?.vars.find((v) => v.name.toLowerCase() === 'param')?.value; // the route (param[1]), for the dump
  const route = Array.isArray(param) ? param[1] : null;
  const ways = (waysIn.get(`${stem}|${route}`) || 0) + 1;
  waysIn.set(`${stem}|${route}`, ways);
  const plateau = ways > FULL_WAYS ? Math.ceil(PLATEAU / 10) : PLATEAU;
  contexts.push({ stem, items: [], legs: 0, lastNew: 0, parked: false, plateau, route });
  return contexts.length - 1;
}
function push(item) {
  contexts[item.ctx].items.push(item);
  queued++;
}
function next() {
  for (; current < contexts.length; current++) {
    const c = contexts[current];
    if (c.items.length && !c.parked) {
      queued--;
      return c.items.pop();
    }
  }
  return null;
}
const endings = new Map(); // "tXXXX → start" → { count, node }
const stuck = [];
let systemTaken = false;
const leftover = new Map(); // stem:line of a command.open run while a wait is left over: a bar that needs two picks
let frames = 0;
let legs = 0;
const samples = new Map(); // route key → a packed fork with it, for the merge audit
const audit = { checked: 0, actions: 0, mismatches: [] };
const diag = new Map(); // stem → { places, values: [Set] }

const isNew = (k) => {
  const seen = seenCounters.get(k.route);
  return !seen || k.counters.some((c) => !seen.has(c));
};
function remember(k, f) {
  let seen = seenCounters.get(k.route);
  if (!seen) seenCounters.set(k.route, (seen = new Set()));
  for (const c of k.counters) seen.add(c);
  states++;
  visitedStems.set(f.stem, (visitedStems.get(f.stem) || 0) + 1);
  if (diagnose) {
    const d = diag.get(f.stem) || { places: new Set(), values: f.vars.map(() => new Set()) };
    diag.set(f.stem, d);
    d.places.add(`${f.pc}/${f.stack.join(',')}`);
    k.values.forEach((v, i) => d.values[i]?.add(JSON.stringify(v)));
  }
}

function pathOf(id) {
  const out = [];
  for (let n = id; n >= 0; n = nodes[n].parent) out.push(`${nodes[n].stem}:${nodes[n].line} ${nodes[n].label}`);
  return out.reverse();
}

function addNode(parent, label, f) {
  nodes.push({ parent, label, stem: f.stem, line: game.program.ins[f.pc]?.ins.line ?? '?' });
  return nodes.length - 1;
}

/** The branches at decision line `e`. */
function actionsAt(e, word, { audit: auditing = false } = {}) {
  const actions = [];
  if (word === 'random') {
    const n = Math.max(1, game.num(e, 1));
    for (let k = 0; k < n; k++) actions.push({ kind: 'random', k, label: `random ${k}` });
  } else if (word === 'select' || word === 'select.ic') {
    e.ins.args.forEach((_, k) => actions.push({ kind: 'select', k: k + 1, label: `pick ${k + 1} "${game.str(e, k + 1)}"` }));
    if (word === 'select.ic') actions.push({ kind: 'select', k: 0, label: 'cancel' });
  } else if (word === 'command.select') {
    const n = systemTaken || auditing ? 3 : 5;
    if (!auditing) systemTaken = true;
    for (let k = 0; k < n; k++) actions.push({ kind: 'bar', k, label: BAR_NAMES[k] });
  } else if (word === 'startpanel.select') {
    for (let k = 0; k < 3; k++) actions.push({ kind: 'start', k, label: START_NAMES[k] });
  } else if (word === 'systempanel.select') {
    for (const [label, k] of SYSTEM_PICKS) actions.push({ kind: 'sys', k, label });
  } else if (word === 'album.select') {
    ALBUM_PICTURES.forEach((name, k) => actions.push({ kind: 'album', k, label: `entry ${k + 1} "${name}"` }));
    actions.push({ kind: 'album', k: -1, label: 'close box' });
  }
  return actions;
}

/**
 * The save and load check (PLAN, phase 4), at each command bar's first visit: a save there (which keeps the
 * scene's last savepoint and the variables as they are now), its load, and the run on from the savepoint to the
 * next decision. That should be the same bar, with the same call stack and variables; any difference is listed.
 */
const barChecks = { places: new Set(), same: 0, bumped: [], differ: [] };
/** A number, or one element of a list, one higher after the load than before: a counter the arrival lines bump. */
function bumped(was, now) {
  if (typeof was === 'number') return now === was + 1;
  if (!Array.isArray(was) || !Array.isArray(now) || was.length !== now.length) return false;
  const k = was.findIndex((v, i) => v !== now[i]);
  return k >= 0 && now[k] === was[k] + 1 && was.every((v, i) => i === k || v === now[i]);
}
function checkSaveLoad(f, node) {
  const where = `${f.stem}:${game.program.ins[f.pc].ins.line}`;
  if (barChecks.places.has(where)) return;
  barChecks.places.add(where);
  if (!f.lastSavepoint) {
    barChecks.differ.push(`${where}: no savepoint has run before this bar`);
    return;
  }
  kept = new Map(fixed);
  game.saves.rescan();
  game.restoreFork(f);
  game.save(7);
  game.bar.shut();
  game.loadSave(7);
  game.pc++; // the runner steps past the savepoint
  leg = { resume: false, paused: false, terminal: null, lines: new Set(), novel: false };
  const out = runFrames({ node, action: { kind: 'none', label: '' }, ctx: 0 }, true);
  const at = `${game.program.stem}:${game.program.ins[game.pc]?.ins.line}`;
  if (out.end !== 'decision' || game.program.stem !== f.stem || game.pc !== f.pc) {
    barChecks.differ.push(`${where}: after the load, ${out.end === 'decision' ? `the next decision is ${at} (${game.program.ins[game.pc]?.ins.word})` : `the run ends (${out.label || out.end}) at ${at}`}`);
    return;
  }
  const after = game.forkState();
  const was = new Map(f.vars.map((v) => [v.name.toLowerCase(), v.value]));
  const changed = after.vars.filter((v) => JSON.stringify(was.get(v.name.toLowerCase())) !== JSON.stringify(v.value));
  const show = (v) => {
    const old = was.get(v.name.toLowerCase());
    if (!Array.isArray(v.value) || !Array.isArray(old)) return `${v.name} ${JSON.stringify(old) ?? 'unset'} → ${JSON.stringify(v.value)}`;
    return v.value.map((x, i) => (x === old[i] ? null : `${v.name}[${i}] ${old[i]} → ${x}`)).filter(Boolean).join(', ');
  };
  const differ = changed.map(show);
  const stackSame = after.stack.join() === f.stack.join();
  if (!stackSame) differ.push(`call stack ${f.stack.join(',')} → ${after.stack.join(',')}`);
  if (!differ.length) barChecks.same++;
  else if (stackSame && changed.every((v) => bumped(was.get(v.name.toLowerCase()), v.value))) {
    // a variable not named as a counter (`count…`, or a scratch `c1`…) is a flag the scenes test later
    const flags = changed.map((v, i) => [v.name, differ[i]]).filter(([n]) => !/^(count|c\d+$)/i.test(n)).map(([, d]) => d);
    barChecks.bumped.push({ text: `${where}: ${differ.join('; ')}`, flags });
  }
  else barChecks.differ.push(`${where}: ${differ.join('; ')}`);
}

/**
 * At a decision line: the fork and its branches, unless the state was seen before. True for a new state. A new
 * state in another script than `from`'s starts a context.
 */
function decide(parentNode, parentLabel, from) {
  const f = game.forkState();
  const e = game.program.ins[f.pc];
  const word = e.ins.word;
  const k = keyOf(f, word);
  if (!isNew(k)) {
    merged++;
    if (audit.checked < AUDIT && samples.has(k.route)) auditMerge(f, e, word, samples.get(k.route));
    return false;
  }
  remember(k, f);
  const packed = pack(f);
  if (AUDIT && samples.size < 20000 && !samples.has(k.route) && (k.route.charCodeAt(0) & 3) === 0) samples.set(k.route, packed);
  const id = addNode(parentNode, parentLabel, f);
  const ctx = from && contexts[from.ctx].stem === f.stem ? from.ctx : newContext(f.stem, f);
  for (const action of actionsAt(e, word)) push({ node: id, packed, action, ctx });
  if (word === 'command.select') checkSaveLoad(f, id);
  return true;
}

/** The player's input for one frame, given the pick this leg is to make. */
function inputFor(action) {
  const input = { keys: [] };
  if (!game.inFrames) return input;
  const sel = game.select;
  if (sel.state === 1 && action?.kind === 'select') {
    if (action.k === 0) input.rclick = true;
    else if (sel.highlight < action.k - 1) input.keys.push(KEY.down);
    else if (sel.highlight > action.k - 1) input.keys.push(KEY.up);
    else input.enter = true;
    return input;
  }
  if (sel.state !== 0) return input;
  // an open panel holding the wait takes a pick: the leg's own, or Look / Start where the wait is one left over
  // from before the panel opened (the pick that counts comes after ….select, where the explorer forks)
  const pick = (panel, kind, next, prev) => {
    if (panel.state !== 1 || panel.press || panel.picked) return false;
    const want = action?.kind === kind ? action.k : 0;
    if (panel.row.highlight < want) input.keys.push(next);
    else if (panel.row.highlight > want) input.keys.push(prev);
    else input.enter = true;
    return true;
  };
  // the system panel and the album, by pointing and clicking
  const click = (x, y) => {
    input.pointer = { x, y };
    input.click = true;
    input.made = true;
  };
  const sys = game.systemPanel;
  if (sys.holds()) {
    if (sys.state !== 1 || sys.press || sys.picked || action?.kind !== 'sys') return input;
    if (action.k < 0) {
      input.esc = true;
      input.made = true;
    } else {
      const s = sys.row.switches[action.k];
      const [w, h] = s.sizes[s.picture()] || [64, 64];
      click(s.x + w / 2, s.y + h / 2);
    }
    return input;
  }
  const album = game.album;
  if (album.holds()) {
    if (album.state !== 1 || !album.awaiting || album.press || action?.kind !== 'album') return input;
    if (action.k < 0) {
      input.esc = true;
      input.made = true;
      return input;
    }
    const page = Math.floor(action.k / 9) + 1;
    const place = action.k % 9;
    if (album.asked > 0 || album.loading < 9) return input; // a page on its way: wait for it
    if (album.page !== page) {
      const s = album.switches[album.page < page ? 0 : 1];
      input.pointer = { x: s.x + 40, y: s.y + 40 };
      input.click = true;
    } else click(THUMBS[place].x + 110, THUMBS[place].y + 59);
    return input;
  }
  if (pick(game.bar, 'bar', KEY.right, KEY.left)) return input;
  if (pick(game.startPanel, 'start', KEY.down, KEY.up)) return input;
  if (game.panelOpen()) return input;
  const w = game.wait;
  if (w.click) input.click = true;
  else if (w.timer || w.sound) input.rclick = true;
  return input;
}

/**
 * Runs from a restored fork, making `action` at its decision line, until the next decision or the route's end.
 * Returns { end: 'decision' | 'terminal' | 'ended' | 'stuck', label?, lines }; at a decision the game is paused
 * on it. `dry` (the audit) queues nothing.
 */
function runLeg(item, dry = false) {
  const { node, packed, action } = item;
  legs++;
  currentNode = node;
  kept = new Map(fixed);
  game.saves.rescan();
  game.restoreFork(unpack(packed));
  leg = { resume: action.kind !== 'none', paused: false, terminal: null, lines: new Set(), novel: false }; // the decision line itself runs now
  if (action.kind === 'random') randomValue = action.k / 0x8000;
  return runFrames(item, dry);
}

/** The frames of a leg, from the game as it stands, making `item.action`; see runLeg. */
function runFrames(item, dry) {
  const { node, action } = item;
  let used = false; // the pick has been made
  let skipForked = null;
  for (let n = 0; n < LEG_FRAMES; n++) {
    // Esc where a skip target is set: the branch that skips starts at the target, as the frame loop's goto does
    // (by script and label: t1100 and t1101 both skip to StartSkip, and one leg runs from one into the other)
    if (!dry && game.inFrames && game.skipTarget && skipForked !== `${game.program.stem}#${game.skipTarget}`) {
      skipForked = `${game.program.stem}#${game.skipTarget}`;
      const s = game.forkState();
      s.pc = game.labelIndex(game.skipTarget);
      s.skipTarget = null;
      const k = keyOf(s, 'skip');
      if (isNew(k)) {
        remember(k, s);
        const id = addNode(node, `Esc (skip to ${game.skipTarget})`, s);
        push({ node: id, packed: pack(s), action: { kind: 'none', label: '' }, ctx: contexts[item.ctx].stem === s.stem ? item.ctx : newContext(s.stem, s) });
      }
    }
    const input = inputFor(used ? null : action);
    if (input.enter || input.made || (input.rclick && action.kind === 'select' && action.k === 0 && game.select.state === 1)) used = true;
    game.tick(input);
    now += FRAME_MS;
    frames++;
    if (leg.terminal) return { end: 'terminal', label: leg.terminal, lines: leg.lines };
    if (game.ended) return { end: 'ended', label: 'the game ended', lines: leg.lines };
    if (leg.paused) return { end: 'decision', lines: leg.lines };
  }
  return { end: 'stuck', lines: leg.lines };
}

/**
 * Runs a leg from the search's stacks and acts on where it ends. True if it turned up something new: a line not
 * run before, a new state in another script, or a new ending.
 */
function follow(item) {
  const out = runLeg(item);
  let novel = leg.novel;
  if (item.action.kind === 'album' && item.action.k >= 0 && out.end !== 'stuck') albumPicked.add(item.action.k);
  if (out.end === 'decision') {
    const stem = game.program.stem;
    if (decide(item.node, item.action.label, item) && stem !== contexts[item.ctx].stem) novel = true;
  } else if (out.end === 'terminal' || out.end === 'ended') {
    const t = endings.get(out.label) || { count: 0, node: item.node };
    if (!t.count) novel = true;
    t.count++;
    endings.set(out.label, t);
  } else stuck.push({ node: item.node, action: item.action.label, recent: recent.slice(), at: `${game.program.stem}:${game.program.ins[game.pc]?.ins.line}`, wait: { ...game.wait } });
  return novel;
}

/**
 * The merge audit: a state merged into an earlier one (same route key) must lead, for every branch, to the same
 * route key, running the same lines but for those only inert counters guard.
 */
function auditMerge(f, e, word, packedSample) {
  audit.checked++;
  const packedMerged = pack(f);
  const where = `${f.stem}:${e.ins.line}`;
  for (const action of actionsAt(e, word, { audit: true })) {
    audit.actions++;
    const ends = [packedMerged, packedSample].map((packed) => {
      const out = runLeg({ node: -1, packed, action }, true);
      if (out.end !== 'decision') return { ...out, key: `${out.end}:${out.label || ''}` };
      const g = game.forkState();
      const k = keyOf(g, game.program.ins[g.pc].ins.word);
      return { ...out, key: k.route, values: k.values, stem: g.stem, at: `${g.stem}:${game.program.ins[g.pc].ins.line}` };
    });
    const [a, b] = ends;
    const differ = [];
    if (a.key !== b.key) {
      if (a.values && b.values && a.stem === b.stem) {
        const list = names.get(a.stem) || [];
        a.values.forEach((v, i) => JSON.stringify(v) !== JSON.stringify(b.values[i]) && differ.push(list[i]?.name));
      }
      differ.push(`ends ${a.at || a.key} / ${b.at || b.key}`);
    }
    const lines = [...a.lines].filter((l) => !b.lines.has(l)).concat([...b.lines].filter((l) => !a.lines.has(l)));
    const strange = lines.filter((l) => !keys.inertLines.has(l));
    if (strange.length) differ.push(`lines ${strange.slice(0, 5).join(' ')}`);
    if (differ.length) audit.mismatches.push(`${where} ${action.label}: ${differ.join('; ')}`);
  }
}

// ---- run ----
const t0 = Date.now();
game.start('tinit');
leg = { resume: false, paused: false, terminal: null, lines: new Set(), novel: false };
for (let n = 0; n < LEG_FRAMES && !leg.paused; n++) {
  game.tick(inputFor(null));
  now += FRAME_MS;
  frames++;
}
decide(-1, 'start');
let lastShown = Date.now();
const progress = (what) => {
  if (quiet || Date.now() - lastShown < 5000) return;
  lastShown = Date.now();
  const s = (Date.now() - t0) / 1000;
  console.log(`${s.toFixed(0)} s, ${what}: ${states} states, ${queued} queued, ${legs} legs, ${(frames / s).toFixed(0)} frames/s, ${visitedStems.size} scripts, ${covered.size} lines, ${contexts.length} contexts, ${contexts.filter((x) => x.parked).length} parked`);
};
function search() {
  for (let item = next(); item && states < MAX_STATES; item = next()) {
    const c = contexts[item.ctx];
    c.legs++;
    if (follow(item)) c.lastNew = c.legs;
    else if (c.legs - c.lastNew >= c.plateau) c.parked = true;
    progress('search');
  }
}

/**
 * Random walks from a parked context. In an exploration loop with many counters the way out can lie further than
 * PLATEAU branches of a depth-first search reach. A walk starts from the context's first state or from one of the
 * branches it left, and picks at random until it leaves the script, ends, or makes WALK_PICKS picks. A new state in
 * another script starts a context for the search; lines the walk runs count as run. A walk's picks aren't kept, so
 * a problem found on one names the walk's first state.
 */
let walkSeed = 12345;
const rnd = (n) => {
  walkSeed = (walkSeed * 1103515245 + 12345) & 0x7fffffff;
  return walkSeed % n;
};
const walked = { walks: 0, contexts: 0, found: 0, picks: [] };
function walkFrom(ci, start) {
  const c = contexts[ci];
  let item = start;
  let novel = false;
  for (let n = 0; n < WALK_PICKS; n++) {
    const out = runLeg(item, true);
    if (leg.novel) novel = true;
    if (out.end === 'terminal' || out.end === 'ended') {
      const t = endings.get(out.label) || { count: 0, node: item.node };
      if (!t.count) novel = true;
      t.count++;
      endings.set(out.label, t);
      return novel;
    }
    if (out.end !== 'decision') return novel;
    const f = game.forkState();
    const e = game.program.ins[f.pc];
    const word = e.ins.word;
    if (f.stem !== c.stem) { // out of the script: a new state starts a context of its own
      const k = keyOf(f, word);
      if (isNew(k)) {
        remember(k, f);
        const id = addNode(start.node, `random walk of ${n + 1} picks from here`, f);
        const ctx = newContext(f.stem, f);
        for (const action of actionsAt(e, word)) push({ node: id, packed: pack(f), action, ctx });
        if (word === 'command.select') checkSaveLoad(f, id);
        walked.found++;
        walked.picks.push(n + 1);
        novel = true;
      }
      return novel;
    }
    const actions = actionsAt(e, word);
    item = { node: start.node, packed: pack(f), action: actions[rnd(actions.length)], ctx: ci };
  }
  return novel;
}
function walkParked() {
  const before = contexts.length;
  for (let ci = 0; ci < before; ci++) {
    const c = contexts[ci];
    if (!c.parked || c.walked || !c.items.length || c.plateau < PLATEAU) continue; // the first ways in only
    c.walked = true;
    walked.contexts++;
    let quietWalks = 0;
    for (let w = 0; w < WALK_MAX && quietWalks < WALK_PLATEAU; w++) {
      // even walks from the context's first state (one of its own branches, at random), odd ones from any branch left
      const first = c.items.filter((i) => i.packed === c.items[0].packed);
      const start = w % 2 ? c.items[rnd(c.items.length)] : first[rnd(first.length)];
      walked.walks++;
      if (walkFrom(ci, start)) quietWalks = 0;
      else quietWalks++;
      progress('walks');
    }
  }
  return contexts.length > before;
}
search();
for (let round = 1; round < ROUNDS && states < MAX_STATES && walkParked(); round++) {
  current = 0;
  search();
}
const secs = (Date.now() - t0) / 1000;

// ---- the report ----
const loads = new Map(); // stem → the scripts it names in `load`
const reach = (from) => {
  const seen = new Set();
  const todo = [...from];
  while (todo.length) {
    const stem = todo.pop();
    if (seen.has(stem)) continue;
    const p = store.script(lang, stem);
    if (!p) continue;
    seen.add(stem);
    if (!loads.has(stem)) loads.set(stem, p.instructions.filter((i) => i.word === 'load' && i.args[0] && i.args[0].type !== 3).map((i) => i.args[0].text.toLowerCase()));
    todo.push(...loads.get(stem));
  }
  return seen;
};
const reachable = reach(['tinit', MERGED_SCRIPT]);
// the scripts with branches not followed, and every script they can load: no claim of every branch there
const open = [...new Set(contexts.filter((c) => c.items.length).map((c) => c.stem))];
const notExhaustive = reach(open);
const visited = new Set(covered.size ? [...covered].map((k) => k.split(':')[0]) : []);
const missingStems = [...reachable].filter((s) => !visited.has(s)).sort();
let total = 0;
const unrun = new Map();
for (const stem of reachable) {
  const p = store.script(lang, stem);
  p.instructions.forEach((ins, k) => {
    if (ins.op !== 'command' && ins.op !== 'assign' && ins.op !== 'labelcall') return;
    total++;
    if (!covered.has(`${stem}:${k}`)) {
      const list = unrun.get(stem) || [];
      list.push(ins.line);
      unrun.set(stem, list);
    }
  });
}
const unrunCount = [...unrun.values()].reduce((a, l) => a + l.length, 0);
const parkedLeft = contexts.filter((c) => c.parked).reduce((a, c) => a + c.items.length, 0);
const budgetLeft = queued - parkedLeft;
console.log(`\nRandom walks from parked contexts: ${walked.walks} walks from ${walked.contexts} contexts, ${walked.found} new states in other scripts found${walked.found ? ` (after ${walked.picks.sort((a, b) => a - b).join(', ')} picks)` : ''}.`);
console.log(`${budgetLeft ? `Stopped at ${MAX_STATES} states with ${budgetLeft} branches left outside parked scripts.` : open.length ? 'Every branch followed outside parked scripts.' : 'Every branch followed.'} ${states} states (${merged} merged), ${legs} legs, ${frames} frames in ${secs.toFixed(0)} s.`);
const sure = [...visited].filter((stem) => !notExhaustive.has(stem));
console.log(`Every branch followed in ${sure.length} of the scripts reached${notExhaustive.size ? `; not in ${[...notExhaustive].filter((x) => reachable.has(x)).length}, which a script with branches left can load` : ''}.`);
{
  const byStem = new Map();
  for (const c of contexts) {
    const b = byStem.get(c.stem) || { contexts: 0, parked: 0, left: 0 };
    byStem.set(c.stem, b);
    b.contexts++;
    if (c.parked) {
      b.parked++;
      b.left += c.items.length;
    }
  }
  const list = [...byStem].filter(([, b]) => b.parked).sort((a, b) => b[1].left - a[1].left);
  console.log(`Parked: ${list.length ? `${list.reduce((a, [, b]) => a + b.parked, 0)} contexts in ${list.length} scripts` : 'nothing'}${list.length ? ', with the branches each leaves:' : '.'}`);
  for (const [stem, b] of list) console.log(`  ${stem}: ${b.parked} of ${b.contexts} ways in parked, ${b.left} branches left, ${visitedStems.get(stem)} states`);
}
console.log(`Scripts: ${visited.size} reached of ${reachable.size} the load graph reaches.${missingStems.length ? ` Not reached: ${missingStems.join(' ')}` : ''}`);
console.log(`Save and load at each command bar's first visit: ${barChecks.places.size} bars, ${barChecks.same} back as they were, ${barChecks.bumped.length} with a counter one higher, ${barChecks.differ.length} otherwise different`);
if (barChecks.bumped.length) {
  // a save keeps the variables of the moment of saving and a load resumes at the savepoint (docs/engine-spec.md,
  // Saves), so lines between the savepoint and the bar that no `savepoint.flag` test skips run twice, as they do
  // in the original
  console.log('  A counter one higher: the lines between the savepoint and the bar run again after a load, as in the original.');
  for (const d of barChecks.bumped.slice(0, quiet ? 5 : 1000)) console.log(`    ${d.text}`);
  if (quiet && barChecks.bumped.length > 5) console.log(`    … and ${barChecks.bumped.length - 5} more`);
  const flagged = barChecks.bumped.filter((d) => d.flags.length);
  if (flagged.length) {
    console.log(`  Of these, ${flagged.length} also change a flag (a load there acts as running those lines a second time):`);
    for (const d of flagged) console.log(`    ${d.text.split(':').slice(0, 2).join(':')}: ${d.flags.join('; ')}`);
  }
}
if (barChecks.differ.length) console.log('  Otherwise different:');
for (const d of barChecks.differ) console.log(`    ${d}`);
const notShown = ALBUM_PICTURES.filter((n) => !albumShown.has(n));
console.log(`Album: ${albumPicked.size} of ${ALBUM_PICTURES.length} entries picked and viewed; ${ALBUM_PICTURES.length - notShown.length} of its pictures shown in play${notShown.length ? `, not ${notShown.join(' ')}` : ''}`);
console.log(`Routes end at: ${[...endings].map(([k, v]) => `${k} ×${v.count}`).join(', ') || 'nowhere'}`);
console.log(`Lines run: ${total - unrunCount} of ${total}.${unrunCount ? ` The other ${unrunCount}, by reason${REASONS ? ` (every one in ${REASONS})` : ' (--reasons file lists every one)'}:` : ''}`);
if (unrunCount) {
  const programs = new Map([...reachable, MERGED_SCRIPT].map((stem) => [stem, store.script(lang, stem)]));
  const parkedStems = new Set(contexts.filter((c) => c.parked).map((c) => c.stem));
  const list = unrunReasons({ programs, reached: visited, covered, incomplete: parkedStems });
  const by = new Map();
  for (const r of list) {
    const b = by.get(r.reason) || { lines: 0, places: [] };
    by.set(r.reason, b);
    b.lines += r.lines.length;
    b.places.push(r);
  }
  const groups = [...by].sort((a, b) => (a[1].places[0].dead === b[1].places[0].dead ? b[1].lines - a[1].lines : a[1].places[0].dead ? -1 : 1));
  for (const [reason, b] of groups) {
    console.log(`  ${reason}: ${b.lines} lines in ${b.places.length} places`);
    for (const r of b.places.slice().sort((x, y) => y.lines.length - x.lines.length).slice(0, quiet ? 3 : 8)) console.log(`    ${r.stem}:${r.lines.length > 1 ? `${r.lines[0]}–${r.lines.at(-1)} (${r.lines.length})` : r.lines[0]}  ${r.detail}`);
  }
  if (REASONS) {
    const text = groups.map(([reason, b]) => `${reason}: ${b.lines} lines in ${b.places.length} places\n${b.places.map((r) => `  ${r.stem}: ${r.lines.join(' ')}  — ${r.detail}`).join('\n')}`).join('\n\n');
    writeFileSync(REASONS, `Lines not run in an explore run (${new Date().toISOString().slice(0, 10)}, ${lang}): ${unrunCount} of ${total}\n\n${text}\n`);
  }
}
const byKind = (kind) => [...problems.values()].filter((p) => p.kind === kind);
for (const kind of ['error', 'missing', 'unhandled', 'stub']) {
  const list = byKind(kind);
  console.log(`${{ error: 'Errors', missing: 'Missing files', unhandled: 'Commands not done', stub: 'Stubs run' }[kind]}: ${list.length || 'none'}`);
  for (const p of list.slice(0, 15)) {
    console.log(`  ${p.message} (×${p.count})`);
    if (p.node >= 0) console.log(`    picks: ${pathOf(p.node).slice(-6).join(' → ')}`);
  }
}
if (stuck.length) {
  console.log(`Stuck legs: ${stuck.length}`);
  for (const s of stuck.slice(0, 10)) console.log(`  at ${s.at} ${JSON.stringify(s.wait)} after ${s.action}; picks: ${pathOf(s.node).slice(-6).join(' → ')}\n    last lines: ${s.recent.join(', ')}`);
}
console.log(`Bars that need two picks (a wait left over when command.open runs): ${leftover.size} places${leftover.size ? `: ${[...leftover.keys()].slice(0, 20).join(' ')}${leftover.size > 20 ? ' …' : ''}` : ''}`);
const top = [...visitedStems].sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log(`States per script (most): ${top.map(([s, n]) => `${s} ${n}`).join(', ')}`);
console.log(`Counters with one class / several / kept exact: ${top.slice(0, 6).map(([st]) => `${st} ${keys.split(st).join('/')}`).join(', ')}`);
if (AUDIT) {
  console.log(`Merge audit: ${audit.checked} merged states, ${audit.actions} branches run from each and from the state it was merged into: ${audit.mismatches.length ? `${audit.mismatches.length} differ` : 'all the same'}`);
  for (const m of audit.mismatches.slice(0, 15)) console.log(`  ${m}`);
}
if (diagnose) {
  // which variables take the most values in the scripts with the most states
  for (const [stem] of top.slice(0, 4)) {
    const d = diag.get(stem);
    const list = names.get(stem) || [];
    const varied = list.map((v, i) => [v.name, d.values[i].size]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
    console.log(`In ${stem}: ${d.places.size} places; variables that vary: ${varied.map(([n, c]) => `${n} ${c}`).join(', ')}`);
    console.log(`  counters (classes/values): ${keys.counters(stem).map(([id, n, size]) => `${id} ${n}${size ? `/${size}` : ''}`).join(', ')}`);
  }
}
if (DUMP) writeFileSync(DUMP, JSON.stringify({ covered: [...covered], reached: [...visited], reachable: [...reachable], parked: [...new Set(contexts.filter((c) => c.parked).map((c) => c.stem))], bars: [...barChecks.places], albumShown: [...albumShown], contexts: contexts.map((c) => ({ stem: c.stem, route: c.route, parked: c.parked, legs: c.legs, left: c.items.length })) }));
if (barChecks.differ.length || missingStems.length || stuck.length || audit.mismatches.length || [...problems.values()].length || notShown.length || albumPicked.size < ALBUM_PICTURES.length) process.exitCode = 1;
