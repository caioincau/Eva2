// The script runner and frame loop of test03.exe (docs/engine-spec.md, Script Runner, Control Flow, Waits).
// No browser code: the page and the headless check both drive it through `env`:
//   env.now()            milliseconds; real time in the page, frames × 37 ms headless
//   env.ready(needs)     true when every file a line names is loaded; else starts loading them
//   env.script(stem)     a parsed script (server/script-parser.mjs), once loaded
//   env.report(kind, s)  errors, missing files and commands the port doesn't do yet
//   env.audio            what is heard (optional)
//   env.measure(text)    an item's width in pixels at the choice font
//   env.random()         0 ≤ n < 1
import { evaluate, splitAssignment } from './expr.js';
import { Variables } from './vars.js';
import { TextWindow } from './text-window.js';
import { Timer } from './timer.js';
import { Sound, CHANNEL } from './sound.js';
import { SelectBox } from './select.js';
import { CommandBar, StartPanel } from './panels.js';
import { Stage } from './stage.js';
import { EXE_COMMANDS, MERGED_SCRIPT, NAME_ARGS } from './commands.js';

export const FRAME_MS = 37;
export const STALL = 'stall';
const WORD = 1;
const STRING = 2;
const EXPRESSION = 3;
const MAX_LINES = 20000; // a guard: lines run back to back until one waits

export class Game {
  /**
   * @param lang     'en' or 'ru'
   * @param catalog  { pictures: { event, FACE, imgfrm: { stem: [w, h] } }, sounds: { stem: ms } }
   * @param env      see above
   * @param settings { typing: MOJIOKURI_MODE (1 types out, 0 shows at once) }
   */
  constructor({ lang, catalog, env, settings = {} }) {
    this.lang = lang;
    this.catalog = catalog;
    this.env = env;
    this.typing = settings.typing ?? 1;
    this.vars = new Variables((s) => this.error(s));
    this.text = new TextWindow(lang);
    this.timer = new Timer(() => env.now());
    this.sound = new Sound(env, catalog.sounds);
    this.select = new SelectBox((t) => env.measure?.(t) ?? t.length * 16);
    this.bar = new CommandBar(catalog.pictures.imgfrm);
    this.startPanel = new StartPanel(catalog.pictures.imgfrm);
    this.stage = new Stage(catalog.pictures.event, env); // the background, the anime layers and the portraits
    this.wait = { state: 0, text: false, click: false, sound: false, timer: false };
    this.lineDue = false;
    this.inFrames = false;
    this.frames = 0;
    this.stalls = 0; // ticks spent waiting for a line's files
    this.ended = false;
    this.program = null;
    this.pc = 0;
    this.stack = [];
    this.skipTarget = null;
    this.selectResult = -1; // the interpreter's +4
    this.lastSavepoint = null;
    this.unhandled = new Map(); // command word → uses, for words the port doesn't do yet
    this.handlers = new Map();
    this.registerCore();
    this.registerStage();
    this.registerStubs();
  }

  // ---- reporting ----

  error(message) {
    const where = this.current ? `${this.current.stem}:${this.current.ins.line}` : '';
    this.env.report('error', `${where} ${message}`.trim());
  }

  // ---- the program: a script with tsystem merged in (load, 0x417400) ----

  /** Switches to script `stem` (load): cuts the variables, declares the script's, clears the stack and on.skip. */
  load(stem) {
    const main = this.env.script(stem);
    const merged = this.env.script(MERGED_SCRIPT);
    if (!main || !merged) {
      this.error(`script ${stem} isn't loaded`);
      this.ended = true;
      return;
    }
    const ins = [];
    const labels = {};
    const parts = main.stem === merged.stem ? [main] : [main, merged];
    for (const part of parts) {
      const base = ins.length;
      for (const x of part.instructions) ins.push({ ins: x, base, stem: part.stem });
      for (const [name, k] of Object.entries(part.labels)) if (!(name in labels)) labels[name] = base + k;
    }
    this.program = { stem: main.stem, ins, labels };
    this.vars.cut();
    for (const part of parts) for (const d of part.decls) this.vars.declare(d.text);
    this.stack = [];
    this.skipTarget = null;
    this.vars.setIfPresent('flagSYSPANSTART', 0);
    this.pc = 0;
    this.jumped = true;
  }

