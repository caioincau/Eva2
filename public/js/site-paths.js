// Where the game's files are, on a static copy of the port. The development server (server/server.mjs) answers the
// page's /api/... addresses from the game's own archives. A static copy (scripts/build-pages.mjs, for a host with
// no server of its own such as Cloudflare Pages, and for the apps) has each answer as a file at an address of its
// own, and its site.json says what the addresses can't be worked out from. The page keeps making /api/... addresses;
// they are turned into the copy's only where a request goes out (site.js). Nothing here touches the page or the
// network: the build and its check (scripts/check-pages.mjs) import it too.
//
//   /api/info                   /data/info.json
//   /api/catalog/:lang          /data/catalog/<lang>.json
//   /api/script/:lang/:name     /data/script/<en|ru>/<name>.json   Japanese's are English's, as on the server
//   /api/img/:lang/:name        /g/<lang>/event/<name>.<ext>       the language's own picture where it has one
//   /api/frm/:lang/:name        /g/<lang>/imgfrm/<name>.<ext>      (site.json, pictures.own), else English's
//   /api/face/:lang/:name       /g/<lang>/face/<name>.<ext>
//   /api/audio/:lang/:name      /s/<name>.<ext>                    one set of sound for every language
//
// An address the copy has no file for leads to a file that is not there: its 404, as the server's.

/** A static copy's address for what it does not have. */
export const MISSING = '/missing';

const PICTURE_FOLDERS = { img: 'event', frm: 'imgfrm', face: 'face' };
/** The folder of each picture archive, by the archive's name. */
export const ARCHIVE_FOLDERS = { event: 'event', imgfrm: 'imgfrm', FACE: 'face' };

/**
 * A name as a file's: lower-case letters, digits, `_` and `-` as they are, anything else as `~` and its code in
 * hex (two digits, or `u` and four). Three of the game's files need it: a sound whose name ends in a space, and two
 * pictures named with a full-width letter. Names differing only in case never meet: every name is lowered first.
 */
export function fileName(stem) {
  return String(stem).replace(/[^a-z0-9_-]/g, (c) => {
    const code = c.charCodeAt(0);
    return code < 256 ? `~${code.toString(16).padStart(2, '0')}` : `~u${code.toString(16).padStart(4, '0')}`;
  });
}

// A name as the server looks it up (server/store.mjs): a picture without its extension, a sound without `.mpi`.
const pictureStem = (name) => name.replace(/\.[^.]+$/, '').toLowerCase();
const soundStem = (name) => name.replace(/\.mpi$/i, '').toLowerCase();

/** A static copy's site.json made ready for the lookups: each list of names a Set. */
export function readSite(json) {
  const own = {};
  for (const [lang, by] of Object.entries(json.pictures?.own || {})) {
    own[lang] = Object.fromEntries(Object.entries(by).map(([folder, names]) => [folder, new Set(names)]));
  }
  return {
    languages: new Set(json.languages || ['en']),
    pictures: { ext: json.pictures?.ext || 'webp', own },
    sounds: { ext: json.sounds?.ext || 'webm', other: json.sounds?.other || {} },
    soundExt: new Map(Object.entries(json.sounds?.other || {}).flatMap(([ext, names]) => names.map((n) => [n, ext]))),
  };
}

/**
 * Where a static copy (`site`, as readSite gives it) has what the server answers at `url`, an /api/... address as
 * the page makes it. Any other address is given back as it is.
 */
export function staticPath(url, site) {
  const text = String(url);
  const cut = text.search(/[?#]/);
  const path = cut < 0 ? text : text.slice(0, cut);
  if (!path.startsWith('/api/')) return url;
  let parts;
  try {
    parts = path.slice('/api/'.length).split('/').map(decodeURIComponent);
  } catch {
    return MISSING;
  }
  const [route, lang, name] = parts;
  if (route === 'info') return parts.length === 1 ? '/data/info.json' : MISSING;
  if (route === 'catalog') return parts.length === 2 ? `/data/catalog/${fileName(lang)}.json` : MISSING;
  if (parts.length !== 3 || !site.languages.has(lang)) return MISSING;
  if (route === 'script') return `/data/script/${lang === 'ru' ? 'ru' : 'en'}/${fileName(name.toLowerCase())}.json`;
  if (route in PICTURE_FOLDERS) {
    const folder = PICTURE_FOLDERS[route];
    const stem = pictureStem(name);
    const from = site.pictures.own[lang]?.[folder]?.has(stem) ? lang : 'en';
    return `/g/${from}/${folder}/${fileName(stem)}.${site.pictures.ext}`;
  }
  if (route === 'audio') {
    const stem = soundStem(name);
    return `/s/${fileName(stem)}.${site.soundExt.get(stem) || site.sounds.ext}`;
  }
  return MISSING;
}
