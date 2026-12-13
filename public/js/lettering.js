// English over the menu art's Japanese-only labels: the port's, as the first port letters its menus. The English
// copy kept the original's Japanese menu art. Most of its Japanese stands beside English the art already has (見る
// under "command: look", 開始 by START, 記録 by SAVE, システム by SYSTEM) and stays. Three labels have none:
//   終了 (End) under the End switch, on the command bar (syspnl01, with the top of its plate in the switch's frames
//        syspen01–14 and syspend1–3) and on the system panel (spanel, and the frames spands01–14, spandsop,
//        spandscl and spandsdn);
//   音声出力 (sound out) and 文字送り遅延 (text delay), over the system panel's knobs (spanel).
// Each picture is lettered on its own as it arrives from the English copy (the Russian copy has its own lettering
// in all of them, data/picture-differences.json):
//   - the Japanese strokes are taken out, each row carried across them from the plate on either side, so the
//     shadow the switch casts on the plate stays;
//   - the English is set in the same place in every picture that holds part of a plate, so a frame lines up with
//     the plate under it, and shaded as the plate is: where the plate is darker than its lit white, so is the ink.

const SERIF = '"Times New Roman", Times, "Liberation Serif", serif';

/** Names `stem01` … `stemNN`. */
const run = (stem, n) => Array.from({ length: n }, (_, i) => `${stem}${String(i + 1).padStart(2, '0')}`);

// The plates, in the coordinates of the picture that holds them: `box` is the inside of the border [x0, y0, x1, y1),
// `japanese` how to tell the Japanese strokes from the plate, `ink` the English's colour where the plate is lit
// `lit`, and `px` its size at most.
const END_PANEL = { box: [652, 245, 744, 273], japanese: 'red', ink: [146, 28, 30], lit: [214, 214, 202], text: 'END', px: 23 };
const END_BAR = { box: [142, 113, 200, 129], japanese: 'red', ink: [146, 28, 30], lit: [214, 214, 202], text: 'END', px: 15 };
const KNOB = { japanese: 'dark', ink: [24, 24, 24], lit: [236, 236, 226], px: 15 };
const SOUND = { ...KNOB, box: [658, 302, 742, 320], text: 'SOUND' };
const TEXT_DELAY = { ...KNOB, box: [658, 420, 742, 438], text: 'TEXT DELAY' };

/** A plate as a frame drawn at (dx, dy) on the picture holding it sees it. */
const shifted = (p, dx, dy) => ({ ...p, box: [p.box[0] - dx, p.box[1] - dy, p.box[2] - dx, p.box[3] - dy] });

const PLATES = new Map([
  ['spanel', [END_PANEL, SOUND, TEXT_DELAY]],
  ['syspnl01', [END_BAR]],
  // the panel's End switch is drawn at (646, 88) and keyed on black; the bar's at (125, 18) of syspnl01
  ...[...run('spands', 14), 'spandsop', 'spandscl', 'spandsdn'].map((n) => [n, [{ ...shifted(END_PANEL, 646, 88), key: true }]]),
  ...[...run('syspen', 14), 'syspend1', 'syspend2', 'syspend3'].map((n) => [n, [shifted(END_BAR, 125, 18)]]),
]);

/** The menu pictures lettered in English. */
export const LETTERED = [...PLATES.keys()];

const isLettered = (name) => PLATES.has(String(name).toLowerCase());

