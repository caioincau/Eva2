// The flowchart page of the Pause Panel: the story's scripts as a chart running down the panel's screen
// (flow-data.js, made from the scripts' `load` lines), the scenes played lit, the one the game is in marked, and
// the picture of the scene under the highlight beside it. A pick on a scene played goes back to its first line, with
// the variables as they were when the game last entered it (records.js).
import { KEY } from './core/panels.js';
import { NODES, EDGES, CHAPTERS } from './flow-data.js';
import { SCREEN } from './panel-art.js';

// the Pause Panel's colours (pause-panel.js): amber for the scenes played, a dimmer one for those not yet
const AMBER = 'rgb(255,156,26)';
const DIM = 'rgb(176,112,34)'; // 5.4:1 on the screen's ground
const LINE = 'rgb(104,62,10)';
const RED = 'rgb(255,78,48)';
const RED_DIM = 'rgb(150,54,36)';
const BONE = 'rgb(241,236,217)';
const INK = 'rgb(12,9,3)';
const byStem = new Map(NODES.map((n) => [n.stem, n]));
const ROWS = Math.max(...NODES.map((n) => n.row)) + 1;
const LANES = Math.max(...NODES.map((n) => n.lane)) + 1;

// Where the chart's parts go: `view` the window on the chart, `node` a scene's box and the lanes' and rows' pitch,
// `side` the highlighted scene's picture and `text` the three lines about it, `reach` how far past a box a pick
// still counts. On the desktop's panel:
const DESK = {
  view: { x: SCREEN.x + 8, y: SCREEN.y + 46, w: 520, h: SCREEN.h - 78 },
  node: { w: 112, h: 22, lane: 130, row: 34, left: 10, top: 8, font: 14 },
  side: { x: SCREEN.x + 536, y: SCREEN.y + 50, w: 160, h: 87 },
  text: { x: SCREEN.x + 536, y: SCREEN.y + 50 + 87 + 10, w: 160, step: 22 },
  reach: 4,
};

/**
 * The same for the phone's panel, on its `screen` (layout.js): boxes a finger can hit, the lanes as wide as the
 * screen lets them be, and the picture beside the chart where there is room, else in a strip under it.
 */
export function phoneFlow(screen) {
  const beside = screen.w >= 520;
  const view = beside
    ? { x: screen.x + 4, y: screen.y + 6, w: screen.w - 176, h: screen.h - 12 }
    : { x: screen.x + 4, y: screen.y + 6, w: screen.w - 12, h: screen.h - 12 - 66 };
  const lane = Math.min(130, Math.floor((view.w - 22) / LANES));
  const node = { w: lane - 8, h: 34, lane, row: 48, left: 16, top: 10, font: lane < 96 ? 13 : 14 };
  const side = beside ? { x: screen.x + screen.w - 164, y: screen.y + 10, w: 154, h: 83 } : { x: screen.x + 8, y: screen.y + screen.h - 60, w: 96, h: 52 };
  const text = beside ? { x: side.x, y: side.y + side.h + 10, w: side.w, step: 22 } : { x: side.x + side.w + 10, y: side.y, w: screen.w - side.w - 30, step: 18 };
  const rule = beside ? null : { x: screen.x + 8, y: side.y - 8, w: screen.w - 16 };
  return { view, node, side, text, rule, reach: 7 };
}

export class FlowView {
  /** `host`: { records, words(), current(): the stem the game is in, picture(name): a thumbnail canvas or null }. */
  constructor(host) {
    this.host = host;
    this.scroll = 0;
    this.at = 0; // the highlighted node's index in NODES
    this.keyboard = false;
    this.blink = 0;
    this.geo = DESK;
  }

  /** Lays the chart out for a phone's screen (`geo` from phoneFlow), or with nothing for the desktop's panel. */
  use(geo) {
    geo ||= DESK;
    if (geo === this.geo) return;
    this.geo = geo;
    this.show(this.at, true);
  }

  x(n) {
    return this.geo.view.x + this.geo.node.left + n.lane * this.geo.node.lane;
  }

  y(n) {
    return this.geo.node.top + n.row * this.geo.node.row;
  }

  get height() {
    return ROWS * this.geo.node.row + this.geo.node.top * 2;
  }

  /** Opens at the scene the game is in. */
  open() {
    const k = NODES.findIndex((n) => n.stem === this.host.current());
    this.at = k >= 0 ? k : 0;
    this.keyboard = true;
    this.show(this.at, true);
  }

