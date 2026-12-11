// Which variable values the route explorer (explore-routes.mjs) can treat as the same.
//
// Many variables are counters: "how many times has the player looked at this". The scripts only add to them, set
// them to constants and compare them with constants (or print them). Past the largest constant such a counter is
// compared with, its exact value can't change where the script goes: every comparison comes out the same, and
// adding to it keeps it past. So in a state's key the value is capped at that constant + 1; the run itself keeps
// the exact value. A counter never compared with anything drops out of the key.
//
// Anything else keeps a variable exact: subtracting from it, arithmetic with other variables, an index that isn't
// a number, any use as a command's argument except `print`. Built-ins (which last the whole game) are judged over
// every script; a script's own variables over that script with tsystem.
import { evaluate, splitAssignment } from '../public/js/core/expr.js';
import { MERGED_SCRIPT } from '../public/js/core/commands.js';

const TOKEN = /\s*(\d+|[A-Za-z_][\w.]*(?:\[[^\]]*\])?|==|!=|>=|<=|&&|\|\||[-+*/%<>=()!,])/gy;
const COMPARE = new Set(['==', '!=', '>=', '<=', '>', '<', '=']);
const BOOL_EDGE = new Set([undefined, '(', ')', '&&', '||', '!']);

/** Texts the tokenizer stopped short in (text → the rest), for the report: whatever they read goes unseen. */
export const unparsed = new Map();

function tokens(text) {
  text = text.split(';')[0];
  const out = [];
  TOKEN.lastIndex = 0;
  let at = 0;
  let m;
  while (at < text.length && (m = TOKEN.exec(text))) {
    out.push(m[1]);
    at = TOKEN.lastIndex;
  }
  const rest = text.slice(at).trim();
  if (rest) unparsed.set(text, rest);
  return out;
}

const isNumber = (t) => /^\d+$/.test(t ?? '');
const isName = (t) => /^[A-Za-z_]/.test(t ?? '');

/** `name` or `name[3]` → { base, index, raw }; index is null for a whole variable, '*' when not a number. */
function ref(t) {
  const m = /^([A-Za-z_][\w.]*)(?:\[([^\]]*)\])?$/.exec(t);
  if (!m) return null;
  const base = m[1].toLowerCase();
  if (m[2] === undefined) return { base, index: null, raw: '' };
  const raw = m[2].replace(/\s+/g, '').toLowerCase();
  return { base, index: /^\d+$/.test(raw) ? Number(raw) : '*', raw };
}

class Uses {
  constructor() {
    this.map = new Map(); // base or base[i] → { exact, max }
  }

  entry(k) {
    let e = this.map.get(k);
    if (!e) this.map.set(k, (e = { exact: false, max: -Infinity }));
    return e;
  }

  // an element under a variable index (`a[c1]`) counts for every element: `a[*]`
  key(r) {
    return r.index === null ? r.base : `${r.base}[${r.index}]`;
  }

  exact(r) {
    this.entry(this.key(r)).exact = true;
  }

  constant(r, n) {
    const e = this.entry(this.key(r));
    e.max = Math.max(e.max, n);
  }

  touch(r) {
    this.entry(this.key(r));
  }
}

/** Every name a text reads, those inside an index too: `a[c1+1]` → a[c1+1], c1. */
function namesIn(text) {
  const out = [];
  for (const t of tokens(text)) {
    if (!isName(t)) continue;
    out.push(t);
    const r = ref(t);
    if (r?.index === '*') out.push(...namesIn(r.raw));
  }
  return out;
}

/** The names inside the indexes in a token list: read for their exact value. */
const indexNames = (t) => t.flatMap((x) => (isName(x) && ref(x)?.index === '*' ? namesIn(ref(x).raw) : []));

