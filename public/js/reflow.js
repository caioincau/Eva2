// The text window's lines, wrapped for the letters they are drawn in.
//
// The original draws every letter in a cell of one width, and its window holds 41 of them to a line (38 in the
// Russian copy). The English, Russian and Spanish scripts are written for that: each line of a paragraph is ended by
// hand (`@n`) where the next word would pass the 41st cell. The port's letters are a present-day face's, each as wide as
// it is, and a line of 38 of them ends two thirds of the way across the window. So for those languages the
// window's rows are put back into the paragraphs they were written as and wrapped again by the width the letters
// have. Japanese is left as the original lays it out: its letters are widened to the original's cells (render.js),
// and a full line fills the window.
//
// What is kept: a row that starts with a speaker's name, a row after an empty one, and a row after one that was
// ended well short of the window's width (the script ended it there on purpose). A row the original itself had to
// start mid-word (a line with no `@n` that ran past the 41st cell) is joined on with no space.
import { columnsOf, LINE_COLUMNS } from './core/charset.js';

/** How far short of the window's columns a row may stop and still count as ended by the window, not by the script. */
const SLACK = 9;
/** A speaker's name at the head of a row: one to three words and a colon, as "Shinji: " and "Пожилой учитель: ". */
const SPEAKER = /^\p{L}[\p{L}\p{M}'’.\-]{0,15}(?: [\p{L}\p{M}'’.\-]{1,15}){0,2}: /u;

/** Split a speaker heading from the log, keeping Japanese quotation marks with the speech. */
export function dialogue(row, lang) {
  const prefix = lang === 'ja' ? row.match(/^[\p{L}\p{M}々・ー]{1,16}(?=「)/u) : row.match(SPEAKER);
  if (!prefix) return { text: row };
  return { speaker: prefix[0].replace(/: $/, ''), text: row.slice(prefix[0].length) };
}

/** Whether text in `lang` is wrapped again: where its letters are not the original's cells. */
export const reflows = (lang) => lang === 'en' || lang === 'ru' || lang === 'es' || lang === 'pt';

/**
 * Whether row `next` goes on the paragraph that row `prev` is in: `prev` was ended because the first word of
 * `next` would not have fitted the window's columns, or nearly so, and `next` is not another speaker's.
 */
export function runsOn(prev, next, lang) {
  const a = prev.trimEnd();
  const b = next.trimStart();
  if (!a || !b || SPEAKER.test(b)) return false;
  const first = b.split(' ')[0];
  const columns = LINE_COLUMNS[lang] ?? 41;
  return columnsOf(a, lang) + 1 + columnsOf(first, lang) > columns - SLACK;
}

/** A print's rows (`\n` between them) with those that run on joined: for the log. */
export function unwrap(text, lang) {
  if (!reflows(lang)) return text;
  const rows = text.split('\n');
  let out = rows[0];
  for (let k = 1; k < rows.length; k++) {
    if (runsOn(rows[k - 1], rows[k], lang)) out += (/\s$/.test(out) || /^\s/.test(rows[k]) ? '' : ' ') + rows[k];
    else out += `\n${rows[k]}`;
  }
  return out;
}

/**
 * The window's rows wrapped again. `rows`: [{ text, wrap }], what each of the window's rows shows so far, `wrap`
 * set on one the original started mid-word; `ahead`: the rest of the word being typed on the last row, not yet
 * shown, so a word is on its line from its first letter and never jumps to the next as it grows; `fits(text)`:
 * whether that much is no wider than a line; `most`: the rows the window holds.
 * Returns the lines to draw, top down, or null where the rows should be drawn as they are (wrapped again they would
 * not fit the window).
 */
export function flow(rows, ahead, lang, fits, most) {
  // the paragraphs: each the text shown, and after the last the word still to come
  const paras = [];
  rows.forEach((row, k) => {
    const last = k === rows.length - 1;
    const whole = last ? row.text + ahead : row.text;
    const prev = k > 0 ? rows[k - 1].text : '';
    const para = paras[paras.length - 1];
    if (k > 0 && row.wrap && prev && row.text) para.text += row.text;
    else if (k > 0 && runsOn(prev, whole, lang)) para.text += (/\s$/.test(para.text) || /^\s/.test(row.text) ? '' : ' ') + row.text;
    else paras.push({ text: row.text });
  });
  const lines = [];
  paras.forEach((para, n) => {
    const shown = para.text.length;
    const text = n === paras.length - 1 ? para.text + ahead : para.text;
    let start = 0;
    let end = 0; // the line so far is text[start, end)
    for (const m of text.matchAll(/\S+|\s+/g)) {
      const word = m[0];
      const blank = !word.trim();
      if (!blank && end > start && text.slice(start, end).trim() && !fits(text.slice(start, end) + word)) {
        lines.push(text.slice(start, Math.min(end, shown)).trimEnd());
        start = m.index;
      }
      end = m.index + word.length;
    }
    lines.push(text.slice(start, Math.min(end, shown)).trimEnd());
  });
  return lines.length > most ? null : lines;
}

/**
 * `text` broken into lines no wider than `maxW` at the font `g` has: at spaces, or anywhere in Japanese. A run with
 * no space in it that is wider than a line by itself is broken between letters too: Japanese with a space or two
 * in it, which would else go off the side of a narrow window.
 */
export function wrap(g, text, maxW) {
  const out = [];
  const wide = (s) => g.measureText(s).width > maxW;
  for (const para of String(text).split('\n')) {
    const spaced = para.includes(' ');
    const words = spaced ? para.split(' ') : [...para];
    let line = '';
    for (const w of words) {
      const next = line ? (spaced ? `${line} ${w}` : line + w) : w;
      if (line && wide(next)) {
        out.push(line);
        line = w;
      } else line = next;
      if (spaced && line === w) { // the run alone on its line: as much of it to a line as fits
        let letters = [...line];
        while (letters.length > 1 && wide(line)) {
          let n = letters.length - 1;
          while (n > 1 && wide(letters.slice(0, n).join(''))) n--;
          out.push(letters.slice(0, n).join(''));
          letters = letters.slice(n);
          line = letters.join('');
        }
      }
    }
    out.push(line);
  }
  return out;
}
