// What is on screen in the picture area: the background, the 30 anime layers and the portraits
// (docs/engine-spec.md, Layer Tick, Picture Frames, Backgrounds, Portraits). Each frame `tick()` steps them and
// leaves `drawn`: the layers' draw list for that frame, in draw order, which the page replays as it is. Each entry
// also says which layer drew it and which motion runs moved it, for the page's drawing between frames.
import { Motion, newRun } from './motion.js';
import { EventWindow } from './event-window.js';
import { joinOf } from './loops.js';

const LAYERS = 30; // made at start-up, each hidden (0x40dc36 builds the list; layer constructor 0x40e560)
const AREA = [0, 0, 800, 436];
const sizeOf = (catalog, name) => catalog[String(name).toLowerCase()];

/** Visibility, as 0x40cf20 sets it on a layer or on the manager: hidden, and a state that counts down to 0. */
class Shown {
  constructor() {
    this.hidden = true;
    this.state = 0;
    this.count = 0;
  }

  set(hidden) {
    this.hidden = hidden;
    if (!hidden) this.state = 1;
    else {
      this.state = 3;
      this.count = 2;
    }
  }

  tick() {
    if (this.state === 3 && --this.count <= 0) this.state = 0;
  }
}

/** A scroll slot: a motion and the set-up to run again when a looping slot finishes. */
class Slot {
  constructor(make, loop) {
    this.make = make;
    this.loop = loop;
    this.motion = make();
    this.join = null; // how it goes on through its restart (loops.js), and the laps it has run
    this.laps = 0;
  }

  /** The picture this slot moves is `name`: a loop of a picture that carries on is one run, lap after lap. */
  joined(name, size) {
    this.join = this.loop ? joinOf(name, size, this.motion) : null;
    if (this.join) this.join.run = newRun();
  }

  step() {
    const { motion, join } = this;
    const { k } = motion;
    const at = motion.tick();
    // for the page's drawing between frames: the run that gives this position, and the position unrounded
    this.shown = { run: join ? join.run : motion.id, lap: this.laps, at, exact: motion.shownExact };
    if (join) {
      this.shown.by = join.by;
      this.shown.tick = k;
      if (join.even) {
        this.shown.even = true;
        this.shown.exact = [motion.x0, motion.y0].map((v, i) => v + (join.by[i] * k) / (motion.steps + 1));
      }
    }
    if (motion.finished && this.loop && motion.type !== 1) {
      this.motion = this.make();
      this.laps++;
    }
    return at;
  }
}

export class Layer {
  constructor() {
    this.vis = new Shown();
    this.frames = []; // picture names
    this.masks = []; // mask names; frame k uses mask k
    this.table = [];
    this.entry = 0;
    this.shown = 0; // the frame number the next draw selects (+0x250)
    this.reset();
    this.light = null;
  }

  /** 0x40e6d0: scrolls and shake off, crop off, position 0,0, screen clip 0,0,800,600. */
  reset() {
    this.a = null;
    this.b = null;
    this.shake = null;
    this.shakeLoop = false;
    this.crop = null;
    this.clip = [0, 0, 800, 600];
    this.clipOn = true;
    this.x = 0;
    this.y = 0;
  }

  /** 0x4028f0: the frames, masks and time table go. */
  clearPictures() {
    this.frames = [];
    this.masks = [];
    this.table = [];
    this.entry = 0;
    this.shown = 0;
  }

  addFrame(name) {
    this.frames.push(name);
    this.table.push({ frame: this.frames.length - 1, dur: 1, mode: 1, next: 0, count: 0, t: 0, n: 0 });
    this.entry = 0;
    this.shown = 0;
  }

