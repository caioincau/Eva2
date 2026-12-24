// Where the game's files are, on a static copy of the port. The development server (server/server.mjs) answers the
// page's /api/... addresses from the game's own archives. A static copy (scripts/build-pages.mjs, for a host with
// no server of its own such as Cloudflare Pages, and for the apps) has each answer as a file at an address of its
// own, and its site.json says what the addresses can't be worked out from. The page keeps making /api/... addresses;
// they are turned into the copy's only where a request goes out (site.js). Nothing here touches the page or the
// network: the build and its check (scripts/check-pages.mjs) import it too.
//
//   /api/info                   /data/info.json
//   /api/catalog/:lang          /data/catalog/<lang>.json
//   /api/script/:lang/:name     /data/script/<en|ru>/<name>.json   Japanese's, Spanish's and Portuguese's are English's, as on
//                                                              the server
//   /api/img/:lang/:name        /g/<id>/<lang>/event/<name>.<ext>  the language's own picture where it has one
//   /api/frm/:lang/:name        /g/<id>/<lang>/imgfrm/<name>.<ext> (site.json, pictures.own), else English's
//   /api/face/:lang/:name       /g/<id>/<lang>/face/<name>.<ext>
//   /api/audio/:lang/:name      /s/<id>/<name>.<ext>               one set of sound for every language
//
// <id> (site.json, pictures.id and sounds.id) is made from every picture of the copy, or every sound: their names
// and their bytes (scripts/pages-lib.mjs, setId). A build in which any of them is other than it was has another
// id, and so other addresses for them all; what is at an address is therefore that for good, and the host tells
// the browser to keep it and never ask again (pages-lib.mjs, HEADERS). One id for each kind and not a hash in each
// name: the page would need all 5,250 of those before its first request, and the pictures and sound change only
// when the game's files or the build's encoders do.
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
    pictures: { ext: json.pictures?.ext || 'webp', own, id: json.pictures?.id || '' },
    sounds: { ext: json.sounds?.ext || 'webm', other: json.sounds?.other || {}, id: json.sounds?.id || '' },
    soundExt: new Map(Object.entries(json.sounds?.other || {}).flatMap(([ext, names]) => names.map((n) => [n, ext]))),
  };
}

const under = (folder, id) => (id ? `${folder}/${id}` : folder); // a copy with no id has its files in the folder itself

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
    return `${under('/g', site.pictures.id)}/${from}/${folder}/${fileName(stem)}.${site.pictures.ext}`;
  }
  if (route === 'audio') {
    const stem = soundStem(name);
    return `${under('/s', site.sounds.id)}/${fileName(stem)}.${site.soundExt.get(stem) || site.sounds.ext}`;
  }
  return MISSING;
}
