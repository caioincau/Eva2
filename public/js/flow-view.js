// A full-window route map. The game still jumps to script entries, so each box
// corresponds to one record, even when several branches share the same row.
import { KEY } from './core/panels.js';
import { NODES, EDGES, CHAPTERS } from './flow-data.js';
import { legend, outline, screenTitle } from './pause-controls.js';

const AMBER = '#ffae37', BRASS = '#a26b27', MINT = '#89e1b0', WHITE = '#fff4dc';
const rows = [];
const byStem = new Map();
const number = new Map();
const counts = [];
NODES.forEach((n, i) => {
  byStem.set(n.stem, i);
  (rows[n.row] ??= []).push(i);
  if (n.kind === 'scene') number.set(n, counts[n.chapter] = (counts[n.chapter] || 0) + 1);
});
const inside = (p, r) => p && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const centre = (r) => r.x + r.w / 2;

// Light the current path without carrying the glow over to the lettering.
function light(g, colour, fill) {
  g.save();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = g.shadowColor = colour;
  g.shadowBlur = 8;
  g.stroke();
  g.restore();
}

// Centre the linear parts and spread only the rows where the story branches.
// Measurements and hit testing are both in the window's CSS pixels.
export function flowLayout(w, h) {
  const small = h < 510 || w < 700;
  const scale = small ? 1 : Math.min(1.65, Math.max(1, Math.min(w / 1060, h / 700)));
  const pad = small ? 12 : Math.round(34 * scale);
  const head = small ? 48 : Math.round(72 * scale);
  const foot = small ? 48 : Math.round(62 * scale);
  const pitch = small ? 55 : Math.round(72 * scale);
  const height = small ? 38 : Math.round(46 * scale);
  const view = { x: pad, y: head, w: w - pad * 2, h: h - head - foot };
  const back = { x: w - pad - 90 * scale, y: 0, w: 90 * scale, h: head - 4 };
  const prev = { x: w - pad - 96 * scale, y: h - foot, w: 44 * scale, h: foot };
  const next = { ...prev, x: w - pad - 44 * scale };
  const track = { x: w - pad - 22, y: head + 4, w: 22, h: view.h - 8 };
  const room = view.w - (small ? 36 : 80);
  const boxes = NODES.map((n, i) => {
    const peers = rows[n.row];
    const gap = small ? 6 : 18;
    const width = Math.floor(Math.min((peers.length > 1 ? 330 : 484) * scale, (room - gap * (peers.length - 1)) / peers.length));
    const x = (w - width) / 2 + (peers.indexOf(i) - (peers.length - 1) / 2) * (width + gap);
    return { x: Math.round(x - (small ? 9 : 0)), y: n.row * pitch + (pitch - height) / 2, w: width, h: height };
  });
  return { w, h, scale, small, pad, view, back, prev, next, track, boxes, pitch, height: pitch * rows.length };
}

/**
 * The scroll bar's thumb: its height and where its top is. A chart no taller than its window has nothing to scroll:
 * the thumb fills the track (unguarded, its place was 0 / 0 and it was not drawn, or it was taller than the track).
 */
export function thumbOf(track, shown, height, scroll) {
  const span = Math.max(0, height - shown);
  const thumb = Math.min(track.h, Math.max(22, track.h * shown / height));
  return { thumb, top: track.y + (span ? Math.min(1, scroll / span) : 0) * (track.h - thumb) };
}

export class FlowView {
  constructor(host) {
    this.host = host;
    this.at = 0;
    this.scroll = 0;
    this.hover = null;
    this.keyboard = false;
    this.geo = flowLayout(800, 600);
  }

  resize(w, h) {
    if (w === this.geo.w && h === this.geo.h) return;
    this.hover = null;
    this.geo = flowLayout(w, h);
    this.show(true);
  }

  open() {
    this.hover = null;
    this.keyboard = false;
    this.at = byStem.get(this.host.current()) ?? 0;
    this.show(true);
  }