  /** Scrolls so that node `k` is in view; `centre` puts it mid-screen. */
  show(k, centre = false) {
    const { view: VIEW, node: NODE } = this.geo;
    const y = this.y(NODES[k]);
    if (centre) this.scroll = y - VIEW.h / 2;
    else if (y < this.scroll + NODE.row) this.scroll = y - NODE.row;
    else if (y + NODE.h > this.scroll + VIEW.h - NODE.row) this.scroll = y + NODE.h - VIEW.h + NODE.row;
    this.clamp();
  }

  clamp() {
    this.scroll = Math.max(0, Math.min(this.height - this.geo.view.h, this.scroll));
  }

  /** The chapter a scene is in: a game over has none of its own and takes that of the scenes before it. */
  chapterOf(n) {
    if (n.chapter >= 0) return n.chapter;
    const near = NODES.filter((m) => m.chapter >= 0 && m.row <= n.row).pop();
    return near ? near.chapter : 0;
  }

  /** The chapter of the highlighted scene, for the panel's digits. */
  get chapter() {
    return this.chapterOf(NODES[this.at]);
  }

  /** The scene the game is in, and its chapter's name; null where the game is in none of the chart's. */
  here() {
    const node = byStem.get(this.host.current());
    return node ? { node, chapter: this.host.words().flow.chapter[this.chapterOf(node)] } : null;
  }

  /** The chapter before or after: to its card. */
  turn(d) {
    const want = Math.max(0, Math.min(CHAPTERS.length - 1, this.chapter + d));
    const k = NODES.findIndex((n) => n.stem === CHAPTERS[want].stem);
    if (k < 0) return;
    this.at = k;
    this.keyboard = true;
    this.scroll = this.y(NODES[k]) - this.geo.node.row;
    this.clamp();
  }

  under(p) {
    const { view: VIEW, node: NODE, reach } = this.geo;
    if (!p || p.x < VIEW.x || p.x >= VIEW.x + VIEW.w || p.y < VIEW.y || p.y >= VIEW.y + VIEW.h) return -1;
    const y = p.y - VIEW.y + this.scroll;
    return NODES.findIndex((n) => p.x >= this.x(n) && p.x < this.x(n) + NODE.w && y >= this.y(n) - reach && y < this.y(n) + NODE.h + reach);
  }

  /** One frame of input. Returns the stem picked, or null. */
  tick(input) {
    this.blink++;
    if (input.scroll) {
      this.scroll += input.scroll;
      this.clamp();
    }
    for (const k of input.keys || []) {
      if (k === KEY.left) this.turn(-1);
      else if (k === KEY.right) this.turn(1);
      else {
        const n = NODES[this.at];
        const d = k === KEY.down ? 1 : -1;
        // the nearest scene on the next row that has one, keeping to the lane where it can
        let best = -1;
        for (let r = n.row + d; r >= 0 && r < ROWS && best < 0; r += d) {
          const row = NODES.map((m, i) => [m, i]).filter(([m]) => m.row === r);
          if (row.length) best = row.reduce((a, b) => (Math.abs(a[0].lane - n.lane) <= Math.abs(b[0].lane - n.lane) ? a : b))[1];
        }
        if (best >= 0) this.at = best;
        this.keyboard = true;
        this.show(this.at);
      }
    }
    const under = this.under(input.pointer);
    if (under >= 0 && (input.moved || input.click)) {
      this.at = under;
      this.keyboard = false;
    }
    if ((input.click && under >= 0) || input.enter) return NODES[this.at].stem;
    return null;
  }

  label(n, words) {
    if (n.kind === 'card') return words.flow.chapter[n.chapter];
    if (n.kind === 'over') return words.flow.over;
    if (n.kind === 'end') return `${words.flow.end} ${n.stem === 't8103' ? 1 : 2}`;
    return n.stem.slice(1).toUpperCase();
  }

