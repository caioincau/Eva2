// The command bar and the start panel (docs/engine-spec.md, Command Bar and Panels). Both are rows of switches
// on art from imgfrm; their states are 0 closed, 2 opening, 1 open, 3 closing.
import { Motion } from './motion.js';
import { menuFrames } from './timing.js';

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
    this.hit = null;
  }

  picture() {
    if (this.lit) return this.pics.lit;
    if (this.phase === 0) return this.pics.closed;
    if (this.phase > this.frames.length) return this.pics.open;
    return this.frames[this.phase - 1];
  }

  /**
   * The rectangle of the picture showing now, left and top edges in, right and bottom out (0x402390). A page that
   * draws the switch its own way gives it the rectangle it is hit by (`hit`: { x, y, w, h }).
   */
  contains(px, py, dx = 0, dy = 0) {
    const [w, h] = this.hit ? [this.hit.w, this.hit.h] : this.sizes[this.picture()] || [0, 0];
    const x = (this.hit ? this.hit.x : this.x) + dx;
    const y = (this.hit ? this.hit.y : this.y) + dy;
    return px >= x && py >= y && px < x + w && py < y + h;
  }

  tick() {
    if (this.highlighted && this.phase <= this.frames.length) this.phase++;
    else if (!this.highlighted && this.phase > 0) this.phase--;
  }
}

export const frameNames = (prefix, which) => which.map((n) => `${prefix}${String(n).padStart(2, '0')}`);
export const LIFT_FRAMES = Array.from({ length: 14 }, (_, i) => i + 1);
const FOUR = [1, 5, 9, 13];

/** Moves a row's highlight with the pointer and keys; after a key, the pointer takes over only over a switch. */
export class Row {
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
export class Panel {
  constructor({ slide = 0, from = 0, to = 0, openCount = 3, closeCount = 3, pressFrames = 3, menuClock = false }) {
    // Retain slide and press durations while advancing the lift one picture per menu tick.
    const ticks = n => menuClock ? menuFrames(n) : n;
    this.slide = ticks(slide);
    this.from = from;
    this.to = to;
    this.openCount = ticks(openCount);
    this.closeCount = ticks(closeCount);
    this.pressFrames = ticks(pressFrames);
    this.state = 0;
    this.y = to;
    this.motion = null;
    this.count = 0;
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
    this.rest();
  }

  /**
   * Every switch closed, unlit and not highlighted. No switch stays lit by a press that never finished (one begun
   * as the panel closed, or cut off by a load); and none comes back lifted or highlighted, since a tick does
   * nothing to the switches while the panel slides or closes, and one left so was drawn so all through the next
   * opening: the command bar's last cover up and falling shut, the system panel's close box pressed.
   */
  rest() {
    for (const s of this.switches || this.row.switches || []) { // the album keeps its switches itself, not in a row
      s.lit = false;
      s.highlighted = false;
      s.phase = 0;
    }
  }

  close() {
    if (this.state === 0) return;
    this.state = 3;
    this.count = 0;
    this.motion = this.slide ? new Motion(4, 0, this.to, 0, this.from, this.slide) : null;
  }

  /** Closed at once, waiting for nothing (the route explorer's restore). */
  shut() {
    this.state = 0;
    this.count = 0;
    this.motion = null;
    this.press = null;
    this.rest();
    this.y = this.slide ? this.from : this.to;
  }