  start(stem) {
    this.load(stem);
  }

  labelIndex(name) {
    const k = this.program.labels[String(name).toLowerCase()];
    if (k === undefined) this.error(`no label ${name}`);
    return k;
  }

  goto(name) {
    const k = this.labelIndex(name);
    if (k === undefined) return;
    this.pc = k;
    this.jumped = true;
  }

  call(name) {
    const k = this.labelIndex(name);
    if (k === undefined) return;
    this.stack.push(this.pc + 1);
    this.pc = k;
    this.jumped = true;
  }

  // ---- arguments ----

  operand = (name) => this.vars.operand(name);

  eval(text) {
    return evaluate(text, this.operand, (s) => this.error(s));
  }

  /** Argument k (from 1) read as a number: an expression; a missing one reads 0 (0x421000). */
  num(e, k) {
    const a = e.ins.args[k - 1];
    return a ? this.eval(a.text) : 0;
  }

  /** Argument k read as text with variable substitution (0x421330): a bare word naming a text variable is its value. */
  str(e, k) {
    const a = e.ins.args[k - 1];
    if (!a) return '';
    if (a.type === WORD) {
      const v = this.vars.get(a.text);
      if (v && v.kind === 'string') return v.value;
    }
    return a.text;
  }

  /** Argument k as written (0x420fd0). */
  tok(e, k) {
    return e.ins.args[k - 1]?.text ?? '';
  }

  /** The files a line names, as the engine reads them now, for env.ready. */
  needs(e) {
    const { ins } = e;
    if (ins.op !== 'command') return [];
    const out = [];
    if (ins.word === 'load') out.push({ kind: 'script', name: this.str(e, 1) }, { kind: 'script', name: MERGED_SCRIPT });
    for (const spec of NAME_ARGS[ins.word] || []) {
      if (spec.from === 'label' || spec.from === 'script') continue;
      const last = spec.rest ? ins.args.length : spec.arg;
      for (let k = spec.arg; k <= last; k++) {
        if (!ins.args[k - 1] || ins.args[k - 1].type === EXPRESSION) continue;
        const name = spec.read === 'string' ? this.str(e, k) : this.tok(e, k);
        if (!name) continue;
        out.push({ kind: spec.from, name });
        if (spec.mask) out.push({ kind: spec.from, name: name + spec.mask });
      }
    }
    return out;
  }

  // ---- the top loop (0x4170f0) and the line step (0x41aca0) ----

  /**
   * One tick of 37 ms. The top loop runs frames while the wait state isn't 0, then one line, so after any wait
   * exactly one line runs before the state is looked at again.
   */
  tick(input = {}) {
    if (this.ended) return;
    if (this.inFrames) {
      if (!this.frame(input)) return;
      this.inFrames = false;
      this.lineDue = true;
    }
    for (let n = 0; n < MAX_LINES; n++) {
      if (this.ended) return;
      if (!this.lineDue && this.wait.state !== 0) {
        this.inFrames = true;
        return;
      }
      if (this.step() === STALL) return;
      this.lineDue = false;
    }
    this.error(`${MAX_LINES} lines ran without a wait`);
    this.ended = true;
  }

  /** Runs the line at pc, unless a file it names isn't loaded yet. */
  step() {
    const e = this.program?.ins[this.pc];
    if (!e) {
      this.error('ran past the end of the script');
      this.ended = true;
      return null;
    }
    if (!this.env.ready(this.needs(e))) {
      this.stalls++;
      return STALL;
    }
    this.current = e;
    this.jumped = false;
    this.exec(e);
    if (!this.jumped) this.pc++;
    return null;
  }

