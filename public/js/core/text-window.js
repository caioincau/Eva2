// The text window's state (docs/engine-spec.md, Text Window): a ring of up to 250 pending cells, one taken a
// frame while typing, laid out on 4 lines of 41 byte-columns (38 in Russian).
import { cellsOf, KINSOKU, LINE_COLUMNS } from './charset.js';

export const ROWS = 4;
const RING = 250;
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
    this.clear();
  }

  /** Empties the window: line 0, column 0 (0x413020). */
  clear() {
    this.lines = [[]];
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

  newline() {
    if (this.row + 1 < ROWS) this.row++;
    else {
      this.lines.shift(); // the top line goes and the rest move up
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
      }
    }
    this.lines[this.row].push({ text: cell.text, col: this.col });
    this.col += w;
  }

  /** One frame: the closing count runs down. */
  tick() {
    if (this.state === 3 && --this.closing <= 0) this.state = 0;
  }
}
