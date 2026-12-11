// The art of the port's own panels, made from the game's. The original has no pause, so the Pause Panel is the
// port's; it is built on the album panel's picture (`albm01`), the one panel of the game that is a screen in a
// frame, so it looks and slides in as the game's panels do:
//   - the plate reads PAUSE PANEL: ALBUM is taken out of the plate as lettering.js takes Japanese out, and the new
//     words are set in its place, in the Russian copy's art in its own bold sans face;
//   - one large screen for lists, made by joining the album's nine: their frames' outer edges are carried across
//     the gaps between them, and the inside takes the text window's brown;
//   - the black round the panel is made clear, so the scene shows behind it.
// And the strip at the top edge, the original's own full-screen strip (`frmbar1`, Exit and Fullscreen): its two
// buttons are taken out, each row carried across them, and the port draws its own in their place (pause-panel.js).
import { erase } from './lettering.js';

/** The album panel's nine screens: the black inside each, and the big screen that joins them. */
export const CELL_X = [49, 292, 535];
export const CELL_Y = [80, 222, 363];
export const CELL = { w: 220, h: 119 };
export const SCREEN = { x: 49, y: 80, w: 706, h: 402 };
const BROWN = [68, 43, 0]; // the text window's and the choice box's ground

// The plate's lettering: the box the old words are taken out of, and how the new ones are set.
const PLATE = { box: [16, 27, 250, 62], japanese: 'dark' };
const PLATE_TEXT = { x: 19, base: 58, maxW: 226, px: 37 };
const PLATE_FACE = {
  en: { font: '"Times New Roman", Times, "Liberation Serif", serif', ink: 'rgb(75,74,66)' },
  ru: { font: 'Impact, "Haettenschweiler", "Arial Narrow Bold", "Arial Narrow", sans-serif', ink: 'rgb(102,100,90)', weight: 400, px: 32 },
};
// The frames' bands round a screen, and the stretches between screens they are carried across.
const BAND = { top: [71, 80], bottom: [482, 491], left: [39, 49], right: [755, 765] };
const GAPS_X = [[269, 292], [512, 535]];
const GAPS_Y = [[199, 222], [341, 363]];
const SAMPLE = { x: 160, y: 140 }; // a column and a row that cross a frame's straight edges

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** The black connected to the picture's edge made clear. */
export function clearOutside(d, w, h) {
  const black = (k) => d[k] < 10 && d[k + 1] < 10 && d[k + 2] < 10 && d[k + 3] !== 0;
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = (y * w + x) * 4;
    if (!black(k)) return;
    d[k + 3] = 0;
    stack.push(x, y);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
}

/** The nine screens joined into one. */
function joinScreens(d, w) {
  const copy = (x, y, fx, fy) => {
    const k = (y * w + x) * 4;
    const f = (fy * w + fx) * 4;
    d[k] = d[f]; d[k + 1] = d[f + 1]; d[k + 2] = d[f + 2];
  };
  for (const [y0, y1] of [BAND.top, BAND.bottom]) for (const [x0, x1] of GAPS_X) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) copy(x, y, SAMPLE.x, y);
  for (const [x0, x1] of [BAND.left, BAND.right]) for (const [y0, y1] of GAPS_Y) for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) copy(x, y, x, SAMPLE.y);
  for (let y = SCREEN.y; y < SCREEN.y + SCREEN.h; y++) {
    for (let x = SCREEN.x; x < SCREEN.x + SCREEN.w; x++) {
      const k = (y * w + x) * 4;
      d[k] = BROWN[0]; d[k + 1] = BROWN[1]; d[k + 2] = BROWN[2];
    }
  }
}

/** Sets `text` on the plate in `face`, where ALBUM PANEL was, on a canvas that has the panel's picture at its own size. */
function letterPlate(c, face, text) {
  const px = face.px ?? PLATE_TEXT.px;
  c.font = `${face.weight ?? 700} ${px}px ${face.font}`;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillStyle = face.ink;
  const width = c.measureText(text).width;
  const squeeze = Math.min(1, PLATE_TEXT.maxW / width);
  c.save();
  c.translate(PLATE_TEXT.x, PLATE_TEXT.base);
  c.scale(Math.max(squeeze, face.tight ?? 0.72), 1);
  c.fillText(text, 0, 0);
  c.restore();
}

/**
 * The Pause Panel's pictures from the album panel's (`albm`, the copy of the language shown): `grid` with the
 * nine screens, for the chapter list, and `screen` with the one large screen, both with `text` on the plate; and
 * `plain`, the large screen with the plate bare, which the phone's panel is put together from.
 */
