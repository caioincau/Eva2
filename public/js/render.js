// Draws a frame of the game, the whole frame every time, back to front in the original's order
// (docs/engine-spec.md, Drawing): the background and the anime layers, the start and system panels, the text
// window, the choice box, the photo windows, the portraits, the album and the command bar. It only reads the
// game's state.
//
// The canvas is the window, in the display's own pixels. The frame's parts each have a place and a size on it
// (layout.js, `arrange`): the picture as large as the window allows, the interface at its own, smaller size. A part
// is drawn in the game's 800 × 600 on a second canvas, the scratch, with a whole number of pixels to each of the
// game's, and that is laid on the window at the part's place (`begin`, `flush`). A whole number keeps what is drawn
// in pieces (the choice box, the highlight bars) without seams between them. Where the interface's size is itself a
// whole number of the display's pixels, as layout.js chooses it wherever the screen has room, its art goes down
// pixel for pixel and its letters are drawn at the display's sharpness.
import { CITY, MENU_SCENES } from './main-menu.js';
import { anchorOf, cropOf } from './album-view.js';
import { clearOutside } from './panel-art.js';
import { SYSTEM_CLOSE } from './layout.js';
import { flow, reflows } from './reflow.js';
import { AMBER, ROWS } from './core/text-window.js';
import { marksOf } from './core/select.js';
import { heightOf, paint, scaleOf, sized as scaledAs, widthOf } from './picture-size.js';

const AREA_H = 436;
const MAX_SCALE = 4; // the scratch's pixels to one of the game's, at most: the rest of the way it is enlarged
const PICTURE_SCALE = 2; // the same for the picture, which has no letters; an upscaled one has twice its 800 × 436 (picture-size.js)
const BUDGET = 3840 * 2400; // the canvas's pixels, at most (a 4K display's own, and more); a larger display's are shared out:
// at a 5K display's 14.7 million a laptop's graphics drew 40 frames a second where it draws 60 at these
const TEXT_FONT = 24; // px: the original asks for a 25 px cell (internal leading included) at 15 px average width
const BOX_COLS = [222, 16, 34];
const BOX_ROWS = [40, 16, 40];
const FAMILY = '"Helvetica Neue", Helvetica, Arial, "Segoe UI", "Noto Sans", "DejaVu Sans", '
  + '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif';
// Japanese faces first for Japanese, so its punctuation (…, 、, ！) comes from a Japanese font, not a Latin one
const JAPANESE_FAMILY = '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic UI", "Yu Gothic", Meiryo, '
  + '"Noto Sans CJK JP", "Noto Sans JP", "Source Han Sans JP", sans-serif';
// The Font setting's other faces, each from what the computer already has: nothing is downloaded.
const FAMILIES = {
  sans: [FAMILY, JAPANESE_FAMILY],
  serif: ['"Times New Roman", Times, Georgia, "Liberation Serif", "Noto Serif", "DejaVu Serif", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif',
    '"Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", "Noto Serif CJK JP", "Noto Serif JP", serif'],
  rounded: ['"Arial Rounded MT Bold", "Varela Round", Nunito, Quicksand, ui-rounded, "Hiragino Maru Gothic ProN", "Segoe UI", "Noto Sans", sans-serif',
    '"Hiragino Maru Gothic ProN", "Tsukushi B Round Gothic", "Kosugi Maru", ui-rounded, "Yu Gothic", Meiryo, sans-serif'],
};

const familyOf = (lang, font = 'sans') => (FAMILIES[font] || FAMILIES.sans)[lang === 'ja' ? 1 : 0];
const TEXT_W = 618; // the width the original gives a line: one wider than this in the face set is drawn narrower
// The original starts its letters at the very corner of the window's brown ground (33 to 641 across and 17 to 137
// down the window's picture), a pixel outside it at the left. Here they keep clear of the ground's edges: the lines
// are drawn a little smaller, all alike, so that the widest still ends as far from the right edge as it starts from
// the left one, and four rows still fit.
const GROUND = { x: 33, y: 17, w: 608 };
const TEXT_PAD = { x: 14, y: 7 };
const TEXT_FIT = (GROUND.w - 2 * TEXT_PAD.x) / TEXT_W;
// The choice box's letters are the text window's: its face at the size it comes out there, its amber, and Japanese
// widened the same. The original lettered its choices olive with a yellow edge in a heavy face
// (docs/engine-spec.md, Choices, Look); in the faces here that was a lighter yellow with a shadow, smaller than the
// window's, and the two windows, up together, did not match.
const ITEM_FONT = TEXT_FONT * TEXT_FIT;
const GREEN = [0, 255, 0]; // the colour a layer of light in mode 7 leaves out, with black
const ITEM_TOP = 30; // an item's letters from the top of the box: their middle on the highlight's
// A choice's marks are the first game's (its picture `select1`): a solid orange triangle at each end of the row,
// pointing at it. The first game's outline round the row is left out. This game's own highlight, a magenta arrow
// and outline that fade in a loop (frmslcc1 through frmslcm1 to 5), is not drawn.
const MARK = 'rgb(255, 168, 0)';
const JA_CHAR_PX = 30;
// The lines there is room for where they are drawn straight on the picture (the wide layout): the window's four
// and two above them, so that a line of five or six when wrapped again is shown whole (textRows).
const BARE_ROWS = 6;
// The dark edge of a line drawn straight on the picture (the wide layout), in the letters' own pixels: a black
// outline this wide, half of it outside the letter, and a soft shadow round that.
const BARE_EDGE = { width: 5, blur: 3 };

const switchArt = (switches) => switches.flatMap((s) => [...Object.values(s.pics), ...s.frames]);
const listed = (events, names) => [...events.map((n) => ['event', n]), ...[...new Set(names)].map((n) => ['imgfrm', n])];

/**
 * The art the main menu needs, and what its switches open at once: the album, and the Pause Panel on Settings or
 * on Start's question (its chassis is the album's, its dials the system panel's knob). The game starts on these.
 */
export function menuPictures(game) {
  return listed([CITY, ...MENU_SCENES], ['starbase', ...switchArt(game.startPanel.row.switches), ...switchArt(game.album.switches),
    'albm01', 'alb1msk', 'alb1sj1', 'albcrs1', 'albcrs1m', 'spanvirt']);
}

