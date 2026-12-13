// A picture may come with more pixels than the game gives it: an upscaled scene is 1600 × 872 where the game's is
// 800 × 436 (server/store.mjs, PACK_DIR). The game places and cuts its pictures in its own pixels, so each picture
// that comes larger carries how many of its pixels go to one of the game's (assets.js sets it as the picture
// arrives, from the size the catalog gives), and what draws a picture or asks its size goes through here.
// A picture nothing was set for is the game's own size: the menus' art, a canvas the page made.
const scales = new WeakMap();

/** How many of the picture's pixels there are to one of the game's, each way. */
export const scaleOf = (img) => scales.get(img) || 1;

/** Marks `img` as having `scale` of its pixels to one of the game's, and gives it back. */
export function sized(img, scale) {
  if (img && scale && scale !== 1) scales.set(img, scale);
  return img;
}

/** A picture's width and height in the game's pixels. */
export const widthOf = (img) => img.width / scaleOf(img);
export const heightOf = (img) => img.height / scaleOf(img);

/**
 * drawImage, in the game's pixels whatever the picture's own: `paint(g, img, x, y)` the whole picture at its
 * size in the game, `paint(g, img, x, y, w, h)` the whole of it in a box, and
 * `paint(g, img, sx, sy, sw, sh, dx, dy, dw, dh)` a part of it, cut where the game counts.
 */
export function paint(g, img, ...at) {
  if (!img.width) return; // a picture the cache dropped and closed (assets.js, trim): drawing it would throw
  const f = scaleOf(img);
  if (at.length === 2) g.drawImage(img, at[0], at[1], img.width / f, img.height / f);
  else if (at.length === 4) g.drawImage(img, at[0], at[1], at[2], at[3]);
  else g.drawImage(img, at[0] * f, at[1] * f, at[2] * f, at[3] * f, at[4], at[5], at[6], at[7]);
}
