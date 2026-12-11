// The two photo windows, event2 and event3 (docs/engine-spec.md, Event Windows; the class at 0x4136e0–0x4146d0).
//
// event2 is framed: frmeve10 (400 × 300, through frmeve10m) with the picture showing through a 320 × 240 view at
// (40, 30). event3 has no frame: the picture is the window. Both only show things; no wait depends on them.
import { Motion, newRun } from './motion.js';

const VIEW = [320, 240]; // event2's view (+0x568, +0x56c)
const sizeOf = (sizes, name) => sizes[String(name).toLowerCase()];

export class EventWindow {
  /** `kind` 2 or 3; `sizes`: event picture stem → [w, h]; `env`: report(). */
  constructor(kind, sizes, env) {
    this.framed = kind === 2;
    this.sizes = sizes;
    this.env = env;
    this.baseX = this.framed ? 0 : 7; // where locate put it (+0x74c, +0x750)
    this.baseY = this.framed ? 0 : 10;
    this.x = this.baseX; // where it is drawn: the base, or the base moved by a shake
    this.y = this.baseY;
    this.state = 0; // 0 hidden, 1 shown, 3 closing: 2 frames in which nothing is drawn (+0x57c, +0x580)
    this.count = 0;
    this.picture = null; // event2's picture
    this.offset = [0, 0]; // event2: where the view starts in the picture (+0x570, +0x574)
    this.scrollMotion = null;
    this.colour = null; // event2's colour fade: { p, step, rgb, running }
    this.frames = [null, null]; // event3: frame 0 is drawn, frame 1 is what an overlap fades to
    this.mode = 1; // event3 (+0x758): 1 frame 0; 2 frame 0 after load a,b; 4 an overlap running
    this.fade = null; // event3's overlap: { p, w }, w the weight left to frame 0's old picture
    this.shake = null;
  }

  /** The port's: hidden and empty at its first place, as at start-up (stage.js, reset). */
  reset() {
    this.baseX = this.framed ? 0 : 7;
    this.baseY = this.framed ? 0 : 10;
    this.settle();
    this.state = 0;
    this.count = 0;
    this.picture = null;
    this.frames = [null, null];
    this.mode = 1;
    this.fade = null;
  }

  has(name) {
    if (sizeOf(this.sizes, name)) return true;
    this.env.report('missing', `picture ${name || '(empty name)'}`);
    return false;
  }

  /** locate x,y (0x413870). */
  locate(x, y) {
    this.baseX = this.x = x;
    this.baseY = this.y = y;
  }

  /** What every load does first (0x413830): the motions and fades stop, and the window goes back to its place. */
  settle() {
    this.scrollMotion = null;
    this.shake = null;
    this.colour = null;
    this.offset = [0, 0];
    this.x = this.baseX;
    this.y = this.baseY;
  }

  /** load name (0x4138a0): event2's picture, or event3's frame 0. */
  load(name) {
    this.settle();
    if (!this.has(name)) return;
    if (this.framed) {
      this.picture = name;
      return;
    }
    this.frames[0] = name;
    this.mode = 1;
    this.fade = null;
  }

  /** event3.load a,b (0x413a20): a in frame 0, b in frame 1, shown as frame 0 with no fade. */
  loadPair(a, b) {
    this.shake = null;
    this.x = this.baseX;
    this.y = this.baseY;
    if (!this.has(a)) return;
    this.frames[0] = a;
    if (!this.has(b)) return;
    this.frames[1] = b;
    this.fade = null; // a fade running is cut: frame 0 is replaced
    this.mode = 2;
  }

  /** open / close (0x413cf0): at once, both. */
  open() {
    this.state = 1;
  }

  close() {
    this.state = 3;
    this.count = 2;
  }

  /** whitein, fadein (0x413ad0): from the colour to the picture; whiteout, fadeout (0x413b00) the other way. */
  colourFade(rgb, inward) {
    this.colour = { id: newRun(), p: inward ? 0 : 100, step: inward ? 10 : -10, rgb, running: true };
  }

  /** event2.scroll dir,steps[,type] (0x413ba0): the view pans across the picture, edge to edge. */
  scroll(dir, steps, type) {
    const [w, h] = sizeOf(this.sizes, this.picture ?? '') || VIEW;
    const W = w - VIEW[0];
    const H = h - VIEW[1];
    const ends = [
      [0, 0, W, 0], [W, 0, 0, 0], [0, 0, 0, H], [0, H, 0, 0],
      [0, 0, W, H], [W, H, 0, 0], [0, H, W, 0], [W, 0, 0, H],
    ][dir] || [dir, dir, dir, dir];
    this.scrollMotion = new Motion(type || 2, ...ends, steps);
  }

  /** event3.loadOverLap name (0x4140d0): fades frame 0 to the picture, as bmp.overlap does, 3 a frame. */
  overlap(name) {
    this.shake = null;
    this.x = this.baseX;
    this.y = this.baseY;
    if (this.mode === 4 && this.fade) this.frames[0] = this.frames[1]; // a fade running is finished first (0x413540)
    if (!this.has(name)) return;
    this.frames[1] = name;
    this.fade = { id: newRun(), p: 0, w: 1 };
    this.mode = 4;
  }

  /** event3.shindo dx,dy,steps (0x413c80): the SetJoGeDo shake, around where the window was put. */
  shindo(dx, dy, steps) {
    this.shake = new Motion(7, this.baseX, this.baseY, dx, dy, steps);
  }

  /** One frame (0x4141e0). */
  tick() {
    this.offsetRun = null;
    this.fadeEnded = null;
    if (this.state === 3) {
      if (--this.count <= 0) this.state = 0;
      return;
    }
    if (this.state === 0) return;
    if (this.scrollMotion) {
      this.offsetRun = this.scrollMotion.id; // for the page's drawing between frames
      this.offset = this.scrollMotion.tick();
      if (this.scrollMotion.finished) this.scrollMotion = null;
    }
    if (this.shake) {
      [this.x, this.y] = this.shake.tick();
      if (this.shake.finished) this.shake = null;
    }
    const c = this.colour;
    if (c?.running) {
      c.p += c.step;
      if (c.p > 100 || c.p < 0) {
        c.p = Math.max(0, Math.min(100, c.p));
        c.running = false;
      }
    }
    const f = this.fade;
    if (this.mode === 4 && f) {
      if (f.p >= 100) { // the first frame p reaches 100, frame 1 is copied into frame 0
        this.frames[0] = this.frames[1];
        this.fade = null;
        this.fadeEnded = f.id;
        this.mode = 1;
      } else {
        const L = Math.max(7, Math.trunc(f.p / 4));
        f.w *= (100 - L) / 100;
        f.p += 3;
      }
    }
  }

  /** What to draw this frame, or null. */
  drawn() {
    if (this.state !== 1) return null;
    if (this.framed) {
      return { framed: true, x: this.x, y: this.y, picture: this.picture, offset: this.offset, offsetRun: this.offsetRun, view: VIEW, colour: this.colour && { id: this.colour.id, p: this.colour.p, rgb: this.colour.rgb } };
    }
    return { framed: false, x: this.x, y: this.y, picture: this.frames[0], next: this.fade ? this.frames[1] : null, w: this.fade ? this.fade.w : 1, fade: this.fade?.id ?? null, fadeEnded: this.fadeEnded };
  }
}
