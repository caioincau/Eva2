// Checks the port's extras that need no browser: the message log, the settings, the records (the quick save, the
// script entries, saves as a file), and the flowchart's data against the scripts.
//   node scripts/check-extras.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { controlsLayout, dialHit, dialTurn, moveControl } from '../public/js/pause-controls.js';
import { PausePanel } from '../public/js/pause-panel.js';
import { MainMenu, menuLayout } from '../public/js/main-menu.js';
import { AlbumView, albumLayout, anchorOf, cropOf, CELL_RATIO } from '../public/js/album-view.js';
import { Album, ALBUM_PICTURES } from '../public/js/core/album.js';
import { Assets } from '../public/js/assets.js';
import { heightOf, paint, scaleOf, widthOf } from '../public/js/picture-size.js';
import { erase } from '../public/js/lettering.js';
import { clearOutside } from '../public/js/panel-art.js';
import { menuFrames, MENU_MS } from '../public/js/core/timing.js';
import { FlowView, thumbOf } from '../public/js/flow-view.js';
import { NODES, CHAPTERS } from '../public/js/flow-data.js';
import { CommandBar, KEY, SystemPanel } from '../public/js/core/panels.js';
import { NAME_ARGS } from '../public/js/core/commands.js';
import { MessageLog } from '../public/js/log.js';
import { Settings, VOLUME_STEPS } from '../public/js/settings.js';
import { Records, isStory } from '../public/js/records.js';
import { wordsOf } from '../public/js/ui-words.js';
import { FRONT_WORDS } from '../public/js/front-words.js';
import { arrange, phoneLayout, pointOn, uiScale, wantsPhonePanel, PHONE, SYSTEM_CLOSE, isAlbumPicture } from '../public/js/layout.js';
import { dialogue, flow, unwrap, wrap } from '../public/js/reflow.js';
import { Renderer } from '../public/js/render.js';
import { TextWindow } from '../public/js/core/text-window.js';
import { readSite, staticPath } from '../public/js/site-paths.js';
import { HEADERS, pageFor, setId } from './pages-lib.mjs';
import { Between, capture, capturePanels } from '../public/js/smooth.js';
import { Sound } from '../public/js/core/sound.js';

/** How far the phone panel's plate (279 wide in the art) stops short of its close box. */
const PLATE_ROOM = (lay) => lay.close.x - (lay.x + 279 * lay.ft);

let failed = 0;
let checked = 0;
function same(name, got, want) {
  checked++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a === b) return;
  failed++;
  console.log(`  PROBLEM ${name}: got ${a}, expected ${b}`);
}

const memory = (from = {}) => {
  const map = new Map(Object.entries(from));
  return { map, get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v), remove: (k) => map.delete(k), keys: () => [...map.keys()] };
};

// ---- the wide layout's text window: small on a desktop, its letters kept readable on a phone, never enlarged ----
// the interface's size: a whole number of display pixels to the game's where the window has room, a half at 2560 × 1440
same('interface size by window',
  [[1470, 956, 2], [1920, 1080, 1], [2560, 1440, 1], [2560, 1440, 2], [1366, 768, 1], [1536, 864, 1.25], [3840, 2160, 1], [1100, 700, 1], [700, 500, 1]]
    .map(([w, h, d]) => uiScale(w, h, d).toFixed(3)),
  ['1.000', '1.000', '1.500', '1.500', '1.000', '0.800', '2.000', '1.000', '0.833']);
same('interface size, touch', [[844, 390, 3], [1024, 768, 2], [1366, 1024, 2]].map(([w, h, d]) => uiScale(w, h, d, true).toFixed(3)), ['0.650', '1.280', '1.517']);
{
  const round = (p) => [p.x, p.y, p.s].map((n) => +n.toFixed(2));
  const o = arrange(1470, 956, { dpr: 2 });
  same('original layout, picture over a band half as large again as the panels', [round(o.scene), round(o.hud), o.scene.rows, o.onPicture], [[83.62, 0, 1.63], [135, 56, 1.5], 436, false]);
  const w = arrange(1470, 956, { dpr: 2, wide: true });
  same('wide layout, the band\'s things at the picture\'s foot', [round(w.scene), round(w.hud), w.text.scale, w.onPicture], [[0, 77.43, 1.84], [135, -21.42, 1.5], 1, true]);
  same('panels in the window\'s middle, the tabs\' strip ending at the picture\'s right edge', [round(o.panel), round(o.strip)], [[335, 178, 1], [586.38, 0, 1]]);
  same('on a phone the tabs at the game\'s own size, at the picture\'s corner', round(arrange(740, 360, { dpr: 3, touch: true }).strip), [-190, 0, 1]);
  same('a game panel up, the band\'s things with it', round(arrange(1470, 956, { dpr: 2, wide: true, panelUp: true }).hud), [335, 178, 1]);
  same('elsewhere than a story scene, all 600 rows', [arrange(1470, 956, { dpr: 2, story: false }).scene.rows, round(arrange(1470, 956, { dpr: 2, story: false }).hud)], [600, [135, 56, 1.5]]);
  // the band's things: half as large again as the panels where there is room, and no larger than the picture
  {
    same('original layout, the band as tall as its things and the picture down to it', [+(o.scene.y + 436 * o.scene.s).toFixed(2), +(o.hud.y + 436 * o.hud.s).toFixed(2), +(o.hud.y + 600 * o.hud.s).toFixed(2)], [710, 710, 956]);
    const tight = arrange(1000, 560, { dpr: 2, wide: true }); // a small window, the picture 1.25 of the game's
    same('wide layout in a small window, the band\'s things as large as the picture and no larger', [+tight.hud.s.toFixed(2), +tight.scene.s.toFixed(2), +tight.text.scale.toFixed(2)], [1.25, 1.25, 0.99]);
    const big = arrange(2560, 1440, { dpr: 1 });
    same('a large display, the same half again', [big.u, big.hud.s, big.hud.s <= big.scene.s], [1.5, 2.25, true]);
    const up = arrange(1470, 956, { dpr: 2, panelUp: true });
    same('a panel up, the band\'s things at the panel\'s size', [up.hud === up.panel], [true]);
  }
  // the choice box: a little smaller than the band's things where they are larger than the panels
  {
    same('choice box, original and wide', [round(o.select), round(w.select)], [[225, 154.1, 1.27], [225, 76.68, 1.27]]);
    same('choice box, the middle of the band\'s top edge where the band\'s is', [+(o.select.x + 400 * o.select.s - o.hud.x - 400 * o.hud.s).toFixed(6), +(o.select.y + 436 * o.select.s - o.hud.y - 436 * o.hud.s).toFixed(6)], [0, 0]);
    const ph = arrange(844, 390, { dpr: 3, touch: true, wide: true });
    const sm = arrange(640, 480, {});
    const up = arrange(1470, 956, { dpr: 2, panelUp: true });
    same('choice box, the band\'s size under a finger, in a small window and with a panel up', [ph.select === ph.hud, sm.select === sm.hud, up.select === up.panel], [true, true, true]);
  }
  // a small window is the original's own 800 × 600, whole
  const small = arrange(640, 480, {});
  same('small window, one size for all', [round(small.scene), round(small.hud), round(small.panel)], [[0, 0, 0.8], [0, 0, 0.8], [0, 0, 0.8]]);
  const phone = arrange(844, 390, { dpr: 3, touch: true, wide: true });
  same('phone, wide: the band\'s things as large as the picture', [round(phone.scene), round(phone.hud), +phone.text.scale.toFixed(2)], [[64.2, 0, 0.89], [64.2, -146.7, 0.89], 0.79]);
  const p = pointOn(w.hud, { x: w.hud.x + 400 * w.hud.s, y: w.hud.y + 300 * w.hud.s });
  same('a point of the page on a part', [Math.round(p.x), Math.round(p.y)], [400, 300]);
}

// ---- what is drawn over what: a line straight on the picture goes over the windows there ----
{
  const orderOf = (view) => {
    const order = [];
    const note = (name) => () => { order.push(name); };
    const g = { fillRect() {}, clearRect() {}, drawImage() {} };
    const r = Object.assign(Object.create(Renderer.prototype), {
      ctx: g, open: { k: 1 }, sceneCopy: { width: 800, height: 436, getContext: () => g },
      clear() {}, begin() {}, flush() {}, drawScene() {},
      drawText: note('text'), drawSelect: note('choice box'), drawEvent: note('photo window'), drawFaces: note('portraits'), drawBar: note('command bar'),
    });
    const stage = { events: { 2: { drawn: () => ({}) }, 3: { drawn: () => null } }, faceDrawn: [{}] };
    const panels = { startPanel: { presence: () => 0 }, systemPanel: { state: 0 }, album: { shown: () => false } };
    r.draw({ stage, ...panels, text: { state: 1 }, select: { state: 1 }, bar: { state: 1 }, printsAhead: () => '' }, null, { scene: { rows: 436 }, ...view });
    return order;
  };
  same('wide layout, the line over the photo windows, the choice box and the portraits', orderOf({ onPicture: true }), ['choice box', 'photo window', 'portraits', 'text', 'command bar']);
  same('original layout, the text window under them, as the original draws it', orderOf({}), ['text', 'choice box', 'photo window', 'portraits', 'command bar']);
}