/** Reads one script's lines into `uses`; `known(base)` tells which names are variables. */
function readScript(parsed, uses, known) {
  for (const ins of parsed.instructions) {
    if (ins.op === 'assign') {
      const parts = splitAssignment(ins.expr);
      if (!parts || ins.expr.includes('"')) continue; // text into a text variable
      const target = ref(parts.target.trim());
      if (!target || !known(target.base)) continue;
      const t = tokens(parts.value);
      const same = (x) => x && ref(x)?.base === target.base && ref(x)?.raw === target.raw;
      // the indexes, the target's (a[c1]=…) and those on the right, are read for their exact value
      const indexes = [...(target.index === '*' ? namesIn(target.raw) : []), ...indexNames(t)];
      for (const x of indexes) if (known(ref(x).base)) uses.exact(ref(x));
      if (t.length === 3 && same(t[0]) && t[1] === '+' && isNumber(t[2])) uses.touch(target);
      else if (t.length === 3 && isNumber(t[0]) && t[1] === '+' && same(t[2])) uses.touch(target);
      else {
        // a value from elsewhere just resets the target, which keeps capping sound; one built from the target
        // itself (a decrement, a product) needs its exact value. Whatever the right side reads flows on: exact.
        if (t.some(same)) uses.exact(target);
        else uses.touch(target);
        for (const x of t) if (isName(x) && known(ref(x).base) && !same(x)) uses.exact(ref(x));
      }
      continue;
    }
    if (ins.op !== 'command') continue;
    if (ins.word === 'print') continue; // shown, not tested
    if ((ins.word === 'if' || ins.word === 'loop') && ins.args[0]?.type === 3) {
      const t = tokens(ins.args[0].text);
      for (const x of indexNames(t)) if (known(ref(x).base)) uses.exact(ref(x));
      t.forEach((x, k) => {
        if (!isName(x) || !known(ref(x).base)) return;
        const r = ref(x);
        if (COMPARE.has(t[k + 1]) && isNumber(t[k + 2]) && BOOL_EDGE.has(t[k + 3])) {
          uses.constant(r, Number(t[k + 2]));
          if (t[k + 1] === '=') uses.constant(r, 0); // `if x=1` reads as `if x`
        } else if (COMPARE.has(t[k - 1]) && isNumber(t[k - 2]) && BOOL_EDGE.has(t[k + 1])) {
          uses.constant(r, Number(t[k - 2]));
        } else if (BOOL_EDGE.has(t[k - 1]) && BOOL_EDGE.has(t[k + 1])) {
          uses.constant(r, 0); // tested for being 0
        } else uses.exact(r);
      });
      continue;
    }
    for (const a of ins.args || []) {
      if (a.type === 2) continue;
      for (const x of namesIn(a.text)) if (known(ref(x).base)) uses.exact(ref(x));
    }
  }
}

// ---- counters: which of their values the route can tell apart ----
//
// A capped counter's tests and the assignments to it can be run for each of its values on their own. A test (an
// `if` on the counter and nothing else) is followed from its line through lines that only show things, further
// tests of the counter, assignments to it and constants assigned to other variables, to where it leaves: a
// `return`, the script's end, or the first other line. Its outcome for a value is where it leaves and what it set
// on the way. Two values are alike when every test gives them the same outcome, and every test and every
// assignment to the counter takes them to values that are alike again (partition refinement). The value's class
// steers the route and goes in the route key. Within a class the value only changes what the counter's own tests
// show, and it changes along the route on its own, so the explorer follows a route once for each value of each
// counter (keyParts' `counters`), not for every combination. A counter tested together with anything else, in a
// loop, or set from another variable keeps its value in the route key.

const NOT_INERT = /^(goto|jump|call|return|load|end|stop|if|loop|random|select(\..*)?|command\..*|startpanel\..*|systempanel\..*|saveload\..*|album\..*|savepoint|on\..*)$/;

const idOf = (r) => (r.index === null ? r.base : `${r.base}[${r.index}]`);
const sameRef = (a, b) => !!a && !!b && a.base === b.base && a.raw === b.raw;
const NOBODY = { base: '\0', raw: '' };