  clamp() {
    this.scroll = Math.round(Math.max(0, Math.min(this.geo.height - this.geo.view.h, this.scroll)));
  }

  show(centre = false) {
    const { boxes, view, pitch } = this.geo;
    const box = boxes[this.at];
    if (centre) this.scroll = box.y + (box.h - view.h) / 2;
    else if (box.y < this.scroll) this.scroll = box.y - pitch / 2;
    else if (box.y + box.h > this.scroll + view.h) this.scroll = box.y + box.h - view.h + pitch / 2;
    this.clamp();
  }

  chapterOf(n) {
    if (n.chapter >= 0) return n.chapter;
    return NODES[rows[n.row][0]].chapter;
  }

  here() {
    const node = NODES[byStem.get(this.host.current())];
    return node ? { node, chapter: this.host.words().flow.chapter[this.chapterOf(node)] } : null;
  }

  turn(direction) {
    const index = this.chapterOf(NODES[this.at]) + direction;
    if (!CHAPTERS[index]) return;
    this.at = byStem.get(CHAPTERS[index].stem);
    this.scroll = this.geo.boxes[this.at].y - this.geo.pitch / 2;
    this.clamp();
  }

  canTurn(direction) {
    return !!CHAPTERS[this.chapterOf(NODES[this.at]) + direction];
  }

  hoverAt(p) {
    const { back, prev, next, track } = this.geo;
    if (inside(p, back)) return 'back';
    if (inside(p, prev) && this.canTurn(-1)) return 'prev';
    if (inside(p, next) && this.canTurn(1)) return 'next';
    if (inside(p, track)) return 'track';
    const i = this.under(p);
    return i >= 0 && this.host.records.visited(NODES[i].stem) ? i : null;
  }

  under(p) {
    const { view, boxes } = this.geo;
    if (!inside(p, view)) return -1;
    const y = p.y - view.y + this.scroll;
    return boxes.findIndex((b) => p.x >= b.x && p.x < b.x + b.w && y >= b.y - 4 && y < b.y + b.h + 4);
  }

  // Keep Enter and the chapter switches tied to the part of the chart on screen.
  focusVisible() {
    const { boxes, view, pitch } = this.geo;
    const box = boxes[this.at];
    if (box.y >= this.scroll && box.y + box.h <= this.scroll + view.h) return;
    const row = rows[Math.floor((this.scroll + view.h / 2) / pitch)];
    this.at = row[0];
  }

  tick(input) {
    const { prev, next, back, track, height, view } = this.geo;
    const p = input.pointer;
    if (input.keys?.length) this.keyboard = true;
    if (input.moved || input.click || input.scroll) this.keyboard = false;
    this.hover = this.keyboard || input.lifted ? null : this.hoverAt(p);
    if (input.click) {
      if (inside(p, back)) return 'back';
      if (inside(p, prev)) return this.turn(-1);
      if (inside(p, next)) return this.turn(1);
      if (inside(p, track)) {
        this.scroll = (p.y - track.y) / track.h * height - view.h / 2;
        this.clamp();
        this.focusVisible();
        return;
      }
    }
    if (input.scroll) {
      this.scroll += input.scroll;
      this.clamp();
      this.focusVisible();
      this.hover = this.hoverAt(p);
    }
    for (const key of input.keys || []) {
      const row = rows[NODES[this.at].row];
      const col = row.indexOf(this.at);
      if (key === KEY.left || key === KEY.right) {
        const d = key === KEY.left ? -1 : 1;
        if (row[col + d] !== undefined) this.at = row[col + d];
        else this.turn(d);
      } else {
        const adjacent = rows[NODES[this.at].row + (key === KEY.down ? 1 : -1)];
        if (adjacent) this.at = adjacent[Math.min(col, adjacent.length - 1)];
      }
      this.show();
    }
    if (input.moved || input.click) {
      const i = this.under(p);
      if (i >= 0) this.at = i;
      if (input.click) return i < 0 ? null : NODES[i].stem;
    }
    return input.enter ? NODES[this.at].stem : null;
  }