// ---- the text window's rows, wrapped for the width of their letters ----
{
  const fits = (n) => (t) => t.length <= n;
  const rows = (...t) => t.map((text) => ({ text: text.replace(/^~/, ''), wrap: text.startsWith('~') }));
  same('rows the window\'s columns broke are one paragraph again', flow(rows('Yui: Nobody knows what will happen to', 'our future. This suit is hope for', 'the future.'), '', 'en', fits(54), 4),
    ['Yui: Nobody knows what will happen to our future. This', 'suit is hope for the future.']);
  same('another speaker\'s row stays a row', flow(rows('Toji: AAAAAAH!!!', 'Kensuke: Toji! Where are you going?'), '', 'en', fits(54), 4), ['Toji: AAAAAAH!!!', 'Kensuke: Toji! Where are you going?']);
  same('a row ended well short of the window stays a row', flow(rows('Good morning.', 'It is early in the afternoon, and the', 'city sky of Tokyo-3 is clear.'), '', 'en', fits(54), 4),
    ['Good morning.', 'It is early in the afternoon, and the city sky of', 'Tokyo-3 is clear.']);
  same('a word the original split is whole again', flow(rows('Kaworu-kun in an apron……… no, I should', '~n\'t', 'fantasise……'), '', 'en', fits(54), 4), ['Kaworu-kun in an apron……… no, I shouldn\'t', 'fantasise……']);
  const typing = rows('Sure, I guess you could kill some time', 'watching TV w');
  same('a word being typed is on the line the whole word will be on', [flow(typing, 'ith', 'en', fits(52), 4), flow(typing, '', 'en', fits(52), 4)],
    [['Sure, I guess you could kill some time watching TV', 'w'], ['Sure, I guess you could kill some time watching TV w']]);
  same('rows that would not fit the window wrapped again are left as they are', flow(rows('aaaa bbbb cccc dddd eeee ffff gggg hhhh', 'iiii jjjj kkkk llll mmmm nnnn oooo pppp'), '', 'en', fits(9), 4), null);
  // a line of more rows than the window's four: the rows gone off its top are wrapped with the rest (render.js)
  const draw = { textScale: 1 }; // the renderer's two methods, on letters 12 wide: 51 to a line
  const g = { font: 'f', measureText: (t) => ({ width: t.length * 12 }) };
  const shownOf = (w, most) => Renderer.prototype.textRows.call(draw, w, g, most);
  const wholeOf = (w, ahead, most) => Renderer.prototype.wholeRows.call(draw, w, g, shownOf(w, most), ahead, most);
  const typed = (lang, parts, each) => { // the parts printed one after another, a letter at a time
    const w = new TextWindow(lang);
    w.open();
    parts.forEach((part, k) => {
      w.add(part);
      while (!w.done) {
        w.reveal(1);
        each?.(w, parts.slice(k + 1).join(''));
      }
    });
    return w;
  };
  const shinji = ['@cShinji: The population has been@nincreasing. ', 'Even apartments and@nhousing complexes have been growing@nnoticeably too, ', 'and also the number@nof research laboratory personnel.'];
  const whole = ['Shinji: The population has been increasing. Even', 'apartments and housing complexes have been growing', 'noticeably too, and also the number of research', 'laboratory personnel.'];
  let moved = 0;
  let cut = 0;
  const w5 = typed('en', shinji, (w, ahead) => {
    const shown = shownOf(w, 4);
    if (JSON.stringify(wholeOf(w, ahead, 4)) !== JSON.stringify(whole)) moved++;
    if (!shown.every((line, r) => whole[r].startsWith(line))) cut++;
  });
  same('five of the original\'s rows that are four lines wrapped again: all shown, the speaker\'s name too', shownOf(w5, 4), whole);
  same('and placed by those four lines from its first letter to its last, none of them cut', [moved, cut], [0, 0]);
  same('the original\'s own rows are as they were: four, the first gone', [w5.lines.map((cells) => cells.map((c) => c.text).join('')), w5.scrolled, w5.gone.length],
    [['increasing. Even apartments and', 'housing complexes have been growing', 'noticeably too, and also the number', 'of research laboratory personnel.'], 1, 1]);
  same('Japanese, not wrapped again, shows the window\'s rows', shownOf(typed('ja', shinji), 4)[0], 'increasing. Even apartments and');
  w5.add('@cNext.');
  w5.reveal(-1);
  same('a cleared window keeps no row of the line before', [w5.gone.length, shownOf(w5, 4)], [0, ['Next.']]);
  const rei = ['@cAyanami: You\'ll be playing the cello,@nwon\'t you, Ikari-kun? ', 'The formal attire@nof junior high school students.', '@nProfound stringed instruments. ', 'A concert@nhall swirling with jealousy and@nambition. ', 'And two pretty boys.', '@nA beautiful friendship………'];
  let other = 0;
  const w7 = typed('en', rei, (w, ahead) => { if (wholeOf(w, ahead, 6).length !== 6) other++; });
  same('six lines wrapped again: all six where there is room for six, placed as six throughout', [shownOf(w7, 6).length, shownOf(w7, 6)[0].slice(0, 8), other], [6, 'Ayanami:', 0]);
  same('and in the window the last four, the lines before them gone off its top', [shownOf(w7, 4), wholeOf(w7, '', 4)], [shownOf(w7, 6).slice(2), shownOf(w7, 6).slice(2)]);
  same('the log\'s paragraphs too, and Japanese as it is', [unwrap('Yui: Nobody knows what will happen to\nour future.\nShinji: Mm.', 'en'), unwrap('一行目\n二行目', 'ja')],
    ['Yui: Nobody knows what will happen to our future.\nShinji: Mm.', '一行目\n二行目']);
}

// ---- the log's rows broken for a narrow window: at spaces, and a run too wide for a line between its letters ----
{
  const g = { measureText: (s) => ({ width: [...s].length * 10 }) };
  same('wrap, at spaces', wrap(g, 'aaa bbb ccc\ndd', 70), ['aaa bbb', 'ccc', 'dd']);
  same('wrap, Japanese with no space: anywhere', wrap(g, 'あいうえおかきくけこ', 40), ['あいうえ', 'おかきく', 'けこ']);
  same('wrap, Japanese with a space in it: no line wider than the window', wrap(g, 'あいうえおかきくけこ さしすせそたちつてと', 80), ['あいうえおかきく', 'けこ', 'さしすせそたちつ', 'てと']);
  same('wrap, a short run after a long one shares its last line', wrap(g, 'abcdefghijkl mn', 80), ['abcdefgh', 'ijkl mn']);
}

// ---- the log: one entry a window, a print that goes on with a line added to it ----
{
  const log = new MessageLog();
  log.opened();
  log.printed({ en: '@cShinji: I can\'t help it, ', ru: '@cСиндзи: Что поделать, ', ja: '@cシンジ「しかたないだろ、', es: '@cShinji: Qué le voy a hacer, ', pt: '@cShinji: Não tem jeito, ' });
  log.printed({ en: 'I\'m in the back!', ru: 'я же сзади!', ja: '後ろなんだから！」', es: 'si voy detrás.', pt: 'eu tô atrás!' });
  log.printed({ en: '@cOne row@nand another', ru: '@cСтрока@nи ещё', ja: '@c一行@n二行', es: '@cUna línea@ny otra', pt: '@cUma linha@ne outra' });
  log.opened();
  log.printed({ en: 'After the window opened again' });
  same('log, English', log.textsIn('en'), ['Shinji: I can\'t help it, I\'m in the back!', 'One row\nand another', 'After the window opened again']);
  same('log, Russian', log.textsIn('ru'), ['Синдзи: Что поделать, я же сзади!', 'Строка\nи ещё', 'After the window opened again']);
  same('log, Japanese', log.textsIn('ja').slice(0, 2), ['シンジ「しかたないだろ、後ろなんだから！」', '一行\n二行']);
  same('log, Spanish', log.textsIn('es').slice(0, 2), ['Shinji: Qué le voy a hacer, si voy detrás.', 'Una línea\ny otra']);
  same('log, English speaker', dialogue(log.textsIn('en')[0], 'en'), { speaker: 'Shinji', text: "I can't help it, I'm in the back!" });
  same('log, Russian speaker', dialogue(log.textsIn('ru')[0], 'ru'), { speaker: 'Синдзи', text: 'Что поделать, я же сзади!' });
  same('log, Japanese speaker', dialogue(log.textsIn('ja')[0], 'ja'), { speaker: 'シンジ', text: '「しかたないだろ、後ろなんだから！」' });
  same('log, Spanish speaker', dialogue(log.textsIn('es')[0], 'es'), { speaker: 'Shinji', text: 'Qué le voy a hacer, si voy detrás.' });
  same('log, Portuguese', log.textsIn('pt').slice(0, 2), ['Shinji: Não tem jeito, eu tô atrás!', 'Uma linha\ne outra']);
  same('log, Portuguese speaker', dialogue(log.textsIn('pt')[0], 'pt'), { speaker: 'Shinji', text: 'Não tem jeito, eu tô atrás!' });
  same('log, narration', dialogue('The time is 10:30.', 'en'), { text: 'The time is 10:30.' });
  log.clear();
  same('log, cleared', log.textsIn('en'), []);
  log.printed({ en: '@cFirst@c', ru: '@cРаз@cДва', ja: '@c一', es: '@cUno@cDos', pt: '@cUm@cDois' });
  log.printed({ en: 'Second', ru: '!', ja: '二', es: '!', pt: '!' });
  same('log, clears within and at the end of a print', ['en', 'ru', 'ja', 'es', 'pt'].map(l => log.textsIn(l)),
    [['First', 'Second'], ['Раз', 'Два!'], ['一二'], ['Uno', 'Dos!'], ['Um', 'Dois!']]);
}

// The fourth switch stays in the browser, and so does Start until New game is chosen. The three return the original
// script numbers.
{
  let opened = 0;
  let asked = 0;
  const menu = new MainMenu(() => { opened++; }, null, () => { asked++; });
  const step = (input = {}) => {
    menu.tick(input);
    return menu.input(input);
  };
  for (const [i, sw] of menu.row.switches.entries()) {
    menu.openNow();
    const y = sw.y + 50;
    same('start menu, switch and plaque ' + i, [menu.under({ x: 65, y }), menu.under({ x: 275, y })], [true, true]);
    step({ pointer: { x: 275, y }, click: true });
    let picks = 0;
    for (let k = 0; k <= menu.pressFrames; k++) if (step()) picks++;
    if (i === 3) same('start menu, Settings leaves the script waiting', [opened, picks, menu.state], [1, 0, 1]);
    else if (i === 0) {
      same('start menu, Start asks and leaves the script waiting', [asked, picks, menu.state], [1, 0, 1]);
      same('start menu, nothing is picked while the question is up', [step(), step()], [false, false]);
      menu.startNow();
      same('start menu, New game is the script\'s Start', [step(), menu.number, asked], [true, 1, 1]);
      same('start menu, and it is picked once', step(), false);
    } else same('start menu, script selection ' + i, [picks, menu.number], [1, i + 1]);
  }
  // Load goes to the script, which closes the menu and calls the system panel: the menu is drawn on behind it
  {
    const load = menu.row.switches[1];
    const at = (stem, panel) => ({ pc: 0, program: { stem: 'start', ins: [{ stem }] }, systemPanel: { state: panel } });
    menu.openNow();
    step({ pointer: { x: 275, y: load.y + 50 }, click: true });
    for (let k = 0; k <= menu.pressFrames; k++) step();
    menu.close();
    same('start menu, Load: closed where it stands', [menu.state, menu.y, menu.stays], [0, menu.to, true]);
    same('start menu, Load: still shown before the panel, and under it', [menu.presence(at('start', 0), 0), menu.presence(at('tsystem', 1), 0)], [1, 1]);
    same('start menu, Load: there while the panel closes by its box', [menu.presence(at('tsystem', 0), 1000), menu.presence(at('tsystem', 0), 1300), menu.presence(at('start', 0), 1310)], [1, 1, 1]);
    menu.presence(at('tsystem', 0), 2000);
    same('start menu, Load: gone once the panel has closed for good', [menu.presence(at('tsystem', 0), 2650) < 1, menu.presence(at('tsystem', 0), 3000)], [true, 0]);
    same('start menu, Load: not there in the game loaded', [menu.presence(at('t1102', 0), 3100), menu.stays], [0, false]);
    menu.stays = true;
    menu.open();
    same('start menu, back from Load: no slide', [menu.y, menu.motion, menu.stays, menu.presence(at('start', 0))], [menu.to, null, false, 1]);
    menu.shut();
    menu.open();
    same('start menu, opened anew: it slides in', [menu.y, !!menu.motion], [menu.from, true]);
    menu.openNow();
    step({ pointer: { x: 275, y: menu.row.switches[2].y + 50 }, click: true });
    for (let k = 0; k <= menu.pressFrames; k++) step();
    menu.close();
    same('start menu, Album: it slides away as before', [menu.state, menu.stays, menu.presence(at('start', 0))], [3, false, 1]);
  }
  const plain = new MainMenu(() => {});
  plain.openNow();
  plain.tick({ pointer: { x: 275, y: plain.row.switches[0].y + 50 }, click: true });
  plain.input({ pointer: { x: 275, y: plain.row.switches[0].y + 50 }, click: true });
  let straight = 0;
  for (let k = 0; k <= plain.pressFrames; k++) {
    plain.tick({});
    if (plain.input({})) straight++;
  }
  same('start menu, with no question Start starts at once', [straight, plain.number], [1, 1]);
  step({ keys: [KEY.up] });
  step({ pointer: { x: -1, y: -1 }, click: true });
  same('start menu, a background click cannot activate keyboard focus', menu.press, null);
  const panel = new PausePanel({ closed() {} });
  panel.open(true, 'settings');
  same('start menu, opens Settings directly', [panel.page.name, panel.overMenu], ['settings', true]);
  panel.back();
  same('start menu, Settings back closes the overlay', panel.state, 3);
  panel.state = 0;
  panel.open(true);
  same('the Pause Panel in a game is not over the menu', [panel.page.name, panel.overMenu], ['main', false]);
}

