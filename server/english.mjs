// The English lines of each script, from the PSP edition's English translation (server/psp.mjs).
// English runs the Windows English copy's scripts, as Russian and Japanese do, each text line carrying the PSP
// translation's words in place of that copy's own:
//
//   englishLines(store, stem) → { en: { [instruction index]: { args } | { expr } }, kept, emptied, joined, moved,
//                                 unplaced }
//
// Text only: prints, choices and text assignments. The PSP edition is the PS2 edition's staging, so nothing else is
// taken from it; pictures, sounds and timing stay the Windows copy's.
//
// Pairing. Lines are paired by the longest common run of instructions (line-map.mjs's align), a print that starts a
// box told from one that goes on in it, so that a box with fewer prints on one side is not paired across into the
// next. Prints left over on both sides between the same two pairs are then paired in order (a box the PSP clears
// for and the Windows script doesn't, or the other way). Then, line by line:
//
//   shape     the PSP text keeps its own clears (`@c`): they are the PS2 script's, and the Japanese has them at
//             the same prints. One the Japanese has not got, that would take away text the player was given no
//             click to read, becomes a space (the speaker's name dropped when he is already the one speaking)
//             or a new row.
//   emptied   a Windows box often has more prints than the PSP has (one sentence cut in three for the voice's
//             timing, where the PSP has it in two). The prints left without a PSP line print nothing, so the box
//             holds the PSP text alone and never a piece of the old translation beside it.
//   joined    a PSP print with no Windows print of its own goes on the end of the PSP print before it; one that
//             has no print before it in the same speech has no place and is left out (`unplaced`).
//   written   a box none of whose prints has a PSP line, and the scripts the PSP edition does otherwise
//             (EN_KEPT_SCRIPTS), would keep the Windows English: the port writes those lines itself (EN_WRITTEN),
//             so no line of the Windows copy's translation is shown, and `kept` comes out empty.
//
// Rewording. A line game-data/psp/edits.json has (psp.mjs, readEdits) shows that file's text in place of the PSP's.
// It goes in once the rules above have settled which prints show what and where the window clears, and before the
// rows are broken, so a reworded line needs no breaks of its own. What the port writes itself (EN_WRITTEN) is
// changed there, not in that file.
//
// Rows. The PSP text is broken (`@n`) for a screen that holds some 55 letters to a row; the Windows window holds 41
// columns and breaks a longer row mid-word. So each box is broken again for 41: a PSP break that only kept a row
// inside the PSP's width becomes a space, one that ended a row short of it on purpose stays, and a new break goes
// in before each word that would pass the 41st column. The page then wraps these rows for the letters it draws
// (public/js/reflow.js), which reads rows ended at the window's width.
//
// `''` in the PSP text is a double quotation mark, which its script language has no other way to write.
import { STRING } from './script-parser.mjs';
import { align, alignKeys, isText, isTextAssign, keyOf } from './line-map.mjs';
import { japaneseLines } from './japanese.mjs'; // which imports this: both are used only once loaded
import { editsFile } from './psp.mjs';

/** The PSP edition's name for a script, where it is not the Windows copy's. */
export const PSP_NAME = { t1101: 't0101', t1102: 't0102' };

/** A Windows script the PSP edition has as several: its parts, in the order their lines come in the Windows one. */
export const PSP_PARTS = { t1502: ['t1511', 't1512'] };

/** Scripts the PSP edition has no lines for: the port writes theirs (EN_WRITTEN). */
export const EN_KEPT_SCRIPTS = {
  tsystem: 'The save, load and quit messages of the Windows panel, which the PSP edition has no like of.',
  talbum: 'The album\'s three prompts, written for the Windows mouse.',
  t9999: 'The last menu: the PSP edition asks whether to save there, the Windows copy whether to start again or leave.',
};

/** Windows lines paired by hand with a PSP line, given by number, where the scripts' shapes leave a choice of two. */
export const EN_PAIRED = [
  {
    script: 't1202', line: 1744, psp: 1178, text: 'music shop',
    reason: 'The PSP edition has no lines for the book Kaworu points out next; this is the line before them, not the one after.',
  },
];

/**
 * Menus whose options the PSP script has in another order than the Windows one, which decides by an option's
 * number what follows: `order` is, for each Windows option, the PSP option that says it.
 */
