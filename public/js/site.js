// Where the page fetches the game's files from. Served by the development server (`npm run dev`), it asks the
// server at /api/... as it always has. A static copy (`npm run build:pages`: a host with no server of its own, or
// an app) names its site.json in the page's head, and there each /api/... address is turned into the file's own
// (site-paths.js). The page keeps making /api/... addresses: they are turned only where a request goes out.

import { readSite, staticPath } from './site-paths.js';

// The build puts <link id="site" rel="preload" href="/site.json" ...> in the head (scripts/pages-lib.mjs). The
// page as public/ has it has none, and neither has Node, where the checks import the page's modules.
const link = globalThis.document?.querySelector?.('link#site[href]');
const site = link
  ? await fetch(link.getAttribute('href'))
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j ? readSite(j) : null))
    .catch(() => null)
  : null;

/** True on a static copy, which comes with the game's files. */
export const staticCopy = site != null;

/** Where to fetch what the server answers at `url`. */
export const at = (url) => (site ? staticPath(url, site) : url);
