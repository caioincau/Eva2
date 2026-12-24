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
import { CommandBar, StartPanel, SystemPanel } from './panels.js';
import { Saves, wellFormed } from './saves.js';
import { Album } from './album.js';
import { Stage } from './stage.js';
import { EXE_COMMANDS, MERGED_SCRIPT, NAME_ARGS } from './commands.js';

export { FRAME_MS } from './timing.js';
/** The languages shown: the English scripts run in each, a line carrying the others' text (server/line-map.mjs). */
export const LANGS = ['en', 'ru', 'ja', 'es', 'pt'];
const OTHER_LANGS = LANGS.filter((l) => l !== 'en');
export const STALL = 'stall';
export const PAUSE = 'pause'; // env.beforeLine held the line back
const WORD = 1;
const STRING = 2;
// printsAhead: the lines it looks past for the next print, and how many lines it looks through
const PASSED_AHEAD = /^(timer\.wait|text\.wait|text\.flash|wait|voice\.|se2?(\.|$)|anime\.|face\.|music|sound\.|bmp\.)/;
const AHEAD_MOST = 60;
const EXPRESSION = 3;
const MAX_LINES = 20000; // a guard: lines run back to back until one waits

export class Game {
  /**
   * @param lang     'en', 'ru', 'ja', 'es' or 'pt', the language shown; setLang changes it mid-scene. The English scripts
   *                 run in each: a line whose Russian differs carries the Russian copy's version
   *                 (server/line-map.mjs), and a text line its Japanese, from the PS2 edition (server/japanese.mjs),
   *                 its Spanish (server/spanish.mjs) and its Portuguese (server/portuguese.mjs)
   * @param catalog  { pictures: { event, FACE, imgfrm: { stem: [w, h] } }, sounds: { stem: ms } }
   * @param env      see above
   * @param settings { typing: MOJIOKURI_MODE (1 types out, 0 shows at once) }; the text knob changes it and calls
   *                 env.settingsChanged?.({ typing }) to keep it. { extras: true } turns on the port's checkpoints
   *                 (see Checkpoints, below), which the page's quick save and jumps use; off, the game keeps none
   */
  constructor({ lang, catalog, env, settings = {} }) {
    this.lang = lang;
    this.catalog = catalog;
    this.env = env;
    this.typing = settings.typing ?? 1;
    this.extras = !!settings.extras;
    this.checkpoint = null; // the port's: the last consistent place, as a record (Checkpoints, below)
    this.clicks = 0; // the port's: click waits ended so far, however they ended (the page's auto-advance tells lines apart by it)
    this.onPrint = null; // the port's: (texts by language) for each print, for the page's log
    this.vars = new Variables((s) => this.error(s));
    this.text = new TextWindow(lang);
    this.timer = new Timer(() => env.now());
    this.sound = new Sound(env, catalog.sounds);
    // The browser clocks menus independently. Headless replays use the original single clock.
    this.separateMenus = !!settings.separateMenus;
    // The port's: a track for the main menu, which in the game is silent (`start` plays none). Empty, as every run
    // without a player has it, the menu is as silent as the game's.
    this.menuMusic = settings.menuMusic || '';
    this.select = new SelectBox((t) => env.measure?.(t) ?? t.length * 16, this.separateMenus);
    this.bar = new CommandBar(catalog.pictures.imgfrm, this.separateMenus);
    this.startPanel = env.startPanel ?? new StartPanel(catalog.pictures.imgfrm, this.separateMenus);
    this.systemPanel = new SystemPanel(catalog.pictures.imgfrm, this.separateMenus);
    this.systemPanel.onKnob = (k, on) => {
      if (k === 0) this.sound.mute(!on); // sound out: every channel, for this session (0x432e90)
      else this.setTyping(on ? 1 : 0);
    };
    this.saves = new Saves(env.storage);
    // the page may bring an album of its own make (`env.album`, given what Album's constructor takes): the same
    // album, drawn and hit its own way
    const albumArgs = [catalog.pictures.imgfrm, env.storage, (name) => env.ready([{ kind: 'event', name }]), this.separateMenus];
    this.album = env.album ? env.album(...albumArgs) : new Album(...albumArgs);
    this.stage = new Stage(catalog.pictures.event, env); // the background, the anime layers and the portraits
    this.wait = { state: 0, text: false, click: false, sound: false, timer: false };
    this.lineDue = false;
    this.inFrames = false;
    this.frames = 0;
    this.stalls = 0; // ticks spent waiting for a line's files
    this.ended = false;
    this.over = false; // ended by its script's own `end`, not by a fault
    this.program = null;
    this.pc = 0;
    this.stack = [];
    this.skipTarget = null;
    this.selectResult = -1; // the interpreter's +4
    this.lastSavepoint = null;
    this.programs = new Map(); // stem → the script with tsystem merged in, built once
    this.strings = new Map(); // a text variable's value in each language, where they differ: name → { en, ru, ja }
    this.quiet = false; // working out the language not shown: its errors aren't reported
    this.unhandled = new Map(); // command word → uses, for words the port doesn't do yet
    this.handlers = new Map();
    this.registerCore();
    this.registerStage();
  }

