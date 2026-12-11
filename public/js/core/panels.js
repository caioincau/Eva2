// The command bar and the start panel (docs/engine-spec.md, Command Bar and Panels). Both are rows of switches
// on art from imgfrm; their states are 0 closed, 2 opening, 1 open, 3 closing.
import { Motion } from './motion.js';

export const KEY = { left: 1, right: 2, up: 3, down: 4 };

/**
 * A switch (class 0x40efb0): closed at rest, its lift played one frame a frame while highlighted and then
 * open, and lit while pressed.
 */
export class Switch {
  constructor(sizes, { x, y, closed, open, lit, frames }) {
    this.sizes = sizes; // imgfrm stem → [w, h]
    this.x = x;
    this.y = y;
    this.pics = { closed, open, lit };
    this.frames = frames;
    this.phase = 0; // 0 closed, 1..frames.length lifting, frames.length + 1 open
    this.highlighted = false;
    this.lit = false;
  }

  picture() {
    if (this.lit) return this.pics.lit;
    if (this.phase === 0) return this.pics.closed;
    if (this.phase > this.frames.length) return this.pics.open;
    return this.frames[this.phase - 1];
  }

  /** The rectangle of the picture showing now, left and top edges in, right and bottom out (0x402390). */
  contains(px, py, dx = 0, dy = 0) {
    const [w, h] = this.sizes[this.picture()] || [0, 0];
    const x = this.x + dx;
    const y = this.y + dy;
    return px >= x && py >= y && px < x + w && py < y + h;
  }

  tick() {
    if (this.highlighted && this.phase <= this.frames.length) this.phase++;
    else if (!this.highlighted && this.phase > 0) this.phase--;
  }
}

const frameNames = (prefix, which) => which.map((n) => `${prefix}${String(n).padStart(2, '0')}`);
const ALL = Array.from({ length: 14 }, (_, i) => i + 1);
const FOUR = [1, 5, 9, 13];

/** Moves a row's highlight with the pointer and keys; after a key, the pointer takes over only over a switch. */
class Row {
  constructor(switches, prevKey, nextKey) {
    this.switches = switches;
    this.prevKey = prevKey;
    this.nextKey = nextKey;
    this.highlight = -1;
    this.keyboard = false;
  }

  point(pointer, dx, dy) {
    if (!pointer) return;
    const under = this.switches.findIndex((s) => s.contains(pointer.x, pointer.y, dx, dy));
    if (this.keyboard && under < 0) return;
    this.keyboard = false;
    this.highlight = under;
  }

  key(code) {
    if (code !== this.prevKey && code !== this.nextKey) return;
    this.keyboard = true;
    const last = this.switches.length - 1;
    if (this.highlight < 0) this.highlight = 0;
    else if (code === this.nextKey) this.highlight = Math.min(last, this.highlight + 1);
    else this.highlight = Math.max(0, this.highlight - 1);
  }

  show() {
    this.switches.forEach((s, i) => { s.highlighted = i === this.highlight; });
  }
}

/** A panel's life: opening (slide, then a count), open, closing (slide, then a count). */
class Panel {
  constructor({ slide = 0, from = 0, to = 0, openCount = 3, closeCount = 3 }) {
    this.slide = slide;
    this.from = from;
    this.to = to;
    this.openCount = openCount;
    this.closeCount = closeCount;
    this.state = 0;
    this.y = to;
    this.motion = null;
    this.count = 0;
    this.awaiting = false; // a pick is awaited (….select)
    this.press = null; // { index, left }
    this.picked = false;
  }

  open() {
    this.state = 2;
    this.count = 0;
    this.motion = this.slide ? new Motion(3, 0, this.from, 0, this.to, this.slide) : null;
    this.y = this.slide ? this.from : this.to;
    this.press = null;
    this.picked = false;
    this.row.highlight = -1;
  }

