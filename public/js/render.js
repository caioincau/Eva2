// Draws a frame of the game on an 800 × 600 canvas, the whole frame every time, back to front in the original's
// order (docs/engine-spec.md, Drawing): the background and the anime layers, the start and system panels, the
// text window, the choice box, the photo windows, the portraits, the album and the command bar. It only reads
// the game's state.
import { THUMBS } from './core/album.js';
import { clearOutside } from './panel-art.js';

const AREA_H = 436;
const TEXT_FONT = 24; // px: the original asks for a 25 px cell (internal leading included) at 15 px average width
const ITEM_FONT = 21;
const ITEM_YELLOW = 'rgb(255,230,0)';
const ITEM_OLIVE = 'rgb(168,168,0)';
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
const TEXT_W = 618; // the text window's width inside its frame: a line wider than this in the face set is drawn narrower
const JA_CHAR_PX = 30;

/** The menus' art the frame needs whatever the script does: loaded once, before the game starts. */
export function uiPictures(game) {
  const names = new Set(['frmmes5', 'frmmes5m', 'frmmes5w', 'frmmes5v', 'frmslct', 'frmslcm', 'frmslcc1',
    'frmslcm1', 'frmslcm2', 'frmslcm3', 'frmslcm4', 'frmslcm5', 'frmface0', 'frmfacem', 'frmfcb00', 'starbase',
    'frmeve10', 'frmeve10m']);
  for (const [plate] of game.bar.plates) names.add(plate);
  for (const panel of [game.bar, game.startPanel, game.systemPanel]) {
    for (const s of panel.row.switches) for (const n of [...Object.values(s.pics), ...s.frames]) names.add(n);
  }
  names.add('spanel');
  for (const s of game.album.switches) for (const n of [...Object.values(s.pics), ...s.frames]) names.add(n);
  for (const n of ['albm01', 'alb1msk', 'alb1sj1', 'albcrs1', 'albcrs1m']) names.add(n);
  for (let i = 0; i < 8; i++) names.add(`span${i}on`).add(`span${i}of`);
  for (const n of ['spanvilt', 'spanvirt', 'spantxlt', 'spantxrt']) names.add(n);
  return [...names].map((n) => ['imgfrm', n]);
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
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.baked = new Baked();
    this.lastBaked = new Map(); // picture, mask or key → the key of the copy last baked for it
    this.sceneCopy = this.offscreen(800, AREA_H);
    this.old = this.offscreen(800, AREA_H);
    this.fade = null; // the fade the snapshot was taken for
    this.items = this.offscreen(800, 600);
    this.measurer = this.offscreen(4, 4).getContext('2d');
    this.font = 'sans';
    this.setLang('en');
  }

  /** The language the text is in: its fonts, and its glyphs where a character is shared (ja picks Japanese ones). */
  setLang(lang) {
    this.lang = lang;
    this.family = familyOf(lang, this.font);
    for (const c of [this.ctx, this.measurer, this.items.getContext('2d')]) {
      c.canvas.lang = lang;
      if ('lang' in c) c.lang = lang;
    }
    // Japanese is laid out on the window's columns, and the original drew a two-column character 30 px wide (a
    // 15 px average width: docs/engine-spec.md, Text Window, Pixels): its letters are widened to that, as the
    // original's were, so a full line fills the window as it did. English and Russian keep their own widths.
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

  /** A choice's width in pixels at the item font, for the box's size. */
  measureItem = (text) => this.measurer.measureText(text).width;

  pic(kind, name) {
    return name ? this.assets.picture(kind, name) : null;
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
    const [pix, mpix] = [img, m].map((b) => {
      const c = this.offscreen(w, h).getContext('2d', { willReadFrequently: true });
      c.drawImage(b, 0, 0);
      return c.getImageData(0, 0, w, h);
    });
    const p = pix.data;
    const q = mpix.data;
    let grey = true;
    for (let i = 0; i < q.length && grey; i += 4) if (q[i] !== q[i + 1] || q[i] !== q[i + 2]) grey = false;
    let out;
    if (grey) {
      for (let i = 0; i < p.length; i += 4) p[i + 3] = 255 - q[i];
      out = { grey: true, canvas: this.fromData(pix) };
    } else {
      for (let i = 0; i < p.length; i += 4) {
        for (let c = 0; c < 3; c++) p[i + c] = Math.trunc((p[i + c] * (255 - q[i + c])) / 255);
        q[i + 3] = 255;
      }
      out = { grey: false, share: this.fromData(pix), mask: this.fromData(mpix) };
    }
    this.baked.set(key, out);
    return out;
  }

  /**
   * An album thumbnail: the entry's picture scaled to 220 × 118 (the original stretches it with GDI, likely
   * StretchBlt, so no smoothing here), through `alb1msk` as a grey mask.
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
    c.drawImage(img, 0, 0, img.width, img.height, 0, 0, 220, 118);
    const d = c.getImageData(0, 0, 220, 118);
    const mc = this.offscreen(220, 118).getContext('2d', { willReadFrequently: true });
    mc.drawImage(m, 0, 0);
    const q = mc.getImageData(0, 0, 220, 118).data;
    for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = 255 - q[i];
    const out = this.fromData(d);
    this.baked.set(key, out);
    return out;
  }

  /** A switch picture with one colour keyed out (magenta on the start panel). */
  keyed(name, rgb) {
    const img = this.pic('imgfrm', name);
    const slot = `key|${name}|${rgb}`;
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
    const out = this.fromData(d);
    this.baked.set(key, out);
    return out;
  }

  /** A plate with the black round it made clear: in the wide layout the plates lie on the picture, not on the band. */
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
    const out = this.fromData(d);
    this.baked.set(key, out);
    return out;
  }

  /** The copy last baked for a picture whose source is being fetched again, if it is still kept. */
  lastOf(slot) {
    const key = this.lastBaked.get(slot);
    return key && this.baked.has(key) ? this.baked.get(key) : null;
  }

  fromData(data) {
    const c = this.offscreen(data.width, data.height);
    c.getContext('2d').putImageData(data, 0, 0);
    return c;
  }

  /** Draws a picture as a layer does: through its mask, or in light mode (which ignores the mask), or plain. */
  blit(kind, { name, mask, light }, sx, sy, sw, sh, dx, dy) {
    const g = this.ctx;
    if (light) {
      const img = this.pic(kind, name);
      if (!img) return;
      g.save();
      g.globalCompositeOperation = light.op;
      g.globalAlpha = Math.max(0, Math.min(1, light.alpha));
      g.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
      g.restore();
      return;
    }
    if (mask) {
      const b = this.masked(kind, name, mask);
      if (!b) return;
      if (b.grey) g.drawImage(b.canvas, sx, sy, sw, sh, dx, dy, sw, sh);
      else {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.drawImage(b.mask, sx, sy, sw, sh, dx, dy, sw, sh);
        g.globalCompositeOperation = 'lighter';
        g.drawImage(b.share, sx, sy, sw, sh, dx, dy, sw, sh);
        g.restore();
      }
      return;
    }
    const img = this.pic(kind, name);
    if (img) g.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
  }

  /** The whole picture at (x, y). */
  put(kind, pic, x, y) {
    const img = this.pic(kind, pic.name);
    if (!img) return;
    this.blit(kind, pic, 0, 0, img.width, img.height, x, y);
  }

  // ---- the frame ----

  /**
   * The game as its last frame left it, or, given `between` (smooth.js), with what glides placed between its last
   * two frames. `layout` (layout.js) is the wide one's, or null: the text window, the choice box, the portraits and
   * the command bar are drawn `layout.shift` rows from their places, the text window a little clear.
   */
  draw(game, between = null, layout = null) {
    if (game.lang !== this.lang) this.setLang(game.lang);
    const g = this.ctx;
    const panelY = (p, k) => (between ? between.panelY(p, k) : p.y);
    const event = (k) => {
      const d = game.stage.events[k + 2].drawn();
      return between ? between.event(d, k) : d;
    };
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 800, 600);
    this.drawScene(game.stage, between);
    this.sceneCopy.getContext('2d').drawImage(this.canvas, 0, 0, 800, AREA_H, 0, 0, 800, AREA_H);
    if (game.startPanel.state !== 0) this.drawStartPanel(game.startPanel, panelY(game.startPanel, 0));
    if (game.systemPanel.state !== 0) this.drawSystemPanel(game.systemPanel, panelY(game.systemPanel, 1));
    const moved = (draw) => {
      if (!layout) return draw();
      g.save();
      g.translate(0, layout.shift);
      draw();
      g.restore();
      return undefined;
    };
    if (game.text.state === 1 && !game.text.hidden) moved(() => this.drawText(game.text, game.frames, layout ? layout.window : 1));
    if (game.select.state === 1 || game.select.state === 2) moved(() => this.drawSelect(game.select));
    this.drawEvent(event(0));
    this.drawEvent(event(1));
    moved(() => this.drawFaces(game.stage));
    if (game.album.shown()) this.drawAlbum(game.album, panelY(game.album, 2));
    if (game.bar.state === 1 || game.bar.state === 2) moved(() => this.drawBar(game.bar, !!layout));
    g.restore();
  }

  /** The background (or a fade toward it) and the layers' draw list. */
  drawScene(stage, between) {
    const g = this.ctx;
    const { bg } = stage;
    const fade = bg.fade;
    const w = between ? between.fadeWeight(bg) : fade ? fade.w : null; // the old scene's weight
    if (fade && fade !== this.fade) { // a new fade starts from the scene as last shown
      this.fade = fade;
      const o = this.old.getContext('2d');
      o.clearRect(0, 0, 800, AREA_H);
      o.drawImage(this.sceneCopy, 0, 0);
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, 800, AREA_H);
    g.clip();
    const pic = this.pic('event', bg.name);
    if (w !== null) {
      g.drawImage(this.old, 0, 0);
      if (pic) {
        g.globalAlpha = 1 - w;
        g.drawImage(pic, 0, 0);
        g.globalAlpha = 1;
      }
    } else if (pic) g.drawImage(pic, 0, 0);
    g.restore();
    for (const d of stage.drawn) {
      const img = this.pic('event', d.name);
      if (!img) continue;
      g.save();
      if (d.clip) {
        g.beginPath();
        g.rect(d.clip[0], d.clip[1], d.clip[2] - d.clip[0], d.clip[3] - d.clip[1]);
        g.clip();
      }
      const [cx1, cy1, cx2, cy2] = d.crop || [0, 0, img.width, img.height];
      const sw = Math.min(cx2, img.width) - cx1;
      const sh = Math.min(cy2, img.height) - cy1;
      const [x, y] = between ? between.layer(d) : [d.x, d.y];
      if (sw > 0 && sh > 0) this.blit('event', d, cx1, cy1, sw, sh, x + cx1, y + cy1);
      g.restore();
    }
  }

  drawStartPanel(panel, y) {
    const dy = y - panel.to;
    const base = this.pic('imgfrm', 'starbase');
    if (base) this.ctx.drawImage(base, panel.x, y);
    for (const s of panel.row.switches) {
      const k = this.keyed(s.picture(), [255, 0, 255]);
      if (k) this.ctx.drawImage(k, s.x, s.y + dy);
    }
  }

  drawText(text, frames, solid = 1) {
    const g = this.ctx;
    g.save();
    g.globalAlpha = solid;
    this.put('imgfrm', { name: 'frmmes5', mask: 'frmmes5m' }, text.x, text.y);
    g.restore();
    g.save();
    g.font = `${TEXT_FONT}px ${this.family}`;
    g.textBaseline = 'top';
    g.fillStyle = `rgb(${text.color.join(',')})`;
    text.lines.forEach((cells, r) => {
      const line = (cells || []).map((c) => c.text).join('');
      if (!line) return;
      const width = g.measureText(line).width * this.textScale;
      const scale = this.textScale * (width > TEXT_W ? TEXT_W / width : 1);
      if (scale === 1) g.fillText(line, text.x + 32, text.y + 16 + r * 27 + 2);
      else {
        g.save();
        g.translate(text.x + 32, text.y + 16 + r * 27 + 2);
        g.scale(scale, 1);
        g.fillText(line, 0, 0);
        g.restore();
      }
    });
    g.restore();
    if (text.marker) {
      const bright = Math.floor(frames / 4) % 2 === 0;
      this.put('imgfrm', { name: bright ? 'frmmes5v' : 'frmmes5w', light: { op: 'lighten', alpha: 1 } }, text.x + 620, text.y + 112);
    }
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
      for (let t = 0; t < times && h > 0; t++) for (const [px, w, qx] of xs) if (w > 0) g.drawImage(b, px, sy, w, h, qx, dy + t * h, w, h);
      dy += h * times;
      sy += h;
    }
  }

  drawSelect(box) {
    const frame = this.masked('imgfrm', 'frmslct', 'frmslcm');
    if (frame?.grey) this.nineSlice(frame.canvas, box.x, box.y, BOX_COLS, BOX_ROWS, box.ncols, box.nrows);
    if (box.highlight >= 0) {
      const hl = this.masked('imgfrm', 'frmslcc1', `frmslcm${box.highlightFrame + 1}`);
      if (hl?.grey) {
        const middle = Math.max(0, Math.round((box.highlightWidth - 32) / 16));
        this.nineSlice(hl.canvas, box.x + 21, box.y + 25 + 29 * box.highlight, [16, 16, 16], [32, 0, 0], middle, 0);
      }
    }
    // olive letters with a yellow edge: yellow at (2, 1), then olive at (4, 3) only where the yellow is
    const c = this.items.getContext('2d');
    c.clearRect(0, 0, 800, 600);
    c.font = `${ITEM_FONT}px ${this.family}`;
    c.textBaseline = 'top';
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = ITEM_YELLOW;
    box.items.forEach((t, i) => c.fillText(t, box.x + 34, box.y + 29 + 29 * i + 2));
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = ITEM_OLIVE;
    box.items.forEach((t, i) => c.fillText(t, box.x + 36, box.y + 31 + 29 * i + 2));
    c.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.items, 0, 0);
  }

  /** A photo window (docs/engine-spec.md, Event Windows). */
  drawEvent(d) {
    if (!d) return;
    const g = this.ctx;
    if (!d.framed) {
      const pic = this.pic('event', d.picture);
      if (pic) g.drawImage(pic, d.x, d.y);
      const next = d.next && this.pic('event', d.next);
      if (next && d.w < 1) { // an overlap: frame 0 is the old picture at weight w, the new one at 1 − w
        g.globalAlpha = 1 - d.w;
        g.drawImage(next, d.x, d.y);
        g.globalAlpha = 1;
      }
      return;
    }
    this.put('imgfrm', { name: 'frmeve10', mask: 'frmeve10m' }, d.x, d.y);
    const pic = this.pic('event', d.picture);
    if (!pic) return;
    const [vw, vh] = d.view;
    const [ox, oy] = d.offset;
    const sw = Math.min(vw, pic.width - ox);
    const sh = Math.min(vh, pic.height - oy);
    const vx = d.x + 40;
    const vy = d.y + 30;
    if (sw > 0 && sh > 0) g.drawImage(pic, ox, oy, sw, sh, vx, vy, sw, sh);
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
    const base = this.pic('imgfrm', 'spanel');
    if (base) g.drawImage(base, 0, dy);
    panel.lamps.forEach((on, i) => {
      const p = this.pic('imgfrm', `span${i}${on ? 'on' : 'of'}`);
      if (p) g.drawImage(p, 128 + 64 * i, 120 + dy);
    });
    for (const s of panel.row.switches) {
      const k = this.keyed(s.picture(), [0, 0, 0]);
      if (k) g.drawImage(k, s.x, s.y + dy);
    }
    for (const n of panel.knobPictures()) {
      const p = this.pic('imgfrm', n.name);
      if (p) g.drawImage(p, n.x, n.y + dy);
    }
  }

  /** The album on `albm01`: its loaded thumbnails, the highlight ring, the switches (opaque) and the page number. */
  drawAlbum(album, y) {
    const g = this.ctx;
    const dy = y - album.to;
    const base = this.pic('imgfrm', 'albm01');
    if (base) g.drawImage(base, 0, dy);
    THUMBS.forEach((r, k) => {
      const t = album.loaded[k] && this.thumbnail(album.entry(album.page, k));
      if (t) g.drawImage(t, r.x, r.y + dy);
    });
    if (album.state === 1 && album.thumb >= 0) {
      const r = THUMBS[album.thumb];
      this.put('imgfrm', { name: 'albcrs1', mask: 'albcrs1m' }, r.x, r.y + dy);
    }
    for (const s of album.switches) {
      const p = this.pic('imgfrm', s.picture());
      if (p) g.drawImage(p, s.x, s.y + dy);
    }
    // two cells of the digit strip `alb1sj1`, a leading zero filled black (0x415670), once the slide is over
    const strip = this.pic('imgfrm', 'alb1sj1');
    if (strip && (album.state === 1 || (album.state === 2 && (!album.motion || album.motion.finished)))) {
      const tens = Math.trunc(album.page / 10) % 10;
      const ones = album.page % 10;
      if (tens) g.drawImage(strip, 24 * tens, 0, 24, 32, 590, 522 + dy, 24, 32);
      else {
        g.fillStyle = '#000';
        g.fillRect(590, 522 + dy, 24, 32);
      }
      g.drawImage(strip, 24 * ones, 0, 24, 32, 614, 522 + dy, 24, 32);
    }
  }

  drawFaces(stage) {
    for (const f of stage.faceDrawn) {
      this.put('imgfrm', { name: f.frame, mask: f.mask, light: f.light }, f.x, f.y);
      const p = this.pic('FACE', f.name);
      if (p) this.ctx.drawImage(p, f.x + f.inset[0], f.y + f.inset[1]);
    }
  }

  drawBar(bar, onPicture = false) {
    for (const [plate, x, y] of bar.plates) {
      const p = onPicture ? this.edged(plate) : this.pic('imgfrm', plate);
      if (p) this.ctx.drawImage(p, x, y);
    }
    for (const s of bar.row.switches) {
      const p = onPicture ? this.edged(s.picture()) : this.pic('imgfrm', s.picture());
      if (p) this.ctx.drawImage(p, s.x, s.y);
    }
  }
}
