// The eight save slots (docs/engine-spec.md, Saves), kept in env.storage as JSON under `save0` … `save7`.
// A save is what the last savepoint noted (the script, its line, the call stack cut to its depth then, the
// channels' volumes and pans) with the music's name and every variable at the moment of saving.

import { isVariable } from './vars.js';

export const SLOTS = 8;
const VERSION = 1;

const place = (x) => !!x && typeof x === 'object' && Number.isInteger(x.pc) && x.pc >= 0
  && Number.isInteger(x.line) && typeof x.word === 'string';
// a text variable's value in each language: English always (the others are filled from it), and nothing that is not text
const text = (both) => !!both && typeof both === 'object' && typeof both.en === 'string' && Object.values(both).every((t) => t == null || typeof t === 'string');

/**
 * Whether `rec` has what a save's record has, each part of the kind the game reads it as. What is kept in the
 * browser can be damaged, and a save file can be edited by hand: a record that fails this is no save, where it
 * would have thrown half way through being put back. Whether it still fits its script is Game.fits's to say.
 */
export function wellFormed(rec) {
  return !!rec && typeof rec === 'object'
    && typeof rec.stem === 'string' && rec.stem !== ''
    && (rec.entry == null || typeof rec.entry === 'boolean')
    && place(rec.at)
    && Array.isArray(rec.stack) && rec.stack.every(place)
    && Array.isArray(rec.vars) && rec.vars.every(isVariable)
    && Array.isArray(rec.levels) && rec.levels.length <= 4 && rec.levels.every((l) => Array.isArray(l) && Number.isFinite(l[0]) && Number.isFinite(l[1]))
    && (rec.strings == null || (Array.isArray(rec.strings) && rec.strings.every((s) => Array.isArray(s) && typeof s[0] === 'string' && text(s[1]))))
    && (rec.music == null || typeof rec.music === 'string');
}

/** A slot and its Continue key, or all keys from a backup. Restore earlier writes if a later one fails. */
export function writeChanges(storage, changes) {
  const undo = [];
  const write = (key, value) => value == null ? storage.remove(key) : storage.set(key, value);
  try {
    for (const [key, value] of changes) {
      const before = storage.get(key);
      if (before === value) continue;
      if (write(key, value) === false) throw new Error('Storage refused the change');
      undo.push([key, before]);
      if (storage.get(key) !== value) throw new Error('Storage did not retain the change');
    }
    return true;
  } catch {
    for (const [key, before] of undo.reverse()) {
      try { write(key, before); } catch { /* still try to restore the other keys */ }
    }
    return false;
  }
}

export function writeSave(storage, key, rec) {
  if (!storage || !wellFormed(rec)) return false;
  return writeChanges(storage, [[key, JSON.stringify({ ...rec, version: VERSION })], ['latest', key]]);
}

export class Saves {
  /** `storage`: { get(key) → string | null, set(key, text), remove(key) }, or null for no saving. */
  constructor(storage) {
    this.storage = storage || null;
    this.used = new Array(SLOTS).fill(false);
    this.rescan();
  }

  key(n) {
    return `save${n}`;
  }

  /** Which slots hold a save (0x41b7e0, after open, save and delete). */
  rescan() {
    for (let n = 0; n < SLOTS; n++) this.used[n] = this.read(n) !== null;
  }

  read(n) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return null;
    try {
      const text = this.storage.get(this.key(n));
      const rec = text ? JSON.parse(text) : null;
      return rec && rec.version === VERSION && wellFormed(rec) ? rec : null; // a damaged save is an empty slot
    } catch {
      return null;
    }
  }

  write(n, rec) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return false;
    const saved = writeSave(this.storage, this.key(n), rec);
    this.rescan();
    return saved;
  }

  remove(n) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return false;
    const removed = writeChanges(this.storage, [[this.key(n), null]]);
    this.rescan();
    return removed;
  }
}
