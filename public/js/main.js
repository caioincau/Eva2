// The page: loads the catalog and the menus' art, starts the game on the player's first press (so sound may
// play), runs menus at 60 Hz and story ticks every 37 ms, and draws at the display's rate, with what glides
// placed between the last two ticks (smooth.js; ?smooth=0 draws each tick as it is).
//
// Click, Enter or Space advances the dialogue. Hold Ctrl or two fingers to skip to the next choice.
// P, Esc, the top tab or a swipe down opens the pause panel. Pausing or hiding the page stops the
// clock and audio. L switches languages during a scene.
import { Game, FRAME_MS } from './core/game.js';
import { MENU_MS } from './core/timing.js';
import { KEY } from './core/panels.js';
import { CHANNEL } from './core/sound.js';
import { Assets } from './assets.js';
import { appBridge, at, inApp } from './site.js';
import { AudioOut } from './audio.js';
import { Renderer, menuPictures, systemPictures, uiPictures, windowPictures } from './render.js';
import { capture, capturePanels, Between } from './smooth.js';
import { PausePanel, Strip } from './pause-panel.js';
import { MainMenu, menuLayout } from './main-menu.js';
import { AlbumView, albumLayout } from './album-view.js';
import { STRIP } from './panel-art.js';
import { Settings, VOLUME_STEPS } from './settings.js';
import { Records, SAVE_KEY, isStory } from './records.js';
import { SLOTS } from './core/saves.js';
import { MessageLog } from './log.js';
import { findHint } from './hint.js';
import { LANG_NAMES, wordsOf } from './ui-words.js';
import { arrange, isAlbumPicture, isScene, panelUp, pointOn, wantsPhonePanel, SYSTEM_CLOSE } from './layout.js';
import { initFront } from './front.js';
import { holdLandscape, isFull, pointIn, toggleFull as switchFull } from './orientation.js';
import { showTeamCard } from './team-card.js';
import { reflows } from './reflow.js';
import { setIcon } from './icon.js';

const params = new URLSearchParams(location.search);
const SMOOTH = params.get('smooth') !== '0';
const AHEAD = params.get('ahead') !== '0'; // ?ahead=0: no look-ahead, to measure what it saves
const OWN_RATE = params.get('rate') !== '0'; // ?rate=0: sound decoded at the machine's rate, not the files' own
// ?still=0: every frame is drawn, the same as the last or not; ?still=check: a frame taken for the same is drawn
// all the same and held against the one before it, and `port.still` counts those that differ
const STILL = params.get('still') !== '0';
const CHECK_STILL = params.get('still') === 'check';
const MENU_MUSIC = 'm107'; // the main menu's music, the port's own choice: the game's menu is silent
const TEAM_SITE = 'https://evanotend.com/'; // where the team's logo over the Russian title leads, as on the start page
const MENU_FIRST = params.get('first') !== '0'; // ?first=0: Start waits for all the interface's art, a scene's too
const LOAD_AT_ONCE = params.get('load') !== '0'; // ?load=0: the scripts' two waits before Load's panel stand
const AHEAD_FILES = 16; // of each script a `load` line names: the first files its lines name
const ALBUM_SCRIPT = 'talbum';
const ALBUM_SWITCH = 2; // the main menu's
// Skipping runs the game ahead on the original's skip, which cuts each wait as it comes. The Pause Panel's row goes
// to the next choice as fast as it can: SKIP_TICKS game frames a display frame. Held (Ctrl, two fingers) it goes by
// the clock, SKIP_SPEED times the game's own pace, the same on every display: some 15 lines a second, each up long
// enough to be seen go by (at SKIP_TICKS a whole scene went in a fraction of a second).
const SKIP_TICKS = 24;
const SKIP_SPEED = 2;
const SKIP_MOST = 8; // game frames a display frame while a held skip catches up, at most
const LONG_PRESS_MS = 500;
const SWIPE_PX = 70;
const SWIPE_HINT_MS = 6000; // how long the hint of the swipe stays up
// Japanese, Spanish and Portuguese are shown when the server has their files (the catalog lists them under `languages`)
let LANGS = ['en', 'ru', 'ja', 'es', 'pt'];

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
      return true;
    } catch (err) {
      report('error', `couldn't keep ${key}: ${err.message}`);
      return false;
    }
  },
  remove: (key) => {
    try {
      localStorage.removeItem(`gos2.${key}`);
      return true;
    } catch {
      return false;
    }
  },
  keys: () => {
    try {
      return Object.keys(localStorage).filter((k) => k.startsWith('gos2.')).map((k) => k.slice(5));
    } catch {
      return [];
    }
  },
};

const kept = storage.get('lang');
// An app has no start page to pick a language on: it starts in the device's, if the game has it, until the player
// picks one in the game (L, or the Pause Panel's Settings), which is kept as on the site.
function deviceLang() {
  for (const l of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const two = String(l || '').slice(0, 2).toLowerCase();
    if (LANGS.includes(two)) return two;
  }
  return 'en';
}
let lang = LANGS.includes(params.get('lang')) ? params.get('lang') : LANGS.includes(kept) ? kept : inApp ? deviceLang() : 'en';
document.documentElement.lang = lang;
const canvas = document.getElementById('screen');
const stageBox = document.getElementById('stage');
const frameBox = canvas.parentElement;
const overlay = document.getElementById('panel-screen'); // the Pause Panel's phone form is drawn on this one (layout.js)
// (in ?still=check both canvases are read back each frame: said at the start, so the browser draws them one way
// throughout, and not on the graphics card until it has seen a few readings and in memory after)
if (CHECK_STILL) canvas.getContext('2d', { willReadFrequently: true });
const overlayCtx = overlay.getContext('2d', CHECK_STILL ? { willReadFrequently: true } : undefined);
const startButton = document.getElementById('start');
const againButton = document.getElementById('again'); // on the picture: after the game's end, or a fault
const notices = document.getElementById('notices');
const pauseButton = document.getElementById('pause-button');
const fullButton = document.getElementById('full-button');
const importInput = document.getElementById('import-file');
const swipeHint = document.getElementById('swipe-hint');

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

/** A short notice of the port's own, one at a time. */
let said = null;
function say(text, ms = 2500) {
  said?.remove();
  const p = document.createElement('p');
  p.className = 'notice';
  p.textContent = text;
  notices.append(p);
  said = p;
  if (ms) setTimeout(() => p.remove(), ms);
  return p;
}

/**
 * The first scene has begun: on a touch screen the swipe that opens the Pause Panel is told at the top, under the two
 * tabs. Only on the site, not in the port's apps. It goes by itself, or as the panel opens.
 */
let swipeHintTimer = 0;
function hintSwipe() {
  if (inApp || !touching()) return;
  const p = document.createElement('p');
  p.textContent = wordsOf(lang).notes.swipe;
  swipeHint.replaceChildren(p);
  clearTimeout(swipeHintTimer);
  swipeHintTimer = setTimeout(dropSwipeHint, SWIPE_HINT_MS);
}
function dropSwipeHint() {
  clearTimeout(swipeHintTimer);
  const p = swipeHint.firstElementChild;
  if (!p) return;
  p.classList.add('leaving');
  swipeHintTimer = setTimeout(() => p.remove(), 300); // its fade (css/site.css)
}

