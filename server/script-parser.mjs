// Parses decrypted Girlfriend of Steel 2nd scripts the way test03.exe reads them (docs/engine-spec.md, Script
// Runner and Control Flow). It works on the raw bytes, as the engine does, and decodes text in the copy's charset
// only after a line is split: the engine splits every copy's lines with Shift-JIS rules, the Russian one included.
import { decodeText } from './decoders.mjs';

// Character classes of the tokenizer (0x423320).
const SEP = 1; // , and also space and tab (class 0xc)
const END = 3; // NUL
const COMMENT = 4; // ;
const QUOTE = 5; // " '
const OPEN = 6; // (
const CLOSE = 7; // )
const BOPEN = 8; // [
const BCLOSE = 9; // ]
const EXPR = 10; // ! & < = > |
const ARITH = 11; // % * + - /
const SPACE = 12; // space, tab
const LEAD = 13; // a Shift-JIS lead byte

const CLASS = new Uint8Array(256);
for (const [chars, c] of [
  [[0x2c], SEP], [[0x00], END], [[0x3b], COMMENT], [[0x22, 0x27], QUOTE], [[0x28], OPEN], [[0x29], CLOSE],
  [[0x5b], BOPEN], [[0x5d], BCLOSE], [[0x21, 0x26, 0x3c, 0x3d, 0x3e, 0x7c], EXPR],
  [[0x25, 0x2a, 0x2b, 0x2d, 0x2f], ARITH], [[0x20, 0x09], SPACE],
]) for (const ch of chars) CLASS[ch] = c;
for (let b = 0x81; b <= 0x9f; b++) CLASS[b] = LEAD;
for (let b = 0xe0; b <= 0xfc; b++) CLASS[b] = LEAD;

const isLead = (b) => CLASS[b] === LEAD;
const isSep = (c) => c === SEP || c === SPACE;

// Token types, as the argument reader reports them (0x421030).
export const WORD = 1;
export const STRING = 2;
export const EXPRESSION = 3;

/**
 * Splits one line (bytes, without its line break) into tokens, as 0x4237e0 does. Returns { tokens, notes }, each
 * token { bytes, type }. `notes` lists what an original line does that a reader might not expect.
 */
export function tokenizeLine(s) {
  const n = s.length;
  const tokens = [];
  const notes = [];
  const skipSep = (i) => {
    while (i < n && isSep(CLASS[s[i]])) i++;
    return i;
  };
  let i = skipSep(0);
  let start = i;
  let prev = -1;
  while (i < n) {
    const c = CLASS[s[i]];
    if (isSep(c)) {
      tokens.push({ bytes: s.subarray(start, i), type: WORD });
      i = skipSep(i + 1);
      start = i;
      prev = c;
      continue;
    }
    if (c === END || c === COMMENT) break;
    if (c === QUOTE) {
      const q = s[i];
      if (i > start) tokens.push({ bytes: s.subarray(start, i), type: WORD });
      let j = i + 1;
      let closed = false;
      while (j < n) {
        if (isLead(s[j])) { j += 2; continue; } // a lead byte takes the next byte, even a quote
        if (s[j] === q) { closed = true; break; }
        j++;
      }
      if (closed) {
        tokens.push({ bytes: s.subarray(i + 1, j), type: STRING });
        // the scan resumes two bytes after the closing quote (0x423943): the byte right after it is dropped
        if (j + 1 < n && !isSep(CLASS[s[j + 1]])) notes.push('dropped-after-quote');
        i = skipSep(j + 2);
        start = i;
        prev = QUOTE;
        continue;
      }
      // a string left open is the rest of the line, as a plain word
      notes.push('unterminated-string');
      tokens.push({ bytes: s.subarray(i + 1), type: WORD });
      start = i = n;
      break;
    }
    if (c === OPEN || c === BOPEN) {
      // a ( starts a new token unless it follows % * + - /; [ never does
      if (c === OPEN && prev !== ARITH) {
        if (i > start) tokens.push({ bytes: s.subarray(start, i), type: WORD });
        start = i;
      }
      const close = c === OPEN ? CLOSE : BCLOSE;
      let depth = 0;
      let j = i;
      while (j < n) {
        if (isLead(s[j])) { j += 2; continue; }
        const cj = CLASS[s[j]];
        if (cj === c) depth++;
        else if (cj === close) {
          depth--;
          if (depth < 1) { j++; break; }
        }
        j++;
      }
      i = j;
      prev = c;
      continue;
    }
    if (c === EXPR) {
      // the token (or, if none has started, the one before it) and the rest of the line make one expression
      let rest = s.subarray(i);
      const nul = rest.indexOf(0);
      if (nul >= 0) rest = rest.subarray(0, nul);
      if (i === start && tokens.length) {
        const last = tokens.pop();
        tokens.push({ bytes: Buffer.concat([last.bytes, Buffer.from(' '), rest]), type: EXPRESSION });
        notes.push('expression-joined');
      } else {
        let all = s.subarray(start);
        const z = all.indexOf(0);
        if (z >= 0) all = all.subarray(0, z);
        tokens.push({ bytes: all, type: EXPRESSION });
      }
      start = i = n;
      break;
    }
    if (c === LEAD) {
      i += 2;
      prev = c;
      continue;
    }
    i++;
    prev = c;
  }
  if (i > start && start < n) tokens.push({ bytes: s.subarray(start, Math.min(i, n)), type: WORD });
  return { tokens, notes };
}

