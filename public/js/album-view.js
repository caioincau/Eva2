// The album as the port draws it. The original's (`albm01`, 800 × 600) has nine openings of 220 × 118 and squeezes
// each entry's picture into one whatever its shape: 42 of the 81 are not a scene's 800 × 436 (a tall picture the
// scene pans over, a cel 523 wide), and came out flattened. On a window twice its size it was a small box as well.
//
// Here the same album (core/album.js: its pages, its picks, its keys, its switches) is laid out for the window it
// is on: the chassis put together from the album panel's own pieces at the size that fits (panel-art.js, as the
// Pause Panel's phone form is), nine cells shaped as a scene's picture and as large as the window lets them be,
// each picture cut to its cell and never squeezed, the two page switches and the page's digits in their housing,
// and how many of the 81 have been seen. A phone on its side has no foot: the housing goes up into the top band
// and the cells have the height.
//
// albumLayout says where everything goes; the album is drawn by it and takes the pointer by it, so what is drawn
// is what is hit.
import { Album, ALBUM_PICTURES } from './core/album.js';
import { makeChassis, makePhoneChassis } from './panel-art.js';
import { heightOf, paint, widthOf } from './picture-size.js';
import { CITY, skyline } from './main-menu.js';
import { wordsOf } from './ui-words.js';

export const CELL_RATIO = 800 / 436; // a scene's picture
const NEXT = 0; // the album's switches, in its own order
const PREV = 1;
const CLOSE = 2;
const TOTAL = 81;
// the album panel's pieces, in its own pixels: the top band, the plate, the screen's frame, the chassis's sides,
// and the housing of the two switches and the digits with where each is in it
const TOP_H = 49;
const PLATE_W = 279;
const FRAME = { left: 10, top: 9, right: 10, bottom: 10 };
const SIDE = 8;
const HOUSING = { x: 446, y: 492, w: 342, h: 103, prev: [10, -4, 120, 96], next: [210, -4, 128, 96], digits: [144, 168], digitY: 30 };
const MOST = 436; // rows a cell may have: a picture's own, so none is drawn larger than it is
const FACE = '"Times New Roman", Times, "Hiragino Mincho ProN", "Yu Mincho", serif';
const GOLD = '#ffbb49';
const PLATE = { light: 'rgb(255,255,244)', edge: 'rgb(119,117,105)', ink: 'rgb(75,74,66)' };
// A picture taller than its cell is one a scene pans over, or a cel: the faces are near its top, so the cell shows
// it from TALL of the way down what is left over, and these from where their own faces are (each was looked at).
const TALL = 0.12;
const FROM = {
  c002a1: 0, c012a1: 0, c021: 0, c023: 0, c147: 0.03, c100: 0.05, c184: 0.05,
  c036: 0.2, c038: 0.2, c056: 0.2, c088: 0.2, c143: 0.2, c050: 0.3, c112: 0.3, c013: 0.4, c058: 0.4,
};

/** How far down a picture a cell shaped `ratio` shows it from, 0 (its top) to 1: the middle unless it is tall. */
export function anchorOf(name, iw, ih, ratio = CELL_RATIO) {
  if (iw / ratio > ih * 0.9) return 0.5; // all but a sliver of it is shown
  return FROM[String(name).toLowerCase()] ?? TALL;
}

/**
 * The part of a picture `iw` × `ih` that fills a cell shaped `ratio` (width to height): all of it one way, and
 * the other way as much as the shape takes, from `ax`, `ay` of the way along what is left over. Never squeezed.
 */
export function cropOf(iw, ih, ratio = CELL_RATIO, ax = 0.5, ay = 0.5) {
  if (iw / ih > ratio) {
    const w = ih * ratio;
    return { x: (iw - w) * ax, y: 0, w, h: ih };
  }
  const h = iw / ratio;
  return { x: 0, y: (ih - h) * ay, w: iw, h };
}

/**
 * Where the album has its parts on a window `W` × `H` (CSS pixels): the chassis (`x y w h`), its bands, the screen
 * and its frame, the nine cells, the switches as drawn (`prev`, `next`) and as hit (`prevHit`, `nextHit`), the
 * close box, the digits, and where the count is written.
 */
