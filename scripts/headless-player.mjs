// A player for the engine with no screen or sound, on a simulated clock of 37 ms a frame. It clicks through every
// wait, picks a switch on the start panel (Start unless told otherwise), answers choices and the command bar in
// turn, and can press Esc once while a given script runs. Used by `npm run play-headless` and `npm run check`.
// With `pickSeed` it picks choices and the bar's story switches at random instead (check-languages.mjs). With
// `lines`, the English scripts run and show `lang` through their Russian lines, as the page does (line-map.mjs);
// without, `lang`'s own copy runs. Japanese has no copy of its own: it always runs the English scripts' lines.
import { Game, FRAME_MS } from '../public/js/core/game.js';
import { KEY } from '../public/js/core/panels.js';
import { scriptWithLines } from '../server/line-map.mjs';

// `stop(game)` ends the play as soon as it is true; `from` goes on with the game an earlier play returned.
export function play(store, { lang = 'en', until = 't1102', frames = 60000, esc = null, startPick = 0, after = 3000, stop = null, storage = null, from = null, pickSeed = null, lines = false, start = 'tinit' } = {}) {
  let game = from?.game;
  const clock = from?.clock || { now: 0, seed: 1 };
  const reports = from?.reports || { error: [], missing: [], unhandled: [], notice: [] };
  if (!game) {
    if (lang === 'ja' || lang === 'es' || lang === 'pt') lines = true;
    const env = {
      now: () => clock.now,
      ready: () => true,
      script: (stem) => (lines ? scriptWithLines(store, stem) : store.script(lang, stem)),
      report: (kind, s) => (reports[kind] ??= []).push(s),
      measure: (t) => t.length * 13,
      random: () => {
        clock.seed = (clock.seed * 1103515245 + 12345) & 0x7fffffff;
        return clock.seed / 0x80000000;
      },
      storage,
    };
    game = new Game({ lang, catalog: store.catalog(lang === 'ja' || lang === 'es' || lang === 'pt' ? 'en' : lang), env, settings: { typing: 1 } });
    game.start(start);
  }

  const visited = [];
  let picks = 0;
  let startPicks = 0;
  let escDone = false;
  let reachedAt = null;
  let systemCloses = 0;
  let albumCloses = 0;
  let seed = pickSeed;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * n);
  };
  let selWant = null;
  let barWant = null;
  for (let tick = 0; tick < frames && !game.ended; tick++) {
    if (stop?.(game)) break;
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
        selWant ??= pickSeed === null ? picks % sel.items.length : rnd(sel.items.length);
        const want = selWant;
        if (sel.highlight < want) input.keys.push(KEY.down);
        else {
          input.enter = true;
          picks++;
          selWant = null;
        }
      } else if (sp.state === 1 && !sp.press) {
        const want = startPicks === 0 ? startPick : 0;
        if (sp.row.highlight < want) input.keys.push(KEY.down);
        else if (sp.row.highlight > want) input.keys.push(KEY.up);
        else {
          input.enter = true;
          startPicks++;
        }
      } else if (bar.state === 1 && !bar.press) {
        barWant ??= pickSeed === null ? picks % 3 : rnd(3); // Look, Talk, Move in turn
        const want = barWant;
        if (bar.row.highlight !== want) input.keys.push(bar.row.highlight < want ? KEY.right : KEY.left);
        else {
          input.enter = true;
          picks++;
          barWant = null;
        }
      } else if (game.album.holds() && game.album.awaiting && game.album.state === 1) {
        input.esc = true; // the album's close box
        albumCloses++;
      } else if (game.systemPanel.holds() && game.systemPanel.state === 1 && !game.systemPanel.press) {
        input.esc = true; // the close box
        systemCloses++;
      } else if (game.wait.click) input.click = true;
    }
    game.tick(input);
    clock.now += FRAME_MS;
  }
  return { game, visited, reachedAt, reports, clock, systemCloses, albumCloses };
}