  paint(g, family) {
    const { records } = this.host;
    const words = this.host.words();
    const here = this.host.current();
    const { view: VIEW, node: NODE, side: SIDE, text: TEXT } = this.geo;
    const HEIGHT = this.height;
    const nodeX = (n) => this.x(n);
    const nodeY = (n) => this.y(n);
    g.save();
    g.beginPath();
    g.rect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    g.clip();
    g.translate(0, VIEW.y - Math.round(this.scroll));
    g.lineWidth = 2;
    for (const [from, to] of EDGES) {
      const a = byStem.get(from);
      const b = byStem.get(to);
      if (!a || !b || b.row <= a.row || b.row - a.row > 6) continue; // a game over far from this scene is drawn by its first
      const x1 = nodeX(a) + NODE.w / 2;
      const x2 = nodeX(b) + NODE.w / 2;
      const y1 = nodeY(a) + NODE.h;
      const y2 = nodeY(b);
      const turnAt = b.kind === 'over' ? y1 + 5 : y2 - 7;
      g.strokeStyle = b.kind === 'over' ? RED_DIM : records.visited(from) && records.visited(to) ? DIM : LINE;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x1, turnAt);
      g.lineTo(x2, turnAt);
      g.lineTo(x2, y2);
      g.stroke();
    }
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    NODES.forEach((n, k) => {
      const x = nodeX(n);
      const y = nodeY(n);
      if (y + NODE.h < this.scroll - 4 || y > this.scroll + VIEW.h + 4) return;
      const played = records.visited(n.stem);
      const lit = k === this.at;
      const over = n.kind === 'over';
      const colour = over ? (played ? RED : RED_DIM) : played ? AMBER : DIM;
      g.fillStyle = lit ? colour : played ? (over ? 'rgba(255,78,48,0.18)' : 'rgba(255,156,26,0.15)') : 'rgba(255,255,255,0.03)';
      g.strokeStyle = colour;
      g.lineWidth = n.kind === 'card' || n.kind === 'end' ? 2 : 1;
      g.beginPath();
      g.rect(x + 0.5, y + 0.5, NODE.w - 1, NODE.h - 1);
      g.fill();
      g.stroke();
      g.font = `${n.kind === 'scene' ? 400 : 700} ${NODE.font}px ${family}`;
      g.fillStyle = lit ? INK : colour;
      g.fillText(this.label(n, words), x + NODE.w / 2, y + NODE.h / 2 + 1, NODE.w - 8);
      if (n.stem === here && Math.floor(this.blink / 8) % 2 === 0) { // where the game is: a mark that blinks
        g.fillStyle = AMBER;
        g.beginPath();
        g.moveTo(x - 9, y + 4);
        g.lineTo(x - 2, y + NODE.h / 2);
        g.lineTo(x - 9, y + NODE.h - 4);
        g.fill();
      }
    });
    g.restore();
    // the bar that says how far down the chart the view is
    const track = { x: VIEW.x + VIEW.w + 1, y: VIEW.y, h: VIEW.h };
    g.fillStyle = LINE;
    g.fillRect(track.x, track.y, 2, track.h);
    g.fillStyle = AMBER;
    g.fillRect(track.x - 1, track.y + (this.scroll / HEIGHT) * track.h, 4, Math.max(12, (VIEW.h / HEIGHT) * track.h));
    // beside the chart: the highlighted scene's picture, its name and whether it has been played
    if (this.geo.rule) {
      g.fillStyle = LINE;
      g.fillRect(this.geo.rule.x, this.geo.rule.y, this.geo.rule.w, 1);
    }
    const n = NODES[this.at];
    const played = records.visited(n.stem);
    g.strokeStyle = LINE;
    g.lineWidth = 1;
    g.strokeRect(SIDE.x - 0.5, SIDE.y - 0.5, SIDE.w + 1, SIDE.h + 1);
    g.fillStyle = '#000';
    g.fillRect(SIDE.x, SIDE.y, SIDE.w, SIDE.h);
    const pic = played && n.picture ? this.host.picture(n.picture) : null;
    if (pic) {
      const crisp = g.imageSmoothingEnabled; // a picture made smaller is smoothed, whatever the panel's art is
      g.imageSmoothingEnabled = true;
      g.drawImage(pic, 0, 0, pic.width, pic.height, SIDE.x, SIDE.y, SIDE.w, SIDE.h);
      g.imageSmoothingEnabled = crisp;
    }
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.font = `700 16px ${family}`;
    g.fillStyle = BONE;
    const chapter = n.chapter >= 0 ? words.flow.chapter[n.chapter] : words.flow.over;
    g.fillText(chapter, TEXT.x, TEXT.y, TEXT.w);
    g.font = `400 15px ${family}`;
    if (n.kind !== 'card' && n.kind !== 'over') g.fillText(this.label(n, words), TEXT.x, TEXT.y + TEXT.step, TEXT.w);
    g.fillStyle = played ? AMBER : DIM;
    g.fillText(n.stem === here ? words.flow.here : played ? '' : words.notes.unread, TEXT.x, TEXT.y + TEXT.step * 2, TEXT.w);
  }
}
