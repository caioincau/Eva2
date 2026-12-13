// Where the page fetches the game's files from. Served by the development server (`npm run dev`), it asks the
// server at /api/... as it always has. A static copy (`npm run build:pages`: a host with no server of its own, or
// an app) has its site.json in the page's head, and there each /api/... address is turned into the file's own
// (site-paths.js). The page keeps making /api/... addresses: they are turned only where a request goes out.

import { readSite, staticPath } from './site-paths.js';

// The build puts <script id="site" type="application/json"> in the head, holding the copy's site.json
// (scripts/pages-lib.mjs): in the page itself, so nothing is asked for that could fail or never answer, which left
// the page asking a server the host hasn't got, or Start doing nothing. The page as public/ has it has none, and
// neither has Node, where the checks import the page's modules.
function read() {
  const el = globalThis.document?.querySelector?.('script#site[type="application/json"]');
  if (!el) return null;
  try {
    return readSite(JSON.parse(el.textContent));
  } catch (err) {
    // a page changed by hand: asked at /api/..., the host answers nothing and the start page says so
    console.error(`This copy's list of its files can't be read: ${err.message}`);
    return null;
  }
}
const site = read();

/**
 * The port's own apps (desktop/, android/). Each adds GirlfriendOfSteel2App/<its version> to the name its browser
 * gives, and that is how the page knows it is in one (in-app.js reads the same before the first frame is drawn). The
 * Android app also gives the page an object of that name, for what a WebView's page cannot do itself: write a file
 * the page made (`saveFile`) and close the app (`exit`).
 */
export const APP_NAME = 'GirlfriendOfSteel2App';
export const inApp = new RegExp(`\\b${APP_NAME}/`).test(globalThis.navigator?.userAgent || '');
export const appBridge = () => globalThis[APP_NAME] || null;

/** True on a static copy, which comes with the game's files. */
export const staticCopy = site != null;

/** Where to fetch what the server answers at `url`. */
export const at = (url) => (site ? staticPath(url, site) : url);
