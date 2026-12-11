// The message log: the port's own record of what the text window has shown, a window's worth to an entry, in every
// language, so the Pause Panel can show it in the one being read. The text window's own record (core/text-window.js)
// starts again each time the window opens, so it can't serve.
import { LANGS } from './core/game.js';

const MAX_ENTRIES = 400;

export class MessageLog {
  constructor() {
    this.entries = []; // each { en, ru, ja }: a window's text, `\n` where a row ends
    this.open = null; // the entry the next print goes on with, per language (a print may clear in one and not another)
  }

  /** The window opened: what comes next starts a new entry. */
  opened() {
    this.open = null;
  }

  /** A print's text in each language: `@c` starts a new entry, `@n` a new row. */
  printed(both) {
    const texts = Object.fromEntries(LANGS.map((l) => [l, both[l] ?? both.en ?? '']));
    const clears = LANGS.every((l) => texts[l].includes('@c')) || LANGS.some((l) => texts[l].startsWith('@c'));
    if (clears || !this.open) {
      this.open = Object.fromEntries(LANGS.map((l) => [l, '']));
      this.entries.push(this.open);
      if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    }
    for (const l of LANGS) {
      const cleared = texts[l].lastIndexOf('@c');
      const after = cleared < 0 ? texts[l] : texts[l].slice(cleared + 2);
      this.open[l] += after.replace(/@n/g, '\n').replace(/@./g, '');
    }
  }

  /** The entries with any text in `lang`, oldest first. */
  textsIn(lang) {
    return this.entries.map((e) => e[lang].trim()).filter(Boolean);
  }

  clear() {
    this.entries = [];
    this.open = null;
  }
}