  /** The draw of one tick (0x40ed90): the shake, the scrolls, the picture, then the frame step. */
  tick(random) {
    if (this.vis.hidden || this.vis.state === 0 || !this.frames.length) return null;
    let sx = 0;
    let sy = 0;
    if (this.shake) {
      [sx, sy] = this.shake.tick();
      if (this.shake.finished) {
        if (this.shakeLoop) this.shake.restart();
        else this.shake = null;
      }
    }
    let ox = 0;
    let oy = 0;
    const slots = [];
    if (this.a) {
      [ox, oy] = this.a.step();
      // A strip's offset, like a shake's, belongs to the current tick. Slot B can still pan over it.
      if (!this.a.frameStrip) slots.push(this.a.shown);
      if (this.b) {
        const [bx, by] = this.b.step();
        ox += bx;
        oy += by;
        slots.push(this.b.shown);
      }
    }
    const k = Math.min(this.shown, this.frames.length - 1);
    const entry = {
      name: this.frames[k],
      mask: this.masks.length ? this.masks[Math.min(k, this.masks.length - 1)] : null,
      x: this.x + sx + ox,
      y: this.y + sy + oy,
      at: [this.x, this.y], // the layer's place, and what each scroll slot added to it (shakes stay stepped)
      slots,
      clip: this.clipOn ? this.clip : null,
      crop: this.crop,
      light: this.light ? lightBlend(this.light, random) : null,
    };
    const looping = this.a && [this.a, this.b].find((s) => s?.join);
    if (looping) {
      const { by, size, span, blend, later, dissolve } = looping.join;
      const { lap, tick } = looping.shown;
      entry.loop = { by, size, span };
      if (blend) Object.assign(entry.loop, { blend, fresh: later && lap === 0 });
      if (dissolve) {
        entry.loop.dissolves = true;
        if (lap > 0 && tick < dissolve) entry.loop.old = [tick / dissolve, (tick + 1) / dissolve]; // how far it has faded
      }
    }
    this.stepFrames();
    return entry;
  }

  /** 0x403930: the time table moves on; the frame chosen here is the one the next draw shows. */
  stepFrames() {
    const e = this.table[this.entry];
    if (!e) return;
    e.t++;
    this.shown = e.frame;
    if (e.t < Math.max(1, e.dur)) return;
    e.t = 0;
    const last = this.table.length - 1;
    switch (e.mode) {
      case 0: this.entry = 0; break;
      case 1: this.entry = this.entry >= last ? 0 : this.entry + 1; break;
      case 2: this.entry = Math.min(e.next, last); break;
      case 3:
        if (e.n < e.count - 1) {
          e.n++;
          this.entry = Math.min(e.next, last);
        } else {
          e.n = 0;
          this.entry = this.entry >= last ? 0 : this.entry + 1;
        }
        break;
      default: break; // 4: stay for good
    }
  }
}

/** The light blend of SetHikariMonoMode for one draw: L worked out again every time (0x404040). */
function lightBlend({ mode, a, b }, random) {
  const r = (n) => (n > 0 ? Math.floor(random() * 0x8000) % n : 0); // rand() % a, with a = 0 read as 0
  switch (mode) {
    case 1: return { op: 'lighten', alpha: 1 };
    case 2: return { op: 'lighter', alpha: a / 100 };
    case 3: return { op: 'lighter', alpha: Math.max(b - r(a), 0) / 100 };
    case 4: return { op: 'lighter', alpha: (100 - r(a)) / 100 };
    case 7: return { op: 'lighter', alpha: a / 100, skipGreen: true };
    default: return { op: 'lighter', alpha: 1 };
  }
}

/** The background: a picture, or a fade toward one (bmp.overlap, 0x411280). */
class Background {
  constructor() {
    this.name = null; // black until the first bmp
    this.fade = null;
    this.ended = null; // the fade that ran out on this frame
  }

  step() {
    this.ended = null;
    const f = this.fade;
    if (!f) return;
    if (f.p >= 100) { // the first frame p reaches 100, the picture is copied whole
      this.fade = null;
      this.ended = f.id; // ran out, not cut short (for the page's drawing between frames)
      return;
    }
    const L = Math.max(7, Math.trunc(f.p / 4));
    f.w *= (100 - L) / 100; // the old picture's weight after this blend
    f.p += f.speed;
    f.blends++;
  }
}

/** The five portrait windows (0x447efc). */
const FACE_AT = [[20, 200], [620, 200], [200, 200], [440, 200], [320, 200]];
class Face {
  constructor(i) {
    this.at = FACE_AT[i];
    this.x = this.at[0];
    this.y = this.at[1];
    this.state = 0;
    this.count = 0;
    this.style = 0;
    this.name = null;
  }

  tick() {
    if ((this.state === 2 || this.state === 3) && --this.count <= 0) this.state = this.state === 2 ? 1 : 0;
  }
}

export const FACE_STYLES = {
  0: { frame: 'frmface0', mask: 'frmfacem', inset: [18, 20], light: null },
  10: { frame: 'frmfcb00', mask: null, inset: [10, 12], light: { mode: 3, a: 10, b: 100 } },
};

export class Stage {
  /** `sizes`: event picture stem → [w, h]; `env`: random() and report(). */
  constructor(sizes, env) {
    this.sizes = sizes;
    this.env = env;
    this.layers = Array.from({ length: LAYERS }, () => new Layer());
    this.manager = new Shown();
    this.currentIndex = 0;
    this.bg = new Background();
    this.faces = [0, 1, 2, 3, 4].map((i) => new Face(i));
    this.events = { 2: new EventWindow(2, sizes, env), 3: new EventWindow(3, sizes, env) }; // the photo windows
    this.drawn = [];
    this.faceDrawn = [];
    this.resets = 0; // how many times `reset` has cleared it: what draws it tells a cleared screen by this
  }

