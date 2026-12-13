// Expressions as test03.exe reads them (docs/engine-spec.md, Control Flow, Expressions): `* / %` bind tighter,
// and everything else (`+ - < <= > >= == != && ||`) runs left to right with one running value. `&&` and `||` skip
// their right side when the left decides it. Values are 32-bit integers.

const OPERAND = /[A-Za-z0-9_.[\]]/;
const TWO = ['<=', '>=', '==', '!=', '&&', '||'];
const ONE = ['+', '-', '<', '>', '*', '/', '%', '(', ')', '='];
const TIGHT = new Set(['*', '/', '%']);

/** Splits an expression into operands and operators; bytes that are neither are skipped (0x41bbe0, 0x41b9d0). */
export function tokenizeExpr(text) {
  const s = text.split(';')[0];
  const out = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (TWO.includes(two)) {
      out.push({ op: two });
      i += 2;
    } else if (ONE.includes(s[i])) {
      out.push({ op: s[i] });
      i++;
    } else if (OPERAND.test(s[i])) {
      let j = i;
      while (j < s.length && OPERAND.test(s[j])) j++;
      out.push({ v: s.slice(i, j) });
      i = j;
    } else i++;
  }
  return out;
}

const i32 = (n) => n | 0;

function apply(op, a, b, report) {
  switch (op) {
    case '+': return i32(a + b);
    case '-': return i32(a - b);
    case '*': return Math.imul(a, b);
    case '/': return b === 0 ? a : i32(Math.trunc(a / b));
    case '%':
      if (b === 0) {
        report('division by 0 in %, which crashes the original');
        return a;
      }
      return i32(a % b);
    case '<': return a < b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
    case '==': return a === b ? 1 : 0;
    case '!=': return a !== b ? 1 : 0;
    case '&&': return a && b ? 1 : 0;
    case '||': return a || b ? 1 : 0;
    default: return a;
  }
}

/**
 * Evaluates `text`. `operand(name)` gives a name's value (a number, a variable or `name[i]`). A lone `=` ends the
 * expression with the value before it, as the original's never-closed group does (`if x=1` reads as `if x`).
 */
export function evaluate(text, operand, report = () => {}) {
  const toks = tokenizeExpr(text);
  let pos = 0;
  let stopped = false;
  // inside the right side of an `&&` or `||` its left side has decided: read, so the expression goes on after it,
  // but no name in it is looked up and nothing in it reported, as the original skips it
  let skipped = 0;
  const say = (s) => {
    if (!skipped) report(s);
  };

  // one operand, a bracketed group, or (at a group's start) nothing, which reads as 0
  const atom = () => {
    const t = toks[pos];
    if (!t) return 0;
    if (t.op === '(') {
      pos++;
      const v = group();
      if (toks[pos]?.op === ')') pos++;
      return v;
    }
    if (t.v !== undefined) {
      pos++;
      return skipped ? 0 : i32(operand(t.v));
    }
    return 0; // an operator where an operand goes: a leading `-` subtracts from 0
  };
  // an operand with the `* / %` that follow it, wrapped as the parser does (0x41c480)
  const term = () => {
    let v = atom();
    while (!stopped && toks[pos] && TIGHT.has(toks[pos].op)) {
      const op = toks[pos++].op;
      v = apply(op, v, atom(), say);
    }
    return v;
  };
  const group = () => {
    let v = term();
    while (!stopped && pos < toks.length) {
      const t = toks[pos];
      if (t.op === ')') break;
      if (t.op === '=') {
        stopped = true;
        break;
      }
      if (t.v !== undefined) { // two operands in a row: the second is skipped, as a stray byte would be
        pos++;
        continue;
      }
      pos++;
      if ((t.op === '&&' && !v) || (t.op === '||' && v)) {
        skipped++;
        term(); // one operand with its `* / %`, or one bracketed group: what the running value would have met
        skipped--;
        v = t.op === '||' ? 1 : 0;
      } else v = apply(t.op, v, term(), say);
    }
    return v;
  };
  return group();
}

/** Splits an assignment at its `=` (not `==`, `<=`, `>=` or `!=`): { target, value }, or null without one. */
export function splitAssignment(text) {
  const s = text.split(';')[0];
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '=') continue;
    if (s[i + 1] === '=' || '<>!='.includes(s[i - 1] || '')) {
      i++;
      continue;
    }
    return { target: s.slice(0, i).trim(), value: s.slice(i + 1).trim() };
  }
  return null;
}