/** `text` with the counter `r0` at `v`; undefined if it reads anything else. */
function evalWith(text, r0, v) {
  let unknown = false;
  const value = evaluate(text, (name) => {
    if (/^\d+$/.test(name)) return Number(name);
    if (sameRef(ref(name), r0)) return v;
    unknown = true;
    return 0;
  });
  return unknown ? undefined : value;
}

/**
 * Runs line k of a merged program (a test of r0, or an assignment to it) with the counter at v, on through what
 * only shows things: { out, at, next, lines }, or null where it can't be followed.
 */
function runTest(list, k, r0, v, capv) {
  let x = v;
  const set = [];
  const lines = [];
  const been = new Set();
  const leave = (at) => ({ out: `${at} ${set.join(',')}`, at, next: x, lines });
  for (let j = k; ; ) {
    const e = list[j];
    if (!e) return leave('end');
    if (been.has(`${j}:${x}`)) return null;
    been.add(`${j}:${x}`);
    const y = e.ins;
    let to = j + 1;
    if (y.op === 'command' && y.word === 'if' && y.args[0]?.type === 3) {
      const c = evalWith(y.args[0].text, r0, x);
      if (c === undefined) return j === k ? null : leave(`@${j}`);
      if (j !== k) lines.push(j);
      if (!c) to = y.target < 0 ? e.end : e.base + y.target;
    } else if (y.op === 'command' && y.word === 'return') {
      lines.push(j); // which `return` it leaves by may differ, not where it goes
      return leave('return');
    } else if (y.op === 'assign') {
      const parts = splitAssignment(y.expr);
      const t = parts && ref(parts.target.trim());
      if (!t || y.expr.includes('"')) return leave(`@${j}`);
      if (sameRef(t, r0)) {
        const n = evalWith(parts.value, r0, x);
        if (n === undefined) return null;
        x = capv(n);
      } else {
        const n = t.index === '*' ? undefined : evalWith(parts.value, NOBODY, 0);
        if (n === undefined) return leave(`@${j}`);
        set.push(`${idOf(t)}=${n}`);
      }
      lines.push(j);
    } else if (y.op === 'command' && !NOT_INERT.test(y.word)) {
      lines.push(j);
    } else return leave(`@${j}`);
    if (to >= e.end) return leave('end');
    j = to;
  }
}

const DECISION_WORDS = new Set(['select', 'select.ic', 'command.select', 'startpanel.select', 'random']);

/**
 * The classes of one counter's values over `items` ([{ program, graph, tests: [{ j, r0 }], assigns: [{ j, r0 }] }],
 * one per script it lives in): { classOf: value → class, count, lines }, or null to keep its value.
 *
 * An assignment runs on through the tests that follow it, as one step (`count=count+1` then `if count==1 …`). A
 * test counts on its own where some path from a decision, the script's start or an Esc target reaches it without
 * going through an assignment to the counter.
 */
