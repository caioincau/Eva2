// A player for the engine with no screen or sound, on a simulated clock of 37 ms a frame. It clicks through every
// wait, picks a switch on the start panel (Start unless told otherwise), answers choices and the command bar in
// turn, and can press Esc once while a given script runs. Used by `npm run play-headless` and `npm run check`.
import { Game, FRAME_MS } from '../public/js/core/game.js';
import { KEY } from '../public/js/core/panels.js';

export function play(store, { lang = 'en', until = 't1102', frames = 60000, esc = null, startPick = 0, after = 3000 } = {}) {
  let now = 0;
  let seed = 1;
  const reports = { error: [], missing: [], unhandled: [], notice: [] };
  const env = {
    now: () => now,
    ready: () => true,
    script: (stem) => store.script(lang, stem),
    report: (kind, s) => (reports[kind] ??= []).push(s),
    measure: (t) => t.length * 13,
    random: () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x80000000;
    },
  };
  const game = new Game({ lang, catalog: store.catalog(lang), env, settings: { typing: 1 } });
  game.start('tinit');

  const visited = [];
  let picks = 0;
  let startPicks = 0;
  let escDone = false;
  let reachedAt = null;
  for (let tick = 0; tick < frames && !game.ended; tick++) {
    const stem = game.program?.stem;
    if (stem !== visited.at(-1)?.stem) visited.push({ stem, frame: game.frames });
    if (stem === until && reachedAt === null) reachedAt = game.frames;
    if (reachedAt !== null && game.frames - reachedAt > after) break;
    const input = { keys: [] };
    if (game.inFrames) {
      const sel = game.select;
      const sp = game.startPanel;
      const bar = game.bar;
      if (esc === stem && !escDone && game.wait.timer) {
        input.esc = true;
        escDone = true;
      } else if (sel.state === 1) {
        const want = picks % sel.items.length;
        if (sel.highlight < want) input.keys.push(KEY.down);
        else {
          input.enter = true;
          picks++;
        }
      } else if (sp.awaiting && sp.state === 1) {
        const want = startPicks === 0 ? startPick : 0;
        if (sp.row.highlight < want) input.keys.push(KEY.down);
        else if (sp.row.highlight > want) input.keys.push(KEY.up);
        else {
          input.enter = true;
          startPicks++;
        }
      } else if (bar.awaiting && bar.state === 1) {
        const want = picks % 3; // Look, Talk, Move in turn
        if (bar.row.highlight !== want) input.keys.push(bar.row.highlight < want ? KEY.right : KEY.left);
        else {
          input.enter = true;
          picks++;
        }
      } else if (game.wait.click) input.click = true;
    }
    game.tick(input);
    now += FRAME_MS;
  }
  return { game, visited, reachedAt, reports };
}
