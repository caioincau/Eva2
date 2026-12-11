// Checks the hint (public/js/hint.js) by playing the game on it: from Start, at every command bar the hint is asked
// and its picks are made with the keys, as a player would make them, and the script they lead to must be the one
// the hint named. A choice of the story's own is picked by the seed, so each seed takes its own route. The play must
// reach the staff roll without a game over, without a hint that finds no way, and without one that takes too long.
// Then every scene is played the same way from its own first line, with the variables a new game has, so the scenes
// of routes those plays did not take are asked too.
//
// The jumps are checked on the first play: the record kept as the game entered each scene (records.js, what the
// Pause Panel's chapter list and flowchart go back to) is loaded into a new game, which is played on the same way
// until it leaves the scene. It must leave for the script the first play left for, with the same variables.
//   node scripts/check-hints.mjs [seeds=3] [lang=en] [--lengths]
import { createStore } from '../server/store.mjs';
import { scriptWithLines } from '../server/line-map.mjs';
import { Game, FRAME_MS } from '../public/js/core/game.js';
import { KEY } from '../public/js/core/panels.js';
import { findHint, staleBar } from '../public/js/hint.js';
import { Records, isStory } from '../public/js/records.js';

const seeds = Number(process.argv[2]) || 3;
const lang = process.argv[3] || 'en';
const store = createStore();
const SLOW_MS = 4000; // the page's budget for a hint
const MAX_TICKS = 3_000_000;
const scripts = new Map(); // one object a script, as the page's loader gives: the game keeps a program per object
const script = (stem) => {
  const key = String(stem).toLowerCase();
  if (!scripts.has(key)) scripts.set(key, scriptWithLines(store, stem));
  return scripts.get(key);
};

const hashOf = (seed, stem) => [...String(stem).toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 0x7fffffff, seed * 7919 + 1);

/**
 * A play from `start`: the whole game from tinit, or one script until it leaves it, from its first line or, given
 * `record`, from that record loaded as a jump loads it.
 */