// ---- the clock: real time that stops while the page is hidden or the Pause Panel is open ----
const holds = new Set();
let heldSince = null;
let heldTotal = 0;
const now = () => (heldSince ?? performance.now()) - heldTotal;

const assets = new Assets(lang, report);
const audio = new AudioOut(assets);
const renderer = new Renderer(canvas, assets);
const settings = new Settings(storage, (key, value) => applySetting(key, value));
const records = new Records(storage);
const log = new MessageLog();
let game = null;
let catalog = null;

// A hold stops the game's clock, and its sound with it, but for the Pause Panel opened at the main menu (Settings,
// Start's question): the player is still on the menu's page, whose music plays on under the panel. A page that is
// hidden is silent whatever is up.
let menuHold = false; // the panel's hold was taken at the main menu
const silenced = () => holds.has('hidden') || (holds.has('pause') && !menuHold);
function hold(why) {
  if (!holds.size) heldSince = performance.now();
  holds.add(why);
  if (silenced()) audio.suspend();
}

function release(why) {
  if (!holds.delete(why)) return;
  if (!silenced()) audio.resume();
  if (holds.size) return;
  heldTotal += performance.now() - heldSince;
  heldSince = null;
}
if (document.hidden) hold('hidden');

function applySetting(key, value) {
  if (key === 'voice' || key === 'music' || key === 'se') audio.setLevel(key, value / VOLUME_STEPS);
  if (key === 'font') {
    renderer.setFont(value);
    game?.relayout?.();
  }
  if (key === 'auto' && !panel.active) say(wordsOf(lang).notes.auto[value ? 1 : 0]);
}
for (const key of ['voice', 'music', 'se']) audio.setLevel(key, settings.get(key) / VOLUME_STEPS);
renderer.setFont(settings.get('font'));

// ---- the Pause Panel and the strip ----
const inStory = () => !!game && !game.ended && isStory(game.program?.stem);
let lastPointerType = 'mouse';

const panel = new PausePanel({
  get sizes() {
    return catalog.pictures.imgfrm;
  },
  calm: () => calm.matches,
  renderer,
  assets,
  settings,
  records,
  log,
  lang: () => lang,
  langs: () => LANGS,
  game: () => game,
  touch: () => lastPointerType === 'touch',
  view: () => phone,
  closed: () => {
    setPhone(false);
    release('pause');
    pending = { keys: [] };
    last = now();
    owed = 0;
    before = null;
  },
  do: {
    skip: () => startSkip(),
    quickSave,
    quickLoad,
    latest: latestSave,
    continueGame,
    newGame: () => game.startPanel.startNow(),
    jump,
    toTitle,
    setLang: (to) => switchLanguage(to),
    setTyping: (typing) => game.setTyping(typing),
    isFull,
    fullscreen: toggleFull,
    exportFile,
    importFile,
    // `stopped`: whether the panel has no more use for the answer; the search ends at its next pause then
    hint: (stopped) => findHint(game, {
      script: (stem) => assets.script(stem),
      pause: () => new Promise((resolve, reject) => { setTimeout(() => (stopped?.() ? reject(new Error('stopped')) : resolve())); }),
    }),
  },
});
const strip = new Strip({ lang: () => lang, isFull, touch: () => touching(), scale: () => view.strip.s });

const calm = matchMedia('(prefers-reduced-motion: reduce)'); // then the panel is there at once, without its slide
function openPause(instant = false, root = 'main') {
  // not while the game's first files are coming either: there is no menu yet to open it over
  if (!game || !game.program || game.ended || panel.active) return;
  stopSkip();
  dropSwipeHint();
  menuHold = game.startPanel.presence(game) > 0; // the main menu is up, under Load's panel too
  hold('pause');
  panel.open(instant || calm.matches, root);
  beforeMenus = null;
  choosePanelForm();
  canvas.focus({ preventScroll: true }); // opened from the strip's button by the keyboard: the keys go on to the panel
  uiOwed = 0;
  pending = { keys: [] };
}

// ---- the panel's phone form: its own canvas, the screen's size ----
const coarse = matchMedia('(pointer: coarse)');
let phone = null; // { w, h, dpr }: the phone canvas's size while the panel is drawn on it

/** Which form the panel has: decided as it opens, and again when the window's size changes under it. */
function choosePanelForm() {
  setPhone(panel.active && wantsPhonePanel(stageBox.clientWidth, stageBox.clientHeight, coarse.matches || lastPointerType === 'touch'));
}

function setPhone(on) {
  if (on === !overlay.hidden) return;
  overlay.hidden = !on;
  phone = null;
  pauseButton.inert = fullButton.inert = on; // the strip's two buttons lie under the phone's panel
  (on ? stageBox : frameBox).append(notices); // and the notices go over it
  // the two forms count their pixels differently: nothing of a touch begun on one carries over to the other
  pointer = null;
  for (const f of fingers.values()) f.done = true;
  pending.scroll = 0;
  if (on) sizePhone();
}

/** Keeps the phone canvas as large as it is shown, in the display's own pixels up to two a pixel. */
function sizePhone() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = overlay.clientWidth;
  const h = overlay.clientHeight;
  if (phone && phone.w === w && phone.h === h && phone.dpr === dpr) return;
  overlay.width = Math.round(w * dpr);
  overlay.height = Math.round(h * dpr);
  phone = { w, h, dpr };
}
const reform = () => {
  releaseDial();
  if (panel.active) choosePanelForm();
};
window.addEventListener('resize', reform);
coarse.addEventListener('change', reform); // a tablet's keyboard and trackpad taken off or put on

function togglePause() {
  if (panel.active) panel.close();
  else openPause();
}

function toggleFull() {
  settings.set('full', isFull() ? 0 : 1); // the player's own choice: on a touch screen Start goes by it from now on
  switchFull(() => say(wordsOf(lang).notes.noFull)); // an iPhone's browser has none; a frame may not be allowed it
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hold('hidden');
    if (inStory()) openPause(true); // back on the page, the game waits in the panel rather than going on unwatched
  } else {
    release('hidden');
    lastReal = performance.now();
  }
});

// ---- quick save and load, jumps, the title, and saves as a file ----

function quickSave() {
  const rec = game.checkpoint;
  if (!rec || !isStory(rec.stem)) return 'noSave';
  return records.setQuick(rec) ? 'saved' : 'writeFailed';
}

// ---- the menus' art, which no line of a script names ----

const asNeed = ([kind, name]) => ({ kind, name });
let art = null; // { needs: all of it; in: whether it has come (kept for good once in) }
/**
 * Whether the line the game is at may run, for the art it could show. What the main menu can bring up, Start has
 * waited for (`start`): the menu's own lines, the album's and the system panel's run at once, so Load's panel
 * comes when its switch is pressed. A scene's line needs the rest as well, the command bar among it. As with a
 * line's own files, a picture that failed counts as come.
 */
function artIn() {
  if (!art || art.in) return true;
  const stem = String(game.program?.ins[game.pc]?.stem ?? '').toLowerCase();
  if (stem === 'start' || stem === 'tsystem' || stem === ALBUM_SCRIPT) return true;
  return (art.in = assets.ready(art.needs));
}

