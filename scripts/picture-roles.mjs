// What the scripts do with each scene picture besides showing it: which are masks, and which are added to the
// scene as light. The packer needs both (pack-pictures.mjs): the renderer takes a grey mask as alpha, so a mask
// is packed lossless and grey where the game's is, and what a layer of light holds is added to the scene, so its
// black must stay black. verify.mjs checks the pack by the same lists.
//
// A name says neither: a mask is whatever `anime.LoadAndMask pic,mask` names second (`anime.lm pic` names
// `pic` + "m", but `mw001mn`, `c082a`, `c165bbb` and `c178c` are masks too), and a layer of light is a layer
// that `anime.SetHikariMonoMode` has been said on, with every frame it holds then and gets after. So the layers
// are followed here as the game keeps them (core/game.js, the anime.* commands; core/stage.js): thirty of them,
// one current; `load`, `LoadAndMask` and `lm` add a frame to the current one, `mirror a,b` copies a's frames to
// b, `CurrentBmpDelete` and `DeleteAll` take frames away, and only `init` puts the light out. A script is read
// from top to bottom, not by its jumps: a picture counted as light that some path never lights is packed lossless
// for nothing, which costs bytes and no more. No script loads a picture before its first `anime.init`, so no light
// carries in from the script before; one that did would be counted as lit from its start (`carried`).

const LAYERS = 30;
const lower = (s) => String(s).toLowerCase();

/**
 * { masks, lights, green, carried, masked, bare }: the scene pictures (lower case) some script of `copies` uses as
 * a mask, as a layer of light, and as light in mode 7, which leaves pure green out as well as black
 * (docs/engine-spec.md, SetHikariMonoMode); the scripts that load a picture before any `anime.init`; and, for the
 * edge a mask cuts (picture-edges.mjs), each picture loaded with a mask and the masks it is loaded with
 * (`masked`: picture → a set), and the pictures loaded with none (`bare`).
 */
export function pictureRoles(copies) {
  const masks = new Set();
  const lights = new Set();
  const green = new Set();
  const carried = new Set();
  const masked = new Map();
  const bare = new Set();
  const cut = (name, mask) => {
    if (!masked.has(lower(name))) masked.set(lower(name), new Set());
    masked.get(lower(name)).add(lower(mask));
  };
  for (const copy of Object.values(copies)) {
    for (const [stem, script] of copy.scripts) {
      const layers = Array.from({ length: LAYERS }, () => ({ frames: [], lit: false, green: false }));
      let current = 0;
      let inited = false;
      const text = (ins, k) => ins.args?.[k]?.text ?? null;
      const index = (ins, k) => Math.max(0, Math.min(LAYERS - 1, Number(text(ins, k)) || 0));
      const add = (layer, name) => {
        if (!name) return;
        if (!inited) carried.add(stem);
        layer.frames.push(lower(name));
        if (layer.lit || !inited) lights.add(lower(name));
        if (layer.green) green.add(lower(name));
      };
      for (const ins of script.parsed?.instructions || []) {
        const word = lower(ins.word || '');
        if (!word.startsWith('anime.')) continue;
        const layer = layers[current];
        if (word === 'anime.c' || word === 'anime.current') current = index(ins, 0);
        else if (word === 'anime.init') {
          for (const l of layers) Object.assign(l, { frames: [], lit: false, green: false });
          current = 0;
          inited = true;
        } else if (word === 'anime.deleteall') {
          for (const l of layers) l.frames = [];
          current = 0;
        } else if (word === 'anime.currentbmpdelete') layer.frames = [];
        else if (word === 'anime.load') {
          add(layer, text(ins, 0));
          if (text(ins, 0)) bare.add(lower(text(ins, 0)));
        }
        else if (word === 'anime.loadandmask') {
          add(layer, text(ins, 0));
          if (text(ins, 1)) masks.add(lower(text(ins, 1)));
          if (text(ins, 0) && text(ins, 1)) cut(text(ins, 0), text(ins, 1));
        } else if (word === 'anime.lm') {
          add(layer, text(ins, 0));
          if (text(ins, 0)) masks.add(`${lower(text(ins, 0))}m`);
          if (text(ins, 0)) cut(text(ins, 0), `${text(ins, 0)}m`);
        } else if (word === 'anime.mirror') {
          for (const name of [...layers[index(ins, 0)].frames]) add(layers[index(ins, 1)], name);
        } else if (word === 'anime.sethikarimonomode') {
          layer.lit = true;
          layer.green = Number(text(ins, 0)) === 7;
          for (const name of layer.frames) {
            lights.add(name);
            if (layer.green) green.add(name);
          }
        }
      }
    }
  }
  return { masks, lights, green, carried, masked, bare };
}

/** How far from anything lit, in the game's pixels, black counts as well inside black. */
export const DEEP = 3;

/**
 * Where `pic` ({ width, height, rgba }) is pure black for DEEP pixels around, past an edge counting as black: one
 * byte a pixel, 1 there. A layer of light adds nothing to the scene from such a place, and its packed picture
 * must add nothing either.
 */
export function deepBlack(pic) {
  const { width: w, height: h, rgba } = pic;
  const black = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) black[i] = rgba[i * 4] === 0 && rgba[i * 4 + 1] === 0 && rgba[i * 4 + 2] === 0 ? 1 : 0;
  // black all along a row for DEEP each way, then all down a column: the square around is black
  const row = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let all = 1;
      for (let i = Math.max(0, x - DEEP); all && i <= Math.min(w - 1, x + DEEP); i++) all = black[y * w + i];
      row[y * w + x] = all;
    }
  }
  const deep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let all = 1;
      for (let j = Math.max(0, y - DEEP); all && j <= Math.min(h - 1, y + DEEP); j++) all = row[j * w + x];
      deep[y * w + x] = all;
    }
  }
  return deep;
}