  label(n, short = false) {
    const { flow, route } = this.host.words();
    if (n.kind === 'over') return flow.over;
    if (n.kind === 'end') return `${flow.end} ${n.stem === 't8103' ? 1 : 2}`;
    if (n.kind === 'card') return flow.chapter[n.chapter];
    const scene = `${route.scene} ${String(number.get(n)).padStart(2, '0')}`;
    return short ? scene : `${flow.chapter[n.chapter]}  ·  ${scene}`;
  }

  lines(g) {
    const { boxes, view, pitch } = this.geo;
    for (const [from, to] of EDGES) {
      const a = boxes[byStem.get(from)], b = boxes[byStem.get(to)];
      if (b.y < a.y || b.y < this.scroll || a.y > this.scroll + view.h) continue;
      const same = a.y === b.y;
      const lit = this.host.records.visited(from) && this.host.records.visited(to);
      g.strokeStyle = lit ? AMBER : '#805522';
      g.lineWidth = lit ? 2 : 1.5;
      g.beginPath();
      const x = centre(a), tx = centre(b), y = a.y + a.h;
      if (same) {
        // A game over beside its source. Route it above any intervening lanes.
        const top = a.y - (pitch - a.h) * 0.28;
        g.moveTo(x + a.w / 4, a.y);
        g.lineTo(x + a.w / 4, top);
        g.lineTo(tx, top);
      } else if (b.y - a.y > pitch) {
        // Take long links round the outside of the intervening boxes.
        const side = x < view.x + view.w / 2 ? view.x + 3 : view.x + view.w - 27;
        g.moveTo(x, y);
        g.lineTo(x, y + 6);
        g.lineTo(side, y + 6);
        g.lineTo(side, b.y - 10);
        g.lineTo(tx, b.y - 10);
      } else {
        const mid = (y + b.y) / 2;
        g.moveTo(x, y);
        g.lineTo(x, mid);
        g.lineTo(tx, mid);
      }
      g.lineTo(tx, b.y);
      g.moveTo(tx - 4, b.y - 6);
      g.lineTo(tx, b.y - 1);
      g.lineTo(tx + 4, b.y - 6);
      g.stroke();
    }
  }

  node(g, n, i) {
    const { boxes, scale, small } = this.geo;
    const { x, y, w, h } = boxes[i];
    const words = this.host.words();
    const current = this.host.current() === n.stem;
    const played = this.host.records.visited(n.stem);
    const hovered = i === this.hover;
    const selected = hovered || (this.keyboard && i === this.at);
    const colour = current ? MINT : selected ? AMBER : !played ? '#795629' : n.kind === 'over' ? '#e57151' : '#dc9030';
    const cy = y + h / 2;
    outline(g, x, y, w, h, 7);
    if (hovered) light(g, colour, current ? '#20523c' : '#57370f');
    else {
      g.fillStyle = current ? '#10241d' : selected ? '#2d210f' : '#090907';
      g.fill();
      g.lineWidth = selected || current ? 2.5 : 1;
      g.strokeStyle = colour;
      g.stroke();
    }
    if (current || selected) {
      g.fillStyle = current ? MINT : AMBER;
      g.beginPath();
      g.moveTo(x - 12, cy - 7);
      g.lineTo(x - 3, cy);
      g.lineTo(x - 12, cy + 7);
      g.fill();
    }
    const narrow = w < 235;
    const size = (small ? 16 : 20) * scale;
    const label = played ? this.label(n, w < 305) : words.notes.unread;
    const tag = n.kind === 'card' ? words.route.card : words.route[n.mode];
    let left = x + (small ? 9 : 14);
    let right = x + w - 10;
    if (!narrow) {
      const tw = Math.min(w * 0.28, 92 * scale);
      g.strokeStyle = colour;
      g.lineWidth = 1;
      g.strokeRect(left, cy - 11 * scale, tw, 22 * scale);
      legend(g, tag.toUpperCase(), left + tw / 2, cy, tw - 8, 14 * scale, played ? colour : '#b88b53', 'center');
      left += tw + 13;
      const picture = n.kind === 'card' ? CHAPTERS[n.chapter].card : n.picture;
      const pic = played && w >= 360 && picture && this.host.picture(picture);
      if (pic) {
        const ph = h - 10;
        const pw = Math.round(ph * 1.84);
        right -= pw;
        g.drawImage(pic, right, y + 5, pw, ph);
        right -= 10;
      }
    }
    legend(g, label, narrow ? x + w / 2 : left, cy, right - left, size, played ? WHITE : '#a39a87', narrow ? 'center' : 'left');
  }