async function playOn(seed, start = 'tinit', record = null, fewest = true) {
  const whole = start === 'tinit';
  const clock = { now: 0 };
  const errors = [];
  let state = seed;
  const rnd = (n) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * n);
  };
  const env = {
    now: () => clock.now, ready: () => true, script, report: (kind, text) => { if (kind === 'error') errors.push(text); }, measure: (t) => t.length * 13, random: () => rnd(1000) / 1000,
    storage: { get: () => null, set() {}, remove() {} },
    entered: (name, rec) => { // as the page keeps it, read back from what was stored
      records.entered(name, rec, game.vars.builtins);
      const kept = new Records(kept_).entry(name);
      if (kept) out.entries.push(kept);
    },
  };
  const held = new Map();
  const kept_ = { get: (k) => held.get(k) ?? null, set: (k, v) => held.set(k, v), remove: (k) => held.delete(k), keys: () => [...held.keys()] };
  const records = new Records(kept_);
  const out = { seed, scripts: [], entries: [], lengths: [], hints: 0, kinds: {}, longest: 0, slowest: 0, problems: [] };
  const game = new Game({ lang, catalog: store.catalog('en'), env, settings: { typing: 1, extras: true } });
  if (!record) game.start(start);
  else if (!game.resume(record)) out.problems.push(`the record of ${start} doesn't fit its script`);
  let plan = []; // the picks still to make: { kind: 'bar' | 'select', k }
  let expect = null;
  let stem = null;
  let led = false; // the last picks were a hint's, not a choice of the story's own
  const before = () => game.program?.ins[game.pc - 1]?.ins.word;
  for (let tick = 0; tick < MAX_TICKS && !game.ended; tick++) {
    const now = game.program?.stem;
    if (now !== stem) {
      if (expect && now.toLowerCase() !== expect.toLowerCase()) out.problems.push(`${stem}: the hint named ${expect}, the picks led to ${now}`);
      if (plan.length) out.problems.push(`${stem}: left for ${now} with ${plan.length} of the hint's picks unmade`);
      plan = [];
      expect = null;
      stem = now;
      state = hashOf(seed, now); // the story's own choices are picked the same way from each script's first line
      out.scripts.push(now);
      if (/^t99/i.test(now) && (whole || led)) out.problems.push(`game over ${now} after ${out.scripts.at(-2)}`);
      if (now === 'tstaff' || (!whole && out.scripts.length > 1)) break;
    }
    const input = { keys: [] };
    if (game.inFrames) {
      const sel = game.select;
      const bar = game.bar;
      const sp = game.startPanel;
      const atSelect = sel.state === 1 && (before() === 'select' || before() === 'select.ic');
      const atBar = bar.state === 1 && !bar.press && sel.state === 0 && before() === 'command.select';
      const stale = staleBar(game); // the bar takes a first pick that only ends the wait it came up in
      if ((atSelect || atBar || stale) && !plan.length) {
        const started = Date.now();
        const hint = await findHint(game, { script, budget: 60000, pause: async () => {}, fewest });
        const took = Date.now() - started;
        out.hints++;
        out.kinds[hint.kind] = (out.kinds[hint.kind] || 0) + 1;
        out.slowest = Math.max(out.slowest, took);
        if (took > SLOW_MS) out.problems.push(`${stem}: a hint took ${took} ms`);
        if (hint.kind === 'steps') {
          out.longest = Math.max(out.longest, hint.steps.length);
          out.lengths.push(`${stem}:${hint.steps.length}`);
          expect = hint.to;
          led = true;
          plan = hint.steps.flatMap((s) => [...(s.verb >= 0 ? [{ kind: 'bar', k: s.verb }] : []), ...s.items.map((t) => ({ kind: 'select', k: t.k }))]);
          if (atSelect && plan[0]?.kind === 'bar') plan.unshift({ kind: 'cancel' }); // the hint starts from the bar the open choice goes back to
        } else if (hint.kind === 'choice' && atSelect) {
          plan = [{ kind: 'select', k: rnd(sel.items.length) }];
          led = false;
        }
        else {
          out.problems.push(`${stem}: hint ${hint.kind} at a ${atSelect ? 'choice' : 'command bar'}`);
          break;
        }
      }
      if (atSelect) {
        const want = plan[0];
        if (want?.kind === 'cancel') {
          input.rclick = true;
          plan.shift();
        } else if (want?.kind !== 'select') {
          out.problems.push(`${stem}: a choice opened where the hint has ${want?.kind || 'nothing'}`);
          break;
        } else if (sel.highlight < want.k) input.keys.push(KEY.down);
        else if (sel.highlight > want.k) input.keys.push(KEY.up);
        else {
          input.enter = true;
          plan.shift();
        }
      } else if (atBar || stale) {
        const want = plan[0];
        if (want?.kind !== 'bar') {
          out.problems.push(`${stem}: the command bar where the hint has ${want?.kind || 'nothing'}`);
          break;
        }
        if (bar.row.highlight !== want.k) input.keys.push(bar.row.highlight < want.k ? KEY.right : KEY.left);
        else {
          input.enter = true;
          if (atBar) plan.shift();
        }
      } else if (sp.state === 1 && !sp.press) {
        if (sp.row.highlight !== 0) input.keys.push(sp.row.highlight < 0 ? KEY.down : KEY.up);
        else input.enter = true;
      } else if (game.album.holds() || game.systemPanel.holds()) input.esc = true;
      else if (sel.state === 0 && bar.state === 0) input.click = true;
    }
    game.tick(input);
    clock.now += FRAME_MS;
  }
  for (const e of errors.slice(0, 5)) out.problems.push(`error: ${e}`);
  if (whole && stem !== 'tstaff' && !out.problems.length) out.problems.push(`stopped in ${stem} before the staff roll (ended: ${game.ended}, wait: ${JSON.stringify(game.wait)}, select ${game.select.state}, bar ${game.bar.state}, line ${game.program.ins[game.pc]?.ins.line})`);
  return out;
}