function classify(items, cap) {
  const capv = (x) => (x > cap ? cap : x);
  const domain = new Set([0]);
  const todo = [0];
  const add = (n) => {
    if (domain.has(n)) return true;
    if (domain.size >= 64 || !Number.isInteger(n)) return false;
    domain.add(n);
    todo.push(n);
    return true;
  };
  for (const item of items) {
    item.testRuns = item.tests.map(() => new Map());
    item.assignRuns = item.assigns.map(() => new Map());
  }
  while (todo.length) {
    const v = todo.pop();
    for (const item of items) {
      for (const [list, runs] of [[item.tests, item.testRuns], [item.assigns, item.assignRuns]]) {
        for (let i = 0; i < list.length; i++) {
          const r = runTest(item.program.ins, list[i].j, list[i].r0, v, capv);
          if (!r || !add(r.next)) return null;
          runs[i].set(v, r);
        }
      }
    }
  }
  const observed = [];
  const lines = new Set();
  for (const item of items) {
    const { succ } = item.graph;
    const RET = item.program.ins.length;
    const SKIP = RET + 1;
    const assignAt = new Map(item.assigns.map((a, i) => [a.j, i]));
    const testAt = new Map(item.tests.map((t, i) => [t.j, i]));
    const seen = new Uint8Array(succ.length);
    const next = [0, ...succ[SKIP]];
    item.program.ins.forEach((e, j) => e.ins.op === 'command' && DECISION_WORDS.has(e.ins.word) && next.push(...succ[j]));
    const raw = new Set();
    while (next.length) {
      const j = next.pop();
      if (seen[j]) continue;
      seen[j] = 1;
      if (assignAt.has(j)) {
        for (const r of item.assignRuns[assignAt.get(j)].values()) {
          if (r.at === 'return') next.push(RET);
          else if (r.at !== 'end') next.push(Number(r.at.slice(1)));
        }
        continue;
      }
      if (testAt.has(j)) raw.add(testAt.get(j));
      next.push(...succ[j]);
    }
    for (const i of raw) observed.push(item.testRuns[i]);
    observed.push(...item.assignRuns);
    for (const runs of [...item.testRuns, ...item.assignRuns]) {
      for (const r of runs.values()) for (const j of r.lines) {
        const e = item.program.ins[j];
        lines.add(`${e.stem}:${j - e.base}`);
      }
    }
  }
  const values = [...domain].sort((a, b) => a - b);
  const renumber = (sig) => {
    const ids = new Map();
    return new Map(values.map((v) => {
      const s = sig(v);
      if (!ids.has(s)) ids.set(s, ids.size);
      return [v, ids.get(s)];
    }));
  };
  let cls = renumber((v) => observed.map((m) => m.get(v).out).join('\n'));
  for (;;) {
    const was = cls;
    cls = renumber((v) => [was.get(v), ...observed.map((m) => was.get(m.get(v).next))].join(' '));
    if (new Set(cls.values()).size === new Set(was.values()).size) break;
  }
  return { classOf: cls, count: new Set(cls.values()).size, lines };
}

/** The tests of and assignments to the candidate counters in a merged program, by base; and the ids kept exact. */
function collectCounters(program, isCandidate) {
  const bases = new Map(); // base → { tests: [{ j, r0 }], assigns: [{ j, r0 }] }
  const exact = new Set(); // ids
  const of = (base) => {
    if (!bases.has(base)) bases.set(base, { tests: [], assigns: [] });
    return bases.get(base);
  };
  program.ins.forEach(({ ins: x }, j) => {
    if (x.op === 'command' && (x.word === 'if' || x.word === 'loop') && x.args[0]?.type === 3) {
      const names = namesIn(x.args[0].text).map(ref).filter(Boolean);
      for (const c of names.filter(isCandidate)) {
        const inIndex = new Set(c.index === '*' ? namesIn(c.raw).map((n) => ref(n).base) : []);
        if (x.word === 'if' && names.every((n) => sameRef(n, c) || inIndex.has(n.base))) of(c.base).tests.push({ j, r0: c });
        else exact.add(idOf(c));
      }
    } else if (x.op === 'assign' && !x.expr.includes('"')) {
      const parts = splitAssignment(x.expr);
      const t = parts && ref(parts.target.trim());
      if (t && isCandidate(t)) of(t.base).assigns.push({ j, r0: t });
    }
  });
  return { bases, exact };
}

// ---- liveness: which variables can still be read, in a way that matters, from a line on ----
//
// Backward over each script with tsystem merged in (as Game.programOf builds it). The lines after a line are the
// next one, a goto's label, both ways of an if or loop, a call's label (and every return goes back to every call),
// the labels of on.goto / select.goto, the bar's calls into TSYSTEM and TSYSTEM_END, an Esc's skip target from
// anywhere, and a load's script, for the built-ins. A variable is read by a test, by a command's argument (not
// print), or by the right side of an assignment whose target is itself live; an assignment to a whole variable
// ends its life. Over-counting is safe: a variable wrongly thought live only keeps states apart.

