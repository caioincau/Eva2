// The port's own records, beside the original's eight save slots (core/saves.js): the quick save, and the record
// the game notes each time it enters a script, which the Pause Panel's chapter list and flowchart go back to. Each
// is a save's record as the core makes it (core/game.js, Checkpoints). Also the whole of the browser's storage for
// this game written to a file and read back, to move saves to another browser.

import { wellFormed, writeChanges, writeSave } from './core/saves.js';
import { Settings } from './settings.js';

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

// An export holds JSON strings inside JSON. Check every recognized value before replacing even one key.
const table = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function validValue(key, value, saves) {
  if (typeof value !== 'string') return false;
  if (key === 'latest') return SAVE_KEY.test(value);
  if (key === 'lang') return ['en', 'ru', 'ja', 'es', 'pt'].includes(value);
  if (key === 'typing') return value === '0' || value === '1';
  const data = JSON.parse(value);
  if (key === 'album') return Array.isArray(data) && data.every(n => Number.isInteger(n) && n >= 0 && n < 81);
  if (!table(data)) return false;
  if (key === 'settings') {
    return Object.entries(data).every(([k, v]) => k === 'v' ? Number.isInteger(v) : Settings.valid(k, v));
  }
  if (data.version !== VERSION) return false;
  const accept = (rec, entry) => {
    if (!wellFormed(rec) || !/^t\d{4}[a-z]?$/i.test(rec.stem) || !isStory(rec.stem)) return false;
    if (entry ? !rec.entry || rec.at.pc !== 0 || rec.stack.length : rec.entry || rec.at.word !== 'savepoint') return false;
    saves.push(rec);
    return true;
  };
  if (key === 'entries') return table(data.entries) && Object.entries(data.entries).every(([stem, rec]) =>
    accept(rec, true) && stem === rec.stem.toLowerCase());
  return accept(data, key === 'quick' && data.entry);
}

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
    return writeSave(this.storage, 'quick', rec);
  }

  /** Everything kept for this game, as the text of a file. */
  exportText() {
    const keys = {};
    for (const key of this.storage.keys()) if (FILE_KEYS.test(key)) keys[key] = this.storage.get(key);
    return JSON.stringify({ app: FILE_APP, version: VERSION, saved: new Date().toISOString(), keys }, null, 1);
  }

  /** The page can check saved positions against their scripts before committing any writes. */
  prepareImport(text) {
    const saves = [];
    let changes;
    try {
      const file = JSON.parse(text);
      if (file?.app !== FILE_APP || file.version !== VERSION || !table(file.keys)) return false;
      changes = new Map(Object.entries(file.keys).filter(([k]) => FILE_KEYS.test(k)));
      if (!changes.size || ![...changes].every(([k, v]) => validValue(k, v, saves))) return false;
    } catch {
      return false;
    }
    if (!changes.has('latest') && [...changes.keys()].some(key => SAVE_KEY.test(key))) changes.set('latest', null);
    return {
      saves,
      commit: () => {
        if (!writeChanges(this.storage, changes)) return false;
        this.read();
        return true;
      },
    };
  }

  importText(text) {
    const backup = this.prepareImport(text);
    return backup && backup.commit();
  }
}
