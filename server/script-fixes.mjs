// Fixes to the original scripts, applied to the decrypted bytes before they are parsed. The game's files are left
// as they are. Each fix names the exact line it replaces: if that line is not there, the fix fails, and
// `npm run verify` says so. What a fix puts in is ASCII, the same bytes in either copy's code page. A fix may also cut a script's last lines (`cut`, from a first line through the last,
// which must be the script's last) or leave a whole script out (`drop`).
import { decodeText } from './decoders.mjs';
import { splitLines } from './script-parser.mjs';

// The English copy carries a fan's "Kaworu-kun Ending Patch" (made over the English translation; its release post
// is linked in PLAN.md, Decision 3): a third answer at the climax, "Find Kaworu-kun", going to a scene its author put together from
// another scene and lines from other parts of the game. The game has no Kaworu ending, so the port leaves the
// patch out and the climax is the original's, as the Russian copy has it: two answers, kept in param[7] (PLAN.md,
// Decision 3).
const KAWORU_PATCH = 'The Kaworu-kun Ending Patch replaced the original climax: its two answers, kept in param[7], '
  + 'became three, the third going to the patch\'s scene (PLAN.md, Decision 3). This is the original, instruction for instruction '
  + 'as the Russian copy has it.';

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
  ...['en', 'ru'].flatMap((lang) => [1, 2, 3].map((k) => ({
    lang,
    script: 't1105',
    line: [984, 989, 994][k - 1],
    from: `if countSchool[10]=${k}`,
    to: `if countSchool[10]==${k}`,
    reason: 'The rooftop (#DLG_MG010) has a remark for each of the first visits, but the writers typed = for == in '
      + 'three of its tests, which this engine reads as true whatever the count (spec, Expressions), so the original '
      + 'shows the first three remarks in a row on every visit. Fixed, so each visit has its own (PLAN.md, Decision 5).',
  }))),
  ...[[622, ''], [634, '\t']].map(([line, indent]) => ({
    lang: 'en',
    script: 't2205',
    line,
    from: `${indent}print "坑道・ＭＭ０１１地点だ。@nフダが壊れてるけど……"`,
    to: `${indent}print "It's Tunnel Point MM011.@nThe sign's broken, though……"`,
    reason: 'The English patch left this line in Japanese, the one narration line it missed: at #MM017 in the mine '
      + 'shaft, on arriving and on Look. Put in English as the patch words the other points ("It\'s Tunnel Point '
      + 'MM012."), keeping its line break and "……"; the Russian copy has it translated (PLAN.md, Decision 7).',
  })),
  {
    lang: 'en',
    script: 't5101',
    line: 158,
    from: 'print"@cShinji: Shinji\'s mobile."',
    to: 'print"@cAsuka: Shinji\'s mobile."',
    reason: 'The English patch names Shinji for Asuka\'s answer at #c141: the voice before it, v14107, is hers, and the '
      + 'Russian copy and the PS2 edition name her (Аска, アスカ). Shinji has just said "Asuka\'s mobile is ringing"; '
      + 'she answers that it is his (PLAN.md, Decision 8).',
  },
  ...[
    [86, 'if select.number==3', 'if param[7]==1'],
    [87, '\tgoto start09', '\tload t8103'],
    [93, 'if select.number==2', ''],
    [94, '\tload t8102', ''],
    [100, 'load t8103', 'load t8102'],
    [1107, 'select "Take Ayanami and leave","Stay here with Asuka","Find Kaworu-kun"', 'select "Take Ayanami and leave","Stay here with Asuka"'],
    [1108, '', 'param[7]=select.number'],
  ].map(([line, from, to]) => ({ lang: 'en', script: 't8101', line, from, to, reason: KAWORU_PATCH })),
  {
    lang: 'en',
    script: 't8101',
    line: 1118,
    from: ';\tKaworu Ending',
    cut: [1116, 1342],
    reason: 'The Kaworu-kun Ending Patch\'s scene (#start09, headed "Kaworu Ending"), which the original doesn\'t have '
      + '(PLAN.md, Decision 3). The script then ends as the Russian copy\'s does.',
  },
  {
    lang: 'en',
    script: 't8104',
    line: 4,
    from: ';\tカヲル君と一緒',
    drop: true,
    reason: 'An earlier draft of the Kaworu-kun Ending Patch\'s scene, headed "カヲル君と一緒" (with Kaworu-kun): the '
      + 'same c136 and c137 with an older line or two, calling labels only t8103 has. No script loads it and the '
      + 'Russian copy hasn\'t got it (PLAN.md, Decision 3).',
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

/** The line's bytes with `from` changed to `to`, where what the change puts in is ASCII. */
function encodeChange(lineBytes, lang, from, to) {
  let a = 0;
  while (a < from.length && a < to.length && from[a] === to[a]) a++;
  let b = 0;
  while (b < from.length - a && b < to.length - a && from[from.length - 1 - b] === to[to.length - 1 - b]) b++;
  const added = to.slice(a, to.length - b);
  if (/[^\t\x20-\x7e]/.test(added)) throw new Error('a script fix may only put in ASCII characters');
  const head = byteLengthOf(lineBytes, lang, from.slice(0, a));
  const tail = byteLengthOf(lineBytes, lang, from.slice(0, from.length - b));
  return Buffer.concat([lineBytes.subarray(0, head), Buffer.from(added, 'latin1'), lineBytes.subarray(tail)]);
}

/**
 * Applies the fixes for one script to its decrypted bytes. Returns { bytes, dropped, applied: [fix],
 * failed: [{ fix, found }] }; `dropped` says a fix leaves the whole script out.
 */
export function applyScriptFixes(lang, stem, bytes) {
  const fixes = SCRIPT_FIXES.filter((f) => f.lang === lang && f.script === stem);
  if (!fixes.length) return { bytes, dropped: false, applied: [], failed: [] };
  const { lines } = splitLines(bytes);
  const applied = [];
  const failed = [];
  const out = lines.map((l) => l);
  let dropped = false;
  let end = lines.length;
  for (const fix of fixes) {
    const lineBytes = lines[fix.line - 1];
    const found = lineBytes ? decodeText(lineBytes, lang) : null;
    if (found !== fix.from) {
      failed.push({ fix, found });
      continue;
    }
    if (fix.cut && fix.cut[1] !== lines.length) {
      failed.push({ fix, found: `${found} (in ${lines.length} lines, not ${fix.cut[1]})` });
      continue;
    }
    if (fix.drop) dropped = true;
    else if (fix.cut) end = Math.min(end, fix.cut[0] - 1);
    else out[fix.line - 1] = encodeChange(lineBytes, lang, fix.from, fix.to);
    applied.push(fix);
  }
  const kept = out.slice(0, end);
  const crlf = Buffer.from('\r\n');
  const parts = [];
  kept.forEach((l, k) => {
    parts.push(l);
    if (k < kept.length - 1 || bytes.subarray(-2).equals(crlf)) parts.push(crlf);
  });
  return { bytes: Buffer.concat(parts), dropped, applied, failed };
}
