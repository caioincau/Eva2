// The display and side switches share a case. The flowchart takes the whole window.
// On touch screens the same controls are laid out on a separate canvas at finger size.
// The panel does nothing to the game itself. Its host in main.js provides the actions.
import { controlsLayout, dialHit, dialTurn, metalTab, moveControl, paintBegin, paintChapters, paintConfirm, paintControls, paintLog, paintSettings, valueCentre, LAMPS, legend } from './pause-controls.js';
import { Motion } from './core/motion.js';
import { FRAME_MS, MENU_MS, menuFrames } from './core/timing.js';
import { KEY, Switch } from './core/panels.js';
import { STRIP, makeChassis, makePhoneChassis } from './panel-art.js';
import { phoneLayout } from './layout.js';
import { menuTitle } from './main-menu.js';
import { wordsOf, LANG_NAMES } from './ui-words.js';
import { CHAPTERS, NODES } from './flow-data.js';
import { FlowView } from './flow-view.js';
import { dialogue, unwrap, wrap } from './reflow.js';
import { FONTS, LAYOUTS, VOLUME_STEPS } from './settings.js';
import { isStory } from './records.js';

export const AMBER = 'rgb(255,156,26)'; // what can be worked: the highlight, values, line work
export const AMBER_DEEP = 'rgb(138,80,8)'; // rules and tracks
export const BONE = 'rgb(241,236,217)'; // letters
export const GREEN = 'rgb(88,208,146)'; // what only tells: the foot's line, the head's small print
const CLOSE = 0;
const BACK = 1;
const NOTE_FRAMES = menuFrames(110); // about four seconds
const SLIDE_FRAMES = menuFrames(8);
const PRESS_FRAMES = menuFrames(2);
// A question takes no click for this long after it comes up unless the pointer has moved since: the second click
// of a double click lands where the first did, which is on Yes for some of the controls that ask (the Quick load
// lamp, a box of the chart), and would answer a question nobody has read
const ASK_GUARD = Math.round(400 / MENU_MS);
const ASK_MOVED = 8; // in the panel's pixels
// A dial moves a level for each of these the wheel or a finger travels; a wheel's whole notch is one level as before
const DIAL_STEP = 40;
const WHEEL_NOTCH = 50;
const PLATE = { body: 'rgb(246,243,219)', light: 'rgb(255,255,244)', shade: 'rgb(180,176,159)', ink: 'rgb(75,74,66)', edge: 'rgb(119,117,105)' };
const DESK = { phone: false, controls: controlsLayout() };

function phoneMetrics(view) {
  const lay = phoneLayout(view.w, view.h);
  return { phone: true, controls: controlsLayout(lay), view, lay };
}
const inside = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

/** A honeycomb over `r`, each of its lines once: every cell gives its three lower sides. */
function honeycomb(r, side = 17) {
  const path = new Path2D();
  const rise = (Math.sqrt(3) / 2) * side;
  for (let col = -1; (col - 1) * 1.5 * side < r.w; col++) {
    const cx = r.x + col * 1.5 * side;
    for (let row = -1; (row - 1) * 2 * rise < r.h; row++) {
      const cy = r.y + row * 2 * rise + (col & 1 ? rise : 0);
      path.moveTo(cx + side, cy);
      path.lineTo(cx + side / 2, cy + rise);
      path.lineTo(cx - side / 2, cy + rise);
      path.lineTo(cx - side, cy);
    }
  }
  return path;
}

export class PausePanel {
  /**
   * `host`: { sizes (imgfrm stem → [w, h]), renderer, assets, lang(), langs(), game(), settings, records, log,
   * touch(), closed(), view(): the phone form's canvas { w, h, dpr } or null, do: the actions (main.js) }.
   */
  constructor(host) {
    this.host = host;
    this.state = 0; // 0 closed, 2 opening, 1 open, 3 closing: the game's panels' states
    this.y = -600;
    this.before = -600; // y a tick ago, for drawing between ticks
    this.motion = null;
    this.pages = []; // the page shown is the last
    this.note = null; // { text, left }
    this.busy = false; // an action is waiting for files
    this.turn = 0; // which action the panel waits for: one given up finds another number here when its files come
    this.press = null; // { sw or control, left, then }
    this.hover = -1; // the switch under the pointer
    this.chassis = null; // { lang, from, screen, plain }
    this.controlsArt = null; // the main page, cached for this layout and language
    this.phoneArt = null; // { key, canvas }: the phone's chassis as last put together
    this.phoneM = null; // { key, m }
    this.closeSwitch = null;
    this.flow = new FlowView({
      records: host.records,
      words: () => this.words,
      current: () => host.game()?.program?.stem || '',
      picture: (name) => {
        host.assets.want('event', name);
        return host.renderer.thumbnail(name);
      },
    });
    this.log = { key: '', entries: [], max: 0, scroll: 0 };
    this.hint = null;
  }