  close() {
    if (this.state === 0) return;
    this.state = 3;
    this.count = 0;
    this.motion = this.slide ? new Motion(4, 0, this.to, 0, this.from, this.slide) : null;
    this.awaiting = false;
  }

  /** Holds the frame loop's waits while opening, open or closing. */
  holds() {
    return this.state !== 0;
  }

  /** One frame: the slide, the counts, the switches' lifts and a press's countdown. */
  tick(input) {
    if (this.state === 0) return;
    if (this.motion && !this.motion.finished) {
      this.y = this.motion.tick()[1];
      if (!this.motion.finished) return;
    }
    if (this.state === 2 && ++this.count >= this.openCount) this.state = 1;
    if (this.state === 3) {
      if (++this.count >= this.closeCount) this.state = 0;
      return;
    }
    if (this.state === 1) this.row.point(input?.pointer, 0, this.y - this.to);
    this.row.show();
    for (const s of this.row.switches) s.tick();
    if (this.press && this.state === 1 && --this.press.left <= 0) {
      this.row.switches[this.press.index].lit = false;
      this.result = this.press.index;
      this.press = null;
      this.picked = true;
    }
  }

  /** The frame loop's input while the panel holds the wait. True once a pick has come. */
  input(inp) {
    if (this.picked) {
      this.picked = false;
      this.awaiting = false;
      return true;
    }
    if (this.press || !this.awaiting) return false;
    for (const k of inp.keys || []) this.row.key(k);
    if ((inp.click || inp.enter) && this.row.highlight >= 0) {
      this.press = { index: this.row.highlight, left: this.pressFrames };
      this.row.switches[this.row.highlight].lit = true;
    }
    return false;
  }
}

/** The command bar: Look, Talk, Move on their plates, and System and End on theirs. */
export class CommandBar extends Panel {
  constructor(sizes) {
    super({ openCount: 3, closeCount: 3 });
    this.pressFrames = 3;
    const story = (prefix, plateX, sx, sy) => new Switch(sizes, {
      x: plateX + sx, y: 472 + sy, closed: `${prefix}cl`, open: `${prefix}op`, lit: `${prefix}dn`, frames: frameNames(prefix, FOUR),
    });
    this.plates = [['cmlook', -2, 472], ['cmtalk', 190, 472], ['cmmove', 382, 472], ['syspnl01', 575, 455]];
    const switches = [
      story('cmlk', -2, 27, 9),
      story('cmtk', 190, 33, 10),
      story('cmmv', 382, 35, 9),
      new Switch(sizes, { x: 575 + 19, y: 455 + 1, closed: 'syspsys1', open: 'syspsys2', lit: 'syspsys3', frames: frameNames('syspsy', FOUR) }),
      new Switch(sizes, { x: 575 + 125, y: 455 + 18, closed: 'syspend1', open: 'syspend2', lit: 'syspend3', frames: frameNames('syspen', ALL) }),
    ];
    this.row = new Row(switches, KEY.left, KEY.right);
  }

  /** command.number for the last pick: 1–3 for the story buttons, 11 for System and 12 for End. */
  get number() {
    return this.result === undefined ? -1 : this.result < 3 ? this.result + 1 : this.result + 8;
  }
}

/** The start panel: Start, Load and Album on `starbase` at (178, 0), sliding in over 10 frames. */
export class StartPanel extends Panel {
  constructor(sizes) {
    super({ slide: 10, from: -600, to: 0, openCount: 3, closeCount: 3 });
    this.pressFrames = 16;
    this.x = 178;
    const sw = (prefix, y) => new Switch(sizes, {
      x: 178 + 62, y, closed: `${prefix}cl`, open: `${prefix}op`, lit: `${prefix}dn`, frames: frameNames(prefix, ALL),
    });
    this.row = new Row([sw('starst', 29), sw('starld', 182), sw('starab', 333)], KEY.up, KEY.down);
  }

  get number() {
    return this.result === undefined ? 0 : this.result + 1;
  }
}