  // ---- reporting ----

  error(message) {
    if (this.quiet) return;
    const where = this.current ? `${this.current.stem}:${this.current.ins.line}` : '';
    this.env.report('error', `${where} ${message}`.trim());
  }

  // ---- the program: a script with tsystem merged in (load, 0x417400) ----

  /** Switches to script `stem` (load): cuts the variables, declares the script's, clears the stack and on.skip. */
  load(stem) {
    const program = this.programOf(stem);
    if (!program) {
      this.error(`script ${stem} isn't loaded`);
      this.ended = true;
      return;
    }
    this.program = program;
    this.vars.cut();
    this.strings.clear();
    for (const part of program.parts) for (const d of part.decls) this.vars.declare(d.text);
    this.stack = [];
    this.skipTarget = null;
    this.vars.setIfPresent('flagSYSPANSTART', 0);
    this.pc = 0;
    this.jumped = true;
  }

  /** The script with tsystem merged in after it (labels: the first wins), or null if either isn't loaded. */
  programOf(stem) {
    const main = this.env.script(stem);
    const merged = this.env.script(MERGED_SCRIPT);
    if (!main || !merged) return null;
    const known = this.programs.get(main.stem);
    if (known && known.parts[0] === main) return known;
    const ins = [];
    const labels = {};
    const parts = main.stem === merged.stem ? [main] : [main, merged];
    for (const part of parts) {
      const base = ins.length;
      const lines = part.lines || {};
      part.instructions.forEach((x, k) => {
        const e = { ins: x, base, stem: part.stem };
        for (const l of OTHER_LANGS) e[l] = lines[l]?.[k] || null;
        ins.push(e);
      });
      for (const [name, k] of Object.entries(part.labels)) if (!(name in labels)) labels[name] = base + k;
    }
    const program = { stem: main.stem, ins, labels, parts };
    this.programs.set(main.stem, program);
    return program;
  }

  start(stem) {
    this.load(stem);
    if (this.extras && !this.ended) this.mark(true);
  }

  // ---- fork state: what decides where the script goes, for the route explorer ----

  /** The script, the line, the call stack, every variable, the skip target and the last choice number. */
  forkState() {
    const vars = [];
    for (const v of this.vars.map.values()) vars.push({ ...v, value: Array.isArray(v.value) ? v.value.slice() : v.value });
    return {
      stem: this.program.stem,
      pc: this.pc,
      stack: this.stack.slice(),
      vars,
      skipTarget: this.skipTarget,
      selectResult: this.selectResult,
      lastSavepoint: this.lastSavepoint,
      musicName: this.sound.musicName,
    };
  }