export function albumLayout(W, H) {
  const short = H < 500 && W > H; // a phone on its side
  const tight = short || W < 720; // no room to give away
  const edge = short ? 3 : tight ? 4 : Math.round(Math.max(8, Math.min(W, H) * 0.02));
  const top = short ? 48 : TOP_H;
  const ft = top / TOP_H;
  const fb = short ? top / HOUSING.h : Math.max(0.7, Math.min(1, H / 900));
  const bottom = short ? 10 : Math.round(HOUSING.h * fb);
  const gap = tight ? 6 : 10;
  const pad = tight ? 6 : 10;
  const closeW = short ? 48 : 52;
  const round = { w: 2 * SIDE + FRAME.left + FRAME.right + 2 * pad + 2 * gap, h: top + bottom + FRAME.top + FRAME.bottom + 2 * pad + 2 * gap };
  const ch = Math.max(20, Math.floor(Math.min((H - 2 * edge - round.h) / 3, (W - 2 * edge - round.w) / 3 / CELL_RATIO, MOST)));
  const cw = Math.round(ch * CELL_RATIO);
  // the least the bands' own things need side by side
  const least = short ? PLATE_W * ft + 76 + HOUSING.w * fb + closeW + 6 : Math.max(PLATE_W + closeW + 8, HOUSING.w * fb + 116);
  const w = Math.round(Math.min(W, Math.max(3 * cw + round.w, least)));
  const h = 3 * ch + round.h;
  const x = Math.round((W - w) / 2);
  const y = Math.round((H - h) / 2);
  const right = x + w;
  const frame = { x: x + SIDE, y: y + top, w: w - 2 * SIDE, h: h - top - bottom };
  const screen = { x: frame.x + FRAME.left, y: frame.y + FRAME.top, w: frame.w - FRAME.left - FRAME.right, h: frame.h - FRAME.top - FRAME.bottom };
  const gx = Math.round(screen.x + (screen.w - 3 * cw - 2 * gap) / 2);
  const gy = screen.y + pad;
  const cells = [];
  for (let k = 0; k < 9; k++) cells.push({ x: gx + (k % 3) * (cw + gap), y: gy + Math.floor(k / 3) * (ch + gap), w: cw, h: ch });
  const close = { x: right - closeW, y, w: closeW, h: top };
  const housing = short
    ? { x: close.x - HOUSING.w * fb, y, w: HOUSING.w * fb, h: top }
    : { x: right - HOUSING.w * fb, y: y + h - bottom, w: HOUSING.w * fb, h: bottom };
  const inHousing = ([px, py, pw, ph]) => ({ x: housing.x + px * fb, y: housing.y + py * fb, w: pw * fb, h: ph * fb });
  const prev = inHousing(HOUSING.prev);
  const next = inHousing(HOUSING.next);
  // a finger's: the whole height of the band the switch is in
  const hit = (r) => ({ x: r.x, y: housing.y, w: r.w, h: housing.h });
  const count = short
    ? { x: x + PLATE_W * ft + 4, y, w: housing.x - (x + PLATE_W * ft) - 8, h: top }
    : { x: x + 26, y: y + h - bottom, w: housing.x - x - 38, h: bottom };
  return {
    x, y, w, h, short, top, bottom, ft, fb, frame, screen, cells, close, housing, prev, next, count,
    prevHit: hit(prev), nextHit: hit(next),
    digits: HOUSING.digits.map((dx) => inHousing([dx, HOUSING.digitY, 24, 32])),
    width: W, height: H,
  };
}

const inside = (p, r) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

function rounded(g, r, c) {
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, c);
}

/** A padlock, `size` tall, about (cx, cy): the same in every language. */
function padlock(g, cx, cy, size) {
  g.save();
  g.translate(Math.round(cx), Math.round(cy));
  g.scale(size / 32, size / 32);
  g.beginPath();
  g.arc(0, -5, 7, Math.PI, Math.PI * 2);
  g.lineTo(7, 0);
  g.moveTo(-7, -5);
  g.lineTo(-7, 0);
  g.lineWidth = 3;
  g.strokeStyle = g.fillStyle = '#918770';
  g.stroke();
  g.fillRect(-11, -2, 22, 16);
  g.fillStyle = '#1b1914';
  g.fillRect(-2, 2, 4, 7);
  g.restore();
}