/** The text window and the choice box: a line shown from the menu has them (the album's, the system panel's questions). */
export function windowPictures() {
  return listed([], ['frmmes5', 'frmmes5m', 'frmmes5w', 'frmmes5v', 'frmslct', 'frmslcm']);
}

/** The system panel's art: the menu's Load opens it, and no line of a script names it. */
export function systemPictures(game) {
  const names = ['spanel', ...switchArt(game.systemPanel.row.switches), 'spanvilt', 'spanvirt', 'spantxlt', 'spantxrt'];
  for (let i = 0; i < 8; i++) names.push(`span${i}on`, `span${i}of`);
  return listed([], names);
}

/**
 * The menus' art the frame needs whatever the script does: the menu's, the text window's and the system panel's,
 * and a scene's (the portrait's frame, the photo window's and the command bar). Each part is in before a line that
 * could show it runs (main.js, artIn), and all of it is kept for good.
 */
export function uiPictures(game) {
  const scene = ['frmface0', 'frmfacem', 'frmfcb00', 'frmeve10', 'frmeve10m', ...game.bar.plates.map(([plate]) => plate), ...switchArt(game.bar.row.switches)];
  const seen = new Set();
  return [...menuPictures(game), ...windowPictures(), ...systemPictures(game), ...listed([], scene)].filter(([kind, name]) => {
    const key = `${kind}/${name}`;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * The pictures worked out once (masks, keys, thumbnails), least recently used first out past BAKED_BUDGET bytes.
 * Each is a canvas, or an object of canvases.
 */
const BAKED_BUDGET = 160 * 1024 * 1024;
class Baked {
  constructor() {
    this.map = new Map();
    this.bytes = 0;
  }

  static size(v) {
    if (!v) return 0;
    if ('width' in v && 'height' in v) return v.width * v.height * 4;
    return Object.values(v).reduce((a, x) => a + (x && typeof x === 'object' ? Baked.size(x) : 0), 0);
  }

  has(key) {
    return this.map.has(key);
  }

  get(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    this.map.delete(key); // to the back: the most recently used
    this.map.set(key, e);
    return e.value;
  }

  set(key, value) {
    const bytes = Baked.size(value);
    this.map.set(key, { value, bytes });
    this.bytes += bytes;
    for (const [k, e] of this.map) {
      if (this.bytes <= BAKED_BUDGET || k === key) break;
      this.map.delete(k);
      this.bytes -= e.bytes;
    }
  }
}

// An id per picture object, for the baked cache's keys: the English and Russian versions of a picture, or one
// fetched again after the cache dropped it, are different objects and bake apart. While a dropped source is fetched
// again, the last copy baked from it is drawn (`lastBaked`).
const ids = new WeakMap();
let nextId = 0;
const idOf = (o) => {
  if (!ids.has(o)) ids.set(o, ++nextId);
  return ids.get(o);
};

export class Renderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.out = canvas.getContext('2d'); // the window
    this.scratch = this.offscreen(800, 600);
    this.ctx = this.scratch.getContext('2d'); // what the frame's parts are drawn on, in the game's pixels
    this.assets = assets;
    this.baked = new Baked();
    this.lastBaked = new Map(); // picture, mask or key → the key of the copy last baked for it
    this.heldFor = new WeakMap(); // switch → the picture last drawn for it (`held`)
    this.q = 1; // the canvas's pixels to one of the page's (fit)
    this.open = null; // the part being drawn on the scratch: { part, rows, dy, k, exact }
    this.box = null; // the canvas's box as last told: its size on the page (w, h) and in the display's pixels (pw, ph)
    if (typeof ResizeObserver === 'function') {
      try {
        new ResizeObserver(([entry]) => {
          const px = entry.devicePixelContentBoxSize?.[0];
          this.box = px ? { w: canvas.clientWidth, h: canvas.clientHeight, pw: px.inlineSize, ph: px.blockSize } : null;
        }).observe(canvas, { box: 'device-pixel-content-box' });
      } catch { /* a browser without that box: the arithmetic serves */ }
    }
    // the scene as last shown and the one a fade starts from, each with as many pixels as the scratch had (`draw`)
    this.sceneCopy = this.offscreen(800, AREA_H);
    this.old = this.offscreen(800, AREA_H);
    this.fade = null; // the fade the snapshot was taken for
    this.cleared = null; // the stage last drawn and how many times it had been reset (`draw`)
    this.measurer = this.offscreen(4, 4).getContext('2d');
    this.font = 'sans';
    this.setLang('en');
  }

  /** The language the text is in: its fonts, and its glyphs where a character is shared (ja picks Japanese ones). */
  setLang(lang) {
    this.lang = lang;
    this.family = familyOf(lang, this.font);
    for (const c of [this.ctx, this.measurer]) {
      c.canvas.lang = lang;
      if ('lang' in c) c.lang = lang;
    }
    // Japanese is laid out on the window's columns, and the original drew a two-column character 30 px wide (a
    // 15 px average width: docs/engine-spec.md, Text Window, Pixels): its letters are widened to that, as the
    // original's were, so a full line fills the window as it did. The other languages keep their own widths.
    this.measurer.font = `${TEXT_FONT}px ${this.family}`;
    this.textScale = lang === 'ja' ? JA_CHAR_PX / this.measurer.measureText('あ').width : 1;
    this.measurer.font = `${ITEM_FONT}px ${this.family}`;
  }

  /** The Font setting: 'sans', 'serif' or 'rounded'. */
  setFont(font) {
    this.font = font;
    this.setLang(this.lang);
  }

  offscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /**
   * Sizes the canvas to the window, in the display's own pixels (as many as BUDGET allows), and gives how many of
   * them there are to one of the page's: what layout.js chooses the interface's size by. Cheap when nothing changed.
   */
  fit() {
    const w = this.canvas.clientWidth; // 0 while the game isn't on the page
    const h = this.canvas.clientHeight;
    if (!w || !h) return this.q;
    const dpr = window.devicePixelRatio || 1;
    const q = Math.min(dpr, Math.sqrt(BUDGET / (w * h)));
    // the display's own pixels under the canvas where the browser tells them (a page zoomed, or a display at 125 %,
    // has a box that is no whole number of them by the arithmetic); else the nearest
    const own = q === dpr && this.box && this.box.w === w && this.box.h === h;
    const cw = own ? this.box.pw : Math.round(w * q);
    const ch = own ? this.box.ph : Math.round(h * q);
    if (cw !== this.canvas.width || ch !== this.canvas.height) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    // What is drawn is placed by the pixels the canvas has. Where the browser's own count of them is not the ratio
    // it gives (a phone emulated in the developer tools on a display of another ratio: 3 said, 2 there), going by
    // the ratio drew every part half as large again and off the window's edge.
    const had = cw / w;
    this.q = own && Math.abs(had - q) > 0.01 * q ? had : q;
    return this.q;
  }

  /** The window, black, before a frame's parts go on it. */
  clear() {
    this.open = null;
    const out = this.out;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalAlpha = 1;
    out.globalCompositeOperation = 'source-over';
    out.fillStyle = '#000';
    out.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * What is drawn on `this.ctx` from here on is the part `part` ({ x, y, s }, layout.js): placed in the game's
   * pixels, `rows` of them tall, and laid on the window `dy` of the page's pixels from the part's place (a panel's
   * slide). Parts that follow one another at the same place share a scratch. `crisp`: art and letters, shown pixel
   * for pixel where the part's size is a whole number of the display's pixels; a picture is smoothed either way.
   */
  begin(part, { rows = 600, dy = 0, crisp = true } = {}) {
    const o = this.open;
    if (o && o.part === part && o.rows === rows && o.dy === dy && o.crisp === crisp) return;
    this.flush();
    const size = part.s * this.q;
    const k = Math.max(1, Math.min(crisp ? MAX_SCALE : PICTURE_SCALE, Math.ceil(size - 0.02)));
    const exact = crisp && Math.abs(size - k) < 0.02;
    if (this.scratch.width < 800 * k || this.scratch.height < 600 * k) {
      this.scratch.width = 800 * k;
      this.scratch.height = 600 * k;
      this.setLang(this.lang); // a canvas resized forgets its text settings
    }
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    // a row more than the part has: smoothed on its way to the window, the part's last row takes a share of the
    // row under it, which else held what the part before had drawn there (the command bar, under a scene's foot),
    // one frame behind
    g.clearRect(0, 0, 800 * k, (rows + 1) * k);
    g.setTransform(k, 0, 0, k, 0, 0);
    // the interface's art goes on the scratch pixel for pixel, and is smoothed only on its way to the window, if at all
    g.imageSmoothingEnabled = !crisp;
    this.open = { part, rows, dy, crisp, k, exact };
  }

  /** Lays the part drawn so far on the window. */
  flush() {
    const o = this.open;
    if (!o) return;
    this.open = null;
    const { part, rows, k } = o;
    const out = this.out;
    const size = part.s * this.q;
    const x = part.x * this.q;
    const y = (part.y + o.dy) * this.q;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalAlpha = 1;
    out.globalCompositeOperation = 'source-over';
    if (o.exact) {
      out.imageSmoothingEnabled = false;
      out.drawImage(this.scratch, 0, 0, 800 * k, rows * k, Math.round(x), Math.round(y), 800 * k, rows * k);
    } else {
      out.imageSmoothingEnabled = true;
      // enlarged further (a display finer than MAX_SCALE), the better filter; brought down a little, the plain one will do
      out.imageSmoothingQuality = size > k ? 'high' : 'low';
      out.drawImage(this.scratch, 0, 0, 800 * k, rows * k, x, y, 800 * size, rows * size);
    }
  }

  /**
   * Draws straight on the window, at the open part's place and size, what must blend with all that lies under it
   * (a portrait's frame of light): a part's scratch is clear where the part has drawn nothing, and has nothing
   * under it to blend with. What the part has drawn so far goes on the window first.
   */
  onWindow(draw) {
    const o = this.open;
    if (!o) return;
    this.flush();
    const out = this.out;
    const size = o.part.s * this.q;
    const x = o.part.x * this.q;
    const y = (o.part.y + o.dy) * this.q;
    const scratch = this.ctx;
    out.save();
    if (o.exact) out.setTransform(o.k, 0, 0, o.k, Math.round(x), Math.round(y));
    else out.setTransform(size, 0, 0, size, x, y);
    out.imageSmoothingEnabled = !o.exact;
    this.ctx = out;
    try {
      draw();
    } finally {
      this.ctx = scratch;
      out.restore();
    }
    this.begin(o.part, o);
  }

  /** Darkens the window as it stands: the game round a panel smaller than it. */
  dim(alpha) {
    this.flush();
    if (!(alpha > 0)) return;
    const out = this.out;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalAlpha = 1;
    out.globalCompositeOperation = 'source-over';
    out.fillStyle = `rgba(0,0,0,${Math.min(1, alpha).toFixed(3)})`;
    out.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** A choice's width in pixels at the item font, for the box's size. */
  measureItem = (text) => this.measurer.measureText(text).width * this.textScale;

  pic(kind, name) {
    return name ? this.assets.picture(kind, name) : null;
  }

  /**
   * A switch's picture, or while that one is not in hand the one last drawn for it: a frame of a lift that has yet
   * to arrive (the other language's, just asked for) leaves the frame before it up, not the panel's own drawing of
   * the switch underneath.
   */
  held(sw, picture) {
    if (picture) this.heldFor.set(sw, picture);
    const last = picture || this.heldFor.get(sw);
    return last?.width ? last : null; // not one the cache has dropped and closed since (assets.js, trim)
  }

  // ---- masks and keys, worked out once per picture ----

  /**
   * A picture through its mask (docs/engine-spec.md, Masks): black opaque, white clear, greys between. A grey mask
   * becomes the picture's alpha; a coloured one needs two draws, multiply by the mask then add the picture's share.
   */
  masked(kind, name, mask) {
    const img = this.pic(kind, name); // asked for each draw: the files stay in use while their baked copy is drawn
    const m = this.pic(kind, mask);
    const slot = `${kind}|${name}|${mask}`;
    if (!img || !m) return this.lastOf(slot);
    const key = `${kind}|${idOf(img)}|${idOf(m)}`;
    this.lastBaked.set(slot, key);
    if (this.baked.has(key)) return this.baked.get(key);
    const w = img.width;
    const h = img.height;
    const scale = scaleOf(img); // an upscaled picture bakes at its own size, and its mask with it
    const [pix, mpix] = [img, m].map((b) => {
      const c = this.offscreen(w, h).getContext('2d', { willReadFrequently: true });
      c.drawImage(b, 0, 0, w, h); // a mask that came at another size than its picture is brought to the picture's
      return c.getImageData(0, 0, w, h);
    });
    const p = pix.data;
    const q = mpix.data;
    // Grey within 2: a browser that guards against fingerprinting (Brave, Safari's private windows, Firefox) reads
    // a canvas back with its channels a unit or so apart. Every mask the game has is either exactly grey or has
    // channels 8 or more apart, so none changes side; the choice box, which draws only a grey one, keeps its frame.
    let grey = true;
    for (let i = 0; i < q.length && grey; i += 4) if (Math.max(q[i], q[i + 1], q[i + 2]) - Math.min(q[i], q[i + 1], q[i + 2]) > 2) grey = false;
    let out;
    if (grey) {
      for (let i = 0; i < p.length; i += 4) p[i + 3] = 255 - q[i];
      out = { grey: true, canvas: this.fromData(pix, scale) };
    } else {
      for (let i = 0; i < p.length; i += 4) {
        for (let c = 0; c < 3; c++) p[i + c] = Math.trunc((p[i + c] * (255 - q[i + c])) / 255);
        q[i + 3] = 255;
      }
      out = { grey: false, share: this.fromData(pix, scale), mask: this.fromData(mpix, scale) };
    }
    this.baked.set(key, out);
    return out;
  }

  /**
   * A thumbnail as the original's album has them (the flowchart's now; the album draws its own, album-view.js):
   * the picture brought to 220 × 118 with no smoothing, as the original does (GDI, likely StretchBlt), through
   * `alb1msk` as a grey mask.
   */
  thumbnail(name) {
    const img = this.pic('event', name);
    const m = this.pic('imgfrm', 'alb1msk');
    const slot = `thumb|${name}`;
    if (!img || !m) return this.lastOf(slot);
    const key = `thumb|${idOf(img)}|${idOf(m)}`;
    this.lastBaked.set(slot, key);
    if (this.baked.has(key)) return this.baked.get(key);
    const c = this.offscreen(220, 118).getContext('2d', { willReadFrequently: true });
    c.imageSmoothingEnabled = false;
    // a picture of another shape is cut to it, not squeezed, from where the album cuts it
    const cut = cropOf(img.width, img.height, 220 / 118, 0.5, anchorOf(name, img.width, img.height, 220 / 118));
    c.drawImage(img, cut.x, cut.y, cut.w, cut.h, 0, 0, 220, 118);
    const d = c.getImageData(0, 0, 220, 118);
    const mc = this.offscreen(220, 118).getContext('2d', { willReadFrequently: true });
    mc.drawImage(m, 0, 0, 220, 118); // at its size in the game, whatever size it came
    const q = mc.getImageData(0, 0, 220, 118).data;
    for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = 255 - q[i];
    const out = this.fromData(d);
    this.baked.set(key, out);
    return out;
  }

  /**
   * A picture with one colour keyed out: a switch's (magenta on the start panel, black on the system panel), and a
   * layer of light's that leaves pure green out (`blit`).
   */
  keyed(name, rgb, kind = 'imgfrm') {
    const img = this.pic(kind, name);
    const slot = `key|${kind}|${name}|${rgb}`;
    if (!img) return this.lastOf(slot);
    const key = `key|${idOf(img)}|${rgb}`;
    this.lastBaked.set(slot, key);
    if (this.baked.has(key)) return this.baked.get(key);
    const c = this.offscreen(img.width, img.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height);
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i] === rgb[0] && d.data[i + 1] === rgb[1] && d.data[i + 2] === rgb[2]) d.data[i + 3] = 0;
    }
    const out = this.fromData(d, scaleOf(img));
    this.baked.set(key, out);
    return out;
  }

  /**
   * A plate with the black round it made clear: the command bar's in the wide layout, where they lie on the picture
   * and not on the band, and the panels', which lie on a window larger than they are.
   */
  edged(name) {
    const img = this.pic('imgfrm', name);
    const slot = `edge|${name}`;
    if (!img) return this.lastOf(slot);
    const key = `edge|${idOf(img)}`;
    this.lastBaked.set(slot, key);
    if (this.baked.has(key)) return this.baked.get(key);
    const c = this.offscreen(img.width, img.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height);
    clearOutside(d.data, img.width, img.height);
    const out = this.fromData(d, scaleOf(img));
    this.baked.set(key, out);
    return out;
  }

  /** The copy last baked for a picture whose source is being fetched again, if it is still kept. */
  lastOf(slot) {
    const key = this.lastBaked.get(slot);
    return key && this.baked.has(key) ? this.baked.get(key) : null;
  }

  /** Pixels as a canvas, with `scale` of them to one of the game's (picture-size.js). */
  fromData(data, scale = 1) {
    const c = this.offscreen(data.width, data.height);
    c.getContext('2d').putImageData(data, 0, 0);
    return scaledAs(c, scale);
  }

  /**
   * Join a panorama once at source resolution, across the columns `blend` of the view. Both ends then show the same
   * 800 pixels; with `fresh`, for a first lap, only the far end does and the near one is as it was drawn.
   */
  panorama(img, period, blend, fresh) {
    const key = `panorama|${idOf(img)}|${period}|${!!fresh}`;
    if (this.baked.has(key)) return this.baked.get(key);
    const f = scaleOf(img);
    const width = 800 * f;
    const offset = period * f;
    const c = this.offscreen(offset + width, img.height);
    const g = c.getContext('2d');
    g.drawImage(img, -offset, 0);
    const fade = g.createLinearGradient(blend[0] * f, 0, blend[1] * f, 0);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, 'transparent');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(0, 0, width, img.height);
    g.globalCompositeOperation = 'destination-over';
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(c, 0, 0, width, img.height, offset, 0, width, img.height);
    if (fresh) g.drawImage(img, 0, 0, width, img.height, 0, 0, width, img.height);
    this.baked.set(key, scaledAs(c, f));
    return c;
  }

  /** Draws a picture as a layer does: through its mask, or in light mode (which ignores the mask), or plain. */
  blit(kind, { name, mask, light }, sx, sy, sw, sh, dx, dy, source) {
    const g = this.ctx;
    if (light) {
      // light adds nothing where the picture is black; in the mode that leaves pure green out as well
      // (SetHikariMonoMode 7: docs/engine-spec.md), the picture is drawn with its green cleared
      const img = light.skipGreen ? this.keyed(name, GREEN, kind) : source || this.pic(kind, name);
      if (!img) return;
      g.save();
      g.globalCompositeOperation = light.op;
      g.globalAlpha = Math.max(0, Math.min(1, light.alpha));
      paint(g, img, sx, sy, sw, sh, dx, dy, sw, sh);
      g.restore();
      return;
    }
    if (mask) {
      const b = this.masked(kind, name, mask);
      if (!b) return;
      if (b.grey) paint(g, b.canvas, sx, sy, sw, sh, dx, dy, sw, sh);
      else {
        g.save();
        g.globalCompositeOperation = 'multiply';
        paint(g, b.mask, sx, sy, sw, sh, dx, dy, sw, sh);
        g.globalCompositeOperation = 'lighter';
        paint(g, b.share, sx, sy, sw, sh, dx, dy, sw, sh);
        g.restore();
      }
      return;
    }
    const img = source || this.pic(kind, name);
    if (img) paint(g, img, sx, sy, sw, sh, dx, dy, sw, sh);
  }

  /** The whole picture at (x, y). */
  put(kind, pic, x, y) {
    const img = this.pic(kind, pic.name);
    if (!img) return;
    this.blit(kind, pic, 0, 0, widthOf(img), heightOf(img), x, y);
  }

  // ---- the frame ----

  /**
   * The game as its last frame left it, or, given `between` (smooth.js), with what glides placed between its last
   * two frames. `view` (layout.js, `arrange`) says where each part goes on the window and how large. The window is
   * left with the last part still on the scratch, for the page's strip and Pause Panel to follow (`begin`), and for
   * the page to end the frame (`flush`).
   */
  draw(game, between, view, menus = between) {
    if (game.lang !== this.lang) this.setLang(game.lang);
    const panelY = (p, k) => (menus ? menus.panelY(p, k) : p.y);
    const event = (k) => {
      const d = game.stage.events[k + 2].drawn();
      return between ? between.event(d, k) : d;
    };
    // a panel is drawn at its own place and laid on the window as far from it as its slide has it
    const panel = (p, k) => this.begin(view.panel, { dy: (panelY(p, k) - p.to) * view.slide });
    // The system panel filled the original's screen, black round its plate. Smaller than the window here, it loses
    // that black (`edged`) and the game round it is darkened instead, as far as it is in.
    // (in full on a phone it has the window to itself, and what is behind it goes darker still)
    const shade = (p, k) => this.dim((view.full ? 0.8 : 0.6) * Math.max(0, 1 - Math.abs(panelY(p, k) - p.to) / 600));
    this.clear();
    this.begin(view.scene, { rows: view.scene.rows, crisp: false });
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, 800, view.scene.rows);
    // A load, a jump, the way back to the title or a new game clears the screen (`Stage.reset`; the game's own
    // load goes to black in `tsystem` first). A fade on the script's first line then starts from black, not from
    // the scene that was left: no frame need be drawn between the two for the copy below to have gone black.
    const { stage } = game;
    if (this.cleared?.stage !== stage || this.cleared.resets !== stage.resets) {
      this.cleared = { stage, resets: stage.resets };
      this.fade = null;
      this.sceneCopy.getContext('2d').clearRect(0, 0, this.sceneCopy.width, this.sceneCopy.height);
    }
    this.drawScene(stage, between);
    // the scene as shown, for a fade to start from: kept with the pixels the scratch has, so that a fade starts
    // from the scene as sharp as it was shown (an upscaled picture has more than the game's 800 × 436)
    const k = this.open.k;
    if (this.sceneCopy.width !== 800 * k) {
      this.sceneCopy.width = 800 * k;
      this.sceneCopy.height = AREA_H * k;
    }
    const copy = this.sceneCopy.getContext('2d');
    copy.clearRect(0, 0, 800 * k, AREA_H * k);
    copy.drawImage(this.scratch, 0, 0, 800 * k, AREA_H * k, 0, 0, 800 * k, AREA_H * k);
    // the album's city, kept on while its script hands back to the menu (album-view.js)
    if (!game.album.shown() && game.album.lingers?.(game)) {
      this.flush();
      game.album.paintBehind(this, view.album);
    }
    // the main menu: open, or still there behind the system panel that its Load switch brought
    const solid = game.startPanel.presence(game);
    if (solid > 0) {
      this.flush();
      game.startPanel.paint(this, view.start, panelY(game.startPanel, 0), solid);
    }
    if (game.systemPanel.state !== 0) {
      shade(game.systemPanel, 1);
      panel(game.systemPanel, 1);
      this.drawSystemPanel(game.systemPanel, game.systemPanel.to);
    }
    // An album entry's picture is shown alone: the hints the album's script prints under it are not drawn
    // (`quiet`), and a line of the entry's own is on the picture with no window, as the wide layout has a scene's
    const bare = view.onPicture || view.picture;
    const drawText = () => {
      if (game.text.state !== 1 || game.text.hidden || view.quiet) return;
      this.begin(view.hud);
      this.drawText(game.text, game.frames, view.text, bare, bare ? game.printsAhead() : '');
    };
    if (!bare) drawText();
    if (game.select.state === 1 || game.select.state === 2) {
      this.begin(view.select);
      this.drawSelect(game.select);
    }
    for (const d of [event(0), event(1)]) {
      if (!d) continue;
      this.begin(view.scene, { crisp: false }); // a photo window lies on the picture, at the picture's size
      this.drawEvent(d);
    }
    if (game.stage.faceDrawn.length) {
      this.begin(view.hud);
      this.drawFaces(game.stage);
    }
    // The original draws its text window before these three; it stands under the picture, clear of the photo windows.
    // Lines straight on the picture are on its last rows, where those windows do reach, so they go over all three
    if (bare) drawText();
    if (game.album.shown()) { // the port's own, on the window (album-view.js)
      this.flush();
      game.album.paint(this, view.album, panelY(game.album, 2));
    }
    if (game.bar.state === 1 || game.bar.state === 2) {
      this.begin(view.hud);
      this.drawBar(game.bar, view.onPicture);
    }
  }

  /** The background (or a fade toward it) and the layers' draw list. */
  drawScene(stage, between) {
    const g = this.ctx;
    const { bg } = stage;
    const fade = bg.fade;
    const w = between ? between.fadeWeight(bg) : fade ? fade.w : null; // the old scene's weight
    if (fade && fade !== this.fade) { // a new fade starts from the scene as last shown
      this.fade = fade;
      this.old.width = this.sceneCopy.width; // sized anew, and so cleared
      this.old.height = this.sceneCopy.height;
      this.old.getContext('2d').drawImage(this.sceneCopy, 0, 0);
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, 800, AREA_H);
    g.clip();
    const pic = this.pic('event', bg.name);
    if (w !== null) {
      g.drawImage(this.old, 0, 0, 800, AREA_H);
      if (pic) {
        g.globalAlpha = 1 - w;
        paint(g, pic, 0, 0);
        g.globalAlpha = 1;
      }
    } else if (pic) paint(g, pic, 0, 0);
    g.restore();
    for (const d of stage.drawn) {
      const source = this.pic('event', d.name);
      if (!source) continue;
      const img = between && d.loop?.blend
        ? this.panorama(source, Math.abs(d.loop.by[0]), d.loop.blend, d.loop.fresh)
        : source;
      g.save();
      if (d.clip) {
        g.beginPath();
        g.rect(d.clip[0], d.clip[1], d.clip[2] - d.clip[0], d.clip[3] - d.clip[1]);
        g.clip();
      }
      const [cx1, cy1, cx2, cy2] = d.crop || [0, 0, widthOf(img), heightOf(img)];
      const sw = Math.min(cx2, widthOf(img)) - cx1;
      const sh = Math.min(cy2, heightOf(img)) - cy1;
      const [x, y] = between ? between.layer(d) : [d.x, d.y];
      // Bound the camera after interpolation. Foreground sprites must still be able to leave the view.
      let top = y;
      if (d.layer === 0 && /^(c013|c171)$/i.test(d.name)) {
        top = Math.min(0, Math.max(AREA_H - sh, y));
      } else if (d.layer === 0 && d.name.toLowerCase() === 'mw002') {
        // The train has no spare rows. Give its ±3 px shake a fixed, centred overscan.
        const zoom = (AREA_H + 6) / AREA_H;
        g.translate(400 * (1 - zoom), y - 3);
        g.scale(zoom, zoom);
        top = 0;
      }
      if (sw > 0 && sh > 0) this.blit('event', d, cx1, cy1, sw, sh, x + cx1, top + cy1, img);
      const old = between ? between.oldLap(d) : 0;
      if (old > 0) { // the lap before, still going the way it went
        g.globalAlpha = old;
        paint(g, img, x + d.loop.by[0], y + d.loop.by[1]);
      }
      g.restore();
    }
  }

  /**
   * What each of the text window's rows shows: the game's own rows, or for all but Japanese those rows wrapped
   * again for the width their letters have (reflow.js). `g` has the text's font set.
   *
   * The original's window holds four rows, and a fifth sends the first off its top: "Shinji: The population has
   * been" was gone by the time his line ended, and so was his name. Wrapped again, those five rows are four lines.
   * So for the languages wrapped again, the rows gone off the top since the window was cleared (`text.gone`)
   * are wrapped with those still on it, and the window shows the last four lines of that: all of a line that fits
   * it, and of a longer one as much as it holds, a line going off the top as a fifth begins. `most`: the lines
   * there is room for, more than the window's four where they are drawn on the picture with no window (BARE_ROWS).
   */
  textRows(text, g, most = ROWS) {
    const rowOf = (cells) => ({ text: (cells || []).map((c) => c.text).join(''), wrap: !!cells?.[0]?.wrap });
    const rows = text.lines.map(rowOf);
    const plain = () => rows.map((row) => row.text);
    if (!reflows(text.lang)) return plain();
    const gone = (text.gone || []).map(rowOf);
    // the rest of the word being typed, so that it is wrapped as the whole word it will be
    let ahead = '';
    if (!text.newlinePending) {
      for (const c of text.pending) {
        if (c.kind === 'none') continue;
        if (c.kind !== 'ch') break;
        const space = c.text.indexOf(' ');
        ahead += space < 0 ? c.text : c.text.slice(0, space);
        if (space >= 0) break;
      }
    }
    const key = `${g.font}|${text.lang}|${most}|${ahead}|${[...gone, ...rows].map((row) => (row.wrap ? '\t' : '') + row.text).join('\n')}`;
    if (this.flowed?.key !== key) {
      const fits = (line) => g.measureText(line).width * this.textScale <= TEXT_W;
      // `all`: every line since the window was cleared, of which `lines`, the window's, are the last
      if (gone.length) {
        const all = flow([...gone, ...rows], ahead, text.lang, fits, Infinity);
        this.flowed = { key, lines: all.slice(-most), all };
      } else {
        const lines = flow(rows, ahead, text.lang, fits, ROWS) || plain();
        this.flowed = { key, lines, all: lines };
      }
    }
    return this.flowed.lines;
  }

  /**
   * The rows as they will be when the text being typed is all there, and after it `ahead`, what the script is
   * about to print on the same window (a line printed in parts, a pause between them): each of `shown`'s (textRows)
   * with the rest of its line, and the rows still to come. The wide layout places a line by them, so it does not
   * move as it is typed, nor when its next part comes. `shown` itself where that cannot be told: the window is
   * about to scroll (in Japanese, which is not wrapped again), or the lines would join otherwise than they do now.
   * Of a line longer than there is room for (`most` lines) wrapped again, the rows are those `shown`'s lines will be
   * part of: it fills the room from the top and then moves up a line at a time, each line where it will be across.
   */
  wholeRows(text, g, shown, ahead = '', most = ROWS) {
    const flows = reflows(text.lang);
    const cells = text.settled(ahead, flows); // wrapped again: every row since the clear (textRows)
    if (!cells) return shown;
    const rows = cells.map((line) => ({ text: (line || []).map((c) => c.text).join(''), wrap: !!line?.[0]?.wrap }));
    let lines = rows.map((row) => row.text);
    let typed = shown; // every line typed so far, of which `shown` are the last
    if (flows) {
      const fitting = rows.length > ROWS ? Infinity : ROWS;
      const key = `${g.font}|${text.lang}|${rows.map((row) => (row.wrap ? '\t' : '') + row.text).join('\n')}`;
      if (this.settled?.key !== key) {
        const fits = (line) => g.measureText(line).width * this.textScale <= TEXT_W;
        this.settled = { key, lines: flow(rows, '', text.lang, fits, fitting) || lines };
      }
      lines = this.settled.lines;
      typed = this.flowed?.lines === shown ? this.flowed.all : shown;
    }
    while (lines.length > typed.length && !lines[lines.length - 1]) lines = lines.slice(0, -1);
    const same = typed.length <= lines.length && typed.every((line, r) => lines[r].startsWith(line));
    if (!same) return shown;
    if (lines.length <= most) return lines;
    const off = Math.max(0, typed.length - most);
    return lines.slice(off, off + most);
  }

  /**
   * The text window. `bare`: its lines alone, straight on the picture, as the wide layout shows them and as the
   * first game's port shows its line: white, with a dark edge spread round the letters so they read on any picture,
   * each in the middle of the window's width, the last on the window's last row. A line is placed by what it will
   * be when typed (wholeRows), so it stands still while its letters come.
   */
  drawText(text, frames, { scale: size = 1, solid = 1 } = {}, bare = false, ahead = '') {
    const sized = (draw) => { // smaller about the middle of the window's foot, where the layout has it so
      const g = this.ctx;
      g.save();
      if (size !== 1) {
        g.translate(400 * (1 - size), 600 * (1 - size));
        g.scale(size, size);
        g.imageSmoothingEnabled = true;
      }
      draw(g);
      g.restore();
    };
    sized((g) => this.drawLines(text, g, solid, bare, ahead));
    if (!text.marker) return;
    // the NEXT marker is drawn in light on black: on the window's ground as it is, and through the bare lines'
    // clear ground onto the picture itself, where its black goes
    const bright = Math.floor(frames / 4) % 2 === 0;
    const mark = () => sized(() => this.put('imgfrm', { name: bright ? 'frmmes5v' : 'frmmes5w', light: { op: 'lighten', alpha: 1 } }, text.x + 620, text.y + 112));
    if (bare) this.onWindow(mark);
    else mark();
  }

  /** The text window's frame (not `bare`) and its lines, on `g`. `ahead`: the text the script is about to print. */
  drawLines(text, g, solid, bare, ahead) {
    if (!bare) {
      g.save();
      g.globalAlpha = solid;
      this.put('imgfrm', { name: 'frmmes5', mask: 'frmmes5m' }, text.x, text.y);
      g.restore();
    }
    g.save();
    g.font = `${TEXT_FONT}px ${this.family}`;
    g.textBaseline = 'top';
    g.fillStyle = bare ? '#fff' : `rgb(${text.color.join(',')})`;
    g.translate(text.x + GROUND.x + TEXT_PAD.x, text.y + GROUND.y + TEXT_PAD.y);
    g.scale(TEXT_FIT, TEXT_FIT);
    const rows = this.textRows(text, g, bare ? BARE_ROWS : ROWS);
    const whole = bare ? this.wholeRows(text, g, rows, ahead, BARE_ROWS) : rows;
    const each = (draw) => rows.forEach((line, r) => {
      if (!line) return;
      const width = g.measureText(whole[r]).width * this.textScale; // a line wider than the window is drawn narrower
      const scale = this.textScale * (width > TEXT_W ? TEXT_W / width : 1);
      g.save();
      if (bare) g.translate((TEXT_W - Math.min(width, TEXT_W)) / 2, (ROWS - whole.length + r) * 27);
      else g.translate(0, r * 27);
      if (scale !== 1) g.scale(scale, 1);
      draw(line);
      g.restore();
    });
    if (bare) { // the edge under every line first, so that one line's edge never lies on another's letters
      const t = g.getTransform();
      g.save();
      g.lineJoin = 'round';
      g.lineWidth = BARE_EDGE.width;
      g.strokeStyle = '#000';
      g.shadowColor = '#000';
      g.shadowBlur = BARE_EDGE.blur * Math.hypot(t.a, t.b); // a shadow is measured in the canvas's own pixels
      each((line) => g.strokeText(line, 0, 0));
      g.restore();
    }
    each((line) => g.fillText(line, 0, 0));
    g.restore();
  }

  /** A picture cut in 3 × 3 pieces whose middle column and row repeat (0x4166b0). */
  nineSlice(b, x, y, cols, rows, ncols, nrows) {
    const g = this.ctx;
    const xs = [];
    let sx = 0;
    let dx = x;
    for (const [i, w] of cols.entries()) {
      const times = i === 1 ? ncols : 1;
      for (let t = 0; t < times; t++) xs.push([sx, w, dx + t * w]);
      dx += w * times;
      sx += w;
    }
    let sy = 0;
    let dy = y;
    for (const [j, h] of rows.entries()) {
      const times = j === 1 ? nrows : 1;
      for (let t = 0; t < times && h > 0; t++) for (const [px, w, qx] of xs) if (w > 0) paint(g, b, px, sy, w, h, qx, dy + t * h, w, h);
      dy += h * times;
      sy += h;
    }
  }

  drawSelect(box) {
    const frame = this.masked('imgfrm', 'frmslct', 'frmslcm');
    if (frame?.grey) this.nineSlice(frame.canvas, box.x, box.y, BOX_COLS, BOX_ROWS, box.ncols, box.nrows);
    if (box.marked >= 0) this.drawChoiceMarks(marksOf(box, box.marked));
    const g = this.ctx;
    g.save();
    g.font = `${ITEM_FONT}px ${this.family}`;
    g.textBaseline = 'top';
    g.fillStyle = `rgb(${AMBER.join(',')})`;
    g.translate(box.x + 34, box.y + ITEM_TOP);
    g.scale(this.textScale, 1);
    // If even the widest frame cannot fit a label, keep it between the two marks.
    const maxWidth = (box.width - 71) / this.textScale;
    box.items.forEach((t, i) => g.fillText(t, 0, 29 * i, maxWidth));
    g.restore();
  }

  /** The two triangles at the ends of a choice (core/select.js, marksOf). */
  drawChoiceMarks({ left, right, y, half }) {
    const g = this.ctx;
    g.save();
    g.fillStyle = MARK;
    g.beginPath();
    for (const [base, tip] of [left, right]) {
      g.moveTo(base, y - half);
      g.lineTo(tip, y);
      g.lineTo(base, y + half);
      g.closePath();
    }
    g.fill();
    g.restore();
  }

  /** A photo window (docs/engine-spec.md, Event Windows). */
  drawEvent(d) {
    if (!d) return;
    const g = this.ctx;
    if (!d.framed) {
      const pic = this.pic('event', d.picture);
      if (pic) paint(g, pic, d.x, d.y);
      const next = d.next && this.pic('event', d.next);
      if (next && d.w < 1) { // an overlap: frame 0 is the old picture at weight w, the new one at 1 − w
        g.globalAlpha = 1 - d.w;
        paint(g, next, d.x, d.y);
        g.globalAlpha = 1;
      }
      return;
    }
    this.put('imgfrm', { name: 'frmeve10', mask: 'frmeve10m' }, d.x, d.y);
    const pic = this.pic('event', d.picture);
    if (!pic) return;
    const [vw, vh] = d.view;
    const [ox, oy] = d.offset;
    const sw = Math.min(vw, widthOf(pic) - ox);
    const sh = Math.min(vh, heightOf(pic) - oy);
    const vx = d.x + 40;
    const vy = d.y + 30;
    if (sw > 0 && sh > 0) paint(g, pic, ox, oy, sw, sh, vx, vy, sw, sh);
    if (d.colour && d.colour.p < 100) { // picture · p/100 + colour · (100 − p)/100
      const c = d.colour.rgb;
      g.fillStyle = `rgb(${c & 255}, ${(c >> 8) & 255}, ${(c >> 16) & 255})`;
      g.globalAlpha = (100 - d.colour.p) / 100;
      g.fillRect(vx, vy, vw, vh);
      g.globalAlpha = 1;
    }
  }

  /**
   * The system panel on `spanel`, opaque, with its lamps and knobs; the switches keyed on black, since their black
   * edges lie over the next row. Held, it is drawn as it last was (the original keeps it in the background).
   */
  drawSystemPanel(panel, y) {
    const g = this.ctx;
    const dy = y - panel.to;
    const base = this.edged('spanel');
    if (base) paint(g, base, 0, dy);
    panel.lamps.forEach((on, i) => {
      const p = this.pic('imgfrm', `span${i}${on ? 'on' : 'of'}`);
      if (p) paint(g, p, 128 + 64 * i, 120 + dy);
    });
    for (const s of panel.row.switches) {
      if (s.pics.closed === 'spanrt1') {
        this.drawSystemClose(s, dy);
        continue;
      }
      const k = this.held(s, this.keyed(s.picture(), [0, 0, 0]));
      if (k) paint(g, k, s.x, s.y + dy);
    }
    for (const n of panel.knobPictures()) {
      const p = this.pic('imgfrm', n.name);
      if (p) paint(g, p, n.x, n.y + dy);
    }
  }

  /**
   * The system panel's close box, drawn and not the art's (layout.js, SYSTEM_CLOSE): a red cross in a red frame on
   * the tab's cream; under the pointer or pressed, the box filled red and the cross cream.
   */
  drawSystemClose(s, dy) {
    const g = this.ctx;
    const { box, ground } = SYSTEM_CLOSE;
    const down = s.lit || s.phase > 0;
    const cream = 'rgb(255,255,250)';
    const red = 'rgb(206,32,24)';
    g.save();
    g.fillStyle = cream;
    g.fillRect(ground.x, ground.y + dy, ground.w, ground.h);
    const x = box.x;
    const y = box.y + dy;
    g.fillStyle = down ? red : cream;
    g.fillRect(x, y, box.w, box.h);
    g.strokeStyle = down ? 'rgb(120,14,10)' : red;
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, box.w - 2, box.h - 2);
    const inset = 7.5;
    g.strokeStyle = down ? cream : red;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + inset, y + inset);
    g.lineTo(x + box.w - inset, y + box.h - inset);
    g.moveTo(x + box.w - inset, y + inset);
    g.lineTo(x + inset, y + box.h - inset);
    g.stroke();
    g.restore();
  }

  drawFaces(stage) {
    for (const f of stage.faceDrawn) {
      const frame = () => this.put('imgfrm', { name: f.frame, mask: f.mask, light: f.light }, f.x, f.y);
      if (f.light) this.onWindow(frame); // a frame of light blends with the picture under it
      else frame();
      const p = this.pic('FACE', f.name);
      if (p) paint(this.ctx, p, f.x + f.inset[0], f.y + f.inset[1]);
    }
  }

  drawBar(bar, onPicture = false) {
    for (const [plate, x, y] of bar.plates) {
      const p = onPicture ? this.edged(plate) : this.pic('imgfrm', plate);
      if (p) paint(this.ctx, p, x, y);
    }
    for (const s of bar.row.switches) {
      const p = this.held(s, onPicture ? this.edged(s.picture()) : this.pic('imgfrm', s.picture()));
      if (p) paint(this.ctx, p, s.x, s.y);
    }
  }
}