/** Whether a pixel of the plate is a stroke of the Japanese. */
const STROKE = {
  red: (r, g, b) => r - (g + b) / 2 > 18,
  dark: (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b < 170,
};

/**
 * The Japanese of one plate taken out of `d` (RGBA, `w` wide, `h` high), row by row. `reach`: how many pixels
 * round a stroke its edge blends into the plate, which is one of the game's pixels (an upscaled picture's two).
 */
function erase(d, w, h, plate, reach = 1) {
  const [x0, y0, x1, y1] = plate.box;
  const stroke = STROKE[plate.japanese];
  const keyed = (k) => plate.key && d[k] === 0 && d[k + 1] === 0 && d[k + 2] === 0;
  const inside = (x, y) => x >= Math.max(0, x0) && x < Math.min(w, x1) && y >= Math.max(0, y0) && y < Math.min(h, y1);
  // the strokes, and one pixel round them, where their edges blend into the plate
  const marked = new Set();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!inside(x, y)) continue;
      const k = (y * w + x) * 4;
      if (keyed(k) || !stroke(d[k], d[k + 1], d[k + 2])) continue;
      for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) if (inside(x + u, y + v) && !keyed(((y + v) * w + x + u) * 4)) marked.add((y + v) * w + x + u);
    }
  }
  for (let y = y0; y < y1; y++) {
    let x = x0;
    while (x < x1) {
      if (!inside(x, y) || !marked.has(y * w + x)) {
        x++;
        continue;
      }
      let e = x;
      while (e < x1 && inside(e, y) && marked.has(y * w + e)) e++;
      // the plate on either side of the run: carried across it, or from the side there is
      const left = inside(x - 1, y) && !keyed((y * w + x - 1) * 4) ? (y * w + x - 1) * 4 : null;
      const right = inside(e, y) && !keyed((y * w + e) * 4) ? (y * w + e) * 4 : null;
      const up = (y - 1) * w;
      for (let u = x; u < e; u++) {
        const k = (y * w + u) * 4;
        for (let c = 0; c < 3; c++) {
          let v;
          if (left !== null && right !== null) v = d[left + c] + ((d[right + c] - d[left + c]) * (u - x + 1)) / (e - x + 1);
          else if (left !== null || right !== null) v = d[(left ?? right) + c];
          else v = inside(u, y - 1) ? d[(up + u) * 4 + c] : d[k + c]; // a row all strokes: the row above
          d[k + c] = Math.round(v);
        }
      }
      x = e;
    }
  }
}

/**
 * The English of one plate set on `d`: coverage from `g` (a scratch canvas), shaded by the plate under it. `f`: the
 * picture's pixels to one of the game's; the plate's box and size are in the picture's own.
 */
function set(d, w, h, plate, g, f = 1) {
  const [x0, y0, x1, y1] = plate.box;
  const bw = x1 - x0;
  const bh = y1 - y0;
  let px = plate.px;
  const fontAt = (n) => `700 ${n}px ${SERIF}`;
  g.font = fontAt(px);
  while (px > 8 * f && g.measureText(plate.text).width > bw - 10 * f) g.font = fontAt(px -= f);
  const m = g.measureText(plate.text);
  const cap = g.measureText('E').actualBoundingBoxAscent;
  // whole pixels from the plate's corner, so every picture holding the plate sets the same pixels
  const tx = Math.round((bw - m.width) / 2);
  const ty = Math.round((bh + cap) / 2);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  g.fillText(plate.text, tx, ty);
  const cover = g.getImageData(0, 0, bw, bh).data;
  for (let v = 0; v < bh; v++) {
    for (let u = 0; u < bw; u++) {
      const a = cover[(v * bw + u) * 4 + 3] / 255;
      const x = x0 + u;
      const y = y0 + v;
      if (!a || x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = (y * w + x) * 4;
      if (plate.key && d[k] === 0 && d[k + 1] === 0 && d[k + 2] === 0) continue; // the key colour: not drawn
      for (let c = 0; c < 3; c++) d[k + c] = Math.max(1, Math.round(d[k + c] * (1 - a + (a * plate.ink[c]) / plate.lit[c])));
    }
  }
}

/** A plate in the pixels of a picture that has `f` of them to one of the game's. */
const scaled = (p, f) => (f === 1 ? p : { ...p, box: p.box.map((v) => v * f), px: p.px * f });

/**
 * The picture with its labels in English, or the picture itself when it has none. `f`: its pixels to one of the
 * game's (picture-size.js); the lettering is laid out in the game's pixels and set in the picture's.
 */
export async function letter(name, bitmap, f = 1) {
  const plates = PLATES.get(String(name).toLowerCase())?.map((p) => scaled(p, f));
  if (!plates) return bitmap;
  await document.fonts?.load?.(`700 16px ${SERIF}`);
  const { width: w, height: h } = bitmap;
  const canvas = new OffscreenCanvas(w, h);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(bitmap, 0, 0);
  const image = c.getImageData(0, 0, w, h);
  const scratch = new OffscreenCanvas(256 * f, 64 * f).getContext('2d', { willReadFrequently: true });
  for (const plate of plates) {
    erase(image.data, w, h, plate, f);
    set(image.data, w, h, plate, scratch, f);
  }
  c.putImageData(image, 0, 0);
  bitmap.close?.();
  return createImageBitmap(canvas);
}

export { isLettered, erase };
