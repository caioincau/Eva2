// The pictures whose looping scroll is carried on through its restart, for the page's drawing between frames
// (smooth.js, render.js). The game itself reads none of this: its scrolls jump back as the original's do.
//
// A linear loop of n steps takes n + 1 ticks, the last of them the jump from its end to its start. What that jump
// should look like is in the art, by picture (lower case):
//   every     the picture repeats this far on, [across, down] in the game's pixels (npm run check measures it). Where
//             that is the scroll's own length, the first view is the last one again and the original stands still for
//             a tick: the lap is spread evenly over its ticks instead. Where it is a step or so more, it carries on.
//   blend     its two ends differ. They are joined once, across these columns of the view, so that both show the
//             same 800 pixels. `later`: the first lap still opens on the picture as it was drawn.
//   dissolve  its two ends differ and a lap is shorter than the view, so a joined picture would show the same thing
//             twice at once. The lap before fades out over this many ticks, still moving.
export const LOOPS = {
  light9: { every: [1600, 0] },
  light9s: { every: [1600, 0] },
  light10: { every: [1600, 0] },
  c041bg1: { every: [275, 62] }, // the tunnel past the cable car
  c076bg: { every: [0, 436] },
  c148bg1: { every: [1400, 0] },
  c148h1: { every: [544, 0] },
  c161bb1: { every: [0, 784] }, // the girders in front of the aircraft
  c189e1: { every: [0, 523] },
  c212h: { every: [841, 0] }, // the crowd at the parade
  c212k: { every: [970, 0] },
  c002: { blend: [440, 520] }, // the roadside: its trees line up near 480
  c011: { blend: [0, 698] }, // speed lines change colour all the way across, on all three layers
  c011r1: { blend: [0, 698] },
  c011r2: { blend: [0, 698] },
  mw001bg: { blend: [290, 530], later: true }, // the hills behind the monorail: joined behind the train
  mn006bg: { dissolve: 54 }, // the sky over the hangar
};

/**
 * How the looping `motion` of picture `name` ([w, h] `size`) goes on at its restart, or null where it only jumps:
 * `by` is how far one lap carries it, signed; `span` the least and most it scrolls, across and down; and `even` says
 * the lap is spread over its ticks.
 */
export function joinOf(name, size, motion) {
  const how = LOOPS[String(name).toLowerCase()];
  if (!how || !size || motion.type !== 2) return null;
  const { steps } = motion;
  const run = [motion.x1 - motion.x0, motion.y1 - motion.y0];
  const lap = run.map((d) => (Math.abs(d) * (steps + 1)) / steps); // its length and the step after it
  const span = [[motion.x0, motion.x1], [motion.y0, motion.y1]].map(([a, b]) => [Math.min(a, b), Math.max(a, b)]);
  const signed = (far) => far.map((d, i) => (run[i] < 0 ? -d : d));
  if (how.every) {
    // another scroll of the same picture, over some other distance, doesn't meet itself
    const over = how.every.map((d, i) => d - Math.abs(run[i]));
    if (over.some((d, i) => d < 0 || d > (2 * Math.abs(run[i])) / steps)) return null;
    return { by: signed(how.every), size, span, even: over.every((d) => d === 0) };
  }
  if (how.dissolve) return { by: signed(lap), size, span, even: false, dissolve: how.dissolve };
  const by = signed(lap.map(Math.round));
  return { by, size: [Math.max(size[0], Math.abs(by[0]) + 800), size[1]], span, even: false, blend: how.blend, later: !!how.later };
}
