// The album (`album.*`, 0x447808; docs/engine-spec.md, Panels): nine pages of nine pictures on `albm01`, sliding
// in over 8 frames. A picture is unlocked once play shows it (Backgrounds, Album unlocks); unlocks are kept in
// env.storage, like the original's ALBUM01–ALBUM09 in girl02.ini.
import { LIFT_FRAMES, KEY, Panel, Switch, frameNames } from './panels.js';

/** The pictures that unlock entries, in order: entry i is page i / 9, place i % 9 (the exe's list at 0x446180). */
export const ALBUM_PICTURES = [
  'c002a1', 'c006', 'c010a1', 'c012a1', 'c013', 'c015', 'c021', 'c022', 'c023',
  'c026', 'c027b', 'c033', 'c036', 'c038', 'c040', 'c044', 'c047', 'c048',
  'c049', 'c050', 'c052', 'c056', 'c058', 'c061', 'c062', 'c067', 'c068',
  'c070', 'c075', 'c078', 'c079', 'c081', 'c084', 'c087', 'c088', 'c089',
  'c092', 'c094', 'c098b', 'c098c', 'c100', 'c108', 'c110', 'c112', 'c120',
  'c124', 'c125', 'c130', 'c133', 'c134', 'c135', 'c138', 'c139', 'c140',
  'c143', 'c144', 'c147', 'c149', 'c151', 'c163', 'c171', 'c176', 'c179c',
  'c181d1', 'c182', 'c184', 'c194a1', 'c211', 'c216', 'c221', 'c226', 'c227',
  'c230', 'c231', 'c235', 'e001', 'e003bg', 'e005', 'e007', 'e008', 'e012bg',
];
const INDEX = new Map(ALBUM_PICTURES.map((n, i) => [n, i]));

/** The nine thumbnails' places, 220 × 118, in reading order. */
export const THUMBS = [80, 222, 364].flatMap((y) => [49, 292, 535].map((x) => ({ x, y })));
const ODD = [1, 3, 5, 7, 9, 11, 13];
const NEXT = 0; // the switches in set-up order (0x407240): next page, previous page, close box
const PREV = 1;
const CLOSE = 2;

export class Album extends Panel {
  /** `storage` keeps the unlocks; `ready(name)` says whether an event picture can be shown yet. */
  constructor(sizes, storage, ready = () => true, menuClock = false) {
    super({ slide: 8, from: -600, pressFrames: 2, menuClock });
    this.storage = storage || null;
    this.ready = ready;
    this.pages = []; // album.prefile: page n's nine names
    this.unlocked = new Set();
    this.readKept();
    this.disabled = false;
    this.awaiting = false; // +0x644
    this.page = 0; // +0x664
    this.asked = -1; // +0x660: a page to show at the next open tick
    this.loaded = new Array(9).fill(false); // +0x5f0: thumbnails loaded, which can be picked
    this.loading = 9; // the next place to load, one a frame
    this.col = -1; // the keys' place (+0x628, +0x62c; row 3 is the arrows)
    this.rowAt = -1;
    this.sw = -1; // the highlighted switch (+0x630)
    this.thumb = -1; // the highlighted thumbnail (+0x638)
    this.lastArrow = 0; // +0x640
    this.keyboard = false; // +0x624
    this.press = null; // { left, done }
    this.pick = null; // what the last pick set
    const sw = (prefix, x, y, frames) => new Switch(sizes, {
      x, y, closed: `${prefix}1`, open: `${prefix}2`, lit: `${prefix}3`, frames,
    });
    this.switches = [
      sw('alb1dn', 656, 488, frameNames('r_', menuClock ? LIFT_FRAMES : ODD)),
      sw('alb1up', 456, 488, frameNames('l_', menuClock ? LIFT_FRAMES : ODD)),
      sw('alb1rt', 9, 75, []),
    ];
    this.row = { highlight: -1 }; // Panel.open resets it; the album keeps its own highlight
  }

  /**
   * Adds the unlocks kept in storage to those in hand. The list is written whole at each new unlock, so one that
   * can't be read as it was written (cut short, say) is read for the numbers still in it: read as nothing, the
   * next picture seen would write over every unlock it held.
   */
  readKept() {
    const text = this.storage?.get('album');
    if (!text) return;
    let list;
    try {
      list = JSON.parse(text);
    } catch {
      list = (String(text).match(/\d+/g) || []).map(Number);
    }
    if (!Array.isArray(list)) return; // read, and not a list: not the album's
    const kept = new Set(list.filter((i) => Number.isInteger(i) && i >= 0 && i < 81));
    for (const i of kept) this.unlocked.add(i);
    // Unlocks in hand that storage has not: a file of saves taken in has put its own list there (records.js,
    // importText). The whole is written back, or the album would show them until the page is loaded again and
    // not after.
    if (this.unlocked.size > kept.size) this.write();
  }

