// The text window's state (docs/engine-spec.md, Text Window): a ring of up to 250 pending cells, one taken a
// frame while typing, laid out on 4 lines of 41 byte-columns (38 in Russian).
import { cellsOf, KINSOKU, LINE_COLUMNS } from './charset.js';

export const ROWS = 4;
const RING = 250;
/** The most rows kept of those gone off the top (`gone`): far more than a paragraph has. */
const GONE_MOST = 60;
export const AMBER = [255, 200, 0];
const DIM = [128, 80, 0];

export class TextWindow {
  constructor(lang) {
    this.lang = lang;
    this.columns = LINE_COLUMNS[lang] ?? 41;
    this.x = 80;
    this.y = 440;
    this.nextAt = [80, 440];
    this.state = 0; // 0 closed, 1 open, 3 closing (`+0x1300`)
    this.closing = 0;
    this.hidden = false; // text.hidden.sw
    this.color = DIM;
    this.flashing = false; // text.flash.on
    this.marker = false; // the NEXT marker
    this.pending = [];
    this.wraps = 0; // running totals, for checks
    this.scrolled = 0;
    this.history = []; // what each print added since the window opened, in each language: [{ en, ru }]
    this.clear();
  }

  /** Empties the window: line 0, column 0 (0x413020). */
  clear() {
    this.lines = [[]];
    // The rows gone off the top since the window was last cleared, the oldest first. The original has no use for
    // them. The port wraps English and Russian again for the width their letters have (reflow.js), and a line of
    // five of the original's rows is four or fewer then: it is shown whole, from these (render.js, textRows).
    this.gone = [];
    this.row = 0;
    this.col = 0;
    this.newlinePending = false;
    this.skipCheck = true;
  }

  open() {
    [this.x, this.y] = this.nextAt;
    this.state = 1;
    this.closing = 0;
    this.color = AMBER;
    this.pending = [];
    this.history = [];
    this.clear();
  }

  close() {
    if (this.state === 0) return;
    this.state = 3;
    this.closing = 4;
    this.nextAt = [80, 440];
  }

  locate(x, y) {
    this.nextAt = [x, y];
  }

  /** Adds `text` to the ring; what doesn't fit in 250 cells is dropped (0x412e50). */
  add(text) {
    for (const cell of cellsOf(text, this.lang)) {
      if (this.pending.length >= RING) break;
      this.pending.push(cell);
    }
  }

  /**
   * Keeps what a print added in each language, for relayout, until the window opens again. A long record starts
   * again at a print that clears the window in both languages (`@c`), well behind where typing is.
   */
  remember(both) {
    this.history.push(both);
    if (this.history.length > 200) {
      const k = this.history.findLastIndex((h, n) => n < this.history.length - 20 && Object.values(h).every((t) => t.includes('@c')));
      if (k > 0) this.history = this.history.slice(k);
    }
  }

  /**
   * The window in another language (the port's language switch): its text laid out again from the start of the
   * record, in that language's columns. Typing stands as far through the same print as it was, by share of its
   * cells; switched back to a language shown since anything was typed (L goes through all three), it stands
   * exactly where it was in it.
   */
  relayout(lang) {
    const count = (h, l) => cellsOf(h[l], l).length;
    const last = this.lastSwitch;
    const still = last && last.lang === this.lang && last.history === this.history && last.length === this.history.length && last.pending === this.pending.length;
    const untyped = { ...(still ? last.untyped : {}), [this.lang]: this.pending.length }; // in each language shown since
    const back = untyped[lang];
    const exact = back !== undefined;
    // where typing stands: in print j, with share f of its cells typed
    let left = this.pending.length;
    let j = this.history.length - 1;
    while (j > 0 && left > count(this.history[j], this.lang)) left -= count(this.history[j--], this.lang);
    const cj = j >= 0 ? count(this.history[j], this.lang) : 0;
    const f = cj ? Math.max(0, cj - left) / cj : 1;
    const { wraps, scrolled } = this;
    this.lang = lang;
    this.columns = LINE_COLUMNS[lang] ?? 41;
    this.pending = [];
    this.clear();
    const total = this.history.reduce((n, h) => n + count(h, lang), 0);
    let typed = 0;
    this.history.forEach((h, n) => {
      this.add(h[lang]);
      let k = n < j ? -1 : n === j ? Math.round(count(h, lang) * f) : 0;
      if (exact) k = Math.max(0, Math.min(this.pending.length, total - back - typed));
      if (k < 0) k = this.pending.length;
      this.reveal(k);
      typed += k;
    });
    this.wraps = wraps;
    this.scrolled = scrolled;
    this.lastSwitch = { lang, history: this.history, length: this.history.length, pending: this.pending.length, untyped };
  }

  /** Lays out `n` pending cells, or all of them with n < 0 (0x4133e0). */
  reveal(n) {
    while (this.pending.length && n !== 0) {
      this.place(this.pending.shift());
      if (n > 0) n--;
    }
  }

  get done() {
    return this.pending.length === 0;
  }

  /**
   * The window's lines as they will stand when what is pending has been typed, and after it `ahead`, the text the
   * script is about to print (Game.printsAhead), as far as the next clear; null if the top line will have gone by
   * then, so that they are not the lines shown now with more on them. With `all`, every row since the window was
   * cleared, those gone off the top first (`gone`), whether or not more will have gone. The port's wide layout
   * places a line by what it will be (render.js).
   */
  settled(ahead = '', all = false) {
    const w = Object.create(TextWindow.prototype);
    Object.assign(w, {
      lang: this.lang, columns: this.columns, lines: this.lines.map((cells) => [...(cells || [])]), row: this.row, col: this.col,
      gone: [...this.gone],
      newlinePending: this.newlinePending, skipCheck: this.skipCheck, wraps: 0, scrolled: 0,
    });
    for (const cell of [...this.pending, ...cellsOf(ahead, this.lang)]) {
      if (cell.kind === 'clear') break;
      w.place(cell);
    }
    if (all) return [...w.gone, ...w.lines];
    return w.scrolled ? null : w.lines;
  }

  newline() {
    if (this.row + 1 < ROWS) this.row++;
    else {
      this.gone.push(this.lines.shift()); // the top line goes and the rest move up
      if (this.gone.length > GONE_MOST) this.gone.shift();
      this.scrolled++;
    }
    this.lines[this.row] = [];
    this.col = 0;
  }

  /** One cell through the layout (0x4132c0, 0x4131f0, 0x4133c0), as textsim.py replays it. */
  place(cell) {
    if (cell.kind === 'clear') {
      this.clear();
      return;
    }
    if (cell.kind === 'newline') {
      if (!this.newlinePending) this.newlinePending = true;
      else this.newline();
      return;
    }
    if (cell.kind === 'none') return;
    const w = cell.cols;
    let wrapped = false;
    if (this.newlinePending) {
      this.newlinePending = false;
      this.newline();
    } else if (this.skipCheck) {
      this.skipCheck = false;
    } else if (this.col + w > this.columns) {
      const hangs = w === 2 && this.col < this.columns && KINSOKU.includes(cell.text);
      if (!hangs) {
        this.newline();
        this.wraps++;
        wrapped = true;
      }
    }
    // `wrap`: the line ran past its last column and this cell starts the next, mid-word (the port's reflow.js joins it back on)
    this.lines[this.row].push(wrapped ? { text: cell.text, col: this.col, wrap: true } : { text: cell.text, col: this.col });
    this.col += w;
  }

  /** One frame: the closing count runs down. */
  tick() {
    if (this.state === 3 && --this.closing <= 0) this.state = 0;
  }
}
