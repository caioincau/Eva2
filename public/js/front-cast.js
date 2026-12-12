// On wide screens Shinji and Rei stand at the left of the start page (c134b) and Asuka at the right (c031b2). Asuka on
// the deck chair (c170b) is at the page's foot at every width (css/site.css, .cast and .lounge).
//
// The pictures come from the player's copy. Both of Asuka's are cut-outs with the game's own masks. Shinji and Rei's is
// a whole scene, so its outline is the port's own, black where they are as in the game's masks (docs/engine-spec.md,
// Masks). `at` crops the picture and its mask together. All three are drawn smaller than they are shown, which the
// browser would blur, so they are first made twice the size, `doubled` times over, along the lines of the drawing
// (enlarge, below).

const WIDE = '(min-width: 1240px)'; // the same in css/site.css
const CAST = [
  { look: 'cast left', name: 'c134b', mask: '/img/c134b-outline.png', at: [268, 16, 204, 420], doubled: 2 },
  { look: 'cast right', name: 'c031b2', mask: '/api/img/en/c031b2m', at: [0, 46, 238, 390], doubled: 2 },
];
const LOUNGE = { look: 'lounge', name: 'c170b', mask: '/api/img/en/c170bm', at: [0, 150, 800, 286], doubled: 1 };

/** The pixels of a picture's part `x, y, w, h`. */
const pixels = async (url, [x, y, w, h]) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, -x, -y);
  return g.getImageData(0, 0, w, h);
};

/**
 * Twice the size, by the 2xBR rules (Hyllian): where the pixels around a pixel's corner show an edge running across
 * it, that quarter takes the colour from over the edge, whole or in part, so a slanted line stays a line and not a
 * staircase; everywhere else the pixel is doubled as it is.
 */
function enlarge({ data, width: w, height: h }) {
  const px = new Uint32Array(data.buffer, data.byteOffset, w * h);
  const out = new Uint32Array(w * h * 4);
  const apart = (a, b) => { // how different two colours look: brightness first
    if (a === b) return 0;
    const r = (a & 255) - (b & 255);
    const g = ((a >> 8) & 255) - ((b >> 8) & 255);
    const u = ((a >> 16) & 255) - ((b >> 16) & 255);
    const y = 0.299 * r + 0.587 * g + 0.114 * u;
    return 48 * Math.abs(y) + 7 * Math.abs(0.493 * (u - y)) + 6 * Math.abs(0.877 * (r - y));
  };
  const alike = (a, b) => apart(a, b) < 700;
  const mix = (a, b, t) => { // t of b over a
    let v = 0;
    for (let s = 0; s < 32; s += 8) v |= Math.round(((a >>> s) & 255) * (1 - t) + ((b >>> s) & 255) * t) << s;
    return v >>> 0;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * 2 * w + x) * 2;
      const here = px[y * w + x];
      const left = x > 0 && px[y * w + x - 1] !== here;
      const right = x < w - 1 && px[y * w + x + 1] !== here;
      const up = y > 0 && px[(y - 1) * w + x] !== here;
      const down = y < h - 1 && px[(y + 1) * w + x] !== here;
      if (!((left || right) && (up || down))) { // no corner of it lies on an edge: most of the picture
        out[o] = out[o + 1] = out[o + 2 * w] = out[o + 2 * w + 1] = here;
        continue;
      }
      const at = (dx, dy) => px[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))];
      const E = at(0, 0);
      const q = [E, E, E, E]; // top left, top right, bottom right, bottom left
      for (let turn = 0; turn < 4; turn++) { // each corner in turn, seen as the bottom right one
        const n = (dx, dy) => (turn === 0 ? at(dx, dy) : turn === 1 ? at(-dy, dx) : turn === 2 ? at(-dx, -dy) : at(dy, -dx));
        const F = n(1, 0);
        const H = n(0, 1);
        if (E === F || E === H) continue;
        const B = n(0, -1);
        const C = n(1, -1);
        const D = n(-1, 0);
        const G = n(-1, 1);
        const I = n(1, 1);
        const along = apart(E, C) + apart(E, G) + apart(I, n(0, 2)) + apart(I, n(2, 0)) + 4 * apart(H, F);
        const across = apart(H, D) + apart(H, n(1, 2)) + apart(F, n(2, 1)) + apart(F, B) + 4 * apart(E, I);
        if (along > across) continue;
        const over = apart(E, F) <= apart(E, H) ? F : H;
        const corner = (2 + turn) % 4;
        const below = (3 + turn) % 4; // the quarter beside it along the bottom
        const above = (1 + turn) % 4; // and up the side
        const clear = along < across && ((!alike(F, B) && !alike(H, D))
          || (alike(E, I) && !alike(F, n(2, 1)) && !alike(H, n(1, 2))) || alike(E, G) || alike(E, C));
        const flat = clear && 2 * apart(F, G) <= apart(H, C) && E !== G && D !== G;
        const steep = clear && apart(F, G) >= 2 * apart(H, C) && E !== C && B !== C;
        q[corner] = mix(q[corner], over, flat && steep ? 7 / 8 : flat || steep ? 3 / 4 : 1 / 2);
        if (flat) q[below] = mix(q[below], over, 1 / 4);
        if (steep) q[above] = mix(q[above], over, 1 / 4);
      }
      out[o] = q[0];
      out[o + 1] = q[1];
      out[o + 2 * w + 1] = q[2];
      out[o + 2 * w] = q[3];
    }
  }
  return new ImageData(new Uint8ClampedArray(out.buffer), w * 2, h * 2);
}

const pause = () => new Promise((done) => setTimeout(done));

async function figure({ look, name, mask, at, doubled }) {
  let [pic, outline] = await Promise.all([pixels(`/api/img/en/${name}`, at), pixels(mask, at)]);
  for (let i = 0; i < doubled; i++) { // in steps, so that the page answers between them
    pic = enlarge(pic);
    await pause();
    outline = enlarge(outline);
    await pause();
  }
  for (let i = 0; i < pic.data.length; i += 4) pic.data[i + 3] = 255 - outline.data[i];
  const c = document.createElement('canvas');
  c.className = look;
  c.setAttribute('aria-hidden', 'true');
  c.width = pic.width;
  c.height = pic.height;
  c.getContext('2d').putImageData(pic, 0, 0);
  return c;
}

/** Load the deck chair at any width and the standing figures the first time the window is wide enough. */
export function initCast(front) {
  const wide = matchMedia(WIDE);
  const sides = async () => {
    if (!wide.matches) return;
    wide.removeEventListener('change', sides);
    await Promise.all(CAST.map(figure)).then((both) => front.prepend(...both)).catch(() => {});
  };
  wide.addEventListener('change', sides);
  sides().then(() => figure(LOUNGE)).then((asuka) => front.append(asuka)).catch(() => {});
}