  get words() {
    return wordsOf(this.host.lang());
  }

  get active() {
    return this.state !== 0;
  }

  /** Open over the main menu, not over a game: on Settings or on Start's question. */
  get overMenu() {
    return this.pages[0]?.name !== 'main';
  }

  get chartOpen() {
    return this.active && this.page.name === 'flow';
  }

  paintChart(g, width, height, scale) {
    g.save();
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#070806';
    g.fillRect(0, 0, width, height);
    this.ground(g, { x: 0, y: 0, w: width, h: height });
    this.flow.resize(width, height);
    this.flow.paint(g, this.note?.text);
    g.restore();
  }

  get page() {
    return this.pages[this.pages.length - 1];
  }

  /** What the pages are laid out by now: the desktop's numbers, or the phone's for its canvas as it is. */
  get m() {
    const view = this.host.view?.();
    if (!view) return DESK;
    const key = `${view.w}x${view.h}@${view.dpr}`;
    if (this.phoneM?.key !== key) this.phoneM = { key, m: phoneMetrics(view) };
    return this.phoneM.m;
  }

  // ---- opening and closing ----

  /**
   * `root`, the page it opens on: 'main', the Pause Panel in a game; or, over the main menu, 'settings' (its fourth
   * switch) or 'begin' (Start: New game or Continue, the latter lit first where there is a save to continue).
   */
  open(instant = false, root = 'main') {
    if (this.state === 1 || this.state === 2) return;
    if (root === 'begin') {
      const last = this.host.do.latest();
      this.pages = [{ name: 'begin', control: last ? 'continue' : 'fresh', last, keyboard: true }];
    } else this.pages = root === 'settings' ? [{ name: 'settings', at: 0, keyboard: true }] : [{ name: 'main', control: 'resume', keyboard: true }];
    this.hint = null; // a new pause: the hint is looked for again
    this.note = null;
    this.busy = false;
    this.turn++;
    this.press = null;
    this.hover = -1;
    this.closeSwitch = new Switch(this.host.sizes, { x: 9, y: 75, closed: 'alb1rt1', open: 'alb1rt2', lit: 'alb1rt3', frames: [] });
    this.state = instant ? 1 : 2;
    this.motion = instant ? null : new Motion(3, 0, -600, 0, 0, SLIDE_FRAMES);
    this.y = this.before = instant ? 0 : -600;
  }

  close() {
    if (this.state === 0 || this.state === 3) return;
    if (this.busy) { // closed on an action still waiting for its files (P, the strip's button): the action is given up
      this.busy = false;
      this.turn++;
    }
    if (this.chartOpen) this.pages.length = 1;
    this.state = 3;
    // without its slide where the player asked for less motion, as it opened (main.js, openPause): the next tick
    // finds nothing left to move and closes it
    this.motion = this.host.calm?.() ? null : new Motion(4, 0, 0, 0, -600, SLIDE_FRAMES);
  }

  say(text) {
    this.note = { text, left: NOTE_FRAMES };
  }

  go(name, more = {}) {
    this.pages.push({ name, at: 0, keyboard: this.page?.keyboard ?? false, ...more });
    this.note = null;
    PAGES[name].enter?.(this);
  }

  confirm(action, run, target) {
    this.go('confirm', { action, target, control: 'no', yes: () => this.run(run, { close: true }) });
  }

  confirmJump(stem) {
    this.confirm('jump', (live) => this.host.do.jump(stem, live), NODES.find(n => n.stem === stem));
  }

  back() {
    if (this.pages.length > 1) {
      this.pages.pop();
      this.note = null;
    } else this.close();
  }

  /**
   * An action that waits for files: the panel takes no input meanwhile, then says how it went or closes. The action
   * is told how to ask whether the panel still waits for it (`live`): closed meanwhile, or closed and opened again,
   * the panel has no more to do with it, and a load or a jump among them does nothing when its files come.
   */
  async run(action, { close = false } = {}) {
    const turn = ++this.turn;
    const live = () => this.turn === turn;
    this.busy = true;
    let note = null;
    try {
      note = await action(live);
    } catch (err) {
      note = String(err.message || err);
    }
    if (!live()) return;
    this.busy = false;
    if (note) this.say(this.words.notes[note] || note);
    else if (close) this.close();
  }

  /** The language changed: what was laid out in the old one is laid out again. */
  langChanged() {
    this.note = null;
    this.chassis = null;
  }

  // ---- a frame ----