function mergedProgram(store, lang, stem) {
  const main = store.script(lang, stem);
  const merged = store.script(lang, MERGED_SCRIPT);
  const parts = main === merged ? [main] : [main, merged];
  const ins = [];
  const labels = {};
  for (const part of parts) {
    const base = ins.length;
    for (const x of part.instructions) ins.push({ ins: x, base, stem: part.stem, end: base + part.instructions.length });
    for (const [name, k] of Object.entries(part.labels)) if (!(name in labels)) labels[name] = base + k;
  }
  return { ins, labels, parts };
}

const DEFINES = { select: 'select.number', 'select.ic': 'select.number', 'command.select': 'command.number', random: 'rand', 'startpanel.select': 'startpanel.number' };

/**
 * One script's lines as a graph, with each line's effect as bit masks over its variables (`index`: name → bit).
 * Two extra nodes: every return goes to one hub that leads back to every call, and every line leads to one hub
 * for the skip targets, since an Esc can jump to them from any wait.
 */
function buildGraph(program, index, words) {
  const { ins, labels } = program;
  const n = ins.length;
  const RET = n;
  const SKIP = n + 1;
  const label = (name) => labels[String(name).toLowerCase()];
  const mask = () => new Uint32Array(words);
  const bitsOf = (text, into) => {
    for (const t of namesIn(text)) {
      const b = index.get(ref(t).base);
      if (b !== undefined) into[b >> 5] |= 1 << (b & 31);
    }
    return into;
  };
  const succ = Array.from({ length: n + 2 }, () => []);
  const node = []; // per line: { kind: 'assign' | 'use' | 'load' | 'pass', target, kill, use, load }
  const returnSites = [];
  const skipEntries = [];
  ins.forEach(({ ins: x, base }, k) => {
    const next = () => k + 1 < n && succ[k].push(k + 1);
    const to = (l) => { const t = label(l); if (t !== undefined) succ[k].push(t); };
    let effect = { kind: 'pass' };
    if (x.op === 'assign') {
      next();
      const parts = splitAssignment(x.expr);
      const target = parts && ref(parts.target.trim());
      const b = target && index.get(target.base);
      if (b !== undefined && !x.expr.includes('"')) {
        const use = bitsOf(parts.value, mask());
        if (target.index === '*') bitsOf(target.raw, use);
        effect = { kind: 'assign', target: b, kill: target.index === null, use };
      } else if (b !== undefined) effect = { kind: 'assign', target: b, kill: target.index === null, use: mask() };
    } else if (x.op === 'labelcall') {
      to(x.word);
      returnSites.push(k + 1);
    } else if (x.op === 'command') {
      const a = x.args || [];
      switch (x.word) {
        case 'goto': case 'jump': to(a[0]?.text); break;
        case 'call': to(a[0]?.text); returnSites.push(k + 1); break;
        case 'return': succ[k].push(RET); break;
        case 'end': case 'stop': break;
        case 'if': case 'loop': next(); if (x.target >= 0) succ[k].push(base + x.target); break;
        case 'on.goto': case 'on.call': a.slice(1).forEach((l) => to(l.text)); next(); if (x.word === 'on.call') returnSites.push(k + 1); break;
        case 'select.goto': case 'select.call': a.forEach((l) => to(l.text)); next(); if (x.word === 'select.call') returnSites.push(k + 1); break;
        case 'command.close': next(); to('TSYSTEM'); to('TSYSTEM_END'); returnSites.push(k + 1); break;
        case 'on.skip': if (a[0]) { const t = label(a[0].text); if (t !== undefined) skipEntries.push(t); } next(); break;
        case 'load': if (a[0] && a[0].type !== 3) effect = { kind: 'load', load: a[0].text.toLowerCase() }; break;
        default: next();
      }
      if (effect.kind === 'pass' && x.word !== 'print') {
        const use = mask();
        for (const arg of a) if (arg.type !== 2) bitsOf(arg.text, use);
        const kill = mask();
        const d = DEFINES[x.word] && index.get(DEFINES[x.word]);
        if (d !== undefined && d !== null) kill[d >> 5] |= 1 << (d & 31);
        effect = { kind: 'use', use, kill };
      }
    } else if (x.op !== 'end') next();
    node.push(effect);
  }
  );
  succ[RET].push(...returnSites);
  if (skipEntries.length) {
    for (let k = 0; k < n; k++) succ[k].push(SKIP);
    succ[SKIP].push(...skipEntries);
  }
  node.push({ kind: 'pass' }, { kind: 'pass' });
  const pred = Array.from({ length: n + 2 }, () => []);
  succ.forEach((list, k) => list.forEach((t) => pred[t].push(k)));
  return { n: n + 2, succ, pred, node };
}

