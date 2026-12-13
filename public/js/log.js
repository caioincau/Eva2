// The message log: the port's own record of what the text window has shown, a window's worth to an entry, in every
// language, so the Pause Panel can show it in the one being read. The text window's own record (core/text-window.js)
// starts again each time the window opens, so it can't serve.
import { LANGS } from './core/game.js';

const MAX_ENTRIES = 400;

export class MessageLog {
  constructor() {
    this.clear();
  }

  /** The window opened: what comes next starts a new entry. */
  opened() {
    this.open = {};
  }

  /** A print's text in each language: `@c` starts a new entry, `@n` a new row. */
  printed(both) {
    for (const l of LANGS) {
      // One print can contain two pages in one translation and only one in another.
      const entries = this.entries[l];
      const parts = (both[l] ?? both.en ?? '').split('@c');
      for (const [i, part] of parts.entries()) {
        if (i) this.open[l] = false;
        if (!part) continue;
        if (!this.open[l]) {
          entries.push('');
          if (entries.length > MAX_ENTRIES) entries.shift();
          this.open[l] = true;
        }
        entries[entries.length - 1] += part.replace(/@n/g, '\n').replace(/@./g, '');
      }
    }
  }

  /** The entries with any text in `lang`, oldest first. */
  textsIn(lang) {
    return this.entries[lang].map(text => text.trim()).filter(Boolean);
  }

  clear() {
    this.entries = Object.fromEntries(LANGS.map(l => [l, []]));
    this.opened();
  }
}
