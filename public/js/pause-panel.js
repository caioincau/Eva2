// Pause, Save Data, Settings and Hint share a display and a side rail of switches. The flowchart takes
// the whole window. The other pages use the album's screen and page switches.
// On touch screens the same controls are laid out on a separate canvas at finger size.
// The panel does nothing to the game itself. Its host in main.js provides the actions.
import { controlsLayout, dialHit, dialTurn, metalTab, moveControl, paintControls, paintSettings, valueCentre, LAMPS, legend } from './pause-controls.js';
import { Motion } from './core/motion.js';
import { KEY, Switch, frameNames } from './core/panels.js';
import { CELL, CELL_X, CELL_Y, GROUND, SCREEN, STRIP, makeChassis, makePhoneChassis } from './panel-art.js';
import { phoneLayout } from './layout.js';
import { wordsOf, LANG_NAMES } from './ui-words.js';
import { CHAPTERS } from './flow-data.js';
import { FlowView } from './flow-view.js';
import { unwrap } from './reflow.js';
import { FONTS, LAYOUTS, VOLUME_STEPS } from './settings.js';
import { isStory } from './records.js';

export const AMBER = 'rgb(255,156,26)'; // what can be worked: the highlight, values, line work
export const AMBER_DEEP = 'rgb(138,80,8)'; // rules and tracks
export const BONE = 'rgb(241,236,217)'; // letters
export const GREEN = 'rgb(88,208,146)'; // what only tells: the foot's line, the head's small print
const GREEN_DEEP = 'rgb(30,92,62)';
export const DIM = 'rgb(140,136,118)'; // rows that are off: 5.6:1 on the screen's ground
export const RED = 'rgb(255,78,48)';
export const INK = 'rgb(12,9,3)'; // letters on the highlight
const VOID = `rgb(${GROUND.join(',')})`;
const ROW = { x: SCREEN.x + 12, w: SCREEN.w - 24, top: SCREEN.y + 46, pitch: 29, font: 20 };
const FOOT_Y = SCREEN.y + SCREEN.h - 24;
const BODY = { x: SCREEN.x + 24, y: SCREEN.y + 48, w: SCREEN.w - 48, h: SCREEN.h - 48 - 34 };
const PROSE = { font: 20, line: 26 };
const DIGITS = [590, 614];
const DIGIT_Y = 522;
const ODD = [1, 3, 5, 7, 9, 11, 13];
const NEXT = 0;
const PREV = 1;
const CLOSE = 2;
const BACK = 3;
const BACK_PLATE = { x: 366, y: 513, w: 86, h: 50 };
const NOTE_FRAMES = 110; // about four seconds
const PLATE = { body: 'rgb(246,243,219)', light: 'rgb(255,255,244)', shade: 'rgb(180,176,159)', ink: 'rgb(75,74,66)', edge: 'rgb(119,117,105)' };
const PLATE_FACE = {
  en: { font: '"Times New Roman", Times, "Liberation Serif", serif', weight: 700, px: 21 },
  ru: { font: 'Impact, "Haettenschweiler", "Arial Narrow Bold", "Arial Narrow", sans-serif', weight: 400, px: 19 },
  ja: { font: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif', weight: 700, px: 19 },
};

// What the pages are laid out by (`panel.m`). On the desktop's panel, the album panel's own screen: `row.bottom`
// has no end, as its lists all fit.
const DESK = {
  phone: false,
  controls: controlsLayout(),
  row: { x: ROW.x, w: ROW.w, top: ROW.top, bottom: Infinity, pitch: ROW.pitch, font: ROW.font, bar: 1, barH: 27, hit: 0, inset: 30 },
  body: BODY,
};

/** And on the phone's, for its canvas `view` ({ w, h, dpr }). */
function phoneMetrics(view) {
  const lay = phoneLayout(view.w, view.h);
  const { pitch } = lay.row;
  return {
    phone: true,
    controls: controlsLayout(lay),
    view,
    lay,
    row: { ...lay.row, font: 19, bar: 2, barH: pitch - 4, hit: 0, inset: 28 },
    body: lay.body,
  };
}
const inside = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

// The labels' face: a heavy sans pressed narrow, since no narrow face is on every computer; Japanese in a heavy
// Mincho pressed the same way, as the series letters its cards. Labels are the panel's own and keep this face
// whatever the Font setting is: that setting is for what is read (the log, a hint, a question), which `prose` draws.
const LABEL = {
  latin: { font: '"Helvetica Neue", Helvetica, Arial, "Segoe UI", "Noto Sans", "DejaVu Sans", sans-serif', weight: 700, squeeze: 0.84 },
  ja: { font: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Noto Serif JP", serif', weight: 600, squeeze: 0.9 },
};

/**
 * A label: `text` in capitals at (x, y), `y` its middle, `px` tall, pressed narrow and then as much more as `maxW`
 * asks. Returns its width as drawn.
 */
export function label(g, lang, text, x, y, px, { align = 'left', maxW = Infinity } = {}) {
  const face = lang === 'ja' ? LABEL.ja : LABEL.latin;
  const caps = lang === 'ja' ? String(text).toUpperCase() : String(text).toLocaleUpperCase(lang);
  g.font = `${face.weight} ${px}px ${face.font}`;
  const wide = g.measureText(caps).width;
  const k = Math.min(face.squeeze, wide > 0 ? maxW / wide : 1);
  g.save();
  g.translate(x, y);
  g.scale(k, 1);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(caps, 0, 0);
  g.restore();
  return wide * k;
}

/** Warning stripes: `n` slanted bars from (x, y), each `w` wide and `h` tall, `gap` apart, leaning `lean` to the right. */
export function stripes(g, x, y, n, w, h, gap, lean) {
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const a = x + k * (w + gap);
    g.moveTo(a + lean, y);
    g.lineTo(a + lean + w, y);
    g.lineTo(a + w, y + h);
    g.lineTo(a, y + h);
    g.closePath();
  }
  g.fill();
}

/** A box with its top right and bottom left corners cut by `c`: a label's box on the series' displays. */
export function cutBox(g, x, y, w, h, c) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w - c, y);
  g.lineTo(x + w, y + c);
  g.lineTo(x + w, y + h);
  g.lineTo(x + c, y + h);
  g.lineTo(x, y + h - c);
  g.closePath();
}

/** A honeycomb over `r`, each of its lines once: every cell gives its three lower sides. */
function honeycomb(r, side = 17) {
  const path = new Path2D();
  const rise = (Math.sqrt(3) / 2) * side;
  for (let col = -1; (col - 1) * 1.5 * side < r.w; col++) {
    const cx = r.x + col * 1.5 * side;
    for (let row = -1; (row - 1) * 2 * rise < r.h; row++) {
      const cy = r.y + row * 2 * rise + (col & 1 ? rise : 0);
      path.moveTo(cx + side, cy);
      path.lineTo(cx + side / 2, cy + rise);
      path.lineTo(cx - side / 2, cy + rise);
      path.lineTo(cx - side, cy);
    }
  }
  return path;
}

