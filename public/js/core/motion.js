// The motion library that scroll slots, shakes and panel slides share (docs/engine-spec.md, Motion Curves).
// All arithmetic is the exe's: integers, C division (toward zero), and a 4096-unit fixed-point sine.

const TURN = 4096;
/** The engine's fixed-point sine and cosine (0x423d10, 0x423cf0): 4096 units to a turn, 12-bit results. */
export const S = (x) => Math.trunc(Math.sin((x * 2 * Math.PI) / TURN) * 4096);
export const C = (x) => Math.trunc(Math.cos((x * 2 * Math.PI) / TURN) * 4096);
const div = (a, b) => Math.trunc(a / b) || 0;

// For the page's drawing between frames (public/js/smooth.js), which the game itself never reads: an id for each
// run of a motion, since it glides only between two positions the same run gave (a new motion, a restart or a jump
// to the end gets a new id); and beside each position the game shows, the same point of the curve unrounded
// (`shownExact`), since a slow motion's whole pixels come a few frames apart.
let runs = 0;
export const newRun = () => ++runs;
const sine = (u) => Math.sin((u * 2 * Math.PI) / TURN); // u in 4096ths of a turn, unrounded

/**
 * One motion from (x0, y0) to (x1, y1) over `steps` ticks on curve `type`. Each tick() returns the position to
 * show on that tick, which is the one worked out on the tick before.
 */
export class Motion {
  constructor(type, x0, y0, x1, y1, steps) {
    this.id = newRun();
    this.type = type;
    this.x0 = x0;
    this.y0 = y0;
    this.x1 = x1;
    this.y1 = y1;
    const cap = type === 1 ? 4096 : [3, 4, 6, 7, 8].includes(type) ? 1024 : Infinity;
    this.steps = Math.min(Math.max(1, steps | 0), cap);
    this.k = 0;
    this.finished = type === 5;
    this.phase = 0; // φ
    this.next = type === 7 ? [x0 + x1, y0 + y1] : [x0, y0];
    if (type === 2) this.step = [div((x1 - x0) * 100, this.steps), div((y1 - y0) * 100, this.steps)];
    if (type === 3 || type === 4) this.P = div(102400, this.steps);
    if (type === 6 || type === 8) this.P = 2 * div(102400, this.steps);
    if (type === 7) {
      this.A = 102400;
      this.B = 0;
    }
    if (type === 1) {
      this.circleStep = div(40960, this.steps);
      this.dir = 0;
      this.next = this.circleAt(0);
    }
    this.nextExact = type === 1 ? this.circleExact(0) : this.next;
    this.shownExact = this.nextExact;
  }

  /** `…Loc01Dir01Rad40960 dir,phase`: a circle's starting phase, in 40960ths of a turn, and its direction. */
  setCircle(dir, phase) {
    this.dir = dir;
    this.phase = phase;
    this.next = this.circleAt(phase);
    this.nextExact = this.circleExact(phase);
    this.id = newRun();
  }

  circleAt(phi) {
    const a = div(phi, 10);
    return [this.x0 + div(S(a) * this.x1, 4096), this.y0 + div(C(a) * this.y1, 4096)];
  }

  circleExact(phi) {
    return [this.x0 + sine(phi / 10) * this.x1, this.y0 + sine(phi / 10 + 1024) * this.y1];
  }

  get end() {
    return this.type === 7 ? [this.x0, this.y0] : [this.x1, this.y1];
  }

  /**
   * Zeroes the tick count, as a layer does for a looping shake on every tick after its first finish (0x40ee39).
   * The finished mark stays, and the phases carry on, so the shake never stops.
   */
  restart() {
    this.k = 0;
  }

  tick() {
    if (this.type === 5) {
      this.shownExact = [this.x0, this.y0];
      return [this.x0, this.y0];
    }
    if (this.type === 1) { // a circle runs until stopped
      const shown = this.next;
      this.shownExact = this.nextExact;
      this.phase += this.dir ? -this.circleStep : this.circleStep;
      if (this.phase > 40846) this.phase -= 40960;
      if (this.phase < 0) this.phase += 40960;
      this.next = this.circleAt(this.phase);
      this.nextExact = this.circleExact(this.phase);
      return shown;
    }
    if (this.k >= this.steps) { // finished: the counter alone decides (0x424360)
      this.finished = true;
      this.shownExact = this.end;
      return this.end;
    }
    this.k++;
    const shown = this.next;
    this.shownExact = this.nextExact;
    this.next = this.compute();
    this.nextExact = this.exact();
    return shown;
  }

  /** The point compute() just gave, unrounded: the same curve, phase and step, without the integer cuts. */
  exact() {
    const { type, x0, y0, k } = this;
    const dx = this.x1 - x0;
    const dy = this.y1 - y0;
    const along = (s, part = 1) => [x0 + dx * s * part, y0 + dy * s * part];
    switch (type) {
      case 2: return [(x0 * 100 + k * this.step[0]) / 100, (y0 * 100 + k * this.step[1]) / 100];
      case 3: return along(sine(this.phase / 100));
      case 4: return along(1 - sine(1024 - this.phase / 100));
      case 6: return along(1 - sine(1024 - this.phase / 100), 0.5);
      case 8: {
        if (k < div(this.steps, 2)) return along(Math.abs(sine(2048 - this.phase / 100)), 0.5);
        const s = Math.abs(sine(this.phase / 100));
        return [x0 + dx - (dx * s) / 2, y0 + dy - (dy * s) / 2];
      }
      default: return this.next; // the shake: stepped, as the game has it
    }
  }

  compute() {
    const { type, x0, y0, k } = this;
    const dx = this.x1 - x0;
    const dy = this.y1 - y0;
    switch (type) {
      case 2:
        return [div(x0 * 100 + k * this.step[0], 100), div(y0 * 100 + k * this.step[1], 100)];
      case 3: {
        this.phase += this.P;
        const s = S(div(this.phase, 100));
        return [x0 + div(dx * s, 4096), y0 + div(dy * s, 4096)];
      }
      case 4: {
        this.phase += this.P;
        const s = 4096 - S(1024 - div(this.phase, 100));
        return [x0 + div(dx * s, 4096), y0 + div(dy * s, 4096)];
      }
      case 6: {
        this.phase += this.P;
        const s = 4096 - S(1024 - div(this.phase, 100));
        return [x0 + div(div(dx * s, 4096), 2), y0 + div(div(dy * s, 4096), 2)];
      }
      case 8: {
        this.phase += this.P;
        if (k < div(this.steps, 2)) {
          const s = Math.abs(S(2048 - div(this.phase, 100)));
          return [x0 + div(div(dx * s, 4096), 2), y0 + div(div(dy * s, 4096), 2)];
        }
        const s = Math.abs(S(div(this.phase, 100)));
        return [x0 + dx - div(div(dx * s, 4096), 2), y0 + dy - div(div(dy * s, 4096), 2)];
      }
      case 7: { // the decaying shake (anime.SetJoGeDo)
        this.A -= div(102400, this.steps);
        const e = S(div(this.A, 100));
        const amp = [div(this.x1 * e, 4096), div(this.y1 * e, 4096)];
        this.B += 64000;
        if (this.B > 102400) this.B -= 102400;
        const s = S(div(this.B, 100));
        const j = amp.map((a) => div(s * a + 4095, 4096));
        const sign = this.B <= 51200 ? 1 : -1;
        return [x0 + sign * j[0], y0 + sign * j[1]];
      }
      default:
        return [this.x1, this.y1];
    }
  }
}