  /** Open at once, as if its slide and count were over (the route explorer's restore). */
  openNow() {
    this.state = 1;
    this.count = 0;
    this.motion = null;
    this.press = null;
    this.picked = false;
    this.y = this.to;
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

  /**
   * The frame loop's input while the panel holds the wait, whatever the wait is: a press starts whenever a switch
   * is highlighted, with no ….select needed (0x408040, 0x409c90, 0x40a7b0). True once a pick has come.
   */
  input(inp) {
    if (this.picked) {
      this.picked = false;
      return true;
    }
    if (this.press) return false;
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
  constructor(sizes, menuClock = false) {
    super({ menuClock });
    const lift = menuClock ? LIFT_FRAMES : FOUR;
    const story = (prefix, plateX, sx, sy) => new Switch(sizes, {
      x: plateX + sx, y: 472 + sy, closed: `${prefix}cl`, open: `${prefix}op`, lit: `${prefix}dn`, frames: frameNames(prefix, lift),
    });
    this.plates = [['cmlook', -2, 472], ['cmtalk', 190, 472], ['cmmove', 382, 472], ['syspnl01', 575, 455]];
    const switches = [
      story('cmlk', -2, 27, 9),
      story('cmtk', 190, 33, 10),
      story('cmmv', 382, 35, 9),
      new Switch(sizes, { x: 575 + 19, y: 455 + 1, closed: 'syspsys1', open: 'syspsys2', lit: 'syspsys3', frames: frameNames('syspsy', lift) }),
      new Switch(sizes, { x: 575 + 125, y: 455 + 18, closed: 'syspend1', open: 'syspend2', lit: 'syspend3', frames: frameNames('syspen', LIFT_FRAMES) }),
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
  constructor(sizes, menuClock = false) {
    super({ slide: 10, from: -600, pressFrames: 16, menuClock });
    this.x = 178;
    const sw = (prefix, y) => new Switch(sizes, {
      x: 178 + 62, y, closed: `${prefix}cl`, open: `${prefix}op`, lit: `${prefix}dn`, frames: frameNames(prefix, LIFT_FRAMES),
    });
    this.row = new Row([sw('starst', 29), sw('starld', 182), sw('starab', 333)], KEY.up, KEY.down);
  }

  get number() {
    return this.result === undefined ? 0 : this.result + 1;
  }
}

/** The system panel's knobs: sound out (`spanvi…`) and text delay (`spantx…`); `lt` off, `rt` on. */
const KNOBS = [{ x: 672, y: 352, off: 'spanvilt', on: 'spanvirt' }, { x: 672, y: 464, off: 'spantxlt', on: 'spantxrt' }];
const ODD = [1, 3, 5, 7, 9, 11, 13];
// the highlight's numbers: 0 End, 1–8 Save 0–7, 9–16 Load 0–7, 17–24 Void 0–7, 25 the close box, 26–27 the knobs
const CLOSE_BOX = 25;
const KNOB = 26;

/**
 * The system panel's highlight (0x40b5c0): three rows of eight, Save, Load and Void, and a right-hand column of
 * End and the two knobs. The pointer reaches every switch and knob; the keys all but the close box.
 */
class SystemRow {
  constructor(switches, sizes) {
    this.switches = switches;
    this.sizes = sizes;
    this.highlight = -1;
    this.keyboard = false;
    this.nudged = -1; // a knob a key just highlighted
  }

  under(px, py, dx, dy) {
    const i = this.switches.findIndex((s) => s.contains(px, py, dx, dy));
    if (i >= 0) return i;
    const k = KNOBS.findIndex((n) => px >= n.x + dx && py >= n.y + dy && px < n.x + dx + 64 && py < n.y + dy + 64);
    return k >= 0 ? KNOB + k : -1;
  }

  point(pointer, dx, dy) {
    if (!pointer) return;
    const under = this.under(pointer.x, pointer.y, dx, dy);
    if (this.keyboard && under < 0) return;
    this.keyboard = false;
    this.highlight = under;
  }

  key(code) {
    if (![KEY.left, KEY.right, KEY.up, KEY.down].includes(code)) return;
    this.keyboard = true;
    const h = this.highlight;
    if (h < 0 || h === CLOSE_BOX) {
      this.highlight = 1; // the first key highlights Save 0
      return;
    }
    const row = h >= 1 && h <= 24 ? Math.floor((h - 1) / 8) : -1; // 0 Save, 1 Load, 2 Void
    const col = (h - 1) % 8;
    const side = [0, KNOB, KNOB + 1].indexOf(h); // the right-hand column: End, sound, text
    let n = h;
    if (code === KEY.right) n = row < 0 ? h : col < 7 ? h + 1 : [0, KNOB, KNOB + 1][row];
    else if (code === KEY.left) {
      if (row < 0) n = 1 + side * 8 + 7; // End → Save 7, sound → Load 7, text → Void 7
      else n = col > 0 ? h - 1 : row > 0 ? h - 1 : h; // Load 0 → Save 7, Void 0 → Load 7; stops at Save 0
    } else if (code === KEY.down) n = row < 0 ? [KNOB, KNOB + 1, KNOB + 1][side] : row < 2 ? h + 8 : h;
    else if (code === KEY.up) n = row < 0 ? [0, 0, KNOB][side] : row > 0 ? h - 8 : h;
    this.highlight = n;
    if (n >= KNOB) this.nudged = n - KNOB;
  }

  show() {
    this.switches.forEach((s, i) => { s.highlighted = i === this.highlight; });
  }
}

/**
 * The system panel (`systempanel.*`, 0x448510): save, load and delete over eight slots on `spanel`, sliding in
 * over 6 frames. Held, it doesn't tick, take input or hold waits, and stays drawn as it was (the original copies
 * it into the background); a pick holds it until the next systempanel.select.
 */
export class SystemPanel extends Panel {
  constructor(sizes, menuClock = false) {
    super({ slide: 6, from: -600, closeCount: 4, menuClock });
    this.nudgeSteps = menuClock ? menuFrames(3) : 3;
    this.held = false;
    this.lamps = new Array(8).fill(false); // as drawn: refreshed by select and show
    this.used = new Array(8).fill(false); // the slots with a save, which Load and Void need
    this.knobs = [true, true]; // sound out, text types out
    this.nudge = [null, null]; // a knob's 2-pixel jump when a key highlights it (0x40f920)
    this.onKnob = null; // (k, on) when a knob turns
    const sw = (prefix, x, y, frames) => new Switch(sizes, {
      x, y, closed: `${prefix}cl`, open: `${prefix}op`, lit: `${prefix}dn`, frames: frameNames(prefix, frames),
    });
    const switches = [sw('spands', 646, 88, LIFT_FRAMES)];
    for (const [prefix, y] of [['spansv', 144], ['spanld', 257], ['spanvd', 377]]) {
      for (let i = 0; i < 8; i++) switches.push(sw(prefix, 120 + 64 * i, y, menuClock ? LIFT_FRAMES : ODD));
    }
    switches.push(new Switch(sizes, { x: 28, y: 120, closed: 'spanrt1', open: 'spanrt2', lit: 'spanrt3', frames: [] }));
    this.row = new SystemRow(switches, sizes);
  }

  /** systempanel.open (0x40b8c0): set up to slide in, the lamps and knobs read; the handler then holds it. */
  start(used, sound, typing) {
    this.open();
    this.used = [...used];
    this.lamps = [...used];
    this.knobs = [!!sound, !!typing];
    this.nudge = [null, null];
    this.row.keyboard = false;
    this.held = false;
  }

  /** Hold (0x40bb00(1)), or let go with the lamps refreshed (0x40bb00(0), systempanel.select). */
  hold(on, used) {
    this.held = on;
    if (!on) this.refresh(used);
  }

  refresh(used) {
    this.used = [...used];
    this.lamps = [...used];
  }

  close() {
    super.close();
    this.held = false;
  }

  holds() {
    return this.state !== 0 && !this.held;
  }

  shut() {
    super.shut();
    this.held = false;
  }

  /** Open at once and let go, with the lamps read (the route explorer's restore). */
  openNow(used) {
    super.openNow();
    this.held = false;
    this.refresh(used || this.used);
  }

  /** Load and Void need a save in their slot. */
  enabled(i) {
    return !(i >= 9 && i <= 24) || this.used[(i - 1) % 8];
  }

  tick(input) {
    if (this.state === 0 || this.held) return;
    super.tick(input);
    const n = this.row.nudged;
    if (n >= 0) {
      this.nudge[n] = new Motion(2, 2, 0, 0, 0, this.nudgeSteps);
      this.row.nudged = -1;
    }
    this.nudge = this.nudge.map((m) => (m && !m.finished ? m : null));
    this.nudgeAt = this.nudge.map((m) => (m ? m.tick()[0] : 0));
  }

  /**
   * A press on a switch, a knob turned at once, or right click / Esc: the close box at once, with no press. Only
   * while the panel is open (0x40b480 returns nothing in any other state): a click or a right click as it slides
   * is no pick.
   */
  input(inp) {
    if (this.state !== 1) return false;
    if (this.picked) {
      this.picked = false;
      return true;
    }
    if (this.press) return false;
    if (inp.rclick || inp.esc) {
      this.result = CLOSE_BOX;
      return true;
    }
    for (const k of inp.keys || []) this.row.key(k);
    const h = this.row.highlight;
    if (!(inp.click || inp.enter) || h < 0) return false;
    if (h >= KNOB) {
      const k = h - KNOB;
      this.knobs[k] = !this.knobs[k];
      this.onKnob?.(k, this.knobs[k]);
    } else if (this.enabled(h)) {
      this.press = { index: h, left: this.pressFrames };
      this.row.switches[h].lit = true;
    }
    return false;
  }

  /** syspanel.command and syspanel.number for the last pick (0x40b380). */
  get command() {
    const r = this.result;
    if (r === 0) return [4, 0];
    if (r >= 1 && r <= 24) return [1 + Math.floor((r - 1) / 8), (r - 1) % 8];
    return [5, 0];
  }

  /** What to draw: the lamps, then each knob at its place and nudge. */
  knobPictures() {
    return KNOBS.map((n, k) => ({ name: this.knobs[k] ? n.on : n.off, x: n.x + (this.nudgeAt?.[k] || 0), y: n.y }));
  }
}
