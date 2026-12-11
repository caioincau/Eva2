// Why a command line didn't run in an explorer run. First a static reach over each script's flow, merged with
// `tsystem` as `load` merges it: from the first line, through fall-through, `if` and `loop` targets, and every label
// a reachable line names. A line it doesn't reach can't run in the original either (dead code). A line it reaches
// but no route ran is given what would lead to it: the test that never passed, the pick never made, or the lines
// before it that didn't run. Used by explore-routes.mjs.
import { NAME_ARGS, MERGED_SCRIPT } from '../public/js/core/commands.js';

const EXPRESSION = 3;
const ENDS = new Set(['goto', 'jump', 'return', 'load', 'end', 'stop']);
const counted = (i) => i.op === 'command' || i.op === 'assign' || i.op === 'labelcall';

/** The label names a line gives (goto, call, on.goto, select.goto, on.skip …), lower case. */
export function labelNames(i) {
  if (i.op === 'labelcall') return [i.word.toLowerCase()]; // a bare label name: a call
  if (i.op !== 'command') return [];
  const out = [];
  for (const spec of NAME_ARGS[i.word] || []) {
    if (spec.from !== 'label') continue;
    const last = spec.rest ? i.args.length : spec.arg;
    for (let k = spec.arg; k <= last; k++) if (i.args[k - 1]) out.push(i.args[k - 1].text.toLowerCase());
  }
  return out;
}

/** A script merged with tsystem: one list of { stem, k, ins }, with the labels of both (the script's first). */
function merge(main, sys) {
  const rows = main.instructions.map((ins, k) => ({ stem: main.stem, k, ins, base: 0 }));
  const n = rows.length;
  if (sys && sys !== main) sys.instructions.forEach((ins, k) => rows.push({ stem: sys.stem, k, ins, base: n }));
  const labels = new Map();
  for (const [name, k] of Object.entries(main.labels)) labels.set(name, k);
  if (sys && sys !== main) for (const [name, k] of Object.entries(sys.labels)) if (!labels.has(name)) labels.set(name, n + k);
  return { rows, labels };
}

/** The rows a script's flow reaches from its first line, and for each row the rows that lead to it. */
function reach({ rows, labels }) {
  const seen = new Uint8Array(rows.length);
  const from = rows.map(() => []);
  const todo = [0];
  seen[0] = 1;
  const go = (a, b) => {
    if (b === undefined || b < 0 || b >= rows.length) return;
    from[b].push(a);
    if (!seen[b]) {
      seen[b] = 1;
      todo.push(b);
    }
  };
  while (todo.length) {
    const a = todo.pop();
    const { ins, base } = rows[a];
    const w = ins.op === 'command' ? ins.word : '';
    for (const name of labelNames(ins)) go(a, labels.get(name));
    if (w === 'if' || w === 'loop') go(a, ins.target >= 0 ? base + ins.target : -1);
    const bareLoop = w === 'loop' && ins.args[0]?.type !== EXPRESSION;
    if (!ENDS.has(w) && !bareLoop && ins.op !== 'end') go(a, a + 1);
  }
  return { seen, from };
}

/**
 * The unrun command lines of the scripts reached, in runs of neighbouring lines, each with a reason:
 * [{ stem, lines: [line numbers], reason, detail, dead }]. `covered` holds "stem:index" of every line run;
 * `incomplete` holds the scripts where the search left branches (parked), for the dynamic reasons.
 */