  /**
   * Puts a fork state back, to run on from its line. Nothing on screen is restored: the stage, the text window
   * and the sound only show and play, and no line reads them. A panel that a pick line waits on is opened at once.
   */
  restoreFork(s) {
    this.program = this.programOf(s.stem);
    this.pc = s.pc;
    this.stack = s.stack.slice();
    this.vars.map = new Map(s.vars.map((v) => [v.name.toLowerCase(), { ...v, value: Array.isArray(v.value) ? v.value.slice() : v.value }]));
    this.skipTarget = s.skipTarget;
    this.selectResult = s.selectResult;
    this.lastSavepoint = s.lastSavepoint;
    this.sound.musicName = s.musicName;
    this.ended = false;
    this.over = false;
    this.inFrames = false;
    this.lineDue = false;
    this.clearWait();
    this.select.state = 0;
    for (const panel of [this.bar, this.startPanel, this.systemPanel, this.album]) panel.shut();
    const word = this.program.ins[this.pc]?.ins.word;
    if (word === 'command.select') this.bar.openNow();
    if (word === 'startpanel.select') this.startPanel.openNow();
    if (word === 'systempanel.select') this.systemPanel.openNow(this.saves.used);
    if (word === 'album.select') this.album.openNow();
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

  /** A line's arguments in `lang`: that language's where they differ (server/line-map.mjs), else the English. */
  argsOf(e, lang = this.lang) {
    return (lang !== 'en' && e[lang]?.args) || e.ins.args;
  }

  /** Argument k (from 1) read as a number: an expression; a missing one reads 0 (0x421000). */
  num(e, k) {
    const a = this.argsOf(e)[k - 1];
    return a ? this.eval(a.text) : 0;
  }

  /** Argument k read as text with variable substitution (0x421330): a bare word naming a text variable is its value. */
  str(e, k, lang = this.lang) {
    const a = this.argsOf(e, lang)[k - 1];
    if (!a) return '';
    if (a.type === WORD) {
      const v = this.vars.get(a.text);
      if (v && v.kind === 'string') return this.stringIn(a.text, lang);
    }
    return a.text;
  }

  /** A text variable's value in `lang`: the other language's, when it was set by a line whose text differs. */
  stringIn(name, lang = this.lang) {
    const v = this.vars.get(name);
    const both = this.strings.get(name.toLowerCase());
    return both && v && v.value === both[this.lang] ? both[lang] : v?.value;
  }

  /** Works `fn` out in `lang`, the language not shown, without reporting its errors twice. */
  inOther(lang, fn) {
    if (lang === this.lang) return fn();
    this.quiet = true;
    try {
      return fn();
    } finally {
      this.quiet = false;
    }
  }

  // ---- language ----

  /**
   * Shows another language from this frame on (the port's L key): the text window lays out what it holds again in
   * that language, as far through as it had typed; an open choice gives its items in it; text variables set from
   * a line take that language's value. Lines go on running from where they are.
   */
  setLang(lang) {
    if (lang === this.lang) return;
    const old = this.lang;
    for (const [name, both] of this.strings) {
      const v = this.vars.get(name);
      if (v && v.kind === 'string' && v.value === both[old]) this.vars.setString(name, both[lang]);
    }
    this.lang = lang;
    this.text.relayout(lang);
    if (this.select.state !== 0 && this.select.texts) this.select.relayout(this.select.texts[lang]);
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
    if (ins.word === 'saveload.load') {
      const rec = this.saves.read(this.num(e, 1));
      if (rec) out.push({ kind: 'script', name: rec.stem }, { kind: 'script', name: MERGED_SCRIPT });
      if (rec?.music) out.push({ kind: 'sound', name: rec.music });
    }
    for (const spec of NAME_ARGS[ins.word] || []) {
      if (spec.from === 'label' || spec.from === 'script' || spec.later) continue;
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
      const r = this.step();
      if (r === STALL || r === PAUSE) return;
      this.lineDue = false;
    }
    this.error(`${MAX_LINES} lines ran without a wait`);
    this.ended = true;
  }

  /**
   * The text the script is about to add to the window as it stands: the prints ahead of pc, as far as one that
   * clears the window (`@c`), or any line but a wait, a sound or a picture, which could lead elsewhere. A line is
   * often printed in parts with a pause between them (`print`, `timer.wait`, `print`); the port's wide layout
   * places a line by all it will hold (render.js), so it must know the parts to come.
   */
  printsAhead() {
    const ins = this.program?.ins;
    if (!ins) return '';
    let text = '';
    for (let k = this.pc; k < ins.length && k < this.pc + AHEAD_MOST; k++) {
      const e = ins[k];
      if (e.ins.word === 'print') {
        const args = this.argsOf(e);
        if (!args.every((a) => a.type === STRING)) break;
        const part = args.map((a) => a.text).join('');
        const clear = part.indexOf('@c');
        text += clear < 0 ? part : part.slice(0, clear);
        if (clear >= 0) break;
      } else if (e.ins.op !== 'command' || !PASSED_AHEAD.test(e.ins.word)) break;
    }
    return text;
  }

  /** Runs the line at pc, unless a file it names isn't loaded yet. */
  step() {
    const e = this.program?.ins[this.pc];
    if (!e) {
      this.error('ran past the end of the script');
      this.ended = true;
      return null;
    }
    if (this.env.beforeLine && this.env.beforeLine(e, this) === false) return PAUSE;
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
        this.over = true;
        return;
      case 'assign':
        this.assign(ins.expr, e);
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

  /** An assignment line (0x41d490), or text into a text variable (0x41f880), in both languages. */
  assign(text, e = null) {
    const parts = splitAssignment(text);
    if (!parts) {
      this.error(`the assignment has no left side: ${text}`);
      return;
    }
    if (text.includes('"')) {
      const value = (t) => {
        const m = /"([^"]*)"?/.exec(splitAssignment(t)?.value ?? '');
        return m ? m[1] : '';
      };
      const both = { en: value(text) };
      for (const l of OTHER_LANGS) both[l] = e?.[l]?.expr ? value(e[l].expr) : both.en;
      this.vars.setString(parts.target, both[this.lang]);
      if (OTHER_LANGS.some((l) => both[l] !== both.en)) this.strings.set(parts.target.toLowerCase(), both);
      else this.strings.delete(parts.target.toLowerCase());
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
    if (this.wait?.click) this.clicks++; // a click wait ended, by a click, a skip, a jump or a load
    this.wait = { state, text: false, click: false, sound: false, timer: false };
  }

  /** Whether a panel is open, which keeps a skip from cutting a wait short (0x406360, 0x408ad0, 0x409c80, 0x40b0f0). */
  panelOpen() {
    return this.album.holds() || this.bar.state !== 0 || this.startPanel.state !== 0 || this.systemPanel.holds();
  }

  /** The panels that hold waits, in the order the frame loop asks them: album, bar, start, system. */
  holdingPanel() {
    if (this.album.holds()) return this.album;
    if (this.bar.holds()) return this.bar;
    if (this.startPanel.holds()) return this.startPanel;
    if (this.systemPanel.holds()) return this.systemPanel;
    return null;
  }

  /** Text and voice waits take priority over menus, just as in checkWait. */
  menuWaiting() {
    return this.inFrames && !this.wait.text && !this.wait.sound && (this.select.state !== 0 || this.panelOpen());
  }

  tickMenus(input) {
    this.select.tick(input);
    this.bar.tick(input);
    this.startPanel.tick(input);
    this.systemPanel.tick(input);
    this.album.tick();
  }

  /** A browser menu tick may finish a pick. Only the next story tick can run the following line. */
  menuFrame(input = {}) {
    if (!this.inFrames || this.ended) return;
    this.tickMenus(input);
    if (this.menuWaiting() && this.checkWait(input)) {
      this.inFrames = false;
      this.lineDue = true;
    }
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
    if (!this.separateMenus) this.tickMenus(input);
    this.stage.tick();
    this.env.draw?.(this);
    if (this.separateMenus && this.menuWaiting()) return false;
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
        if (this.select.cancellable && this.select.chosen < 0) { // not once an item is picked and its marks blink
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
      const box = this.select;
      if (box.chosen < 0 && box.blink > 0 && go && box.highlight >= 0) box.choose(); // the port's: held while its marks blink
      if (box.chosen >= 0 ? box.chosenDue : go && box.highlight >= 0) {
        const n = (box.chosen >= 0 ? box.chosen : box.highlight) + 1;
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
    if (panel === this.album) { // 0x405c60, 0x405bb0, 0x405c90
      const p = this.album.pick;
      if (p.number !== undefined) this.vars.setIfPresent('album.number', p.number);
      if (p.s1 !== undefined) {
        this.vars.setString('s1', p.s1);
        this.vars.setString('s2', p.s2);
      }
      this.vars.setIfPresent('cancel', p.cancel);
    }
    if (panel === this.systemPanel) { // 0x40b380, then the frame loop holds the panel (0x40bb00(1))
      const [command, number] = this.systemPanel.command;
      this.vars.setIfPresent('syspanel.command', command);
      this.vars.setIfPresent('syspanel.number', number);
      this.vars.setIfPresent('syspanel.sound', this.systemPanel.knobs[0] ? 1 : 0);
      this.vars.setIfPresent('syspanel.text', this.systemPanel.knobs[1] ? 1 : 0);
      this.systemPanel.hold(true);
    }
  }

  /** The text knob: MOJIOKURI_MODE, written back at once (the original saves the ini on every pick and close). */
  setTyping(typing) {
    if (this.typing === typing) return;
    this.typing = typing;
    this.env.settingsChanged?.({ typing });
  }

  // ---- saves (docs/engine-spec.md, Saves) ----

  /** A saved place in `program`'s own part: the same index if the line there is unchanged, else the line found. */
  placeIn(program, at) {
    const same = (e) => e && e.stem === program.stem && e.ins.line === at.line && (e.ins.word || e.ins.op) === at.word;
    if (same(program.ins[at.pc])) return at.pc;
    const k = program.ins.findIndex(same);
    return k >= 0 ? k : null;
  }

  /** saveload.save n: the last savepoint's place and levels, the music's name, and every variable now. */
  save(n) {
    const sp = this.lastSavepoint;
    if (!sp) {
      this.error('saveload.save with no savepoint run yet');
      return false;
    }
    return this.saves.write(n, this.recordOf(sp, this.sound.musicName));
  }

  refreshSlots() {
    this.saves.rescan();
    this.systemPanel.refresh(this.saves.used);
  }

  /** A save's record: the place `sp` with the call stack cut to its depth, and every variable as it is now. */
  recordOf(sp, music) {
    const program = this.programOf(sp.stem);
    const at = (pc) => ({ pc, line: program.ins[pc]?.ins.line, word: program.ins[pc]?.ins.word || program.ins[pc]?.ins.op });
    return {
      lang: this.lang,
      stem: sp.stem,
      at: at(sp.pc),
      stack: this.stack.slice(0, sp.depth).map(at),
      music,
      levels: sp.levels,
      vars: this.vars.snapshot(),
      strings: [...this.strings].map(([name, both]) => [name, { ...both }]), // text variables in each language, where a line set them so
    };
  }

  // ---- checkpoints: the port's, kept only with settings.extras ----
  //
  // The original saves from the command bar alone, where what is saved (the last savepoint's place, the variables as
  // they are) loads back into the same scene. The port's quick save and its chapter and flowchart jumps work from
  // anywhere, so the game notes a record at each place a load can start from with nothing done twice: a script's
  // first line (`entry`: every script begins a scene), each savepoint, and each command bar as it waits for a pick,
  // which is the original's own save. A record made mid-scene is the last of these, not the line the scene is at.

  /** Notes the checkpoint: this script's first line (`entry`), or the last savepoint with the variables as they are. */
  mark(entry) {
    const sp = entry ? { stem: this.program.stem, pc: 0, depth: 0, levels: this.sound.levels() } : this.lastSavepoint;
    if (!sp || sp.stem !== this.program.stem) return;
    // the music only if it is still playing: the original restarts the last one named even after it has stopped
    this.checkpoint = { ...this.recordOf(sp, this.sound.musicOn ? this.sound.musicName : ''), entry };
    if (entry) this.env.entered?.(this.program.stem, this.checkpoint);
  }

  /**
   * Everything shown and heard put back as at start-up, and no wait pending: the screen black, no window, portrait,
   * panel or sound. A load made by the scripts needs none of this (`tsystem` fades to black first); one made from
   * outside them does.
   */
  resetPresentation() {
    this.stage.reset();
    const t = this.text;
    Object.assign(t, { state: 0, closing: 0, hidden: false, flashing: false, marker: false, pending: [], history: [], nextAt: [80, 440] });
    t.clear();
    this.select.state = 0;
    for (const panel of [this.bar, this.startPanel, this.systemPanel, this.album]) panel.shut();
    this.sound.silence();
    this.timer.end();
    this.timer.stopped = 0;
    this.timer.target = 0;
    this.clearWait();
    this.lineDue = false;
    this.inFrames = false;
    this.skipTarget = null;
    this.selectResult = -1;
  }

  /** Whether a record still fits its script, which must be loaded. */
  fits(rec) {
    if (!wellFormed(rec)) return false;
    const program = this.programOf(rec.stem);
    return !!program && this.placeIn(program, rec.at) !== null && !rec.stack.some((x) => this.placeIn(program, x) === null);
  }

  /**
   * A record loaded from outside the scripts (the port's quick load and jumps): the screen cleared, then the record
   * put back as saveload.load does it, and the script going on from the line after its savepoint, or from its first
   * line for an entry record. False, with nothing changed, if the record doesn't fit its script any more.
   */
  resume(rec) {
    if (!this.fits(rec)) return false;
    this.resetPresentation();
    this.applyRecord(rec);
    if (!rec.entry) this.pc++; // past the savepoint, as the runner steps past it after saveload.load
    this.ended = false;
    this.over = false;
    this.checkpoint = rec;
    return true;
  }

  /**
   * The port's: the main menu's music (`menuMusic`), looped and faded in at the level the scenes play it at. Not
   * begun again while it plays, as when Load's panel is closed and the menu opens where it stood. `again`: its
   * file has only now come in, and the play before it was not heard.
   */
  playMenuMusic(again = false) {
    const name = this.menuMusic;
    if (!name || this.startPanel.state === 0) return;
    const on = this.sound.musicOn && this.sound.musicName.toLowerCase() === name.toLowerCase();
    if (on !== again) return;
    this.sound.reset(CHANNEL.music);
    this.sound.volume(CHANNEL.music, 400);
    this.sound.fadeIn(CHANNEL.music);
    this.sound.musicName = name;
    this.sound.play(CHANNEL.music, name, true);
  }

  /** Back to the title as a fresh start of the game finds it: the screen cleared, every variable at its start value. */
  toTitle() {
    this.resetPresentation();
    for (let n = 1; n <= 4; n++) this.sound.reset(n);
    this.sound.musicName = '';
    this.vars = new Variables((s) => this.error(s));
    this.strings.clear();
    this.lastSavepoint = null;
    this.load('start');
    this.ended = false;
    this.over = false;
    if (this.extras) this.mark(true);
  }

  /**
   * A save that can't be loaded, found only at saveload.load: by then `tsystem` has closed the panel, faded the
   * sound out and gone to black, and its loop would ask to load the same slot again for ever. The port goes back
   * to its last checkpoint (the scene's last savepoint or first line; the title at the title), as a load of it
   * would. Without checkpoints the panel comes back, so the script's loop waits for another pick.
   */
  afterMisfit() {
    const back = this.checkpoint;
    if (back && this.fits(back)) {
      this.resetPresentation();
      this.applyRecord(back);
      if (!back.entry) this.jumped = false; // the runner steps past the savepoint; an entry runs from its first line
      return;
    }
    this.saves.rescan();
    this.systemPanel.start(this.saves.used, !this.sound.muted, this.typing);
    this.vars.setIfPresent('flagSYSTEMPANEL', 1);
  }

  /**
   * saveload.load n (0x41af30): the saved script loaded as `load` does it, the variables set by name, the levels
   * and the music restored, savepoint.flag set, and the script going on from the line after the savepoint.
   * A slot can disappear after the confirmation, when tsystem has already closed the panel.
   */
  loadSave(n, fromPanel = false) {
    const rec = this.saves.read(n);
    if (!rec) {
      if (fromPanel) {
        this.refreshSlots();
        this.error(`save ${n} is no longer available`);
        this.afterMisfit();
      }
      return;
    }
    if (!this.fits(rec)) {
      this.error(`save ${n} doesn't fit script ${rec.stem} any more`);
      this.afterMisfit();
      return;
    }
    this.applyRecord(rec);
    this.jumped = false; // the runner steps past the savepoint (0x41aca0)
    if (this.extras) this.checkpoint = { ...rec, entry: false };
  }

  /** A record that fits put back: the script, the variables, the stack, the levels and the music. */
  applyRecord(rec) {
    const program = this.programOf(rec.stem);
    const pc = this.placeIn(program, rec.at);
    const stack = rec.stack.map((x) => this.placeIn(program, x));
    this.load(rec.stem);
    this.vars.restore(rec.vars);
    // text variables saved in another language take this one's value; a save from before Japanese, Spanish or
    // Portuguese was added has none for it, and shows the English
    this.strings = new Map(rec.strings || []);
    for (const [name, both] of this.strings) {
      for (const l of LANGS) both[l] ??= both.en;
      const v = this.vars.get(name);
      if (v && v.kind === 'string' && v.value === both[rec.lang]) this.vars.setString(name, both[this.lang]);
    }
    this.stack = stack;
    rec.levels.forEach(([volume, pan], i) => {
      this.sound.volume(i + 1, volume);
      this.sound.pan(i + 1, pan);
    });
    this.sound.effect(CHANNEL.music, 4); // the fade cleared unless fading in, then the music at once, looped
    this.sound.musicName = rec.music || '';
    if (rec.music) this.sound.play(CHANNEL.music, rec.music, true);
    // The port's: a save that names no music is silent. Its load has just cleared the fade, and a fade-out still
    // under way (`tsystem` fades the music out and waits on black, a wait a right click cuts short) would play on
    // at full: the scene's music, or the main menu's, into a scene that has none.
    else this.sound.stop(CHANNEL.music);
    if (!rec.entry) this.vars.setIfPresent('savepoint.flag', 1);
    this.vars.setIfPresent('flagSYSPANSTART', 0);
    this.vars.setIfPresent('flagSYSTEMPANEL', 0);
    this.lastSavepoint = rec.entry ? null : { stem: rec.stem, pc, depth: stack.length, levels: rec.levels };
    this.pc = pc;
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
    const returnFromCall = () => {
      if (!this.stack.length) {
        this.error('return with an empty call stack');
        return;
      }
      this.pc = this.stack.pop();
      this.jumped = true;
    };
    on('return', returnFromCall);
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
    on('load', (e) => {
      this.load(this.str(e, 1));
      if (this.extras && !this.ended) this.mark(true);
    });
    on(['end', 'stop'], () => { this.ended = true; this.over = true; }); // `over`: ended by its script, not by a fault
    on('random', (e) => {
      const n = Math.max(1, this.num(e, 1));
      this.vars.setNumber('rand', Math.floor((this.env.random?.() ?? Math.random()) * 0x8000) % n);
    });
    on('on.skip', (e) => { this.skipTarget = this.str(e, 1); });
    on('off.skip', () => { this.skipTarget = null; });
    on('savepoint', () => {
      this.lastSavepoint = { stem: this.program.stem, pc: this.pc, depth: this.stack.length, levels: this.sound.levels() };
      if (this.extras) this.mark(false);
    });
    // waits
    on('wait', (e) => {
      const n = this.num(e, 1);
      if (n > 0) this.setWait(null, n);
    });
    on('userwait', () => this.setWait('click'));
    on('timer.wait', (e) => {
      if (this.lang !== 'en' && e[this.lang]?.skip) return; // a wait the Russian copy doesn't have (t2103)
      this.timer.wait(this.num(e, 1));
      this.setWait('timer');
    });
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
    on('text.clear', () => {
      this.text.add('@c');
      this.text.remember(Object.fromEntries(LANGS.map((l) => [l, '@c'])));
      this.text.reveal(-1);
    });
    on('text.flash.on', () => { this.text.flashing = true; });
    on('text.flash.off', () => { this.text.flashing = false; });
    on('text.hidden.sw', (e) => { this.text.hidden = this.num(e, 1) !== 0; });
    on('print', (e) => {
      const textIn = (lang) => this.inOther(lang, () => {
        let s = '';
        for (const a of this.argsOf(e, lang)) {
          if (a.type === STRING) s += a.text;
          else if (a.type === EXPRESSION) s += `${this.eval(a.text)} `;
          else if (a.text.includes('[')) s += String(this.vars.operand(a.text)); // an element (0x41cd10 → 0x41cca0)
          else {
            const v = this.vars.get(a.text);
            if (!v || v.kind === 'array') {
              this.error(`undefined variable used: ${a.text}`);
              s += '0';
            } else s += String(v.kind === 'string' ? this.stringIn(a.text, lang) : v.value);
          }
        }
        return s;
      });
      const shown = textIn(this.lang);
      const both = { [this.lang]: shown };
      for (const lang of LANGS) if (!(lang in both)) both[lang] = OTHER_LANGS.some((l) => e[l]) || this.strings.size ? textIn(lang) : shown;
      this.text.add(shown);
      this.text.remember(both);
      this.onPrint?.(both);
      if (!this.typing) this.text.reveal(-1);
    });
    // choices
    on(['select', 'select.ic'], (e) => {
      const itemsIn = (lang) => this.inOther(lang, () => this.argsOf(e, lang).map((_, k) => this.str(e, k + 1, lang)));
      const texts = Object.fromEntries(LANGS.map((l) => [l, itemsIn(l)]));
      this.select.texts = texts;
      this.select.open(texts[this.lang], e.ins.word === 'select.ic');
      this.setWait(null, 1);
    });
    on('select.locate', (e) => this.select.locate(this.num(e, 1), this.num(e, 2)));
    // the command bar and the start panel
    on('command.open', () => { this.bar.open(); this.vars.setIfPresent('savepoint.flag', 0); });
    on('command.select', () => {
      this.setWait(null, 1); // only the wait: the open bar takes the pick (0x419162)
      if (this.extras) this.mark(false); // where the original saves from
    });
    on('command.close', () => {
      this.bar.close();
      this.vars.setIfPresent('savepoint.flag', 0);
      if (this.bar.number === 11) this.call('TSYSTEM');
      else if (this.bar.number === 12) this.call('TSYSTEM_END');
    });
    on('startpanel.open', () => {
      this.startPanel.open();
      this.playMenuMusic();
    });
    on('startpanel.select', () => this.setWait(null, 1)); // the same (0x4191d3)
    on('startpanel.close', () => {
      this.startPanel.close();
      // the menu's music goes with the menu, but for Load: its panel stands beside the menu, and `tsystem` fades
      // the music itself when a save is taken
      if (this.menuMusic && this.sound.musicOn && this.startPanel.number !== 2) {
        this.sound.fadeOut(CHANNEL.music);
        this.sound.musicName = '';
      }
    });
    // the system panel (0x4191f0) and saves (0x41a110)
    const sys = this.systemPanel;
    on('systempanel.open', () => {
      this.saves.rescan();
      sys.start(this.saves.used, !this.sound.muted, this.typing);
      sys.hold(true);
      this.vars.setIfPresent('flagSYSTEMPANEL', 1);
    });
    on('systempanel.select', () => {
      sys.hold(false, this.saves.used);
      this.setWait(null, 1);
    });
    on('systempanel.close', () => {
      sys.close();
      this.vars.setIfPresent('flagSYSTEMPANEL', 0);
    });
    on('systempanel.show', () => sys.refresh(this.saves.used));
    on('systempanel.hold', () => {});
    // Both tsystem routines print a success message next. On failure go straight back to the panel.
    const updateSlot = (e, action) => {
      const n = this.num(e, 1);
      if (action(n)) return;
      this.error(`couldn't update save slot ${n}`);
      returnFromCall();
    };
    on('saveload.save', (e) => updateSlot(e, (n) => this.save(n)));
    on('saveload.load', (e) => this.loadSave(this.num(e, 1), true));
    on('saveload.delete', (e) => updateSlot(e, (n) => this.saves.remove(n)));
    // the album (0x418f30)
    const album = this.album;
    on('album.prefile', (e) => album.prefile(this.num(e, 1), e.ins.args.slice(1).map((_, k) => this.str(e, k + 2))));
    on('album.open', () => {
      album.start();
      this.vars.setIfPresent('cancel', 0);
    });
    on('album.select', () => {
      album.awaiting = true;
      this.setWait(null, 1);
    });
    on('album.disable', () => { // hidden, and the screen black under what the entry's scene draws (0x40fe60)
      album.disabled = true;
      this.stage.bg.name = null;
      this.stage.bg.fade = null;
    });
    on('album.recover', () => album.recover());
    on('album.close', () => album.close());
    on('album.set', (e) => {
      const n = this.num(e, 1);
      if (this.num(e, 2)) album.unlocked.add(n);
      else album.unlocked.delete(n);
    });
    on('album.DebugAllShow', () => album.unlockAll());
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
    // these five also unlock the album entry the picture is (0x407ec0)
    on('anime.load', (e) => { this.album.seen(this.str(e, 1)); st.load(this.str(e, 1)); });
    on('anime.LoadAndMask', (e) => { this.album.seen(this.str(e, 1)); st.loadAndMask(this.str(e, 1), this.str(e, 2)); });
    on('anime.lm', (e) => { const n = this.str(e, 1); this.album.seen(n); st.loadAndMask(n, `${n}m`); });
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
    on('bmp.load', (e) => { this.album.seen(this.str(e, 1)); st.bmpLoad(this.str(e, 1), this.num(e, 2)); });
    on('bmp.overlap', (e) => { this.album.seen(this.str(e, 1)); st.bmpOverlap(this.str(e, 1), this.num(e, 2)); });
    on('bmp.flash', () => st.bmpFlash());
    on('face.open', (e) => st.faceOpen(this.num(e, 1), this.tok(e, 2), this.num(e, 3)));
    on('face.load', (e) => st.faceLoad(this.num(e, 1), this.tok(e, 2)));
    on('face.close', (e) => st.faceClose(this.num(e, 1)));
    on('face.close.all', () => [1, 2, 3, 4, 5].forEach((n) => st.faceClose(n)));

    // event2.* (0x417da0) and event3.* (0x417fe0): the photo windows (event-window.js)
    const [ev2, ev3] = [st.events[2], st.events[3]];
    const names = (e) => e.ins.args.map((_, k) => this.str(e, k + 1)).filter(Boolean);
    const loadInto = (w, list) => (list.length >= 2 && !w.framed ? w.loadPair(list[0], list[1]) : list.length && w.load(list[0]));
    for (const [n, w] of [[2, ev2], [3, ev3]]) {
      on(`event${n}.locate`, (e) => w.locate(this.num(e, 1), this.num(e, 2)));
      on(`event${n}.open`, (e) => {
        loadInto(w, names(e));
        w.open();
      });
      on(`event${n}.close`, () => w.close());
      on(`event${n}.load`, (e) => loadInto(w, names(e)));
    }
    on('event2.scroll', (e) => ev2.scroll(this.num(e, 1), this.num(e, 2), this.num(e, 3)));
    on('event2.whitein', () => ev2.colourFade(0xffffff, true));
    on('event2.fadein', () => ev2.colourFade(0, true));
    on('event2.whiteout', () => ev2.colourFade(0xffffff, false));
    on('event2.fadeout', () => ev2.colourFade(0, false));
    on('event3.loadOverLap', (e) => ev3.overlap(this.str(e, 1)));
    on('event3.shindo', (e) => ev3.shindo(this.num(e, 1), this.num(e, 2), this.num(e, 3)));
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
