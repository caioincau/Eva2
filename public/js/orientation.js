// The whole screen, and on a phone landscape, as the first port has it. On a touch screen (a phone, a tablet) Start
// asks for the whole screen, unless the player turned it off (the Full screen setting), and, the picture being
// landscape and the phone held upright, for landscape after it (holdLandscape, called in Start's click: a browser
// allows both only in one). Android's browsers grant both. A phone that drops out of the whole screen (another app
// opened, the back gesture) is taken back into it at the next touch, unless the player turned it off. A desktop or a
// laptop starts in its window and is left as the player has it: the whole screen there is the player's to ask for
// (the Fullscreen tab, Alt + Enter, the setting).
//
// Esc is the game's own skip and also the key a browser leaves the whole screen with. Where the browser lets a page
// keep the key (Chrome, Edge), the game keeps it while it has the whole screen, and Esc held down leaves it; elsewhere
// Esc leaves the whole screen at once, and the Fullscreen button brings it back.
//
// Where the screen stays upright all the same (an iPhone allows neither, and a phone out of the whole screen lets go
// of landscape), #stage is drawn turned a quarter right (css/site.css, html.landscape-only), so the game is landscape
// whichever way the phone is held. Sizes read from clientWidth are then already the turned game's; places on the
// screen are not, and go through pointIn.

const root = document.documentElement; // what takes the whole screen: a browser lets nothing that does so be turned itself
const upright = matchMedia('(orientation: portrait)');
let wholeScreen = false; // a phone's game is to have the whole screen: until the player turns it off
let asking = false;

/** True once Start was pressed on a touch screen. */
const held = () => root.classList.contains('landscape-only');

/** True while the game is drawn turned. */
const turned = () => held() && upright.matches;

export const isFull = () => !!document.fullscreenElement;

function lockLandscape() {
  try {
    screen.orientation?.lock?.('landscape')?.catch(() => {}); // refused: the game is drawn turned instead
  } catch {
    // the same
  }
}

/** Asks for the whole screen. False if the browser has none to give or refuses. */
async function fillScreen() {
  if (isFull() || asking) return true;
  if (!root.requestFullscreen) return false;
  asking = true;
  try {
    await root.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    return false;
  } finally {
    asking = false;
  }
}

/**
 * Start was pressed (call it in the click). On a touch screen: landscape from now on, and the whole screen if `full`
 * (the player's setting). A desktop or a laptop keeps its window.
 */
export function holdLandscape(full = true) {
  const phone = matchMedia('(pointer: coarse)').matches;
  if (!phone) return;
  root.classList.add('landscape-only');
  if (!full) return;
  wholeScreen = true;
  if (!isFull()) fillScreen();
  else lockLandscape();
}

/** The player's own switch between the whole screen and the window. `refused` is called if the browser says no. */
export async function toggleFull(refused) {
  const on = !isFull();
  wholeScreen = on && held();
  if (!on) document.exitFullscreen?.();
  else if (!await fillScreen()) refused();
}

// A touch's end is the first moment a browser allows the whole screen again.
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch' && wholeScreen && !isFull()) fillScreen();
});

document.addEventListener('fullscreenchange', () => {
  if (isFull() && held()) lockLandscape();
  try { // Esc stays the game's skip while it has the whole screen, where the browser allows
    if (isFull()) navigator.keyboard?.lock?.(['Escape'])?.catch(() => {});
    else navigator.keyboard?.unlock?.();
  } catch {
    // no such thing here: Esc leaves the whole screen
  }
});

/**
 * Where a pointer event is in `el`, and el's size, in the game's own layout, as if nothing were turned. Turned, a
 * point u across and v down the layout is on the screen v in from the right and u down.
 */
export function pointIn(el, e) {
  const r = el.getBoundingClientRect();
  if (turned()) return { x: e.clientY - r.top, y: r.right - e.clientX, w: r.height, h: r.width };
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
}
