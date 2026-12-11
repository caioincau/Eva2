// The page: loads the catalog and the menus' art, starts the game on the player's first press (so sound may
// play), runs a tick every 37 ms of game time, the original's frame, and draws at the display's rate, with what glides
// placed between the last two ticks (smooth.js; ?smooth=0 draws each tick as it is). L switches the language shown,
// English or Russian, mid-scene; the page starts in ?lang=, else the one last shown.
import { Game, FRAME_MS } from './core/game.js';
import { KEY } from './core/panels.js';
import { Assets } from './assets.js';
import { AudioOut } from './audio.js';
import { Renderer, uiPictures } from './render.js';
import { capture, Between } from './smooth.js';

const params = new URLSearchParams(location.search);
const SMOOTH = params.get('smooth') !== '0';
// Japanese is shown when the server has the PS2 edition's files (its catalog lists Japanese's pictures)
let LANGS = ['en', 'ru', 'ja'];
const LANG_NAMES = { en: 'English', ru: 'Русский', ja: '日本語' };
const kept = (() => {
  try {
    return localStorage.getItem('gos2.lang');
  } catch {
    return null;
  }
})();
let lang = LANGS.includes(params.get('lang')) ? params.get('lang') : LANGS.includes(kept) ? kept : 'en';
document.documentElement.lang = lang;
const canvas = document.getElementById('screen');
const startButton = document.getElementById('start');
const notices = document.getElementById('notices');

// ---- reports: errors and notices show on the page as well as in the console ----
const seen = new Set();
function report(kind, message) {
  const line = `[${kind}] ${message}`;
  if (kind === 'error') console.error(line);
  else console.warn(line);
  if (kind === 'unhandled' || kind === 'missing' || kind === 'error' || kind === 'notice') {
    if (kind !== 'error' && seen.has(line)) return;
    seen.add(line);
    const p = document.createElement('p');
    p.textContent = kind === 'unhandled' ? `Not in this build yet: ${message}` : message;
    p.className = kind;
    notices.append(p);
    setTimeout(() => {
      p.remove();
      seen.delete(line); // the same notice may show again later
    }, 6000);
  }
}

// ---- the clock: real time that stops while the page is hidden ----
let hiddenSince = document.hidden ? performance.now() : null;
let hiddenTotal = 0;
const now = () => (hiddenSince ?? performance.now()) - hiddenTotal;

const assets = new Assets(lang, report);
const audio = new AudioOut(assets);
const renderer = new Renderer(canvas, assets);
let game = null;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenSince = performance.now();
    audio.suspend();
  } else if (hiddenSince !== null) {
    hiddenTotal += performance.now() - hiddenSince;
    hiddenSince = null;
    audio.resume();
  }
});

