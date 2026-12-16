// The Spanish lines of each English script, from the port's Spanish script JSONs (GOS2_ES_DIR, else game-data/es).
// Spanish runs the English scripts, as Russian and Japanese do, each text line carrying its Spanish:
//
//   spanishLines(store, stem) → { es: { [instruction index]: { args } | { expr } }, lost: [line] }
//
// Text only: prints, choices and text assignments. Pictures, sounds and timing stay the English copy's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRING } from './script-parser.mjs';
import { isText, isTextAssign } from './line-map.mjs'; // which imports this: both are used only once loaded

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** GOS2_ES_DIR, else game-data/es in the project. */
export function esDir() {
  return process.env.GOS2_ES_DIR || path.join(PROJECT_ROOT, 'game-data', 'es');
}

/** Where the script JSONs live inside `dir`: `<dir>/script/en` if present, else `dir`. */
function scriptDirOf(dir) {
  const nested = path.join(dir, 'script', 'en');
  return fs.existsSync(nested) ? nested : dir;
}

/** Whether `dir` appears to hold Spanish script JSONs (even if unreadable). */
export function hasSpanish(dir) {
  if (!dir || !fs.existsSync(dir)) return false;
  const nested = path.join(dir, 'script', 'en');
  if (fs.existsSync(nested)) return true;
  try {
    return fs.readdirSync(dir).some((f) => /\.json$/i.test(f));
  } catch {
    return true;
  }
}

/** Reads every `<stem>.json` script in `dir`: { dir, scripts: Map<stem, parsed> }. */
export function openSpanish(dir = esDir()) {
  const from = scriptDirOf(dir);
  const files = fs.readdirSync(from).filter((f) => /\.json$/i.test(f)).sort();
  if (!files.length) throw new Error('no Spanish script files found');
  const scripts = new Map();
  for (const file of files) {
    const stem = file.slice(0, -5).toLowerCase();
    const parsed = JSON.parse(fs.readFileSync(path.join(from, file), 'utf8'));
    if (!parsed || !Array.isArray(parsed.instructions)) throw new Error(`${file} has no instructions`);
    scripts.set(stem, parsed);
  }
  return { dir: from, scripts };
}

const cache = new WeakMap();

/** Every English script's Spanish lines, built once per store; null without the Spanish scripts. */
function buildAll(store) {
  const sp = store.spanish();
  if (!sp) return null;
  const maps = new Map();
  for (const [stem] of store.copies.en.scripts) {
    const E = store.script('en', stem).instructions;
    const S = sp.scripts.get(stem)?.instructions;
    if (!S) throw new Error(`Spanish script ${stem}.json not found in ${sp.dir}`);
    if (S.length !== E.length) throw new Error(`Spanish script ${stem}.json has ${S.length} instructions, English has ${E.length}`);
    const es = {};
    const lost = [];
    for (let i = 0; i < E.length; i++) {
      const x = E[i];
      if (!isText(x)) continue;
      if (x.word === 'print' && x.args.every((a) => a.type !== STRING)) continue;
      const y = S[i];
      if (isTextAssign(x)) {
        const expr = y.expr ?? y.word;
        if (typeof expr !== 'string') lost.push(x.line);
        else es[i] = { expr };
      } else if (Array.isArray(y.args)) {
        es[i] = { args: y.args };
      } else {
        lost.push(x.line);
      }
    }
    maps.set(stem, { es, lost });
  }
  return maps;
}

/** The Spanish lines of English script `stem`: { es, lost }, or null (no such script, or no Spanish scripts). */
export function spanishLines(store, stem) {
  if (!cache.has(store)) cache.set(store, buildAll(store));
  return cache.get(store)?.get(stem.toLowerCase()) || null;
}