// Start's question: New game or Continue, Continue lit first where there is a save and off where there is none.
{
  let save = null;
  let fresh = 0;
  let continued = 0;
  const panel = new PausePanel({
    closed() {},
    lang: () => 'en',
    do: { latest: () => save, newGame: () => { fresh++; }, continueGame: async () => { continued++; return null; } },
  });
  const answer = async (input) => {
    panel.tick(input);
    for (let i = 0; i < menuFrames(2); i++) panel.tick({});
    await null;
    await null;
  };
  const reopen = () => {
    panel.state = 0;
    panel.open(true, 'begin');
  };
  reopen();
  same('start question, no save: New game is lit', [panel.page.name, panel.page.control, panel.overMenu], ['begin', 'fresh', true]);
  panel.tick({ keys: [KEY.down] });
  await answer({ enter: true });
  same('start question, no save: Continue only says so', [continued, panel.state, panel.note?.text], [0, 1, wordsOf('en').begin.none]);
  panel.tick({ keys: [KEY.up] });
  await answer({ enter: true });
  same('start question, New game starts and closes', [fresh, continued, panel.state], [1, 0, 3]);
  save = { stem: 't1102' };
  reopen();
  same('start question, a save: Continue is lit', panel.page.control, 'continue');
  await answer({ esc: true });
  same('start question, Escape goes back to the menu', [fresh, continued, panel.state], [1, 0, 3]);
  reopen();
  await answer({ enter: true });
  same('start question, Continue loads and closes', [fresh, continued, panel.state], [1, 1, 3]);
  reopen();
  const { x, y } = panel.m.controls.confirm.yes;
  await answer({ click: true, pointer: { x: x + 20, y: y + 20 } });
  same('start question, a click on New game', [fresh, continued, panel.state], [2, 1, 3]);
  for (const lang of ['ru', 'ja', 'es', 'pt']) same(`start question words, ${lang}`, Object.keys(wordsOf(lang).begin).sort(), Object.keys(wordsOf('en').begin).sort());
}

// A second Enter must not accidentally abandon the current game.
{
  let jumps = 0;
  const panel = new PausePanel({ do: { jump: () => { jumps++; } } });
  panel.open(true);
  const answer = (input) => {
    panel.tick(input);
    for (let i = 0; i < menuFrames(2); i++) panel.tick({});
  };
  const jump = () => panel.confirmJump(CHAPTERS[0].stem);
  jump();
  answer({ enter: true });
  same('confirm, Enter defaults to No', [jumps, panel.page.name], [0, 'main']);
  jump();
  panel.tick({ keys: [KEY.up] });
  answer({ esc: true });
  same('confirm, Escape cancels with Yes highlighted', [jumps, panel.page.name], [0, 'main']);
  jump();
  const { x, y } = panel.m.controls.confirm.yes;
  panel.tick({ moved: true, pointer: { x: x + 20, y: y + 20 } });
  panel.tick({ moved: true, pointer: { x: 100, y: 200 } });
  same('confirm, leaving Yes restores No', panel.page.control, 'no');
  answer({ click: true, pointer: { x: x + 20, y: y + 20 } });
  same('confirm, clicking Yes runs the action once', jumps, 1);
  // A double click on what asks (the Quick load lamp's top is under Yes): its second click answers nothing
  const at = { x: x + 20, y: y + 20 };
  const again = async () => { // the action over and the panel closed by it: open again, on a new question
    await null;
    await null;
    panel.state = 0;
    panel.open(true);
    jump();
  };
  await again();
  panel.tick({ pointer: at });
  for (let i = 0; i < 8; i++) panel.tick({ pointer: at }); // 150 ms on
  answer({ click: true, moved: true, pointer: at });
  same('confirm, the second click of a double click answers nothing', [jumps, panel.busy, panel.page.name], [1, false, 'confirm']);
  for (let i = 0; i < Math.round(400 / MENU_MS); i++) panel.tick({ pointer: at });
  answer({ click: true, moved: true, pointer: at });
  same('confirm, a click on Yes once the question has been up a while', jumps, 2);
  await again();
  panel.tick({});
  answer({ click: true, moved: true, pointer: at });
  same('confirm, a tap at once with no pointer known answers nothing', [jumps, panel.busy, panel.page.name], [2, false, 'confirm']);
  panel.tick({ pointer: { x: 100, y: 200 } });
  panel.tick({ pointer: { x: 130, y: 240 } });
  answer({ click: true, moved: true, pointer: at });
  same('confirm, a click at once after the pointer has moved is an answer', jumps, 3);
}

// A dial goes by how far the wheel or the finger has travelled, not by how many ticks brought some travel; and the
// hint is looked for once a pause.
{
  const kept = memory();
  const settings = new Settings(kept);
  let searches = 0;
  const stops = [];
  const panel = new PausePanel({
    closed() {},
    lang: () => 'en',
    langs: () => ['en'],
    settings,
    records: { quick: null, visited: () => false },
    game: () => ({ typing: 1, program: { stem: 't1102' } }),
    touch: () => false,
    do: { isFull: () => false, hint: (stopped) => { searches++; stops.push(stopped); return new Promise(() => {}); } },
  });
  panel.open(true);
  panel.go('settings');
  const { rows, dials } = panel.m.controls.settings;
  const over = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h - 4 });
  for (let i = 0; i < 20; i++) panel.tick({ scroll: 4, pointer: over(dials[1]) });
  same('a dial under a trackpad: 80 pixels of scroll are two levels', settings.get('music'), VOLUME_STEPS - 2);
  panel.tick({ scroll: -100, pointer: over(dials[1]) });
  same('a dial under a wheel: a notch is one level', settings.get('music'), VOLUME_STEPS - 1);
  for (let i = 0; i < 9; i++) panel.tick({ scroll: 4, pointer: over(dials[0]) });
  for (let i = 0; i < 9; i++) panel.tick({ scroll: 4, pointer: over(dials[2]) });
  same('a dial: the travel over one dial is not another\'s', [settings.get('voice'), settings.get('se')], [VOLUME_STEPS, VOLUME_STEPS]);
  same('the settings page has its six rows and three dials', [rows.length, dials.length], [6, 3]);
  panel.back();
  panel.go('hint', { control: 'hint' });
  panel.back();
  panel.go('hint', { control: 'hint' });
  same('the hint is looked for once a pause', [searches, stops[0]()], [1, false]);
  panel.close();
  for (let i = 0; i < 60; i++) panel.tick({});
  same('the search is told to stop once the panel has closed', [panel.state, stops[0]()], [0, true]);
  panel.open(true);
  panel.go('hint', { control: 'hint' });
  same('and looked for again at the next pause', [searches, stops[0](), stops[1]()], [2, true, false]);
}

// ---- the settings: kept, read back, and what is not a setting's value left out ----
{
  const storage = memory();
  const changes = [];
  const s = new Settings(storage, (k, v) => changes.push([k, v]));
  same('settings, defaults', [s.get('auto'), s.get('font'), s.get('layout'), s.get('full'), s.get('voice')], [0, 'sans', 'wide', 1, VOLUME_STEPS]);
  s.set('font', 'serif');
  s.set('font', 'comic'); // not a font
  s.set('voice', 4);
  s.set('voice', 11); // past the top step
  s.set('layout', 'wide'); // as it is already: no change
  s.set('layout', 'original');
  same('settings, changes told', changes, [['font', 'serif'], ['voice', 4], ['layout', 'original']]);
  const again = new Settings(storage);
  same('settings, read back', [again.get('font'), again.get('voice'), again.get('layout')], ['serif', 4, 'original']);
  // settings kept while Original was the layout at first say 'original' whether or not it was picked: no choice
  const early = memory({ settings: '{"auto":0,"full":1,"font":"serif","layout":"original","voice":7,"music":10,"se":10}' });
  const from = new Settings(early);
  same('settings, kept before Wide was the layout at first: Original is read as no choice, the rest kept', [from.get('layout'), from.get('font'), from.get('voice')], ['wide', 'serif', 7]);
  from.set('layout', 'original');
  same('settings, Original picked since is kept', new Settings(early).get('layout'), 'original');
  const picked = new Settings(memory({ settings: '{"layout":"wide","font":"sans"}' }));
  same('settings, Wide kept before is Wide', picked.get('layout'), 'wide');
  const fresh = memory();
  new Settings(fresh).set('voice', 3);
  same('settings, a change to another setting keeps Wide', new Settings(fresh).get('layout'), 'wide');
  const spoiled = new Settings(memory({ settings: '{"font":"x","voice":"loud","auto":1,"other":3}' }));
  same('settings, bad values left at their defaults', [spoiled.get('font'), spoiled.get('voice'), spoiled.get('auto')], ['sans', VOLUME_STEPS, 1]);
  same('settings, text that is not JSON', new Settings(memory({ settings: 'no' })).get('font'), 'sans');
  const told = [];
  const live = new Settings(storage, (k, v) => told.push([k, v]));
  storage.set('settings', '{"font":"rounded","voice":4,"layout":"original","v":2}'); // as a save file read in leaves it
  live.reread();
  same('settings, read again after a file came in', [live.get('font'), told], ['rounded', [['font', 'rounded']]]);
  // a file's settings with one setting in them and a value that is none: the rest stay as they are in use, and
  // that is what is kept, so the page opens with the same settings next time
  const moved = memory({ settings: '{"music":4,"font":"serif","v":2}' });
  const inUse = new Settings(moved);
  moved.set('settings', '{"auto":1,"font":"nope"}');
  inUse.reread();
  const next = new Settings(moved);
  same('settings, after a file came in what is kept is what is in use', [inUse.get('music'), inUse.get('font'), inUse.get('auto'), next.get('music'), next.get('font'), next.get('auto')], [4, 'serif', 1, 4, 'serif', 1]);
}

