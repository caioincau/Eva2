// The Japanese lines of each English script, from the PS2 edition's scripts (server/ps2.mjs).
// Japanese runs the English scripts, as Russian does, each text line carrying its Japanese:
//
//   japaneseLines(store, stem) → { ja: { [instruction index]: { args } | { expr } }, lost: [line], written: [line] }
//
// Text only: prints, choices and text assignments. The PS2 edition moved much of the staging (pictures, waits,
// sounds), so nothing else is taken from it; timing stays the Windows copy's.
//
// Lines are paired by the longest common run of instructions (line-map.mjs's align), which pairs all but six of
// the English text lines: three more are paired by hand (JA_PAIRED, two of them lines the PS2 staff commented out),
// and three print a text variable, whose Japanese comes with the assignment. The system scripts, whose menus the
// PS2 edition does differently, have no Japanese: the port writes their 15 lines (JA_WRITTEN).
//
// Speakers. The PS2 text tags them, `@[アスカ@]@n見ないでよ`, which the Windows engine can't draw. They are written
// as the Windows Japanese does (the English copy keeps some of its lines): アスカ「見ないでよ」, the bracket opened
// on a speech's first line and closed on its last. A speech ends at a line that clears the window or names a
// speaker, and at anything between two lines but the staging a speech runs on through: timed waits, sounds, voices,
// a face coming up, pictures moving or showing (SPEECH_GOES_ON): where the Russian copy, whose speeches are in «»,
// goes on or ends across these (1,142 of 1,148 go on across timer.wait; all 25 end at text.wait, all 22 at
// face.close), so does this. The PS2 text also runs a speech on into the sound or thought after it (パシッ！,
// （ゲッ！）): a speech ends there too when the Russian closes its «» and its next line is outside any, and before
// a line on a new row that the English starts on a cleared window or after a blank row, or the Russian after a
// blank row (narration: わっ、腕にアスカが噛みついた！). npm run check-languages counts the speeches that end where
// the Russian closes one.
import { splitLines, parseScript, STRING } from './script-parser.mjs';
import { decodeText } from './decoders.mjs';
import { align, isText, lineMap } from './line-map.mjs'; // which imports this: both are used only once loaded

/** English lines paired by hand with a PS2 line, given by number. */
export const JA_PAIRED = [
  {
    script: 't1107', line: 1416, ps2: 1491, text: '保健室で待っていた人は赤木リツコ博士だった。',
    reason: 'The PS2 edition moved this scene\'s staging, and the line with it.',
  },
  {
    script: 't2201', line: 448, ps2: 462, text: 'どこへ移動しますか？', commented: true,
    reason: 'The PS2 edition dropped this prompt; its staff left the line commented out.',
  },
  {
    script: 't2204', line: 914, ps2: 958, text: '！', commented: true,
    reason: 'The PS2 edition dropped this cry ("del 2004/10/23"); its staff left the line commented out.',
  },
];

// The system scripts' lines, which no Japanese edition the port has holds: written by the port, in the system
// panel's own words (記録, 読込, 抹消, 終了: tsystem's comment and the panel's art) and the PS2 edition's manner
// (よろしいですか？, はい / いいえ).
const s = (text) => ({ type: STRING, text });
const w = (text) => ({ type: 1, text });
const YES_NO = [s('はい'), s('いいえ')];
export const JA_WRITTEN = [
  { script: 'tsystem', line: 60, args: [s('@cスロット0'), w('syspanel.number'), s('に記録しますか？')] },
  { script: 'tsystem', line: 62, args: YES_NO },
  { script: 'tsystem', line: 70, args: [s('@cスロット0'), w('syspanel.number'), s('に記録しました。')] },
  { script: 'tsystem', line: 83, args: [s('@cスロット0'), w('syspanel.number'), s('を読み込みますか？')] },
  { script: 'tsystem', line: 85, args: YES_NO },
  { script: 'tsystem', line: 91, args: [s('@cスロット0'), w('syspanel.number'), s('を読み込みました。')] },
  { script: 'tsystem', line: 117, args: [s('@cスロット0'), w('syspanel.number'), s('の記録を抹消しますか？')] },
  { script: 'tsystem', line: 119, args: YES_NO },
  { script: 'tsystem', line: 131, args: [s('@cスロット0'), w('syspanel.number'), s('の記録を抹消しました。')] },
  { script: 'tsystem', line: 146, args: [s('@cゲームを終了しますか？')] },
  { script: 'tsystem', line: 148, args: YES_NO },
  { script: 'tsystem', line: 165, args: [s('@c終了します。遊んでくれてありがとう。')] },
  { script: 'talbum', line: 55, args: [s('@c右クリックで中断します。')] },
  { script: 'talbum', line: 60, args: [s('@c左クリックで閉じます。')] },
  { script: 'talbum', line: 558, args: [s('@cクリックするとペンペンが増えます。')] },
  // the last menu: the PS2 edition asks there whether to save, the Windows copy whether to start again or leave
  { script: 't9999', line: 14, args: [s('スタートに戻る'), s('終了する')] },
];