export function unrunReasons({ programs, reached, covered, incomplete = new Set() }) {
  const sys = programs.get(MERGED_SCRIPT);
  const ran = (stem, k) => covered.has(`${stem}:${k}`);
  // static reach of each script, and tsystem's as the union over every script it's merged into
  const statics = new Map();
  const sysSeen = new Set();
  const sysFrom = new Map();
  for (const [stem, p] of programs) {
    if (stem === MERGED_SCRIPT) continue;
    const m = merge(p, sys);
    const r = reach(m);
    statics.set(stem, { m, r });
    m.rows.forEach((row, a) => {
      if (row.stem !== MERGED_SCRIPT || !r.seen[a]) return;
      sysSeen.add(row.k);
      const list = sysFrom.get(row.k) || [];
      for (const b of r.from[a]) list.push({ stem: m.rows[b].stem, k: m.rows[b].k });
      sysFrom.set(row.k, list);
    });
  }
  const reachable = (stem, k) => (stem === MERGED_SCRIPT ? sysSeen.has(k) : !!statics.get(stem)?.r.seen[k]);
  // the lines anywhere that name each label, by script (a tsystem label may be named from any script)
  const namers = new Map(); // `${stem}#${label}` → [{ stem, k }]
  for (const [stem, p] of programs) {
    p.instructions.forEach((ins, k) => {
      for (const name of labelNames(ins)) {
        const owners = p.labels[name] !== undefined ? [stem] : [MERGED_SCRIPT];
        if (stem === MERGED_SCRIPT && p.labels[name] === undefined) owners.length = 0; // a script's label named from tsystem
        for (const o of owners) {
          const key = `${o}#${name}`;
          if (!namers.has(key)) namers.set(key, []);
          namers.get(key).push({ stem, k });
        }
      }
    });
  }
  const sysLabelNamedBy = (name) => {
    // a tsystem line naming a script's own label: every script that has that label
    const out = [];
    sys?.instructions.forEach((ins, k) => { if (labelNames(ins).includes(name)) out.push({ stem: MERGED_SCRIPT, k }); });
    return out;
  };

  const out = [];
  for (const [stem, p] of programs) {
    const ins = p.instructions;
    if (!reached.has(stem) && stem !== MERGED_SCRIPT) {
      const lines = ins.filter(counted).map((i) => i.line);
      if (lines.length) out.push({ stem, lines, reason: 'a script no route reached', detail: '', dead: false });
      continue;
    }
    const labelAt = new Map(Object.entries(p.labels).map(([name, k]) => [k, name]));
    for (let k = 0; k < ins.length; k++) {
      if (!counted(ins[k]) || ran(stem, k)) continue;
      const dead = !reachable(stem, k);
      // a run: this line and the unrun lines after it with the same static standing, up to the next label
      const lines = [];
      let j = k;
      for (; j < ins.length && !ran(stem, j) && !reachable(stem, j) === dead && (j === k || !labelAt.has(j)); j++) if (counted(ins[j])) lines.push(ins[j].line);
      const at = `${stem}:${ins[k].line}`;
      let reason;
      let detail = '';
      const label = labelAt.get(k);
      const prev = ins[k - 1];
      const line = (s, n) => `${s}:${programs.get(s).instructions[n].line}`;
      if (dead) {
        if (label !== undefined) {
          const by = [...(namers.get(`${stem}#${label}`) || []), ...(stem !== MERGED_SCRIPT ? sysLabelNamedBy(label) : [])];
          reason = by.length ? 'dead: a label only dead lines name' : 'dead: a label nothing names';
          detail = `#${label}${by.length ? ` ← ${by.slice(0, 4).map((b) => line(b.stem, b.k)).join(' ')}` : ''}`;
        } else if (prev && prev.op === 'command' && (ENDS.has(prev.word) || (prev.word === 'loop' && prev.args[0]?.type !== EXPRESSION))) {
          reason = 'dead: after a jump, with no label to come in by';
          detail = `after ${prev.word} at ${prev.line}`;
        } else {
          reason = 'dead: under lines that can\'t run';
          detail = at;
        }
      } else {
        const from = stem === MERGED_SCRIPT ? (sysFrom.get(k) || []) : statics.get(stem).r.from[k].map((b) => statics.get(stem).m.rows[b]).map((r) => ({ stem: r.stem, k: r.k }));
        const ranFrom = from.filter((f) => ran(f.stem, f.k));
        const head = ranFrom.map((f) => ({ f, ins: programs.get(f.stem).instructions[f.k] }));
        const test = head.find((h) => h.ins.word === 'if' && h.f.stem === stem && h.f.k === k - 1);
        const past = head.find((h) => h.ins.word === 'if' && h.f.stem === stem && h.ins.target === k);
        const back = head.find((h) => h.ins.word === 'loop' && h.f.stem === stem && h.ins.target === k);
        const round = head.find((h) => h.ins.word === 'loop' && h.f.stem === stem && h.f.k === k - 1);
        const pick = head.find((h) => ['select.goto', 'select.call', 'on.goto', 'on.call'].includes(h.ins.word) && labelNames(h.ins).includes(label));
        const fall = head.find((h) => ['select.goto', 'select.call', 'on.goto', 'on.call'].includes(h.ins.word) && h.f.stem === stem && h.f.k === k - 1);
        const skip = head.find((h) => h.ins.word === 'on.skip');
        if (test) {
          reason = 'a test that never passed on the routes followed';
          detail = `${line(test.f.stem, test.f.k)} if ${test.ins.args[0]?.text ?? ''}`;
        } else if (pick) {
          reason = 'a pick or value never given on the routes followed';
          detail = `${line(pick.f.stem, pick.f.k)} ${pick.ins.word} → #${label}`;
        } else if (skip) {
          reason = 'an Esc skip never taken';
          detail = `${line(skip.f.stem, skip.f.k)} on.skip ${label}`;
        } else if (past) {
          reason = 'the way past a test that always passed on the routes followed';
          detail = `${line(past.f.stem, past.f.k)} if ${past.ins.args[0]?.text ?? ''}`;
        } else if (fall) {
          reason = `the way on after ${fall.ins.word}, which always jumped on the routes followed`;
          detail = line(fall.f.stem, fall.f.k);
        } else if (back) {
          reason = 'a loop that never went round again on the routes followed';
          detail = line(back.f.stem, back.f.k);
        } else if (round) {
          reason = 'the way out of a loop that always went round again on the routes followed';
          detail = line(round.f.stem, round.f.k);
        } else if (ranFrom.length) {
          const h = head[0];
          reason = h.ins.word === 'call' ? 'a call that never returned on the routes followed' : 'the way on after a line that ran';
          detail = `${line(h.f.stem, h.f.k)} ${h.ins.word || h.ins.op}`;
        } else {
          reason = 'only lines that didn\'t run lead here';
          detail = from.slice(0, 3).map((f) => line(f.stem, f.k)).join(' ');
        }
        if (incomplete.has(stem)) detail += ' (the search parked here)';
      }
      out.push({ stem, lines, reason, detail, dead });
      k = j - 1;
    }
  }
  return out;
}