export const EN_ORDER = [
  // the Windows copy's ending patch asks Ayanami first; the PSP, as the PS2, Asuka
  { script: 't8101', line: 1107, order: [2, 1], text: 'Ayanami' },
];

// Lines the port writes, where the PSP script is made another way and its lines don't fit the Windows one's.
const s = (text) => ({ type: STRING, text });
const w = (text) => ({ type: 1, text });
const YES_NO = [s('Yes'), s('No')];
export const EN_WRITTEN = [
  // The Windows script says the line once for each visit in a loop and then counts them; the PSP has a print for
  // each of the first six visits, all of them made of this one sentence.
  { script: 't3104', line: 684, args: [s('@c')] },
  { script: 't3104', line: 686, args: [s("I mustn't run away... ")] },
  { script: 't3104', line: 689, args: [s("I mustn't run away...")] },
  { script: 't3104', line: 691, args: [s(' (x'), w('countSchool[4]'), s(')')] },
  // The PSP script says "I need to find... " and then the names of those not yet told; the Windows one, as the
  // Japanese, says the names and then what to do about them, and has no print before the names.
  { script: 't2103', line: 679, args: [s('@cWho\'s left? ')] },
  { script: 't2103', line: 717, args: [s('Asuka')] },
  { script: 't2103', line: 722, args: [s('... ')] },
  { script: 't2103', line: 723, args: [s('Ayanami')] },
  { script: 't2103', line: 728, args: [s('... ')] },
  { script: 't2103', line: 729, args: [s('Kaworu-kun')] },
  { script: 't2103', line: 734, args: [s('... ')] },
  { script: 't2103', line: 735, args: [s('Toji')] },
  { script: 't2103', line: 737, args: [s('...@nI need to find them.')] },
  // The Windows script, as the Japanese, has the name three times over, spelt three ways; the PSP has one line
  // in their place. It is the first; the other two spellings are from the Japanese.
  { script: 't1401', line: 1072, args: [s('@cOr was it Veethoben...?')] },
  { script: 't1401', line: 1074, args: [s('@cOr maybe Veethoven...?')] },
  // Lines the PSP edition has not got, from the Japanese: a book Kaworu points out, with its author's name
  // blanked as in every edition; a cry; a play on Asuka's name and the Asuka period.
  { script: 't1202', line: 1753, args: [s('@cKaworu: Look, ')] },
  { script: 't1202', line: 1755, args: [s('○')] },
  { script: 't1202', line: 1757, args: [s('○')] },
  { script: 't1202', line: 1759, args: [s('○')] },
  { script: 't1202', line: 1761, args: [s('○')] },
  { script: 't1202', line: 1763, args: [s('-sensei\'s book.')] },
  { script: 't1202', line: 1765, args: [s('@nA new one has come out.')] },
  { script: 't1202', line: 1768, args: [s('@cKaworu-kun sure has a sharp eye.')] },
  { script: 't2204', line: 914, args: [s('@c!')] },
  { script: 't3201', line: 1492, args: [s('@cAsuka cuisine... Sounds like some ancient@ndish from the Asuka period.')] },
  // The system panel's messages, the album's prompts and the last menu (EN_KEPT_SCRIPTS).
  { script: 'tsystem', line: 60, args: [s('@cSave in slot 0'), w('syspanel.number'), s('?')] },
  { script: 'tsystem', line: 62, args: YES_NO },
  { script: 'tsystem', line: 70, args: [s('@cSaved in slot 0'), w('syspanel.number'), s('.')] },
  { script: 'tsystem', line: 83, args: [s('@cLoad slot 0'), w('syspanel.number'), s('?')] },
  { script: 'tsystem', line: 85, args: YES_NO },
  { script: 'tsystem', line: 91, args: [s('@cSlot 0'), w('syspanel.number'), s(' loaded.')] },
  { script: 'tsystem', line: 117, args: [s('@cErase slot 0'), w('syspanel.number'), s('?')] },
  { script: 'tsystem', line: 119, args: YES_NO },
  { script: 'tsystem', line: 131, args: [s('@cSlot 0'), w('syspanel.number'), s(' erased.')] },
  { script: 'tsystem', line: 146, args: [s('@cQuit the game?')] },
  { script: 'tsystem', line: 148, args: YES_NO },
  { script: 'tsystem', line: 165, args: [s('@cGoodbye. Thank you for playing.')] },
  { script: 'talbum', line: 55, args: [s('@cRight-click to stop.')] },
  { script: 'talbum', line: 60, args: [s('@cLeft-click to close.')] },
  { script: 'talbum', line: 558, args: [s('@cClick for more Pen Pens.')] },
  { script: 't9999', line: 14, args: [s('Back to the start'), s('Quit')] },
];

