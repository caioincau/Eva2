// The edge of a figure that a two-level mask cuts out, in the upscaled pictures (pack-pictures.mjs, verify.mjs).
//
// Most masks are soft at the edge, and an upscaler makes a clean line of such a figure. Five are not: each pixel
// of theirs is solid or clear (`c010a1`, the two running to school, three trees and a dot). The figure under such
// a mask is drawn on black with a row of the scene's own colour along its outline, pixel by pixel, which at the
// game's size reads as a smooth edge. An upscaler takes that row for detail: it comes out as hard light beads
// between black teeth, twice the size, and the mask keeps its staircase, so the edge is a saw.
//
// The repair is the game's own edge at twice the size. Within WHOLE of the game's pixels of the mask's edge the
// packed mask is the game's, smoothed to size, and the packed picture is the game's figure smoothed the same way:
// its colour times its mask, smoothed, then divided by the smoothed mask, so that the black it is drawn on does
// not come into the rim. Laid over a scene the two give what the game's own picture gives, smoothed to that size.
// From WHOLE to NONE the upscaler's pixels come back in, and past NONE both are the upscaler's. The rim's colour
// is carried SPREAD pixels past the mask, so that packing at a quality does not pull the black ground into it.

export const FACTOR = 2;
export const WHOLE = 1.5; // the game's pixels from the edge within which the edge is all the game's
export const NONE = 3; // and from where it is all the upscaler's: its beads reach 2.5 in
const SPREAD = 6; // packed pixels

/** Whether `mask` ({ width, height, rgba }) is two-level: every pixel pure black (solid) or pure white (clear). */
export function twoLevel(mask) {
  const d = mask.rgba;
  for (let i = 0; i < d.length; i += 4) {
    if ((d[i] !== 0 && d[i] !== 255) || d[i + 1] !== d[i] || d[i + 2] !== d[i]) return false;
  }
  return true;
}

/** `src` (w x h, one number a pixel) at twice the size each way: Catmull-Rom (`cubic`) or linear, edges repeated. */
function twice(src, w, h, cubic) {
  // a new pixel lies a quarter of an old one to either side of an old pixel's middle
  const taps = cubic
    ? [[-2, -0.0234375], [-1, 0.2265625], [0, 0.8671875], [1, -0.0703125]] // 0.75 of the way from the one before
    : [[-1, 0.25], [0, 0.75]];
  /** One pass: `lines` lines of `n` pixels, a line's pixels `step` apart and its first at `first(l)`, read from `from` and written twice as long to `out` in the same way. */
  const pass = (from, out, n, lines, step, first, firstOut) => {
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < n; i++) {
        let even = 0;
        let odd = 0;
        for (const [k, wgt] of taps) {
          even += wgt * from[first(l) + Math.min(n - 1, Math.max(0, i + k)) * step.from];
          odd += wgt * from[first(l) + Math.min(n - 1, Math.max(0, i - k)) * step.from];
        }
        out[firstOut(l) + 2 * i * step.out] = even;
        out[firstOut(l) + (2 * i + 1) * step.out] = odd;
      }
    }
    return out;
  };
  // along the rows: w x h to 2w x h; then down the columns: 2w x h to 2w x 2h
  const wide = pass(src, new Float32Array(2 * w * h), w, h, { from: 1, out: 1 }, (y) => y * w, (y) => y * 2 * w);
  return pass(wide, new Float32Array(4 * w * h), h, 2 * w, { from: 2 * w, out: 2 * w }, (x) => x, (x) => x);
}

/**
 * How much of the game's edge each packed pixel takes, 0 to 1, for a two-level `mask`: 1 within WHOLE of a pixel
 * that has a neighbour of the other level, none past NONE. Null if the mask has no edge.
 */
export function edgeWeight(mask) {
  const { width: w, height: h, rgba } = mask;
  const far = new Float32Array(w * h).fill(Infinity);
  const reach = Math.ceil(NONE);
  let edges = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = rgba[(y * w + x) * 4];
      const edge = (x > 0 && rgba[(y * w + x - 1) * 4] !== v) || (x < w - 1 && rgba[(y * w + x + 1) * 4] !== v)
        || (y > 0 && rgba[((y - 1) * w + x) * 4] !== v) || (y < h - 1 && rgba[((y + 1) * w + x) * 4] !== v);
      if (!edge) continue;
      edges++;
      for (let j = Math.max(0, y - reach); j <= Math.min(h - 1, y + reach); j++) {
        for (let i = Math.max(0, x - reach); i <= Math.min(w - 1, x + reach); i++) {
          const d = Math.hypot(i - x, j - y);
          if (d < far[j * w + i]) far[j * w + i] = d;
        }
      }
    }
  }
  if (!edges) return null;
  const part = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) part[i] = Math.min(1, Math.max(0, (NONE - far[i]) / (NONE - WHOLE)));
  const big = twice(part, w, h, false);
  for (let i = 0; i < big.length; i++) big[i] = Math.min(1, Math.max(0, big[i]));
  return big;
}

