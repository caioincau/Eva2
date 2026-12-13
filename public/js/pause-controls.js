// The pause pages share a glass display and a bank of lamp keys.
// All coordinates are local to the panel on desktop, and in CSS pixels on touch.
import { KEY } from './core/panels.js';
import { ALBUM_PICTURES } from './core/album.js';
import { CHAPTERS, NODES } from './flow-data.js';
import { VOLUME_STEPS } from './settings.js';
import { wrap } from './reflow.js';
import { paint, scaleOf, sized } from './picture-size.js';

const LIST = ['resume', 'log', 'chapters', 'flow', 'settings', 'data', 'title'];
export const LAMPS = ['skip', 'save', 'load', 'hint', 'back'];
const GOLD = '#ffa526';
const DARK = '#885415';
const WHITE = '#fff5dc';
const FACE = '"Times New Roman", Times, "Hiragino Mincho ProN", "Yu Mincho", serif';

export function controlsLayout(phone) {
  const keys = {};
  const close = phone?.close ?? { x: 7, y: 72, w: 31, h: 32 };
  const narrow = phone && phone.w < 470;
  const compact = phone && phone.h < 470;
  const screen = phone ? {
    x: phone.x + 12, y: phone.y + phone.top + 6,
    w: phone.w - (narrow ? 24 : 141), h: phone.h - phone.top - (narrow ? 119 : 20),
  } : { x: 49, y: 80, w: 554, h: 470 };
  const { x, y, w, h } = screen;
  const right = x + w;
  const bottom = y + h;
  const head = narrow ? 48 : compact ? 35 : phone ? 43 : 59;
  const foot = compact ? 27 : phone ? 33 : 43;
  const pad = phone ? 10 : 21;
  const body = { x: x + pad, y: y + head, w: w - pad * 2, h: h - head - foot };
  const cols = body.h < LIST.length * 44 ? 2 : 1;
  const listRows = Math.ceil(LIST.length / cols);
  const pitch = body.h / listRows;
  LIST.forEach((name, i) => {
    keys[name] = { x: body.x + Math.floor(i / listRows) * body.w / cols, y: body.y + (i % listRows) * pitch, w: body.w / cols, h: pitch };
  });
  const rail = phone ? { x: right + 11, y, w: 110, h } : { x: 624, y: 80, w: 141, h };
  LAMPS.forEach((name, i) => {
    keys[name] = narrow
      ? i === 4 ? { x: right - w / 3, y: bottom + 8, w: w / 3, h: 94 }
        : { x: x + (i % 2) * w / 3, y: bottom + 8 + Math.floor(i / 2) * 47, w: w / 3, h: 47 }
      : { x: rail.x, y: y + i * h / 5, w: rail.w, h: h / 5 };
  });
  // On narrow screens the dials sit below the display, with Back in the header.
  const back = narrow ? { x: right - 94, y, w: 92, h: 44 } : { ...keys.back };
  const perColumn = body.h < 6 * 44 ? 3 : 6;
  const rw = body.w * perColumn / 6;
  const rh = body.h / perColumn;
  const rows = Array.from({ length: 6 }, (_, i) => ({
    x: body.x + Math.floor(i / perColumn) * rw, y: body.y + (i % perColumn) * rh, w: rw, h: rh,
  }));
  const dh = (back.y - rail.y) / 3;
  const dials = [0, 1, 2].map(i => narrow
    ? { x: x + i * w / 3, y: bottom + 8, w: w / 3, h: 94 }
    : { x: rail.x, y: y + i * dh, w: rail.w, h: dh });
  // Round shared edges together to avoid fractional gaps at some phone sizes.
  for (const r of [...Object.values(keys), ...rows, ...dials, back]) {
    r.w = Math.round(r.x + r.w) - Math.round(r.x);
    r.h = Math.round(r.y + r.h) - Math.round(r.y);
    r.x = Math.round(r.x);
    r.y = Math.round(r.y);
  }
  const status = { x: body.x, y: bottom - foot + 2, w: body.w, h: foot - 4 };
  const settings = { rows, dials, back, narrow, stacked: perColumn === 3 };
  const data = { export: keys.skip, import: keys.save, save: keys.load, load: keys.hint, back: keys.back };
  const log = { first: keys.skip, earlier: keys.save, later: keys.load, last: keys.hint, back: keys.back };
  // Keep both answers together, moving them under the glass in portrait.
  const answerH = Math.min(104, Math.floor(h / 3));
  const middle = Math.round(y + h / 2);
  const confirm = narrow ? {
    yes: { x, y: bottom + 8, w: Math.floor(w / 2), h: 94 },
    no: { x: x + Math.floor(w / 2), y: bottom + 8, w: Math.ceil(w / 2), h: 94 },
  } : {
    yes: { ...rail, y: middle - answerH - 4, h: answerH },
    no: { ...rail, y: middle + 4, h: answerH },
  };
  const chapterBank = { flow: keys.skip, hint: keys.save, save: keys.load, load: keys.hint, back: keys.back };
  const chapters = { ...chapterBank };
  const gap = phone ? 6 : 12;
  const cw = (body.w + gap) / 3;
  const ch = (body.h - gap) / 3;
  CHAPTERS.forEach(({ stem }, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    chapters[stem] = {
      x: body.x + Math.round(col * cw), y: body.y + gap + Math.round(row * ch),
      w: Math.round((col + 1) * cw) - Math.round(col * cw) - gap,
      h: Math.round((row + 1) * ch) - Math.round(row * ch) - gap,
    };
  });
  return { screen, body, status, close, keys, compact, settings, data, log, chapters, chapterBank, confirm };
}