/** The window's columns in English (public/js/core/charset.js, LINE_COLUMNS). */
const COLUMNS = 41;
/** The rows the window holds (public/js/core/text-window.js, ROWS). */
const ROWS = 4;
const LEAD = /^(?:\s*@[cn])*\s*/;
const SPEAKER = /^\p{L}[\p{L}\p{M}'’.\-]{0,15}(?: [\p{L}\p{M}'’.\-&]{1,15}){0,2}: /u;
const BREAKS_BOX = new Set(['text.open', 'text.close', 'text.clear']);
/** What may send the script another way between two prints. */
const BRANCHES = new Set(['if', 'else', 'loop', 'call', 'goto', 'return', 'load']);

/** What ends a stretch of prints that are shown together: the window opened or closed, a choice, a way out. */
const ENDS_STRETCH = new Set(['text.open', 'text.close', 'text.clear', 'select', 'select.ic', 'select.goto', 'return', 'goto', 'load']);

const columns = (text) => [...text].reduce((n, ch) => n + (ch.codePointAt(0) < 0x80 ? 1 : 2), 0);
const quotes = (text) => text.replaceAll("''", '"');
const textOf = (args) => args.map((a) => a.text).join('');
/** Whether an argument is text: a string, or one left unclosed, which the reader takes for a word. */
const isTextArg = (a) => a.type === STRING || !/^[\w.[\]]+$/.test(a.text);
/** A print's arguments as one string where they are all text, else null (a variable printed: print c1). */
const asText = (args) => (args.length > 0 && args.every(isTextArg) ? quotes(textOf(args)) : null);

/**
 * One box's texts broken again for the window's columns. `texts`: each print's text in order, '' for a print that
 * prints nothing. Returns the same number of texts.
 */
export function rebreak(texts) {
  // 1. the PSP's breaks: a space where the row only ran out of the PSP's width, kept where it stopped short
  const all = texts.join('\u0000');
  let row = 0;
  let soft = '';
  for (let k = 0; k < all.length; k++) {
    const ch = all[k];
    if (ch === '\u0000') {
      soft += ch;
      continue;
    }
    if (ch === '@' && (all[k + 1] === 'c' || all[k + 1] === 'n')) {
      const next = /^[\u0000 ]*([^\s\u0000@]*)/.exec(all.slice(k + 2))[1];
      const before = soft.replaceAll('\u0000', '');
      const first = row === 0 || /@[cn]$/.test(before);
      if (all[k + 1] === 'n' && !first && next && row + 1 + columns(next) > COLUMNS) {
        soft += /[ \u0000]$/.test(soft) && / $/.test(before) ? '' : ' ';
        row += 1;
      } else {
        soft += `@${all[k + 1]}`;
        row = 0;
      }
      k++;
      continue;
    }
    soft += ch;
    row += columns(ch);
  }
  // 2. new breaks: before each word that would pass the last column. A box that would need more rows that way
  // than the window has gets none: the window fills each row to its last column, the page joins a word cut by
  // that back together (public/js/reflow.js), and the box is on screen whole and not scrolled past its first row.
  const lay = (breaks) => {
    const out = [];
    let col = 0;
    let gap = 0; // spaces waiting for the word after them
    let begun = false; // false at the head of the run, where the column is the script's to know
    let rows = 1;
    let most = 1;
    for (const text of soft.split('\u0000')) {
      let s = '';
      for (const token of text.split(/(@[cn]| +)/)) {
        if (!token) continue;
        if (token[0] === ' ') {
          gap += token.length;
          continue;
        }
        if (token === '@c' || token === '@n') {
          s += token;
          col = 0;
          gap = 0;
          rows = token === '@c' ? 1 : rows + 1;
        } else {
          const w = columns(token);
          const lead = col > 0 || gap > 1 || !begun ? gap : 0;
          if (breaks && col > 0 && col + gap + w > COLUMNS) {
            s += `@n${token}`;
            col = w;
            rows++;
          } else {
            s += ' '.repeat(lead) + token;
            col += lead + w;
            while (col > COLUMNS) { // the window's own wrap
              col -= COLUMNS;
              rows++;
            }
          }
          gap = 0;
        }
        begun = true;
        most = Math.max(most, rows);
      }
      out.push(s);
    }
    // spaces left at the run's end stand before what the script goes on to print in the same row: "Uh-oh... "
    out[out.length - 1] += ' '.repeat(gap);
    return { out, most };
  };
  const broken = lay(true);
  return broken.most > ROWS ? lay(false).out : broken.out;
}