/** `text` broken into lines no wider than `maxW` at the font `g` has: at spaces, or anywhere in Japanese. */
export function wrap(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const spaced = para.includes(' ');
    const words = spaced ? para.split(' ') : [...para];
    let line = '';
    for (const w of words) {
      const next = line ? (spaced ? `${line} ${w}` : line + w) : w;
      if (line && g.measureText(next).width > maxW) {
        out.push(line);
        line = w;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export class PausePanel {
  /**
   * `host`: { sizes (imgfrm stem → [w, h]), renderer, assets, lang(), langs(), game(), settings, records, log,
   * touch(), closed(), view(): the phone form's canvas { w, h, dpr } or null, do: the actions (main.js) }.
   */
  constructor(host) {
    this.host = host;
    this.state = 0; // 0 closed, 2 opening, 1 open, 3 closing: the game's panels' states
    this.y = -600;
    this.before = -600; // y a tick ago, for drawing between ticks
    this.motion = null;
    this.pages = []; // the page shown is the last
    this.anim = 0;
    this.note = null; // { text, left }
    this.busy = false; // an action is waiting for files
    this.press = null; // { sw or control, left, then }
    this.hover = -1; // the switch under the pointer
    this.chassis = null; // { lang, from, grid, screen, plain }
    this.controlsArt = null; // the main page, cached for this layout and language
    this.phoneArt = null; // { key, canvas }: the phone's chassis as last put together
    this.phoneM = null; // { key, m }
    this.measurer = document.createElement('canvas').getContext('2d'); // for wrapping lines outside a paint
    this.switches = null; // the album's: next, previous, close; made at the first open, once the catalog is in
    this.flow = new FlowView({
      records: host.records,
      words: () => this.words,
      current: () => host.game()?.program?.stem || '',
      picture: (name) => {
        host.assets.want('event', name);
        return host.renderer.thumbnail(name);
      },
    });
    this.log = { key: '', lines: [], height: 0, scroll: 0 };
    this.grid = { at: 0, keyboard: false };
    this.hint = null;
  }

  get words() {
    return wordsOf(this.host.lang());
  }

  get active() {
    return this.state !== 0;
  }

  get chartOpen() {
    return this.active && this.page.name === 'flow';
  }

  paintChart(g, width, height, scale) {
    g.save();
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#070806';
    g.fillRect(0, 0, width, height);
    this.ground(g, { x: 0, y: 0, w: width, h: height });
    this.flow.resize(width, height);
    this.flow.paint(g, this.note?.text);
    g.restore();
  }

  get closeSwitch() {
    return this.switches[CLOSE];
  }

  get page() {
    return this.pages[this.pages.length - 1];
  }

  /** What the pages are laid out by now: the desktop's numbers, or the phone's for its canvas as it is. */
  get m() {
    const view = this.host.view?.();
    if (!view) return DESK;
    const key = `${view.w}x${view.h}@${view.dpr}`;
    if (this.phoneM?.key !== key) this.phoneM = { key, m: phoneMetrics(view) };
    return this.phoneM.m;
  }

  // ---- opening and closing ----

  open(instant = false) {
    if (this.state === 1 || this.state === 2) return;
    this.pages = [{ name: 'main', control: 'resume', keyboard: true }];
    this.note = null;
    this.busy = false;
    this.press = null;
    this.hover = -1;
    const sw = (prefix, x, y, frames) => new Switch(this.host.sizes, { x, y, closed: `${prefix}1`, open: `${prefix}2`, lit: `${prefix}3`, frames });
    this.switches = [sw('alb1dn', 656, 488, frameNames('r_', ODD)), sw('alb1up', 456, 488, frameNames('l_', ODD)), sw('alb1rt', 9, 75, [])];
    this.state = instant ? 1 : 2;
    this.motion = instant ? null : new Motion(3, 0, -600, 0, 0, 8);
    this.y = this.before = instant ? 0 : -600;
  }

  close() {
    if (this.state === 0 || this.state === 3) return;
    if (this.chartOpen) this.pages.length = 1;
    this.state = 3;
    this.motion = new Motion(4, 0, 0, 0, -600, 8);
  }

  say(text) {
    this.note = { text, left: NOTE_FRAMES };
  }

  go(name, more = {}) {
    this.pages.push({ name, at: name === 'confirm' ? 1 : 0, keyboard: this.page?.keyboard ?? false, ...more });
    this.note = null;
    PAGES[name].enter?.(this);
  }

  back() {
    if (this.pages.length > 1) {
      this.pages.pop();
      this.note = null;
    } else this.close();
  }

  /** An action that waits for files: the panel takes no input meanwhile, then says how it went or closes. */
  async run(action, { close = false } = {}) {
    this.busy = true;
    let note = null;
    try {
      note = await action();
    } catch (err) {
      note = String(err.message || err);
    }
    this.busy = false;
    if (note) this.say(this.words.notes[note] || note);
    else if (close) this.close();
  }

  /** The language changed: what was laid out in the old one is laid out again. */
  langChanged() {
    this.note = null;
    this.chassis = null;
    this.log.key = '';
  }

  // ---- a frame ----

  tick(inp) {
    if (this.state === 0) return;
    this.before = this.y;
    if (this.motion && !this.motion.finished) {
      this.y = this.motion.tick()[1];
      if (!this.motion.finished) return;
    }
    if (this.state === 2) this.state = 1;
    if (this.state === 3) {
      this.state = 0;
      this.host.closed();
      return;
    }
    this.anim = (this.anim + 1) % 30;
    if (this.note && --this.note.left <= 0) this.note = null;
    const page = PAGES[this.page.name];
    const p = inp.pointer;
    if (p && (inp.moved || inp.click)) this.hover = this.controlAt(p, page);
    else if (inp.lifted) this.hover = -1; // the finger is off the screen: no switch stays lifted under where it was
    this.switches.forEach((s, i) => { s.highlighted = i === this.hover && !this.press; });
    for (const s of this.switches) s.tick();
    if (this.press) { // lit for two frames, as the album's switches are, then what it does
      if (--this.press.left > 0) return;
      const { sw, then } = this.press;
      if (this.switches[sw]) this.switches[sw].lit = false;
      this.press = null;
      then();
      return;
    }
    if (this.busy) return;
    if (inp.rclick || inp.esc) {
      this.back();
      return;
    }
    if (inp.click && this.hover >= 0) {
      const sw = this.hover;
      if (this.switches[sw]) this.switches[sw].lit = true;
      const then = sw === CLOSE ? () => this.close() : sw === BACK ? () => this.back() : () => this.turnOf(PAGES[this.page.name])?.(sw === NEXT ? 1 : -1);
      this.press = { sw, left: 2, then };
      if (inp.lifted) this.hover = -1;
      return;
    }
    page.tick(this, inp);
  }

  /** What the two arrow switches do on a page, or null: the page's own turn, or on the phone a long list's pages. */
  turnOf(page) {
    if (page.turn) return (d) => page.turn(this, d);
    const shown = this.page;
    if (!this.m.phone || !shown.max) return null;
    return (d) => {
      shown.scroll = Math.max(0, Math.min(shown.max, (shown.scroll || 0) + d * (shown.view - this.m.row.pitch)));
    };
  }

  dialAt(point) {
    if (!point || this.state !== 1 || this.busy || this.press || this.page?.name !== 'settings') return null;
    const { rows, dials } = this.m.controls.settings;
    const i = dials.findIndex(r => inside(point, r));
    if (i < 0) return null;
    const step = dialHit(dials[i], point);
    return step === null ? null : { index: rows.length + i, step, box: dials[i] };
  }

  /** Turn the cap continuously, saving only whole volume steps. */
  startDial(start) {
    const hit = this.dialAt(start);
    if (hit?.step !== 0) return null;
    const page = this.page;
    page.at = hit.index;
    this.hover = -1;
    const volume = PAGES.settings.list(this)[page.at];
    const drag = page.drag = { index: hit.index, position: volume.level };
    const turn = dialTurn(hit.box, start, volume.level);
    return (point, released) => {
      if (released) page.drag = null;
      if (!point || this.page !== page || this.state !== 1) return;
      drag.position = turn(point);
      volume.set(Math.round(drag.position));
    };
  }

  /** The switch under a point. The arrows count only where they turn. */
  controlAt(p, page) {
    const turns = !!this.turnOf(page);
    const m = this.m;
    if (page === PAGES.flow) return -1;
    if (page === PAGES.settings && inside(p, m.controls.settings.back)) return BACK;
    if (page.glass) return inside(p, m.controls.close) ? CLOSE : -1;
    if (!m.phone && inside(p, BACK_PLATE)) return BACK;
    if (!m.phone) return this.switches.findIndex((s, i) => (i === CLOSE || turns) && s.contains(p.x, p.y));
    if (inside(p, m.lay.close)) return CLOSE;
    if (inside(p, m.lay.back)) return BACK;
    if (turns && inside(p, m.lay.next)) return NEXT;
    if (turns && inside(p, m.lay.prev)) return PREV;
    return -1;
  }

  /**
   * Moves a list's highlight and gives the row picked, or -1. `rows`: how many; `at(p)`: the row under a point;
   * `top`: where the list starts. A list longer than its room (only on the phone) moves with the finger or the
   * wheel, and to keep the row the keys go to in view.
   */
  pick(inp, rows, at, top = this.m.row.top) {
    const page = this.page;
    const { row } = this.m;
    page.view = row.bottom - top;
    page.max = Math.max(0, rows * row.pitch - page.view);
    page.scroll = Math.max(0, Math.min(page.max, (page.scroll || 0) + (inp.scroll || 0)));
    for (const k of inp.keys || []) {
      if (k !== KEY.up && k !== KEY.down) continue;
      page.keyboard = true;
      page.at = Math.max(0, Math.min(rows - 1, page.at + (k === KEY.down ? 1 : -1)));
      const y = page.at * row.pitch;
      if (y < page.scroll) page.scroll = y;
      else if (y + row.pitch > page.scroll + page.view) page.scroll = y + row.pitch - page.view;
    }
    const under = inp.pointer && (inp.moved || inp.click) ? at(inp.pointer) : -1;
    if (under >= 0) {
      page.at = under;
      page.keyboard = false;
    }
    if (inp.click) return under;
    return inp.enter ? page.at : -1;
  }

  // ---- drawing ----

  art() {
    const lang = this.host.lang();
    const albm = this.host.renderer.pic('imgfrm', 'albm01');
    if (!albm) return this.chassis;
    if (!this.chassis || this.chassis.lang !== lang || this.chassis.from !== albm) {
      this.chassis = { lang, from: albm, ...makeChassis(albm, lang, this.words.plate) };
    }
    return this.chassis;
  }

  get family() {
    return this.host.renderer.family;
  }

  /**
   * How far from its place the panel is at `between` (0 to 1) of the way from the last tick to the next: the
   * album's slide, 600 rows. On the phone it is the height of its canvas.
   */
  offset(between = 1) {
    if (this.state === 0) return 0;
    const m = this.m;
    return Math.round(((this.before + (this.y - this.before) * Math.max(0, Math.min(1, between))) * (m.phone ? m.view.h : 600)) / 600);
  }

  /** `between`: as for `offset`. `placed`: the caller has moved the panel by its offset already (render.js, `begin`). */
  paint(g, between = 1, placed = false) {
    if (this.state === 0) return;
    const page = PAGES[this.page.name];
    const m = this.m;
    const art = this.art();
    if (!art) return;
    const y = placed ? 0 : this.offset(between);
    g.save();
    if (m.phone && (m.lay.w < m.view.w || m.lay.h < m.view.h)) { // a screen larger than the panel: the game's picture round it goes dark
      g.fillStyle = `rgba(0,0,0,${(0.72 * (1 - Math.min(1, Math.abs(y) / m.view.h))).toFixed(3)})`;
      g.fillRect(0, 0, m.view.w, m.view.h);
    }
    g.translate(0, y);
    if (m.phone) {
      this.paintPhone(g, page, art);
      g.restore();
      return;
    }
    if (page.glass) {
      page.paint(this, g, art);
      g.restore();
      return;
    }
    g.drawImage(page.grid ? art.grid : art.screen, 0, 0);
    if (!page.grid) this.ground(g, SCREEN);
    g.save();
    page.paint(this, g);
    g.restore();
    if (!page.grid) this.paintFrame(g, page);
    const lang = this.host.lang();
    this.backPlate(g, BACK_PLATE, this.words.phone.back.toLocaleUpperCase(lang), lang);
    const r = this.host.renderer;
    this.switches.forEach((s) => {
      const pic = r.pic('imgfrm', s.picture());
      if (pic) g.drawImage(pic, s.x, s.y);
    });
    const n = page.digits ? page.digits(this) : null;
    const strip = r.pic('imgfrm', 'alb1sj1');
    g.fillStyle = '#000';
    DIGITS.forEach((x, k) => {
      const d = n === null ? -1 : k === 0 ? Math.trunc(n / 10) % 10 : n % 10;
      if (d < 0 || (k === 0 && d === 0) || !strip) g.fillRect(x, DIGIT_Y, 24, 32); // dark, as the album's leading zero
      else g.drawImage(strip, 24 * d, 0, 24, 32, x, DIGIT_Y, 24, 32);
    });
    g.restore();
  }

  /** The phone's form: its chassis with the page's name on the plate, the page, a note, and the controls. */
  paintPhone(g, page, art) {
    const m = this.m;
    const { lay, view } = m;
    const w = this.words;
    const r = this.host.renderer;
    const lang = this.host.lang();
    const name = page.glass ? w.plate : w.pages[this.page.name].toLocaleUpperCase(lang);
    const key = `${lang}|${name}|${this.phoneM.key}`;
    if (this.phoneArt?.key !== key || this.phoneArt.from !== art.plain) {
      this.phoneArt = { key, from: art.plain, canvas: makePhoneChassis(art.plain, lay, view.dpr, lang, name) };
    }
    if (page.glass) {
      const c = this.phoneArt.canvas;
      g.drawImage(c, 0, 0, c.width, lay.top * view.dpr, lay.x, lay.y, lay.w, lay.top);
      page.paint(this, g, art);
      return;
    }
    g.drawImage(this.phoneArt.canvas, lay.x, lay.y, lay.w, lay.h);
    this.ground(g, lay.screen, false); // its rows reach the screen's edges, so no marks in its corners
    g.save();
    (page.phone || page).paint(this, g);
    g.restore();
    if (this.busy || this.note) { // what was done, over the screen's last rows while it shows
      const s = lay.screen;
      g.fillStyle = VOID;
      g.fillRect(s.x, s.y + s.h - 34, s.w, 34);
      this.notice(g, this.busy ? w.notes.loading : this.note.text, s.x + 8, s.y + s.h - 30, s.w - 16, 26);
    }
    // the album's two switches and its digits, at the housing's size
    const sy = lay.bottom / 103;
    g.save();
    g.beginPath();
    g.rect(lay.x, lay.housing.y, lay.w, lay.bottom);
    g.clip();
    for (const [i, box] of [[NEXT, lay.next], [PREV, lay.prev]]) {
      const pic = r.pic('imgfrm', this.switches[i].picture());
      if (pic) g.drawImage(pic, box.x, box.y - 4 * sy, box.w, 96 * sy);
    }
    g.restore();
    const n = page.digits ? page.digits(this) : null;
    const strip = r.pic('imgfrm', 'alb1sj1');
    g.fillStyle = '#000';
    lay.digits.forEach((box, k) => {
      const d = n === null ? -1 : k === 0 ? Math.trunc(n / 10) % 10 : n % 10;
      if (d < 0 || (k === 0 && d === 0) || !strip) g.fillRect(box.x, box.y, box.w, box.h);
      else g.drawImage(strip, 24 * d, 0, 24, 32, box.x, box.y, box.w, box.h);
    });
    this.backPlate(g, lay.back, w.phone.back.toLocaleUpperCase(lang), lang);
    this.closeBox(g, lay.close);
  }

  /** The Back plate: a plate as the chassis's own, its words in the plate's lettering; dark while pressed. */
  backPlate(g, box, text, lang) {
    const down = this.press?.sw === BACK;
    const lit = this.hover === BACK && !down;
    const face = PLATE_FACE[lang] || PLATE_FACE.en;
    const [x, y, w, h] = [box.x, box.y + 5, box.w, box.h - 10];
    const shape = (dy) => {
      g.beginPath();
      g.moveTo(x, y + dy);
      g.lineTo(x + w, y + dy);
      g.lineTo(x + w - 12, y + h + dy);
      g.lineTo(x, y + h + dy);
      g.closePath();
    };
    g.save();
    g.fillStyle = 'rgba(30,34,28,0.55)';
    shape(2);
    g.fill();
    g.fillStyle = down ? PLATE.ink : lit ? PLATE.light : PLATE.body;
    shape(0);
    g.fill();
    g.clip();
    if (!down) {
      g.fillStyle = PLATE.light;
      g.fillRect(x, y, w, 2);
      g.fillStyle = PLATE.shade;
      g.fillRect(x, y + h - 2, w, 2);
    }
    g.font = `${face.weight} ${face.px}px ${face.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = down ? PLATE.light : PLATE.ink;
    g.fillText(text, x + (w - 10) / 2, y + h / 2 + 1, w - 26);
    g.restore();
  }

  /** The close box, as the album's (`alb1rt`): its cross on the plate's cream, sunk while under the finger. */
  closeBox(g, box) {
    const s = this.switches[CLOSE];
    const down = s.lit || s.highlighted;
    const size = 32;
    const x = Math.round(box.x + (box.w - size) / 2);
    const y = Math.round(box.y + (box.h - size) / 2);
    g.save();
    g.fillStyle = PLATE.light;
    g.fillRect(x, y, size, size);
    g.fillStyle = PLATE.edge;
    const t = down ? 4 : 2;
    g.fillRect(x + 2, y + 3, t, size - 6); // the box is lit from the right and below, as the album's
    g.fillRect(x + 2, y + size - 3 - t, size - 6, t);
    g.fillRect(x + 2, y + 3, size - 6, 1);
    const k = down ? 2 : 0;
    g.strokeStyle = 'rgb(115,113,102)';
    g.lineWidth = 3;
    g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x + 10 + k, y + 9 - k + (down ? 2 : 0));
    g.lineTo(x + 23 + k, y + 22 - k + (down ? 2 : 0));
    g.moveTo(x + 23 + k, y + 9 - k + (down ? 2 : 0));
    g.lineTo(x + 10 + k, y + 22 - k + (down ? 2 : 0));
    g.stroke();
    g.restore();
  }

  /** The screen's ground: the honeycomb, faint, and with `marks` a mark in each corner. */
  ground(g, r, marks = true) {
    const key = `${r.x}|${r.y}|${r.w}|${r.h}`;
    if (this.comb?.key !== key) this.comb = { key, path: honeycomb(r) };
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(203,143,48,0.13)';
    g.stroke(this.comb.path);
    g.fillStyle = marks ? AMBER_DEEP : 'transparent';
    const [a, t, e] = [5, 2, 12]; // in from the corner, thick, long
    for (const [cx, sx] of [[r.x + a, 1], [r.x + r.w - a, -1]]) {
      for (const [cy, sy] of [[r.y + a, 1], [r.y + r.h - a, -1]]) {
        g.fillRect(Math.min(cx, cx + sx * e), Math.min(cy, cy + sy * t), e, t);
        g.fillRect(Math.min(cx, cx + sx * t), Math.min(cy, cy + sy * e), t, e);
      }
    }
    g.restore();
  }

  /**
   * The screen's head and foot: warning stripes and the page's name over a rule, at the right a square for each page
   * deep the panel is (as many Esc as take it back to the game); at the foot a notice, or how to go back.
   */
  paintFrame(g, page) {
    const w = this.words;
    const lang = this.host.lang();
    const right = SCREEN.x + SCREEN.w - 16;
    g.fillStyle = AMBER;
    stripes(g, SCREEN.x + 18, SCREEN.y + 10, 4, 7, 22, 4, 9);
    g.fillRect(SCREEN.x + 14, SCREEN.y + 38, 62, 4);
    g.fillRect(SCREEN.x + 14, SCREEN.y + 40, SCREEN.w - 28, 2);
    g.fillStyle = BONE;
    label(g, lang, w.pages[this.page.name], SCREEN.x + 86, SCREEN.y + 22, 25, { maxW: SCREEN.w - 240 });
    g.fillStyle = GREEN;
    label(g, lang, 'Iron Maiden 2nd', right, SCREEN.y + 14, 11, { align: 'right' });
    for (let k = 0; k < 4; k++) {
      const x = right - 10 - k * 14;
      g.fillStyle = AMBER;
      if (3 - k < this.pages.length) g.fillRect(x, SCREEN.y + 24, 10, 8);
      else {
        g.fillStyle = AMBER_DEEP;
        g.fillRect(x, SCREEN.y + 24, 10, 1);
        g.fillRect(x, SCREEN.y + 31, 10, 1);
        g.fillRect(x, SCREEN.y + 24, 1, 8);
        g.fillRect(x + 9, SCREEN.y + 24, 1, 8);
      }
    }
    g.fillStyle = AMBER_DEEP;
    g.fillRect(SCREEN.x + 14, FOOT_Y - 8, SCREEN.w - 28, 1);
    if (this.busy || this.note) {
      this.notice(g, this.busy ? w.notes.loading : this.note.text, SCREEN.x + 14, FOOT_Y - 4, SCREEN.w - 28, 22);
      return;
    }
    const foot = [this.host.touch() ? w.foot.backTouch : w.foot.back, footOf(page, this) ? w.foot[footOf(page, this)] : ''].filter(Boolean);
    g.font = `400 14px ${this.family}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = GREEN;
    let x = SCREEN.x + 24;
    foot.forEach((t, k) => {
      if (k) { // a tick between the two
        g.fillStyle = GREEN_DEEP;
        g.fillRect(x + 10, FOOT_Y + 1, 2, 12);
        g.fillStyle = GREEN;
        x += 22;
      }
      g.fillText(t, x, FOOT_Y + 8);
      x += g.measureText(t).width;
    });
  }

  /** What was just done, or that files are awaited: said in a lit box, dark letters on amber. */
  notice(g, text, x, y, maxW, h) {
    g.font = `700 14px ${this.family}`;
    const w = Math.min(maxW, Math.ceil(g.measureText(text).width) + 40);
    g.fillStyle = AMBER;
    cutBox(g, x, y, w, h, 6);
    g.fill();
    g.fillStyle = INK;
    stripes(g, x + 8, y + 5, 2, 3, h - 10, 3, 4);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(text, x + 26, y + h / 2 + 1, w - 34);
  }

  /**
   * The highlight on a row: a solid block, two corners cut, two dark stripes at its head. Over a row that is off it
   * is only the block's outline, since nothing there is to be worked.
   */
  bar(g, x, y, w, h, off = false) {
    cutBox(g, x, y, w, h, 7);
    if (off) {
      g.lineWidth = 1.5;
      g.strokeStyle = AMBER_DEEP;
      g.stroke();
      return;
    }
    g.fillStyle = AMBER;
    g.fill();
    g.fillStyle = INK;
    stripes(g, x + 9, y + 6, 2, 3, h - 12, 3, 4);
  }

  rows(g, rows, top = this.m.row.top) {
    const m = this.m;
    const row = m.row;
    const at = this.page.at;
    const lang = this.host.lang();
    const room = row.bottom - top;
    const long = rows.length * row.pitch > room; // only on the phone
    const scroll = long ? Math.round(this.page.scroll || 0) : 0;
    const valueW = Math.round(row.w * 0.46);
    const right = row.x + row.w - (m.phone ? 12 : 16);
    g.save();
    if (long) {
      g.beginPath();
      g.rect(row.x, top, row.w + 4, room);
      g.clip();
    }
    rows.forEach((r, i) => {
      const y = top + i * row.pitch - scroll + row.bar;
      const mid = y + row.barH / 2 + 1;
      const lit = i === at;
      if (lit) this.bar(g, row.x, y, row.w, row.barH, !!r.off);
      const on = lit && !r.off;
      const ink = on ? INK : r.off ? DIM : BONE;
      const strong = on ? INK : r.off ? DIM : AMBER;
      const labelW = m.phone ? (r.value ? row.w - valueW - row.inset - 10 : row.w - row.inset - 30) : r.value ? row.w - 300 : row.w - row.inset - 40;
      g.fillStyle = ink;
      label(g, lang, r.label, row.x + row.inset, mid, row.font, { maxW: labelW });
      g.fillStyle = strong;
      if (!r.value) return;
      label(g, lang, r.value, right, mid, row.font, { align: 'right', maxW: m.phone ? valueW - 8 : 250 });
    });
    g.restore();
    if (long) { // how far down the list the screen is
      const x = row.x + row.w + 1;
      const all = rows.length * row.pitch;
      g.fillStyle = AMBER_DEEP;
      g.fillRect(x, top, 2, room);
      g.fillStyle = AMBER;
      g.fillRect(x - 1, top + (scroll / all) * room, 4, Math.max(16, (room / all) * room));
    }
  }

  rowAt(count, top = this.m.row.top) {
    return (p) => {
      const m = this.m;
      const row = m.row;
      if (p.x < row.x || p.x >= row.x + row.w) return -1;
      if (m.phone && (p.y < top || p.y >= row.bottom)) return -1;
      const i = Math.floor((p.y - top - row.hit + (this.page.scroll || 0)) / row.pitch);
      return i >= 0 && i < count ? i : -1;
    };
  }

  prose(g, lines, x, y, colour = BONE) {
    g.font = `400 ${PROSE.font}px ${this.family}`;
    g.textBaseline = 'top';
    g.textAlign = 'left';
    g.fillStyle = colour;
    lines.forEach((t, i) => g.fillText(t, x, y + i * PROSE.line));
  }
}

// ---- the pages ----

/** The foot line's second half: a page's `foot` names it, or gives it for the panel as it stands. */
const footOf = (page, panel) => (typeof page.foot === 'function' ? page.foot(panel) : page.foot);

const PAGES = {
  main: {
    glass: true,
    actions(panel) {
      const w = panel.words;
      const { do: act, records } = panel.host;
      const story = isStory(panel.host.game()?.program?.stem);
      const outsideStory = !story && w.notes.title;
      const confirm = (text, action) => panel.go('confirm', { text, yes: () => panel.run(action, { close: true }) });
      return {
        resume: { act: () => panel.close() },
        back: { act: () => panel.back() },
        skip: { off: outsideStory, act: () => { act.skip(); panel.close(); } },
        save: { off: outsideStory, act: () => panel.say(w.notes[act.quickSave()]) },
        load: { off: !records.quick && w.notes.noQuick, act: () => confirm(w.confirm.load, act.quickLoad) },
        hint: { off: outsideStory, act: () => panel.page.name === 'hint' ? panel.back() : panel.go('hint', { control: 'hint' }) },
        log: { act: () => panel.go('log') },
        chapters: { act: () => panel.go('chapters') },
        flow: { act: () => panel.go('flow') },
        settings: { act: () => panel.go('settings') },
        data: { act: () => panel.go('data', { control: 'export' }) },
        title: { off: outsideStory, act: () => confirm(w.confirm.title, act.toTitle) },
      };
    },
    tick(panel, inp, keys = panel.m.controls.keys, actions = PAGES.main.actions) {
      const page = panel.page;
      const previous = page.control;
      const hint = page.name === 'hint';
      for (const k of inp.keys || []) {
        page.keyboard = true;
        page.control = moveControl(keys, page.control, k);
      }
      const under = inp.pointer && (inp.moved || inp.click) && (hint ? LAMPS : Object.keys(keys)).find((id) => inside(inp.pointer, keys[id]));
      if (under) {
        page.keyboard = false;
        page.control = under;
      }
      if (page.control !== previous) panel.note = null;
      if (inp.click ? !under : !inp.enter) return;
      const action = actions(panel)[page.control];
      if (action.off) panel.say(action.off);
      else panel.press = { control: page.control, left: 2, then: action.act };
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.main.actions(panel));
    },
  },

  settings: {
    glass: true,
    list(panel) {
      const w = panel.words;
      const { settings, do: act } = panel.host;
      const game = panel.host.game();
      const lang = panel.host.lang();
      const langs = panel.host.langs();
      const cycle = (list, now, d) => list[(list.indexOf(now) + d + list.length) % list.length];
      const onOff = (on) => (on ? w.values.on : w.values.off);
      const pickOf = (key, list, names) => {
        const change = (d) => settings.set(key, cycle(list, settings.get(key), d));
        return { label: w.settings[key], value: names[settings.get(key)], change, act: () => change(1) };
      };
      const level = (key, label = w.settings[key]) => {
        const set = value => settings.set(key, Math.max(0, Math.min(VOLUME_STEPS, value)));
        const change = d => set(settings.get(key) + d);
        return { label, level: settings.get(key), set, change, act: () => settings.set(key, (settings.get(key) + 1) % (VOLUME_STEPS + 1)) };
      };
      const flip = (label, on, set) => ({ label, value: onOff(on), change: () => set(!on), act: () => set(!on) });
      const language = (d) => act.setLang(cycle(langs, lang, d));
      return [
        { label: w.settings.lang, value: LANG_NAMES[lang], change: language, act: () => language(1) },
        { label: w.settings.typing, value: w.values.typing[game.typing ? 1 : 0], change: () => act.setTyping(game.typing ? 0 : 1), act: () => act.setTyping(game.typing ? 0 : 1) },
        flip(w.settings.auto, !!settings.get('auto'), (on) => settings.set('auto', on ? 1 : 0)),
        pickOf('font', FONTS, w.values.font),
        pickOf('layout', LAYOUTS, w.values.layout),
        flip(w.settings.full, act.isFull(), () => act.fullscreen()),
        level('voice'),
        level('music'),
        level('se', panel.m.phone ? w.settings.seShort : w.settings.se),
      ];
    },
    tick(panel, inp) {
      const page = panel.page;
      if (page.drag) return;
      const { rows, dials, stacked } = panel.m.controls.settings;
      const list = PAGES.settings.list(panel);
      for (const k of inp.keys || []) {
        if (k === KEY.up) page.at = Math.max(0, page.at - 1);
        if (k === KEY.down) page.at = Math.min(list.length - 1, page.at + 1);
        if (k === KEY.left || k === KEY.right) list[page.at].change(k === KEY.left ? -1 : 1);
      }
      if (inp.enter) list[page.at].act();
      const p = inp.pointer;
      if (!p || !(inp.moved || inp.click || inp.scroll)) return;
      const i = [...rows, ...dials].findIndex(r => inside(p, r));
      if (i < 0) return;
      page.at = i;
      if (i >= rows.length) {
        if (inp.scroll) list[i].change(-Math.sign(inp.scroll));
        else if (inp.click) {
          const step = dialHit(dials[i - rows.length], p);
          if (step) list[i].change(step);
        }
      } else if (inp.click) {
        const r = rows[i];
        const cx = valueCentre(r, stacked);
        const onValue = stacked ? p.y >= r.y + r.h / 2 : p.x >= 2 * cx - r.x - r.w;
        if (onValue) list[i].change(p.x < cx ? -1 : 1);
        else list[i].act();
      }
    },
    paint(panel, g, art) {
      paintSettings(panel, g, art, PAGES.settings.list(panel), panel.hover === BACK, panel.press?.sw === BACK);
    },
  },

  data: {
    glass: true,
    actions(panel) {
      const w = panel.words;
      const { do: act } = panel.host;
      const { save, load, back } = PAGES.main.actions(panel);
      return {
        export: { label: w.data.export, help: w.data.exportHelp, act: () => panel.say(w.notes[act.exportFile()]) },
        import: { label: w.data.import, help: w.data.importHelp, act: () => panel.run(act.importFile) },
        save, load, back,
      };
    },
    tick(panel, inp) {
      PAGES.main.tick(panel, inp, panel.m.controls.data, PAGES.data.actions);
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.data.actions(panel));
    },
  },

  confirm: {
    tick(panel, inp) {
      const top = PAGES.confirm.top(panel);
      const i = panel.pick(inp, 2, panel.rowAt(2, top), top);
      if (i < 0) return;
      const { yes } = panel.page;
      panel.pages.pop();
      if (i === 0) yes();
    },
    lines(panel, g) {
      g.font = `400 ${PROSE.font}px ${panel.family}`;
      return wrap(g, panel.page.text, panel.m.body.w);
    },
    /** How far under the body's top the question starts: under its band of stripes, which the phone's screen keeps thin. */
    band(panel) {
      return panel.m.phone ? 12 : 26;
    },
    top(panel) {
      const g = panel.measurer;
      return panel.m.body.y + PAGES.confirm.band(panel) + PAGES.confirm.lines(panel, g).length * PROSE.line + 18;
    },
    paint(panel, g) {
      const w = panel.words;
      const BODY = panel.m.body;
      const band = PAGES.confirm.band(panel);
      g.fillStyle = RED; // a question that undoes something: a band of warning stripes over it
      stripes(g, BODY.x, BODY.y + (band > 20 ? 4 : 0), Math.floor((BODY.w - 6) / 14), 8, band > 20 ? 8 : 6, 6, 6);
      panel.prose(g, PAGES.confirm.lines(panel, g), BODY.x, BODY.y + band);
      panel.rows(g, [{ label: w.confirm.yes }, { label: w.confirm.no }], PAGES.confirm.top(panel));
    },
  },

  log: {
    foot: 'pages',
    enter(panel) {
      panel.log.key = '';
    },
    lay(panel) {
      const log = panel.log;
      const lang = panel.host.lang();
      const texts = panel.host.log.textsIn(lang);
      const BODY = panel.m.body;
      const key = `${lang}|${texts.length}|${panel.family}|${BODY.w}x${BODY.h}`; // laid out again when the screen turns
      if (log.key === key) return;
      const g = panel.measurer;
      g.font = `400 ${PROSE.font}px ${panel.family}`;
      log.lines = [];
      let y = 0;
      for (const t of texts) {
        for (const line of wrap(g, unwrap(t, lang), BODY.w - 12)) { // a paragraph the window's width broke into rows is one again
          log.lines.push({ text: line, y });
          y += PROSE.line;
        }
        y += 12;
      }
      log.height = Math.max(0, y - 12);
      log.key = key;
      log.scroll = Math.max(0, log.height - BODY.h); // the newest lines first
    },
    move(panel, by) {
      const log = panel.log;
      const BODY = panel.m.body;
      log.scroll = Math.max(0, Math.min(Math.max(0, log.height - BODY.h), log.scroll + by));
    },
    tick(panel, inp) {
      PAGES.log.lay(panel);
      for (const k of inp.keys || []) {
        if (k === KEY.up || k === KEY.down) PAGES.log.move(panel, (k === KEY.down ? 1 : -1) * PROSE.line * 3);
        else PAGES.log.turn(panel, k === KEY.right ? 1 : -1);
      }
      if (inp.scroll) PAGES.log.move(panel, inp.scroll);
    },
    turn(panel, d) {
      PAGES.log.move(panel, d * (panel.m.body.h - PROSE.line));
    },
    digits(panel) {
      const log = panel.log;
      const BODY = panel.m.body;
      return log.height > BODY.h ? Math.min(99, Math.round(log.scroll / (BODY.h - PROSE.line)) + 1) : log.lines.length ? 1 : null;
    },
    paint(panel, g) {
      PAGES.log.lay(panel);
      const log = panel.log;
      const BODY = panel.m.body;
      if (!log.lines.length) {
        panel.prose(g, [panel.words.notes.noLog], BODY.x, BODY.y + 8, DIM);
        return;
      }
      g.save();
      g.beginPath();
      g.rect(BODY.x, BODY.y, BODY.w, BODY.h);
      g.clip();
      g.font = `400 ${PROSE.font}px ${panel.family}`;
      g.textBaseline = 'top';
      g.fillStyle = BONE;
      for (const l of log.lines) {
        const y = BODY.y + l.y - Math.round(log.scroll);
        if (y > BODY.y - PROSE.line && y < BODY.y + BODY.h) g.fillText(l.text, BODY.x, y);
      }
      g.restore();
      if (log.height > BODY.h) { // how far down the log the view is
        const x = BODY.x + BODY.w + 6;
        g.fillStyle = AMBER_DEEP;
        g.fillRect(x, BODY.y, 2, BODY.h);
        g.fillStyle = AMBER;
        g.fillRect(x - 1, BODY.y + (log.scroll / log.height) * BODY.h, 4, Math.max(12, (BODY.h / log.height) * BODY.h));
      }
    },
  },

  // The album's own nine screens, with the nine chapter cards for pictures: those of the chapters played.
  chapters: {
    grid: true,
    enter(panel) {
      const here = panel.host.game()?.program?.stem;
      const k = CHAPTERS.findIndex((c) => c.stem === here);
      panel.page.at = k >= 0 ? k : 0;
      for (const c of CHAPTERS) if (panel.host.records.visited(c.stem)) panel.host.assets.want('event', c.card);
    },
    // On the phone the nine are a list: the album's nine screens are too small there to tell apart or to hit.
    phone: {
      rows(panel) {
        const w = panel.words;
        return CHAPTERS.map((c, k) => {
          const played = panel.host.records.visited(c.stem);
          return { label: w.flow.chapter[k], value: played ? '' : w.notes.unread, off: !played };
        });
      },
      paint(panel, g) {
        panel.rows(g, PAGES.chapters.phone.rows(panel));
      },
    },
    cellAt(p) {
      const col = CELL_X.findIndex((x) => p.x >= x && p.x < x + CELL.w);
      const row = CELL_Y.findIndex((y) => p.y >= y && p.y < y + CELL.h);
      return col >= 0 && row >= 0 ? row * 3 + col : -1;
    },
    tick(panel, inp) {
      const page = panel.page;
      if (panel.m.phone) {
        if (panel.pick(inp, CHAPTERS.length, panel.rowAt(CHAPTERS.length)) >= 0) PAGES.chapters.go(panel);
        return;
      }
      for (const k of inp.keys || []) {
        const col = page.at % 3;
        const row = Math.floor(page.at / 3);
        page.keyboard = true;
        if (k === KEY.left && col > 0) page.at--;
        if (k === KEY.right && col < 2) page.at++;
        if (k === KEY.up && row > 0) page.at -= 3;
        if (k === KEY.down && row < 2) page.at += 3;
      }
      const under = inp.pointer && (inp.moved || inp.click) ? PAGES.chapters.cellAt(inp.pointer) : -1;
      if (under >= 0) page.at = under;
      if (inp.click ? under >= 0 : inp.enter) PAGES.chapters.go(panel);
    },
    /** The chapter highlighted was picked. */
    go(panel) {
      const { at } = panel.page;
      const { stem } = CHAPTERS[at];
      const w = panel.words;
      if (!panel.host.records.visited(stem)) return void panel.say(w.notes.noJump);
      panel.go('confirm', { text: `${w.flow.chapter[at]}. ${w.confirm.jump}`, yes: () => panel.run(() => panel.host.do.jump(stem), { close: true }) });
    },
    paint(panel, g) {
      const w = panel.words;
      const r = panel.host.renderer;
      CHAPTERS.forEach((c, k) => {
        const x = CELL_X[k % 3];
        const y = CELL_Y[Math.floor(k / 3)];
        const played = panel.host.records.visited(c.stem);
        const thumb = played ? r.thumbnail(c.card) : null;
        if (thumb) g.drawImage(thumb, x, y);
        else {
          const lang = panel.host.lang();
          g.fillStyle = played ? BONE : DIM;
          label(g, lang, w.flow.chapter[k], x + CELL.w / 2, y + CELL.h / 2 - (played ? 0 : 12), 21, { align: 'center', maxW: CELL.w - 20 });
          if (!played) {
            g.fillStyle = AMBER_DEEP;
            g.fillRect(x + CELL.w / 2 - 30, y + CELL.h / 2 + 2, 60, 1);
            g.font = `400 14px ${panel.family}`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillStyle = DIM;
            g.fillText(w.notes.unread, x + CELL.w / 2, y + CELL.h / 2 + 16, CELL.w - 16);
          }
        }
      });
      // the highlight: the cell framed in amber, a lit tag at its corner as the rows' block has at its head
      const at = panel.page.at;
      const [cx, cy] = [CELL_X[at % 3], CELL_Y[Math.floor(at / 3)]];
      g.strokeStyle = AMBER;
      g.lineWidth = 3;
      g.strokeRect(cx + 1.5, cy + 1.5, CELL.w - 3, CELL.h - 3);
      g.fillStyle = AMBER;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + 36, cy);
      g.lineTo(cx + 26, cy + 17);
      g.lineTo(cx, cy + 17);
      g.fill();
      g.fillStyle = INK;
      stripes(g, cx + 7, cy + 4, 2, 3, 9, 3, 3);
    },
  },

  flow: {
    enter(panel) {
      panel.flow.open();
    },
    tick(panel, inp) {
      const stem = panel.flow.tick(inp);
      if (stem === 'back') return panel.back();
      if (!stem) return;
      if (!panel.host.records.visited(stem)) panel.say(panel.words.notes.noJump);
      else panel.go('confirm', { text: panel.words.confirm.jump, yes: () => panel.run(() => panel.host.do.jump(stem), { close: true }) });
    },
  },

  // Keep a long route scrollable while the same quick actions stay at hand.
  hint: {
    glass: true,
    enter(panel) {
      const hint = { found: null, scroll: 0, height: 0 };
      panel.hint = hint;
      panel.host.do.hint().then((found) => { hint.found = found; }, () => { hint.found = { kind: 'none' }; });
    },
    move(panel, by) {
      const hint = panel.hint;
      hint.scroll = Math.max(0, Math.min(Math.max(0, hint.height - panel.m.controls.body.h), hint.scroll + by));
    },
    tick(panel, inp) {
      const { body } = panel.m.controls;
      for (const k of inp.keys || []) {
        const by = k === KEY.up || k === KEY.down ? 60 : body.h - 40;
        PAGES.hint.move(panel, (k === KEY.down || k === KEY.right ? 1 : -1) * by);
      }
      if (inp.scroll) PAGES.hint.move(panel, inp.scroll);
      PAGES.main.tick(panel, { ...inp, keys: [] });
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.main.actions(panel), (ctx, body) => PAGES.hint.route(panel, ctx, body));
    },
    route(panel, g, body) {
      const w = panel.words.hint;
      const lang = panel.host.lang();
      const { found } = panel.hint;
      const compact = body.w < 400 || body.h < 260;
      const size = compact ? 16 : 20;
      const line = size + 5;
      const x = body.x + 4;
      const width = body.w - 18;
      const tag = compact ? 48 : 70;
      const verb = compact ? 65 : 95;
      const stepX = x + tag + verb;
      const font = `400 ${size}px ${panel.family}`;
      g.font = font;
      const steps = found?.kind === 'steps';
      const rows = steps ? found.steps.map((step, i) => {
        const items = step.items.map((t) => t[lang] ?? t.en).join('  →  ');
        const lines = wrap(g, items, width - tag - verb);
        return { number: i + 1, action: w.verbs[step.verb] || '→', lines, h: lines.length * line + 17 };
      }) : [];
      const message = steps ? '' : !found ? w.searching : w[found.kind] || w.none;
      const lines = message ? wrap(g, message, width) : [];
      const head = compact ? 43 : 54;
      const here = panel.flow.here();
      panel.hint.height = head + rows.reduce((n, row) => n + row.h, 0) + (steps ? 38 : lines.length * line + 12);
      PAGES.hint.move(panel, 0);
      const { scroll, height } = panel.hint;
      g.save();
      g.beginPath();
      g.rect(body.x, body.y, body.w, body.h);
      g.clip();
      g.translate(0, body.y - Math.round(scroll));
      const mid = Math.floor(head / 2) - 1;
      g.strokeStyle = AMBER_DEEP;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, mid - 11.5, tag - 10, 23);
      legend(g, w.now, x + (tag - 10) / 2, mid, tag - 15, 14, AMBER, 'center');
      const count = rows.length ? String(rows.length).padStart(2, '0') : '';
      legend(g, here ? panel.flow.label(here.node) : panel.words.pages.main, x + tag, mid, width - tag - (count ? 50 : 0), size + 1);
      if (count) legend(g, '× ' + count, x + width, mid, 46, size - 2, AMBER, 'right');
      g.fillStyle = AMBER_DEEP;
      g.fillRect(x, head - 3, width, 1);
      let y = head + 6;
      const prose = (text, left, top, max) => {
        g.font = font;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = BONE;
        text.forEach((t, i) => g.fillText(t, left, top + i * line, max));
      };
      if (!steps) prose(lines, x, y + line / 2, width);
      for (const row of rows) {
        const cy = y + 15;
        const box = x + (tag - 10) / 2;
        g.fillStyle = AMBER_DEEP;
        g.fillRect(box, cy + 12, 1, row.h - 24);
        g.strokeStyle = '#d98a24';
        g.strokeRect(box - 14.5, cy - 11.5, 29, 23);
        legend(g, String(row.number).padStart(2, '0'), box, cy, 26, 16, AMBER, 'center');
        legend(g, row.action.toLocaleUpperCase(lang), x + tag, cy, verb - 8, size - 2, AMBER);
        prose(row.lines, stepX, cy, width - tag - verb);
        y += row.h;
      }
      if (steps) legend(g, '▸  ' + w.goes, x + (tag - 10) / 2 - 4, y + 11, width - tag, size - 1, GREEN);
      g.restore();
      if (height > body.h) {
        const right = body.x + body.w - 4;
        const thumb = Math.max(15, body.h * body.h / height);
        g.fillStyle = AMBER_DEEP;
        g.fillRect(right, body.y, 2, body.h);
        g.fillStyle = AMBER;
        g.fillRect(right - 1, body.y + scroll / (height - body.h) * (body.h - thumb), 4, thumb);
      }
    },
  },
};

