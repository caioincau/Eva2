// The port's settings, kept in the browser beside the saves: what the Pause Panel's Settings page changes. The
// original's own two (the language is the port's; the text type-out is the system panel's knob) keep the keys they
// had before this file, `lang` and `typing`.

export const FONTS = ['sans', 'serif', 'rounded'];
export const LAYOUTS = ['original', 'wide'];
export const VOLUME_STEPS = 10;
// `full`: on a touch screen Start takes the whole screen, until the player turns it off (orientation.js)
const DEFAULTS = { auto: 0, full: 1, font: 'sans', layout: 'wide', voice: VOLUME_STEPS, music: VOLUME_STEPS, se: VOLUME_STEPS };
// What is kept says which defaults it was written under (`v`). Every setting is written at each change, so settings
// kept while Original was the layout at first say 'original' whether or not it was ever picked; those are read as
// no choice, and the layout is Wide until Original is picked again.
const VERSION = 2;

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
      const early = !(kept.v >= VERSION);
      for (const [k, v] of Object.entries(kept)) {
        if (!Settings.valid(k, v)) continue;
        if (early && k === 'layout' && v === 'original') continue;
        this.values[k] = v;
      }
    } catch {
      // nothing kept yet, or not ours: what is set stands
    }
  }

  /**
   * What is kept was replaced (a save file read in): each setting that differs now is told as a change. A setting
   * the file lacks, or has a value for that can't be used, stays as it is, so what is in use is kept again in
   * full: without that the page would open next time with other settings than it shows now.
   */
  reread() {
    const before = { ...this.values };
    this.read();
    this.keep();
    for (const [k, v] of Object.entries(this.values)) if (before[k] !== v) this.changed(k, v);
  }

  keep() {
    this.storage.set('settings', JSON.stringify({ ...this.values, v: VERSION }));
  }

  static valid(key, v) {
    if (!Object.hasOwn(DEFAULTS, key)) return false;
    if (key === 'font') return FONTS.includes(v);
    if (key === 'layout') return LAYOUTS.includes(v);
    if (key === 'auto' || key === 'full') return v === 0 || v === 1;
    return Number.isInteger(v) && v >= 0 && v <= VOLUME_STEPS;
  }

  get(key) {
    return this.values[key];
  }

  set(key, v) {
    if (!Settings.valid(key, v) || this.values[key] === v) return;
    this.values[key] = v;
    this.keep();
    this.changed(key, v);
  }
}