/** Backward liveness over one graph; `entryMask(stem)` gives the built-ins live at a loaded script's start. */
function solve(graph, words, entryMask) {
  const { n, succ, pred, node } = graph;
  const live = new Uint32Array(n * words);
  const out = new Uint32Array(words);
  const work = [];
  const queued = new Uint8Array(n);
  for (let k = n - 1; k >= 0; k--) { work.push(k); queued[k] = 1; }
  while (work.length) {
    const k = work.pop();
    queued[k] = 0;
    out.fill(0);
    for (const t of succ[k]) for (let w = 0; w < words; w++) out[w] |= live[t * words + w];
    const e = node[k];
    if (e.kind === 'load') {
      out.fill(0);
      const m = entryMask(e.load);
      if (m) for (let w = 0; w < words; w++) out[w] = m[w] || 0;
    } else if (e.kind === 'assign') {
      const on = (out[e.target >> 5] >>> (e.target & 31)) & 1;
      if (e.kill) out[e.target >> 5] &= ~(1 << (e.target & 31));
      if (on) for (let w = 0; w < words; w++) out[w] |= e.use[w];
    } else if (e.kind === 'use') {
      for (let w = 0; w < words; w++) out[w] = (out[w] & ~e.kill[w]) | e.use[w];
    }
    let same = true;
    for (let w = 0; w < words; w++) if (live[k * words + w] !== out[w]) { same = false; break; }
    if (same) continue;
    live.set(out, k * words);
    for (const p of pred[k]) if (!queued[p]) { queued[p] = 1; work.push(p); }
  }
  return live;
}

/**
 * Builds the key's value mapping. `builtins` are the built-in variables' names.
 * Returns keyParts(stem, pc, vars), the two parts of a state's key, and live(stem, pc, name).
 */