  random = () => (this.env.random ? this.env.random() : Math.random());

  get current() {
    return this.layers[this.currentIndex];
  }

  layer(n) {
    return this.layers[Math.max(0, Math.min(LAYERS - 1, n | 0))];
  }

  /** One frame: the background's fade step, the layers in order, back to front, the photo windows, the portraits. */
  tick() {
    this.bg.step();
    this.manager.tick();
    this.drawn = [];
    if (this.manager.state !== 0) {
      this.layers.forEach((l, layer) => {
        const e = l.tick(this.random);
        if (e) this.drawn.push({ ...e, layer });
      });
    }
    this.events[2].tick();
    this.events[3].tick();
    this.faceDrawn = [];
    for (const f of this.faces) {
      f.tick();
      if (f.state === 1 || f.state === 2) {
        const style = FACE_STYLES[f.style] || FACE_STYLES[0];
        this.faceDrawn.push({ ...style, x: f.x, y: f.y, name: f.name, light: style.light && lightBlend(style.light, this.random) });
      }
    }
  }

  /**
   * The port's: the picture area as a script finds it after `anime.init` on a black screen, with no portrait or photo
   * window showing. For a load or jump made from outside the scripts (the original's debug reload does the same,
   * 0x417340).
   */
  reset() {
    this.resets++;
    this.init();
    this.bg.name = null;
    this.bg.fade = null;
    this.bg.ended = null;
    for (const f of this.faces) {
      f.state = 0;
      f.count = 0;
      f.style = 0;
      f.name = null;
    }
    this.events[2].reset();
    this.events[3].reset();
    this.drawn = [];
    this.faceDrawn = [];
  }

  // ---- anime.* ----

  setAll(hidden) {
    for (const l of this.layers) l.vis.set(hidden);
  }

  deleteAll() {
    this.manager.set(true);
    for (const l of this.layers) l.clearPictures();
    this.currentIndex = 0;
  }

  /** anime.init (0x40dc40 and its handler): DeleteAll, reset every layer, then viewport 0,0,800,436, show all. */
  init() {
    this.deleteAll();
    for (const l of this.layers) {
      l.reset();
      l.clipOn = false;
      l.light = null;
    }
    this.manager.set(false);
    this.viewport(...AREA);
    this.setAll(false);
  }

  viewport(x1, y1, x2, y2) {
    const r = rect(x1, y1, x2, y2);
    for (const l of this.layers) {
      l.clip = r;
      l.clipOn = true;
    }
  }

  load(name) {
    this.current.addFrame(name);
  }

  loadAndMask(name, mask) {
    this.current.addFrame(name);
    this.current.masks.push(mask);
  }

  /** mirror a,b: copies of all of layer a's frames and masks, appended to layer b with default entries. */
  mirror(a, b) {
    const from = this.layer(a);
    const to = this.layer(b);
    const masks = [...from.masks];
    for (const f of [...from.frames]) to.addFrame(f);
    to.masks.push(...masks);
  }

  scroll(which, x0, y0, x1, y1, steps, type, loop) {
    const l = this.current;
    if (which === 'b' && !l.a) return; // SetScroll03 is refused unless slot A is on
    // The c176 pan starts ten rows beyond the picture in both the story and the album.
    // Start at its bottom edge so the previous scene can't show underneath.
    if (which === 'a' && l.frames[0]?.toLowerCase() === 'c176' && y0 === -443) {
      const size = sizeOf(this.sizes, l.frames[0]);
      if (size) y0 = l.clip[3] - size[1];
    }
    const t = type || 2;
    l[which] = new Slot(() => new Motion(t, x0, y0, x1, y1, steps), !!loop);
    this.joinLoop(l, l[which]);
  }

  joinLoop(l, slot) {
    const name = l.frames[Math.min(l.shown, l.frames.length - 1)] ?? '';
    slot.joined(name, sizeOf(this.sizes, name));
  }