export class AlbumView extends Album {
  constructor(...args) {
    super(...args);
    this.lay = null; // albumLayout's, as the page last worked it out (main.js, look)
    this.case = null; // { key, from, canvas }: the chassis as last put together
    this.plain = null; // { from, art }: the album panel's picture made ready for it
    this.back = null; // { key, city, image }: the night city behind
    this.cuts = new Map(); // name|w|h → an entry's picture cut to a cell
    this.leaving = false; // closed by its box: the city stays behind until the menu is back in front of it
  }

  start() {
    super.start();
    this.leaving = false;
  }

  shut() {
    super.shut();
    this.leaving = false;
  }

  input(inp) {
    const picked = super.input(inp);
    if (picked) this.leaving = this.pick?.cancel === 1;
    if (picked && this.pick?.cancel === 0) this.onPick?.(this.pick.number);
    return picked;
  }

  /**
   * The page's pictures, all asked for at once and each shown as it arrives, where the original read one a frame
   * from the disc: here they come over the network, and a slow one is not to hold the eight after it. The page
   * whole, the pages either side are asked for, so a turn finds its pictures in.
   */
  load() {
    let left = 0;
    for (let k = 0; k < 9; k++) {
      const name = this.entry(this.page, k);
      if (!name || !this.unlocked.has((this.page - 1) * 9 + k)) continue;
      if (this.ready(name)) this.loaded[k] = true;
      else left++;
    }
    if (left) return;
    this.loading = 9;
    for (const page of [this.page + 1, this.page - 1]) this.ask(page);
  }

  /** Starts a page's seen pictures loading, without waiting for them. */
  ask(page) {
    for (let k = 0; k < 9; k++) {
      const name = this.entry(page, k) ?? (this.pages.length ? null : ALBUM_PICTURES[(page - 1) * 9 + k]);
      if (name && page >= 1 && this.unlocked.has((page - 1) * 9 + k)) this.ready(name);
    }
  }

  /**
   * Whether the city is still to be drawn though the album has gone: the script that closed it waits two seconds
   * on a black screen before the menu comes back with the same city, and the black between two views of one
   * city read as a fault. It stays until the menu is whole, or the game is somewhere else.
   */
  lingers(game) {
    if (!this.leaving) return false;
    const stem = String(game.program?.ins[game.pc]?.stem ?? game.program?.stem ?? '').toLowerCase();
    if (game.startPanel.state === 1 || (stem !== 'talbum' && stem !== 'start')) this.leaving = false;
    return this.leaving;
  }

  /** The city alone: what `lingers` asks for. */
  paintBehind(renderer, L) {
    if (!L) return;
    const g = renderer.out;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(this.behind(renderer, L), 0, 0);
    g.restore();
  }

  /** The album's own hit test, on the window: `p` in the page's pixels. */
  at(p) {
    const L = this.lay;
    const none = { sw: -1, thumb: -1 };
    if (!L || !p) return none;
    if (inside(p, L.close)) return { sw: CLOSE, thumb: -1 };
    if (inside(p, L.nextHit)) return { sw: NEXT, thumb: -1 };
    if (inside(p, L.prevHit)) return { sw: PREV, thumb: -1 };
    return { sw: -1, thumb: L.cells.findIndex((r) => inside(p, r)) };
  }

  /** Whether a click at `p` would do something: for the pointer's shape. */
  over(p) {
    if (!this.shown() || this.state !== 1 || !p) return false;
    const { sw, thumb } = this.at(p);
    if (sw === CLOSE) return true;
    if (sw === NEXT) return this.page < this.pages.length;
    if (sw === PREV) return this.page > 1;
    return thumb >= 0 && this.loaded[thumb];
  }