// ---- Load's panel, as its switch goes dark ----

/**
 * Between the menu's Load and its panel the scripts wait twice: ten frames once the menu is closed (`start`:
 * `startpanel.close`, then `wait 10`), the time the game's menu takes to slide away, and six once the panel is set
 * up and held (`tsystem`: `systempanel.open`, then `wait 6`). For Load the menu here stays where it stands
 * (main-menu.js, `stays`), so for 0.6 s nothing moved between the switch going dark and the panel coming. Each of
 * the two is left a single frame, as a pick leaves a wait. They stand everywhere else: after New game and the
 * album, whose menu slides away in the first, and when the panel is called from a scene.
 */
const LOAD_WAITS = [['start', 'startpanel.close'], ['tsystem', 'systempanel.open']]; // the script, and the line before its wait
function loadAtOnce() {
  if (!LOAD_AT_ONCE || !game.startPanel.stays || game.wait.state <= 1) return;
  const line = (i) => game.program?.ins[i];
  const wait = line(game.pc - 1), before = line(game.pc - 2);
  if (wait?.ins.word !== 'wait' || before?.stem !== wait.stem) return;
  const stem = String(wait.stem ?? '').toLowerCase();
  if (LOAD_WAITS.some(([script, word]) => script === stem && word === before.ins.word)) game.clearWait(1);
}

/**
 * Puts a record back, once its script and music are in. Gives a note's name if it can't. `live`: whether the panel
 * that asked still waits for it; closed meanwhile, the game has gone on and the record is left where it is.
 */
async function resume(rec, live = () => true) {
  const from = game;
  await assets.all([['script', rec.stem], ['script', 'tsystem'], ...(rec.music ? [['sound', rec.music]] : []), ...uiPictures(game)]);
  if (!live() || game !== from) return null;
  if (!game.resume(rec)) return 'badSave';
  log.clear();
  entered(rec.stem);
  return null;
}

async function quickLoad(live) {
  const rec = records.quick;
  return rec ? resume(rec, live) : 'noQuick';
}

/**
 * The save made last, the quick save or one of the eight slots: storage notes the key of each as it is written.
 * Saves from before that was noted, or a slot since deleted: the quick save, else the first slot that holds one.
 */
function latestSave() {
  const read = (key) => (key === 'quick' ? records.quick : SAVE_KEY.test(key || '') ? game.saves.read(Number(key.slice(4))) : null);
  const last = read(storage.get('latest'));
  if (last) return last;
  if (records.quick) return records.quick;
  for (let n = 0; n < SLOTS; n++) {
    const rec = game.saves.read(n);
    if (rec) return rec;
  }
  return null;
}

/** The main menu's Continue: the last save loaded as a quick load is. */
async function continueGame(live) {
  const rec = latestSave();
  return rec ? resume(rec, live) : 'noQuick';
}

async function jump(stem, live) {
  const rec = records.entry(stem);
  return rec ? resume(rec, live) : 'noJump';
}

async function toTitle(live = () => true) {
  const from = game;
  await assets.all([['script', 'start'], ['script', 'tsystem']]);
  if (!live() || game !== from) return null;
  game.toTitle();
  log.clear();
  return null;
}