export function makeChassis(albm, lang, text) {
  const { width: w, height: h } = albm;
  const base = canvasOf(w, h);
  const g = base.getContext('2d', { willReadFrequently: true });
  g.drawImage(albm, 0, 0);
  const image = g.getImageData(0, 0, w, h);
  erase(image.data, w, h, PLATE);
  clearOutside(image.data, w, h);
  const face = PLATE_FACE[lang === 'ru' ? 'ru' : 'en'];
  g.putImageData(image, 0, 0);
  letterPlate(g, face, text);
  joinScreens(image.data, w);
  const plain = canvasOf(w, h);
  plain.getContext('2d').putImageData(image, 0, 0);
  const screen = canvasOf(w, h);
  const s = screen.getContext('2d');
  s.putImageData(image, 0, 0);
  letterPlate(s, face, text);
  return { grid: base, screen, plain };
}

// The phone's panel (layout.js) is the same chassis at the phone's size, put together from pieces of `plain`, each
// stretched only along the way it is the same all along: the plate cut short (its small print left out, its slanted
// end set back on), the rail beside it, the screen's frame as corners and whole edges (they darken from the lit
// corner to the far one), the chassis's edges, and at the foot the housing of the two switches and the digits.
// All in the album panel's own pixels.
const PIECE = {
  top: [22, 49], // rows: y, height
  plate: [12, 241], // columns: x, width
  plateEnd: [398, 38],
  rail: [444, 256],
  railCap: [712, 76],
  frame: { x: 39, y: 71, r: 765, b: 492, left: 10, top: 9, right: 10, bottom: 10, corner: 14, edgeX: [53, 698], edgeY: [85, 393] },
  side: { left: 12, right: 780, w: 8, y: [120, 200] },
  foot: [492, 103],
  footCap: [12, 8],
  footFill: [352, 88],
  housing: [446, 342],
};
const PHONE_FACE = {
  en: PLATE_FACE.en,
  ru: PLATE_FACE.ru,
  ja: { font: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif', ink: 'rgb(75,74,66)', px: 31, tight: 0.6 },
};

/**
 * The plate cut short: its lettered part and its slanted end side by side. The plate darkens along its length, so
 * the part kept is shaded on to the end's own tone and no step shows where the two meet.
 */
function shortPlate(plain) {
  const [ty, th] = PIECE.top;
  const [px, pw] = PIECE.plate;
  const [ex, ew] = PIECE.plateEnd;
  const c = canvasOf(pw + ew, th);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(plain, px, ty, pw, th, 0, 0, pw, th);
  // Where ALBUM PANEL was, faint marks are left that the desktop's PAUSE PANEL covers; a short name (HINT) would
  // not, so each row there is laid again: the plate's white at its near end, on to its tone past the old lettering.
  const [x0, y0, x1, y1] = [PLATE.box[0] - px + 6, PLATE.box[1] - ty, PLATE.box[2] - px + 2, PLATE.box[3] - ty];
  const box = g.getImageData(x0, y0, x1 - x0, y1 - y0);
  const wide = x1 - x0;
  for (let y = 0; y < y1 - y0; y++) {
    const row = y * wide * 4;
    const end = row + (wide - 1) * 4;
    for (let x = 0; x < wide - 1; x++) {
      const t = x / (wide - 1);
      for (let k = 0; k < 3; k++) box.data[row + x * 4 + k] = Math.round(255 * (1 - t) + box.data[end + k] * t);
    }
  }
  g.putImageData(box, x0, y0);
  const shade = g.createLinearGradient(pw * 0.55, 0, pw, 0);
  shade.addColorStop(0, 'rgb(255,255,255)');
  shade.addColorStop(1, 'rgb(228,227,229)');
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = shade;
  g.fillRect(pw * 0.55, 1, pw * 0.45, 41); // the plate's own rows, not the metal under it
  g.globalCompositeOperation = 'source-over';
  g.drawImage(plain, ex, ty, ew, th, pw, 0, ew, th);
  return c;
}

/**
 * The phone's chassis for a layout (`lay`, from phoneLayout) at `dpr` device pixels a pixel, with `text` on its
 * plate: a canvas the size of the panel.
 */
export function makePhoneChassis(plain, lay, dpr, lang, text) {
  const c = canvasOf(Math.round(lay.w * dpr), Math.round(lay.h * dpr));
  const g = c.getContext('2d');
  const snap = (v) => Math.round(v * dpr) / dpr; // pieces meet on whole device pixels, so no seam shows
  g.scale(dpr, dpr);
  g.translate(-lay.x, -lay.y);
  g.imageSmoothingQuality = 'high';
  const put = (sx, sy, sw, sh, x0, y0, x1, y1) => {
    const [a, b, c1, d] = [snap(x0), snap(y0), snap(x1), snap(y1)];
    if (c1 > a && d > b) g.drawImage(plain, sx, sy, sw, sh, a, b, c1 - a, d - b);
  };
  const { x, y, w, h, top, bottom, ft, frame: f, screen } = lay;
  const right = x + w;
  // the screen and its frame
  g.fillStyle = `rgb(${BROWN.join(',')})`;
  g.fillRect(screen.x - 1, screen.y - 1, screen.w + 2, screen.h + 2);
  const F = PIECE.frame;
  const k = F.corner;
  const [ex, ew] = F.edgeX;
  const [ey, eh] = F.edgeY;
  put(ex, F.y, ew, F.top, f.x + k, f.y, f.x + f.w - k, f.y + F.top);
  put(ex, F.b - F.bottom, ew, F.bottom, f.x + k, f.y + f.h - F.bottom, f.x + f.w - k, f.y + f.h);
  put(F.x, ey, F.left, eh, f.x, f.y + k, f.x + F.left, f.y + f.h - k);
  put(F.r - F.right, ey, F.right, eh, f.x + f.w - F.right, f.y + k, f.x + f.w, f.y + f.h - k);
  put(F.x, F.y, k, k, f.x, f.y, f.x + k, f.y + k);
  put(F.r - k, F.y, k, k, f.x + f.w - k, f.y, f.x + f.w, f.y + k);
  put(F.x, F.b - k, k, k, f.x, f.y + f.h - k, f.x + k, f.y + f.h);
  put(F.r - k, F.b - k, k, k, f.x + f.w - k, f.y + f.h - k, f.x + f.w, f.y + f.h);
  // the chassis's edges beside the frame
  const S = PIECE.side;
  put(S.left, S.y[0], S.w, S.y[1], x, f.y, f.x, f.y + f.h);
  put(S.right, S.y[0], S.w, S.y[1], f.x + f.w, f.y, right, f.y + f.h);
  // the top band: the rail and its end, and over them the plate
  const [ty, th] = PIECE.top;
  const capW = PIECE.railCap[1] * ft;
  put(PIECE.rail[0], ty, PIECE.rail[1], th, x, y, right - capW, y + top);
  put(PIECE.railCap[0], ty, PIECE.railCap[1], th, right - capW, y, right, y + top);
  const plate = shortPlate(plain);
  g.drawImage(plate, snap(x), snap(y), snap(x + plate.width * ft) - snap(x), snap(y + top) - snap(y));
  g.save();
  g.translate(x, y);
  g.scale(ft, top / th);
  g.translate(-PIECE.plate[0], -ty);
  letterPlate(g, PHONE_FACE[lang] || PHONE_FACE.en, text);
  g.restore();
  // the foot: the chassis's edge, plain metal, and the switches' housing
  const [fy, fh] = PIECE.foot;
  const by = y + h - bottom;
  put(PIECE.footCap[0], fy, PIECE.footCap[1], fh, x, by, x + PIECE.footCap[1], y + h);
  put(PIECE.footFill[0], fy, PIECE.footFill[1], fh, x + PIECE.footCap[1], by, lay.housing.x, y + h);
  put(PIECE.housing[0], fy, PIECE.housing[1], fh, lay.housing.x, by, right, y + h);
  return c;
}


// The strip's two buttons, as `frmbar1` has them, and where the port draws its own.
const STRIP_BUTTONS = [[10, 0, 150, 42], [650, 0, 796, 42]];
export const STRIP = { h: 49, pause: { x: 16, y: 4, w: 128, h: 32 }, full: { x: 630, y: 4, w: 154, h: 32 } };

/** The strip's ground: `frmbar1` with its buttons taken out, each row carried across them. */
export function makeStrip(bar) {
  const { width: w, height: h } = bar;
  const c = canvasOf(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bar, 0, 0);
  const image = g.getImageData(0, 0, w, h);
  const d = image.data;
  for (const [x0, y0, x1, y1] of STRIP_BUTTONS) {
    for (let y = y0; y < Math.min(y1, h); y++) {
      const a = (y * w + x0 - 1) * 4;
      const b = (y * w + Math.min(x1, w - 1)) * 4;
      for (let x = x0; x < x1 && x < w; x++) {
        const k = (y * w + x) * 4;
        const t = (x - x0 + 1) / (x1 - x0 + 1);
        for (let ch = 0; ch < 3; ch++) d[k + ch] = Math.round(d[a + ch] + (d[b + ch] - d[a + ch]) * t);
      }
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}