  write() {
    this.storage?.set('album', JSON.stringify([...this.unlocked].sort((a, b) => a - b)));
  }

  /** bmp.load, bmp.overlap, anime.load, anime.LoadAndMask, anime.lm (0x407ec0): unlocks the entry it names. */
  seen(name) {
    const i = INDEX.get(String(name).toLowerCase());
    if (i === undefined || this.unlocked.has(i)) return;
    this.unlocked.add(i);
    this.write();
  }

  /** album.DebugAllShow (0x405d30); the route explorer uses it to see every entry. */
  unlockAll() {
    for (let i = 0; i < 81; i++) this.unlocked.add(i);
  }

  prefile(n, names) {
    if (n >= 1 && n <= 9) this.pages[n - 1] = names;
  }

  entry(page, place) {
    return this.pages[page - 1]?.[place] ?? null;
  }

  /** album.open (0x406390): slides in, asking for page 1. */
  start() {
    this.open();
    this.disabled = false;
    this.awaiting = false;
    this.page = 0;
    this.asked = 1;
    this.loaded.fill(false);
    this.loading = 9;
    this.col = this.rowAt = -1;
    this.sw = this.thumb = -1;
    this.keyboard = false;
  }

  /** album.recover (0x405e30): shown again with no slide, opening with its 3-frame count; page and thumbnails kept. */
  recover() {
    this.disabled = false;
    this.state = 2;
    this.count = 0;
    this.motion = null;
    this.y = this.to;
  }

  /** Closed at once (the route explorer's restore). */
  shut() {
    super.shut();
    this.disabled = false;
    this.awaiting = false;
    this.press = null;
  }

  /** Open at once at page 1, its thumbnails loaded (the route explorer's restore). */
  openNow() {
    super.openNow();
    this.disabled = false;
    this.awaiting = false;
    this.press = null;
    this.page = 1;
    this.asked = -1;
    for (let k = 0; k < 9; k++) this.loaded[k] = this.unlocked.has(k) && !!this.entry(1, k);
    this.loading = 9;
    this.col = this.rowAt = -1;
    this.sw = this.thumb = -1;
    this.switches.forEach((s) => { s.lit = false; s.highlighted = false; s.phase = 0; });
  }

  shown() {
    return this.state !== 0 && !this.disabled;
  }

  holds() {
    return this.shown() && (this.awaiting || !!this.press);
  }

  /** The page's thumbnails: one place a frame, in reading order (0x407640); a locked one isn't loaded. */
  load() {
    const k = this.loading;
    const name = this.entry(this.page, k);
    const unlocked = this.unlocked.has((this.page - 1) * 9 + k);
    if (!unlocked || !name || this.ready(name)) {
      this.loaded[k] = unlocked && !!name;
      this.loading++;
    }
  }

  tick() {
    if (!this.shown()) return;
    if (this.motion && !this.motion.finished) {
      this.y = this.motion.tick()[1];
      if (!this.motion.finished) return;
    }
    if (this.state === 2) { // the opening tick returns before the highlight, presses and thumbnails (0x407acd)
      if (++this.count >= this.openCount) this.state = 1;
      return;
    }
    if (this.state === 3) {
      if (++this.count >= this.closeCount) this.state = 0;
      return;
    }
    if (this.asked > 0) { // a page change (0x4062e0): all nine hidden, then loaded one a frame
      this.page = this.asked;
      this.asked = -1;
      this.loaded.fill(false);
      this.loading = 0;
    }
    if (this.loading < 9) this.load();
    this.switches.forEach((s, i) => { s.highlighted = i === this.sw; });
    for (const s of this.switches) s.tick();
    const p = this.press; // lit for 2 open frames, over on the third (0x4079c0)
    if (p && !p.done) {
      if (p.left > 0) p.left--;
      else p.done = true;
      if (p.sw >= 0) this.switches[p.sw].lit = !p.done;
    }
  }