  /** An entry's picture cut to a cell `w` × `h` of the display's pixels, or null until the picture is here. */
  cut(renderer, name, w, h) {
    const img = renderer.pic('event', name);
    if (!img) return null;
    const key = `${name}|${w}|${h}`;
    const had = this.cuts.get(key);
    if (had?.from === img) return had.canvas;
    if (this.cuts.size > 40) this.cuts.clear(); // a few pages' worth: a window being resized makes many sizes
    const canvas = renderer.offscreen(w, h);
    const g = canvas.getContext('2d');
    const c = cropOf(img.width, img.height, w / h, 0.5, anchorOf(name, img.width, img.height, w / h));
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, w, h);
    this.cuts.set(key, { from: img, canvas });
    return canvas;
  }

  /** The chassis for the layout, lettered in the language. */
  chassis(renderer, L) {
    const albm = renderer.pic('imgfrm', 'albm01');
    if (!albm) return null;
    const lang = renderer.lang;
    const q = renderer.q;
    if (this.plain?.from !== albm) this.plain = { from: albm, art: makeChassis(albm, lang, '').plain };
    const key = [L.x, L.y, L.w, L.h, L.short, q, lang].join('|');
    if (this.case?.key === key && this.case.from === albm) return this.case.canvas;
    const plain = this.plain.art;
    // the foot's housing is the chassis's own piece; on a phone the foot is a bare edge and the housing is up in the top band
    const canvas = makePhoneChassis(plain, L.short ? { ...L, housing: { x: L.x + L.w } } : L, q, lang, wordsOf(lang).albumPlate);
    if (L.short) {
      const g = canvas.getContext('2d');
      g.setTransform(q, 0, 0, q, -L.x * q, -L.y * q);
      g.imageSmoothingQuality = 'high';
      const b = L.housing;
      paint(g, plain, HOUSING.x, HOUSING.y, HOUSING.w, HOUSING.h, b.x, b.y, b.w, b.h);
    }
    this.case = { key, from: albm, canvas };
    return canvas;
  }

  /** The city at night, darkened: what the album stands in front of. */
  behind(renderer, L) {
    const city = renderer.pic('event', CITY);
    const { canvas } = renderer;
    const key = [canvas.width, canvas.height, L.width, L.height].join('|');
    if (this.back?.key !== key || this.back.city !== city) {
      const image = renderer.offscreen(canvas.width, canvas.height);
      const g = image.getContext('2d');
      g.scale(image.width / L.width, image.height / L.height);
      skyline(g, city, { width: L.width, height: L.height, tall: L.width < L.height * 1.05 });
      g.fillStyle = 'rgba(2,4,14,0.66)';
      g.fillRect(0, 0, L.width, L.height);
      this.back = { key, city, image };
    }
    return this.back.image;
  }

  /** The close box, as the album's own (`alb1rt`): a cross on the plate's cream, sunk while it is under the pointer. */
  closeBox(g, box) {
    const s = this.switches[CLOSE];
    const down = s.lit || s.highlighted;
    const size = 32;
    const x = Math.round(box.x + (box.w - size) / 2);
    const y = Math.round(box.y + (box.h - size) / 2);
    g.fillStyle = PLATE.light;
    g.fillRect(x, y, size, size);
    g.fillStyle = PLATE.edge;
    const t = down ? 4 : 2;
    g.fillRect(x + 2, y + 3, t, size - 6);
    g.fillRect(x + 2, y + size - 3 - t, size - 6, t);
    g.fillRect(x + 2, y + 3, size - 6, 1);
    const k = down ? 2 : 0;
    g.strokeStyle = 'rgb(115,113,102)';
    g.lineWidth = 3;
    g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x + 10 + k, y + 9 + k);
    g.lineTo(x + 23 + k, y + 22 + k);
    g.moveTo(x + 23 + k, y + 9 + k);
    g.lineTo(x + 10 + k, y + 22 + k);
    g.stroke();
  }

  /** Draws the album on the window: `y` is its slide, the album's own -600 (out, above) to 0 (in). */
  paint(renderer, L, y) {
    if (!L) return;
    const g = renderer.out;
    const q = renderer.q;
    const far = Math.min(1, Math.abs(y - this.to) / 600); // how much of its slide is still to go
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = this.leaving ? 1 : 1 - far; // it comes with the album, and stays as the album goes
    g.drawImage(this.behind(renderer, L), 0, 0);
    g.globalAlpha = 1;
    g.setTransform(q, 0, 0, q, 0, Math.round((y - this.to) / 600 * (L.y + L.h) * q));
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const chassis = this.chassis(renderer, L);
    if (chassis) g.drawImage(chassis, L.x, L.y, chassis.width / q, chassis.height / q);
    const open = this.state === 1;
    const pressed = !!this.press && !this.press.done;

    // the nine cells
    const tw = Math.round(L.cells[0].w * q);
    const th = Math.round(L.cells[0].h * q);
    const corner = Math.max(3, Math.round(L.cells[0].h * 0.035));
    L.cells.forEach((r, k) => {
      const number = (this.page - 1) * 9 + k;
      const name = this.entry(this.page, k);
      const seen = this.page > 0 && !!name && this.unlocked.has(number);
      const pic = this.loaded[k] ? this.cut(renderer, name, tw, th) : null;
      const lit = open && this.thumb === k;
      g.save();
      rounded(g, r, corner);
      g.clip();
      g.fillStyle = seen ? '#0c0c09' : '#1b1914';
      g.fillRect(r.x, r.y, r.w, r.h);
      if (pic) g.drawImage(pic, r.x, r.y, r.w, r.h);
      else if (!seen && this.page > 0) {
        const size = Math.max(18, Math.min(52, r.h * 0.3));
        padlock(g, r.x + r.w / 2, r.y + r.h * 0.43, size);
        g.font = `700 ${Math.max(11, Math.round(size * 0.5))}px ${FACE}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#6f6855';
        g.fillText(String(number + 1).padStart(2, '0'), r.x + r.w / 2, r.y + r.h * 0.43 + size * 0.95);
      }
      if (lit && pic && pressed && this.press.sw < 0) {
        g.fillStyle = 'rgba(255,196,96,0.28)';
        g.fillRect(r.x, r.y, r.w, r.h);
      }
      g.restore();
      g.save();
      rounded(g, { x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, corner);
      if (lit) {
        g.strokeStyle = pic ? GOLD : '#b6af99';
        g.lineWidth = pic ? 3 : 2;
        if (pic) {
          g.shadowColor = '#ff8600';
          g.shadowBlur = 9;
        }
      } else {
        g.strokeStyle = seen ? '#6b5a35' : '#3d382c';
        g.lineWidth = 1;
      }
      g.stroke();
      g.restore();
    });

    // the two page switches, greyed where there is no page that way
    for (const [i, box, can] of [[PREV, L.prev, this.page > 1], [NEXT, L.next, this.page < this.pages.length]]) {
      const p = renderer.held(this.switches[i], renderer.pic('imgfrm', this.switches[i].picture()));
      if (p) paint(g, p, box.x, box.y, widthOf(p) * L.fb, heightOf(p) * L.fb);
      if (!can && this.page > 0) {
        g.fillStyle = 'rgba(96,104,90,0.6)';
        g.fillRect(box.x + box.w * 0.1, box.y + box.h * 0.16, box.w * 0.8, box.h * 0.62);
      }
    }
    // the page: two cells of the digit strip, a leading zero dark, once the slide is over
    const strip = renderer.pic('imgfrm', 'alb1sj1');
    if (strip && (open || (this.state === 2 && (!this.motion || this.motion.finished)))) {
      const tens = Math.trunc(this.page / 10) % 10;
      const [a, b] = L.digits;
      if (tens) paint(g, strip, 24 * tens, 0, 24, 32, a.x, a.y, a.w, a.h);
      else {
        g.fillStyle = '#000';
        g.fillRect(a.x, a.y, a.w, a.h);
      }
      paint(g, strip, 24 * (this.page % 10), 0, 24, 32, b.x, b.y, b.w, b.h);
    }
    this.closeBox(g, L.close);

    // how many have been seen: stamped in the foot's plain metal, or on a phone, where the band is all rails, on a
    // tag of the plate's cream
    const c = L.count;
    const text = `${this.unlocked.size} / ${TOTAL}`;
    g.textBaseline = 'middle';
    if (L.short) {
      g.font = `700 15px ${FACE}`;
      const w = Math.ceil(g.measureText(text).width) + 16;
      if (w <= c.w) {
        const tag = { x: Math.round(c.x + (c.w - w) / 2), y: Math.round(c.y + (c.h - 24) / 2), w, h: 24 };
        rounded(g, tag, 3);
        g.fillStyle = PLATE.light;
        g.fill();
        g.fillStyle = PLATE.edge;
        g.fillRect(tag.x + 3, tag.y + tag.h - 2, tag.w - 6, 1);
        g.textAlign = 'center';
        g.fillStyle = PLATE.ink;
        g.fillText(text, tag.x + tag.w / 2, tag.y + tag.h / 2 + 1);
      }
    } else if (c.w > 60) {
      g.font = `700 ${Math.round(Math.min(26, 15 + c.h * 0.1))}px ${FACE}`;
      g.textAlign = 'left';
      g.fillStyle = 'rgba(255,255,240,0.55)';
      g.fillText(text, c.x, c.y + c.h / 2 + 2, c.w);
      g.fillStyle = PLATE.ink;
      g.fillText(text, c.x, c.y + c.h / 2 + 1, c.w);
    }
    g.restore();
  }
}