/**
 * Menus whose options the PS2 script has in another order than the Windows one, which decides by an option's
 * number what follows: `order` is, for each Windows option, the PS2 option that says it.
 */
export const JA_ORDER = [
  // the Windows copy's ending patch asks Ayanami first; the PS2 edition, Asuka
  { script: 't8101', line: 1107, order: [2, 1], text: '綾波' },
];

// What may stand between two lines of one speech.
const SPEECH_GOES_ON = (word) => /^(timer\.wait|text\.flash|voice\.|se2?$|se2?\.|face\.load|event\d\.|anime\.(?!init$|load$|LoadAndMask$|viewport$|SetHikariMonoMode$))/.test(word);
const TAG = /@\[(.*?)@\](@n)?/g;
const CLEARS = /^\s*@c/;

/** One PS2 line by number, parsed, the comment marks taken off if `commented`. */
function ps2Line(ps2, stem, n, commented) {
  const bytes = splitLines(ps2.raws.get(stem)).lines[n - 1];
  if (!bytes) return null;
  let line = bytes;
  if (commented) {
    const k = line.findIndex((b) => b !== 0x3b && b !== 0x2f && b !== 0x20 && b !== 0x09); // ; / space tab
    line = line.subarray(k);
  }
  const [ins] = parseScript(`${stem}.txt`, line, 'ja').instructions;
  return ins ? { ins, text: decodeText(bytes, 'ja') } : null;
}

/**
 * Puts a speech's closing bracket on the end of `args`, after its last text: before any trailing @n, which marks
 * where the next line's text goes, and with trailing spaces dropped.
 */
function close(args) {
  const out = args.map((a) => ({ ...a }));
  const last = out.at(-1);
  if (last?.type === STRING) {
    const [, body, codes] = /^(.*?)((?:[\s　]|@[cn])*)$/s.exec(last.text);
    last.text = `${body}」${codes.replace(/[\s　]/g, '')}`;
  } else out.push({ type: STRING, text: '」' });
  return out;
}

/** The speaker tags of one line's arguments written as name「, a second tag closing the first speech. */
function open(args) {
  return args.map((a) => {
    if (a.type !== STRING) return a;
    let n = 0;
    const text = a.text.replace(/^\s+(?=@)/, '').replace(/([\s　]*)((?:@[cn])*)@\[(.*?)@\](?:@n)?/g, (_, sp, codes, name) => (n++ ? `」${codes}${name}「` : `${sp}${codes}${name}「`));
    return { ...a, text };
  });
}

const cache = new WeakMap();