  tick(inp) {
    if (this.state === 0) return;
    this.before = this.y;
    if (this.motion && !this.motion.finished) {
      this.y = this.motion.tick()[1];
      if (!this.motion.finished) return;
    }
    if (this.state === 2) this.state = 1;
    if (this.state === 3) {
      this.state = 0;
      this.host.closed();
      return;
    }
    if (this.note && --this.note.left <= 0) this.note = null;
    const page = PAGES[this.page.name];
    const p = inp.pointer;
    if (p && (inp.moved || inp.click)) this.hover = this.controlAt(p, page);
    else if (inp.lifted) this.hover = -1; // the finger is off the screen: no switch stays lifted under where it was
    this.closeSwitch.highlighted = this.hover === CLOSE && !this.press;
    this.closeSwitch.tick();
    if (this.press) { // light the switch briefly, then run its action
      if (--this.press.left > 0) return;
      const { sw, then } = this.press;
      if (sw === CLOSE) this.closeSwitch.lit = false;
      this.press = null;
      then();
      return;
    }
    if (this.busy) return;
    if (inp.rclick || inp.esc) {
      this.back();
      return;
    }
    if (inp.click && this.hover >= 0) {
      const sw = this.hover;
      if (sw === CLOSE) this.closeSwitch.lit = true;
      const then = sw === CLOSE ? () => this.close() : () => this.back();
      this.press = { sw, left: PRESS_FRAMES, then };
      if (inp.lifted) this.hover = -1;
      return;
    }
    page.tick(this, inp);
  }

  dialAt(point) {
    if (!point || this.state !== 1 || this.busy || this.press || this.page?.name !== 'settings') return null;
    const { rows, dials } = this.m.controls.settings;
    const i = dials.findIndex(r => inside(point, r));
    if (i < 0) return null;
    const step = dialHit(dials[i], point);
    return step === null ? null : { index: rows.length + i, step, box: dials[i] };
  }

  /** Turn the cap continuously, saving only whole volume steps. */
  startDial(start) {
    const hit = this.dialAt(start);
    if (hit?.step !== 0) return null;
    const page = this.page;
    page.at = hit.index;
    this.hover = -1;
    const volume = PAGES.settings.list(this)[page.at];
    const drag = page.drag = { index: hit.index, position: volume.level };
    const turn = dialTurn(hit.box, start, volume.level);
    return (point, released) => {
      if (released) page.drag = null;
      if (!point || this.page !== page || this.state !== 1) return;
      drag.position = turn(point);
      volume.set(Math.round(drag.position));
    };
  }

  controlAt(p, page) {
    if (page === PAGES.flow) return -1;
    const { controls } = this.m;
    if (page === PAGES.settings && inside(p, controls.settings.back)) return BACK;
    return inside(p, controls.close) ? CLOSE : -1;
  }

  // ---- drawing ----

  art() {
    const lang = this.host.lang();
    const plate = this.overMenu ? menuTitle(lang) : this.words.plate;
    const albm = this.host.renderer.pic('imgfrm', 'albm01');
    if (!albm) return this.chassis;
    if (!this.chassis || this.chassis.lang !== lang || this.chassis.plate !== plate || this.chassis.from !== albm) {
      this.chassis = { lang, plate, from: albm, ...makeChassis(albm, lang, plate) };
    }
    return this.chassis;
  }

  get family() {
    return this.host.renderer.family;
  }

  /**
   * How far from its place the panel is at `between` (0 to 1) of the way from the last tick to the next: the
   * album's slide, 600 rows. On the phone it is the height of its canvas.
   */
  offset(between = 1) {
    if (this.state === 0) return 0;
    const m = this.m;
    return Math.round(((this.before + (this.y - this.before) * Math.max(0, Math.min(1, between))) * (m.phone ? m.view.h : 600)) / 600);
  }

  /** `between`: as for `offset`. `placed`: the caller has moved the panel by its offset already (render.js, `begin`). */
  paint(g, between = 1, placed = false) {
    if (this.state === 0) return;
    const page = PAGES[this.page.name];
    const m = this.m;
    const art = this.art();
    if (!art) return;
    const y = placed ? 0 : this.offset(between);
    g.save();
    if (m.phone && (this.overMenu || m.lay.w < m.view.w || m.lay.h < m.view.h)) {
      g.fillStyle = `rgba(0,0,0,${(0.72 * (1 - Math.min(1, Math.abs(y) / m.view.h))).toFixed(3)})`;
      g.fillRect(0, 0, m.view.w, m.view.h);
    }
    g.translate(0, y);
    if (m.phone) {
      const { lay, view } = m;
      const lang = this.host.lang();
      const key = `${lang}|${this.phoneM.key}`;
      if (this.phoneArt?.key !== key || this.phoneArt.from !== art.plain) {
        this.phoneArt = { key, from: art.plain, canvas: makePhoneChassis(art.plain, lay, view.dpr, lang, art.plate) };
      }
      const c = this.phoneArt.canvas;
      g.drawImage(c, 0, 0, c.width, lay.top * view.dpr, lay.x, lay.y, lay.w, lay.top);
    }
    page.paint(this, g, art);
    g.restore();
  }

