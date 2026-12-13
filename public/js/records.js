// The port's own records, beside the original's eight save slots (core/saves.js): the quick save, and the record
// the game notes each time it enters a script, which the Pause Panel's chapter list and flowchart go back to. Each
// is a save's record as the core makes it (core/game.js, Checkpoints). Also the whole of the browser's storage for
// this game written to a file and read back, to move saves to another browser.

import { wellFormed } from './core/saves.js';

const VERSION = 1;
const FILE_APP = 'girlfriend-of-steel-2nd';
// what a save file may bring in: the slots, the quick save, which of them was made last, the entries, the album's
// unlocks and the settings
const FILE_KEYS = /^(save[0-7]|quick|latest|entries|album|settings|typing|lang)$/;
/** The keys a save is kept under: the eight slots and the quick save. */
export const SAVE_KEY = /^(save[0-7]|quick)$/;
/** Scripts that are not story scenes: nothing goes back to them. */
const NOT_STORY = new Set(['tinit', 'start', 'talbum', 'tsystem', 'tstaff', 't9999']);

export const isStory = (stem) => !!stem && !NOT_STORY.has(String(stem).toLowerCase());

export class Records {
  /** `storage`: { get(key), set(key, text), remove(key), keys() }. */
  constructor(storage) {
    this.storage = storage;
    this.entries = {}; // stem → the record made the last time the game entered that script
    this.read();
  }

  read() {
    this.entries = {};
    try {
      const kept = JSON.parse(this.storage.get('entries') || '{}');
      const all = kept?.version === VERSION && kept.entries;
      if (!all || typeof all !== 'object' || Array.isArray(all)) return;
      // each entry on its own: a damaged one is a scene not visited, and the others stay
      for (const [stem, rec] of Object.entries(all)) if (wellFormed(rec)) this.entries[stem] = rec;
    } catch {
      // nothing kept yet, or not ours
    }
  }

  /** The game entered a story script: its record replaces the one from an earlier visit. */
  entered(stem, rec, builtins = rec.vars.length) {
    const key = String(stem).toLowerCase();
    if (!isStory(key)) return;
    // at a script's first line its own variables are at their start values, so only the built-ins need keeping
    this.entries[key] = { ...rec, vars: rec.vars.slice(0, builtins) };
    this.storage.set('entries', JSON.stringify({ version: VERSION, entries: this.entries }));
  }

  entry(stem) {
    return this.entries[String(stem).toLowerCase()] || null;
  }

  visited(stem) {
    return !!this.entry(stem);
  }

  get quick() {
    try {
      const rec = JSON.parse(this.storage.get('quick') || 'null');
      return rec && rec.version === VERSION && wellFormed(rec) ? rec : null;
    } catch {
      return null;
    }
  }

  setQuick(rec) {
    this.storage.set('quick', JSON.stringify({ version: VERSION, ...rec }));
  }

  /** Everything kept for this game, as the text of a file. */
  exportText() {
    const keys = {};
    for (const key of this.storage.keys()) if (FILE_KEYS.test(key)) keys[key] = this.storage.get(key);
    return JSON.stringify({ app: FILE_APP, version: VERSION, saved: new Date().toISOString(), keys }, null, 1);
  }

  /** Takes a file's text in: true if it was a save file of this game. What it holds replaces what is kept. */
  importText(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      return false;
    }
    if (!file || file.app !== FILE_APP || file.version !== VERSION || typeof file.keys !== 'object' || !file.keys) return false;
    const entries = Object.entries(file.keys).filter(([k, v]) => FILE_KEYS.test(k) && typeof v === 'string');
    if (!entries.length) return false;
    for (const [key, value] of entries) this.storage.set(key, value);
    // which save is the last made is the file's to say, not the order its keys were written in here
    if (typeof file.keys.latest === 'string') this.storage.set('latest', file.keys.latest);
    else if (entries.some(([key]) => SAVE_KEY.test(key))) this.storage.remove('latest');
    this.read();
    return true;
  }
}
