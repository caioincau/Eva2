// The Pause Panel and the strip that opens it: the port's own, drawn on the game's canvas in the game's own art
// (panel-art.js). The panel is the album's chassis with one large screen: it slides in as the album does, its rows
// are lettered and highlighted as the choice box's are, its prose is the text window's amber, and the album's
// switches work it: the close box goes back to the game, the arrows turn a page or change the value highlighted,
// and the digits between them show the page or the value. Right click or Esc goes back a page.
//
// It has two forms. The desktop's is drawn on the game's 800 × 600 picture, on the album panel as it is. The phone's
// (layout.js says when and where) is the same chassis at the screen's own size on a canvas of its own: the plate
// names the page, the rows are a finger tall and lists longer than the screen move with it, and a Back plate and a
// larger close box stand in for the right button. The pages are the same; each is laid out by `panel.m`.
//
// The panel does nothing to the game itself: `host.do` does (main.js), and the game stands still while it is open.
import { Motion } from './core/motion.js';
import { KEY, Switch, frameNames } from './core/panels.js';
import { CELL, CELL_X, CELL_Y, SCREEN, STRIP, makeChassis, makePhoneChassis, makeStrip } from './panel-art.js';
import { phoneLayout } from './layout.js';
import { wordsOf, LANG_NAMES } from './ui-words.js';
import { CHAPTERS } from './flow-data.js';
import { FlowView, phoneFlow } from './flow-view.js';
import { FONTS, LAYOUTS, VOLUME_STEPS } from './settings.js';
import { isStory } from './records.js';

const AMBER = 'rgb(255,200,0)';
const DIM = 'rgb(208,152,24)'; // notes and rows that are off: 5.1:1 on the screen's brown
const RULE = 'rgb(128,80,0)';
const ITEM_YELLOW = 'rgb(255,230,0)';
const ITEM_OLIVE = 'rgb(168,168,0)';
const ROW = { x: SCREEN.x + 12, w: SCREEN.w - 24, top: SCREEN.y + 46, pitch: 29, font: 21 };
const FOOT_Y = SCREEN.y + SCREEN.h - 24;
const BODY = { x: SCREEN.x + 24, y: SCREEN.y + 48, w: SCREEN.w - 48, h: SCREEN.h - 48 - 34 };
const PROSE = { font: 20, line: 26 };
const DIGITS = [590, 614];
const DIGIT_Y = 522;
const ODD = [1, 3, 5, 7, 9, 11, 13];
const NEXT = 0;
const PREV = 1;
const CLOSE = 2;
const BACK = 3; // the phone's Back plate: not one of the album's switches
const NOTE_FRAMES = 110; // about four seconds
const BROWN = 'rgb(68,43,0)';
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
  row: { x: ROW.x, w: ROW.w, top: ROW.top, bottom: Infinity, pitch: ROW.pitch, font: ROW.font, text: 2, bar: -3, barH: 32, hit: -3, inset: 22 },
  body: BODY,
  flow: null,
};