  exec(e) {
    const { ins } = e;
    switch (ins.op) {
      case 'end':
        this.ended = true;
        return;
      case 'assign':
        this.assign(ins.expr);
        return;
      case 'labelcall':
        this.call(ins.word);
        return;
      default: {
        const h = this.handlers.get(ins.word);
        if (h) h(e);
        else this.unhandledCommand(ins.word);
      }
    }
  }

  unhandledCommand(word) {
    if (!EXE_COMMANDS.has(word)) {
      this.error(`unknown command ${word}`);
      return;
    }
    const n = this.unhandled.get(word) || 0;
    this.unhandled.set(word, n + 1);
    if (!n) this.env.report('unhandled', word);
  }

  /** An assignment line (0x41d490), or text into a text variable (0x41f880). */
  assign(text) {
    const parts = splitAssignment(text);
    if (!parts) {
      this.error(`the assignment has no left side: ${text}`);
      return;
    }
    if (text.includes('"')) {
      const m = /"([^"]*)"?/.exec(parts.value);
      this.vars.setString(parts.target, m ? m[1] : '');
      return;
    }
    this.vars.setNumber(parts.target, this.eval(parts.value));
  }

  // ---- waits ----

  setWait(kind, state = 1) {
    this.wait = { state, text: false, click: false, sound: false, timer: false };
    if (kind) this.wait[kind] = true;
  }

  clearWait(state = 0) {
    this.wait = { state, text: false, click: false, sound: false, timer: false };
  }

  /** Whether a panel is open, which keeps a skip from cutting a wait short (0x406360, 0x408ad0, 0x409c80, 0x40b0f0). */
  panelOpen() {
    return this.bar.state !== 0 || this.startPanel.state !== 0;
  }

  /** The panels that hold waits, in the order the frame loop asks them: album, bar, start, system. */
  holdingPanel() {
    if (this.bar.holds()) return this.bar;
    if (this.startPanel.holds()) return this.startPanel;
    return null;
  }

  /**
   * One frame (0x405330): a text cell, the objects' ticks, the drawing, then the wait checks in the frame loop's
   * order. Returns true when the wait has ended.
   */
  frame(input) {
    this.frames++;
    if (this.text.flashing) this.text.reveal(-1);
    else this.text.reveal(1);
    this.text.tick();
    this.select.tick(input);
    this.bar.tick(input);
    this.startPanel.tick(input);
    this.stage.tick();
    this.env.draw?.(this);
    return this.checkWait(input);
  }

  checkWait(input) {
    const w = this.wait;
    const go = !!(input.click || input.enter);
    // 1. skip: right click or Esc
    if (input.rclick || input.esc) {
      if (input.esc && this.skipTarget) {
        const target = this.skipTarget;
        this.skipTarget = null;
        this.clearWait();
        this.goto(target);
        return true;
      }
      if (this.select.state !== 0) {
        if (this.select.cancellable) {
          this.vars.setNumber('select.number', 0);
          this.selectResult = -1;
          this.select.close();
          this.clearWait(1); // as a pick: the state stays at 1 (0x405548–0x40558d)
          return true;
        }
      } else if (!this.panelOpen()) {
        if (w.timer) this.timer.finish();
        else if (w.sound) {
          this.sound.stop(CHANNEL.voice);
          this.endSoundWait();
          return true;
        } else if (w.text) this.text.reveal(-1);
        else if (w.click) {
          this.endClickWait();
          return true;
        }
      }
    }
    // 2. text: nothing else until the text is out, then a click wait with the NEXT marker
    if (w.text) {
      if (!this.text.done) return false;
      w.text = false;
      w.click = true;
      this.text.marker = true;
    }
    // 3. sound: until the voice has stopped counting as playing
    if (w.sound) {
      if (this.sound.playing(CHANNEL.voice)) return false;
      this.endSoundWait();
      return true;
    }
    // 4. the choice box, then the panels that hold waits
    if (this.select.state !== 0) {
      if (go && this.select.highlight >= 0) {
        const n = this.select.highlight + 1;
        this.vars.setNumber('select.number', n);
        this.selectResult = n;
        this.select.close();
        this.clearWait(1); // the select commands set the state to 1 (0x404bc0) and the pick leaves it (0x405ace)
        return true;
      }
      return false;
    }
    const panel = this.holdingPanel();
    if (panel) {
      if (panel.input(input)) {
        this.panelPicked(panel);
        this.clearWait(1); // a pick leaves the wait state at 1
        return true;
      }
      return false;
    }
    // 5. timer
    if (w.timer) {
      if (!this.timer.reached()) return false;
      w.timer = false; // the state stays 1: one line, then one more frame
      return true;
    }
    // 6. click
    if (w.click) {
      if (!go) return false;
      this.endClickWait();
      return true;
    }
    // 7. a frame count
    w.state--;
    return w.state <= 0;
  }

  endClickWait() {
    this.clearWait();
    this.text.marker = false;
  }

  /** A sound wait ends, leaving the state at 1; a voice queued by `voice name` starts (0x419500). */
  endSoundWait() {
    this.wait.sound = false;
    if (this.sound.queuedVoice) {
      this.sound.play(CHANNEL.voice, this.sound.queuedVoice, false);
      this.sound.queuedVoice = null;
    }
  }

  panelPicked(panel) {
    if (panel === this.bar) this.vars.setIfPresent('command.number', this.bar.number);
    if (panel === this.startPanel) this.vars.setIfPresent('startpanel.number', this.startPanel.number);
  }

  // ---- commands ----

  on(words, fn) {
    for (const w of [].concat(words)) this.handlers.set(w, fn);
  }

  registerCore() {
    const on = this.on.bind(this);
    // control flow
    on(['goto', 'jump'], (e) => this.goto(this.tok(e, 1)));
    on('call', (e) => this.call(this.tok(e, 1)));
    on('return', () => {
      if (!this.stack.length) {
        this.error('return with an empty call stack');
        return;
      }
      this.pc = this.stack.pop();
      this.jumped = true;
    });
    on('if', (e) => {
      const a = e.ins.args[0];
      let cond = 1;
      if (a?.type === EXPRESSION) cond = this.eval(a.text);
      else if (a?.text === 'false') cond = 0;
      if (!cond) this.jumpTarget(e);
    });
    on('loop', (e) => {
      const a = e.ins.args[0];
      const cond = a?.type === EXPRESSION ? this.eval(a.text) : 1;
      if (cond) this.jumpTarget(e);
    });
    on(['on.goto', 'on.call'], (e) => {
      const n = this.num(e, 1);
      const label = e.ins.args[n];
      if (n < 1 || !label) return;
      if (e.ins.word === 'on.goto') this.goto(label.text);
      else this.call(label.text);
    });
    on(['select.goto', 'select.call'], (e) => {
      const label = e.ins.args[this.selectResult - 1];
      if (this.selectResult < 1 || !label) return;
      if (e.ins.word === 'select.goto') this.goto(label.text);
      else this.call(label.text);
    });
    on('load', (e) => this.load(this.str(e, 1)));
    on(['end', 'stop'], () => { this.ended = true; });
    on('random', (e) => {
      const n = Math.max(1, this.num(e, 1));
      this.vars.setNumber('rand', Math.floor((this.env.random?.() ?? Math.random()) * 0x8000) % n);
    });
    on('on.skip', (e) => { this.skipTarget = this.str(e, 1); });
    on('off.skip', () => { this.skipTarget = null; });
    on('savepoint', () => {
      this.lastSavepoint = { stem: this.program.stem, pc: this.pc, depth: this.stack.length, levels: this.sound.levels() };
    });
    // waits
    on('wait', (e) => {
      const n = this.num(e, 1);
      if (n > 0) this.setWait(null, n);
    });
    on('userwait', () => this.setWait('click'));
    on('timer.wait', (e) => { this.timer.wait(this.num(e, 1)); this.setWait('timer'); });
    on('timer.delta', (e) => { this.timer.delta(this.num(e, 1)); this.setWait('timer'); });
    on('timer.abs', (e) => { this.timer.abs(this.num(e, 1)); this.setWait('timer'); });
    on('timer.start', () => this.timer.start());
    on('timer.end', () => this.timer.end());
    // text
    on('text.open', () => this.text.open());
    on('text.close', () => this.text.close());
    on('text.locate', (e) => this.text.locate(this.num(e, 1), this.num(e, 2)));
    on('text.wait', () => this.setWait('text'));
    on('text.flash', () => this.text.reveal(-1));
    on('text.clear', () => { this.text.add('@c'); this.text.reveal(-1); });
    on('text.flash.on', () => { this.text.flashing = true; });
    on('text.flash.off', () => { this.text.flashing = false; });
    on('text.hidden.sw', (e) => { this.text.hidden = this.num(e, 1) !== 0; });
    on('print', (e) => {
      let s = '';
      for (const a of e.ins.args) {
        if (a.type === STRING) s += a.text;
        else if (a.type === EXPRESSION) s += `${this.eval(a.text)} `;
        else {
          const v = this.vars.get(a.text);
          if (!v || v.kind === 'array') {
            this.error(`undefined variable used: ${a.text}`);
            s += '0';
          } else s += String(v.value);
        }
      }
      this.text.add(s);
      if (!this.typing) this.text.reveal(-1);
    });
    // choices
    on(['select', 'select.ic'], (e) => {
      const items = e.ins.args.map((_, k) => this.str(e, k + 1));
      this.select.open(items, e.ins.word === 'select.ic');
      this.setWait(null, 1);
    });
    on('select.locate', (e) => { this.select.x = this.num(e, 1); this.select.y = this.num(e, 2); });
    // the command bar and the start panel
    on('command.open', () => { this.bar.open(); this.vars.setIfPresent('savepoint.flag', 0); });
    on('command.select', () => { this.bar.awaiting = true; this.setWait(null, 1); });
    on('command.close', () => {
      this.bar.close();
      this.vars.setIfPresent('savepoint.flag', 0);
      if (this.bar.number === 11) this.call('TSYSTEM');
      else if (this.bar.number === 12) this.call('TSYSTEM_END');
    });
    on('startpanel.open', () => this.startPanel.open());
    on('startpanel.select', () => { this.startPanel.awaiting = true; this.setWait(null, 1); });
    on('startpanel.close', () => this.startPanel.close());
    // sound
    const channels = { voice: CHANNEL.voice, se: CHANNEL.se, se2: CHANNEL.se2, music: CHANNEL.music };
    for (const [x, n] of Object.entries(channels)) {
      if (x !== 'voice') on(x, (e) => {
        if (x === 'music') this.sound.musicName = this.tok(e, 1);
        this.sound.play(n, this.tok(e, 1), this.num(e, 2) !== 0);
      });
      on(`${x}.volume`, (e) => this.sound.volume(n, this.num(e, 1)));
      on(`${x}.pan`, (e) => this.sound.pan(n, this.num(e, 1)));
      on(`${x}.default`, () => this.sound.reset(n));
      on(`${x}.fadein`, () => this.sound.fadeIn(n));
      on(`${x}.fadeout`, () => this.sound.fadeOut(n));
      on(`${x}.stop`, () => this.sound.stop(n));
    }
    on('voice.play', (e) => {
      this.sound.play(CHANNEL.voice, this.tok(e, 1), false);
      this.wait.sound = false;
    });
    on('voice', (e) => {
      this.sound.queuedVoice = this.tok(e, 1);
      this.setWait('sound');
    });
    on('voice.wait', () => this.setWait('sound'));
    on('music.continue', (e) => {
      const name = this.tok(e, 1);
      if (name.toLowerCase() === this.sound.musicName.toLowerCase()) return;
      this.sound.musicName = name;
      this.sound.play(CHANNEL.music, name, this.num(e, 2) !== 0);
    });
    on('sound.play', (e) => this.sound.play(this.num(e, 1), this.tok(e, 2), this.num(e, 3) !== 0, true));
    on('sound.stop', (e) => this.sound.stop(this.num(e, 1)));
    on('sound.stopall', () => this.sound.stopAll());
    on('sound.volume', (e) => this.sound.volume(this.num(e, 1), this.num(e, 2)));
    on('sound.pan', (e) => this.sound.pan(this.num(e, 1), this.num(e, 2)));
    on('sound.effect', (e) => this.sound.effect(this.num(e, 1), this.num(e, 2)));
    on('sound.default', (e) => {
      if (e.ins.args.length) this.sound.reset(this.num(e, 1));
      else for (let n = 1; n <= 4; n++) { this.sound.reset(n); this.sound.stop(n); }
    });
  }

  /** anime.*, bmp.* and face.*: the picture area (stage.js). */
  registerStage() {
    const on = this.on.bind(this);
    const st = this.stage;
    const nums = (e) => e.ins.args.map((_, k) => this.num(e, k + 1));
    on(['anime.c', 'anime.current'], (e) => { st.currentIndex = Math.max(0, Math.min(29, this.num(e, 1))); });
    on('anime.init', () => st.init());
    on('anime.DeleteAll', () => st.deleteAll());
    on('anime.CurrentBmpDelete', () => { st.current.clearPictures(); st.current.reset(); });
    on('anime.load', (e) => st.load(this.str(e, 1)));
    on('anime.LoadAndMask', (e) => st.loadAndMask(this.str(e, 1), this.str(e, 2)));
    on('anime.lm', (e) => { const n = this.str(e, 1); st.loadAndMask(n, `${n}m`); });
    on('anime.mirror', (e) => st.mirror(this.num(e, 1), this.num(e, 2)));
    on('anime.locate', (e) => { st.current.x = this.num(e, 1); st.current.y = this.num(e, 2); });
    on('anime.SetHikariMonoMode', (e) => {
      const [mode, a, b, c] = [1, 2, 3, 4].map((k) => this.num(e, k));
      st.current.light = { mode, a, b, c };
    });
    on(['anime.SetScroll02', 'anime.SetPictureScroll02'], (e) => st.scroll('a', ...[1, 2, 3, 4, 5, 6, 7].map((k) => this.num(e, k))));
    on(['anime.SetScroll03', 'anime.SetPictureScroll03'], (e) => st.scroll('b', ...[1, 2, 3, 4, 5, 6, 7].map((k) => this.num(e, k))));
    on(['anime.SetScroll', 'anime.SetPictureScroll'], (e) => st.scrollEdge(...[1, 2, 3, 4].map((k) => this.num(e, k))));
    on('anime.SetScroll02Loc01Dir01Rad40960', (e) => st.circle('a', this.num(e, 1), this.num(e, 2)));
    on('anime.SetScroll03Loc01Dir01Rad40960', (e) => st.circle('b', this.num(e, 1), this.num(e, 2)));
    on('anime.SetScrollEnd', (e) => nums(e).forEach((n) => st.scrollEnd(n)));
    on('anime.SetJoGeDo', (e) => st.joGeDo(...[1, 2, 3, 4].map((k) => this.num(e, k))));
    on('anime.CopyScroll', (e) => st.copyScroll(this.num(e, 1), this.num(e, 2)));
    on('anime.CopyJoGeDo', (e) => st.copyJoGeDo(this.num(e, 1), this.num(e, 2)));
    on('anime.SetShow', (e) => nums(e).forEach((n) => st.layer(n).vis.set(false)));
    on('anime.SetHidden', (e) => nums(e).forEach((n) => st.layer(n).vis.set(true)));
    on('anime.SetShowAll', () => st.setAll(false));
    on('anime.SetHiddenAll', () => st.setAll(true));
    on('anime.DrawEnable', () => st.manager.set(false));
    on('anime.DrawDisable', () => st.manager.set(true));
    on('anime.viewport', (e) => st.viewport(...[1, 2, 3, 4].map((k) => this.num(e, k))));
    on('anime.CurrentScreenViewPort', (e) => {
      const [x1, y1, x2, y2] = [1, 2, 3, 4].map((k) => this.num(e, k));
      st.current.clip = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
      st.current.clipOn = true;
    });
    on('anime.CurrentViewPort', (e) => {
      const [x1, y1, x2, y2] = [1, 2, 3, 4].map((k) => this.num(e, k));
      st.current.crop = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
    });
    on('anime.SetTimeCount', (e) => st.setTimeCount(nums(e)));
    on('anime.SetTimeTable', (e) => st.setTimeTable(...[1, 2, 3, 4, 5, 6].map((k) => this.num(e, k))));
    on('bmp.load', (e) => st.bmpLoad(this.str(e, 1), this.num(e, 2)));
    on('bmp.overlap', (e) => st.bmpOverlap(this.str(e, 1), this.num(e, 2)));
    on('bmp.flash', () => st.bmpFlash());
    on('face.open', (e) => st.faceOpen(this.num(e, 1), this.tok(e, 2), this.num(e, 3)));
    on('face.load', (e) => st.faceLoad(this.num(e, 1), this.tok(e, 2)));
    on('face.close', (e) => st.faceClose(this.num(e, 1)));
    on('face.close.all', () => [1, 2, 3, 4, 5].forEach((n) => st.faceClose(n)));
  }

  /**
   * The parts the first slice leaves out answer as a player who backs out at once would: the system panel picks
   * its close box (syspanel.command 5), and the album is cancelled. Each says so on screen, once per opening.
   */
  registerStubs() {
    const on = this.on.bind(this);
    const stub = (word, note, fn = () => {}) => on(word, (e) => {
      this.stubbed.set(word, (this.stubbed.get(word) || 0) + 1);
      if (note) this.env.report('notice', note);
      fn(e);
    });
    this.stubbed = new Map();
    stub('systempanel.open', 'The save and load panel is not in this build yet.', () => this.vars.setIfPresent('flagSYSTEMPANEL', 1));
    stub('systempanel.select', null, () => {
      this.vars.setIfPresent('syspanel.command', 5);
      this.vars.setIfPresent('syspanel.number', 0);
    });
    stub('systempanel.close', null, () => this.vars.setIfPresent('flagSYSTEMPANEL', 0));
    stub(['systempanel.show', 'systempanel.hold'], null);
    stub(['saveload.save', 'saveload.load', 'saveload.delete'], 'Saving and loading are not in this build yet.');
    stub('album.open', 'The album is not in this build yet.', () => this.vars.setIfPresent('cancel', 0));
    stub('album.select', null, () => this.vars.setIfPresent('cancel', 1));
    stub(['album.prefile', 'album.close', 'album.disable', 'album.recover', 'album.set', 'album.DebugAllShow'], null);
  }

  /** An `if` that is false or a `loop` that is true goes to its target, in the part of the program it is in. */
  jumpTarget(e) {
    if (e.ins.target < 0) {
      this.error(`${e.ins.word} with no line to go to`);
      return;
    }
    this.pc = e.base + e.ins.target;
    this.jumped = true;
  }
}
