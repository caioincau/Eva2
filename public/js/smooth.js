// Drawing between game frames. The game runs a frame every 37 ms, as the original does, and everything in it counts
// those frames: so it keeps that clock, and the page draws at the display's rate instead, placing what glides
// where it stands between the last two frames. What glides: layer scrolls, the background's fades, the panels'
// slides, and the photo windows' scroll, colour fades and overlaps. Each only between two values the same motion
// run gave; anything else (a new motion, a jump, a shake, animation frames, typing, blinking and flicker) is drawn
// as the last frame has it. Nothing here changes the game: `capture` only reads.

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Whether a loop scrolled by `q` has come to its picture's edge, or past it: the same view is a lap back. The edge
 * is that of the part of the screen the picture covers all through its scroll: a masked one needn't fill the screen.
 */
function bare({ at, clip, loop: { by, size, span } }, q) {
  const i = Math.abs(by[0]) >= Math.abs(by[1]) ? 0 : 1; // the way it mostly goes
  const end = [800, 436][i];
  const from = Math.max(clip ? clip[i] : 0, at[i] + span[i][1]);
  const to = Math.min(clip ? clip[i + 2] : end, end, at[i] + span[i][0] + size[i]);
  return by[i] > 0 ? at[i] + q[i] >= from : at[i] + q[i] + size[i] <= to;
}

export function capturePanels(game) {
  return [game.startPanel, game.systemPanel, game.album].map(p => ({ run: p.motion?.id ?? null, y: p.y }));
}

/** What the next frame may glide from, read from the game just before it runs that frame. */
export function capture(game) {
  const { stage } = game;
  return {
    layers: new Map(stage.drawn.map((d) => [d.layer, d])), // rebuilt every frame, never changed after
    fade: stage.bg.fade ? { id: stage.bg.fade.id, w: stage.bg.fade.w } : null,
    panels: game.separateMenus ? null : capturePanels(game),
    events: [stage.events[2].drawn(), stage.events[3].drawn()],
  };
}

/** Values to draw at `t` (0 to 1) of the way from the frame `before` was read on to the game as it is now. */
export class Between {
  constructor(before, t) {
    this.before = before;
    this.t = Math.max(0, Math.min(1, t));
  }

  /**
   * Whether nothing glides: every value here is the game's own whatever `t` is, so a frame drawn now is the frame
   * drawn at any other moment before the next tick. Asked of the methods themselves, at both ends of the way.
   */
  still(game) {
    const { before } = this;
    if (!before) return true;
    const from = new Between(before, 0);
    const to = new Between(before, 1);
    if (before.panels && [game.startPanel, game.systemPanel, game.album].some((p, k) => from.panelY(p, k) !== to.panelY(p, k))) return false;
    if (!before.layers) return true; // the menus' clock: panels alone
    const { stage } = game;
    if (from.fadeWeight(stage.bg) !== to.fadeWeight(stage.bg)) return false;
    for (const d of stage.drawn) {
      const a = from.layer(d);
      const b = to.layer(d);
      if (a[0] !== b[0] || a[1] !== b[1]) return false;
    }
    for (const k of [0, 1]) {
      const d = stage.events[k + 2].drawn();
      const a = from.event(d, k);
      if (a !== d && JSON.stringify(a) !== JSON.stringify(to.event(d, k))) return false; // `d` itself: no glide
    }
    return true;
  }

  /**
   * Where a layer's draw entry goes. Each scroll slot glides along its own curve unrounded, whatever the other one
   * does; a shake stays stepped. A loop whose picture carries on (core/loops.js) glides through its restart too,
   * toward where its next lap would be if it had not gone back. With nothing before it (a pause, a skip), it
   * stands where this frame's glide ends.
   */
  layer(d) {
    const p = [d.x, d.y];
    const b = this.before?.layers?.get(d.layer);
    const held = b && b.at[0] === d.at[0] && b.at[1] === d.at[1];
    let turned = false; // whether it restarts on this frame
    let q = null; // how far the loop has scrolled
    for (const s of d.slots) {
      const was = held ? b.slots.find((x) => x.run === s.run) : null;
      const laps = was ? s.lap - was.lap : 0;
      const to = laps ? s.exact.map((v, i) => v + laps * s.by[i]) : s.exact;
      if (laps) turned = true;
      const glides = was && (was.exact[0] !== to[0] || was.exact[1] !== to[1]);
      const go = glides ? to.map((v, i) => lerp(was.exact[i], v, this.t)) : s.even ? to : s.at; // or it is still
      for (const i of [0, 1]) p[i] += go[i] - s.at[i];
      if (s.by) q = go;
    }
    if (d.loop && (d.loop.dissolves ? turned : bare(d, q))) return [p[0] - d.loop.by[0], p[1] - d.loop.by[1]];
    return p;
  }

  /** The weight of the lap before in a sky that dissolves from one lap to the next, or 0 (core/loops.js). */
  oldLap(d) {
    const { old } = d.loop || {};
    return old ? 1 - lerp(old[0], old[1], this.t) : 0;
  }

  /**
   * The weight of the old scene in the background's fade, or null when there is no fade to draw. A fade glides in
   * from the scene as it was (weight 1), and out to the new picture whole when it ran out on this frame.
   */
  fadeWeight(bg) {
    const b = this.before?.fade;
    if (bg.fade) return lerp(b && b.id === bg.fade.id ? b.w : 1, bg.fade.w, this.t);
    if (b && bg.ended === b.id) return lerp(b.w, 0, this.t);
    return null;
  }

  /** A panel's y: the start panel (0), the system panel (1) or the album (2). */
  panelY(panel, k) {
    const b = this.before?.panels?.[k];
    if (!b || b.run === null || panel.motion?.id !== b.run) return panel.y;
    return lerp(b.y, panel.y, this.t);
  }

  /** A photo window's draw (event2 is 0, event3 is 1), with its scroll, colour fade and overlap between frames. */
  event(d, k) {
    const b = this.before?.events[k];
    if (!d || !b || b.framed !== d.framed) return d;
    const t = this.t;
    if (d.framed) {
      const out = { ...d };
      if (d.offsetRun !== null && b.offsetRun === d.offsetRun) out.offset = [lerp(b.offset[0], d.offset[0], t), lerp(b.offset[1], d.offset[1], t)];
      if (d.colour && b.colour && b.colour.id === d.colour.id) out.colour = { ...d.colour, p: lerp(b.colour.p, d.colour.p, t) };
      return out;
    }
    if (d.fade !== null) return { ...d, w: lerp(b.fade === d.fade ? b.w : 1, d.w, t) };
    if (d.fadeEnded !== null && b.fade === d.fadeEnded) return { ...d, picture: b.picture, next: d.picture, w: lerp(b.w, 0, t) };
    return d;
  }
}