function exportFile() {
  const name = `girlfriend-of-steel-2nd-saves-${new Date().toISOString().slice(0, 10)}.json`;
  // The Android app's page cannot download what the page itself made: the app asks where to put the file, writes
  // it, and says when it is written (`appsaved`, below), which is when the note is shown.
  const app = appBridge();
  if (app?.saveFile) {
    app.saveFile(name, 'application/json', records.exportText());
    return null;
  }
  const blob = new Blob([records.exportText()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'exported';
}

/** Asks for a file and takes its saves in. Gives the note to show, or nothing if no file was picked. */
function importFile(live) {
  return new Promise((resolve) => {
    importInput.value = '';
    let settled = false;
    const done = (note) => {
      if (settled) return;
      settled = true;
      importInput.removeEventListener('change', picked);
      importInput.removeEventListener('cancel', cancelled);
      window.removeEventListener('focus', back);
      resolve(note);
    };
    const cancelled = () => done(undefined);
    // where the dialog's `cancel` is not sent: the window has the focus again and no file came
    const back = () => setTimeout(() => { if (!importInput.files.length) done(undefined); }, 600);
    const picked = async () => {
      const file = importInput.files[0];
      if (!file) return done(undefined);
      let ok = false;
      try {
        const backup = records.prepareImport(await file.text());
        if (backup && live()) {
          // Check each script once, without fetching the pictures and sound for every visited scene.
          const stems = new Set(backup.saves.map(rec => rec.stem.toLowerCase()));
          for (const stem of stems) assets.ahead(stem, 0);
          await assets.all([...stems].map(stem => ['script', stem]));
          ok = live() && backup.saves.every(rec => game.fits(rec)) && backup.commit();
        }
      } catch {
        // a file that can't be read is no save file
      }
      if (ok) { // what the game read when it started is read again
        settings.reread();
        game.refreshSlots();
        game.album.readKept();
      }
      return done(ok ? 'imported' : 'badFile');
    };
    importInput.addEventListener('change', picked);
    importInput.addEventListener('cancel', cancelled);
    window.addEventListener('focus', back);
    importInput.click();
  });
}

window.addEventListener('storage', ({ key }) => {
  if (key === null || /^gos2\.save[0-7]$/.test(key)) game?.refreshSlots();
});

// ---- a script entered: its record for the jumps, the rest of its files, and the scripts it may load ----

function entered(stem, rec = null) {
  if (rec) records.entered(stem, rec, game.vars.builtins);
  const parsed = assets.script(stem);
  if (!parsed) return;
  // All of it: looked ahead to, only its first files were asked for. Not the album's script, which holds the scene
  // of every one of its 81 pictures (over 500 MB decoded, measured) and shows one only when it is picked: that
  // scene's files are asked for at the pick (`albumScene`).
  if (stem !== ALBUM_SCRIPT) assets.prefetchScript(parsed);
  if (!AHEAD) return;
  for (const ins of parsed.instructions) {
    const to = ins.word === 'load' && ins.args[0] && ins.args[0].type !== 3 ? ins.args[0].text : null;
    if (to) assets.ahead(to, AHEAD_FILES);
  }
}

/**
 * The album's picture `number` picked: the files of its scene start loading, ahead of the lines that wait for
 * them. The script's `on.goto` lines list the scenes' labels in the album's order; a scene runs from its label to
 * the next label in the script.
 */
function albumScene(number) {
  const parsed = game.program?.stem === ALBUM_SCRIPT ? assets.script(ALBUM_SCRIPT) : null;
  if (!parsed) return;
  const labels = parsed.instructions.filter((i) => i.word === 'on.goto').flatMap((i) => i.args.slice(1).map((a) => a.text.toLowerCase()));
  const from = parsed.labels[labels[number]];
  if (from === undefined) return;
  const to = Math.min(...Object.values(parsed.labels).filter((at) => at > from), parsed.instructions.length);
  assets.prefetchScript(parsed, null, from, to);
}

// ---- skip and auto-advance ----
let skipping = false; // the panel's row: until a choice or a click
let ctrlHeld = false;
let twoFingers = false;
let skipNote = null;

function startSkip() {
  skipping = true;
  skipNote = say(wordsOf(lang).notes.skipping, 0);
}

function stopSkip() {
  if (!skipping) return;
  skipping = false;
  skipNote?.remove();
  skipNote = null;
}

/** Whether a skip may cut the wait the game is in: not at a choice, and not with a panel up. */
const canSkip = () => game.select.state === 0 && !game.panelOpen();

let autoAt = null;
// Which line a voice is of: the voice channel's end as last seen, and how many click waits had ended when it
// changed (`game.clicks`). A voice begun since the last click wait ended is the line's own; one still sounding from
// the line before, which a hand's click or a skip left behind, is not. Seen after every tick, a skip's too.
let voiceEnd = 0;
let voiceLine = -1;
function noteVoice() {
  const end = game.sound.ch(CHANNEL.voice).until;
  if (end === voiceEnd) return;
  voiceEnd = end;
  voiceLine = end ? game.clicks : -1; // 0: silenced by a load or a jump
}
/** Auto-advance: a click of its own once a line has been read, in a text's click wait and nowhere else. */
function autoClick(input) {
  const waiting = game.wait.click && game.text.marker && game.text.state === 1 && game.select.state === 0 && !game.panelOpen();
  if (!waiting) {
    autoAt = null;
    return;
  }
  if (!settings.get('auto')) return;
  const voiced = voiceLine === game.clicks;
  if (voiced && game.sound.playing(CHANNEL.voice)) { // its voice is heard out first
    autoAt = null;
    return;
  }
  if (autoAt === null) {
    // what is shown: the window's rows, and where they are wrapped again those gone off its top too (render.js)
    const rows = reflows(game.text.lang) ? [...game.text.gone, ...game.text.lines] : game.text.lines;
    const letters = rows.reduce((n, cells) => n + (cells || []).reduce((m, c) => m + c.text.length, 0), 0);
    autoAt = now() + (voiced ? 500 : 700 + 55 * letters); // after its voice a beat; with none, time to read
  }
  if (now() >= autoAt) {
    input.click = true;
    autoAt = null;
  }
}

// ---- input: what happened since the last tick, and where the pointer is ----
let pending = { keys: [] };
let pointer = null;
let moved = false;
let liftPointer = false; // a finger's tap: the pointer goes once the game has seen its click
// `pointer` is in the page's pixels on the canvas (or on the phone panel's): each part of the frame is given it in
// its own, the game's (layout.js, `pointOn`), since the parts differ in place and size
const toScreen = (e) => {
  const { x, y } = pointIn(phone ? overlay : canvas, e);
  return { x, y };
};

// Where the frame's parts are on the window (layout.js): worked out again before each frame is drawn
let view = arrange(800, 600);
const touching = () => coarse.matches || lastPointerType === 'touch';
function look() {
  renderer.fit(); // as many of the screen's pixels as it shows
  const w = canvas.clientWidth || 800;
  const h = canvas.clientHeight || 600;
  // by the display's own pixels even where the canvas has fewer (a 5K display), so a size is the same on every display
  const start = menuLayout(w, h);
  // the system panel that the main menu's Load brought stands beside the menu, which is still drawn (main-menu.js);
  // so does the Pause Panel that its Start and Settings bring, until it has gone: the menu leaves first when a
  // game starts or a save comes in, and the panel slides out from where it stood. Opened in a game, it is in the middle
  const pause = panel.active && panel.overMenu;
  const beside = game && (pause || (game.systemPanel.state !== 0 && game.startPanel.presence(game) > 0)) ? start : null;
  view = arrange(w, h, { dpr: window.devicePixelRatio || 1, touch: touching(), story: isScene(game), wide: settings.get('layout') === 'wide', panelUp: panelUp(game), beside, pause, system: !!game && game.systemPanel.state !== 0, picture: isAlbumPicture(game) });
  view.start = start;
  view.quiet = view.picture && albumHint; // the text up is the album's hint under a picture, which is not drawn
  // the album is laid out for the window it is on, and takes the pointer by the same numbers (album-view.js)
  view.album = albumLayout(w, h);
  if (game) game.album.lay = view.album;
  // the two tabs' buttons for the keyboard lie over where the canvas draws them
  const { x, s } = view.strip;
  const at = `${x}|${s}`;
  if (at !== stageBox.dataset.strip) {
    stageBox.dataset.strip = at;
    stageBox.style.setProperty('--tabs', `${STRIP.h * s}px`); // the hint of the swipe stands under them (css/site.css)
    for (const [button, b] of [[pauseButton, STRIP.pause], [fullButton, STRIP.full]]) {
      Object.assign(button.style, { left: `${x + b.x * s}px`, top: `${b.y * s}px`, width: `${b.w * s}px`, height: `${b.h * s}px` });
    }
  }
}

/** The pointer in the strip's pixels: the two tabs are at its right end. */
const onStrip = () => pointOn(view.strip, pointer);
/** The tab under the pointer. */
const stripHit = () => strip.hit(onStrip());

/**
 * A phone on its side has the album's switches and close box along the top edge, where the tabs come down: while
 * the album is up there the tabs stay out, and the edge is the album's alone.
 */
const tabsOut = () => !!game && game.album.shown() && !!view.album?.short;

/** Whether the pointer is on the system panel's close box while that panel takes input. */
function onSystemClose() {
  const sp = game.systemPanel;
  const p = pointOn(view.panel, pointer);
  return !!p && sp.state === 1 && !sp.held && game.select.state === 0 && sp.row.switches.some((s) => s.hit && s.contains(p.x, p.y));
}

/**
 * The main menu's music is not waited for, as its art is: Start would wait 2 MB longer. It is asked for with the
 * art, and where the menu is up and its music was begun unheard (the file not in yet, or dropped since for room),
 * it is begun again once the file is in.
 */
function menuTune() {
  const unheard = game.startPanel.state !== 0 && game.sound.musicOn && game.sound.musicName === MENU_MUSIC && audio.silent(CHANNEL.music);
  if (unheard && assets.sound(MENU_MUSIC)) game.playMenuMusic(true);
}

/** Whether the pointer is on the team's logo over the main menu's title, with nothing over the menu. */
const onTeamLogo = () => !!game && !panel.active && game.select.state === 0 && game.systemPanel.state === 0 && !game.album.shown()
  && game.startPanel.onLogo(pointer, view.start, game.lang);

/** A click at the pointer: the strip's first, then the game's or the panel's. */
function press(type) {
  if (!game) return;
  if (!panel.active) {
    // where the album has a control (its close box is by the top edge on every screen), the click is the album's;
    // so is the system panel's close box its own, which in full on a phone is within the top edge's rows
    const albums = (game.album.shown() && game.album.at(pointer).sw >= 0) || onSystemClose();
    if (!albums) {
      const hit = stripHit();
      if (hit === 'pause') return openPause();
      if (hit === 'full') return toggleFull();
      // the team's logo is by the top edge on a phone on its side: a tap on it is the logo's, and not the edge's
      // that brings the tabs down. Its site opens in a tab of its own, and the game is left as it is
      if (onTeamLogo()) {
        window.open(TEAM_SITE, '_blank', 'noopener');
        return undefined;
      }
      // a tap at the top edge, or a click there while the tabs are on their way down, brings them down and is not the game's
      const p = onStrip();
      if (!tabsOut() && p && strip.y < 0 && p.y >= 0 && p.y < (type === 'touch' ? STRIP.h + 10 : 14)) return strip.show(type === 'touch' ? 3500 : 1500);
    }
    if (skipping) return stopSkip();
  }
  pending.click = true;
  return undefined;
}

const fingers = new Map(); // pointerId → { x, y, at, moved, done }
let dialDrag = null;
function releaseDial(point = null) {
  dialDrag?.adjust(point, true);
  dialDrag = null;
}
let longPress = null;
/** The game's canvas and the phone panel's take the pointer alike. */
const onScreens = (type, handler, options) => {
  for (const el of [canvas, overlay]) el.addEventListener(type, handler, options);
};

onScreens('pointermove', (e) => {
  const p = toScreen(e);
  if (dialDrag) {
    if (e.pointerId === dialDrag.id) dialDrag.adjust(forPanel({ pointer: p }).pointer, false);
    return;
  }
  const f = fingers.get(e.pointerId);
  if (f) {
    const dx = p.x - f.x;
    const dy = p.y - f.y;
    if (!f.moved && Math.hypot(dx, dy) > 14) {
      f.moved = true;
      clearTimeout(longPress);
    }
    if (f.moved && !f.done && fingers.size === 1) {
      if (panel.active) pending.scroll = (pending.scroll || 0) + (pointer ? (pointer.y - p.y) / (phone || panel.chartOpen ? 1 : view.pausePanel.s) : 0); // a list moves with the finger
      else if (dy > SWIPE_PX && Math.abs(dx) < dy * 0.7 && performance.now() - f.at < 700) { // a swipe down
        f.done = true;
        openPause();
      }
    }
  }
  pointer = p;
  moved = true;
  lastPointerType = e.pointerType || 'mouse';
});
onScreens('pointerdown', (e) => {
  if (dialDrag) return;
  pointer = toScreen(e);
  moved = true;
  lastPointerType = e.pointerType || 'mouse';
  const adjust = e.button === 0 && !fingers.size && panel.startDial(forPanel({ pointer }).pointer);
  if (!adjust && e.pointerType !== 'touch') {
    if (e.button === 0) press('mouse');
    if (e.button === 2) pending.rclick = true;
    return;
  }
  try {
    e.currentTarget.setPointerCapture(e.pointerId); // the finger stays the canvas's when it slides off it
  } catch {
    // a finger already lifted can't be captured; its lift still arrives
  }
  if (adjust) {
    dialDrag = { id: e.pointerId, adjust };
    return;
  }
  fingers.set(e.pointerId, { ...pointer, at: performance.now(), moved: false, done: false });
  clearTimeout(longPress);
  if (fingers.size === 2) { // two fingers held: skip, as Ctrl held
    twoFingers = true;
    for (const f of fingers.values()) f.done = true;
    return;
  }
  const id = e.pointerId;
  longPress = setTimeout(() => { // one finger held still: the right button
    const f = fingers.get(id);
    if (!f || f.moved || f.done || fingers.size !== 1) return;
    f.done = true;
    pending.rclick = true;
    navigator.vibrate?.(15);
  }, LONG_PRESS_MS);
});
const lift = (e) => {
  if (dialDrag?.id === e.pointerId) {
    pointer = e.type === 'pointerup' ? toScreen(e) : null;
    releaseDial(forPanel({ pointer }).pointer);
    if (e.pointerType === 'touch') liftPointer = true;
    return;
  }
  const f = fingers.get(e.pointerId);
  if (!f) return;
  fingers.delete(e.pointerId);
  clearTimeout(longPress);
  if (fingers.size < 2) twoFingers = false;
  if (e.type === 'pointerup' && !f.moved && !f.done) { // a tap: the click comes as the finger lifts
    pointer = toScreen(e);
    moved = true;
    press('touch');
  }
  if (!fingers.size) liftPointer = true;
};
onScreens('pointerup', lift);
onScreens('pointercancel', lift);
onScreens('lostpointercapture', (e) => {
  if (dialDrag?.id === e.pointerId) releaseDial();
});
onScreens('pointerleave', (e) => {
  if (e.pointerType !== 'touch') pointer = null;
});
onScreens('contextmenu', (e) => e.preventDefault());
onScreens('wheel', (e) => {
  if (!panel.active) return;
  pending.scroll = (pending.scroll || 0) + (e.deltaMode === 1 ? e.deltaY * 26 : e.deltaY);
  e.preventDefault();
}, { passive: false });

const KEYS = { ArrowLeft: KEY.left, ArrowRight: KEY.right, ArrowUp: KEY.up, PageUp: KEY.up, ArrowDown: KEY.down, PageDown: KEY.down };
window.addEventListener('keydown', (e) => {
  if (!game) return;
  if (e.key === 'Control') {
    ctrlHeld = true;
    return;
  }
  // Enter and Space on a control are the control's own (the strip's buttons); every other key is the game's
  if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea')) return;
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  // A key held down comes again and again. The arrows move on by it, and Enter and Space read on through a scene's
  // lines; every other key acts once a press, and a held Enter or Space picks nothing: not a choice, a switch, nor
  // the answer to a page that came up under it (Start's New game or Continue, the Pause Panel's Resume).
  const held = e.repeat;
  if (e.key === 'Enter' && e.altKey) {
    if (!held) toggleFull();
  } else if ((e.key === 'Enter' || e.key === ' ') && !e.metaKey && !e.altKey) {
    // (with Cmd, Win or Alt they are the system's or the browser's: Cmd+Space, Alt+Space. Ctrl is the game's own
    // skip key, and a choice is picked with it held)
    if (held && (panel.active || !canSkip())) {
      // nothing
    } else if (skipping) stopSkip();
    else pending.enter = true;
  } else if (e.key === 'Escape') {
    // Esc is the way out and back everywhere: out of a skip, back a page in the Pause Panel, out of the game's
    // system panel or album as in the original, and from the game itself (its start panel too) into the Pause Panel
    if (held) {
      // nothing
    } else if (skipping) stopSkip();
    else if (panel.active || game.systemPanel.state !== 0 || game.album.shown()) pending.esc = true;
    else openPause();
  } else if (KEYS[e.key]) pending.keys.push(KEYS[e.key]);
  else if (e.code === 'KeyP' && plain) {
    if (!held) togglePause();
  } else if ((e.code === 'KeyL' || e.key === 'l' || e.key === 'L') && plain) { // KeyL: the same key with a Russian layout, where it types д
    if (!held) switchLanguage();
  } else return;
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Control') ctrlHeld = false;
});
window.addEventListener('blur', () => {
  releaseDial();
  ctrlHeld = false;
  twoFingers = false;
});

// the two tabs' buttons for the keyboard and for screen readers: the canvas draws them
for (const [button, name, act] of [[pauseButton, 'pause', () => togglePause()], [fullButton, 'full', toggleFull]]) {
  button.addEventListener('click', act);
  button.addEventListener('focus', () => { strip.focus = name; });
  button.addEventListener('blur', () => { if (strip.focus === name) strip.focus = null; });
}
function labelButtons() {
  const w = wordsOf(lang).strip;
  pauseButton.textContent = w.pause;
  fullButton.textContent = isFull() ? w.window : w.full;
}
document.addEventListener('fullscreenchange', labelButtons);

/**
 * Another language from this frame on (the next, or `to`): the text, the choice open, and the pictures each copy
 * has its own of. The new language's menu art and the pictures the scripts in hand name start loading now; until
 * each is in, the other copy's is drawn.
 */
function switchLanguage(to = null) {
  lang = to && LANGS.includes(to) ? to : LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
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
  panel.langChanged();
  labelButtons();
  if (!panel.active) say(LANG_NAMES[lang]);
}

const takeInput = () => {
  const input = { ...pending, pointer, moved };
  pending = { keys: [] };
  moved = false;
  if (liftPointer) { // the finger is off the screen: nothing stays highlighted under where it was
    liftPointer = false;
    pointer = null;
    input.lifted = true;
  }
  return input;
};

/**
 * The game's own input from the page's: the pointer where the game expects it, a finger's highlight let go. What
 * the game hit-tests (the choice box, the command bar, its panels) is on one part of the frame at a time.
 */
function forGame(input) {
  // The original's Esc was its skip, as right click is, and alone jumped past the opening and the credits
  // (on.skip). Esc opens the Pause Panel here, so right click has that jump as well.
  const esc = input.esc || (input.rclick && !!game?.skipTarget);
  const out = { keys: input.keys, click: input.click, rclick: input.rclick, enter: input.enter, esc };
  // the choice box has a size of its own (layout.js); while it is up it alone takes the pointer
  const start = game.startPanel.state !== 0 && game.select.state === 0;
  // the system panel is read where it is drawn: on a phone its questions' text window is not at the same place (layout.js)
  const part = start ? view.start : game.select.state !== 0 ? view.select : game.systemPanel.state !== 0 ? view.panel : view.hud;
  // the album is on the window itself, in the page's pixels
  out.pointer = (game.album.shown() ? input.pointer : pointOn(part, input.pointer)) || offScreen;
  if (start && !input.moved && !input.click && (game.startPanel.row.keyboard || input.keys.length)) out.pointer = null;
  return out;
}
const offScreen = { x: -1, y: -1 };

/** The Pause Panel's: the pointer in the panel's pixels (the phone's panel counts in its canvas's own). */
function forPanel(input) {
  return phone || panel.chartOpen ? input : { ...input, pointer: pointOn(view.pausePanel, input.pointer) };
}

/**
 * Whether the line being printed is one of the album's own two hints ("Interrupt by right-clicking.", "Close by
 * left-clicking."): the prints of the routine every entry is shown by (`visual01`, up to `visual01jump`), not a
 * line of an entry's own scene (one has one: "Pen Pen multiplies with a click."). A picture shown in full goes
 * without them (layout.js, `picture`; render.js).
 */
let albumHint = false;
function isAlbumHint() {
  if (game.program?.stem !== ALBUM_SCRIPT) return false;
  const { visual01: from, visual01jump: to } = game.program.labels || {};
  return from !== undefined && to !== undefined && game.pc >= from && game.pc < to;
}

/**
 * The album closed by its box: its script fades the music out and waits 60 frames (2.2 s) for that before it
 * hands back to the menu. The fade runs on the sound's own clock here and needs no waiting for, so that wait is
 * over as soon as the album has slid away, and the menu comes in while the music is still going down.
 */
function albumGone() {
  const w = game.wait;
  if (!game.album.leaving || game.album.state !== 0 || game.program?.stem !== ALBUM_SCRIPT) return;
  if (w.state > 1 && !w.text && !w.click && !w.sound && !w.timer) w.state = 1;
}

// ---- the loop ----
let last = 0;
let owed = 0;
let uiOwed = 0;
let lastReal = 0;
let before = null; // the game as it was before its last tick, for drawing between ticks
let beforeMenus = null;
let introduced = false; // whether the tabs have shown themselves since the game started

// ---- a frame that shows what the last one did is not drawn again ----

const STIR_MS = 300; // after the player's last move every frame is drawn for so long, whatever it shows
// and one is drawn in so long at the least: the pictures on the screen stay in use (assets.js drops what nothing
// has drawn for KEEP_MS), and a change this page has no way to see is up no later than that
const BEAT_MS = 1000;
let stirred = 0;
const stir = () => { stirred = performance.now(); };
for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'wheel', 'focus', 'blur', 'resize']) {
  window.addEventListener(type, stir, { capture: true, passive: true });
}
for (const type of ['visibilitychange', 'fullscreenchange']) document.addEventListener(type, stir);
document.fonts?.addEventListener?.('loadingdone', stir); // letters drawn before their font came are drawn again
let shown = { key: null, exact: false, at: 0 }; // the frame last drawn
const still = { drawn: 0, left: 0, checked: 0, wrong: [] }; // counts, for measuring (port.still)