/** How solid each packed pixel of the game's own mask is, smoothed to size: 0 clear to 1 solid. */
function solidity(mask) {
  const { width: w, height: h, rgba } = mask;
  const a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = 1 - rgba[i * 4] / 255;
  const big = twice(a, w, h, true);
  for (let i = 0; i < big.length; i++) big[i] = Math.min(1, Math.max(0, big[i]));
  return big;
}

/** The packed mask: `bigMask`, the upscaler's (grey), with the game's own `mask` smoothed to size along its edge. */
export function smoothedMask(mask, bigMask, weight = edgeWeight(mask)) {
  if (!weight) return bigMask;
  const solid = solidity(mask);
  const rgba = Buffer.from(bigMask.rgba);
  for (let i = 0; i < weight.length; i++) {
    const k = weight[i];
    if (!k) continue;
    const v = Math.round(k * 255 * (1 - solid[i]) + (1 - k) * bigMask.rgba[i * 4]);
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
  }
  return { ...bigMask, rgba };
}

/** The packed picture: `big`, the upscaler's, with the game's own figure (`pic` through `mask`) smoothed to size along its edge. */
export function smoothedPicture(pic, mask, big, weight = edgeWeight(mask)) {
  if (!weight) return big;
  const { width: w, height: h } = pic;
  const W = w * FACTOR;
  const H = h * FACTOR;
  const solid = solidity(mask);
  // the figure's colour where it is at all solid: its colour times its mask, smoothed, over the mask smoothed
  const col = [0, 1, 2].map((c) => {
    const part = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) part[i] = mask.rgba[i * 4] ? 0 : pic.rgba[i * 4 + c];
    return twice(part, w, h, true);
  });
  let have = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!weight[i] || solid[i] <= 1 / 255) continue;
    have[i] = 1;
    for (const c of col) c[i] = Math.min(255, Math.max(0, c[i] / solid[i]));
  }
  // and past it, the mean of the neighbours that have a colour, a pixel further each time
  for (let n = 0; n < SPREAD; n++) {
    const next = Uint8Array.from(have);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (have[i] || !weight[i]) continue;
        let count = 0;
        const sum = [0, 0, 0];
        for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) {
            const k = v * W + u;
            if (!have[k]) continue;
            count++;
            for (let c = 0; c < 3; c++) sum[c] += col[c][k];
          }
        }
        if (!count) continue;
        next[i] = 2; // from the next round on: its colour is not read in this one
        for (let c = 0; c < 3; c++) col[c][i] = sum[c] / count;
      }
    }
    have = next;
  }
  const rgba = Buffer.from(big.rgba);
  for (let i = 0; i < W * H; i++) {
    const k = weight[i];
    if (!k || !have[i]) continue;
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(k * col[c][i] + (1 - k) * big.rgba[i * 4 + c]);
    rgba[i * 4 + 3] = 255;
  }
  return { ...big, rgba };
}

/**
 * How far a packed figure's edge is from the game's own: the packed picture through the packed mask over a ground
 * of one colour, against the game's picture through its mask over the same ground and smoothed to size; the mean
 * difference, in levels, over the pixels where the edge is all the game's. Null if the mask has no edge.
 */
export function edgeFault(pic, mask, bigPic, bigMask, ground = [150, 200, 255]) {
  const weight = edgeWeight(mask);
  if (!weight) return null;
  const { width: w, height: h } = pic;
  let sum = 0;
  let n = 0;
  const want = [0, 1, 2].map((c) => {
    const laid = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) laid[i] = mask.rgba[i * 4] ? ground[c] : pic.rgba[i * 4 + c];
    return twice(laid, w, h, true);
  });
  for (let i = 0; i < weight.length; i++) {
    if (weight[i] < 1) continue;
    const clear = bigMask.rgba[i * 4] / 255;
    for (let c = 0; c < 3; c++) {
      sum += Math.abs(bigPic.rgba[i * 4 + c] * (1 - clear) + ground[c] * clear - Math.min(255, Math.max(0, want[c][i])));
    }
    n += 3;
  }
  return n ? sum / n : null;
}
