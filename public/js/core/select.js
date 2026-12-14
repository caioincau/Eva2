// The choice box (docs/engine-spec.md, Choices): select and select.ic. State 2 on opening, 1 from the next frame,
// 3 for 2 frames while closing. Picks and cancels still work while it closes.
import { KEY } from './panels.js';
import { menuFrames } from './timing.js';

const ROW = 29;
const MARGIN = 8;
const MAX_COLS = (800 - 2 * MARGIN - 256) / 16;

/**
 * The port's marks at item `i`, in place of this game's arrow: a triangle at each end of the row, pointing at it
 * (render.js, drawChoiceMarks), in the game's pixels. `left` and `right` are each a triangle's base and tip across,
 * `y` the row's middle and `half` half a triangle's height. The first game's are 15 wide and 30 high beside rows
 * of 37; these are 11 and 22 beside rows of 29. Each base lies on the inner edge of the box's frame, and a tip is
 * 3 px from where the letters start.
 */
export function marksOf(box, i) {
  return { left: [box.x + 20, box.x + 31], right: [box.x + box.width - 22, box.x + box.width - 33], y: box.y + 41.5 + ROW * i, half: 11 };
}

/** The port's: a pick's marks go and come this many times before the pick is taken, where `blink` is set. */
export const BLINKS = 3;

export class SelectBox {
  /** `measure(text)` gives an item's width in pixels at the item font. */
  constructor(measure, menuClock = false) {
    this.measure = measure;
    this.frameTicks = menuClock ? menuFrames(6) : 6;
    this.closeTicks = menuClock ? menuFrames(2) : 2;
    this.width = this.height = 0;
    this.locate(400, 270);
    this.state = 0;
    this.items = [];
    this.cancellable = false;
    this.highlight = -1;
    this.keyboard = false; // carries over to the next box
    this.lastRow = -1;
    this.anim = 0; // the highlight's loop, which only steps while a box shows
    this.closing = 0;
    // The port's, after the first game: with `blink` set, a pick is not taken at once. Its marks go and come
    // BLINKS times first, each for `blink` of the game's frames, and the game takes it then, as if it were made
    // then. At 0, as the game has it and as every run without a player has it, a pick is taken the frame it is made.
    this.menuClock = menuClock;
    this.blink = 0;
    this.chosen = -1; // the item picked, while its marks blink
    this.blinked = 0; // ticks since it was picked
  }

  // Keep the script's preferred position across font and language changes. Drawing,
  // the selection marks and pointer hits all use the same fitted left edge.
  locate(x, y) {
    this.anchorX = x;
    this.anchorY = y;
    this.x = Math.max(MARGIN, Math.min(x, 800 - MARGIN - this.width));
    // A wide list moved left can cover its own question. Lift it above the text
    // band, keeping its top inside the 436 visible rows even in wide mode.
    this.y = this.x < x ? Math.min(y, Math.max(600 - 436, 436 - this.height)) : y;
  }

  open(items, cancellable) {
    this.cancellable = cancellable;
    this.state = 2;
    this.chosen = -1;
    this.highlight = this.keyboard && this.lastRow >= 0 ? Math.min(this.lastRow, items.length - 1) : -1;
    this.size(items);
  }

  /** The same box with its items in another language (the port's language switch). */
  relayout(items) {
    this.size(items);
    if (this.highlight >= items.length) this.highlight = items.length - 1;
  }

  size(items) {
    this.items = items;
    const widest = Math.max(0, ...items.map((t) => this.measure(t)));
    this.ncols = Math.min(MAX_COLS, Math.ceil(Math.max(widest - 185, 0) / 15));
    this.nrows = Math.floor((29 * items.length) / 16);
    this.width = 256 + 16 * this.ncols;
    this.height = 80 + 16 * this.nrows; // drawn; the mouse area is 16 px shorter
    this.locate(this.anchorX, this.anchorY);
    this.highlightWidth = 32 + 16 * Math.max(Math.ceil(widest / 17), 9);
  }

  /** A pick of the highlighted item, held while its marks blink. */
  choose() {
    this.chosen = this.highlight;
    this.blinked = 0;
  }

  /** Ticks in each half of a blink. */
  get blinkTicks() {
    return Math.max(1, this.menuClock ? menuFrames(this.blink) : this.blink);
  }

  /** The held pick's marks have blinked: the game takes it now. */
  get chosenDue() {
    return this.chosen >= 0 && this.blinked >= 2 * BLINKS * this.blinkTicks;
  }

  /** The item with the marks at its ends, or -1: the highlighted one, and a picked one in every second half of a blink. */
  get marked() {
    if (this.chosen < 0) return this.highlight;
    return Math.floor(this.blinked / this.blinkTicks) % 2 === 1 ? this.chosen : -1;
  }

  close() {
    this.chosen = -1;
    this.state = 3;
    this.closing = this.closeTicks;
  }

  /** The item under (px, py), or -1. */
  itemAt(px, py) {
    const top = this.y + 28;
    if (px < this.x || px >= this.x + this.width || py < top || py >= this.y + this.height - 16) return -1;
    const i = Math.floor((py - top) / ROW);
    return i >= 0 && i < this.items.length ? i : -1;
  }

  tick(input) {
    if (this.state === 0) return;
    this.anim = (this.anim + 1) % (5 * this.frameTicks);
    if (this.state === 3) {
      if (--this.closing <= 0) this.state = 0;
      return;
    }
    if (this.state === 2) this.state = 1;
    if (this.chosen >= 0) { // picked: neither the keys nor the pointer move it
      this.blinked++;
      return;
    }
    for (const k of input?.keys || []) {
      if (k !== KEY.up && k !== KEY.down) continue;
      this.keyboard = true;
      if (this.highlight < 0) this.highlight = 0;
      else this.highlight = Math.max(0, Math.min(this.items.length - 1, this.highlight + (k === KEY.down ? 1 : -1)));
    }
    const p = input?.pointer;
    if (p) {
      const under = this.itemAt(p.x, p.y);
      if (!this.keyboard || under >= 0) {
        if (under >= 0) this.keyboard = false;
        this.highlight = under;
      }
    }
    this.lastRow = this.highlight;
  }

  /** The highlight's frame: 5 frames of 6 original ticks (frmslcm1–5). */
  get highlightFrame() {
    return Math.floor(this.anim / this.frameTicks);
  }
}