  /** The close box, as the album's (`alb1rt`): its cross on the plate's cream, sunk while under the finger. */
  closeBox(g, box) {
    const s = this.closeSwitch;
    const down = s.lit || s.highlighted;
    const size = 32;
    const x = Math.round(box.x + (box.w - size) / 2);
    const y = Math.round(box.y + (box.h - size) / 2);
    g.save();
    g.fillStyle = PLATE.light;
    g.fillRect(x, y, size, size);
    g.fillStyle = PLATE.edge;
    const t = down ? 4 : 2;
    g.fillRect(x + 2, y + 3, t, size - 6); // the box is lit from the right and below, as the album's
    g.fillRect(x + 2, y + size - 3 - t, size - 6, t);
    g.fillRect(x + 2, y + 3, size - 6, 1);
    const k = down ? 2 : 0;
    g.strokeStyle = 'rgb(115,113,102)';
    g.lineWidth = 3;
    g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x + 10 + k, y + 9 - k + (down ? 2 : 0));
    g.lineTo(x + 23 + k, y + 22 - k + (down ? 2 : 0));
    g.moveTo(x + 23 + k, y + 9 - k + (down ? 2 : 0));
    g.lineTo(x + 10 + k, y + 22 - k + (down ? 2 : 0));
    g.stroke();
    g.restore();
  }

  /** The screen's ground: the honeycomb, faint, and with `marks` a mark in each corner. */
  ground(g, r, marks = true) {
    const key = `${r.x}|${r.y}|${r.w}|${r.h}`;
    if (this.comb?.key !== key) this.comb = { key, path: honeycomb(r) };
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(203,143,48,0.13)';
    g.stroke(this.comb.path);
    g.fillStyle = marks ? AMBER_DEEP : 'transparent';
    const [a, t, e] = [5, 2, 12]; // in from the corner, thick, long
    for (const [cx, sx] of [[r.x + a, 1], [r.x + r.w - a, -1]]) {
      for (const [cy, sy] of [[r.y + a, 1], [r.y + r.h - a, -1]]) {
        g.fillRect(Math.min(cx, cx + sx * e), Math.min(cy, cy + sy * t), e, t);
        g.fillRect(Math.min(cx, cx + sx * t), Math.min(cy, cy + sy * e), t, e);
      }
    }
    g.restore();
  }
}

// ---- the pages ----

