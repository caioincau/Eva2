// The Brazilian Portuguese lines of each English script, from data/pt (or GOS2_PT_DIR).
// Portuguese runs the English scripts, as Spanish does, each text line carrying its Portuguese:
//
//   portugueseLines(store, stem) → { pt: { [instruction index]: { args } | { expr } }, lost: [line] }
//
// Text only: prints, choices and text assignments. Pictures, sounds and timing stay the English copy's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRING } from './script-parser.mjs';
import { isText, isTextAssign } from './line-map.mjs'; // which imports this: both are used only once loaded

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** GOS2_PT_DIR, else data/pt in the project. */
export function ptDir() {
  return process.env.GOS2_PT_DIR || path.join(PROJECT_ROOT, 'data', 'pt');
}

/** Whether `dir` appears to hold Portuguese line maps (even if unreadable). */
export function hasPortuguese(dir) {
  if (!dir || !fs.existsSync(dir)) return false;
  try {
    return fs.readdirSync(dir).some((f) => /\.json$/i.test(f));
  } catch {
    return true;
  }
}

/** Reads every `<stem>.json` line map in `dir`: { dir, scripts: Map<stem, parsed> }. */
export function openPortuguese(dir = ptDir()) {
  const files = fs.readdirSync(dir).filter((f) => /\.json$/i.test(f)).sort();
  if (!files.length) throw new Error('no Portuguese line maps found');
  const scripts = new Map();
  for (const file of files) {
    const stem = file.slice(0, -5).toLowerCase();
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${file} is not a line map`);
    scripts.set(stem, parsed);
  }
  return { dir, scripts };
}

/**
 * Why `scripts` can't be laid over the English ones (`english`: Map<stem, { parsed }>), or null. Each English
 * text line needs its Portuguese, keyed by instruction index.
 */
export function misfitPortuguese(scripts, english) {
  for (const [stem, { parsed }] of english) {
    const P = scripts.get(stem);
    if (!P) return `there is no ${stem}.json`;
    const E = parsed.instructions;
    for (let i = 0; i < E.length; i++) {
      const x = E[i];
      if (!isText(x)) continue;
      if (x.word === 'print' && x.args.every((a) => a.type !== STRING)) continue;
      const y = P[String(i)] ?? P[i];
      if (!y) return `${stem}.json has no Portuguese for instruction ${i} (line ${x.line})`;
      if (isTextAssign(x)) {
        if (typeof (y.expr ?? y.word) !== 'string') return `${stem}.json instruction ${i} has no Portuguese expression`;
      } else if (!Array.isArray(y.args)) {
        return `${stem}.json instruction ${i} has no Portuguese arguments`;
      } else if (x.word !== 'print' && y.args.length !== x.args.length) {
        return `${stem}.json instruction ${i} has ${y.args.length} choices, the English ${x.args.length}`;
      }
    }
  }
  return null;
}

const cache = new WeakMap();

/** Every English script's Portuguese lines, built once per store; null without the Portuguese maps. */
function buildAll(store) {
  const pt = store.portuguese();
  if (!pt) return null;
  const maps = new Map();
  for (const [stem] of store.copies.en.scripts) {
    const E = store.script('en', stem).instructions;
    const P = pt.scripts.get(stem);
    const lines = {};
    const lost = [];
    for (let i = 0; i < E.length; i++) {
      const x = E[i];
      if (!isText(x)) continue;
      if (x.word === 'print' && x.args.every((a) => a.type !== STRING)) continue;
      const y = P?.[String(i)] ?? P?.[i];
      if (isTextAssign(x)) {
        const expr = y?.expr ?? y?.word;
        if (typeof expr !== 'string') lost.push(x.line);
        else lines[i] = { expr };
      } else if (Array.isArray(y?.args)) {
        lines[i] = { args: y.args };
      } else {
        lost.push(x.line);
      }
    }
    maps.set(stem, { pt: lines, lost });
  }
  return maps;
}

/** The Portuguese lines of English script `stem`: { pt, lost }, or null (no such script, or no Portuguese maps). */
export function portugueseLines(store, stem) {
  if (!cache.has(store)) cache.set(store, buildAll(store));
  return cache.get(store)?.get(stem.toLowerCase()) || null;
}