/** Every English script's Japanese lines, built once per store; null without the PS2 files. */
function buildAll(store) {
  const ps2 = store.japanese();
  if (!ps2) return null;
  const maps = new Map();
  for (const [stem] of store.copies.en.scripts) {
    const E = store.script('en', stem).instructions;
    const J = ps2.scripts.get(stem)?.instructions;
    const ja = {};
    // paired by the longest common run, text lines only
    for (const [i, j] of J ? align(E, J) : []) {
      if (!isText(E[i])) continue;
      ja[i] = J[j].op === 'assign' ? { expr: J[j].expr } : { args: J[j].args };
    }
    for (const p of JA_PAIRED.filter((x) => x.script === stem)) {
      const i = E.findIndex((x) => x.line === p.line);
      const got = ps2Line(ps2, stem, p.ps2, p.commented);
      if (i < 0 || !got || !got.text.includes(p.text) || got.ins.word !== E[i].word) throw new Error(`JA_PAIRED ${stem}:${p.line}: PS2 line ${p.ps2} is ${got?.text}`);
      ja[i] = { args: got.ins.args };
    }
    for (const p of JA_WRITTEN.filter((x) => x.script === stem)) {
      const i = E.findIndex((x) => x.line === p.line);
      if (i < 0 || !isText(E[i])) throw new Error(`JA_WRITTEN ${stem}:${p.line} is not a text line`);
      ja[i] = { args: p.args, written: true };
    }
    for (const p of JA_ORDER.filter((x) => x.script === stem)) {
      const i = E.findIndex((x) => x.line === p.line);
      const args = ja[i]?.args;
      if (!args || args.length !== p.order.length || !args[p.order[0] - 1].text.includes(p.text)) throw new Error(`JA_ORDER ${stem}:${p.line}: the PS2 options are ${args?.map((a) => a.text).join(' | ')}`);
      ja[i] = { args: p.order.map((n) => args[n - 1]) };
    }
    // speakers: name「 on a speech's first line, 」 on its last, in the English order of lines
    const labels = new Set(Object.values(store.script('en', stem).labels));
    const ru = lineMap(store, stem)?.ru || {};
    const ruText = (k) => (ru[k]?.args || E[k].args).map((a) => a.text).join('');
    const enText = (k) => E[k].args.map((a) => a.text).join('');
    const prints = Object.keys(ja).map(Number).filter((i) => E[i].word === 'print').sort((a, b) => a - b);
    let speech = null; // the index of the speech's last line so far
    const end = () => {
      if (speech !== null) ja[speech] = { ...ja[speech], args: close(ja[speech].args) };
      speech = null;
    };
    for (const i of prints) {
      const text = ja[i].args.map((a) => a.text).join('');
      const tagged = /@\[/.test(text);
      if (speech !== null) {
        let broken = tagged || CLEARS.test(text);
        for (let k = speech + 1; k < i && !broken; k++) {
          if (labels.has(k) || E[k].op !== 'command' || !SPEECH_GOES_ON(E[k].word)) broken = true;
        }
        if (labels.has(i)) broken = true;
        // a sound or a thought after a speech, which the PS2 text runs on into: where the Russian closes its «» and
        // the next line is outside any, so does this
        if (/»[\s@n]*$/.test(ruText(speech)) && !/[«»]/.test(ruText(i))) broken = true;
        // or narration it runs on into: a line on a new row where both translations start a new beat
        if (/^\s*@n/.test(text) && (/^\s*(@c|@n@n)/.test(enText(i)) || /^\s*@n@n/.test(ruText(i)))) broken = true;
        if (broken) end();
        else speech = i;
      }
      if (tagged) {
        ja[i] = { ...ja[i], args: open(ja[i].args) };
        speech = i;
      }
    }
    end();
    const lost = E.map((x, i) => i).filter((i) => isText(E[i]) && !(i in ja) && !(E[i].word === 'print' && E[i].args.every((a) => a.type !== STRING)));
    maps.set(stem, {
      ja: Object.fromEntries(Object.entries(ja).map(([i, e]) => [i, e.expr !== undefined ? { expr: e.expr } : { args: e.args }])),
      lost: lost.map((i) => E[i].line),
      written: JA_WRITTEN.filter((x) => x.script === stem).map((x) => x.line),
    });
  }
  return maps;
}

/** The Japanese lines of English script `stem`: { ja, lost, written }, or null (no such script, or no PS2 files). */
export function japaneseLines(store, stem) {
  if (!cache.has(store)) cache.set(store, buildAll(store));
  return cache.get(store)?.get(stem.toLowerCase()) || null;
}