// ---- the records ----
{
  const storage = memory({ lang: 'ru', album: '[1,2]', other: 'not ours' });
  const records = new Records(storage);
  const num = (name, value) => ({ name, kind: 'number', value }); // a variable as a save holds it (core/vars.js, isVariable)
  const rec = { lang: 'en', stem: 'T1102', at: { pc: 0, line: 5, word: 'wait' }, stack: [], music: 'm01', levels: [[1000, 0]], vars: [num('a', 1), num('b', 2), num('own', 3)], strings: [], entry: true };
  const slot = { ...rec, version: 1, at: { pc: 3, line: 12, word: 'savepoint' }, entry: false };
  storage.set('save0', JSON.stringify(slot));
  records.entered('T1102', rec, 2);
  records.entered('tsystem', rec, 2); // not a scene
  same('records, an entry keeps the built-ins only', records.entry('t1102')?.vars, [num('a', 1), num('b', 2)]);
  same('records, no entry for what is not a scene', [records.visited('tsystem'), isStory('tsystem'), isStory('t1102')], [false, false, true]);
  same('records, entries read back', new Records(storage).entry('t1102')?.music, 'm01');
  same('records, no quick save yet', records.quick, null);
  same('records, successful quick save updates Continue', [records.setQuick(slot), storage.get('latest')], [true, 'quick']);
  storage.remove('latest'); // earlier exports predate Continue
  same('records, the quick save', [records.quick?.stem, records.quick?.entry], ['T1102', false]);
  const text = records.exportText();
  const file = JSON.parse(text);
  same('file, what it holds', Object.keys(file.keys).sort(), ['album', 'entries', 'lang', 'quick', 'save0']);
  const other = memory({ save0: 'old', save3: 'stays' });
  const there = new Records(other);
  same('file, read into another browser', there.importText(text), true);
  same('file, its saves replace those kept', [other.get('save0'), other.get('save3'), other.get('lang'), other.get('other')], [JSON.stringify(slot), 'stays', 'ru', null]);
  same('file, entries and quick save in hand', [there.visited('t1102'), there.quick?.stem], [true, 'T1102']);
  same('file, not JSON', there.importText('hello'), false);
  same('file, another program\'s', there.importText('{"app":"x","version":1,"keys":{"save0":"z"}}'), false);
  same('file, nothing of ours in it', there.importText(JSON.stringify({ app: file.app, version: file.version, keys: { evil: 'x' } })), false);
  const before = [...other.map];
  for (const [key, value] of [['quick', '{'], ['save0', '{"a":1}'], ['save3', null], ['entries', '{"version":1,"entries":{"x":{}}}'],
    ['settings', '{"music":42}'], ['album', '[100]'], ['latest', 'save9'], ['typing', '2']]) {
    const ok = there.importText(JSON.stringify({ ...file, keys: { lang: 'en', [key]: value } }));
    same(`file, invalid ${key} leaves every key untouched`, [ok, [...other.map]], [false, before]);
  }
  const full = new Records({ ...other, set(k, v) {
    if (k === 'latest') throw new Error('quota exceeded');
    return other.set(k, v);
  } });
  same('quick save, a failed Continue write rolls back the save', [full.setQuick(rec), [...other.map]], [false, before]);
  const partial = JSON.stringify({ ...file, keys: { lang: 'en', quick: JSON.stringify({ ...rec, version: 1 }), latest: 'quick' } });
  same('file, quota failure restores prior values', [full.importText(partial), [...other.map]], [false, before]);
  const blocked = new Records({ ...other, set: () => false });
  same('blocked storage cannot report success', [blocked.setQuick(rec), blocked.importText(partial), [...other.map]], [false, false, before]);
  // which save was made last (main.js notes it as each is written) goes with the file, and a file from before it
  // was noted leaves no stale note behind
  other.set('latest', 'save3');
  there.importText(text);
  same('file, one with no note of the last save clears the note kept', other.get('latest'), null);
  storage.set('latest', 'quick');
  there.importText(records.exportText());
  same('file, the note of the last save comes with it', other.get('latest'), 'quick');
  // damaged data: an entry that is no record is a scene not visited and the others stay; a quick save that is none
  const damaged = new Records(memory({
    entries: JSON.stringify({ version: 1, entries: { t1102: rec, t1103: { stem: 't1103' }, t1104: 5, t1105: { ...rec, stack: 'x' }, t1106: { ...rec, levels: [[1]] } } }),
    quick: JSON.stringify({ version: 1, stem: 'T1102' }),
  }));
  same('records, a damaged entry is a scene not visited, the others stay', [Object.keys(damaged.entries), damaged.quick], [['t1102'], null]);
  same('records, entries that are no table of entries', [new Records(memory({ entries: '{"version":1,"entries":[1,2]}' })).entries, new Records(memory({ entries: 'null' })).entries], [{}, {}]);
  // the album's unlocks, cut short as they were written: read for the numbers still there, and the next unlock
  // written with them, not over them
  const cut = memory({ album: '[3,7,12,4' });
  const album = new Album({}, cut);
  same('album, a list cut short is read for what it holds', [...album.unlocked].sort((a, b) => a - b), [3, 4, 7, 12]);
  album.seen(ALBUM_PICTURES[20]);
  same('album, the next unlock is written with them', JSON.parse(cut.get('album')), [3, 4, 7, 12, 20]);
  same('album, text that is no list, and numbers that are no entry', [[...new Album({}, memory({ album: '{"a":1}' })).unlocked], [...new Album({}, memory({ album: '[81,-1,2.5,"7",6]' })).unlocked]], [[], [6]]);
  album.storage.set('album', '[1,2]'); // a save file read in: its unlocks are added to those in hand
  album.readKept();
  same('album, a file\'s unlocks are added', [...album.unlocked].sort((a, b) => a - b), [1, 2, 3, 4, 7, 12, 20]);
}

// ---- an action the panel has given up does nothing when its files come ----
{
  let landed = 0;
  let come = null;
  const panel = new PausePanel({ closed() {}, do: { jump: (stem, live) => new Promise((done) => { come = () => { if (live()) landed++; done(null); }; }) } });
  const settle = async () => { for (let i = 0; i < 4; i++) await null; };
  const shut = () => { for (let i = 0; i < 200 && panel.active; i++) panel.tick({}); };
  panel.open(true);
  panel.confirmJump(CHAPTERS[0].stem);
  panel.page.yes();
  same('an action waiting for files: the panel is busy', panel.busy, true);
  come();
  await settle();
  shut();
  same('its files come: it lands, and the panel closes', [landed, panel.busy, panel.active], [1, false, false]);
  panel.open(true);
  panel.confirmJump(CHAPTERS[0].stem);
  panel.page.yes();
  panel.close(); // P, or the strip's button, while it waits
  shut();
  same('closed while it waits: the panel is given back at once', [panel.busy, panel.active], [false, false]);
  panel.open(true); // a new pause before the files have come
  come();
  await settle();
  for (let i = 0; i < 5; i++) panel.tick({});
  same('the files come after that: nothing lands, and the new pause is left alone', [landed, panel.busy, panel.active, panel.state, panel.note], [1, false, true, 1, null]);
}

// ---- a static copy's page: its list of files in its own head ----
{
  const siteJson = { version: 1, languages: ['en', 'ru'], pictures: { ext: 'webp', own: { ru: { event: ['dai1'], imgfrm: [] } } }, sounds: { ext: 'webm', other: { flac: ['birds', '</script><b>'] } } };
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf-8');
  const page = pageFor(html, siteJson);
  const block = /<script id="site" type="application\/json">(.*?)<\/script>/s.exec(page);
  same('the copy\'s page holds its site.json, whole, and asks for none', [block && JSON.parse(block[1]), /href="\/site\.json"/.test(page), (page.match(/<\/script>/g) || []).length], [siteJson, false, (html.match(/<\/script>/g) || []).length + 1]);
  const pageWith = async (text, n) => {
    const error = console.error;
    console.error = () => {};
    globalThis.document = { querySelector: (q) => (q === 'script#site[type="application/json"]' && text != null ? { textContent: text } : null) };
    try {
      return await import(`../public/js/site.js?page=${n}`);
    } finally {
      delete globalThis.document;
      console.error = error;
    }
  };
  const url = '/api/audio/ru/BIRDS';
  const copy = await pageWith(block[1], 1);
  same('the page reads it from there', [copy.staticCopy, copy.at(url)], [true, staticPath(url, readSite(siteJson))]);
  const served = await pageWith(null, 2);
  same('the page as the server has it has none, and asks the server', [served.staticCopy, served.at(url)], [false, url]);
  const spoiled = await pageWith('{"version":', 3);
  same('a list that can\'t be read: the page asks a server, which the start page will find missing', [spoiled.staticCopy, spoiled.at(url)], [false, url]);
}

