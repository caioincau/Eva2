// The text window counts bytes, not letters (docs/engine-spec.md, Text Window). The scripts reach the page as
// decoded text, so this turns text back into the engine's cells: what one cell holds and how many columns it
// takes, per copy.
//   en: Shift-JIS. A character is one cell, one column if it is one byte (ASCII, half-width katakana), else two.
//   ja: the same: the English copy's exe is the Japanese one, so Japanese lays out as the original does.
//   es: the same as en, so an accented letter, ñ, ¿ or ¡ counts two columns; its scripts are wrapped for that.
//   pt: the same as en, so an accented letter or ç counts two columns; the page wraps Portuguese again by width.
//   ru: Windows-1251 on test03_ru.exe. The cell split still pairs a byte in the Shift-JIS lead range with the
//       byte after it; the layout then draws each byte as a letter in a column of its own.
// `@c` and `@n` are codes; `@` before anything else takes a cell and shows nothing.

const LEAD = (b) => (b >= 0x81 && b <= 0x9f) || (b >= 0xe0 && b <= 0xfc);

let cp1251 = null;
/** Unicode character → its Windows-1251 byte. */
function cp1251Byte(ch) {
  if (!cp1251) {
    cp1251 = new Map();
    const dec = new TextDecoder('windows-1251');
    for (let b = 0; b < 256; b++) cp1251.set(dec.decode(new Uint8Array([b])), b);
  }
  return cp1251.get(ch) ?? 0x3f;
}

const sjisCols = (ch) => {
  const c = ch.codePointAt(0);
  return c < 0x80 || (c >= 0xff61 && c <= 0xff9f) ? 1 : 2;
};

/**
 * The cells of `text` in `lang`: [{ kind: 'ch', text, cols } | { kind: 'clear' } | { kind: 'newline' } |
 * { kind: 'none' }].
 */
export function cellsOf(text, lang) {
  const chars = [...text];
  const out = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '@') {
      const next = chars[i + 1];
      i++;
      out.push(next === 'c' ? { kind: 'clear' } : next === 'n' ? { kind: 'newline' } : { kind: 'none' });
      continue;
    }
    if (lang === 'ru') {
      if (LEAD(cp1251Byte(ch)) && i + 1 < chars.length) {
        out.push({ kind: 'ch', text: ch + chars[i + 1], cols: 2 });
        i++;
      } else out.push({ kind: 'ch', text: ch, cols: 1 });
    } else out.push({ kind: 'ch', text: ch, cols: sjisCols(ch) });
  }
  return out;
}

/** The columns `text` takes on a line in `lang`: its bytes, as the window counts them. */
export function columnsOf(text, lang) {
  let n = 0;
  for (const ch of text) n += lang === 'ru' ? 1 : sjisCols(ch);
  return n;
}

/** Columns a line holds: 41, or 38 on the Russian exe (0x413089). */
export const LINE_COLUMNS = { en: 41, ru: 38, ja: 41, es: 41, pt: 41 };

/** Characters that may hang past the end of a line (`KINSOKU` in girl02.ini, the same in both copies). */
export const KINSOKU = ['、', '。', '」'];