const switchKey = (s) => [s.phase, s.lit, s.highlighted, s.hit];
/** One of the game's panels as it is drawn: all it holds, but of its switches what changes and not their tables. */
function panelKey(p, up = p.state !== 0) {
  if (!up) return 0;
  return Object.keys(p).map((k) => {
    if (k === 'row') return p.row?.switches ? [p.row.highlight, p.row.switches.map(switchKey)] : p.row;
    if (k === 'switches') return p.switches.map(switchKey);
    return k === 'sizes' || k === 'storage' || k === 'lay' ? 0 : p[k];
  });
}
const plain = (o) => Object.values(o).filter((v) => typeof v !== 'object' && typeof v !== 'function');

/**
 * All that a frame is drawn from, as text: two frames of the same text show the same, but for what stands between
 * two ticks' places (smooth.js, `still`). Wider than what is drawn rather than narrower: more in it costs a frame
 * drawn for nothing, and something left out is a change that is not shown. Null where it cannot be told.
 */
function showing() {
  try {
    const { stage, text } = game;
    const menu = game.startPanel.presence(game);
    const bare = text.state === 1 && (view.onPicture || view.picture);
    return JSON.stringify([
      stage.drawn, stage.bg, stage.faceDrawn, stage.events[2].drawn(), stage.events[3].drawn(),
      text, text.marker ? Math.floor(game.frames / 4) % 2 : 0, bare ? game.printsAhead() : 0, { ...game.select, anim: 0 },
      panelKey(game.bar), menu, panelKey(game.startPanel, menu > 0), panelKey(game.systemPanel),
      panelKey(game.album, game.album.shown() || !!game.album.lingers?.(game)),
      view, pointer, lang, game.lang, settings.values, canvas.width, canvas.height, assets.bytes, isFull(),
      strip.y, strip.over, strip.focus, overlay.hidden || [overlay.clientWidth, overlay.clientHeight, window.devicePixelRatio],
      panel.active && [plain(panel), panel.pages.length, panel.page, panel.note, panel.press?.left, panel.hint,
        panel.log.key, panel.log.scroll, panel.closeSwitch && switchKey(panel.closeSwitch), plain(panel.flow), !!dialDrag],
    ]);
  } catch {
    return null;
  }
}