// ---- the words: every language has every key English has ----
{
  const keysOf = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keysOf(v, `${at}${k}.`) : [`${at}${k}${Array.isArray(v) ? `[${v.length}]` : ''}`]));
  const en = keysOf(wordsOf('en')).sort();
  for (const lang of ['ru', 'ja', 'es', 'pt']) same(`panel words, ${lang}`, keysOf(wordsOf(lang)).sort(), en);
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const frontKeys = new Set(['title', ...Array.from(html.matchAll(/data-t(?:-label)?="([^"]+)"/g), m => m[1])]);
  for (const lang of ['ru', 'ja', 'es', 'pt']) same(`start page words, ${lang}`, Object.keys(FRONT_WORDS[lang]).sort(), [...frontKeys].sort());
  const dashes = [...['en', 'ru', 'ja', 'es', 'pt'].map((l) => JSON.stringify(wordsOf(l))), JSON.stringify(FRONT_WORDS)].filter((t) => t.includes('—')).length;
  same('words, no em dashes', dashes, 0);
}

// The first dial's scale spans 261 degrees, with zero at the lower left.
{
  const box = controlsLayout().settings.dials[0];
  const centre = { x: 694.5, y: 155 };
  const at = (degrees, r = 24) => {
    const a = degrees * Math.PI / 180;
    return { x: centre.x + r * Math.sin(a), y: centre.y - r * Math.cos(a) };
  };
  const start = at(130.5);
  const turn = dialTurn(box, start, VOLUME_STEPS);
  const steps = Array.from({ length: VOLUME_STEPS + 1 }, (_, i) => VOLUME_STEPS - i);
  same('turn from full volume to mute', steps.map(i => Math.round(turn(at((i - 5) * 26.1)))), steps);
  same('no wrap across bottom gap', [turn(at(-170)), turn(at(170))], [0, 0]);
  same('reverse to full volume', [-120, -90, 0, 90, 131].map(a => Math.round(turn(at(a)))), [0, 2, 5, 8, 10]);
  // turned on past full, through the gap and up the far side to noon and over: held at full all the way (it used to
  // drop to 5 at noon), and let go only back the way it went
  const wound = dialTurn(box, at(100), 5);
  wound(at(100));
  same('turned on past full and round: held at full', [120, 170, -170, -100, -5, 60].map(a => Math.round(wound(at(a)))), [10, 10, 10, 10, 10, 10]);
  same('and back the way it went: full until it is on the scale again', [-5, -100, -170, 170, 120, 90, 0].map(a => Math.round(wound(at(a)))), [10, 10, 10, 10, 10, 8, 5]);
  const spun = dialTurn(box, at(0), 5);
  spun(at(0));
  for (let turnNo = 0; turnNo < 3; turnNo++) for (const a of [90, 180, -90, 0]) spun(at(a));
  same('three turns past a stop count as one: once back round is on the scale', [-90, 180, 135, 90, 0].map(a => Math.round(spun(at(a)))), [10, 10, 10, 8, 5]);
  const grab = dialTurn(box, centre, 7);
  same('holding the cap leaves volume alone', grab(centre), 7);
  same('only the angle matters', grab(at(-90, 18)), grab(at(-90, 110)));
}

// ---- the phone's Pause Panel: at every screen, each control a finger's size, on the screen, clear of the others ----
{
  const sizes = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [568, 320], [667, 320], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768]];
  // The system panel that the main menu's Load brings stands in the room to the menu's right, whole and clear of it
  for (const [W, H, touch] of [[1280, 720, false], [1470, 956, false], [1920, 1080, false], [1024, 768, false], [1366, 1024, true]]) {
    const menu = menuLayout(W, H);
    const plain = arrange(W, H, { touch, story: false, panelUp: true, system: true });
    const { panel, hud, select, slide } = arrange(W, H, { touch, story: false, panelUp: true, beside: menu, system: true });
    const left = panel.x + 4 * panel.s;
    const right = panel.x + 796 * panel.s;
    same(`load panel beside the menu at ${W} × ${H}`, [left >= menu.right, right <= W, panel.y >= -1e-9, panel.y + 600 * panel.s <= H + 1e-9, panel.s <= plain.panel.s, hud === panel, select === panel], [true, true, true, true, true, true, true]);
    same(`load panel beside the menu at ${W} × ${H}: it slides in from the top edge`, Math.abs(panel.y - 600 * slide + 600 * panel.s) < 1e-6, true);
  }
  {
    const tall = menuLayout(768, 1024);
    same('load panel over a menu under its title: in the middle as ever', [tall.tall, arrange(768, 1024, { story: false, panelUp: true, beside: tall }).panel], [true, arrange(768, 1024, { story: false, panelUp: true }).panel]);
  }
  // On a phone the system panel is in full: its art as large as fits the window, in the middle, over the menu; the
  // text window of its questions the same size and ending at the window's foot; and it slides in from off the top
  for (const [W, H] of [[812, 375], [844, 390], [852, 393], [667, 375], [932, 430]]) {
    const menu = menuLayout(W, H);
    for (const story of [false, true]) {
      const was = arrange(W, H, { dpr: 3, touch: true, story, panelUp: true }).panel;
      const { panel, hud, select, slide, full } = arrange(W, H, { dpr: 3, touch: true, story, panelUp: true, beside: story ? null : menu, system: true });
      const art = [panel.x + 4 * panel.s, panel.y + 67 * panel.s, panel.x + 796 * panel.s, panel.y + 549 * panel.s];
      same(`system panel in full on a phone ${W} × ${H}${story ? ', in a game' : ''}`,
        [full, panel.s > was.s * 1.15, art[0] >= 0, art[1] >= 0, art[2] <= W, art[3] <= H + 1e-6, Math.abs((art[0] + art[2]) / 2 - W / 2) < 1e-6, Math.abs((art[1] + art[3]) / 2 - H / 2) < 1],
        [true, true, true, true, true, true, true, true]);
      same(`system panel in full on a phone ${W} × ${H}${story ? ', in a game' : ''}: its questions end at the window's foot, at its size`,
        [hud.s, hud.x, Math.abs(hud.y + 600 * hud.s - H) < 1e-6, select === hud], [panel.s, panel.x, true, true]);
      same(`system panel in full on a phone ${W} × ${H}${story ? ', in a game' : ''}: it slides in from off the top`, panel.y - 600 * slide + 549 * panel.s <= 1e-6, true);
    }
  }
  same('system panel on a desktop or a tablet: not in full', [arrange(1280, 720, { panelUp: true, system: true }).full, arrange(1366, 1024, { dpr: 2, touch: true, panelUp: true, system: true }).full], [false, false]);
  // an album entry's picture has the window: its 436 rows as large as fit, in the middle
  for (const [W, H, touch] of [[1280, 720, false], [1920, 1080, false], [1024, 768, false], [852, 393, true], [667, 375, true], [1366, 1024, true]]) {
    const { scene, picture } = arrange(W, H, { dpr: 2, touch, story: false, picture: true });
    const [w, h] = [800 * scene.s, scene.rows * scene.s];
    same(`album picture in full ${W} × ${H}: 436 rows, touching two of the window's sides, in its middle`,
      [picture, scene.rows, Math.abs(w - W) < 1e-6 || Math.abs(h - H) < 1e-6, w <= W + 1e-6 && h <= H + 1e-6, Math.abs(scene.x - (W - w) / 2) < 1e-6, Math.abs(scene.y - (H - h) / 2) < 1e-6],
      [true, 436, true, true, true, true]);
    const page = arrange(W, H, { dpr: 2, touch, story: false });
    same(`album picture in full ${W} × ${H}: the album's own page is as it was`, [page.picture, page.scene.rows, page.scene.s], [false, 600, Math.min(W / 800, H / 600)]);
    same(`album picture in full ${W} × ${H}: a story scene is not one`, arrange(W, H, { dpr: 2, touch, story: true, picture: true }).picture, false);
  }
  {
    const at = (stem, state, disabled) => isAlbumPicture({ program: { stem }, album: { state, disabled } });
    same('album picture in full: only while the album is put away for an entry, in its own script',
      [at('talbum', 1, true), at('talbum', 1, false), at('talbum', 0, true), at('start', 1, true), at('t1100', 1, true), isAlbumPicture(null)],
      [true, false, false, false, false, false]);
  }
  same('the Pause Panel over the menu is never the system panel in full', arrange(852, 393, { dpr: 3, touch: true, story: false, pause: true, system: true }).full, false);
  {
    // the system panel's close box: drawn larger than the art's and red, inside the tab's cream, hit over more than it shows
    const { box, hit, ground } = SYSTEM_CLOSE;
    const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    same('system panel close box: larger than the art\'s 19, inside its cream, inside what is hit', [box.w > 19 * 1.3, box.w === box.h, inside(box, ground), inside(ground, hit), hit.x + hit.w < 120], [true, true, true, true, true]);
    const sw = new SystemPanel({ spanrt1: [24, 24], spanrt2: [24, 24], spanrt3: [24, 24] }).row.switches.at(-1);
    const plainHit = [sw.contains(30, 122), sw.contains(20, 105)];
    sw.hit = hit;
    same('system panel close box: hit by the page\'s rectangle once it is given one', [plainHit, sw.contains(30, 122), sw.contains(20, 105), sw.contains(hit.x + hit.w, 120), sw.contains(20, 105, 0, -600)], [[true, false], true, true, false, false]);
  }
  // The Pause Panel that the menu's Start and Settings bring stands there too: whole and clear of the menu where
  // the room is, never under a readable size, and then to the window's right edge over the menu's
  for (const [W, H] of [[1280, 720], [1389, 799], [1470, 956], [1920, 1080], [1024, 768]]) {
    const menu = menuLayout(W, H);
    const plain = arrange(W, H, { story: false });
    const { panel } = arrange(W, H, { story: false, beside: menu, pause: true });
    const left = panel.x + 2 * panel.s;
    const right = panel.x + 788 * panel.s;
    same(`pause panel beside the menu at ${W} × ${H}`, [left >= menu.right, right <= W, panel.s <= plain.panel.s, panel.s >= 0.66, Math.abs((left + right) / 2 - (menu.right + W) / 2) < 1e-6], [true, true, true, true, true]);
  }
  {
    const menu = menuLayout(800, 600);
    const { panel } = arrange(800, 600, { story: false, beside: menu, pause: true });
    same('pause panel beside the menu at 800 × 600: no smaller than can be read, to the right edge', [panel.s, Math.round(800 - (panel.x + 788 * panel.s)), panel.x + 2 * panel.s < menu.right], [0.66, 8, true]);
    const pad = menuLayout(1366, 1024);
    const touch = arrange(1366, 1024, { dpr: 2, touch: true, story: false, beside: pad, pause: true }).panel;
    same('pause panel beside the menu under a finger: its rows stay a finger tall', 29 * touch.s >= 44 - 1e-6, true);
    const tall = menuLayout(768, 1024);
    same('pause panel over a menu under its title: in the middle as ever', arrange(768, 1024, { story: false, beside: tall, pause: true }).panel, arrange(768, 1024, { story: false }).panel);
    same('pause panel in a game: in the middle', arrange(1280, 720, { pause: true }).panel, arrange(1280, 720).panel);
  }
  // On the main page, the same rectangles position the switches and take input.
  const actions = Object.keys(wordsOf('en').main).sort();
  same('pause switch descriptions', Object.keys(wordsOf('en').help).sort(), actions);
  for (const [W, H] of [[800, 600], ...sizes]) {
    const desktop = W === 800;
    const menu = menuLayout(W, H);
    const targets = new MainMenu().row.switches;
    const visible = targets.every(sw => menu.y + sw.y * menu.s >= 0 && menu.y + (sw.y + sw.h) * menu.s <= H && sw.h * menu.s >= PHONE.tap);
    same(`start menu at ${W} × ${H}`, visible, true);
    const { keys, settings, data, chapters, log, confirm, status, close } = controlsLayout(desktop ? null : phoneLayout(W, H));
    const faults = [];
    const options = { ...[...settings.rows, ...settings.dials], back: settings.back };
    for (const box of settings.dials) {
      const { x, y, w, h } = box;
      for (const step of [-1, 0, 1]) {
        const point = { x: x + w / 2 + step * (w / 2 - 18), y: y + h * 0.6 };
        if (dialHit(box, point) !== step) faults.push('dial hit at ' + step);
      }
      if (dialHit(box, { x: x + w / 2, y: y + 10 }) !== null) faults.push('dial label changes volume');
    }
    for (const controls of [keys, options, data, chapters, log, confirm]) {
      const boxes = { ...controls, close, status };
      for (const [id, r] of Object.entries(boxes)) {
        if (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) faults.push(id + ' off screen');
        if (!desktop && id !== 'status' && Math.min(r.w, r.h) < PHONE.tap) faults.push(id + ' too small');
        for (const [other, b] of Object.entries(boxes)) {
          if (id < other && r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h) faults.push(id + ' overlaps ' + other);
        }
      }
    }
    const reached = new Set(['resume']);
    const horizontal = confirm.yes.y === confirm.no.y;
    same(`confirmation keys at ${W} × ${H}`, [moveControl(confirm, 'no', horizontal ? KEY.left : KEY.up),
      moveControl(confirm, 'yes', horizontal ? KEY.right : KEY.down)], ['yes', 'no']);
    for (const id of reached) for (const k of Object.values(KEY)) reached.add(moveControl(keys, id, k));
    same(`pause switches at ${W} × ${H}`, [faults, [...reached].sort()], [[], [...actions, 'back'].sort()]);
    const accessible = new Set(['export']);
    for (const id of accessible) for (const k of Object.values(KEY)) accessible.add(moveControl(data, id, k));
    same(`save data switches at ${W} × ${H}`, [...accessible].sort(), ['back', 'export', 'import', 'load', 'save']);
    const chapterKeys = new Set([CHAPTERS[0].stem]);
    for (const id of chapterKeys) for (const k of Object.values(KEY)) chapterKeys.add(moveControl(chapters, id, k));
    same(`chapter switches at ${W} × ${H}`, [...chapterKeys].sort(), [...CHAPTERS.map(c => c.stem), 'flow', 'hint', 'save', 'load', 'back'].sort());
  }
  for (const [W, H] of sizes) {
    const lay = phoneLayout(W, H);
    const controls = { close: lay.close, back: lay.back, prev: lay.prev, next: lay.next };
    const faults = [];
    for (const [name, r] of Object.entries(controls)) {
      if (r.w < PHONE.tap || r.h < PHONE.tap) faults.push(`${name} is ${Math.round(r.w)} × ${Math.round(r.h)}`);
      if (r.x < 0 || r.y < 0 || r.x + r.w > W + 0.01 || r.y + r.h > H + 0.01) faults.push(`${name} is off the screen`);
    }
    const names = Object.keys(controls);
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const a = controls[names[i]];
        const b = controls[names[j]];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) faults.push(`${names[i]} lies over ${names[j]}`);
      }
    }
    const rows = Math.floor((lay.row.bottom - lay.row.top) / lay.row.pitch);
    if (lay.row.pitch < PHONE.tap) faults.push(`rows are ${lay.row.pitch} tall`);
    if (rows < 4) faults.push(`only ${rows} rows show`);
    if (lay.row.w < 240) faults.push(`rows are ${lay.row.w} wide`);
    if (lay.digits[1].x + lay.digits[1].w > lay.next.x || lay.digits[0].x < lay.prev.x + lay.prev.w) faults.push('the digits lie under a switch');
    if (PLATE_ROOM(lay) < 0) faults.push('the plate runs under the close box');
    same(`phone panel at ${W} × ${H}`, faults, []);
  }
  same('phone panel, when', [wantsPhonePanel(375, 667, true), wantsPhonePanel(844, 390, true), wantsPhonePanel(1024, 768, true), wantsPhonePanel(1366, 1024, true), wantsPhonePanel(375, 667, false)], [true, true, true, false, false]);
}