  /** A press (0x405e90(2)): the awaited pick is cleared; a click during the slide-in waits for the open tick. */
  startPress() {
    this.awaiting = false;
    this.press = { left: this.pressFrames, done: false, sw: this.thumb >= 0 ? -1 : this.sw };
  }

  /**
   * What of the album is at `p`: a switch (`sw`) or a thumbnail's place (`thumb`), -1 where there is none. On the
   * original's picture here; a page that draws the album its own way (the port's album-view.js) says where its are.
   */
  at(p) {
    const dy = this.y - this.to;
    const sw = this.switches.findIndex((w) => w.contains(p.x, p.y, 0, dy));
    if (sw >= 0) return { sw, thumb: -1 };
    return { sw: -1, thumb: THUMBS.findIndex((r) => p.x >= r.x && p.y >= r.y + dy && p.x < r.x + 220 && p.y < r.y + dy + 118) };
  }

  /** The pointer and the keys (0x406a40): only while a pick is awaited. */
  point(inp) {
    if (!this.awaiting) return;
    const keys = (inp.keys || []).filter((k) => k === KEY.left || k === KEY.right || k === KEY.up || k === KEY.down);
    if (!keys.length) {
      const p = inp.pointer;
      if (!p || this.press) return;
      const { sw: s, thumb: t } = this.at(p);
      if (s >= 0) {
        this.thumb = -1;
        this.keyboard = false;
        this.sw = s;
        return;
      }
      if (t >= 0) {
        this.sw = -1;
        this.keyboard = false;
        this.thumb = t;
        return;
      }
      if (!this.keyboard) this.sw = this.thumb = -1;
      return;
    }
    for (const k of keys) this.key(k);
  }

  key(k) {
    this.keyboard = true;
    if (this.col === -1 && this.rowAt === -1) {
      this.col = this.rowAt = 0;
      this.thumb = 0;
      return;
    }
    if (this.rowAt === 3) { // the arrows: Left and Right choose one, Up goes back to the bottom row
      this.thumb = -1;
      if (k === KEY.left) this.sw = this.lastArrow = PREV;
      if (k === KEY.right) this.sw = this.lastArrow = NEXT;
      if (k === KEY.up) {
        this.sw = -1;
        this.rowAt = 2;
        this.thumb = this.col + 6;
      }
      return;
    }
    this.sw = -1;
    if (k === KEY.left && this.col > 0) this.col--;
    if (k === KEY.right && this.col < 2) this.col++;
    if (k === KEY.up && this.rowAt > 0) this.rowAt--;
    if (k === KEY.down && this.rowAt < 3) this.rowAt++;
    if (this.rowAt !== 3) {
      this.thumb = this.rowAt * 3 + this.col;
      return;
    }
    this.thumb = -1;
    if (this.page === 0) this.lastArrow = PREV;
    this.sw = this.lastArrow;
  }

  /** The pick (0x4077f0), each frame the album holds the wait. True once a pick has come. */
  input(inp) {
    if (!this.shown()) return false;
    this.point(inp);
    const p = this.press;
    if (p && this.sw === CLOSE && this.thumb < 0) {
      if (!p.done) return false;
      this.press = null;
      this.pick = { cancel: 1 };
      return true;
    }
    if (p && this.thumb >= 0) {
      if (!p.done) return false;
      this.press = null;
      const number = (this.page - 1) * 9 + this.thumb;
      const name = this.entry(this.page, this.thumb) || '';
      this.pick = { cancel: 0, number, s1: name, s2: `d${name.slice(2)}` };
      return true;
    }
    if (!this.awaiting) { // a frame after an arrow's press, a pick is awaited again
      this.awaiting = true;
      return false;
    }
    if (p && p.done) this.press = null;
    if (inp.rclick || inp.esc) {
      this.sw = CLOSE;
      this.thumb = -1;
      this.startPress();
      return false;
    }
    if (!(inp.click || inp.enter)) return false;
    if (this.thumb >= 0) {
      if (this.loaded[this.thumb]) this.startPress();
      return false;
    }
    if (this.sw === CLOSE) this.startPress();
    else if (this.sw === NEXT || this.sw === PREV) {
      const next = this.sw === NEXT;
      this.lastArrow = this.sw;
      if (next ? this.page >= this.pages.length : this.page < 2) return false; // no page that way: no press
      if (this.asked < 0) this.asked = this.page + (next ? 1 : -1); // turned at the start of the press
      this.startPress();
    }
    return false;
  }
}