// The main dispatcher's routing (0x41a560): exact words, and families by a case-sensitive prefix, in this order.
const EXACT_END = ['end', 'stop'];
const ROUTES = [
  'text.', 'print=', 'event2.', 'event3.', 'bmp.', 'anime.', 'timer.', 'bgfunction=', 'wait=', 'load=',
  'loadMerge=', 'sleep=', 'userwait=', 'select', 'goto=', 'jump=', 'call=', 'return=', 'on.goto=', 'on.call=',
  'if=', 'loop=', 'face', 'album', 'command', 'startpanel', 'systempanel', 'sound', 'voice', 'se2', 'se', 'music',
  'saveload', 'savepoint', 'on.skip=', 'off.skip=', 'random=', 'memory_check_point=', 'memory_check_dump=',
];

/** Where the dispatcher sends a line whose first token is `word`: { kind: 'skip'|'end'|'command'|'other', family }. */
export function routeWord(word) {
  if (word.startsWith(';') || word.startsWith('#') || word.startsWith('.')) return { kind: 'skip' };
  if (EXACT_END.includes(word)) return { kind: 'end' };
  for (const r of ROUTES) {
    if (r.endsWith('=')) {
      if (word === r.slice(0, -1)) return { kind: 'command', family: word };
    } else if (word.startsWith(r)) {
      return { kind: 'command', family: r.replace(/\.$/, '') };
    }
  }
  return { kind: 'other' };
}

/** A line's indent: its leading spaces, tabs and other bytes up to 0x20, each counting 1 (0x430310). */
function indentOf(s) {
  let k = 0;
  while (k < s.length && s[k] <= 0x20) k++;
  return k;
}

/** Splits a script's bytes into lines at CR LF. Returns the lines and whether any break was not CR LF. */
export function splitLines(bytes) {
  const lines = [];
  let loose = 0;
  let start = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x0d && bytes[i + 1] === 0x0a) {
      lines.push(bytes.subarray(start, i));
      start = i + 2;
      i++;
    } else if (bytes[i] === 0x0d || bytes[i] === 0x0a) {
      loose++;
    }
  }
  if (start < bytes.length) lines.push(bytes.subarray(start));
  return { lines, loose };
}

/**
 * The indent table (0x41d9a0): each place where a non-empty line's indent differs from the previous non-empty
 * line's, as { indent, from, line } (line 0-based). Comment and whitespace-only lines count.
 */
function indentTable(lines) {
  const table = [];
  let prev = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length === 0) continue;
    const k = indentOf(lines[i]);
    if (k !== prev) {
      table.push({ indent: k, from: prev, line: i });
      prev = k;
    }
  }
  return table;
}

/** Where a false `if` on line i goes (0x41da80): the first later change down to its indent or less. */
function ifSkipLine(table, i, indent) {
  for (const t of table) if (t.line > i && t.indent <= indent) return t.line;
  return -1;
}