// ---- Every route remains reachable after scrolling or changing window size. ----
{
  const chart = new FlowView({ current: () => 't1102', words: () => wordsOf('en'), records: { visited: stem => stem === 't1102' } });
  for (const [w, h] of [[320, 568], [568, 320], [1000, 700], [1920, 1080]]) {
    chart.resize(w, h);
    chart.open();
    const { view, boxes, track } = chart.geo;
    const hover = (box, extra = {}) => {
      chart.tick({ moved: true, pointer: { x: box.x + box.w / 2, y: box.y + box.h / 2 }, ...extra });
      return chart.hover;
    };
    const { back, prev, next } = chart.geo;
    const scene = i => ({ ...boxes[i], y: view.y + boxes[i].y - chart.scroll });
    const current = chart.at;
    same(`flowchart hover at ${w} × ${h}`,
      [hover(back), hover(prev), hover(next), hover(track), hover(scene(current)), hover(scene(current + 1)), hover(back, { lifted: true })],
      ['back', null, 'next', 'track', current, null, null]);
    chart.open();
    const faults = [];
    NODES.forEach((n, i) => {
      chart.at = i;
      chart.show(true);
      const b = boxes[i];
      const pointer = { x: b.x + b.w / 2, y: view.y + b.y + b.h / 2 - chart.scroll };
      if (chart.tick({ pointer, click: true }) !== n.stem || b.x < view.x || b.x + b.w > track.x) faults.push(n.stem);
    });
    same(`flowchart hit targets at ${w} × ${h}`, faults, []);
  }
  chart.open();
  chart.turn(1);
  same('next chapter button', NODES[chart.at].stem, CHAPTERS[1].stem);
  chart.at = NODES.findIndex((n) => n.stem === 't1201');
  chart.tick({ keys: [KEY.right, KEY.right] });
  same('across a branch with the keyboard', NODES[chart.at].stem, 't1401');
  chart.tick({ scroll: 100000 });
  same('selection follows the chart to its end', NODES[chart.at].row >= 60, true);
}

// ---- the album: laid out for the window, its pictures cut to their cells and never squeezed ----
{
  // a picture of any shape fills a cell with a part of itself that has the cell's shape
  for (const [iw, ih] of [[800, 436], [800, 1161], [523, 466], [1145, 603], [800, 448], [993, 436]]) {
    const c = cropOf(iw, ih, CELL_RATIO, 0.5, 0.12);
    same(`a ${iw} × ${ih} picture cut to a cell`,
      [Math.abs(c.w / c.h - CELL_RATIO) < 1e-9, c.x >= 0, c.y >= 0, c.x + c.w <= iw + 1e-9, c.y + c.h <= ih + 1e-9, c.w === iw || c.h === ih],
      [true, true, true, true, true, true]);
  }
  same('where a picture is cut from: a scene\'s from its middle, a tall one from near its top, some from their own faces',
    [anchorOf('c006', 800, 436), anchorOf('c010a1', 800, 454), anchorOf('c149', 1145, 603), anchorOf('c048', 800, 1161), anchorOf('c021', 800, 1084), anchorOf('C058', 800, 680)],
    [0.5, 0.5, 0.5, 0.12, 0, 0.4]);

  const sizes = [[1280, 720], [1470, 956], [1920, 1080], [2560, 1440], [1024, 768], [768, 1024], [500, 900], [852, 393], [844, 390], [932, 430], [667, 375], [568, 320]];
  const within = (r, box) => r.x >= box.x - 1e-6 && r.y >= box.y - 1e-6 && r.x + r.w <= box.x + box.w + 1e-6 && r.y + r.h <= box.y + box.h + 1e-6;
  const apart = (a, b) => a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6;
  for (const [W, H] of sizes) {
    const L = albumLayout(W, H);
    const win = { x: 0, y: 0, w: W, h: H };
    const faults = [];
    if (!within(L, win)) faults.push('chassis off the window');
    L.cells.forEach((c, k) => {
      if (Math.abs(c.w / c.h - CELL_RATIO) > 0.012) faults.push(`cell ${k} is not a picture's shape`);
      if (!within(c, L.screen)) faults.push(`cell ${k} off the screen`);
      for (let j = 0; j < k; j++) if (!apart(c, L.cells[j])) faults.push(`cells ${j} and ${k} overlap`);
    });
    for (const name of ['close', 'prevHit', 'nextHit']) {
      if (!within(L[name], win)) faults.push(`${name} off the window`);
      if (L.short && (L[name].w < PHONE.tap || L[name].h < PHONE.tap)) faults.push(`${name} under a finger's size`);
      for (const c of L.cells) if (!apart(L[name], c)) faults.push(`${name} over a cell`);
    }
    if (!apart(L.close, L.nextHit) || !apart(L.prevHit, L.nextHit) || !apart(L.close, L.prevHit)) faults.push('controls overlap');
    // no smaller than the original's 220 × 118 would be on this window
    const old = 220 * Math.min(1, W / 800, H / 600);
    if (L.cells[0].w < old) faults.push(`cells smaller than the original's (${L.cells[0].w} < ${old.toFixed(0)})`);
    same(`album at ${W} × ${H}`, faults, []);
  }
  same('album on a desktop: a foot with the housing; on a phone on its side: none', [albumLayout(1280, 720).short, albumLayout(852, 393).short, albumLayout(768, 1024).short], [false, true, false]);

  // the album's own picks, by where the port draws it
  const made = () => {
    const album = new AlbumView({}, memory(), () => true, true);
    for (let n = 1; n <= 9; n++) album.prefile(n, ALBUM_PICTURES.slice((n - 1) * 9, n * 9));
    album.unlocked.add(4);
    album.unlocked.add(13);
    album.lay = albumLayout(1280, 720);
    album.start();
    for (let i = 0; i < 80; i++) album.tick();
    album.awaiting = true;
    return album;
  };
  const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  /** A click at `p`, then frames with the pointer left there, until the album gives a pick or `most` frames pass. */
  const click = (album, p, most = 80) => {
    for (let i = 0; i < most; i++) {
      album.tick();
      if (album.input({ keys: [], pointer: p, click: i === 0 })) return album.pick;
    }
    return null;
  };
  {
    const album = made();
    const L = album.lay;
    same('album hit test', [...L.cells.map((c) => album.at(mid(c)).thumb), album.at(mid(L.nextHit)).sw, album.at(mid(L.prevHit)).sw, album.at(mid(L.close)).sw, album.at({ x: 2, y: 2 })],
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, { sw: -1, thumb: -1 }]);
    same('album opened: page 1, the seen picture loaded', [album.state, album.page, album.loaded], [1, 1, [false, false, false, false, true, false, false, false, false]]);
    same('a picture not yet seen is not picked', click(album, mid(L.cells[0]), 30), null);
    same('what a click may do', [album.over(mid(L.cells[0])), album.over(mid(L.cells[4])), album.over(mid(L.prevHit)), album.over(mid(L.nextHit)), album.over(mid(L.close))], [false, true, false, true, true]);
    same('a seen picture is picked by its cell', click(album, mid(L.cells[4])), { cancel: 0, number: 4, s1: 'c013', s2: 'd13' });
  }
  {
    const album = made();
    const L = album.lay;
    same('no page before the first', [click(album, mid(L.prevHit), 30), album.page], [null, 1]);
    same('the next switch turns the page', [click(album, mid(L.nextHit), 30), album.page, album.loaded[4]], [null, 2, true]);
    same('a picture on the second page', click(album, mid(L.cells[4])), { cancel: 0, number: 13, s1: 'c038', s2: 'd38' });
  }
  {
    const album = made();
    same('the close box leaves the album', click(album, mid(album.lay.close)), { cancel: 1 });
    const phone = made();
    phone.lay = albumLayout(852, 393);
    same('on a phone the switches are in the top band and work the same', [phone.lay.nextHit.y < 10, click(phone, mid(phone.lay.nextHit), 30), phone.page, click(phone, mid(phone.lay.close))], [true, null, 2, { cancel: 1 }]);
  }
  same('album plate in each language', ['en', 'ru', 'ja', 'es', 'pt'].map((l) => wordsOf(l).albumPlate), ['ALBUM PANEL', 'АЛЬБОМ', 'アルバム', 'ÁLBUM', 'ÁLBUM']);
}

// ---- the album opens on the pictures of its page, not on all 81 ----
{
  const asked = [];
  const there = new Set();
  const album = new AlbumView({}, memory(), (name) => { asked.push(name); return there.has(name); }, true);
  for (const i of [0, 2, 4, 9, 13, 30]) album.unlocked.add(i);
  album.ask(1);
  same('before the script has named the pages, page 1\'s seen pictures can be asked for', asked.splice(0), ['c002a1', 'c010a1', 'c013']);
  for (let n = 1; n <= 9; n++) album.prefile(n, ALBUM_PICTURES.slice((n - 1) * 9, n * 9));
  album.lay = albumLayout(1280, 720);
  album.start();
  for (let i = 0; i < 60; i++) album.tick();
  same('a page asks for its seen pictures together and for no others', [[...new Set(asked.splice(0))], album.loading < 9, album.loaded.some(Boolean)], [['c002a1', 'c010a1', 'c013'], true, false]);
  there.add('c013');
  album.tick();
  same('a picture is shown as it arrives, whatever its place', [album.loaded[4], album.loaded[0], album.loading < 9], [true, false, true]);
  there.add('c002a1').add('c010a1');
  asked.length = 0;
  album.tick();
  same('the page whole, the next page\'s seen pictures are asked for', [album.loading, album.loaded.filter(Boolean).length, asked.includes('c026'), asked.includes('c038'), asked.includes('c027b')], [9, 3, true, true, false]);

  same('a line that names the album\'s pictures does not wait for them', NAME_ARGS['album.prefile'].map((spec) => !!spec.later), [true]);
  const assets = new Assets('en', () => {});
  const wanted = [];
  assets.want = (kind, name) => { wanted.push(`${kind} ${name}`); return { state: 'done' }; };
  const arg = (text) => ({ text, type: 1 });
  const parsed = { instructions: [
    { word: 'album.prefile', args: [arg('1'), arg('c002a1'), arg('c006')] },
    { word: 'bmp.load', args: [arg('c013')] },
    { word: 'se', args: [arg('se001')] },
    { word: 'bmp.load', args: [arg('c022')] },
  ] };
  assets.prefetchScript(parsed);
  const whole = wanted.splice(0);
  assets.prefetchScript(parsed, null, 3, 4);
  same('nor are they fetched ahead; a part of a script can be', [whole, wanted], [['event c013', 'sound se001', 'event c022'], ['event c022']]);
}

