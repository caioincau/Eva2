// The development server: the game's files of both copies, served from where they lie, and public/.
//   GET /api/info                 what each copy holds
//   GET /api/catalog/:lang        every picture's size and every sound's length (JSON); English's also says which
//                                 pictures Russian and Japanese have their own of (languages, below)
//   GET /api/script/:lang/:name   a parsed script (JSON); an English one carries its Russian and Japanese lines
//                                 (line-map.mjs, japanese.mjs), and so does a Japanese one: Japanese runs English's
//   GET /api/img/:lang/:name      a picture from `event` (PNG)
//   GET /api/frm/:lang/:name      a picture from `imgfrm`, the menus' art (PNG)
//   GET /api/face/:lang/:name     a portrait from `FACE` (PNG)
//   GET /api/audio/:lang/:name    a sound from mpi1/mpi2 (WAV)
// :lang is en, ru or ja. Japanese's files are the English copy's, but for the 14 original pictures it has its own
// of (store.mjs, JA_PICTURES); without the PS2 files, ja is not served.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, JA_PICTURES, SHOWN_LANGS } from './store.mjs';
import { scriptWithLines } from './line-map.mjs';
import { LETTERED } from '../public/js/lettering.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const PORT = Number.parseInt(process.env.PORT || '5174', 10);

const PICTURE_ROUTES = { img: 'event', frm: 'imgfrm', face: 'FACE' };
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

/**
 * The pictures each other language has its own of: those whose pixels differ from the English copy's (npm run
 * compare-pictures, data/picture-differences.json), by archive, and those only it has, with their sizes. Japanese's:
 * the PS2 originals, and the menu art the page letters in English (lettering.js), which Japanese shows as it is.
 */
function languages(store) {
  const file = path.join(PROJECT_ROOT, 'data', 'picture-differences.json');
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const stem = (n) => n.replace(/\.[^.]+$/, '').toLowerCase();
  const ru = { differ: {}, only: {} };
  for (const base of ['event', 'imgfrm']) {
    ru.differ[base] = (d[base].differInPixels || []).map(stem);
    const sizes = store.catalog('ru').pictures[base];
    ru.only[base] = Object.fromEntries((d[base].onlyRu || []).map(stem).map((n) => [n, sizes[n] ?? sizes[Object.keys(sizes).find((k) => k.toLowerCase() === n)]]));
  }
  if (!store.japanese()) return { ru };
  const ja = { differ: { event: JA_PICTURES, imgfrm: LETTERED }, only: { event: {}, imgfrm: {} } };
  return { ru, ja };
}

const json = (obj, status = 200) => ({ status, type: MIME['.json'], body: Buffer.from(JSON.stringify(obj)) });
const notFound = (what) => json({ error: `${what} not found` }, 404);

/**
 * Answers an API path: { status, type, body }, or null if the path is not an API path. Shared by the server and
 * by `npm run verify`, which calls it directly.
 */
export function respond(store, pathname) {
  if (!pathname.startsWith('/api/')) return null;
  let parts;
  try {
    parts = pathname.slice('/api/'.length).split('/').map(decodeURIComponent);
  } catch {
    return json({ error: 'malformed address' }, 400); // a % with no code after it
  }
  const [route, lang, name] = parts;
  if (route === 'info' && parts.length === 1) return json(store.info());
  // a name is looked up among a table's own keys only: `constructor` and `__proto__` are no language and no route
  if (route === 'catalog' && parts.length === 2 && Object.hasOwn(store.copies, parts[1])) {
    const c = store.catalog(parts[1]);
    return json(parts[1] === 'en' ? { ...c, languages: languages(store) } : c);
  }
  if (parts.length !== 3 || !SHOWN_LANGS.includes(lang) || !(lang === 'ja' ? store.japanese() : store.copies[lang])) return notFound(pathname);
  if (route === 'script') {
    const parsed = lang === 'ru' ? store.script(lang, name) : scriptWithLines(store, name);
    return parsed ? json(parsed) : notFound(`script ${name}`);
  }
  if (Object.hasOwn(PICTURE_ROUTES, route)) {
    const png = store.picturePng(lang, PICTURE_ROUTES[route], name);
    return png ? { status: 200, type: 'image/png', body: png } : notFound(`picture ${name}`);
  }
  if (route === 'audio') {
    const wav = store.soundWav(lang === 'ja' ? 'en' : lang, name);
    return wav ? { status: 200, type: 'audio/wav', body: wav } : notFound(`sound ${name}`);
  }
  return notFound(pathname);
}

/** Sends a body, honouring a single byte range (audio elements ask for them). */
function send(req, res, { status, type, body }) {
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (status === 200 && range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : body.length - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : body.length - 1;
    start = Math.max(0, start);
    end = Math.min(end, body.length - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${body.length}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${body.length}`,
    });
    return res.end(body.subarray(start, end + 1));
  }
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': body.length, 'Accept-Ranges': 'bytes' });
  return res.end(body);
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(req, res, notFound(pathname));
  }
  return send(req, res, {
    status: 200, type: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(file),
  });
}

export function startServer(port = PORT, store = createStore()) {
  const server = http.createServer((req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, json({ error: 'method' }, 405));
      const answer = respond(store, pathname);
      return answer ? send(req, res, answer) : serveStatic(req, res, pathname);
    } catch (err) {
      // the reason goes to the server's own log: its message can name folders on this machine
      console.error(`${req.method} ${req.url}: ${err?.stack || err}`);
      return send(req, res, json({ error: 'the server failed on this request; its log says why' }, 500));
    }
  });
  server.listen(port, () => console.log(`Girlfriend of Steel 2nd: http://localhost:${port}/`));
  return server;
}

// Run as a program, not imported. Node gives this file's true path, so the path it was started by is followed
// through its links before the two are compared: started through a linked folder, it used to start nothing.
const started = () => {
  try {
    return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (started()) startServer();
