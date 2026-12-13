// Writes public/js/flow-data.js: the story's scripts as a chart, for the Pause Panel's flowchart and chapter list.
// A node is a script the `load` lines reach from `t1100`; an edge is a `load` line. The chart runs downward: a
// node's row is one more than its deepest parent's, and its lane is its first parent's, moved right past the lanes
// its earlier siblings took. Game overs stand in the last lane, beside the scene that leads to them.
// `npm run flow` writes the file; `npm run flow -- --check` only says whether the file is what the scripts give
// (npm run verify runs that).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../server/store.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/js/flow-data.js');
const START = 't1100';
const OVER = /^t99\d\d$/; // the game overs; t9999 is their common end and isn't drawn
const ENDINGS = ['t8102', 't8103'];
const LANES = 4;
// The chapter cards: the script that shows each, which a jump to the chapter starts from. (`dai0e` and `daieva`
// close a chapter and come in the same script as the next one's card.)
const CHAPTERS = [
  ['dai0', 't1100'], ['dai1', 't1102b'], ['dai2', 't2100'], ['dai3', 't3100'], ['dai4', 't4100'],
  ['dai5', 't5100'], ['dai6', 't6100'], ['dai7', 't7100'], ['dai8', 't8100'],
];
const PLAIN = new Set(['black', 'white']);

export function buildFlow(store = createStore()) {
  const scripts = store.copies.en.scripts;
  const sizes = store.catalog('en').pictures.event;
  const parsed = (stem) => scripts.get(stem)?.parsed;
  const loadsOf = (stem) => [...new Set(parsed(stem).instructions.filter((i) => i.word === 'load').map((i) => i.args[0].text.toLowerCase()))];
  // the picture a scene is known by: the first full picture its lines name that isn't plain black or white
  const pictureOf = (stem) => {
    for (const i of parsed(stem).instructions) {
      if (!['bmp.load', 'bmp.overlap', 'anime.load', 'anime.lm', 'anime.LoadAndMask'].includes(i.word)) continue;
      const name = i.args[0]?.text.toLowerCase();
      const size = name && sizes[Object.keys(sizes).find((k) => k.toLowerCase() === name)];
      if (name && !PLAIN.has(name) && size && size[0] >= 800 && size[1] >= 436) return name;
    }
    return null;
  };
  // every script reached, in the order a walk from the start first finds it, children in name order
  const order = [];
  const children = new Map();
  const seen = new Set([START]);
  const queue = [START];
  while (queue.length) {
    const stem = queue.shift();
    order.push(stem);
    const next = loadsOf(stem).filter((n) => n !== 't9999' && n !== 'start' && n !== 'tstaff' && parsed(n)).sort();
    children.set(stem, next);
    for (const n of next) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  }
  const parents = new Map(order.map((s) => [s, []]));
  for (const [from, list] of children) for (const to of list) parents.get(to).push(from);
  // rows: one past the deepest parent, worked out until nothing moves (the chart has no loops)
  const row = new Map(order.map((s) => [s, 0]));
  for (let moved = true; moved;) {
    moved = false;
    for (const s of order) {
      const r = Math.max(-1, ...parents.get(s).map((p) => row.get(p))) + 1;
      if (r !== row.get(s)) { row.set(s, r); moved = true; }
    }
  }
  // lanes, down the rows
  const lane = new Map();
  const taken = new Set();
  const place = (s, want) => {
    let l = Math.max(0, Math.min(LANES - 2, want));
    while (taken.has(`${row.get(s)}:${l}`) && l < LANES - 2) l++;
    lane.set(s, l);
    taken.add(`${row.get(s)}:${l}`);
  };
  for (const s of [...order].sort((a, b) => row.get(a) - row.get(b) || a.localeCompare(b))) {
    if (OVER.test(s)) { lane.set(s, LANES - 1); continue; }
    const from = parents.get(s).filter((p) => !OVER.test(p));
    if (!from.length) { place(s, 0); continue; }
    const first = from.reduce((a, b) => (lane.get(a) <= lane.get(b) ? a : b));
    const story = children.get(first).filter((c) => !OVER.test(c));
    place(s, from.length > 1 ? Math.min(...from.map((p) => lane.get(p))) : lane.get(first) + story.indexOf(s));
  }
  // a game over stands on the row after the first scene that leads to it, and no two on one row
  const overRows = new Set();
  for (const s of order.filter((x) => OVER.test(x)).sort()) {
    let r = Math.min(...parents.get(s).map((p) => row.get(p)));
    while (overRows.has(r)) r++;
    overRows.add(r);
    row.set(s, r);
  }
  const chapterOf = (s) => (OVER.test(s) ? -1 : Number(s[1]) - (s < 't1102b' ? 1 : 0));
  const mode = (stem) => {
    const lines = parsed(stem).instructions;
    if (lines.some((i) => i.word === 'command.select')) return 'explore';
    if (lines.some((i) => i.word === 'select' || i.word === 'select.ic')) return 'choice';
    return 'story';
  };
  const nodes = order.map((s) => ({
    stem: s, row: row.get(s), lane: lane.get(s), chapter: chapterOf(s), picture: pictureOf(s), mode: mode(s),
    kind: OVER.test(s) ? 'over' : ENDINGS.includes(s) ? 'end' : CHAPTERS.some(([, c]) => c === s) ? 'card' : 'scene',
  })).sort((a, b) => a.row - b.row || a.lane - b.lane);
  const edges = [];
  for (const [from, list] of children) for (const to of list) edges.push([from, to]);
  edges.sort((a, b) => `${a}`.localeCompare(`${b}`));
  return { chapters: CHAPTERS.map(([card, stem]) => ({ card, stem })), nodes, edges };
}

export function flowText(flow) {
  return [
    '// The story as a chart: written by scripts/build-flow.mjs (npm run flow) from the scripts\' `load` lines. Not edited by hand.',
    '',
    '/** The chapter cards, and the script that shows each. */',
    `export const CHAPTERS = ${JSON.stringify(flow.chapters)};`,
    '',
    '/** The scripts: where each stands on the chart, its chapter (-1: a game over), its kind and the picture it is known by. */',
    `export const NODES = [\n${flow.nodes.map((n) => `  ${JSON.stringify(n)},`).join('\n')}\n];`,
    '',
    '/** The `load` lines: [from, to]. */',
    `export const EDGES = ${JSON.stringify(flow.edges)};`,
    '',
  ].join('\n');
}

// Run as a program, not imported: the path it was started by is followed through its links first (server.mjs),
// or `--check` run through a linked folder would check nothing and pass.
const started = () => {
  try {
    return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (started()) {
  const text = flowText(buildFlow());
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text;
    console.log(same ? 'ok   flow-data.js is what the scripts give' : 'FAIL flow-data.js differs from the scripts: run npm run flow');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, text);
  const flow = buildFlow();
  console.log(`flow-data.js: ${flow.nodes.length} scripts, ${flow.edges.length} loads, ${Math.max(...flow.nodes.map((n) => n.row)) + 1} rows`);
}