// ---- the two tabs at the top edge ----

const STRIP_STEP = 9; // pixels a frame, down and up
const FINGER = 44; // the page's pixels a finger's target is, at least

// The two metal switches slide down on hover, keyboard focus or a tap at the top edge.
export class Strip {
  /** `host`: { lang(), isFull(), touch(), scale(): the page's pixels to one of the strip's }. */
  constructor(host) {
    this.host = host;
    this.y = -STRIP.h;
    this.before = -STRIP.h;
    this.until = 0; // shown until this time (ms)
    this.focus = null; // 'pause' or 'full' while its button has the focus
    this.over = null;
  }

  show(ms, now = performance.now()) {
    this.until = Math.max(this.until, now + ms);
  }

  get shown() {
    return this.y > -STRIP.h + 12;
  }

  /** The tab under a point: 'pause', 'full' or null. Under a finger a tab small on the page still takes a finger's width and height. */
  hit(p) {
    if (!p || !this.shown || p.y < 0) return null;
    const least = this.host.touch?.() ? FINGER / (this.host.scale?.() || 1) : 0;
    for (const name of ['pause', 'full']) {
      const b = STRIP[name];
      const pad = Math.min(3, Math.max(0, (least - b.w) / 2));
      if (p.x >= b.x - pad && p.x < b.x + b.w + pad && p.y < this.y + Math.max(b.y + b.h + 6, least)) return name;
    }
    return null;
  }

  /** `pointer`: in the strip's pixels, or null. Anywhere along the window's top edge it brings the tabs down. */
  tick(pointer, hide, now = performance.now()) {
    this.before = this.y;
    const near = pointer && pointer.y >= 0 && pointer.y < (this.shown ? STRIP.h + 4 : 14);
    const want = !hide && (this.focus || now < this.until || near);
    this.y = Math.max(-STRIP.h, Math.min(0, this.y + (want ? STRIP_STEP : -STRIP_STEP)));
    this.over = this.hit(pointer);
  }

  paint(g, between = 1) {
    const y = Math.round(this.before + (this.y - this.before) * Math.max(0, Math.min(1, between)));
    if (y <= -STRIP.h) return;
    const lang = this.host.lang();
    const words = wordsOf(lang).strip;
    g.save();
    g.translate(0, y);
    const full = this.host.isFull();
    for (const name of ['pause', 'full']) {
      const text = name === 'pause' ? words.pause : full ? words.window : words.full;
      metalTab(g, STRIP[name], text.toLocaleUpperCase(lang), name === 'pause', full, this.over === name || this.focus === name);
    }
    g.restore();
  }
}