// ---- input: what happened since the last tick, and where the pointer is ----
let pending = { keys: [] };
let pointer = null;
const toScreen = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * 800) / r.width, y: ((e.clientY - r.top) * 600) / r.height };
};
canvas.addEventListener('pointermove', (e) => { pointer = toScreen(e); });
canvas.addEventListener('pointerdown', (e) => {
  pointer = toScreen(e);
  if (e.button === 0) pending.click = true;
  if (e.button === 2) pending.rclick = true;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const KEYS = { ArrowLeft: KEY.left, ArrowRight: KEY.right, ArrowUp: KEY.up, PageUp: KEY.up, ArrowDown: KEY.down, PageDown: KEY.down };
window.addEventListener('keydown', (e) => {
  if (!game) return;
  if (e.key === 'Enter' || e.key === ' ') pending.enter = true;
  else if (e.key === 'Escape') pending.esc = true;
  else if (KEYS[e.key]) pending.keys.push(KEYS[e.key]);
  else if ((e.code === 'KeyL' || e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && !e.altKey) switchLanguage(); // KeyL: the same key with a Russian layout, where it types д
  else return;
  e.preventDefault();
});
/**
 * The other language from this frame on: the text, the choice open, and the pictures each copy has its own of. The
 * new language's menu art and the pictures the scripts in hand name start loading now; until each is in, the other
 * copy's is drawn.
 */
let langNotice = null;
function switchLanguage() {
  lang = LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
  assets.setLang(lang);
  renderer.setLang(lang); // before the game's, which lays an open choice out again at the new font
  game.setLang(lang);
  storage.set('lang', lang);
  document.documentElement.lang = lang;
  const changes = (kind, name) => assets.differs(kind, name);
  for (const [kind, name] of uiPictures(game)) if (changes(kind, name)) assets.want(kind, name, true);
  for (const part of game.program?.parts || []) {
    const parsed = assets.script(part.stem);
    if (parsed) assets.prefetchScript(parsed, changes);
  }
  langNotice?.remove();
  langNotice = document.createElement('p');
  langNotice.className = 'notice';
  langNotice.textContent = LANG_NAMES[lang];
  notices.append(langNotice);
  const shown = langNotice;
  setTimeout(() => shown.remove(), 2500);
}

const takeInput = () => {
  const input = { ...pending, pointer };
  pending = { keys: [] };
  return input;
};

// ---- the loop ----
let last = 0;
let owed = 0;
let before = null; // the game as it was before its last tick, for drawing between ticks
function loop() {
  try {
    const t = now();
    owed += t - last;
    last = t;
    let ran = 0;
    while (owed >= FRAME_MS && ran < 4 && !game.ended) {
      if (SMOOTH) before = capture(game);
      game.tick(takeInput());
      owed -= FRAME_MS;
      ran++;
    }
    if (owed > FRAME_MS * 4) owed = 0; // too far behind: drop the debt rather than race
    renderer.draw(game, SMOOTH && before ? new Between(before, owed / FRAME_MS) : null);
  } catch (err) { // a fault in the port: say so on the page rather than freeze
    report('error', err.stack || String(err));
    startButton.textContent = 'The game stopped on an error. Play again';
    startButton.hidden = false;
    return;
  }
  if (game.ended) {
    startButton.textContent = 'The game has ended. Play again';
    startButton.hidden = false;
    return;
  }
  requestAnimationFrame(loop);
}

/** Saves and settings, kept in the browser (docs/engine-spec.md, Saves, For the port). */
const storage = {
  get: (key) => {
    try {
      return localStorage.getItem(`gos2.${key}`);
    } catch {
      return null;
    }
  },
  set: (key, text) => {
    try {
      localStorage.setItem(`gos2.${key}`, text);
    } catch (err) {
      report('error', `couldn't keep ${key}: ${err.message}`);
    }
  },
  remove: (key) => {
    try {
      localStorage.removeItem(`gos2.${key}`);
    } catch {
      // nothing kept, nothing to remove
    }
  },
};

async function start() {
  startButton.hidden = true;
  assets.boot = lang; // its tinit runs: the Russian copy's has the Russian team's credit screens
  if (!audio.ctx) assets.audioContext = audio.start();
  audio.resume();
  // the English copy's catalog serves all three: sizes and lengths are the same in both copies (checked in phase 5),
  // and `languages` lists the pictures Russian and Japanese have their own of, with the two only Russian has
  const catalog = await fetch('/api/catalog/en').then((r) => r.json());
  for (const d of Object.values(catalog.languages || {})) for (const [kind, sizes] of Object.entries(d.only)) Object.assign(catalog.pictures[kind], sizes);
  assets.setLanguages(catalog.languages);
  if (!catalog.languages?.ja) { // the server hasn't the PS2 edition's files
    LANGS = LANGS.filter((l) => l !== 'ja');
    if (lang === 'ja') {
      lang = 'en';
      assets.setLang(lang);
      document.documentElement.lang = lang;
    }
  }
  assets.boot = lang; // a game started in Japanese without the PS2 files starts in English after all
  renderer.setLang(lang);
  const env = {
    now, report, audio, random: Math.random, storage,
    ready: (needs) => assets.ready(needs),
    script: (stem) => assets.script(stem),
    measure: (text) => renderer.measureItem(text),
    settingsChanged: ({ typing }) => storage.set('typing', String(typing)),
  };
  game = new Game({ lang, catalog, env, settings: { typing: storage.get('typing') === '0' ? 0 : 1 } });
  window.game = game; // for checking from the console
  window.assets = assets;
  window.renderer = renderer;
  before = null;
  await assets.all([['script', 'tinit'], ['script', 'tsystem'], ...uiPictures(game)]);
  game.start('tinit');
  last = now();
  owed = 0;
  requestAnimationFrame(loop);
}

startButton.addEventListener('click', () => start().catch((err) => report('error', err.stack || String(err))));
