// Draws a frame of the game on an 800 × 600 canvas, the whole frame every time, back to front in the original's
// order (docs/engine-spec.md, Drawing): the background and the anime layers, the start panel, the text window,
// the choice box, the portraits and the command bar. It only reads the game's state.

const AREA_H = 436;
const TEXT_FONT = 24; // px: the original asks for a 25 px cell (internal leading included) at 15 px average width
const ITEM_FONT = 21;
const ITEM_YELLOW = 'rgb(255,230,0)';
const ITEM_OLIVE = 'rgb(168,168,0)';
const BOX_COLS = [222, 16, 34];
const BOX_ROWS = [40, 16, 40];
const FAMILY = '"Helvetica Neue", Helvetica, Arial, "Segoe UI", "Noto Sans", "DejaVu Sans", '
  + '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif';

/** The menus' art the frame needs whatever the script does: loaded once, before the game starts. */
export function uiPictures(game) {
  const names = new Set(['frmmes5', 'frmmes5m', 'frmmes5w', 'frmmes5v', 'frmslct', 'frmslcm', 'frmslcc1',
    'frmslcm1', 'frmslcm2', 'frmslcm3', 'frmslcm4', 'frmslcm5', 'frmface0', 'frmfacem', 'frmfcb00', 'starbase']);
  for (const [plate] of game.bar.plates) names.add(plate);
  for (const panel of [game.bar, game.startPanel]) {
    for (const s of panel.row.switches) for (const n of [...Object.values(s.pics), ...s.frames]) names.add(n);
  }
  return [...names].map((n) => ['imgfrm', n]);
}

export class Renderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.baked = new Map();
    this.sceneCopy = this.offscreen(800, AREA_H);
    this.old = this.offscreen(800, AREA_H);
    this.fade = null; // the fade the snapshot was taken for
    this.items = this.offscreen(800, 600);
    this.measurer = this.offscreen(4, 4).getContext('2d');
    this.measurer.font = `${ITEM_FONT}px ${FAMILY}`;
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
    const key = `${kind}|${name}|${mask}`;
    if (this.baked.has(key)) return this.baked.get(key);
    const img = this.pic(kind, name);
    const m = this.pic(kind, mask);
    if (!img || !m) return null;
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

  /** A switch picture with one colour keyed out (magenta on the start panel). */
  keyed(name, rgb) {
    const key = `key|${name}|${rgb}`;
    if (this.baked.has(key)) return this.baked.get(key);
    const img = this.pic('imgfrm', name);
    if (!img) return null;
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

  draw(game) {
    const g = this.ctx;
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 800, 600);
    this.drawScene(game.stage);
    this.sceneCopy.getContext('2d').drawImage(this.canvas, 0, 0, 800, AREA_H, 0, 0, 800, AREA_H);
    if (game.startPanel.state !== 0) this.drawStartPanel(game.startPanel);
    if (game.text.state === 1 && !game.text.hidden) this.drawText(game.text, game.frames);
    if (game.select.state === 1 || game.select.state === 2) this.drawSelect(game.select);
    this.drawFaces(game.stage);
    if (game.bar.state === 1 || game.bar.state === 2) this.drawBar(game.bar);
    g.restore();
  }

  /** The background (or a fade toward it) and the layers' draw list. */
  drawScene(stage) {
    const g = this.ctx;
    const { bg } = stage;
    const fade = bg.fade;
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
    if (fade) {
      g.drawImage(this.old, 0, 0);
      if (pic) {
        g.globalAlpha = 1 - fade.w;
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
      if (sw > 0 && sh > 0) this.blit('event', d, cx1, cy1, sw, sh, d.x + cx1, d.y + cy1);
      g.restore();
    }
  }

  drawStartPanel(panel) {
    const dy = panel.y - panel.to;
    const base = this.pic('imgfrm', 'starbase');
    if (base) this.ctx.drawImage(base, panel.x, panel.y);
    for (const s of panel.row.switches) {
      const k = this.keyed(s.picture(), [255, 0, 255]);
      if (k) this.ctx.drawImage(k, s.x, s.y + dy);
    }
  }

  drawText(text, frames) {
    const g = this.ctx;
    this.put('imgfrm', { name: 'frmmes5', mask: 'frmmes5m' }, text.x, text.y);
    g.save();
    g.font = `${TEXT_FONT}px ${FAMILY}`;
    g.textBaseline = 'top';
    g.fillStyle = `rgb(${text.color.join(',')})`;
    text.lines.forEach((cells, r) => {
      const line = (cells || []).map((c) => c.text).join('');
      if (line) g.fillText(line, text.x + 32, text.y + 16 + r * 27 + 2);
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
    c.font = `${ITEM_FONT}px ${FAMILY}`;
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

  drawFaces(stage) {
    for (const f of stage.faceDrawn) {
      this.put('imgfrm', { name: f.frame, mask: f.mask, light: f.light }, f.x, f.y);
      const p = this.pic('FACE', f.name);
      if (p) this.ctx.drawImage(p, f.x + f.inset[0], f.y + f.inset[1]);
    }
  }

  drawBar(bar) {
    for (const [plate, x, y] of bar.plates) {
      const p = this.pic('imgfrm', plate);
      if (p) this.ctx.drawImage(p, x, y);
    }
    for (const s of bar.row.switches) {
      const p = this.pic('imgfrm', s.picture());
      if (p) this.ctx.drawImage(p, s.x, s.y);
    }
  }
}
