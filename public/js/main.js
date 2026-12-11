// The page: loads the catalog and the menus' art, starts the game on the player's first press (so sound may
// play), runs a tick every 37 ms of game time and draws after each run of ticks.
import { Game, FRAME_MS } from './core/game.js';
import { KEY } from './core/panels.js';
import { Assets } from './assets.js';
import { AudioOut } from './audio.js';
import { Renderer, uiPictures } from './render.js';

const params = new URLSearchParams(location.search);
const lang = params.get('lang') === 'ru' ? 'ru' : 'en';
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
  else return;
  e.preventDefault();
});
const takeInput = () => {
  const input = { ...pending, pointer };
  pending = { keys: [] };
  return input;
};

// ---- the loop ----
let last = 0;
let owed = 0;
function loop() {
  try {
    const t = now();
    owed += t - last;
    last = t;
    let ran = 0;
    while (owed >= FRAME_MS && ran < 4 && !game.ended) {
      game.tick(takeInput());
      owed -= FRAME_MS;
      ran++;
    }
    if (owed > FRAME_MS * 4) owed = 0; // too far behind: drop the debt rather than race
    renderer.draw(game);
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
  if (!audio.ctx) assets.audioContext = audio.start();
  audio.resume();
  const catalog = await fetch(`/api/catalog/${lang}`).then((r) => r.json());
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
  await assets.all([['script', 'tinit'], ['script', 'tsystem'], ...uiPictures(game)]);
  game.start('tinit');
  last = now();
  owed = 0;
  requestAnimationFrame(loop);
}

startButton.addEventListener('click', () => start().catch((err) => report('error', err.stack || String(err))));