  paint(g, note) {
    const { w, h, view, boxes, scale, small, pad, back, track, height, prev, next } = this.geo;
    const words = this.host.words();
    const n = NODES[this.at];
    const current = this.host.current() === n.stem;
    const chapter = words.flow.chapter[this.chapterOf(n)];
    screenTitle(g, pad, (view.y - 8) / 2, back.x - pad - 18, words.pages.flow, w < 465 ? '' : chapter.toUpperCase(), small);
    g.strokeStyle = BRASS;
    g.lineWidth = 1.5;
    outline(g, back.x, 7, back.w, back.h - 14, 5);
    const overBack = this.hover === 'back';
    if (overBack) light(g, AMBER, '#57370f');
    else g.stroke();
    legend(g, '‹  ' + words.phone.back.toUpperCase(), centre(back), back.h / 2, back.w - 12, 16 * scale, overBack ? WHITE : AMBER, 'center');
    g.save();
    g.beginPath();
    g.rect(view.x, view.y, view.w, view.h);
    g.clip();
    g.translate(0, view.y - this.scroll);
    this.lines(g);
    NODES.forEach((node, i) => {
      const box = boxes[i];
      if (box.y + box.h >= this.scroll && box.y < this.scroll + view.h) this.node(g, node, i);
    });
    g.restore();
    const { thumb, top } = thumbOf(track, view.h, height, this.scroll);
    g.strokeStyle = this.hover === 'track' ? AMBER : BRASS;
    g.strokeRect(track.x + 4, track.y, 14, track.h);
    g.fillStyle = this.hover === 'track' ? WHITE : AMBER;
    g.fillRect(track.x + 6, top, 10, thumb);
    g.fillStyle = '#5e360d';
    for (let i = 4; i < thumb; i += 4) g.fillRect(track.x + 6, top + i, 10, 1);
    const foot = view.y + view.h + 2;
    g.fillStyle = BRASS;
    g.fillRect(pad, foot, w - pad * 2, 1);
    const played = this.host.records.visited(n.stem);
    const text = current ? words.route.current : played ? this.label(n) : words.notes.unread;
    // Multi-lane boxes have less room for a thumbnail. Put that preview in the footer.
    const pic = played && boxes[this.at].w < 360 && n.picture && this.host.picture(n.picture);
    const offset = pic ? (h - foot - 12) * 1.84 + 12 : 0;
    if (pic) g.drawImage(pic, pad, foot + 6, offset - 12, h - foot - 12);
    legend(g, note || text, pad + offset, (foot + h) / 2, prev.x - pad - 10 - offset, 17 * scale, current && !note ? MINT : AMBER);
    for (const [box, glyph, direction, id] of [[prev, '◀', -1, 'prev'], [next, '▶', 1, 'next']]) {
      const enabled = this.canTurn(direction);
      const hot = enabled && this.hover === id;
      g.beginPath();
      g.rect(box.x + 3, foot + 7, box.w - 6, h - foot - 14);
      if (hot) light(g, AMBER, '#57370f');
      else {
        g.strokeStyle = enabled ? BRASS : '#56432a';
        g.stroke();
      }
      legend(g, glyph, centre(box), (foot + h) / 2, box.w - 12, 15 * scale, hot ? WHITE : enabled ? AMBER : '#786044', 'center');
    }
  }
}