/**
 * Which prints start a box: Set(index). One that starts `@c`, and the first after the window opens, closes or is
 * cleared, after a label and after a choice.
 */
function boxStarts(parsed) {
  const labelled = new Set(Object.values(parsed.labels));
  const starts = new Set();
  let fresh = true;
  parsed.instructions.forEach((x, i) => {
    if (labelled.has(i) || BREAKS_BOX.has(x.word) || x.word === 'select' || x.word === 'select.ic') fresh = true;
    if (x.word !== 'print') return;
    if (fresh || /^\s*@c/.test(textOf(x.args))) starts.add(i);
    fresh = false;
  });
  return starts;
}

const hasText = (x) => x.word === 'print' && asText(x.args) !== null && /\S/.test(asText(x.args).replace(/@[cn]/g, ''));

/**
 * Pairs [a, b] of two scripts' instructions by the longest common run, a print that starts a box told from one
 * that goes on in it; then the prints left over on both sides between the same two paired text lines, in order.
 */
function pairScripts(A, B) {
  const keys = (parsed) => {
    const starts = boxStarts(parsed);
    return parsed.instructions.map((x, i) => (x.word === 'print' ? `print|${starts.has(i) ? 'box' : 'on'}` : keyOf(x)));
  };
  return fillGaps(A.instructions, B.instructions, alignKeys(keys(A), keys(B)));
}

/** `pairs` with the prints left over on both sides between two paired text lines paired in order. */
function fillGaps(A, B, pairs) {
  const out = [];
  let i0 = 0;
  let j0 = 0;
  const gap = (i, j) => {
    const left = [];
    const right = [];
    for (let k = i0; k < i; k++) if (hasText(A[k]) && !taken.a.has(k)) left.push(k);
    for (let k = j0; k < j; k++) if (hasText(B[k]) && !taken.b.has(k)) right.push(k);
    for (let k = 0; k < Math.min(left.length, right.length); k++) out.push([left[k], right[k]]);
  };
  const taken = { a: new Set(pairs.map((p) => p[0])), b: new Set(pairs.map((p) => p[1])) };
  for (const [i, j] of pairs) {
    if (isText(A[i])) {
      gap(i, j);
      i0 = i + 1;
      j0 = j + 1;
    }
    out.push([i, j]);
  }
  gap(A.length, B.length);
  return out.sort((x, y) => x[0] - y[0]);
}

/** Each label's stretch of a script: Map(name → [first index, the index after its last]). */
function blocks(parsed) {
  const at = Object.entries(parsed.labels).sort((x, y) => x[1] - y[1]);
  return new Map(at.map(([name, i], k) => [name, [i, k + 1 < at.length ? at[k + 1][1] : parsed.instructions.length]]));
}

/**
 * The PSP lines of a Windows script the PSP edition has as several (PSP_PARTS), paired label by label: a label's
 * stretch with the first part's, or, where the Windows stretch has as many text lines as all the parts' together,
 * with each part's in turn (t1502's remarks, four to a room: the first two in t1511, the last two in t1512).
 * Returns the parts' instructions as one list, and the pairs into it.
 */