/** And on the phone's, for its canvas `view` ({ w, h, dpr }). */
function phoneMetrics(view) {
  const lay = phoneLayout(view.w, view.h);
  const { pitch } = lay.row;
  return {
    phone: true,
    view,
    lay,
    row: { ...lay.row, font: 20, text: Math.round((pitch - 24) / 2), bar: 2, barH: pitch - 4, hit: 0, inset: 14 },
    body: lay.body,
    flow: phoneFlow(lay.screen),
  };
}
const inside = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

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
    this.press = null; // { sw, left, then }
    this.hover = -1; // the switch under the pointer
    this.chassis = null; // { key, grid, screen, plain }
    this.phoneArt = null; // { key, canvas }: the phone's chassis as last put together
    this.phoneM = null; // { key, m }
    this.layer = document.createElement('canvas'); // the rows' lettering, as the choice box letters its items
    this.layer.width = 800;
    this.layer.height = 600;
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
    this.pages = [{ name: 'main', at: 0, keyboard: true }];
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

  /** The switch under a point: NEXT, PREV, CLOSE, the phone's BACK, or -1. The arrows count only where they turn. */
  controlAt(p, page) {
    const turns = !!this.turnOf(page);
    const m = this.m;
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

  /** `between`: how far (0 to 1) from the last tick to the next, for the slide. */
  paint(g, between = 1) {
    if (this.state === 0) return;
    const art = this.art();
    if (!art) return;
    const page = PAGES[this.page.name];
    const m = this.m;
    // the slide is the album's, 600 rows; on the phone it is the height of its canvas
    const y = Math.round(((this.before + (this.y - this.before) * Math.max(0, Math.min(1, between))) * (m.phone ? m.view.h : 600)) / 600);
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
    g.drawImage(page.grid ? art.grid : art.screen, 0, 0);
    g.save();
    page.paint(this, g);
    g.restore();
    if (!page.grid) this.paintFrame(g, page);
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
    const name = this.page.name === 'main' ? w.plate : w.pages[this.page.name].toLocaleUpperCase(lang);
    const key = `${lang}|${name}|${this.phoneM.key}`;
    if (this.phoneArt?.key !== key || this.phoneArt.from !== art.plain) {
      this.phoneArt = { key, from: art.plain, canvas: makePhoneChassis(art.plain, lay, view.dpr, lang, name) };
    }
    g.drawImage(this.phoneArt.canvas, lay.x, lay.y, lay.w, lay.h);
    g.save();
    (page.phone || page).paint(this, g);
    g.restore();
    if (this.busy || this.note) { // what was done, over the screen's last rows while it shows
      const s = lay.screen;
      g.fillStyle = BROWN;
      g.fillRect(s.x, s.y + s.h - 30, s.w, 30);
      g.fillStyle = RULE;
      g.fillRect(s.x + 8, s.y + s.h - 30, s.w - 16, 1);
      g.font = `400 15px ${this.family}`;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillStyle = AMBER;
      g.fillText(this.busy ? w.notes.loading : this.note.text, s.x + 14, s.y + s.h - 14, s.w - 28);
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

  /** A page's name at the top of the screen, and at its foot a note or how to go back. */
  paintFrame(g, page) {
    const w = this.words;
    g.font = `700 22px ${this.family}`;
    g.textBaseline = 'top';
    g.textAlign = 'left';
    g.fillStyle = AMBER;
    g.fillText(w.pages[this.page.name], SCREEN.x + 24, SCREEN.y + 12);
    g.fillStyle = RULE;
    g.fillRect(SCREEN.x + 14, SCREEN.y + 40, SCREEN.w - 28, 2);
    g.fillRect(SCREEN.x + 14, FOOT_Y - 8, SCREEN.w - 28, 1);
    g.font = `400 15px ${this.family}`;
    const foot = this.busy ? w.notes.loading : this.note ? this.note.text : [this.host.touch() ? w.foot.backTouch : w.foot.back, footOf(page, this) ? w.foot[footOf(page, this)] : ''].filter(Boolean).join('  ·  ');
    g.fillStyle = this.note || this.busy ? AMBER : DIM;
    g.fillText(foot, SCREEN.x + 24, FOOT_Y, SCREEN.w - 48);
  }

  /** The choice box's highlight bar over a row. */
  bar(g, x, y, w, h = 32) {
    const hl = this.host.renderer.masked('imgfrm', 'frmslcc1', `frmslcm${Math.floor(this.anim / 6) + 1}`);
    if (!hl?.grey) {
      g.fillStyle = 'rgba(255,0,255,0.35)';
      g.fillRect(x, y, w, h - 4);
      return;
    }
    // the bar is made of 16-pixel pieces: the desktop's rows are as wide as a whole number of them
    const middle = Math.max(0, (this.m.phone ? Math.floor : Math.round)((w - 32) / 16));
    let dx = x;
    g.drawImage(hl.canvas, 0, 0, 16, 32, dx, y, 16, h);
    dx += 16;
    for (let k = 0; k < middle; k++, dx += 16) g.drawImage(hl.canvas, 16, 0, 16, 32, dx, y, 16, h);
    g.drawImage(hl.canvas, 32, 0, 16, 32, dx, y, 16, h);
  }

  /** The layer the rows are lettered on, cleared: the game's picture's size, or the phone canvas's. */
  lettering() {
    const m = this.m;
    const c = this.layer.getContext('2d');
    const k = m.phone ? m.view.dpr : 1;
    const w = m.phone ? Math.round(m.view.w * k) : 800;
    const h = m.phone ? Math.round(m.view.h * k) : 600;
    if (this.layer.width !== w || this.layer.height !== h) {
      this.layer.width = w;
      this.layer.height = h;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.setTransform(k, 0, 0, k, 0, 0);
    return c;
  }

  /**
   * Rows of a list: [{ label, value, off, change }] from `top`, the one at `at` under the highlight bar. On the
   * phone a row that has a value to change shows it between two marks, which are where a tap lowers and raises it.
   */
  rows(g, rows, top = this.m.row.top) {
    const m = this.m;
    const { row } = m;
    const at = this.page.at;
    const room = row.bottom - top;
    const long = rows.length * row.pitch > room; // only on the phone
    const scroll = long ? Math.round(this.page.scroll || 0) : 0;
    const within = (c) => {
      if (!long) return;
      c.beginPath();
      c.rect(row.x, top, row.w + 4, room);
      c.clip();
    };
    g.save();
    within(g);
    if (at >= 0 && at < rows.length) this.bar(g, row.x, top + at * row.pitch - scroll + row.bar, row.w, row.barH);
    g.restore();
    // olive letters with a yellow edge, as the choice box draws its items (render.js, drawSelect)
    const c = this.lettering();
    c.save();
    within(c);
    c.font = `${row.font}px ${this.family}`;
    c.textBaseline = 'top';
    const zone = m.phone ? this.valueZone() : null;
    const draw = (dx, dy) => rows.forEach((r, i) => {
      const y = top + i * row.pitch - scroll + row.text;
      c.globalAlpha = r.off ? 0.45 : 1;
      c.textAlign = 'left';
      const labelW = m.phone ? (r.value ? zone.x - row.x - row.inset - 6 : row.w - row.inset * 2) : r.value ? row.w - 260 : row.w - 44;
      c.fillText(r.label, row.x + row.inset + dx, y + dy, labelW);
      if (!r.value) return;
      if (m.phone && r.change) { // between its two marks: a long value in smaller letters before it is pressed narrow
        const room = zone.w - 50;
        const wide = c.measureText(r.value).width;
        const px = Math.max(15, Math.min(row.font, Math.floor((row.font * room) / wide)));
        c.textAlign = 'center';
        c.font = `${px}px ${this.family}`;
        c.fillText(r.value, zone.x + zone.w / 2 + dx, y + dy + (row.font - px) * 0.6, room);
        c.font = `${row.font}px ${this.family}`;
      } else {
        c.textAlign = 'right';
        c.fillText(r.value, row.x + row.w - row.inset + dx, y + dy, m.phone ? zone.w - 8 : 230);
      }
    });
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = ITEM_YELLOW;
    draw(0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = ITEM_OLIVE;
    draw(2, 2);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.restore();
    if (!m.phone) {
      g.drawImage(this.layer, 0, 0);
      return;
    }
    g.drawImage(this.layer, 0, 0, m.view.w, m.view.h);
    g.save();
    within(g);
    g.fillStyle = AMBER;
    rows.forEach((r, i) => { // the marks a tap lowers and raises a value at
      if (!r.change) return;
      const y = top + i * row.pitch - scroll + row.pitch / 2;
      for (const [x, d] of [[zone.x + 12, -1], [zone.x + zone.w - 12, 1]]) {
        g.beginPath();
        g.moveTo(x + d * 6, y);
        g.lineTo(x - d * 5, y - 8);
        g.lineTo(x - d * 5, y + 8);
        g.fill();
      }
    });
    g.restore();
    if (long) { // how far down the list the screen is
      const x = row.x + row.w + 1;
      const all = rows.length * row.pitch;
      g.fillStyle = RULE;
      g.fillRect(x, top, 2, room);
      g.fillStyle = AMBER;
      g.fillRect(x - 1, top + (scroll / all) * room, 4, Math.max(16, (room / all) * room));
    }
  }

  /** On the phone, the part of a row its value is in: a tap on its left half lowers the value, on its right raises it. */
  valueZone() {
    const { row } = this.m;
    const w = Math.round(row.w * 0.46);
    return { x: row.x + row.w - w - 4, w };
  }

  rowAt(count, top = this.m.row.top) {
    return (p) => {
      const m = this.m;
      const { row } = m;
      if (p.x < row.x || p.x >= row.x + row.w) return -1;
      if (m.phone && (p.y < top || p.y >= row.bottom)) return -1;
      const i = Math.floor((p.y - top - row.hit + (this.page.scroll || 0)) / row.pitch);
      return i >= 0 && i < count ? i : -1;
    };
  }

  prose(g, lines, x, y, colour = AMBER) {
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

/** A page that is a list of rows: `rows(panel)` gives [{ label, value, off, act(), change(d) }]. */
function listPage(rows, more = {}) {
  return {
    list: rows,
    tick(panel, inp) {
      const list = rows(panel);
      const page = panel.page;
      for (const k of inp.keys || []) { // in the order pressed: a change lands on the row the highlight was on then
        if (k === KEY.left || k === KEY.right) list[page.at]?.change?.(k === KEY.right ? 1 : -1);
        else panel.pick({ keys: [k] }, list.length, () => -1);
      }
      const i = panel.pick({ ...inp, keys: [] }, list.length, panel.rowAt(list.length));
      if (i < 0) return;
      const zone = panel.m.phone && inp.click && list[i].change ? panel.valueZone() : null;
      if (zone && inp.pointer.x >= zone.x) list[i].change(inp.pointer.x < zone.x + zone.w / 2 ? -1 : 1); // a tap on the value's marks
      else list[i].act();
    },
    paint(panel, g) {
      panel.rows(g, rows(panel));
    },
    ...more,
  };
}

const PAGES = {
  main: listPage((panel) => {
    const w = panel.words;
    const { do: act, records } = panel.host;
    const game = panel.host.game();
    const story = isStory(game?.program?.stem);
    const need = (fn) => (story ? fn : () => panel.say(w.notes.title));
    return [
      { label: w.main.resume, act: () => panel.close() },
      { label: w.main.skip, off: !story, act: need(() => { act.skip(); panel.close(); }) },
      { label: w.main.save, off: !story, act: need(() => panel.say(w.notes[act.quickSave()])) },
      { label: w.main.load, off: !records.quick, act: () => (records.quick ? panel.go('confirm', { text: w.confirm.load, yes: () => panel.run(act.quickLoad, { close: true }) }) : panel.say(w.notes.noQuick)) },
      { label: w.main.hint, off: !story, act: need(() => panel.go('hint')) },
      { label: w.main.log, act: () => panel.go('log') },
      { label: w.main.chapters, act: () => panel.go('chapters') },
      { label: w.main.flow, act: () => panel.go('flow') },
      { label: w.main.settings, act: () => panel.go('settings') },
      { label: w.main.data, act: () => panel.go('data') },
      { label: w.main.title, off: !story, act: need(() => panel.go('confirm', { text: w.confirm.title, yes: () => panel.run(act.toTitle, { close: true }) })) },
    ];
  }),

  settings: listPage((panel) => {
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
    const level = (key) => {
      const change = (d) => settings.set(key, Math.max(0, Math.min(VOLUME_STEPS, settings.get(key) + d)));
      return { label: w.settings[key], value: String(settings.get(key)), level: settings.get(key), change, act: () => settings.set(key, (settings.get(key) + 1) % (VOLUME_STEPS + 1)) };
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
      level('se'),
    ];
  }, {
    foot: 'change',
    turn(panel, d) {
      PAGES.settings.list(panel)[panel.page.at]?.change?.(d);
    },
    digits(panel) {
      return PAGES.settings.list(panel)[panel.page.at]?.level ?? null;
    },
  }),

  data: listPage((panel) => {
    const w = panel.words;
    const { do: act } = panel.host;
    return [
      { label: w.data.export, act: () => panel.say(w.notes[act.exportFile()]) },
      { label: w.data.import, act: () => panel.run(act.importFile) },
    ];
  }),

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
    top(panel) {
      const g = panel.layer.getContext('2d');
      return panel.m.body.y + 8 + PAGES.confirm.lines(panel, g).length * PROSE.line + 18;
    },
    paint(panel, g) {
      const w = panel.words;
      const BODY = panel.m.body;
      panel.prose(g, PAGES.confirm.lines(panel, g), BODY.x, BODY.y + 8);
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
      const g = panel.layer.getContext('2d');
      g.font = `400 ${PROSE.font}px ${panel.family}`;
      log.lines = [];
      let y = 0;
      for (const t of texts) {
        for (const line of wrap(g, t, BODY.w - 12)) {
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
      g.fillStyle = AMBER;
      for (const l of log.lines) {
        const y = BODY.y + l.y - Math.round(log.scroll);
        if (y > BODY.y - PROSE.line && y < BODY.y + BODY.h) g.fillText(l.text, BODY.x, y);
      }
      g.restore();
      if (log.height > BODY.h) { // how far down the log the view is
        const x = BODY.x + BODY.w + 6;
        g.fillStyle = RULE;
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
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = `700 20px ${panel.family}`;
          g.fillStyle = played ? AMBER : DIM;
          g.fillText(w.flow.chapter[k], x + CELL.w / 2, y + CELL.h / 2 - (played ? 0 : 12), CELL.w - 16);
          if (!played) {
            g.font = `400 15px ${panel.family}`;
            g.fillText(w.notes.unread, x + CELL.w / 2, y + CELL.h / 2 + 14, CELL.w - 16);
          }
        }
      });
      const at = panel.page.at;
      r.put('imgfrm', { name: 'albcrs1', mask: 'albcrs1m' }, CELL_X[at % 3], CELL_Y[Math.floor(at / 3)]);
    },
  },

  flow: {
    foot: 'pages',
    enter(panel) {
      panel.flow.use(panel.m.flow);
      panel.flow.open();
    },
    tick(panel, inp) {
      panel.flow.use(panel.m.flow);
      const stem = panel.flow.tick(inp);
      if (!stem) return;
      const w = panel.words;
      if (!panel.host.records.visited(stem)) panel.say(w.notes.noJump);
      else panel.go('confirm', { text: w.confirm.jump, yes: () => panel.run(() => panel.host.do.jump(stem), { close: true }) });
    },
    turn(panel, d) {
      panel.flow.turn(d);
    },
    digits(panel) {
      return panel.flow.chapter;
    },
    paint(panel, g) {
      panel.flow.use(panel.m.flow);
      panel.flow.paint(g, panel.family);
    },
  },

  // What to pick to take the story on: main.js looks ahead from where the game stands (hint.js).
  hint: {
    enter(panel) {
      const hint = { found: null, page: 0, pages: 1, drag: 0 };
      panel.hint = hint;
      panel.host.do.hint().then((found) => { hint.found = found; }, () => { hint.found = { kind: 'none' }; });
    },
    tick(panel, inp) {
      for (const k of inp.keys || []) PAGES.hint.turn(panel, k === KEY.right || k === KEY.down ? 1 : -1);
      if (!inp.scroll) return;
      // the wheel turns a page a notch; a finger turns one for each half screen it is drawn across
      const hint = panel.hint;
      const step = panel.host.touch() ? panel.m.body.h / 2 : 1;
      hint.drag = (hint.drag || 0) + inp.scroll;
      if (Math.abs(hint.drag) < step) return;
      PAGES.hint.turn(panel, Math.sign(hint.drag));
      hint.drag = 0;
    },
    foot: (panel) => (panel.hint?.pages > 1 ? 'pages' : null),
    /** A long way on is shown a page at a time. */
    turn(panel, d) {
      const hint = panel.hint;
      hint.page = Math.max(0, Math.min(hint.pages - 1, hint.page + d));
    },
    digits(panel) {
      return panel.hint?.pages > 1 ? panel.hint.page + 1 : null;
    },
    paint(panel, g) {
      const w = panel.words.hint;
      const hint = panel.hint;
      const found = hint?.found;
      const BODY = panel.m.body;
      g.font = `400 ${PROSE.font}px ${panel.family}`;
      if (!found) {
        panel.prose(g, [w.searching], BODY.x, BODY.y + 8, DIM);
        return;
      }
      if (found.kind !== 'steps') {
        panel.prose(g, wrap(g, w[found.kind] || w.none, BODY.w), BODY.x, BODY.y + 8);
        return;
      }
      const lang = panel.host.lang();
      const lines = [found.rough ? w.stepsRough : w.steps, ''];
      found.steps.forEach((s, k) => {
        const what = [s.verb >= 0 ? w.verbs[s.verb] : '', ...s.items.map((t) => t[lang] ?? t.en)].filter(Boolean).join('  →  ');
        lines.push(...wrap(g, `${k + 1}.  ${what}`, BODY.w));
      });
      lines.push('', `→  ${w.goes}`);
      const per = Math.floor(BODY.h / PROSE.line);
      hint.pages = Math.ceil(lines.length / per);
      hint.page = Math.min(hint.page, hint.pages - 1);
      panel.prose(g, lines.slice(hint.page * per, (hint.page + 1) * per), BODY.x, BODY.y + 8);
    },
  },
};

// ---- the strip at the top edge ----

const STRIP_FACE = {
  en: { font: '"Times New Roman", Times, "Liberation Serif", serif', weight: 700, px: 23, squeeze: 0.82 },
  ru: { font: 'Impact, "Haettenschweiler", "Arial Narrow Bold", "Arial Narrow", sans-serif', weight: 400, px: 19, squeeze: 0.94 },
  ja: { font: '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif', weight: 700, px: 17, squeeze: 0.95 },
};
const STRIP_STEP = 10; // pixels a frame, down and up

/**
 * The original's strip, which it shows at the top edge with Exit and Fullscreen on it; here with Pause and
 * Fullscreen. It comes down while the pointer is at the top edge, when a finger taps there, while one of its buttons
 * has the keyboard's focus, and for a few seconds when the game starts.
 */
export class Strip {
  /** `host`: { renderer, lang(), isFull() }. */
  constructor(host) {
    this.host = host;
    this.y = -STRIP.h;
    this.before = -STRIP.h;
    this.until = 0; // shown until this time (ms)
    this.focus = null; // 'pause' or 'full' while its button has the focus
    this.ground = null;
    this.over = null;
  }

  show(ms, now = performance.now()) {
    this.until = Math.max(this.until, now + ms);
  }

  get shown() {
    return this.y > -STRIP.h + 12;
  }

  /** What of the strip is under a point: 'pause', 'full', 'strip' or null. */
  hit(p) {
    if (!p || !this.shown || p.y < 0 || p.y >= this.y + STRIP.h - 8) return null;
    for (const name of ['pause', 'full']) {
      const b = STRIP[name];
      if (p.x >= b.x - 6 && p.x < b.x + b.w + 6 && p.y < this.y + b.y + b.h + 8) return name;
    }
    return 'strip';
  }

  tick(pointer, hide, now = performance.now()) {
    this.before = this.y;
    const want = !hide && (this.focus || now < this.until || (pointer && pointer.y >= 0 && pointer.y < (this.shown ? STRIP.h : 14) && pointer.x >= 0 && pointer.x < 800));
    this.y = Math.max(-STRIP.h, Math.min(0, this.y + (want ? STRIP_STEP : -STRIP_STEP)));
    this.over = this.hit(pointer);
  }

  paint(g, between = 1) {
    const y = Math.round(this.before + (this.y - this.before) * Math.max(0, Math.min(1, between)));
    if (y <= -STRIP.h) return;
    const bar = this.host.renderer.pic('imgfrm', 'frmbar1');
    if (bar && this.from !== bar) {
      this.ground = makeStrip(bar);
      this.from = bar;
    }
    if (!this.ground) return;
    const lang = this.host.lang();
    const words = wordsOf(lang).strip;
    const face = STRIP_FACE[lang] || STRIP_FACE.en;
    g.save();
    g.translate(0, y);
    g.drawImage(this.ground, 0, 0);
    const button = (name, text) => {
      const b = STRIP[name];
      const lit = this.over === name || this.focus === name;
      g.save();
      g.shadowColor = 'rgba(255,150,0,0.95)';
      g.shadowBlur = lit ? 9 : 5;
      g.lineWidth = 2;
      g.strokeStyle = lit ? 'rgb(255,244,150)' : 'rgb(255,214,30)';
      g.fillStyle = lit ? 'rgba(255,226,90,0.3)' : 'rgba(255,200,0,0.06)';
      g.beginPath();
      g.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 5);
      g.fill();
      g.stroke();
      g.font = `${face.weight} ${face.px}px ${face.font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = lit ? 'rgb(255,250,190)' : 'rgb(255,226,60)';
      g.translate(b.x + b.w / 2, b.y + b.h / 2 + 1);
      const wide = g.measureText(text).width;
      g.scale(Math.min(face.squeeze, (b.w - 16) / wide), 1);
      g.fillText(text, 0, 0);
      g.restore();
    };
    button('pause', words.pause);
    button('full', this.host.isFull() ? words.window : words.full);
    g.restore();
  }
}