export function routeKeys(store, lang, builtins) {
  const builtinSet = new Set(builtins.map((n) => n.toLowerCase()));
  const global = new Uses();
  const perStem = new Map();
  const ownOf = new Map();
  const tsystem = store.script(lang, MERGED_SCRIPT);
  for (const [stem] of store.copies[lang].scripts) {
    const parsed = store.script(lang, stem);
    readScript(parsed, global, (b) => builtinSet.has(b));
    const own = new Set([...parsed.decls, ...(tsystem && parsed !== tsystem ? tsystem.decls : [])].map((d) => ref(d.text.split(';')[0].trim().replace(/^\./, '').split('=')[0].trim())?.base).filter(Boolean));
    ownOf.set(stem, own);
    const uses = new Uses();
    readScript(parsed, uses, (b) => own.has(b) && !builtinSet.has(b));
    if (tsystem && parsed !== tsystem) readScript(tsystem, uses, (b) => own.has(b) && !builtinSet.has(b));
    perStem.set(stem, uses);
  }

  const cap = (uses, k, v, any) => {
    const e = uses.map.get(k);
    if (!e && !any) return null; // never used: drops out
    if (e?.exact || any?.exact || typeof v !== 'number') return v;
    const max = Math.max(e?.max ?? -Infinity, any?.max ?? -Infinity);
    if (max === -Infinity) return null;
    return v > max ? max + 1 : v;
  };
  // a counter is a candidate where its values are capped; its classes are worked out when first needed
  const candidate = (uses, r) => {
    if (uses.map.get(r.base)?.exact) return false;
    const e = uses.map.get(idOf(r));
    return !!e && !e.exact && e.max !== -Infinity;
  };
  const inertLines = new Set();
  const collected = new Map(); // scope|stem → collectCounters' result
  const collectedIn = (scope, stem) => {
    const key = `${scope}|${stem}`;
    if (!collected.has(key)) {
      const { program } = graphs.get(stem);
      const own = ownOf.get(stem);
      const uses = perStem.get(stem);
      const isCandidate = scope === '' ? (r) => builtinSet.has(r.base) && candidate(global, r) : (r) => own.has(r.base) && !builtinSet.has(r.base) && candidate(uses, r);
      collected.set(key, collectCounters(program, isCandidate));
    }
    return collected.get(key);
  };
  const models = new Map(); // scope|id → classify's result or null
  /** The classes of counter `base` (element `i`, or null for a whole variable) in scope '' (built-ins) or a stem. */
  const modelOf = (scope, uses, base, i) => {
    const id = i === null ? base : `${base}[${i}]`;
    const key = `${scope}|${id}`;
    if (models.has(key)) return models.get(key);
    let model = null;
    const fits = (r) => (i === null ? r.index === null : r.index === i || r.index === '*');
    const stems = scope === '' ? [...graphs.keys()] : [scope];
    const items = [];
    let exact = false;
    for (const stem of stems) {
      const found = collectedIn(scope, stem);
      if (found.exact.has(id) || found.exact.has(`${base}[*]`) || found.exact.has(base)) exact = true;
      const b = found.bases.get(base);
      if (b) items.push({ program: graphs.get(stem).program, graph: graphs.get(stem).graph, tests: b.tests.filter((t) => fits(t.r0)), assigns: b.assigns.filter((a) => fits(a.r0)) });
    }
    const e = uses.map.get(id);
    const any = i === null ? null : uses.map.get(`${base}[*]`);
    const max = Math.max(e?.max ?? -Infinity, any?.max ?? -Infinity);
    if (!exact && max !== -Infinity) model = classify(items, max + 1);
    if (model) for (const l of model.lines) inertLines.add(l);
    models.set(key, model);
    return model;
  };

  const summary = { exact: 0, capped: 0 };
  for (const e of global.map.values()) summary[e.exact ? 'exact' : 'capped']++;

  // liveness, script by script, until what each script needs at its start stops growing
  const B = builtins.length;
  const builtinIndex = new Map(builtins.map((name, k) => [name.toLowerCase(), k]));
  const graphs = new Map(); // stem → { graph, index, words }
  const loadsFrom = new Map(); // stem → the stems that load it
  for (const [stem] of store.copies[lang].scripts) {
    const program = mergedProgram(store, lang, stem);
    const index = new Map(builtinIndex);
    for (const part of program.parts) for (const d of part.decls) {
      const r = ref(d.text.split(';')[0].trim().replace(/^\./, '').split('=')[0].trim());
      if (r && !index.has(r.base)) index.set(r.base, index.size);
    }
    const words = Math.ceil(index.size / 32);
    const graph = buildGraph(program, index, words);
    graphs.set(stem, { graph, index, words, program });
    for (const e of graph.node) if (e.kind === 'load') {
      if (!loadsFrom.has(e.load)) loadsFrom.set(e.load, new Set());
      loadsFrom.get(e.load).add(stem);
    }
  }
  const entry = new Map(); // stem → mask of the built-ins live at its first line
  const liveness = new Map();
  const builtinWords = Math.ceil(B / 32);
  const dirty = new Set(graphs.keys());
  let solves = 0;
  while (dirty.size) {
    const [stem] = dirty;
    dirty.delete(stem);
    const { graph, words } = graphs.get(stem);
    const live = solve(graph, words, (t) => entry.get(t));
    solves++;
    liveness.set(stem, live);
    const atStart = new Uint32Array(builtinWords);
    for (let w = 0; w < builtinWords; w++) atStart[w] = live[w];
    if (B % 32) atStart[builtinWords - 1] &= (1 << (B % 32)) - 1;
    const before = entry.get(stem);
    if (!before || before.some((x, w) => x !== atStart[w])) {
      entry.set(stem, atStart);
      for (const from of loadsFrom.get(stem) || []) dirty.add(from);
    }
  }
  summary.solves = solves;
  const isLive = (stem, pc, base) => {
    const g = graphs.get(stem);
    const b = g?.index.get(base);
    if (!g || b === undefined) return true;
    return ((liveness.get(stem)[pc * g.words + (b >> 5)] >>> (b & 31)) & 1) === 1;
  };

  return {
    summary,
    /** Whether `name` can still matter from line `pc` of `stem`'s program. */
    live: (stem, pc, name) => isLive(stem, pc, name.toLowerCase()),
    inertLines,
    /**
     * A state's key in two parts: `route`, the values that decide the route (dead ones null, counters capped, the
     * inert counters null), and `counters`, each live inert counter as "name[i]=capped value".
     */
    keyParts(stem, pc, vars) {
      const own = perStem.get(stem);
      const counters = [];
      // a capped counter's value c: its class in the route, its value apart where a class has several
      const split = (scope, uses, base, i, c) => {
        const model = modelOf(scope, uses, base, i);
        const k = model?.classOf.get(c);
        if (k === undefined) return c;
        if (model.count < model.classOf.size) counters.push(`${i === null ? base : `${base}[${i}]`}=${c}`);
        return model.count > 1 ? `k${k}` : null;
      };
      const route = vars.map((v) => {
        const base = v.name.toLowerCase();
        if (!isLive(stem, pc, base)) return null;
        const isBuiltin = builtinSet.has(base);
        const uses = isBuiltin ? global : own;
        if (!uses) return v.value;
        const scope = isBuiltin ? '' : stem;
        if (v.kind === 'string') return uses.map.has(base) || uses.map.has(`${base}[*]`) ? v.value : null;
        if (v.kind === 'array') {
          if (uses.map.get(base)?.exact) return v.value;
          const any = uses.map.get(`${base}[*]`);
          return v.value.map((x, i) => {
            const c = cap(uses, `${base}[${i}]`, x, any);
            if (c === null || typeof x !== 'number') return c;
            const e = uses.map.get(`${base}[${i}]`);
            const capped = !e?.exact && !any?.exact && Math.max(e?.max ?? -Infinity, any?.max ?? -Infinity) !== -Infinity;
            return capped ? split(scope, uses, base, i, c) : c;
          });
        }
        const c = cap(uses, base, v.value);
        if (c === null || typeof v.value !== 'number' || !candidate(uses, { base, index: null })) return c;
        return split(scope, uses, base, null, c);
      });
      return { route, counters };
    },
    /** The counters of `stem` met so far: [id, classes or 'exact', values]. */
    counters: (stem) => [...models].filter(([key]) => key.startsWith(`${stem}|`)).map(([key, m]) => [key.slice(stem.length + 1), m ? m.count : 'exact', m ? m.classOf.size : 0]),
    /** How the counters of `stem` met so far split: [one class, some classes, kept exact]. */
    split(stem) {
      const out = [0, 0, 0];
      for (const [key, m] of models) {
        if (!key.startsWith(`${stem}|`)) continue;
        if (!m) out[2]++;
        else if (m.count === 1) out[0]++;
        else if (m.count < m.classOf.size) out[1]++;
        else out[2]++;
      }
      return out;
    },
  };
}
