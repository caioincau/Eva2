// The page's icon: Asuka's face, cut from one of the game's own portraits of her (fc013 in FACE: in her school
// uniform, blushing and looking aside; the owner's pick), as the rest of the game's pictures come from the game's
// files. Made in the page, so the port carries no copy of it: the tab's icon, and the one a phone puts on its home
// screen. The first game's port has Rei's, so the two tell apart in a row of tabs.
import { at } from './site.js';

const FACE = 'fc013';
// The face alone, from her brows to her chin and no wider than her cheeks, so that it still reads at a tab's 16
// pixels. As shares of the portrait: it is 120 x 130 in the game's files and twice that where the server has the
// upscaled one, and the cut is the same of either.
const CROP = { x: 25 / 120, y: 47 / 130, size: 76 / 120 };

function linkTo(rel, href) {
  let link = document.querySelector(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    document.head.append(link);
  }
  link.type = 'image/png';
  link.href = href;
}

/** Sets the icons once the face is in; a face that does not come leaves the page without one. */
export async function setIcon() {
  const img = new Image();
  img.src = at(`/api/face/en/${FACE}`);
  await img.decode();
  const side = CROP.size * img.naturalWidth;
  const made = (n) => {
    const c = document.createElement('canvas');
    c.width = n;
    c.height = n;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, CROP.x * img.naturalWidth, CROP.y * img.naturalHeight, side, side, 0, 0, n, n);
    return c.toDataURL('image/png');
  };
  linkTo('icon', made(64));
  linkTo('apple-touch-icon', made(180));
}
