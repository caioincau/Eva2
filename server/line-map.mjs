// The Russian lines of each English script. The English scripts drive the game in both
// languages; each instruction whose Russian differs carries the Russian copy's version of it, so the text can
// change language mid-scene.
//
//   lineMap(store, stem) → { ru: { [instruction index]: entry }, lost, lostText }
//
// An entry is one of:
//   { args }   a print or choice line's arguments, whole (tsystem's prints have 3 in English, 4 in Russian), or a
//              timer.wait's (four scripts wait less in Russian)
//   { expr }   a text assignment (str1="…" in t1502)
//   { skip }   a timer.wait the Russian copy doesn't have (t2103 drops four)
//
// Lines are paired by index where a script has the same instructions in both copies (comments aside), and by
// the longest common run of instructions where it doesn't (t2103, whose Russian drops four waits, and tinit). Every
// English text line has its Russian twin (npm run check-languages).

import { japaneseLines } from './japanese.mjs';
import { englishLines } from './english.mjs';
import { spanishLines } from './spanish.mjs';
import { portugueseLines } from './portuguese.mjs';

const TEXT_WORDS = new Set(['print', 'select', 'select.ic']);
const ARG_WORDS = new Set(['timer.wait']); // compared without their arguments, then mapped

const stripComment = (s) => (s ?? '').replace(/\s*;.*$/s, '').trim();
export const isText = (i) => TEXT_WORDS.has(i.word) || isTextAssign(i);
export const isTextAssign = (i) => i.op === 'assign' && /^[^="]+=\s*"/.test(stripComment(i.expr));
const argText = (i) => i.args.map((a) => a.text);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** What has to be the same for two instructions to be the same line in both copies. */
export function keyOf(i) {
  if (i.op === 'assign') return isTextAssign(i) ? `=${stripComment(i.expr).split('=')[0].trim()}` : `=${stripComment(i.expr)}`;
  if (TEXT_WORDS.has(i.word)) return `${i.op}|${i.word}`;
  if (ARG_WORDS.has(i.word)) return `${i.op}|${i.word}`;
  return `${i.op}|${i.word}|${i.args.map((a) => stripComment(a.text)).join('\u0001')}`;
}

/** Pairs of indexes [english, russian], in order. */
export function align(A, B) {
  return alignKeys(A.map(keyOf), B.map(keyOf));
}

/** The same for two lists of keys: the pairs of indexes of their longest common run. */
export function alignKeys(a, b) {
  if (a.length === b.length && a.every((k, n) => k === b[n])) return a.map((_, n) => [n, n]);
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const d = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) d[i * w + j] = a[i] === b[j] ? d[(i + 1) * w + j + 1] + 1 : Math.max(d[(i + 1) * w + j], d[i * w + j + 1]);
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (d[(i + 1) * w + j] >= d[i * w + j + 1]) i++;
    else j++;
  }
  return pairs;
}

/** The entry for an English instruction and its Russian twin, or null when they say the same. */
function entryOf(en, ru) {
  if (isTextAssign(en)) {
    const expr = stripComment(ru.expr);
    return expr === stripComment(en.expr) ? null : { expr };
  }
  if (TEXT_WORDS.has(en.word) || ARG_WORDS.has(en.word)) {
    let args = ru.args;
    // a Shift-JIS lead byte in the Russian text took the closing quote, so the string ran on to the line's end as a
    // plain token (spec, Script Runner, Tokens): the text is what the Russian team wrote, without the quote
    if (en.word === 'print') args = args.map((a) => (a.type === 1 && /[^\x00-\x7f]"$/.test(a.text) ? { text: a.text.slice(0, -1), type: 2 } : a));
    return same(argText(en), argText({ args })) ? null : { args };
  }
  return null;
}

// ---- the map ----

const cache = new WeakMap();

/** Every English script's Russian lines, built once per store. */
function buildAll(store) {
  const maps = new Map();
  for (const [stem] of store.copies.en.scripts) {
    const A = store.script('en', stem).instructions;
    const B = store.script('ru', stem)?.instructions;
    const ru = {};
    const pairs = B ? align(A, B) : [];
    for (const [i, j] of pairs) {
      const e = entryOf(A[i], B[j]);
      if (e) ru[i] = e;
    }
    const paired = new Set(pairs.map((p) => p[0]));
    const lost = A.map((_, n) => n).filter((n) => !paired.has(n));
    for (const n of lost) if (ARG_WORDS.has(A[n].word)) ru[n] = { skip: true };
    maps.set(stem, { ru, lost: lost.length, lostText: lost.filter((n) => isText(A[n])).map((n) => A[n].line) });
  }
  return maps;
}

/** The Russian lines of English script `stem`: { ru, lost, lostText: [line] }, or null. */
export function lineMap(store, stem) {
  if (!cache.has(store)) cache.set(store, buildAll(store));
  return cache.get(store).get(stem.toLowerCase()) || null;
}

/**
 * An English script with its Russian lines, its Japanese ones when the PS2 files are there (japanese.mjs), its
 * Spanish ones when the Spanish scripts are (spanish.mjs), its Portuguese ones when the Portuguese maps are
 * (portuguese.mjs), and the PSP translation's English when the PSP file is (english.mjs), as the page and the
 * headless player load it.
 */
export function scriptWithLines(store, stem) {
  const parsed = store.script('en', stem);
  if (!parsed) return null;
  const map = lineMap(store, stem);
  const ja = japaneseLines(store, stem);
  const es = spanishLines(store, stem);
  const pt = portugueseLines(store, stem);
  const lines = { ru: map ? map.ru : {}, ...(ja ? { ja: ja.ja } : {}), ...(es ? { es: es.es } : {}), ...(pt ? { pt: pt.pt } : {}) };
  const en = englishLines(store, stem)?.en;
  if (!en || !Object.keys(en).length) return { ...parsed, lines };
  // English is the PSP translation's text (english.mjs), put in the instructions themselves: they are what the
  // page shows in English. A line another language took from the Windows English, having none of its own that
  // differs, keeps that.
  const own = (x) => (x.op === 'assign' ? { expr: x.expr } : { args: x.args });
  for (const l of Object.keys(lines)) {
    lines[l] = { ...lines[l] };
    for (const i of Object.keys(en)) if (!lines[l][i]) lines[l][i] = own(parsed.instructions[i]);
  }
  const instructions = parsed.instructions.map((x, i) => {
    const e = en[i];
    if (!e) return x;
    return e.expr !== undefined ? { ...x, expr: e.expr, word: e.expr } : { ...x, args: e.args };
  });
  return { ...parsed, instructions, lines };
}
