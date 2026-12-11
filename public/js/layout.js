// The two layouts. The original's: the picture in the top 436 rows of an 800 × 600 screen, and under it a black band
// with the text window and the command bar. Wide: the 800 × 436 picture alone, enlarged to the window, with the text
// window, the choice box, the portraits and the command bar moved up onto its bottom rows, all by the same 164 rows
// the band was tall. The renderer draws them moved (render.js) and the page gives the game the pointer moved back
// (main.js), both from WIDE, so what is drawn is what is hit.
//
// Only story scenes are wide: the start panel, the system panel, the album and the Pause Panel are 600 rows tall, and
// the title, the album and the staff roll use the whole screen, so they are drawn as the original has them.
import { isStory } from './records.js';

export const WIDE = { h: 436, shift: -164, window: 0.86 }; // `window`: how solid the text window is over the picture

/** Whether the frame about to be drawn is a wide one. */
export function isWide(game, settings, panel) {
  if (!game || settings.get('layout') !== 'wide' || panel.active) return false;
  if (game.startPanel.state !== 0 || game.systemPanel.state !== 0 || game.album.shown()) return false;
  return isStory(game.program?.stem);
}

// ---- the Pause Panel on a phone ----
//
// The Pause Panel is drawn on the game's 800 × 600 picture, where a row is 29 rows tall. On a phone that picture is
// 375 px wide or so and a row comes to 14 px, too small for a finger. So where the screen is worked by touch and a
// row would be under 44 px, the panel is drawn in a second form on a canvas of its own, as large as the screen and
// in the screen's own pixels: the same chassis put together again from the album panel's pieces (panel-art.js), its
// plate naming the page, one screen with rows a finger can hit, a Back plate, and the album's switches and digits.
//
// This file says where everything in that form goes; pause-panel.js draws it and takes its taps from the same
// numbers, so what is drawn is what is hit.

export const PHONE = { tap: 44, maxW: 640, maxH: 920 };
const DESK_ROW = 29; // the desktop panel's rows (pause-panel.js)
// the album panel's pieces, in its own pixels: the plate cut short, the top band, the switches' housing
const PLATE_W = 279;
const TOP_H = 49;
const HOUSING = { w: 342, h: 103, prev: [10, 120], next: [210, 128], digits: [144, 168], digitY: 30 };
const BAND = { left: 10, top: 9, right: 10, bottom: 10 }; // the screen's frame

/** Whether the Pause Panel is to be the phone's: worked by touch, on a screen where the desktop's rows are small. */
export function wantsPhonePanel(stageW, stageH, touch) {
  if (!touch) return false;
  const frameW = Math.min(stageW, (stageH * 4) / 3);
  return (DESK_ROW * frameW) / 800 < PHONE.tap;
}

/**
 * Where the phone's panel has its parts on a canvas `W` × `H` (CSS pixels): the panel itself (`x y w h`), its
 * bands, the screen and its frame, the rows, and each control's box, which is both where it is drawn and where a
 * tap counts. `ft` and `fb` are how much the top and bottom bands' art is scaled.
 */
export function phoneLayout(W, H) {
  const w = Math.min(W, PHONE.maxW);
  const h = Math.min(H, PHONE.maxH);
  const x = Math.floor((W - w) / 2);
  const y = Math.floor((H - h) / 2);
  const short = h < 500; // a phone on its side: the bands give their height to the rows
  const closeW = 48;
  const backW = 92;
  const ft = Math.min(1, (w - closeW - 12) / PLATE_W, short ? PHONE.tap / TOP_H : 1);
  const top = Math.max(PHONE.tap, Math.round(TOP_H * ft));
  const fb = Math.max(0.47, Math.min(short ? 0.5 : 0.8, (w - backW - 26) / HOUSING.w));
  const bottom = Math.round(HOUSING.h * fb);
  const bandY = y + h - bottom;
  const hx = x + w - HOUSING.w * fb;
  const frame = { x: x + 8, y: y + top, w: w - 16, h: h - top - bottom };
  const screen = { x: frame.x + BAND.left, y: frame.y + BAND.top, w: frame.w - BAND.left - BAND.right, h: frame.h - BAND.top - BAND.bottom };
  const pad = 6;
  const room = screen.h - pad * 2;
  const easy = Math.floor(room / 48); // roomier rows where the longest list (11 rows) still fits whole
  const shown = easy >= 11 ? easy : Math.max(1, Math.floor(room / PHONE.tap));
  const pitch = Math.min(52, Math.floor(room / shown)); // the rows that fit share the height
  return {
    x, y, w, h, short, ft, fb, top, bottom, frame, screen,
    close: { x: x + w - closeW - 4, y, w: closeW, h: top },
    back: { x: x + 10, y: bandY + (bottom - PHONE.tap) / 2, w: backW, h: PHONE.tap },
    housing: { x: hx, y: bandY, w: HOUSING.w * fb, h: bottom },
    prev: { x: hx + HOUSING.prev[0] * fb, y: bandY, w: HOUSING.prev[1] * fb, h: bottom },
    next: { x: hx + HOUSING.next[0] * fb, y: bandY, w: HOUSING.next[1] * fb, h: bottom },
    digits: HOUSING.digits.map((dx) => ({ x: hx + dx * fb, y: bandY + HOUSING.digitY * fb, w: 24 * fb, h: 32 * fb })),
    row: { x: screen.x + 4, w: screen.w - 8, top: screen.y + pad, bottom: screen.y + screen.h - pad, pitch },
    body: { x: screen.x + 14, y: screen.y + 10, w: screen.w - 28, h: screen.h - 20 },
  };
}
