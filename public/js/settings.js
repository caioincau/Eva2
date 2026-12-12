// The port's settings, kept in the browser beside the saves: what the Pause Panel's Settings page changes. The
// original's own two (the language is the port's; the text type-out is the system panel's knob) keep the keys they
// had before this file, `lang` and `typing`.

export const FONTS = ['sans', 'serif', 'rounded'];
export const LAYOUTS = ['original', 'wide'];
export const VOLUME_STEPS = 10;
// `full`: on a touch screen Start takes the whole screen, until the player turns it off (orientation.js)
const DEFAULTS = { auto: 0, full: 1, font: 'sans', layout: 'original', voice: VOLUME_STEPS, music: VOLUME_STEPS, se: VOLUME_STEPS };

export class Settings {
  /** `storage`: { get(key), set(key, text) }; `changed(key, value)` is called after each change. */
  constructor(storage, changed = () => {}) {
    this.storage = storage;
    this.changed = changed;
    this.values = { ...DEFAULTS };
    this.read();
  }

  read() {
    try {
      const kept = JSON.parse(this.storage.get('settings') || '{}');
      for (const [k, v] of Object.entries(kept)) if (k in DEFAULTS && this.valid(k, v)) this.values[k] = v;
    } catch {
      // nothing kept yet, or not ours: what is set stands
    }
  }

  /** What is kept was replaced (a save file read in): each setting that differs now is told as a change. */
  reread() {
    const before = { ...this.values };
    this.read();
    for (const [k, v] of Object.entries(this.values)) if (before[k] !== v) this.changed(k, v);
  }

  valid(key, v) {
    if (key === 'font') return FONTS.includes(v);
    if (key === 'layout') return LAYOUTS.includes(v);
    if (key === 'auto' || key === 'full') return v === 0 || v === 1;
    return Number.isInteger(v) && v >= 0 && v <= VOLUME_STEPS;
  }

  get(key) {
    return this.values[key];
  }

  set(key, v) {
    if (!(key in DEFAULTS) || !this.valid(key, v) || this.values[key] === v) return;
    this.values[key] = v;
    this.storage.set('settings', JSON.stringify(this.values));
    this.changed(key, v);
  }
}