function pairParts(en, parts) {
  const E = en.instructions;
  const P = parts.flatMap((p) => p.instructions);
  const base = parts.map((_, k) => parts.slice(0, k).reduce((n, p) => n + p.instructions.length, 0));
  const texts = (list, [from, to]) => list.slice(from, to).map((x, k) => [x, from + k]).filter(([x]) => isText(x) && (x.word !== 'print' || hasText(x)));
  const pairs = [];
  const unused = new Set(); // the lines of a part's stretch that another part's was taken for
  const partBlocks = parts.map(blocks);
  for (const [label, range] of blocks(en)) {
    const mine = texts(E, range);
    if (!mine.length) continue;
    const theirs = parts.map((p, k) => (partBlocks[k].has(label) ? texts(p.instructions, partBlocks[k].get(label)).map(([x, j]) => [x, base[k] + j]) : []));
    const all = theirs.flat();
    const one = theirs.find((t) => t.length) || [];
    const kind = (x) => (x.word === 'print' || isTextAssign(x) ? 'text' : x.word);
    const fits = (list) => list.length === mine.length && list.every(([x], k) => kind(x) === kind(mine[k][0]));
    if (fits(one)) {
      one.forEach(([, j], k) => pairs.push([mine[k][1], j]));
      for (const [, j] of all) if (!one.some((o) => o[1] === j)) unused.add(j);
    }
    else if (fits(all)) all.forEach(([, j], k) => pairs.push([mine[k][1], j]));
    else {
      // a stretch of different make: by its instructions, as a whole script is
      const k = theirs.findIndex((t) => t.length);
      if (k < 0) continue;
      const slice = (parsed, [from, to]) => ({ instructions: parsed.instructions.slice(from, to), labels: {} });
      const there = partBlocks[k].get(label);
      for (const [i, j] of pairScripts(slice(en, range), slice(parts[k], there))) pairs.push([range[0] + i, base[k] + there[0] + j]);
    }
  }
  return { P, unused, pairs: pairs.sort((x, y) => x[0] - y[0]) };
}

/**
 * The PSP instructions for a Windows script and the pairs [windows index, psp index]. By way of the PS2 script
 * where the Japanese files are there: the PSP edition is the PS2 edition's scripts with the text translated, and
 * the two differ in a handful of lines, where the Windows script differs from both in hundreds; and the Windows
 * lines are paired with the PS2 ones already (server/japanese.mjs).
 */
function pairsOf(store, stem, psp) {
  const en = store.script('en', stem);
  if (PSP_PARTS[stem]) return { ...pairParts(en, PSP_PARTS[stem].map((s) => psp.scripts.get(s))), labels: {} };
  const there = psp.scripts.get(PSP_NAME[stem] || stem);
  if (!there) return null;
  const E = en.instructions;
  const P = there.instructions;
  const ja = store.japanese()?.scripts.get(stem);
  if (!ja) return null; // paired directly the lines slide across boxes: no PSP text without the PS2 scripts
  const viaJa = new Map(pairScripts(ja, there));
  let pairs = align(E, ja.instructions).filter(([i, j]) => isText(E[i]) && viaJa.has(j) && E[i].word === P[viaJa.get(j)].word).map(([i, j]) => [i, viaJa.get(j)]);
  for (const h of EN_PAIRED.filter((x) => x.script === stem)) {
    const i = E.findIndex((x) => x.line === h.line);
    const j = P.findIndex((x) => x.line === h.psp);
    if (i < 0 || j < 0 || !textOf(P[j].args).includes(h.text)) throw new Error(`EN_PAIRED ${stem}:${h.line}: PSP line ${h.psp} is ${j < 0 ? 'not there' : textOf(P[j].args)}`);
    pairs = [...pairs.filter((x) => x[0] !== i && x[1] !== j), [i, j]].sort((x, y) => x[0] - y[0]);
  }
  return { P, labels: there.labels, pairs: fillGaps(E, P, pairs) };
}

const cache = new WeakMap();

