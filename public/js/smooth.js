// Drawing between game frames. The game runs a frame every 37 ms, as the original does, and everything in it counts
// those frames: so it keeps that clock, and the page draws at the display's rate instead, placing what glides
// where it stands between the last two frames. What glides: layer scrolls, the background's fades, the panels'
// slides, and the photo windows' scroll, colour fades and overlaps. Each only between two values the same motion
// run gave; anything else (a new motion, a jump, a shake, animation frames, typing, blinking and flicker) is drawn
// as the last frame has it. Nothing here changes the game: `capture` only reads.

const lerp = (a, b, t) => a + (b - a) * t;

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

  /** Where a layer's draw entry goes: the scroll glides along its curve unrounded, a shake stays stepped. */
  layer(d) {
    const b = this.before?.layers.get(d.layer);
    if (!b || !d.runs || b.at[0] !== d.at[0] || b.at[1] !== d.at[1]) return [d.x, d.y];
    if (b.runs !== d.runs) {
      // A seamless panorama can keep moving across the restart, in the same direction.
      if (d.repeatX && b.repeatX === d.repeatX && b.name === d.name && b.x > d.x) {
        return [lerp(b.x - d.repeatX, d.x, this.t), d.y];
      }
      return [d.x, d.y];
    }
    if (b.glide[0] === d.glide[0] && b.glide[1] === d.glide[1]) return [d.x, d.y]; // still
    return [d.x - d.scroll[0] + lerp(b.glide[0], d.glide[0], this.t), d.y - d.scroll[1] + lerp(b.glide[1], d.glide[1], this.t)];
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