const PAGES = {
  main: {
    actions(panel) {
      const w = panel.words;
      const { do: act, records } = panel.host;
      const story = isStory(panel.host.game()?.program?.stem);
      const outsideStory = !story && w.notes.title;
      return {
        resume: { act: () => panel.close() },
        back: { act: () => panel.back() },
        skip: { off: outsideStory, act: () => { act.skip(); panel.close(); } },
        save: { off: outsideStory, act: () => panel.say(w.notes[act.quickSave()]) },
        load: { off: !records.quick && w.notes.noQuick, act: () => panel.confirm('load', act.quickLoad) },
        hint: { off: outsideStory, act: () => panel.page.name === 'hint' ? panel.back() : panel.go('hint', { control: 'hint' }) },
        log: { act: () => panel.go('log') },
        chapters: { act: () => panel.go('chapters') },
        flow: { act: () => panel.go('flow') },
        settings: { act: () => panel.go('settings') },
        data: { act: () => panel.go('data', { control: 'export' }) },
        title: { off: outsideStory, act: () => panel.confirm('title', act.toTitle) },
      };
    },
    tick(panel, inp, keys = panel.m.controls.keys, actions = PAGES.main.actions) {
      const page = panel.page;
      const previous = page.control;
      const hint = page.name === 'hint';
      for (const k of inp.keys || []) {
        page.keyboard = true;
        page.control = moveControl(keys, page.control, k);
      }
      const under = inp.pointer && (inp.moved || inp.click) && (hint ? LAMPS : Object.keys(keys)).find((id) => inside(inp.pointer, keys[id]));
      if (under) {
        page.keyboard = false;
        page.control = under;
      }
      if (page.control !== previous) panel.note = null;
      if (inp.click ? !under : !inp.enter) return;
      const action = actions(panel)[page.control];
      if (action.off) panel.say(action.off);
      else panel.press = { control: page.control, left: PRESS_FRAMES, then: action.act };
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.main.actions(panel));
    },
  },

  settings: {
    list(panel) {
      const w = panel.words;
      const { settings, do: act } = panel.host;
      const game = panel.host.game();
      const lang = panel.host.lang();
      const langs = panel.host.langs();
      const cycle = (list, now, d) => list[(list.indexOf(now) + d + list.length) % list.length];
      const onOff = (on) => (on ? w.values.on : w.values.off);
      const pickOf = (key, list, names) => {
        const change = (d) => settings.set(key, cycle(list, settings.get(key), d));
        return { label: w.settings[key], value: names[settings.get(key)], change, act: () => change(1) };
      };
      const level = (key, label = w.settings[key]) => {
        const set = value => settings.set(key, Math.max(0, Math.min(VOLUME_STEPS, value)));
        const change = d => set(settings.get(key) + d);
        return { label, level: settings.get(key), set, change, act: () => settings.set(key, (settings.get(key) + 1) % (VOLUME_STEPS + 1)) };
      };
      const flip = (label, on, set) => ({ label, value: onOff(on), change: () => set(!on), act: () => set(!on) });
      const language = (d) => act.setLang(cycle(langs, lang, d));
      return [
        { label: w.settings.lang, value: LANG_NAMES[lang], change: language, act: () => language(1) },
        { label: w.settings.typing, value: w.values.typing[game.typing ? 1 : 0], change: () => act.setTyping(game.typing ? 0 : 1), act: () => act.setTyping(game.typing ? 0 : 1) },
        flip(w.settings.auto, !!settings.get('auto'), (on) => settings.set('auto', on ? 1 : 0)),
        pickOf('font', FONTS, w.values.font),
        pickOf('layout', LAYOUTS, w.values.layout),
        flip(w.settings.full, act.isFull(), () => act.fullscreen()),
        level('voice'),
        level('music'),
        level('se', panel.m.phone ? w.settings.seShort : w.settings.se),
      ];
    },
    tick(panel, inp) {
      const page = panel.page;
      if (page.drag) return;
      const { rows, dials, stacked } = panel.m.controls.settings;
      const list = PAGES.settings.list(panel);
      for (const k of inp.keys || []) {
        if (k === KEY.up) page.at = Math.max(0, page.at - 1);
        if (k === KEY.down) page.at = Math.min(list.length - 1, page.at + 1);
        if (k === KEY.left || k === KEY.right) list[page.at].change(k === KEY.left ? -1 : 1);
      }
      if (inp.enter) list[page.at].act();
      const p = inp.pointer;
      if (!p || !(inp.moved || inp.click || inp.scroll)) return;
      const i = [...rows, ...dials].findIndex(r => inside(p, r));
      if (i < 0) return;
      if (page.wheelAt !== i) page.wheel = 0; // the travel so far was over another dial
      page.wheelAt = i;
      page.at = i;
      if (i >= rows.length) {
        if (inp.scroll) {
          // a trackpad or a finger sends a few pixels every tick, a wheel a notch at a time: by the pixels, not the ticks
          const notch = Math.abs(inp.scroll) >= WHEEL_NOTCH;
          page.wheel = notch ? 0 : (page.wheel || 0) + inp.scroll;
          const steps = notch ? Math.sign(inp.scroll) : Math.trunc(page.wheel / DIAL_STEP);
          if (!notch) page.wheel -= steps * DIAL_STEP;
          if (steps) list[i].change(-steps);
        } else if (inp.click) {
          const step = dialHit(dials[i - rows.length], p);
          if (step) list[i].change(step);
        }
      } else if (inp.click) {
        const r = rows[i];
        const cx = valueCentre(r, stacked);
        const onValue = stacked ? p.y >= r.y + r.h / 2 : p.x >= 2 * cx - r.x - r.w;
        if (onValue) list[i].change(p.x < cx ? -1 : 1);
        else list[i].act();
      }
    },
    paint(panel, g, art) {
      paintSettings(panel, g, art, PAGES.settings.list(panel), panel.hover === BACK, panel.press?.sw === BACK);
    },
  },

  data: {
    actions(panel) {
      const w = panel.words;
      const { do: act } = panel.host;
      const { save, load, back } = PAGES.main.actions(panel);
      return {
        export: { label: w.data.export, help: w.data.exportHelp, act: () => { const note = act.exportFile(); if (note) panel.say(w.notes[note]); } }, // no note yet where an app writes the file
        import: { label: w.data.import, help: w.data.importHelp, act: () => panel.run(act.importFile) },
        save, load, back,
      };
    },
    tick(panel, inp) {
      PAGES.main.tick(panel, inp, panel.m.controls.data, PAGES.data.actions);
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.data.actions(panel));
    },
  },

  // Start on the main menu: New game, which the script takes as the original's Start, or Continue, the last save
  // made (the quick save or one of the eight slots) loaded as a quick load is. Its two keys are the confirm page's.
  begin: {
    keys: (panel) => ({ fresh: panel.m.controls.confirm.yes, continue: panel.m.controls.confirm.no }),
    tick(panel, inp) {
      const { page } = panel;
      const keys = PAGES.begin.keys(panel);
      const previous = page.control;
      for (const k of inp.keys || []) {
        page.control = k === KEY.up || k === KEY.left ? 'fresh' : 'continue';
        page.keyboard = true;
      }
      const under = inp.pointer && (inp.moved || inp.click) && Object.keys(keys).find(id => inside(inp.pointer, keys[id]));
      if (under) {
        page.control = under;
        page.keyboard = false;
      }
      if (page.control !== previous) panel.note = null;
      if (inp.click ? !under : !inp.enter) return;
      const { do: act } = panel.host;
      const then = page.control === 'fresh' ? () => { act.newGame(); panel.close(); }
        : page.last ? () => panel.run(act.continueGame, { close: true })
          : () => panel.say(panel.words.begin.none);
      panel.press = { control: page.control, left: PRESS_FRAMES, then };
    },
    paint: paintBegin,
  },

  confirm: {
    tick(panel, inp) {
      const { page } = panel;
      const keys = panel.m.controls.confirm;
      for (const k of inp.keys || []) {
        page.control = k === KEY.up || k === KEY.left ? 'yes' : 'no';
        page.keyboard = true;
      }
      // where the pointer was as the question came up (or is first seen), in this page's own pixels: the chart's
      // are the window's
      page.age = (page.age || 0) + 1;
      if (!page.from && inp.pointer) page.from = { ...inp.pointer };
      if (page.from && inp.pointer && Math.hypot(inp.pointer.x - page.from.x, inp.pointer.y - page.from.y) >= ASK_MOVED) page.stirred = true;
      const click = inp.click && (page.age > ASK_GUARD || !!page.stirred);
      const under = inp.pointer && (inp.moved || click) && Object.keys(keys).find(id => inside(inp.pointer, keys[id]));
      if (under) {
        page.control = under;
        page.keyboard = false;
      } else if (inp.moved && !page.keyboard) page.control = 'no';
      if (inp.click && !click) return;
      if (click ? !under : !inp.enter) return;
      const control = page.control;
      const then = () => {
        panel.back();
        if (control === 'yes') page.yes();
      };
      panel.press = { control, left: PRESS_FRAMES, then };
    },
    paint: paintConfirm,
  },

  log: {
    enter(panel) {
      panel.log.key = '';
      panel.page.control = null;
    },
    lay(panel) {
      const log = panel.log;
      const lang = panel.host.lang();
      const { body } = panel.m.controls;
      const key = `${lang}|${panel.family}|${body.w}x${body.h}`;
      if (log.key === key) return;
      // The game is paused. Reflow only on entry, a font/language change or a resize.
      const texts = panel.host.log.textsIn(lang);
      const font = panel.m.phone ? 16 : 19;
      const line = font + 6;
      const g = log.measurer ??= document.createElement('canvas').getContext('2d');
      const face = `400 ${font}px ${panel.family}`;
      g.font = face;
      const width = body.w - (panel.m.phone ? 52 : 68);
      const entries = [];
      let y = 0;
      for (const text of texts) {
        const entry = { top: y, lines: [] };
        y += 10;
        for (const row of unwrap(text, lang).split('\n')) {
          const speech = dialogue(row, lang);
          if (speech.speaker) {
            entry.lines.push({ text: speech.speaker, speaker: true, y });
            y += line;
          }
          for (const t of wrap(g, speech.text, width)) {
            entry.lines.push({ text: t, y });
            y += line;
          }
        }
        y += 10;
        entries.push(entry);
      }
      const max = Math.max(0, y - body.h);
      const fraction = log.key && log.max ? log.scroll / log.max : 1;
      Object.assign(log, { key, entries, line, face, width, max, height: y, scroll: Math.round(max * fraction) });
    },
    move(panel, by) {
      const log = panel.log;
      log.scroll = Math.max(0, Math.min(log.max, log.scroll + by));
    },
    actions(panel) {
      const { scroll, max, line } = panel.log;
      const step = panel.m.controls.body.h - line;
      const button = (id, by) => ({
        label: panel.words.log[id], off: by < 0 ? scroll <= 0 : scroll >= max,
        act: () => PAGES.log.move(panel, by),
      });
      return {
        first: button('first', -Infinity), earlier: button('earlier', -step),
        later: button('later', step), last: button('last', Infinity),
        back: { act: () => panel.back() },
      };
    },
    tick(panel, inp) {
      PAGES.log.lay(panel);
      const { body, log: keys } = panel.m.controls;
      const log = panel.log;
      const page = panel.page;
      const actions = PAGES.log.actions(panel);
      for (const k of inp.keys || []) {
        if (k === KEY.up || k === KEY.down) PAGES.log.move(panel, (k === KEY.down ? 1 : -1) * log.line * 3);
        else actions[k === KEY.right ? 'later' : 'earlier'].act();
      }
      if (inp.scroll) PAGES.log.move(panel, inp.scroll);
      const p = inp.pointer;
      const hovered = p && Object.keys(keys).find(id => inside(p, keys[id]));
      page.control = inp.lifted ? null : hovered;
      if (!inp.click) return;
      if (hovered && !actions[hovered].off) {
        panel.press = { control: hovered, left: PRESS_FRAMES, then: actions[hovered].act };
      } else if (p && log.max && inside(p, body) && p.x >= body.x + body.w - 18) {
        log.scroll = Math.round(log.max * (p.y - body.y) / body.h);
      }
    },
    paint(panel, g, art) {
      PAGES.log.lay(panel);
      paintLog(panel, g, art, PAGES.log.actions(panel));
    },
  },

  chapters: {
    enter(panel) {
      const { records, assets } = panel.host;
      const here = panel.flow.here();
      const current = here && panel.flow.chapterOf(here.node);
      const page = panel.page;
      page.control = CHAPTERS[current]?.stem ?? CHAPTERS[0].stem;
      page.current = current;
      // Show a scene the player has actually reached, falling back to the chapter card.
      page.pictures = CHAPTERS.map((chapter, index) => {
        if (!records.visited(chapter.stem)) return null;
        const scene = NODES.find(n => n.chapter === index && n.kind === 'scene' && n.picture && records.visited(n.stem));
        const picture = scene?.picture ?? chapter.card;
        assets.want('event', picture);
        return picture;
      });
    },
    actions(panel) {
      const actions = PAGES.main.actions(panel);
      const w = panel.words;
      CHAPTERS.forEach(({ stem }, i) => {
        actions[stem] = {
          off: !panel.page.pictures[i] && w.notes.noJump,
          help: w.help.chapters,
          act: () => panel.confirmJump(stem),
        };
      });
      return actions;
    },
    tick(panel, inp) {
      PAGES.main.tick(panel, inp, panel.m.controls.chapters, PAGES.chapters.actions);
    },
    paint(panel, g, art) {
      paintChapters(panel, g, art, PAGES.chapters.actions(panel));
    },
  },

  flow: {
    enter(panel) {
      panel.flow.open();
    },
    tick(panel, inp) {
      const stem = panel.flow.tick(inp);
      if (stem === 'back') return panel.back();
      if (!stem) return;
      if (!panel.host.records.visited(stem)) panel.say(panel.words.notes.noJump);
      else panel.confirmJump(stem);
    },
  },

  // Keep a long route scrollable while the same quick actions stay at hand.
  hint: {
    enter(panel) {
      // one search a pause: the game stands still while the panel is up, so the page come back to shows what was
      // found the first time, and a second search doesn't take the first one's time
      if (panel.hint) return;
      const hint = { found: null, scroll: 0, height: 0 };
      panel.hint = hint;
      // the search ends once the panel has closed (the game moves on) or has opened again on a new pause
      panel.host.do.hint(() => !panel.active || panel.hint !== hint).then((found) => { hint.found = found; }, () => { hint.found = { kind: 'none' }; });
    },
    move(panel, by) {
      const hint = panel.hint;
      hint.scroll = Math.max(0, Math.min(Math.max(0, hint.height - panel.m.controls.body.h), hint.scroll + by));
    },
    tick(panel, inp) {
      const { body } = panel.m.controls;
      for (const k of inp.keys || []) {
        const by = k === KEY.up || k === KEY.down ? 60 : body.h - 40;
        PAGES.hint.move(panel, (k === KEY.down || k === KEY.right ? 1 : -1) * by);
      }
      if (inp.scroll) PAGES.hint.move(panel, inp.scroll);
      PAGES.main.tick(panel, { ...inp, keys: [] });
    },
    paint(panel, g, art) {
      paintControls(panel, g, art, PAGES.main.actions(panel), (ctx, body) => PAGES.hint.route(panel, ctx, body));
    },
    route(panel, g, body) {
      const w = panel.words.hint;
      const lang = panel.host.lang();
      const { found } = panel.hint;
      const compact = body.w < 400 || body.h < 260;
      const size = compact ? 16 : 20;
      const line = size + 5;
      const x = body.x + 4;
      const width = body.w - 18;
      const tag = compact ? 48 : 70;
      const verb = compact ? 65 : 95;
      const stepX = x + tag + verb;
      const font = `400 ${size}px ${panel.family}`;
      g.font = font;
      const steps = found?.kind === 'steps';
      const rows = steps ? found.steps.map((step, i) => {
        const items = step.items.map((t) => t[lang] ?? t.en).join('  →  ');
        const lines = wrap(g, items, width - tag - verb);
        return { number: i + 1, action: w.verbs[step.verb] || '→', lines, h: lines.length * line + 17 };
      }) : [];
      const message = steps ? '' : !found ? w.searching : w[found.kind] || w.none;
      const lines = message ? wrap(g, message, width) : [];
      const head = compact ? 43 : 54;
      const here = panel.flow.here();
      panel.hint.height = head + rows.reduce((n, row) => n + row.h, 0) + (steps ? 38 : lines.length * line + 12);
      PAGES.hint.move(panel, 0);
      const { scroll, height } = panel.hint;
      g.save();
      g.beginPath();
      g.rect(body.x, body.y, body.w, body.h);
      g.clip();
      g.translate(0, body.y - Math.round(scroll));
      const mid = Math.floor(head / 2) - 1;
      g.strokeStyle = AMBER_DEEP;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, mid - 11.5, tag - 10, 23);
      legend(g, w.now, x + (tag - 10) / 2, mid, tag - 15, 14, AMBER, 'center');
      const count = rows.length ? String(rows.length).padStart(2, '0') : '';
      legend(g, here ? panel.flow.label(here.node) : panel.words.pages.main, x + tag, mid, width - tag - (count ? 50 : 0), size + 1);
      if (count) legend(g, '× ' + count, x + width, mid, 46, size - 2, AMBER, 'right');
      g.fillStyle = AMBER_DEEP;
      g.fillRect(x, head - 3, width, 1);
      let y = head + 6;
      const prose = (text, left, top, max) => {
        g.font = font;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = BONE;
        text.forEach((t, i) => g.fillText(t, left, top + i * line, max));
      };
      if (!steps) prose(lines, x, y + line / 2, width);
      for (const row of rows) {
        const cy = y + 15;
        const box = x + (tag - 10) / 2;
        g.fillStyle = AMBER_DEEP;
        g.fillRect(box, cy + 12, 1, row.h - 24);
        g.strokeStyle = '#d98a24';
        g.strokeRect(box - 14.5, cy - 11.5, 29, 23);
        legend(g, String(row.number).padStart(2, '0'), box, cy, 26, 16, AMBER, 'center');
        legend(g, row.action.toLocaleUpperCase(lang), x + tag, cy, verb - 8, size - 2, AMBER);
        prose(row.lines, stepX, cy, width - tag - verb);
        y += row.h;
      }
      if (steps) legend(g, '▸  ' + w.goes, x + (tag - 10) / 2 - 4, y + 11, width - tag, size - 1, GREEN);
      g.restore();
      if (height > body.h) {
        const right = body.x + body.w - 4;
        const thumb = Math.max(15, body.h * body.h / height);
        g.fillStyle = AMBER_DEEP;
        g.fillRect(right, body.y, 2, body.h);
        g.fillStyle = AMBER;
        g.fillRect(right - 1, body.y + scroll / (height - body.h) * (body.h - thumb), 4, thumb);
      }
    },
  },
};

