// Where everything goes on the page. The game was made for an 800 × 600 screen, and stretched to a screen of today
// all of it grows together: letters twice a page's, panels as tall as the display, art enlarged three or four times
// and soft. So the page gives the game two sizes instead of one. The picture (800 × 436) is as large as the window
// allows. Everything worked or read (the text window, the choice box, the portraits, the command bar, the panels and
// the strip) has a size of its own, `u` of the page's pixels to one of the game's: the original's own where the
// screen has room, a whole number of the display's pixels, so that the art is shown pixel for pixel, as it was made.
// On a small screen (a phone, a small window) there is no room to spare and `u` is what fits, as it always was.
//
// The two layouts differ in where the band's things stand. The original's: the picture above, and under it the black
// band with the text window and the command bar, the picture as large as leaves room for the band. Wide: the picture
// as large as the window, and the band's things on its bottom rows.
//
// The renderer draws by these numbers (render.js) and the page gives the game the pointer through them backwards
// (main.js), so what is drawn is what is hit.
import { isStory } from './records.js';

// `window`: how solid the text window is over the picture
export const WIDE = { h: 436, window: 0.86 };
const BAND_H = 600 - WIDE.h; // the band under the picture, in the game's rows
const LETTER = 24; // the text window's letters, in the game's pixels (render.js, TEXT_FONT)
const LEAST = 17; // the smallest they may come out on the page, in CSS pixels, so a phone's window stays readable
const SHARE = 0.8; // of the window's height or width, the most the panels' 800 × 600 takes where there is room
const SPARE = 0.5; // of what fits, the least a whole number of display pixels may come to before a half is taken
const SMALLEST = 0.66; // the least `u` chosen for sharpness' sake: 16 px letters
export const PHONE = { tap: 44, maxW: 640, maxH: 920 };
const BAR = 1.5; // the command bar's size beside the rest of the band's things, where the picture is larger than they are
const DESK_ROW = 29; // a row of the choice box and of the desktop's Pause Panel, in the game's rows

/**
 * The interface's size on a window `W` × `H` (CSS pixels) of a display with `dpr` pixels to each: the page's pixels
 * to one of the game's. The most whole display pixels that leave the panels SHARE of the window, or the most halves
 * where the whole number would leave them under SPARE of what fits (2560 × 1440 at one pixel to the page's: 1.5, not
 * 1); where that is too small to read, or to touch on a screen worked by `touch`, the original's own size, or a
 * finger's row; and never more than fits.
 */
export function uiScale(W, H, dpr = 1, touch = false) {
  const fit = Math.min(W / 800, H / 600);
  if (!(fit > 0)) return 1;
  const least = Math.min(fit, touch ? PHONE.tap / DESK_ROW : SMALLEST);
  const k = Math.floor(SHARE * fit * dpr + 1e-6);
  if (k >= 1 && k / dpr >= least - 1e-6) {
    if (k / dpr < SPARE * fit) return Math.floor(2 * SHARE * fit * dpr + 1e-6) / 2 / dpr;
    return k / dpr;
  }
  return Math.min(fit, touch ? PHONE.tap / DESK_ROW : 1);
}

/**
 * Where a frame's parts go on a window `W` × `H` (CSS pixels). Each part is { x, y, s }: the game's point (gx, gy)
 * is drawn at (x + gx·s, y + gy·s).
 *   scene   the picture: its 436 rows in a story scene, all 600 elsewhere (`rows`)
 *   hud     the band's things: the text window, the choice box, the portraits
 *   bar     the command bar: five switches to find and press, and nothing to read. At the band's size it was a
 *           small strip under a large picture, so it is half as large again, and no larger than the picture; its
 *           foot stays where the band's is, and what does not fit the band lies on the picture's foot
 *   panel   the start panel, the system panel, the album, the Pause Panel: 800 × 600 in the window's middle
 *   strip   the two tabs that hang from the top edge: 800 columns that end at the picture's right edge, so the tabs
 *           are at its corner; no smaller than a finger can read and hit
 *   slide   how far a panel that the game has 600 rows from its place is drawn from it, so that it comes in from
 *           the window's edge and not from the middle of the picture
 *   text    the text window's size within the hud, and how solid it is
 * `story`: a story scene, whose picture is 436 rows; `wide`: the wide layout; `panelUp`: one of the game's own panels
 * is up, and the band's things go where it is, as on the original's one screen.
 */