function buildAll(store) {
  const psp = store.psp();
  // the lines are paired by way of the PS2 scripts: without them English stays the Windows copy's
  if (!psp || !store.japanese()) return null;
  const maps = new Map();
  for (const stem of psp.edits.keys()) if (!store.copies.en.scripts.has(stem)) throw new Error(`${editsFile()}: there is no script ${stem}`);
  for (const [stem] of store.copies.en.scripts) {
    const parsed = store.script('en', stem);
    const E = parsed.instructions;
    const found = EN_KEPT_SCRIPTS[stem] ? null : pairsOf(store, stem, psp);
    const P = found?.P;
    const en = {};
    const report = { kept: [], emptied: [], joined: [], moved: [], unplaced: [] };
    const own = EN_WRITTEN.filter((x) => x.script === stem);
    const edits = new Map(psp.edits.get(stem)); // the script's reworded lines, each taken out as it is put in
    /** A line's reworded text, or a menu's where `options` is how many it has; undefined where it has none that fits. */
    const reworded = (x, options = 0) => {
      const t = edits.get(x.line);
      if (own.some((h) => h.line === x.line) || (options ? !Array.isArray(t) || t.length !== options : typeof t !== 'string')) return undefined;
      edits.delete(x.line);
      return t;
    };
    const written = () => {
      for (const h of own) {
        const i = E.findIndex((x) => x.line === h.line);
        if (i < 0 || !isText(E[i]) || E[i].op === 'assign') throw new Error(`EN_WRITTEN ${stem}:${h.line} is not a print or a menu`);
        en[i] = { args: h.args };
        report.kept = report.kept.filter((line) => line !== h.line);
      }
      // this runs last: a reworded line still here has found no line to go to
      for (const line of edits.keys()) throw new Error(`${editsFile()}: ${stem}:${line} is not a line of the translation's, or not a menu with as many options`);
    };
    if (!P) {
      report.kept = E.filter(isText).map((x) => x.line);
      written();
      maps.set(stem, { en, ...report, whole: true });
      continue;
    }
    const pairs = found.pairs.filter(([i]) => isText(E[i]));
    const pOf = new Map(pairs);
    // choices and text assignments: the PSP line's, where it is the same kind of line with as many options
    for (const [i, j] of pairs) {
      if (E[i].word === 'print') continue;
      if (isTextAssign(E[i])) {
        // t1502's remarks are text variables in the Windows script and prints in the PSP's
        const said = P[j].word === 'print' ? rebreak([reworded(E[i]) ?? asText(P[j].args).replace(LEAD, '')])[0] : null;
        en[i] = { expr: said === null ? P[j].expr : `${E[i].expr.split('=')[0]}="${said.replaceAll('"', "'")}"` };
      }
      else if (P[j].args.length === E[i].args.length) {
        const args = P[j].args.map((a) => ({ ...a, text: quotes(a.text).trimEnd() }));
        const turned = EN_ORDER.find((h) => h.script === stem && h.line === E[i].line);
        if (turned && !args[turned.order[0] - 1].text.includes(turned.text)) throw new Error(`EN_ORDER ${stem}:${turned.line}: the PSP options are ${args.map((a) => a.text).join(' | ')}`);
        const shown = turned ? turned.order.map((n) => args[n - 1]) : args;
        const options = reworded(E[i], shown.length);
        en[i] = { args: options ? shown.map((a, k) => ({ ...a, text: options[k] })) : shown };
      }
    }
    // a PSP print with no Windows print of its own goes on the PSP print before it in the same stretch (the window
    // not opened or closed between them, no choice, label or way out); else it has no place
    const paired = new Set(pairs.map((p) => p[1]));
    const pspLabels = new Set(PSP_PARTS[stem] ? [] : Object.values(found.labels));
    const text = new Map(); // PSP print index → its text, with what was joined on
    let last = -1;
    P.forEach((x, j) => {
      if (pspLabels.has(j) || ENDS_STRETCH.has(x.word)) last = -1;
      if (x.word !== 'print') return;
      const t = asText(x.args);
      if (paired.has(j)) {
        if (t !== null) text.set(j, t);
        last = t !== null ? j : -1;
      } else if (t !== null && hasText(x)) {
        if (last >= 0) {
          text.set(last, text.get(last) + t);
          report.joined.push(x.line);
        } else if (!found.unused?.has(j)) report.unplaced.push(x.line);
      }
    });
    // the Windows boxes, for what the PSP edition has no line for: a box none of whose prints has one keeps the
    // Windows English, and a print without one in a box that has some prints nothing
    const starts = boxStarts(parsed);
    const labelled = new Set(Object.values(parsed.labels));
    const fate = new Map(); // print index → its PSP text, '' (emptied) or null (kept)
    let box = [];
    const settle = () => {
      const got = box.map((i) => (pOf.has(i) ? text.get(pOf.get(i)) ?? null : null));
      const some = got.some((t) => t !== null);
      box.forEach((i, k) => {
        fate.set(i, got[k] ?? (some ? '' : null));
        if (got[k] === null) report[some ? 'emptied' : 'kept'].push(E[i].line);
      });
      box = [];
    };
    E.forEach((x, i) => {
      if (x.word !== 'print' || asText(x.args) === null) return; // a print of variables alone (print c1) stays
      if (starts.has(i)) settle();
      box.push(i);
    });
    settle();
    // The text as the PSP has it, clears and all: it is the PS2 script's shape, and the Japanese clears at the same
    // prints (a speech that is timed to its voice clears after a pause, with no click). But for a clear the
    // Japanese has not got either, that would take away text the player was given no click to read, where the
    // Windows text went on in the same box: that one becomes a space, the speaker's name dropped when he is the
    // one already speaking, or else a new row.
    const ja = japaneseLines(store, stem)?.ja;
    const jaClears = (i) => Boolean(ja?.[i]?.args) && /^\s*(?:@n\s*)*@c/.test(textOf(ja[i].args));
    let run = []; // the prints since the window was last opened or closed, whose rows run on from one to the next
    let unread = false; // text shown since the last click or clear
    let speaker = null;
    const flush = () => {
      if (!run.length) return;
      rebreak(run.map((r) => r.text)).forEach((t, k) => {
        if (run[k].i >= 0) en[run[k].i] = { args: [{ text: t, type: STRING }] };
      });
      run = [];
    };
    let depth = 0;
    E.forEach((x, i) => {
      if (labelled.has(i) || BREAKS_BOX.has(x.word) || x.word === 'select' || x.word === 'select.ic') {
        flush();
        unread = false;
      }
      // rows are counted along one path through the script only: a print that some condition decides on starts
      // at a column nobody knows, and is left to the window, which wraps what runs past its side
      if (BRANCHES.has(x.word) || (x.word === 'print' && x.indent !== depth)) flush();
      if (x.word === 'print') depth = x.indent;
      if (x.word === 'text.wait') unread = false;
      if (x.word === 'print' && asText(x.args) === null && run.length) run.push({ i: -1, text: '00' }); // a number
      if (!fate.has(i)) return;
      let t = fate.get(i);
      if (t === null) { // kept: the Windows line as it is, and the rows before it are done
        flush();
        unread = true;
        return;
      }
      const lead = LEAD.exec(t)[0];
      const named = SPEAKER.exec(t.slice(lead.length))?.[0] ?? null;
      if (/@c/.test(lead) && unread && !/^\s*@c/.test(textOf(x.args)) && !jaClears(i)) {
        const same = named !== null && named === speaker;
        const before = run.map((r) => r.text).join('');
        t = (same ? (/\s$/.test(before) ? '' : ' ') : '@n') + t.slice(lead.length + (same ? named.length : 0));
        report.moved.push(x.line);
      } else if (/@c/.test(lead)) speaker = null;
      if (named) speaker = named;
      t = reworded(x) ?? t;
      if (/\S/.test(t.replace(/@[cn]/g, ''))) unread = true;
      run.push({ i, text: t });
    });
    flush();
    written();
    // what the Windows line already says needs no entry
    for (const [i, e] of Object.entries(en)) {
      const same = e.expr !== undefined ? e.expr === E[i].expr : JSON.stringify(e.args.map((a) => [a.text, a.type])) === JSON.stringify(E[i].args.map((a) => [a.text, a.type]));
      if (same) delete en[i];
    }
    E.forEach((x, i) => {
      if (isText(x) && x.word !== 'print' && !(pOf.has(i) && (isTextAssign(x) || P[pOf.get(i)].args.length === x.args.length))) report.kept.push(x.line);
    });
    maps.set(stem, { en, ...report });
  }
  return maps;
}

/**
 * The PSP translation's lines for English script `stem`: { en, kept, emptied, joined, moved }, the last four the
 * Windows lines (PSP lines for `joined`) each rule above applied to; or null (no such script, or no PSP files).
 */
export function englishLines(store, stem) {
  if (!cache.has(store)) cache.set(store, buildAll(store));
  return cache.get(store)?.get(stem.toLowerCase()) || null;
}