// Prefer aligned neighbours. A wider key can span two rows on a small phone.
export function moveControl(keys, name, key) {
  const horizontal = key === KEY.left || key === KEY.right;
  const sign = key === KEY.left || key === KEY.up ? -1 : 1;
  const centre = (r) => [r.x + r.w / 2, r.y + r.h / 2];
  const [x, y] = centre(keys[name]);
  let best = Infinity;
  let next = name;
  for (const [id, r] of Object.entries(keys)) {
    const [cx, cy] = centre(r);
    const [along, across] = horizontal ? [cx - x, cy - y] : [cy - y, cx - x];
    if (sign * along < 5 || Math.abs(across) >= (horizontal ? r.h + keys[name].h : r.w + keys[name].w) / 2 - 0.01) continue;
    const distance = Math.hypot(along, across);
    if (distance < best) {
      best = distance;
      next = id;
    }
  }
  return next;
}

export function legend(g, text, x, y, width, size, colour = WHITE, align = 'left') {
  g.font = `700 ${size}px ${FACE}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = colour;
  g.fillText(text, x, y + 1, width);
}

export function outline(g, x, y, w, h, c = 6) {
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x, y + h);
  g.lineTo(x, y + c);
  g.closePath();
}

function bevel(g, x, y, w, h, light, dark) {
  g.fillStyle = light;
  g.fillRect(x, y, w, 2);
  g.fillRect(x, y, 2, h);
  g.fillStyle = dark;
  g.fillRect(x, y + h - 2, w, 2);
  g.fillRect(x + w - 2, y, 2, h);
}

// Reassemble Eva2's album case around a taller screen. On phones the existing
// artwork supplies the header. Leave a real opening so the paused scene shows through.
function caseArt(art, layout, phone) {
  const a = art.screen;
  // as fine as the art it is cut from: an upscaled panel has `q` pixels to each of these (picture-size.js)
  const q = scaleOf(a);
  const c = sized(document.createElement('canvas'), q);
  c.width = (phone?.w ?? 800) * q;
  c.height = (phone?.h ?? 600) * q;
  const g = c.getContext('2d');
  g.scale(q, q);
  const { x, y, w, h } = layout.screen;
  if (phone) {
    g.translate(-phone.x, -phone.y);
    paint(g, a, 352, 492, 84, 90, phone.x, phone.y + phone.top, phone.w, phone.h - phone.top);
  } else {
    paint(g, a, 0, 0, 800, 71, 0, 0, 800, 71);
    paint(g, a, 0, 71, 39, 421, 0, 71, 39, 421);
    paint(g, a, 0, 492, 39, 92, 0, 492, 39, 92);
    paint(g, a, 765, 71, 35, 421, 765, 71, 35, 513);
    paint(g, a, 0, 584, 800, 16, 0, 584, 800, 16);
    paint(g, a, 352, 496, 85, 85, 39, 71, 726, 513);
    paint(g, a, 156, 71, 430, 9, 39, 71, 574, 9);
    paint(g, a, 39, 71, 10, 421, 39, 71, 10, 489);
    paint(g, a, 755, 71, 10, 421, 603, 71, 10, 489);
    paint(g, a, 49, 482, 706, 10, 49, 550, 554, 10);
    // The album's grille, shortened to a strip beneath the glass.
    g.fillStyle = '#252921';
    for (let i = 0; i < 12; i++) {
      const x = 53 + i * 14;
      g.beginPath();
      g.moveTo(x, 580);
      g.lineTo(x + 11, 566);
      g.lineTo(x + 18, 566);
      g.lineTo(x + 7, 580);
      g.fill();
    }
  }
  g.clearRect(x, y, w, h);
  bevel(g, x - 4, y - 4, w + 8, h + 8, '#242226', '#605e62');
  bevel(g, x - 2, y - 2, w + 4, h + 4, '#0d0b0a', '#151316');
  return c;
}

function lamp(g, r, text, on, off, pressed, hint) {
  const small = r.h < 75;
  const x = Math.round(r.x + 5), y = Math.round(r.y + (small ? 2 : 6));
  const w = Math.round(r.w - 10), h = Math.round(r.h - (small ? 4 : 12));
  const pad = small ? 5 : 11;
  const top = small ? 5 : 21;
  const lh = h - top - pad;
  g.fillStyle = '#676f60';
  g.fillRect(x, y, w, h);
  bevel(g, x, y, w, h, '#cbcdb4', '#36382f');
  if (!small) {
    g.fillStyle = '#393f33';
    g.fillRect(x + 12, y + 10, w - 24, 3);
    g.fillStyle = off ? '#4a4c41' : on ? '#ffcd5c' : '#cdc8a2';
    g.fillRect(x + 12, y + 10, 17, 3);
    g.fillRect(x + w - 29, y + 10, 17, 3);
  }
  g.fillStyle = '#272329';
  g.fillRect(x + pad, y + top, w - 2 * pad, lh);
  bevel(g, x + pad, y + top, w - 2 * pad, lh, '#141115', '#9b9b85');
  const dy = pressed ? 3 : 0;
  const tint = g.createLinearGradient(0, y + top, 0, y + top + lh);
  const colours = off ? ['#767465','#575648','#49483f'] : on ? hint ? ['#e9ffe0','#9fefb6','#65b980'] : ['#fffcc1','#ffdd6a','#eb9e26'] : ['#e5ddbd','#aca47c','#817752'];
  colours.forEach((c, k) => tint.addColorStop(k / 2, c));
  g.save();
  if (on && !off) {
    g.shadowColor = hint ? '#94ffbc' : '#ffc44f';
    g.shadowBlur = 9;
  }
  g.fillStyle = tint;
  g.fillRect(x + pad + 5, y + top + 5 + dy, w - 2 * pad - 10, lh - 11);
  g.restore();
  bevel(g, x + pad + 5, y + top + 5 + dy, w - 2 * pad - 10, lh - 11, '#fff8', '#130f1466');
  legend(g, text, x + w / 2, y + top + lh / 2 + dy, w - 2 * pad - 18, small ? 15 : 19, off ? '#23241e' : '#241e12', 'center');
}

export function screenTitle(g, x, mid, width, title, status, small) {
  const ht = small ? 16 : 24;
  g.fillStyle = GOLD;
  for (let i = 0; i < 3; i++) {
    const left = x + i * ht * 0.51;
    g.beginPath();
    g.moveTo(left, mid + ht / 2);
    g.lineTo(left + ht / 2, mid - ht / 2);
    g.lineTo(left + ht * 0.8, mid - ht / 2);
    g.lineTo(left + ht * 0.3, mid + ht / 2);
    g.fill();
  }
  legend(g, title, x + ht * 2.35, mid, width * 0.62 - ht * 2.35, small ? 19 : 27);
  legend(g, status, x + width, mid, width * 0.36, small ? 12 : 15, GOLD, 'right');
  g.fillStyle = DARK;
  g.fillRect(x, mid + ht / 2 + 7, width, 1);
  g.fillStyle = GOLD;
  g.fillRect(x, mid + ht / 2 + 6, width * 0.21, 2);
}

function paintCase(panel, g, art, counter) {
  const { controls, lay, phone } = panel.m;
  const { screen: s, body, settings } = controls;
  const p = panel.page;
  const lang = panel.host.lang();
  const w = panel.words;
  const caps = (t) => t.toLocaleUpperCase(lang);
  if (panel.controlsArt?.from !== art.screen || panel.controlsArt.layout !== controls) {
    panel.controlsArt = { from: art.screen, layout: controls, canvas: caseArt(art, controls, lay) };
  }
  paint(g, panel.controlsArt.canvas, lay?.x ?? 0, lay?.y ?? 0);
  if (phone) panel.closeBox(g, lay.close);
  else {
    const cross = panel.host.renderer.held(panel.closeSwitch, panel.host.renderer.pic('imgfrm', panel.closeSwitch.picture()));
    if (cross) paint(g, cross, panel.closeSwitch.x, panel.closeSwitch.y);
  }
  g.fillStyle = 'rgba(6,7,6,0.87)';
  g.fillRect(s.x, s.y, s.w, s.h);
  panel.ground(g, s, !phone);
  const mid = Math.round((s.y + body.y) / 2);
  const here = p.name === 'main' && panel.flow.here();
  const heading = counter ?? (here ? caps(panel.flow.label(here.node)) : 'IRON MAIDEN 2nd');
  const short = p.name === 'settings' && settings.narrow;
  screenTitle(g, body.x, mid, body.w, w.pages[p.name], short ? '' : heading, phone);
  return caps;
}

function highlight(g, r, pressed) {
  g.save();
  outline(g, r.x + 3, r.y + 4, r.w - 6, r.h - 8, 8);
  g.fillStyle = pressed ? '#ae6e20a0' : '#c57a181a';
  g.fill();
  g.strokeStyle = '#ffbb49';
  g.shadowColor = '#ff8300';
  g.shadowBlur = 5;
  g.lineWidth = 2;
  g.stroke();
  g.restore();
}

/** Where the keys or the pointer are, on a control that can't be used now: its outline, unlit. */
function marked(g, r) {
  g.save();
  outline(g, r.x + 3, r.y + 4, r.w - 6, r.h - 8, 8);
  g.strokeStyle = '#a29e90b0';
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function footer(panel, g, help) {
  const { status, compact } = panel.m.controls;
  const note = panel.busy ? panel.words.notes.loading : panel.note?.text;
  g.fillStyle = DARK;
  g.fillRect(status.x, status.y, status.w, 1);
  legend(g, note || help, status.x + 4, status.y + status.h / 2, status.w - 8, compact ? 13 : 16, note ? WHITE : GOLD);
}

export function paintControls(panel, g, art, actions, drawBody, counter) {
  const caps = paintCase(panel, g, art, counter);
  const { body, keys, data, chapterBank, log } = panel.m.controls;
  const { phone } = panel.m;
  const w = panel.words;
  const selected = panel.page.control;
  const name = panel.page.name;
  const hint = name === 'hint' && selected === 'hint';
  if (name === 'data') paintData(panel, g, body, caps);
  else if (drawBody) drawBody(g, body);
  else for (const id of LIST) {
    const r = keys[id];
    const off = actions[id].off;
    const on = selected === id;
    const cy = r.y + r.h / 2;
    const inset = phone ? 10 : 21;
    if (on && !off) highlight(g, r, panel.press?.control === id); // its own press: the Close box's is not the row's
    else if (on) marked(g, r); // the keys can stand on it: without a mark they seem to have gone nowhere
    const labelWidth = r.w - inset * 2 - 14;
    legend(g, caps(w.main[id]), r.x + inset, cy, labelWidth, r.w < 170 ? 16 : phone ? 18 : 23, off ? '#a29e90' : WHITE);
    if (id !== 'resume' && id !== 'title') {
      const x = r.x + r.w - inset;
      g.fillStyle = GOLD;
      g.beginPath();
      g.moveTo(x, cy);
      g.lineTo(x - 9, cy - 6);
      g.lineTo(x - 9, cy + 6);
      g.fill();
    }
  }
  const backHelp = panel.host.touch() ? w.foot.backTouch : w.foot.back;
  const help = hint && panel.hint.found?.rough ? w.hint.stepsRough
    : selected === 'back' || hint || (name === 'log' && !panel.log.max) ? backHelp
    : name === 'log' ? w.log.help : actions[selected].off || actions[selected].help || w.help[selected];
  footer(panel, g, help);
  const bank = { data, chapters: chapterBank, log }[name] ?? keys;
  for (const id of bank === keys ? LAMPS : Object.keys(bank)) {
    const lit = id === selected || (name === 'hint' && id === 'hint');
    const text = id === 'back' ? w.phone.back : actions[id].label ?? w.main[id];
    lamp(g, bank[id], caps(text), lit, actions[id]?.off, panel.press?.control === id, id === 'hint');
  }
}

// A warning lamp framed by the same slanted bars as the display heading.
/** Start's question on the main menu: New game or Continue, and under it where the last save is. */
export function paintBegin(panel, g, art) {
  const { control, last } = panel.page;
  const { phone, controls } = panel.m;
  const { body, compact, confirm } = controls;
  const words = panel.words;
  const caps = paintCase(panel, g, art, '');
  const cx = body.x + body.w / 2;
  const width = body.w - (phone ? 12 : 36);
  const askSize = phone ? 20 : 28;
  const lastSize = phone ? 16 : 20;
  const askFace = `700 ${askSize}px ${FACE}`;
  const lastFace = `400 ${lastSize}px ${panel.family}`;
  const node = last && NODES.find(n => n.stem === String(last.stem).toLowerCase());
  g.font = askFace;
  const ask = wrap(g, words.begin.ask, width);
  g.font = lastFace;
  const where = !last ? wrap(g, words.begin.none, width)
    : node ? [words.begin.from, panel.flow.label(node)] : [];
  const gap = compact ? 8 : 16;
  const height = ask.length * (askSize + 6) + (where.length ? gap + where.length * (lastSize + 6) : 0);
  let y = body.y + (body.h - height) / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = askFace;
  g.fillStyle = WHITE;
  for (const line of ask) {
    g.fillText(line, cx, y + (askSize + 6) / 2, width);
    y += askSize + 6;
  }
  y += gap;
  g.font = lastFace;
  g.fillStyle = GOLD;
  for (const line of where) {
    g.fillText(line, cx, y + (lastSize + 6) / 2, width);
    y += lastSize + 6;
  }
  lamp(g, confirm.yes, caps(words.begin.fresh), control === 'fresh', false, panel.press?.control === 'fresh');
  lamp(g, confirm.no, caps(words.begin.continue), control === 'continue', !last, panel.press?.control === 'continue');
  footer(panel, g, panel.host.touch() ? words.foot.backTouch : words.foot.back);
}

function caution(g, cx, cy, size, width) {
  g.save();
  g.translate(cx, cy);
  const count = Math.floor((width / 2 - size * 0.8) / 14);
  g.fillStyle = DARK;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const x = side * (size * 0.78 + i * 14);
      g.beginPath();
      g.moveTo(x - 7, 6);
      g.lineTo(x, -6);
      g.lineTo(x + 7, -6);
      g.lineTo(x, 6);
      g.fill();
    }
  }
  g.scale(size / 80, size / 80);
  g.strokeStyle = g.fillStyle = GOLD;
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -34);
  g.lineTo(40, 34);
  g.lineTo(-40, 34);
  g.closePath();
  g.shadowBlur = 9;
  g.shadowColor = '#ff820075';
  g.stroke();
  g.fillRect(-4, -9, 8, 21);
  g.fillRect(-4, 17, 8, 8);
  g.restore();
}

export function paintConfirm(panel, g, art) {
  const { action, target, control } = panel.page;
  const { phone, controls } = panel.m;
  const { body, compact, confirm } = controls;
  const words = panel.words;
  const destination = target ? panel.flow.label(target) : words.main[action];
  const caps = paintCase(panel, g, art, destination.toLocaleUpperCase(panel.host.lang()));
  const cx = body.x + body.w / 2;
  const width = body.w - (phone ? 12 : 36);
  const questionSize = phone ? 20 : 28;
  const warningSize = phone ? 16 : 20;
  const questionFace = `700 ${questionSize}px ${FACE}`;
  const warningFace = `400 ${warningSize}px ${panel.family}`;
  g.font = questionFace;
  const question = wrap(g, words.confirm[action], width);
  g.font = warningFace;
  const warning = wrap(g, words.confirm.warning, width);
  const gap = compact ? 8 : 16;
  const textHeight = question.length * (questionSize + 6) + gap + warning.length * (warningSize + 6);
  const size = Math.min(compact ? 44 : 80, body.h - textHeight - gap * 3);
  const band = size >= 30 ? size + gap * 1.5 : 0;
  let y = body.y + (body.h - textHeight - band) / 2;
  if (band) caution(g, cx, y + size / 2, size, width);
  y += band;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = questionFace;
  g.fillStyle = WHITE;
  for (const line of question) {
    g.fillText(line, cx, y + (questionSize + 6) / 2, width);
    y += questionSize + 6;
  }
  y += gap;
  g.font = warningFace;
  g.fillStyle = GOLD;
  for (const line of warning) {
    g.fillText(line, cx, y + (warningSize + 6) / 2, width);
    y += warningSize + 6;
  }
  for (const [id, box] of Object.entries(confirm)) {
    lamp(g, box, caps(words.confirm[id]), control === id, false, panel.press?.control === id);
  }
  footer(panel, g, panel.host.touch() ? words.foot.backTouch : words.foot.back);
}

export function paintChapters(panel, g, art, actions) {
  const { chapters } = panel.m.controls;
  const { pictures, control, current, keyboard } = panel.page;
  const count = pictures.filter(Boolean).length + ' / ' + CHAPTERS.length;
  paintControls(panel, g, art, actions, () => {
    CHAPTERS.forEach(({ stem }, i) => {
      const { x, y, w, h } = chapters[stem];
      const played = !!pictures[i];
      const focus = control === stem;
      const lit = focus && played;
      const here = current === i && played;
      const band = Math.min(Math.round(h * 0.34), w < 120 ? 22 : 28);
      const imageH = h - band;
      const mid = x + w / 2;
      const accent = lit ? GOLD : here ? '#89e1b0' : played ? DARK : '#554833';
      g.save();
      outline(g, x, y, w, h, 7);
      g.clip();
      g.fillStyle = '#0c0c09';
      g.fillRect(x, y, w, h);
      if (played) {
        const pic = panel.host.renderer.pic('event', pictures[i]);
        if (pic) {
          const scale = Math.min(w / pic.width, imageH / pic.height);
          const pw = pic.width * scale, ph = pic.height * scale;
          g.imageSmoothingEnabled = true;
          g.drawImage(pic, mid - pw / 2, y + (imageH - ph) / 2, pw, ph);
        }
        if (here) {
          g.fillStyle = '#89e1b0';
          g.fillRect(x, y, 26, 5);
        }
      } else {
        // The padlock is independent of language and stays readable in the smallest grid.
        g.fillStyle = '#1b1914';
        g.fillRect(x, y, w, imageH);
        g.save();
        g.translate(Math.round(mid), Math.round(y + imageH / 2));
        const scale = Math.min(1, imageH / 48);
        g.scale(scale, scale);
        g.beginPath();
        g.arc(0, -5, 7, Math.PI, Math.PI * 2);
        g.lineTo(7, 0);
        g.moveTo(-7, -5);
        g.lineTo(-7, 0);
        g.lineWidth = 3;
        g.strokeStyle = g.fillStyle = '#918770';
        g.stroke();
        g.fillRect(-11, -2, 22, 16);
        g.fillStyle = '#1b1914';
        g.fillRect(-2, 2, 4, 7);
        g.restore();
      }
      g.fillStyle = lit ? '#513310' : here ? '#132d22' : '#100f0b';
      g.fillRect(x, y + imageH, w, band);
      g.fillStyle = accent;
      g.fillRect(x, y + imageH, w, 1);
      const title = panel.words.flow.chapter[i].toLocaleUpperCase(panel.host.lang());
      legend(g, title, mid, y + imageH + band / 2, w - 12, panel.m.phone ? 14 : 17,
        lit ? GOLD : here ? '#89e1b0' : played ? WHITE : '#aba28f', 'center');
      g.restore();
      g.save();
      outline(g, x, y, w, h, 7);
      g.strokeStyle = focus && keyboard && !played ? '#b6af99' : accent;
      g.lineWidth = lit ? 2.5 : 1.5;
      if (lit) {
        g.shadowBlur = 7;
        g.shadowColor = '#ff8600';
      }
      g.stroke();
      g.restore();
    });
  }, count);
}

export function paintLog(panel, g, art, actions) {
  const { entries, width, line, face, height, max } = panel.log;
  const scroll = Math.round(panel.log.scroll);
  const { body } = panel.m.controls;
  const { x, y, w, h } = body;
  const bottom = scroll + h;
  const end = entries.findIndex(entry => entry.lines[0]?.y >= bottom);
  const visible = end < 0 ? entries.length : end;
  const count = visible + ' / ' + entries.length;
  paintControls(panel, g, art, actions, () => {
    if (!entries.length) {
      legend(g, panel.words.notes.noLog, x + w / 2, y + h / 2, w - 24, 20, '#bfb59e', 'center');
      return;
    }
    const left = x + w - width - 18;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(0, y - scroll);
    for (let i = 0; i < visible; i++) {
      if (entries[i + 1]?.top <= scroll) continue;
      const entry = entries[i];
      if (i > 0) {
        g.fillStyle = DARK;
        g.fillRect(x, entry.top, w - 18, 1);
      }
      legend(g, String(i + 1).padStart(3, '0'), x + 2, entry.top + 10 + line / 2,
        left - x - 9, panel.m.phone ? 13 : 15, '#d9a35b');
      for (const row of entry.lines) {
        if (row.y + line <= scroll || row.y >= bottom) continue;
        if (row.speaker) {
          legend(g, row.text.toLocaleUpperCase(panel.host.lang()), left, row.y + line / 2, width, line - 4, GOLD);
        } else {
          g.font = face;
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.fillStyle = WHITE;
          g.fillText(row.text, left, row.y + line / 2, width);
        }
      }
    }
    g.restore();
    if (max) {
      const thumb = Math.max(18, Math.round(h * h / height));
      const tx = x + w - 7;
      g.fillStyle = DARK;
      g.fillRect(tx, y, 2, h);
      g.fillStyle = GOLD;
      g.fillRect(tx - 2, y + Math.round(scroll / max * (h - thumb)), 6, thumb);
    }
  }, count);
}

function dialGeometry(box) {
  const x = box.x + 4, y = box.y + 3, w = box.w - 8, h = box.h - 6;
  const cx = x + w / 2;
  const cap = h < 80 ? 18 : 25;
  const radius = Math.max(1, Math.min(28, Math.floor((h - cap - 16) / 2), Math.floor(w / 2) - 24));
  const cy = Math.round(y + (cap + h) / 2);
  return { x, y, w, h, cx, cy, cap, radius };
}

// Keep the cap easy to grab on a phone. Only the two signs take single steps.
export function dialHit(box, point) {
  const { cx, cy, radius, y, cap } = dialGeometry(box);
  if (point.y < y + cap) return null;
  const dx = point.x - cx;
  if (Math.abs(dx) <= Math.max(22, radius + 6)) return 0;
  return Math.abs(point.y - cy) <= 22 ? Math.sign(dx) : null;
}

// The pointer and the scale share the same arc, measured clockwise from noon.
const DIAL_ARC = Math.PI * 1.45;

export function dialTurn(box, start, level) {
  const { cx, cy, radius } = dialGeometry(box);
  const stop = DIAL_ARC / 2;
  const round = Math.PI * 2;
  let lastAngle = null;
  let turned = 0; // how far round from noon the pointer has gone, clockwise; past a stop it is past the scale's end
  let position = level;
  return point => {
    const dx = point.x - cx, dy = point.y - cy;
    // A stationary press and small movements through the axle have no direction.
    if (lastAngle === null && Math.hypot(point.x - start.x, point.y - start.y) < 2) return position;
    if (Math.hypot(dx, dy) < radius * 0.25) return position;
    const angle = Math.atan2(dx, -dy);
    // The gap below the dial is a hard stop. Don't wrap from mute to full volume: the pointer's way round the axle
    // is followed, the shorter way at each step, and one that went on past a stop, through the gap and up the
    // other side, holds the cap at that stop until it comes back the way it went. (Comparing each angle with the
    // last one taken let go of the stop half a turn on: the cap held full, then dropped to the middle.) More than
    // a whole turn past a stop counts as one turn.
    if (lastAngle === null) turned = angle;
    else turned += Math.atan2(Math.sin(angle - lastAngle), Math.cos(angle - lastAngle));
    while (turned >= stop + round) turned -= round;
    while (turned <= -stop - round) turned += round;
    lastAngle = angle;
    position = VOLUME_STEPS * Math.max(0, Math.min(1, 0.5 + turned / DIAL_ARC));
    return position;
  };
}

// The sound switch in the system panel points 40° clockwise from vertical.
// Rotate just its ridged cap, leaving the housing and calibrated arc fixed.
function dial(g, pic, box, name, level, active, position = level) {
  const { x, y, w, h, cx, cy, cap, radius } = dialGeometry(box);
  const angle = step => (step / VOLUME_STEPS - 0.5) * DIAL_ARC;
  g.fillStyle = '#555e50';
  g.fillRect(x, y, w, h);
  bevel(g, x, y, w, h, active ? '#ffce65' : '#bbc0aa', '#292b26');
  g.fillStyle = '#1b1b18';
  g.fillRect(x + 5, y + 4, w - 10, cap - 2);
  legend(g, name, x + 8, y + cap / 2 + 3, w - 42, cap === 18 ? 12 : 15);
  legend(g, String(level), x + w - 8, y + cap / 2 + 3, 21, cap === 18 ? 14 : 18, GOLD, 'right');
  g.save();
  g.translate(cx, cy);
  for (let i = 0; i <= VOLUME_STEPS; i++) {
    g.save();
    g.rotate(angle(i));
    g.fillStyle = i <= level && level > 0 ? '#ffcc69' : '#262824';
    g.fillRect(-1, -radius - 6, 2, 4);
    g.restore();
  }
  g.beginPath();
  g.arc(0, 0, radius, 0, 2 * Math.PI);
  g.clip();
  g.rotate(angle(position) - 40 * Math.PI / 180);
  g.imageSmoothingEnabled = true;
  if (pic) paint(g, pic, 0, 1, 52, 52, -radius, -radius, radius * 2, radius * 2);
  g.restore();
  for (const sign of [-1, 1]) {
    const px = Math.round(cx + sign * (w / 2 - 14));
    g.fillStyle = active ? GOLD : WHITE;
    g.fillRect(px - 5, cy - 1, 10, 2);
    if (sign > 0) g.fillRect(px - 1, cy - 5, 2, 10);
  }
}

export function valueCentre(r, stacked) {
  return r.x + r.w * (stacked ? 0.5 : 0.755);
}

export function paintSettings(panel, g, art, list, backOver, backDown) {
  const caps = paintCase(panel, g, art);
  const { phone, controls } = panel.m;
  const { rows, dials, back, stacked } = controls.settings;
  const at = panel.page.at;
  const pad = phone ? 12 : 22;
  rows.forEach((r, i) => {
    const mid = r.y + r.h / 2;
    const cx = valueCentre(r, stacked);
    const cy = stacked ? mid + r.h * 0.18 : mid;
    const spread = r.x + r.w - cx - pad - 5;
    if (i === at && !backOver) highlight(g, r);
    const left = stacked ? cx : r.x + pad;
    const width = stacked ? r.w - pad * 2 : cx - spread - left - 14;
    legend(g, caps(list[i].label), left, stacked ? mid - r.h * 0.18 : mid, width,
      stacked ? 14 : phone ? 17 : 22, WHITE, stacked ? 'center' : 'left');
    legend(g, caps(list[i].value), cx, cy, spread * 2 - 24, phone ? 16 : 21, GOLD, 'center');
    for (const sign of [-1, 1]) {
      const x = cx + sign * spread;
      g.beginPath();
      g.moveTo(x + sign * 4, cy);
      g.lineTo(x - sign * 4, cy - 6);
      g.lineTo(x - sign * 4, cy + 6);
      g.fill();
    }
  });
  const pic = panel.host.renderer.pic('imgfrm', 'spanvirt');
  dials.forEach((r, i) => {
    const index = rows.length + i;
    const drag = panel.page.drag;
    dial(g, pic, r, caps(list[index].label), list[index].level, at === index && !backOver,
      drag?.index === index ? drag.position : undefined);
  });
  const w = panel.words;
  lamp(g, back, caps(w.phone.back), backOver, false, backDown);
  footer(panel, g, at >= rows.length || panel.host.touch() ? w.foot.volume : w.foot.change);
}

// Four corner brackets. They point inward while the game is in fullscreen.
function screenIcon(g, x, y, full, colour) {
  g.fillStyle = colour;
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const px = Math.round(x) + dx * (full ? 2 : 7);
    const py = Math.round(y) + dy * (full ? 2 : 7);
    const d = full ? 1 : -1;
    g.fillRect(px, py, dx * d * 5, dy * d * 2);
    g.fillRect(px, py, dx * d * 2, dy * d * 5);
  }
}

// The glass reports what is stored locally. Only the lamp keys perform actions.
function paintData(panel, g, body, caps) {
  const w = panel.words;
  const { records } = panel.host;
  const { saves, album } = panel.host.game();
  const quick = records.quick;
  const node = quick && NODES.find(n => n.stem === quick.stem);
  const chapters = CHAPTERS.filter(c => records.visited(c.stem)).length;
  const pad = panel.m.phone ? 6 : 16;
  const x = body.x + pad, width = body.w - 2 * pad;
  const line = body.h / 5;
  const small = width < 400 || body.h < 280;
  const size = small ? 16 : 21;
  const row = (title, value, y, colour = GOLD, share = 0.65) => {
    legend(g, caps(title), x, y, width * share - 8, size);
    legend(g, caps(value), x + width, y, width * (1 - share), size, colour, 'right');
  };
  const count = (n, total) => String(n) + ' / ' + total;
  row(w.data.slots, count(saves.used.filter(Boolean).length, saves.used.length), body.y + line * 0.42);
  const pitch = width / saves.used.length;
  const side = Math.floor(Math.min(pitch * 0.82, line * 0.88));
  saves.used.forEach((used, i) => {
    const left = Math.round(x + (i + 0.5) * pitch - side / 2);
    const top = Math.round(body.y + line * 1.28 - side / 2);
    const ink = used ? GOLD : '#908971';
    const notch = Math.round(side * 0.2);
    g.beginPath();
    g.moveTo(left, top);
    g.lineTo(left + side - notch, top);
    g.lineTo(left + side, top + notch);
    g.lineTo(left + side, top + side);
    g.lineTo(left, top + side);
    g.closePath();
    g.fillStyle = used ? '#52330d' : '#201f19';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = ink;
    g.fillRect(left + notch, top, notch * 3, notch * 1.3);
    g.fillStyle = '#16150f';
    g.fillRect(left + notch * 3, top, notch * 0.55, notch);
    legend(g, String(i + 1), left + side / 2, top + side * 0.64, side - 6, Math.floor(side * 0.52), used ? WHITE : ink, 'center');
  });
  g.fillStyle = DARK;
  g.fillRect(x, Math.round(body.y + line * 1.96), width, 1);
  row(w.main.save, node ? panel.flow.label(node) : quick ? w.data.saved : w.data.empty,
    body.y + line * 2.43, quick ? GOLD : '#b9b49f', 0.41);
  const progress = (title, n, total, offset) => {
    const y = body.y + line * offset;
    row(title, count(n, total), y);
    const step = width / total;
    g.fillStyle = '#393427';
    g.fillRect(x, Math.round(y + size * 0.8), width, small ? 5 : 8);
    for (let i = 0; i < total; i++) {
      g.fillStyle = i < n ? GOLD : '#61573e';
      g.fillRect(x + i * step, Math.round(y + size * 0.8), step - (step > 12 ? 3 : 1), small ? 5 : 8);
    }
  };
  progress(w.main.chapters, chapters, CHAPTERS.length, 3.26);
  progress(w.data.album, album.unlocked.size, ALBUM_PICTURES.length, 4.29);
}

// Brushed steel plates with a recessed lamp beside the engraved caption.
export function metalTab(g, box, text, pause, full, lit) {
  const { x, y, w, h } = box;
  g.save();
  g.translate(x, y);
  const plate = (inset, bottom, colour) => {
    g.beginPath();
    g.moveTo(inset, -2);
    g.lineTo(w - inset, -2);
    g.lineTo(w - inset, bottom);
    g.lineTo(9 + inset, bottom);
    g.lineTo(inset, bottom - 9);
    g.closePath();
    g.fillStyle = colour;
    g.fill();
  };
  plate(-1, h + 3, '#131613cc');
  plate(0, h + 2, '#41473f');
  plate(1, h, '#f1f0d9');
  const steel = g.createLinearGradient(0, 0, 0, h);
  const stops = lit ? ['#a48340', '#ffe9a2', '#fff1b5', '#e4ad52', '#ffc865'] :
    ['#828b7c', '#d5d9c7', '#eceddb', '#a4ac9a', '#cad0be'];
  stops.forEach((c, i) => steel.addColorStop([0, 0.18, 0.38, 0.8, 1][i], c));
  plate(2, h - 1, steel);
  g.clip();
  g.fillStyle = '#34372115';
  for (let i = 2; i < h; i += 3) g.fillRect(0, i, w, 1);
  g.fillStyle = '#21251f';
  g.fillRect(6, 2, 23, 21);
  bevel(g, 6, 2, 23, 21, '#454b40', '#f6f4dc');
  const ink = lit ? '#ffca59' : '#e5e4ca';
  if (lit) {
    g.shadowBlur = 5;
    g.shadowColor = '#ffaa25';
  }
  if (pause) {
    g.fillStyle = ink;
    g.fillRect(12, 7, 4, 11);
    g.fillRect(19, 7, 4, 11);
  } else screenIcon(g, 17, 12, full, ink);
  g.shadowBlur = 0;
  const cx = 30 + (w - 34) / 2;
  legend(g, text, cx, h / 2, w - 41, 16, '#ffffff91', 'center');
  legend(g, text, cx, h / 2 - 1, w - 41, 16, '#24271e', 'center');
  g.restore();
}