let failed = false;
let first = null;
for (let seed = 1; seed <= seeds; seed++) {
  const r = await playOn(seed);
  first ??= r;
  const kinds = Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(', ');
  console.log(`seed ${seed}: ${r.scripts.length} scripts to ${r.scripts.at(-1)}, ${r.hints} hints (${kinds}), longest ${r.longest} steps, slowest ${r.slowest} ms`);
  if (process.argv.includes('--lengths')) console.log(`  steps: ${r.lengths.join(' ')}`);
  for (const p of r.problems) console.log(`  PROBLEM ${p}`);
  if (r.problems.length) failed = true;
}
// the rougher way a hint falls back on when the fewest picks take too long: a whole play on it alone
{
  const r = await playOn(1, 'tinit', null, false);
  console.log(`the rougher way alone: ${r.scripts.length} scripts to ${r.scripts.at(-1)}, longest ${r.longest} steps, slowest ${r.slowest} ms`);
  for (const p of r.problems) console.log(`  PROBLEM (rougher way) ${p}`);
  if (r.problems.length) failed = true;
}
// every scene from its own first line, so the routes those plays did not take are asked for a hint too
const scenes = [...store.copies.en.scripts.keys()].filter((stem) => /^t[1-8]\d/i.test(stem)).sort();
const totals = { scenes: 0, hints: 0, longest: 0, slowest: 0, at: '' };
for (const stem of scenes) {
  const r = await playOn(7, stem);
  totals.scenes++;
  totals.hints += r.hints;
  if (r.longest > totals.longest) Object.assign(totals, { longest: r.longest, at: stem });
  totals.slowest = Math.max(totals.slowest, r.slowest);
  if (r.scripts.length < 2 && !r.problems.length) r.problems.push('did not leave the scene');
  for (const p of r.problems) console.log(`  PROBLEM ${stem}: ${p}`);
  if (r.problems.length) failed = true;
}
console.log(`each scene from its first line: ${totals.scenes} scenes, ${totals.hints} hints, longest ${totals.longest} steps (${totals.at}), slowest ${totals.slowest} ms`);
// the jumps: each scene of the first play entered again from its record
let jumps = 0;
for (let k = 0; k + 1 < first.entries.length; k++) {
  const from = first.entries[k];
  const next = first.entries[k + 1];
  if (!isStory(from.stem)) continue;
  const r = await playOn(first.seed, from.stem, from);
  jumps++;
  const problems = [...r.problems];
  const got = r.entries[0];
  if (!got) problems.push('no script entered after it');
  else if (got.stem.toLowerCase() !== next.stem.toLowerCase()) problems.push(`left for ${got.stem}, the first play for ${next.stem}`);
  else if (JSON.stringify(got) !== JSON.stringify(next)) {
    const was = new Map(next.vars.map((v) => [JSON.stringify(v[0] ?? v.name ?? v), JSON.stringify(v)]));
    const differ = got.vars.filter((v) => was.get(JSON.stringify(v[0] ?? v.name ?? v)) !== JSON.stringify(v)).slice(0, 4).map((v) => JSON.stringify(v));
    problems.push(`entered ${got.stem} with another record than the first play's${differ.length ? `: ${differ.join(' ')}` : ''}`);
  }
  for (const p of problems) console.log(`  PROBLEM jump to ${from.stem}: ${p}`);
  if (problems.length) failed = true;
}
console.log(`jumps: ${jumps} scenes of the first play entered again from their records, each leaving as the play did`);
console.log(failed ? 'Hints: problems found.' : 'Hints: every play reached the staff roll on the hints alone.');
process.exit(failed ? 1 : 0);