export function arrange(W, H, { dpr = 1, touch = false, story = true, wide = false, panelUp = false } = {}) {
  const u = uiScale(W, H, dpr, touch);
  const fit = Math.min(W / 800, H / 600);
  const panel = { x: (W - 800 * u) / 2, y: (H - 600 * u) / 2, s: u };
  const slide = (H / 2 + 300 * u) / 600;
  let scene;
  let hud;
  let text = { scale: 1, solid: 1 };
  if (!story) {
    scene = { x: (W - 800 * fit) / 2, y: (H - 600 * fit) / 2, s: fit, rows: 600 };
    // the band's things at the foot of the whole picture, where its band is (the album shows a picture this way)
    hud = { x: panel.x, y: scene.y + 600 * fit - 600 * u, s: u };
  } else if (wide) {
    const s = Math.min(W / 800, H / WIDE.h);
    scene = { x: (W - 800 * s) / 2, y: (H - WIDE.h * s) / 2, s, rows: WIDE.h };
    // a small screen's picture is wider than its 800 × 600 would be: the band's things are as large as the picture there
    const h = fit < 1 ? Math.max(u, Math.min(s, touch ? PHONE.tap / DESK_ROW : 1)) : u;
    hud = { x: (W - 800 * h) / 2, y: scene.y + WIDE.h * s - 600 * h, s: h };
    // The text window covers the picture. Where the band's things are larger than a mouse would have them (a small
    // screen, a finger's rows), it is no larger than its letters need, or than a mouse's would be.
    const mouse = fit < 1 ? 0 : uiScale(W, H, dpr, false);
    text = { scale: Math.min(1, Math.max(LEAST / LETTER, SMALLEST * s, mouse) / h), solid: WIDE.window };
  } else {
    const s = Math.max(u, Math.min(W / 800, (H - BAND_H * u) / WIDE.h));
    const top = Math.max(0, (H - WIDE.h * s - BAND_H * u) / 2);
    scene = { x: (W - 800 * s) / 2, y: top, s, rows: WIDE.h };
    hud = { x: (W - 800 * u) / 2, y: top + WIDE.h * s + BAND_H * u - 600 * u, s: u };
  }
  // the command bar: about the same middle as the band's things, its foot (the game's row 600) on theirs
  const b = story ? Math.max(hud.s, Math.min(scene.s, BAR * hud.s)) : hud.s;
  let bar = b === hud.s ? hud : { x: hud.x + 400 * (hud.s - b), y: hud.y + 600 * (hud.s - b), s: b };
  const tabs = touch ? Math.max(u, 1) : u;
  const strip = { x: Math.min(W, scene.x + 800 * scene.s) - 800 * tabs, y: 0, s: tabs };
  if (panelUp) hud = bar = panel;
  // `barOnPicture`: the bar's plates lie on the picture, or reach up onto it, and lose the black round them
  return { u, scene, hud, bar, panel, strip, slide, text, onPicture: story && wide && !panelUp, barOnPicture: story && !panelUp && (wide || bar !== hud) };
}

/** A point of the page (CSS pixels on the canvas) in a part's own pixels, the game's. */
export function pointOn(part, p) {
  return p ? { x: (p.x - part.x) / part.s, y: (p.y - part.y) / part.s } : null;
}

/** Whether the frame about to be drawn is a story scene's, whose picture is 436 rows and may be wide. */
export function isScene(game) {
  return !!game && isStory(game.program?.stem);
}

/** Whether one of the game's own panels is up: the start panel, the system panel or the album. */
export function panelUp(game) {
  return !!game && (game.startPanel.state !== 0 || game.systemPanel.state !== 0 || game.album.shown());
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