// ---- the menus' art stays in when the cache is trimmed ----
{
  const assets = new Assets('en', () => {});
  const MB = 1024 * 1024;
  const put = (kind, name, bytes, used, touched) => {
    const key = assets.key(kind, name);
    assets.items.set(key, { kind, name, key, state: 'done', value: {}, bytes, used, loaded: used, touched });
    assets.bytes += bytes;
  };
  assets.keep([['imgfrm', 'SPSW1_07'], ['event', 'c220bg']]);
  put('imgfrm', 'spsw1_07', 1 * MB, -60000, true); // a switch's lift frame, idle for a minute
  put('event', 'c220bg', 2 * MB, -60000, true);
  put('event', 'c013', 200 * MB, -50000, true); // a scene's picture, used after them
  put('sound', 'bgm01', 200 * MB, -40000, false);
  assets.trim();
  const has = (kind, name) => assets.items.has(assets.key(kind, name));
  same('a trim drops the scene\'s files and passes the menus\' art by', [has('imgfrm', 'spsw1_07'), has('event', 'c220bg'), has('event', 'c013'), assets.dropped > 0], [true, true, false, true]);
}

// ---- of the menus' art, the copy the language shown draws from stays in; another language's may go ----
// A picture Russian has its own of is held once for English and once for Russian after a switch. Kept by its name
// alone, both stayed for good, and Japanese's own after them: 144 MB of upscaled art where 82 MB is in use.
{
  const assets = new Assets('en', () => {});
  assets.setLanguages({ ru: { differ: { imgfrm: ['cmlookcl'] }, only: {} } });
  const MB = 1024 * 1024;
  const closed = [];
  const put = (kind, name, src, bytes = MB) => {
    const key = assets.key(kind, name, src);
    assets.items.set(key, { kind, name, src, key, state: 'done', value: { close: () => closed.push(`${src}:${name}`) }, bytes, used: -60000, loaded: -60000, touched: true });
    assets.bytes += bytes;
  };
  const held = () => [...assets.items.keys()].sort();
  assets.keep([['imgfrm', 'cmlookcl'], ['imgfrm', 'spanel']]);
  put('imgfrm', 'cmlookcl', 'en');
  put('imgfrm', 'cmlookcl', 'ru');
  put('imgfrm', 'spanel', 'en'); // the same in every language
  put('event', 'c013', 'en');
  assets.setLang('ru');
  assets.trim(0);
  same('in Russian: Russian\'s copy and what every language shares stay, English\'s copy goes', held(), ['imgfrm:en:spanel', 'imgfrm:ru:cmlookcl']);
  same('a picture dropped is closed, so its pixels are let go at once', closed.sort(), ['en:c013', 'en:cmlookcl']);
  // back in English, whose copy is not in again yet: Russian's is what is drawn meanwhile (`get`), and stays
  assets.setLang('en');
  assets.trim(0);
  same('back in English before its copy is in again: the copy drawn meanwhile stays', held(), ['imgfrm:en:spanel', 'imgfrm:ru:cmlookcl']);
  put('imgfrm', 'cmlookcl', 'en');
  assets.trim(0);
  same('and goes once English\'s is in', [held(), assets.bytes], [['imgfrm:en:cmlookcl', 'imgfrm:en:spanel'], 2 * MB]);
}

// ---- an upscaled picture: marked with how many times the game's size it came, and drawn at the game's size ----
{
  const assets = new Assets('en', () => {});
  assets.setSizes({ event: { C013: [800, 560], light1: [240, 240] }, FACE: { fa001: [120, 130] }, imgfrm: {} });
  const twice = { width: 1600, height: 1120 };
  const plain = { width: 240, height: 240 };
  const odd = { width: 300, height: 260 }; // no whole number of times 120 x 130
  assets.mark('event', 'c013', twice);
  assets.mark('event', 'LIGHT1', plain);
  assets.mark('FACE', 'fa001', odd);
  assets.mark('imgfrm', 'unknown', { width: 64, height: 64 });
  same('a picture twice the game\'s size is marked 2, and reads as the game\'s size', [scaleOf(twice), widthOf(twice), heightOf(twice)], [2, 800, 560]);
  same('a picture at the game\'s size, or at no whole multiple of it, is left as it is', [scaleOf(plain), scaleOf(odd), widthOf(odd)], [1, 1, 300]);
  // pictures that were in before the catalog came are marked when it does
  const early = new Assets('en', () => {});
  const bitmap = { width: 240, height: 260 };
  early.items.set(early.key('FACE', 'fa001'), { kind: 'FACE', name: 'fa001', state: 'done', value: bitmap });
  early.setSizes({ FACE: { fa001: [120, 130] } });
  same('a picture loaded before the catalog is marked when the catalog comes', scaleOf(bitmap), 2);
  const calls = [];
  const g = { drawImage: (img, ...at) => calls.push(at) };
  paint(g, twice, 10, 20);
  paint(g, twice, 10, 20, 400, 280);
  paint(g, twice, 5, 6, 100, 50, 10, 20, 100, 50);
  paint(g, plain, 5, 6, 100, 50, 10, 20, 100, 50);
  same('a draw places an upscaled picture at the game\'s size, and cuts it at twice the game\'s place', calls,
    [[10, 20, 800, 560], [10, 20, 400, 280], [10, 12, 200, 100, 10, 20, 100, 50], [5, 6, 100, 50, 10, 20, 100, 50]]);
}

// ---- the menus' art upscaled: what is read from its pixels is read at its size ----
{
  /** A picture of `rows` (strings, one character a pixel) in `colours`, each pixel `f` wide and high. */
  const picture = (rows, colours, f) => {
    const w = rows[0].length * f;
    const d = new Uint8ClampedArray(w * rows.length * f * 4);
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) d.set([...colours[c], 255], ((y * f + j) * w + x * f + i) * 4);
    }));
    return { d, w, h: rows.length * f };
  };
  const alphas = ({ d }) => [...d].filter((_, i) => i % 4 === 3);
  // the black round a panel, connected to the edge, goes; black inside the panel stays
  const rows = ['......', '.####.', '.#..#.', '.####.', '......'];
  const colours = { '.': [4, 4, 4], '#': [120, 140, 120] };
  const one = picture(rows, colours, 1);
  const two = picture(rows, colours, 2);
  clearOutside(one.d, one.w, one.h);
  clearOutside(two.d, two.w, two.h);
  const doubled = [];
  for (let y = 0; y < two.h; y++) for (let x = 0; x < two.w; x++) doubled.push(one.d[((y >> 1) * one.w + (x >> 1)) * 4 + 3]);
  same('the black round an upscaled panel is cleared where the game\'s is, twice the size', alphas(two), doubled);
  same('black inside a panel is kept', [one.d[(2 * one.w + 2) * 4 + 3], two.d[(5 * two.w + 5) * 4 + 3]], [255, 255]);
  // the Japanese of a plate: a stroke goes with the pixels its edge blends into, one of the game's and two of an
  // upscaled picture's
  const plate = [214, 214, 202];
  const lettered = (f) => {
    const p = picture(['........', '...R....', '........'], { '.': plate, R: [200, 30, 30] }, f);
    // the blend round the stroke: too little red to be told as a stroke, and not the plate's colour either
    const near = [222, 200, 190];
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const k = (y * p.w + x) * 4;
        if (p.d[k] !== plate[0]) continue;
        const by = [[-f, 0], [f, 0], [0, -f], [0, f]].some(([u, v]) => p.d[((y + v) * p.w + x + u) * 4] === 200);
        if (by) p.d.set(near, k);
      }
    }
    erase(p.d, p.w, p.h, { box: [0, 0, 8 * f, 3 * f], japanese: 'red' }, f);
    let off = 0;
    for (let k = 0; k < p.d.length; k += 4) if (p.d[k] !== plate[0] || p.d[k + 1] !== plate[1] || p.d[k + 2] !== plate[2]) off++;
    return off;
  };
  same('a plate\'s Japanese is taken out with its blended edge, at the game\'s size and at twice it', [lettered(1), lettered(2)], [0, 0]);
}

// ---- looking ahead stops short of the budget; a file a line waits for does not ----
{
  const MB = 1024 * 1024;
  const assets = new Assets('en', () => {});
  const asked = [];
  assets.fetch = (item) => {
    asked.push(`${item.kind}:${item.name}`);
    return new Promise(() => {}); // never in: only what is started matters here
  };
  const put = (name, bytes, used, touched) => {
    const key = assets.key('event', name);
    assets.items.set(key, { kind: 'event', name, key, state: 'done', value: {}, bytes, used, loaded: used, touched });
    assets.bytes += bytes;
  };
  put('ahead1', 150 * MB, performance.now(), false); // looked ahead to, not shown yet
  put('ahead2', 150 * MB, performance.now(), false);
  assets.want('event', 'later');
  same('with three quarters of the budget held by files not yet shown, a file looked ahead to waits', [asked, assets.queue.length], [[], 1]);
  assets.want('event', 'now', true);
  same('a file a line waits for is fetched all the same', asked, ['event:now']);
  assets.want('event', 'later', true);
  same('and so is the waiting one, once a line names it', asked, ['event:now', 'event:later']);
  assets.want('script', 't1101');
  same('a script looked ahead to is not held', asked.at(-1), 'script:t1101');
  assets.want('event', 'thumbnail');
  assets.picture('event', 'thumbnail');
  same('drawing a queued thumbnail bypasses the prefetch cap', asked.at(-1), 'event:thumbnail');
  // a file that was shown and has been idle goes, and the queue moves on
  assets.items.delete(assets.key('event', 'ahead2'));
  assets.bytes -= 150 * MB;
  put('shown', 200 * MB, -60000, true);
  assets.want('event', 'later2');
  same('at the fill, a file shown and idle is dropped for the next one looked ahead to', [asked.at(-1), assets.items.has(assets.key('event', 'shown')), assets.items.has(assets.key('event', 'ahead1'))],
    ['event:later2', false, true]);
  clearTimeout(assets.waking);
}

// ---- a static copy's pictures and sound: an id in their addresses, and kept for good ----
{
  const json = { languages: ['en', 'ru'], pictures: { ext: 'webp', own: { ru: { event: ['dai1'] } }, id: '0123456789ab' }, sounds: { ext: 'webm', other: { flac: ['birds'] }, id: 'ba9876543210' } };
  const site = readSite(json);
  same('a picture and a sound are under their kind\'s id', ['/api/img/en/DAI1.bmp', '/api/img/ru/dai1', '/api/frm/ru/frmmes5', '/api/face/en/F01', '/api/audio/ru/BIRDS', '/api/audio/en/m105.mpi'].map((u) => staticPath(u, site)),
    ['/g/0123456789ab/en/event/dai1.webp', '/g/0123456789ab/ru/event/dai1.webp', '/g/0123456789ab/en/imgfrm/frmmes5.webp', '/g/0123456789ab/en/face/f01.webp', '/s/ba9876543210/birds.flac', '/s/ba9876543210/m105.webm']);
  same('the scripts and catalogs are not', ['/api/script/ru/T1101', '/api/catalog/en', '/api/info'].map((u) => staticPath(u, site)), ['/data/script/ru/t1101.json', '/data/catalog/en.json', '/data/info.json']);
  const old = readSite({ ...json, pictures: { ...json.pictures, id: undefined }, sounds: { ext: 'webm' } });
  same('a copy with no ids has them in the folders themselves', [staticPath('/api/img/en/dai1', old), staticPath('/api/audio/en/birds', old)], ['/g/en/event/dai1.webp', '/s/birds.webm']);
  const files = [{ name: 'en/event/a.webp', hash: 'aa' }, { name: 'en/event/b.webp', hash: 'bb' }, { name: 'ru/event/a.webp', hash: 'cc' }];
  const id = setId(files);
  same('the id: twelve hex digits, the same whatever the files\' order', [/^[0-9a-f]{12}$/.test(id), setId([files[2], files[0], files[1]])], [true, id]);
  same('other bytes in one file, another name, a file more or a file fewer: each another id',
    [setId([files[0], { ...files[1], hash: 'bc' }, files[2]]), setId([files[0], { ...files[1], name: 'en/event/c.webp' }, files[2]]), setId([...files, { name: 'x', hash: 'dd' }]), setId(files.slice(0, 2))].map((x) => x !== id), [true, true, true, true]);
  same('two files that changed bytes with one another: another id', setId([{ ...files[0], hash: 'bb' }, { ...files[1], hash: 'aa' }, files[2]]) !== id, true);
  const rules = HEADERS.split('\n');
  same('the host is told to keep both for good', ['/g/*', '/s/*'].map((r) => rules[rules.indexOf(r) + 1]?.trim()), Array(2).fill('Cache-Control: public, max-age=31536000, immutable'));
}

