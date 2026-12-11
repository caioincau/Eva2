// npm run play-headless: plays the scripts with no screen or sound (scripts/headless-player.mjs) and reports the
// scripts it went through, the errors, the missing files, the notices of the parts not built yet, and every
// command the port doesn't do yet, by name.
//   node scripts/play-headless.mjs [--until t1102] [--frames 60000] [--esc t1100] [--start 0|1|2] [--lang en]
import { createStore } from '../server/store.mjs';
import { FRAME_MS } from '../public/js/core/game.js';
import { play } from './headless-player.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const until = opt('until', 't1102');
const { game, visited, reachedAt, reports } = play(createStore(), {
  lang: opt('lang', 'en'),
  until,
  frames: Number(opt('frames', '60000')),
  esc: opt('esc', null),
  startPick: Number(opt('start', '0')),
});

const count = (list) => {
  const m = new Map();
  for (const x of list) m.set(x, (m.get(x) || 0) + 1);
  return [...m].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
};
console.log(`Frames: ${game.frames} (${((game.frames * FRAME_MS) / 1000).toFixed(0)} s of game time)`);
console.log(`Scripts: ${visited.map((v) => `${v.stem}@${v.frame}`).join(' → ')}`);
console.log(reachedAt !== null ? `Reached ${until} at frame ${reachedAt}.` : `Did not reach ${until}.`);
if (game.ended) console.log('The game ended.');
console.log(`Errors (${reports.error.length}): ${count(reports.error).slice(0, 20).join('; ') || 'none'}`);
console.log(`Missing files (${reports.missing.length}): ${count(reports.missing).slice(0, 20).join('; ') || 'none'}`);
console.log(`Notices: ${count(reports.notice).join('; ') || 'none'}`);
const unhandled = [...game.unhandled].sort((a, b) => b[1] - a[1]);
console.log(`Commands not done yet (${unhandled.length}): ${unhandled.map(([w, n]) => `${w} ×${n}`).join(', ') || 'none'}`);
const stubbed = [...game.stubbed].sort((a, b) => b[1] - a[1]);
console.log(`Stubbed commands run (${stubbed.length}): ${stubbed.map(([w, n]) => `${w} ×${n}`).join(', ') || 'none'}`);
if (reachedAt === null || reports.error.length) process.exitCode = 1;
