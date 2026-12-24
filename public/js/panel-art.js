// The art of the port's own panels, made from the game's. The original has no pause, so the Pause Panel is the
// port's; it is built on the album panel's picture (`albm01`), the one panel of the game that is a screen in a
// frame, so it looks and slides in as the game's panels do:
//   - the plate reads PAUSE PANEL: ALBUM is taken out of the plate as lettering.js takes Japanese out, and the new
//     words are set in its place, in the Russian copy's art in its own bold sans face;
//   - one large screen for lists, made by joining the album's nine: their frames' outer edges are carried across
//     the gaps between them, and the inside is a display's dark ground, which pause-panel.js draws on;
//   - the black round the panel is made clear, so the scene shows behind it.
// And where the two tabs at the window's top edge go (pause-panel.js draws them).
import { erase } from './lettering.js';
import { paint, scaleOf, sized, widthOf } from './picture-size.js';
// The places below are in the game's pixels. An upscaled album panel has `f` pixels to each (picture-size.js): what
// is made from it here is made at its size, marked with `f`, and cut and placed in the game's pixels through `paint`.

/** The big screen joining the album's nine openings. */
export const SCREEN = { x: 49, y: 80, w: 706, h: 402 };
export const GROUND = [6, 9, 7]; // the screen's ground: a display switched on, near black

// The plate's lettering: the box the old words are taken out of, and how the new ones are set.
const PLATE = { box: [16, 27, 250, 62], japanese: 'dark' };
const PLATE_TEXT = { x: 19, base: 58, maxW: 226, px: 37 };
const SERIF_FACE = { font: '"Times New Roman", Times, "Liberation Serif", serif', ink: 'rgb(75,74,66)' };
const PLATE_FACE = {
  en: SERIF_FACE,
  es: { ...SERIF_FACE, px: 34 }, // MENÚ PRINCIPAL at the full size ran into the small print beside it
  pt: { ...SERIF_FACE, px: 32 }, // PAINEL DE PAUSA and MENU PRINCIPAL at the full size ran into the small print beside them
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

/** The nine screens joined into one, in a picture `w` wide with `f` pixels to one of the game's. */
function joinScreens(d, w, f = 1) {
  const all = (range) => range.map((v) => v * f);
  const copy = (x, y, fx, fy) => {
    const k = (y * w + x) * 4;
    const f = (fy * w + fx) * 4;
    d[k] = d[f]; d[k + 1] = d[f + 1]; d[k + 2] = d[f + 2];
  };
  for (const [y0, y1] of [BAND.top, BAND.bottom].map(all)) for (const [x0, x1] of GAPS_X.map(all)) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) copy(x, y, SAMPLE.x * f, y);
  for (const [x0, x1] of [BAND.left, BAND.right].map(all)) for (const [y0, y1] of GAPS_Y.map(all)) for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) copy(x, y, x, SAMPLE.y * f);
  for (let y = SCREEN.y * f; y < (SCREEN.y + SCREEN.h) * f; y++) {
    for (let x = SCREEN.x * f; x < (SCREEN.x + SCREEN.w) * f; x++) {
      const k = (y * w + x) * 4;
      d[k] = GROUND[0]; d[k + 1] = GROUND[1]; d[k + 2] = GROUND[2];
    }
  }
}

/** Sets `text` on the plate in `face`, where ALBUM PANEL was, on a canvas whose units are the game's pixels. */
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
 * Join the album's nine screens. Keep a bare plate for the phone and letter it for desktop.
 */
export function makeChassis(albm, lang, text) {
  const f = scaleOf(albm);
  const { width: w, height: h } = albm;
  const screen = canvasOf(w, h);
  const g = screen.getContext('2d', { willReadFrequently: true });
  g.drawImage(albm, 0, 0);
  const image = g.getImageData(0, 0, w, h);
  erase(image.data, w, h, { ...PLATE, box: PLATE.box.map((v) => v * f) }, f);
  clearOutside(image.data, w, h);
  const face = PLATE_FACE[lang] || PLATE_FACE.en;
  joinScreens(image.data, w, f);
  const plain = canvasOf(w, h);
  plain.getContext('2d').putImageData(image, 0, 0);
  g.putImageData(image, 0, 0);
  g.scale(f, f);
  letterPlate(g, face, text);
  return { screen: sized(screen, f), plain: sized(plain, f) };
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
  es: PLATE_FACE.es,
  pt: PLATE_FACE.pt,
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
  const f = scaleOf(plain);
  const c = canvasOf((pw + ew) * f, th * f);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.scale(f, f);
  paint(g, plain, px, ty, pw, th, 0, 0, pw, th);
  // Where ALBUM PANEL was, faint marks are left that the desktop's PAUSE PANEL covers; a short name (HINT) would
  // not, so each row there is laid again: the plate's white at its near end, on to its tone past the old lettering.
  const [x0, y0, x1, y1] = [PLATE.box[0] - px + 6, PLATE.box[1] - ty, PLATE.box[2] - px + 2, PLATE.box[3] - ty].map((v) => v * f);
  const box = g.getImageData(x0, y0, x1 - x0, y1 - y0); // pixels are read and put back in the canvas's own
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
  paint(g, plain, ex, ty, ew, th, pw, 0, ew, th);
  return sized(c, f);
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
    if (c1 > a && d > b) paint(g, plain, sx, sy, sw, sh, a, b, c1 - a, d - b);
  };
  const { x, y, w, h, top, bottom, ft, frame: f, screen } = lay;
  const right = x + w;
  // the screen and its frame
  g.fillStyle = `rgb(${GROUND.join(',')})`;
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
  paint(g, plate, snap(x), snap(y), snap(x + widthOf(plate) * ft) - snap(x), snap(y + top) - snap(y));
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

// The two tabs that hang from the window's top edge, at its right corner (layout.js, `strip`): where each is in the
// strip's 800 columns, and how far the strip comes down.
export const STRIP = { h: 34, pause: { x: 536, y: 0, w: 108, h: 28 }, full: { x: 650, y: 0, w: 136, h: 28 } };