  /** SetScroll dir,steps,type,loop: edge to edge of the clip rectangle, in slot A. */
  scrollEdge(dir, steps, type, loop) {
    const l = this.current;
    const name = l.frames[Math.min(l.shown, l.frames.length - 1)] ?? '';
    const [w, h] = sizeOf(this.sizes, name) || [0, 0];
    const W = l.clip[2] - w;
    const H = l.clip[3] - h;
    const ends = [
      [0, 0, W, 0], [W, 0, 0, 0], [0, 0, 0, H], [0, H, 0, 0],
      [0, 0, W, H], [W, H, 0, 0], [0, H, W, 0], [W, 0, 0, H],
    ][dir] || [0, 0, 0, 0];
    this.scroll('a', ...ends, steps, type, loop);
    // A linear scroll of one whole view per tick selects consecutive frames in a strip
    // (all three monorails). Interpolating it would show pieces of two frames at once.
    if (l.a.motion.type !== 2 || steps < 1) return;
    l.a.frameStrip = (dir <= 1 && w === (steps + 1) * l.clip[2] && l.clip[0] === 0)
      || ((dir === 2 || dir === 3) && h === (steps + 1) * l.clip[3] && l.clip[1] === 0);
  }

  circle(which, dir, phase) {
    const slot = this.current[which];
    if (slot && slot.motion.type === 1) slot.motion.setCircle(dir, phase);
  }

  scrollEnd(n) {
    const l = this.layer(n);
    for (const s of [l.a, l.b]) {
      if (!s || s.motion.type === 1) continue;
      s.loop = false;
      s.join = null;
      s.motion.k = s.motion.steps;
      s.motion.id = newRun(); // a jump to the end
    }
  }

  joGeDo(dx, dy, steps, loop) {
    this.current.shake = new Motion(7, 0, 0, dx, dy, steps);
    this.current.shakeLoop = !!loop;
  }

  copyScroll(a, b) {
    const from = this.layer(a);
    const to = this.layer(b);
    for (const k of ['a', 'b']) {
      if (!from[k]) continue;
      const loop = to[k]?.loop ?? false;
      const slot = Object.create(Slot.prototype);
      Object.assign(slot, from[k], { loop, motion: Object.assign(Object.create(Motion.prototype), from[k].motion) });
      to[k] = slot;
      this.joinLoop(to, slot);
    }
  }

  copyJoGeDo(a, b) {
    const from = this.layer(a);
    if (!from.shake) return;
    this.layer(b).shake = Object.assign(Object.create(Motion.prototype), from.shake);
  }

  setTimeCount(durs) {
    const l = this.current;
    durs.forEach((d, i) => {
      if (d && l.table[i]) l.table[i].dur = d;
    });
    l.entry = 0;
  }

  setTimeTable(i, frame, dur, mode, next, count) {
    const l = this.current;
    while (l.table.length <= i) l.table.push({ frame: 0, dur: 0, mode: 0, next: 0, count: 0, t: 0, n: 0 });
    Object.assign(l.table[i], { frame, dur, mode, next, count });
    l.entry = 0;
  }

  // ---- bmp.* ----

  /** bmp.load: a picture up to 800 × 436 replaces the background; a larger one is panned on layer 0. */
  bmpLoad(name, flip) {
    this.setAll(true);
    const size = sizeOf(this.sizes, name);
    if (!size) {
      this.env.report('missing', `picture ${name || '(empty name)'}`);
      return;
    }
    const [w, h] = size;
    if (w <= 800 && h <= 436) {
      this.bg.name = name;
      this.bg.fade = null;
      return;
    }
    const wide = w > 800;
    const tall = h > 436;
    const dir = wide && tall ? 6 : wide ? (flip ? 0 : 1) : (flip ? 2 : 3);
    this.deleteAll();
    this.init();
    this.setAll(false);
    this.viewport(...AREA);
    this.load(name);
    this.scrollEdge(dir, 70, 6, 0);
  }

  /** bmp.overlap: fades from what is on screen to the picture. */
  bmpOverlap(name, speed) {
    this.setAll(true);
    if (!sizeOf(this.sizes, name)) {
      this.env.report('missing', `picture ${name || '(empty name)'}`);
      return;
    }
    this.bg.name = name;
    this.bg.fade = { id: newRun(), p: 0, speed: speed > 0 ? speed : 6, w: 1, blends: 0 };
  }

  bmpFlash() {
    this.setAll(true);
    this.bg.fade = null;
  }

  // ---- face.* ----

  face(n) {
    const f = this.faces[n - 1];
    if (!f) this.env.report('error', `face window ${n} doesn't exist`);
    return f;
  }

  faceOpen(n, name, style) {
    const f = this.face(n);
    if (!f) return;
    f.style = FACE_STYLES[style] ? style : 0;
    f.name = name;
    f.state = 2;
    f.count = 2;
  }

  faceLoad(n, name) {
    const f = this.face(n);
    if (f) f.name = name;
  }

  faceClose(n) {
    const f = this.face(n);
    if (!f || f.state === 0) return;
    f.state = 3;
    f.count = 2;
  }
}

function rect(x1, y1, x2, y2) {
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
}
