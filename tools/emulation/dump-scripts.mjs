// Writes one copy's scripts, decrypted, to a folder as <stem>.txt, for the emulations here:
//   node tools/emulation/dump-scripts.mjs en /tmp/enraw          raw bytes (tok.py with lang "enraw" or "ru")
//   node tools/emulation/dump-scripts.mjs en /tmp/en --utf8      UTF-8 text (expr.py, blocks.py, textsim.py, overlap.py)
import fs from 'node:fs';
import path from 'node:path';
import { createStore } from '../../server/store.mjs';
import { decodeText } from '../../server/decoders.mjs';

const [lang, out, flag] = process.argv.slice(2);
if (!lang || !out) {
  console.error('usage: dump-scripts.mjs <en|ru> <folder> [--utf8]');
  process.exit(2);
}
const store = createStore();
fs.mkdirSync(out, { recursive: true });
let n = 0;
for (const [stem, { raw }] of store.copies[lang].scripts) {
  fs.writeFileSync(path.join(out, `${stem}.txt`), flag === '--utf8' ? decodeText(raw, lang) : raw);
  n++;
}
console.log(`${n} scripts written to ${out}`);