// ---- whether anything stands between two ticks' places (a frame that shows the same is not drawn again) ----
{
  const panelOf = (y, id = null) => ({ y, motion: id === null ? null : { id } });
  const game = (over = {}) => ({
    stage: { drawn: [], bg: { fade: null, ended: null }, events: [null, null, { drawn: () => null }, { drawn: () => null }], ...over.stage },
    startPanel: panelOf(0), systemPanel: panelOf(0), album: panelOf(0), separateMenus: false, ...over.panels,
  });
  const layer = (exact, run = 7) => {
    const at = exact.map(Math.round);
    return { layer: 3, at: [0, 0], x: at[0], y: at[1], slots: [{ run, lap: 0, at, exact }] };
  };
  const still = (was, is) => new Between(capture(was), 0.4).still(is);
  same('nothing was captured: still', new Between(null, 0.5).still(game()), true);
  same('a game at rest: still', still(game(), game()), true);
  same('a layer on the same run further along: not still', still(game({ stage: { drawn: [layer([10, 0])] } }), game({ stage: { drawn: [layer([12.5, 0])] } })), false);
  same('the same layer where it was: still', still(game({ stage: { drawn: [layer([10, 0])] } }), game({ stage: { drawn: [layer([10, 0])] } })), true);
  same('a layer on another run: drawn where the game has it, still', still(game({ stage: { drawn: [layer([10, 0])] } }), game({ stage: { drawn: [layer([40, 0], 8)] } })), true);
  const fading = (w) => game({ stage: { bg: { fade: { id: 5, w }, ended: null } } });
  same('a fade under way: not still', [still(fading(0.6), fading(0.5)), still(game(), fading(0.9))], [false, false]);
  same('a fade that ran out on this frame: not still, and the frame after it is', [still(fading(0.1), game({ stage: { bg: { fade: null, ended: 5 } } })), still(game({ stage: { bg: { fade: null, ended: 5 } } }), game({ stage: { bg: { fade: null, ended: 5 } } }))], [false, true]);
  const sliding = (y) => game({ panels: { systemPanel: panelOf(y, 9) } });
  same('a panel sliding: not still by the game\'s clock nor by the menus\'', [still(sliding(-300), sliding(-200)), new Between({ panels: capturePanels(sliding(-300)) }, 0.5).still(sliding(-200))], [false, false]);
  same('a panel where it was, its slide over: still', [still(sliding(0), sliding(0)), new Between({ panels: capturePanels(sliding(0)) }, 0.5).still(game())], [true, true]);
  const photo = (w, fade = 2) => game({ stage: { events: [null, null, { drawn: () => ({ framed: false, fade, fadeEnded: null, w, picture: 'c001' }) }, { drawn: () => null }] } });
  same('a photo window fading: not still; whole: still', [still(photo(0.5), photo(0.25)), still(photo(0, null), photo(0, null))], [false, true]);
}

// ---- the flowchart's data is what the scripts give now ----
{
  checked++;
  try {
    execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'build-flow.mjs'), '--check'], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.log(`  PROBLEM flowchart data: ${String(err.stdout || err.message).trim()}`);
  }
}

// ---- the Pause Panel opened while Load's system panel stands beside the main menu ----
// The system panel is made small enough for the room at the menu's right; the Pause Panel, opened over it (P, or
// its tab), is not the panel beside the menu and has its own place: the window's middle, at the size it has in a game.
{
  const least = 0.66; // layout.js, SMALLEST
  for (const [W, H] of [[800, 600], [900, 600], [1280, 720]]) {
    const start = menuLayout(W, H);
    const v = arrange(W, H, { story: false, beside: start, system: true });
    const game = arrange(W, H, { story: false });
    same(`${W} x ${H}, Load's system panel beside the menu: the Pause Panel in the middle at its size in a game, the system panel where it was`,
      [v.pausePanel, v.pauseSlide, v.panel.s < game.panel.s, v.panel.x + 4 * v.panel.s >= start.right], // the system panel's art (SYSTEM_ART) starts at the menu's right
      [game.panel, game.slide, true, true]);
    same(`${W} x ${H}: its rows no smaller than a row may be`, v.pausePanel.s >= Math.min(least, Math.min(W / 800, H / 600)), true);
  }
  const start = menuLayout(1280, 720);
  const over = arrange(1280, 720, { story: false, beside: start, pause: true });
  same('the Pause Panel on the menu\'s Settings is the panel beside the menu, as before', [over.pausePanel, over.pauseSlide], [over.panel, over.slide]);
  const inGame = arrange(1470, 956, { dpr: 2 });
  same('in a game the Pause Panel is where the panels are', [inGame.pausePanel, inGame.pauseSlide], [inGame.panel, inGame.slide]);
}

// ---- a panel opened again has every switch at rest ----
// A panel's tick does nothing to its switches while it slides and while it closes, so one left lifted, lit or
// highlighted when the panel went was drawn so all through the next opening.
{
  const state = (list) => list.map((s) => [s.phase, s.highlighted, s.lit]);
  const rest = (list) => list.map(() => [0, false, false]);
  const disturb = (list, i) => { list[i].phase = 3; list[i].highlighted = true; list[i].lit = true; };
  const bar = new CommandBar({});
  bar.open();
  disturb(bar.row.switches, 1);
  bar.state = 0; // closed with a cover up
  bar.open();
  same('the command bar opened again: every cover down, nothing lit or highlighted', state(bar.row.switches), rest(bar.row.switches));
  const sys = new SystemPanel({});
  sys.start(new Array(8).fill(false), true, true);
  disturb(sys.row.switches, sys.row.switches.length - 1); // its close box, under the pointer as it was pressed
  disturb(sys.row.switches, 3);
  sys.shut();
  same('the system panel shut: its switches at rest', state(sys.row.switches), rest(sys.row.switches));
  disturb(sys.row.switches, sys.row.switches.length - 1);
  sys.state = 0;
  sys.start(new Array(8).fill(false), true, true);
  same('the system panel opened again: its close box and covers at rest', state(sys.row.switches), rest(sys.row.switches));
  const album = new Album({}, memory());
  album.start();
  disturb(album.switches, 2); // the close box pressed
  disturb(album.switches, 0);
  album.shut(); // left in the middle of a press, as the Pause Panel's way to the menu leaves it
  same('the album shut in the middle of a press: its switches at rest', state(album.switches), rest(album.switches));
  disturb(album.switches, 2);
  album.state = 0; // closed in the ordinary way, the close box still highlighted
  album.start();
  same('the album opened again: its switches at rest', state(album.switches), rest(album.switches));
  disturb(album.switches, 1);
  album.recover();
  same('the album shown again after a picture keeps its switches as they were', state(album.switches)[1], [3, true, true]);
}

// ---- the flowchart's scroll bar where the chart is no taller than its window ----
{
  const track = { x: 0, y: 40, w: 22, h: 400 };
  same('a chart taller than its window: the thumb at the top, half-way and at the bottom', [thumbOf(track, 400, 1600, 0), thumbOf(track, 400, 1600, 600), thumbOf(track, 400, 1600, 1200)],
    [{ thumb: 100, top: 40 }, { thumb: 100, top: 190 }, { thumb: 100, top: 340 }]);
  same('a chart as tall as its window, or shorter: the thumb fills the track', [thumbOf(track, 400, 400, 0), thumbOf(track, 400, 300, 0)], [{ thumb: 400, top: 40 }, { thumb: 400, top: 40 }]);
}

// ---- a file of saves taken in: the album shows after a reload what it shows now ----
{
  const store = memory({ album: '[1,2,3]' });
  const album = new Album({}, store);
  store.set('album', '[3,40]'); // the file's list, put in the place of this browser's (records.js, importText)
  album.readKept();
  const reloaded = new Album({}, store);
  same('the album after a file of saves is taken in, now and after a reload', [[...album.unlocked].sort((a, b) => a - b), [...reloaded.unlocked].sort((a, b) => a - b)], [[1, 2, 3, 40], [1, 2, 3, 40]]);
  const cutShort = memory({ album: '[4,5,6' });
  new Album({}, cutShort);
  same('a list that was cut short is read, and left as it is until the next unlock', cutShort.get('album'), '[4,5,6');
}

// ---- the Pause Panel closes without its slide where it opened without it ----
{
  const ticksToClose = (calm) => {
    let closed = 0;
    const panel = new PausePanel({ closed() { closed++; }, calm: () => calm });
    panel.open(true);
    panel.close();
    let n = 0;
    while (panel.state !== 0 && n < 100) { panel.tick({ keys: [] }); n++; }
    return [n, closed, panel.y];
  };
  const slid = ticksToClose(false);
  same('the Pause Panel slides out, and says once that it has closed', [slid[0] > 5, slid[1], slid[2]], [true, 1, -600]);
  same('asked for less motion, it is closed at the next tick, without the slide', ticksToClose(true), [1, 1, 0]);
}

// ---- a fade taken off a channel is taken off what is heard too ----
// t1502 fades `se` and `se2` out, waits 2 s and clears both fades (sound.effect 2,0 and 3,0). With the wait cut
// short the fade-outs are still under way: cleared in the game's state alone, they went on to stop both channels.
{
  const told = [];
  const audio = new Proxy({}, { get: (_, word) => (n) => told.push(`${word} ${n}`) });
  const sound = new Sound({ audio, now: () => 0, report: () => {} }, { se044: 1000 });
  sound.play(2, 'SE044', true);
  sound.fadeOut(2);
  sound.effect(2, 0);
  same('sound.effect n,0 clears the fade in what is heard as well', [told.slice(-2), sound.ch(2).fade], [['fadeOut 2', 'clearFade 2'], 0]);
  told.length = 0;
  sound.fadeIn(3);
  sound.effect(3, 4);
  same('mode 4 leaves a fade-in that is set', [told, sound.ch(3).fade], [['fadeIn 3'], 1]);
  sound.fadeOut(3);
  sound.effect(3, 4);
  same('and takes any other fade off', [told.slice(-2), sound.ch(3).fade], [['fadeOut 3', 'clearFade 3'], 0]);
}

console.log(failed ? `Extras: ${failed} of ${checked} checks failed.` : `Extras: all ${checked} checks passed.`);
process.exit(failed ? 1 : 0);
