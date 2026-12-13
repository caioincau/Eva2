// The variable table (docs/engine-spec.md, Variables): 48 built-ins that last the whole game, and each script's
// own `.name=` variables, declared when it loads and cut away at the next `load`. Names compare ignoring case.

const NUMBER_ARRAYS = { param: 40, flags: 100, 'syspanel.flagsave': 8 };
const STRINGS = ['str1', 'str2', 'str3', 'str4', 'str5', 'str6', 'str7', 'str8', 's1', 's2', 's3', 's4'];
const NUMBERS = {
  c1: 0, c2: 0, c3: 0, c4: 0, c5: 0, c6: 0, c7: 0, c8: 0,
  d1: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, d7: 0, d8: 0,
  month: 4, day: 1, week: 0, gold: 0, cancel: 0,
  'select.number': 0, 'command.number': 0, 'startpanel.number': 0, 'album.number': 0, rand: 0,
  'syspanel.number': 0, 'syspanel.command': 0, 'syspanel.sound': 0, 'syspanel.text': 0,
  'savepoint.flag': 0, flagSYSTEMPANEL: 0, flagSYSPANSTART: 0,
};

/** A variable: { name, kind: 'number' | 'array' | 'string', value }. */
function makeVar(name, kind, value) {
  return { name, kind, value };
}

/**
 * Whether `v` is a variable as a save holds one: a name, a kind, and a value of that kind (a whole number, an
 * array of them, text). One that is not would be put back as it is and throw when a line read it.
 */
export function isVariable(v) {
  if (!v || typeof v !== 'object' || typeof v.name !== 'string') return false;
  if (v.kind === 'number') return Number.isFinite(v.value);
  if (v.kind === 'string') return typeof v.value === 'string';
  return v.kind === 'array' && Array.isArray(v.value) && v.value.every(Number.isFinite);
}

/** Splits `a, b, c` at commas outside quotes. */
function splitValues(s) {
  const out = [];
  let cur = '';
  let quote = null;
  for (const ch of s) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const unquote = (s) => s.replace(/^["']/, '').replace(/["']$/, '');

export class Variables {
  constructor(report = () => {}) {
    this.report = report;
    this.map = new Map();
    for (const [name, n] of Object.entries(NUMBER_ARRAYS)) this.add(makeVar(name, 'array', new Array(n).fill(0)));
    for (const name of STRINGS) this.add(makeVar(name, 'string', ''));
    for (const [name, v] of Object.entries(NUMBERS)) this.add(makeVar(name, 'number', v));
    this.builtins = this.map.size;
  }

  add(v) {
    this.map.set(v.name.toLowerCase(), v);
  }

  get(name) {
    return this.map.get(name.toLowerCase());
  }

  has(name) {
    return this.map.has(name.toLowerCase());
  }

  /** Cuts the table back to the built-ins (0x41f2c0). */
  cut() {
    let k = 0;
    for (const key of [...this.map.keys()]) {
      if (k++ >= this.builtins) this.map.delete(key);
    }
  }

  /** Declares a script variable from its `.name=…` line (0x41feb0). */
  declare(text) {
    const line = text.split(';')[0].trim().replace(/^\./, '');
    const m = /^([A-Za-z_][\w.]*)\s*(?:\[\s*(\d+)\s*\])?\s*=\s*(.*)$/.exec(line);
    if (!m) {
      this.report(`a declaration the port can't read: ${text}`);
      return;
    }
    const [, name, size, rest] = m;
    if (size !== undefined) {
      const values = splitValues(rest).map((x) => Number.parseInt(x, 10) | 0);
      const arr = new Array(Number(size)).fill(0);
      values.slice(0, arr.length).forEach((v, i) => { arr[i] = v; });
      this.add(makeVar(name, 'array', arr));
    } else if (/^["']/.test(rest)) {
      this.add(makeVar(name, 'string', unquote(rest)));
    } else {
      this.add(makeVar(name, 'number', Number.parseInt(rest, 10) | 0));
    }
  }

  /** The value of an operand: a number, a variable, or `name[i]` with `i` a number or a variable (0x41caa0). */
  operand(token) {
    if (/^-?\d+$/.test(token)) return Number.parseInt(token, 10) | 0;
    const m = /^([^[]+)\[([^\]]*)\]$/.exec(token);
    if (m) {
      const v = this.get(m[1]);
      const index = this.operand(m[2]);
      if (!v || v.kind !== 'array') {
        this.report(`undefined variable used: ${token}`);
        return 0;
      }
      if (index < 0 || index >= v.value.length) {
        this.report(`index out of range: ${token}`);
        return 0;
      }
      return v.value[index];
    }
    const v = this.get(token);
    if (!v || v.kind === 'array') {
      this.report(`undefined variable used: ${token}`);
      return 0;
    }
    return v.kind === 'string' ? 0 : v.value;
  }

  /** Sets `name` or `name[i]` to a number (0x41d140). */
  setNumber(target, value) {
    const m = /^([^[]+)\[([^\]]*)\]$/.exec(target.trim());
    if (m) {
      const v = this.get(m[1].trim());
      const index = this.operand(m[2].trim());
      if (!v || v.kind !== 'array' || index < 0 || index >= v.value.length) {
        this.report(`assignment to an undefined variable: ${target}`);
        return;
      }
      v.value[index] = value | 0;
      return;
    }
    const v = this.get(target.trim());
    if (!v || v.kind === 'array') {
      this.report(`assignment to an undefined variable: ${target}`);
      return;
    }
    if (v.kind === 'string') v.value = String(value);
    else v.value = value | 0;
  }

  /** Sets a string variable (0x41f880). */
  setString(target, text) {
    const v = this.get(target.trim());
    if (!v || v.kind !== 'string') {
      this.report(`assignment of text to a variable that isn't text: ${target}`);
      return;
    }
    v.value = text;
  }

  /** The engine's own writes check that the name exists first (0x404950, 0x4171d0). */
  setIfPresent(name, value) {
    const v = this.get(name);
    if (v && v.kind === 'number') v.value = value | 0;
  }

  /** Every variable, for a save. */
  snapshot() {
    return [...this.map.values()].map((v) => ({ name: v.name, kind: v.kind, value: Array.isArray(v.value) ? [...v.value] : v.value }));
  }

  /** Restores saved values by name; names that don't exist now are skipped (0x41fae0). */
  restore(list) {
    for (const s of list) {
      if (!isVariable(s)) continue;
      const v = this.get(s.name);
      if (!v || v.kind !== s.kind) continue;
      v.value = Array.isArray(s.value) ? [...s.value] : s.value;
    }
  }
}