/** Where a true `loop` on line i goes back to (0x41dc90): the change where the indent rose from its indent or less. */
function loopBackLine(table, i, indent) {
  for (let k = table.length - 1; k >= 0; k--) {
    if (table[k].line < i && table[k].from <= indent) return table[k].line;
  }
  return 0;
}

/**
 * Parses one script. `bytes` are the decrypted bytes (fixes already applied), `lang` the copy ('en', 'ru').
 * Returns {
 *   name, stem, lang,
 *   instructions: [{ line, indent, op, word, family?, args: [{ text, type }], target? }],
 *   labels: { lowercased name: instruction index },
 *   lineInfo: [{ indent, kind: 'blank' | 'comment' | 'label' | 'decl' | 'code' }],
 *   decls: [{ line, text }], notes: [{ line, note, text }], doubleLabels: [name], looseBreaks,
 * }
 * Ops: 'command' (a dispatched command), 'end', 'assign' (an expression line), 'labelcall' (a bare word, run as
 * `call`). `if` and `loop` are commands with `target`, the instruction index they go to (`if` when false, `loop`
 * when true), or -1 for the end of the script. Lines are numbered from 1.
 */
export function parseScript(name, bytes, lang) {
  const { lines, loose } = splitLines(bytes);
  const table = indentTable(lines);
  const instructions = [];
  const labels = {};
  const labelLines = {};
  const doubleLabels = [];
  const lineInfo = [];
  const decls = [];
  const notes = [];
  const pending = []; // labels waiting for the next instruction
  const jumps = []; // [instruction, target line]

  for (let i = 0; i < lines.length; i++) {
    const s = lines[i];
    const indent = indentOf(s);
    const { tokens, notes: lineNotes } = tokenizeLine(s);
    const text = () => decodeText(s, lang).trim();
    for (const note of lineNotes) notes.push({ line: i + 1, note, text: text() });
    if (!tokens.length) {
      lineInfo.push({ indent, kind: indent === s.length ? 'blank' : 'comment' });
      continue;
    }
    const word = tokens[0].bytes.toString('latin1');
    const route = routeWord(word);
    if (route.kind === 'skip') {
      if (word.startsWith('#')) {
        const label = decodeText(tokens[0].bytes.subarray(1), lang).toLowerCase();
        lineInfo.push({ indent, kind: 'label' });
        if (label in labelLines) doubleLabels.push(label);
        else {
          labelLines[label] = i + 1;
          pending.push(label);
        }
      } else if (word.startsWith('.')) {
        lineInfo.push({ indent, kind: 'decl' });
        decls.push({ line: i + 1, text: text() });
      } else {
        lineInfo.push({ indent, kind: 'comment' });
      }
      continue;
    }
    lineInfo.push({ indent, kind: 'code' });
    const args = tokens.slice(1).map((t) => ({ text: decodeText(t.bytes, lang), type: t.type }));
    let ins;
    if (route.kind === 'end') ins = { op: 'end' };
    else if (route.kind === 'command') ins = { op: 'command', family: route.family };
    else if (tokens[0].type === EXPRESSION) ins = { op: 'assign', expr: decodeText(tokens[0].bytes, lang) };
    else ins = { op: 'labelcall' };
    ins = { line: i + 1, indent, word: decodeText(tokens[0].bytes, lang), ...ins, args };
    if (ins.op === 'command' && word === 'if') jumps.push([ins, ifSkipLine(table, i, indent)]);
    if (ins.op === 'command' && word === 'loop') jumps.push([ins, loopBackLine(table, i, indent)]);
    for (const label of pending.splice(0)) labels[label] = instructions.length;
    instructions.push(ins);
  }
  for (const label of pending) labels[label] = instructions.length; // a label at the end
  // a target line may be a comment or a label: the next instruction at or after it runs
  const byLine = (line) => {
    if (line < 0) return -1;
    const k = instructions.findIndex((x) => x.line >= line + 1);
    return k < 0 ? instructions.length : k;
  };
  for (const [ins, line] of jumps) {
    ins.targetLine = line < 0 ? -1 : line + 1;
    ins.target = byLine(line);
  }
  return {
    name,
    stem: name.replace(/\.[^.]+$/, '').toLowerCase(),
    lang,
    instructions,
    labels,
    labelLines,
    lineInfo,
    decls,
    notes,
    doubleLabels,
    looseBreaks: loose,
  };
}