// ---- the two tabs at the top edge ----

const STRIP_STEP = 9 * MENU_MS / FRAME_MS; // same travel time at 60 Hz
const FINGER = 44; // the page's pixels a finger's target is, at least

// The two metal switches slide down on hover, keyboard focus or a tap at the top edge.
export class Strip {
  /** `host`: { lang(), isFull(), touch(), scale(): the page's pixels to one of the strip's }. */
  constructor(host) {
    this.host = host;
    this.y = -STRIP.h;
    this.before = -STRIP.h;
    this.until = 0; // shown until this time (ms)
    this.focus = null; // 'pause' or 'full' while its button has the focus
    this.over = null;
  }

  show(ms, now = performance.now()) {
    this.until = Math.max(this.until, now + ms);
  }

  get shown() {
    return this.y > -STRIP.h + 12;
  }

  /** The tab under a point: 'pause', 'full' or null. Under a finger a tab small on the page still takes a finger's width and height. */
  hit(p) {
    if (!p || !this.shown || p.y < 0) return null;
    const least = this.host.touch?.() ? FINGER / (this.host.scale?.() || 1) : 0;
    for (const name of ['pause', 'full']) {
      const b = STRIP[name];
      const pad = Math.min(3, Math.max(0, (least - b.w) / 2));
      if (p.x >= b.x - pad && p.x < b.x + b.w + pad && p.y < this.y + Math.max(b.y + b.h + 6, least)) return name;
    }
    return null;
  }

  /** `pointer`: in the strip's pixels, or null. Anywhere along the window's top edge it brings the tabs down. */
  tick(pointer, hide, now = performance.now()) {
    this.before = this.y;
    const near = pointer && pointer.y >= 0 && pointer.y < (this.shown ? STRIP.h + 4 : 14);
    const want = !hide && (this.focus || now < this.until || near);
    this.y = Math.max(-STRIP.h, Math.min(0, this.y + (want ? STRIP_STEP : -STRIP_STEP)));
    this.over = this.hit(pointer);
  }

  paint(g, between = 1) {
    const y = Math.round(this.before + (this.y - this.before) * Math.max(0, Math.min(1, between)));
    if (y <= -STRIP.h) return;
    const lang = this.host.lang();
    const words = wordsOf(lang).strip;
    g.save();
    g.translate(0, y);
    const full = this.host.isFull();
    for (const name of ['pause', 'full']) {
      const text = name === 'pause' ? words.pause : full ? words.window : words.full;
      metalTab(g, STRIP[name], text.toLocaleUpperCase(lang), name === 'pause', full, this.over === name || this.focus === name);
    }
    g.restore();
  }
}
