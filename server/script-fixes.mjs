// Fixes to the original scripts, applied to the decrypted bytes before they are parsed. The game's files are left
// as they are. Each fix names the exact line it replaces: if that line is not there, the fix fails, and
// `npm run verify` says so.
import { decodeText } from './decoders.mjs';
import { splitLines } from './script-parser.mjs';

export const SCRIPT_FIXES = [
  {
    lang: 'en',
    script: 't2203',
    line: 324,
    from: 'print"@cKensuke: We mustn\'t turn back. Let\'s keep@nmoving ahead.',
    to: 'print"@cKensuke: We mustn\'t turn back. Let\'s keep@nmoving ahead."',
    reason: 'The English patch left the quote open, so the original shows an error box and then "0" in the '
      + 'text window, with the voice playing (PLAN.md, Decision 6).',
  },
];

/** The byte length of the start of `lineBytes` that decodes to `chars`. */
function byteLengthOf(lineBytes, lang, chars) {
  for (let k = 0; k <= lineBytes.length; k++) {
    try {
      if (decodeText(lineBytes.subarray(0, k), lang) === chars) return k;
    } catch {
      // the cut falls inside a character
    }
  }
  throw new Error(`no byte boundary for ${JSON.stringify(chars)}`);
}

/** The line's bytes with `from` changed to `to`, where the change itself is ASCII. */
function encodeChange(lineBytes, lang, from, to) {
  let a = 0;
  while (a < from.length && a < to.length && from[a] === to[a]) a++;
  let b = 0;
  while (b < from.length - a && b < to.length - a && from[from.length - 1 - b] === to[to.length - 1 - b]) b++;
  const added = to.slice(a, to.length - b);
  if (/[^\x20-\x7e]/.test(from.slice(a, from.length - b) + added)) {
    throw new Error('a script fix may only change ASCII characters');
  }
  const head = byteLengthOf(lineBytes, lang, from.slice(0, a));
  const tail = byteLengthOf(lineBytes, lang, from.slice(0, from.length - b));
  return Buffer.concat([lineBytes.subarray(0, head), Buffer.from(added, 'latin1'), lineBytes.subarray(tail)]);
}

/**
 * Applies the fixes for one script to its decrypted bytes. Returns { bytes, applied: [fix], failed: [{ fix, found }] }.
 */
export function applyScriptFixes(lang, stem, bytes) {
  const fixes = SCRIPT_FIXES.filter((f) => f.lang === lang && f.script === stem);
  if (!fixes.length) return { bytes, applied: [], failed: [] };
  const { lines } = splitLines(bytes);
  const applied = [];
  const failed = [];
  const out = lines.map((l) => l);
  for (const fix of fixes) {
    const lineBytes = lines[fix.line - 1];
    const found = lineBytes ? decodeText(lineBytes, lang) : null;
    if (found !== fix.from) {
      failed.push({ fix, found });
      continue;
    }
    out[fix.line - 1] = encodeChange(lineBytes, lang, fix.from, fix.to);
    applied.push(fix);
  }
  const crlf = Buffer.from('\r\n');
  const parts = [];
  out.forEach((l, k) => {
    parts.push(l);
    if (k < out.length - 1 || bytes.subarray(-2).equals(crlf)) parts.push(crlf);
  });
  return { bytes: Buffer.concat(parts), applied, failed };
}