/** Draws the frame: the game, the two tabs over it and the Pause Panel. */
function paint(between, menus, part) {
  renderer.draw(game, between, view, menus);
  renderer.begin(view.strip, { rows: STRIP.h + 2 }); // the two tabs
  strip.paint(renderer.ctx, part);
  if (!overlay.hidden) {
    sizePhone();
    overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
    overlayCtx.setTransform(phone.dpr, 0, 0, phone.dpr, 0, 0);
    if (panel.chartOpen) panel.paintChart(overlayCtx, phone.w, phone.h, phone.dpr);
    else panel.paint(overlayCtx, part);
  } else if (panel.chartOpen) {
    renderer.flush();
    panel.paintChart(renderer.out, canvas.clientWidth, canvas.clientHeight, renderer.q);
  } else if (panel.active) {
    // the panel is smaller than the window: the game round it goes dark as it comes in, and it comes from the window's edge
    const off = panel.offset(part);
    renderer.dim(0.55 * (1 - Math.min(1, Math.abs(off) / 600)));
    renderer.begin(view.pausePanel, { dy: off * view.pauseSlide });
    panel.paint(renderer.ctx, part, true);
  }
  renderer.flush();
}

// ?still=check: both canvases' pixels, and how many differ between a frame left as it was and the same frame drawn
function pixels() {
  return [[renderer.out, canvas], ...(overlay.hidden ? [] : [[overlayCtx, overlay]])]
    .map(([g, c]) => new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer));
}
function compare(was, is, key) {
  still.checked++;
  const sizes = [canvas, overlay];
  let differ = 0;
  const box = [Infinity, Infinity, -1, -1]; // the pixels that differ lie within it
  for (let c = 0; c < Math.max(was.length, is.length); c++) {
    if (was[c]?.length !== is[c]?.length) {
      differ = -1;
      break;
    }
    const w = sizes[c].width;
    for (let i = 0; i < is[c].length; i++) {
      if (was[c][i] === is[c][i]) continue;
      differ++;
      const x = i % w;
      const y = (i - x) / w;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  }
  if (differ && still.wrong.length < 20) still.wrong.push({ differ, box, stem: game.program?.stem, pc: game.pc, panel: panel.active && panel.page?.name, key });
}

function loop(real) {
  try {
    const passed = Math.max(0, real - lastReal);
    lastReal = real;
    // Bound catch-up after a stall. A click belongs to only one clock, even when both tick here.
    uiOwed += document.hidden ? 0 : Math.min(5 * MENU_MS, passed);
    while (uiOwed >= MENU_MS) {
      uiOwed -= MENU_MS;
      if (panel.active) {
        panel.tick(forPanel(takeInput()));
        strip.tick(null, true);
      } else {
        if (SMOOTH) beforeMenus = { panels: capturePanels(game) };
        game.menuFrame(game.menuWaiting() ? forGame(takeInput()) : undefined);
        // the Album switch under the pointer or pressed: its first page is asked for while the menu slides away
        if (game.startPanel.state !== 0 && game.startPanel.row.highlight === ALBUM_SWITCH) game.album.ask(1);
        strip.tick(onStrip(), tabsOut());
      }
    }
    let between = SMOOTH ? new Between(null, 1) : null; // paused or skipping: where the last frame's glides end
    if (!panel.active) {
      const t = now();
      owed += t - last;
      last = t;
      const fast = skipping || ctrlHeld || twoFingers;
      // Ctrl or two fingers held where nothing can be skipped (a choice, a command bar, a panel) change nothing:
      // the game keeps its own pace there
      const quick = fast && canSkip();
      const frame = quick ? FRAME_MS / SKIP_SPEED : FRAME_MS; // the time a game frame takes
      const most = skipping ? SKIP_TICKS : quick ? SKIP_MOST : 4;
      let ran = 0;
      while ((skipping || owed >= frame) && ran < most && !game.ended && !panel.active) {
        if (SMOOTH) before = capture(game);
        const input = game.menuWaiting() ? {} : forGame(takeInput());
        if (fast) {
          if (canSkip()) input.rclick = true;
          else if (skipping) stopSkip(); // a choice: the skip is over
        } else autoClick(input);
        game.tick(input);
        loadAtOnce();
        noteVoice();
        if (!skipping) owed -= frame;
        ran++;
      }
      albumGone();
      menuTune();
      if (skipping || owed > frame * most) owed = 0; // too far behind: drop the debt rather than race
      if (!quick && SMOOTH && before) between = new Between(before, owed / FRAME_MS);
    }
    look();
    if (!introduced && isStory(game.program?.stem)) { // the tabs show themselves once, over the first scene and not the start panel
      introduced = true;
      strip.show(4000);
      hintSwipe();
    }
    const over = panel.active ? null : stripHit();
    const dial = panel.active && panel.dialAt(forPanel({ pointer }).pointer);
    const chartControl = panel.chartOpen && panel.flow.hover !== null;
    const startControl = !panel.active && (game.startPanel.under(pointOn(view.start, pointer)) || game.album.over(pointer) || onTeamLogo());
    const cursor = dialDrag ? 'grabbing' : dial?.step === 0 ? 'grab'
      : chartControl || startControl || dial || over === 'pause' || over === 'full' ? 'pointer' : '';
    canvas.style.cursor = cursor;
    if (phone) overlay.style.cursor = cursor;
    const part = uiOwed / MENU_MS;
    const menus = beforeMenus ? new Between(beforeMenus, part) : null;
    // A frame that would show what the last one drawn shows is left as it is. That is so when the game, the
    // menus and the page hold what they held then (`showing`), nothing stands between two ticks' places now or
    // stood so then, and the player has done nothing for a moment.
    const key = STILL ? showing() : null;
    const exact = (!between || between.still(game)) && (!menus || menus.still(game))
      && strip.y === strip.before && (!panel.active || panel.y === panel.before);
    const same = key !== null && key === shown.key && exact && shown.exact
      && real - stirred > STIR_MS && real - shown.at < BEAT_MS;
    if (same && CHECK_STILL) {
      const was = pixels();
      paint(between, menus, part);
      compare(was, pixels(), key);
    } else if (same) still.left++;
    else {
      paint(between, menus, part);
      shown = { key, exact, at: real };
      still.drawn++;
    }
  } catch (err) { // a fault in the port: say so on the page rather than freeze
    setPhone(false);
    report('error', err.stack || String(err));
    againButton.textContent = 'The game stopped on an error. Play again';
    againButton.hidden = false;
    return;
  }
  if (game.ended) {
    againButton.textContent = 'The game has ended. Play again';
    againButton.hidden = false;
    // The original closes when its End is confirmed, and so do the port's apps. A game stopped by a fault stays, to
    // be read and played again.
    if (inApp && game.over) {
      const app = appBridge();
      if (app?.exit) app.exit(); // Android: a WebView's page cannot close itself
      else window.close();
    }
    return;
  }
  requestAnimationFrame(loop);
}

/** Starts the game. `card` is the translators' screens if they are up: the game waits for them to go. */
async function start(card) {
  againButton.hidden = true;
  document.body.classList.add('playing');
  if (panel.active) panel.state = 0;
  setPhone(false);
  release('pause');
  if (!audio.ctx) assets.audioContext = audio.start(OWN_RATE ? undefined : 0);
  if (!holds.size) audio.resume();
  // the English copy's catalog serves every language: sizes and lengths are the same in both copies,
  // and `languages` lists the pictures Russian and Japanese have their own of, with the two only Russian has
  catalog = await catalogReady;
  for (const d of Object.values(catalog.languages || {})) for (const [kind, sizes] of Object.entries(d.only)) Object.assign(catalog.pictures[kind], sizes);
  assets.setSizes(catalog.pictures); // with the sizes of the pictures only another language has, just added
  assets.setLanguages(catalog.languages);
  LANGS = LANGS.filter((l) => (l !== 'ja' || catalog.languages?.ja) && (l !== 'es' || catalog.languages?.es) && (l !== 'pt' || catalog.languages?.pt));
  if (!LANGS.includes(lang)) {
    lang = 'en';
    assets.setLang(lang);
    document.documentElement.lang = lang;
  }
  renderer.setLang(lang);
  const env = {
    now, report, audio, random: Math.random, storage,
    startPanel: new MainMenu(() => openPause(false, 'settings'), document.querySelector('.team img'), () => openPause(false, 'begin')),
    album: (...args) => new AlbumView(...args),
    ready: (needs) => assets.ready(needs) && artIn(),
    script: (stem) => assets.script(stem),
    measure: (text) => renderer.measureItem(text),
    settingsChanged: ({ typing }) => storage.set('typing', String(typing)),
    entered,
  };
  assets.again(); // Play again: what the network failed to bring before is asked for anew
  autoAt = null;
  voiceEnd = 0;
  voiceLine = -1;
  game = new Game({ lang, catalog, env, settings: { typing: storage.get('typing') === '0' ? 0 : 1, extras: true, separateMenus: true, menuMusic: MENU_MUSIC } });
  game.select.blink = 3; // a choice picked blinks its marks three times, 3 frames each way, before the game takes it (core/select.js)
  game.album.onPick = albumScene;
  // the system panel's close box is drawn larger than the art's (render.js), and is hit where it is drawn
  game.systemPanel.row.switches.find((s) => s.pics.closed === 'spanrt1').hit = SYSTEM_CLOSE.hit;
  game.onPrint = (both) => {
    albumHint = isAlbumHint();
    if (!albumHint) log.printed(both); // a hint that is not shown is not in the log either
  };
  game.relayout = () => { // the choice open laid out again at the font now set
    if (game.select.state !== 0 && game.select.texts) game.select.relayout(game.select.texts[game.lang]);
  };
  const open = game.text.open.bind(game.text);
  game.text.open = () => { // a window opened: the log's next entry is a new one
    log.opened();
    open();
  };
  log.clear();
  window.game = game; // for checking from the console
  window.assets = assets;
  window.renderer = renderer;
  window.port = { panel, strip, settings, records, log, openPause, findHint, view: () => view, still };
  before = null;
  beforeMenus = null;
  labelButtons();
  pauseButton.hidden = fullButton.hidden = false;
  assets.keep(uiPictures(game)); // in for good: a switch under the pointer never waits on its pictures
  // Start waits for the art the main menu can bring up: its own, the text window's and the system panel's, which
  // Load's switch opens. Held back until its art had come, that panel stood a second and more behind its switch on
  // a slow line, with nothing to say why. The rest, a scene's (the command bar, the portrait's and the photo
  // window's frames: a third of it all), comes while the menu is up, and no scene's line runs before it is in (artIn)
  art = { needs: uiPictures(game).map(asNeed), in: false };
  const atMenu = [...menuPictures(game), ...windowPictures(), ...systemPictures(game)];
  assets.all([['sound', MENU_MUSIC]]).catch(() => {}); // on its way with the menu's art, and not waited for (menuTune)
  await Promise.all([assets.all([['script', 'start'], ['script', 'tsystem'], ...(MENU_FIRST ? atMenu : uiPictures(game))]), card]);
  for (const [kind, name] of uiPictures(game)) assets.want(kind, name, true);
  game.start('start'); // straight to the start panel: the original runs tinit first, whose cards it waits 8 s on
  if (game.ended) {
    game = null;
    pauseButton.hidden = fullButton.hidden = true;
    throw new Error(wordsOf(lang).notes.startFailed);
  }
  last = now();
  lastReal = performance.now();
  owed = uiOwed = 0;
  introduced = false;
  look();
  canvas.focus({ preventScroll: true });
  requestAnimationFrame(loop);
}

for (const b of [startButton, againButton]) {
  b.addEventListener('click', () => {
    holdLandscape(!!settings.get('full')); // a phone's game is landscape and has the whole screen, unless the player turned that off
    const loading = say(wordsOf(lang).notes.loading, 0);
    const card = b === startButton && lang === 'ru' ? showTeamCard(stageBox) : null; // a game started in Russian opens with the translators' screens
    start(card).catch((err) => {
      report('error', err.stack || String(err));
      // Nothing started: the button comes back. Start can be pressed while the catalog is still on its way, and a
      // catalog that then fails left the picture black, with no way on once the notice had gone. The start page
      // says itself that the game's files can't be had (front.js).
      if (b === startButton) {
        document.body.classList.remove('playing');
        document.documentElement.classList.remove('in-app'); // in an app: the start page after all, which says what is wrong
      } else againButton.hidden = false;
    }).finally(() => loading.remove());
  });
}
setIcon().catch(() => {}); // Asuka's face as the page's icon (icon.js)
// the catalog is asked for as the page opens: the start page learns from it which languages the server has
const catalogReady = fetch(at('/api/catalog/en')).then((r) => {
  if (!r.ok) throw new Error(`the server answered ${r.status} for the catalog`);
  return r.json();
});
const available = catalogReady.then((c) => LANGS.filter((l) => (l !== 'ja' || c.languages?.ja) && (l !== 'es' || c.languages?.es) && (l !== 'pt' || c.languages?.pt)));
initFront({
  lang,
  available,
  onLang: (to, chosen = true) => {
    lang = to;
    if (chosen) storage.set('lang', lang);
    document.documentElement.lang = lang;
    assets.setLang(lang);
  },
});

// The original starts the moment it is launched, with its sound, and so do the port's apps (desktop/, android/),
// which let their page make sound unasked: they open on the game itself, as Start's click does it, with the
// translators' screens first in Russian. Once the languages the copy has are known, so that a device in a language
// it has not got starts in English.
if (inApp) {
  const begin = () => startButton.click();
  available.then(begin, begin); // with no catalog Start fails, and the start page is shown with what it says
}
// Back on a phone, which the Android app passes on as this event (android/): in the game it is Esc. Before the game
// is up and once it has ended it is left to the app, which then steps aside as Back does.
document.addEventListener('appback', (e) => {
  if (!game || game.ended || !document.body.classList.contains('playing')) return;
  e.preventDefault();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true }));
});
// The Android app has written the save file where the player said (exportFile)
document.addEventListener('appsaved', () => {
  const text = wordsOf(lang).notes.exported;
  if (panel.active) panel.say(text);
  else say(text);
});
