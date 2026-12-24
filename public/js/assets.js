// Loads what the game's lines name, from the development server or a static copy's files (site.js): pictures as
// ImageBitmaps, sounds as decoded AudioBuffers, and parsed scripts. `ready(needs)` is the runner's files-ready
// check: true once every file a line names is in (or has failed, which is reported once and then counts as in),
// otherwise it starts the loads.
// Languages: the English scripts run in every language, with the others' lines (server/line-map.mjs, japanese.mjs,
// spanish.mjs, portuguese.mjs); a picture the Russian copy has its own of (its signs, maps, title cards and menu art) comes from it
// while Russian is shown, and the English copy's comes back when English is. Japanese's own: the PS2 edition's
// title and chapter cards, and the menu art as the English copy has it, unlettered. The English copy's menu pictures
// with Japanese-only labels are lettered in English as they arrive (lettering.js), when they come as English's.
// Spanish and Portuguese have no pictures of their own: they show English's.
import { NAME_ARGS } from './core/commands.js';
import { letter, isLettered } from './lettering.js';
import { at } from './site.js';
import { scaleOf, sized } from './picture-size.js';

const PICTURE_ROUTE = { event: 'img', imgfrm: 'frm', FACE: 'face' };
const PARALLEL = 6;
// Decoded pictures and sounds kept at most, in bytes. Past it some are dropped, and fetched again (from the browser's
// cache) when a line or a draw asks for them: first files already used and idle longest, then prefetched files not
// used yet, the last prefetched first (the furthest ahead in the script). Nothing used or loaded in the last KEEP_MS
// is dropped, nor are the files `keep` names: the menus' art (some 20 MB, and 82 MB upscaled), which is idle for as long as a scene
// plays and so would go first, to be fetched back a frame at a time under the pointer as a switch lifts, the bare
// panel showing where each frame was not in yet. One script's prefetch can be over 200 MB, most of it music.
const BUDGET = 384 * 1024 * 1024;
// Looking ahead stops short of the budget. A file no line has asked for yet waits in the queue while this much is
// held, and goes on as the lines played leave files idle to drop: the files of the next scenes are kept, and the
// ones furthest ahead come in later. Without it a long script's files, all asked for at once and none of them idle
// yet, went far past the budget: over 600 MB with the upscaled pictures, which are four times a picture's bytes.
const AHEAD_FILL = BUDGET * 0.75;
const AHEAD_ROOM = BUDGET * 0.6; // what dropping idle files makes room down to, so several come in at a time
const AHEAD_WAIT_MS = 1000; // how soon a held queue looks again
const KEEP_MS = 5000;
// A file the network didn't bring (no answer, a connection cut, a server's 5xx) is asked for again: by itself after
// each of RETRY_MS, the game waiting meanwhile as for any file on its way, and after that it has failed, as before,
// so the game goes on without it; wanted again AGAIN_MS or more later (the next line that names it, Play again), it
// gets the same tries anew. A file the server says it hasn't (a 4xx), or one that came but can't be read, has
// failed for good: asking again would bring the same.
const RETRY_MS = [1000, 3000];
const AGAIN_MS = 5000;
/** What can't be read once it is here fails for good. */
const read = async (reading) => {
  try {
    return await reading();
  } catch (err) {
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { final: true });
  }
};
const sizeOf = (v) => {
  if (!v || typeof v !== 'object') return 0;
  if ('numberOfChannels' in v) return v.length * v.numberOfChannels * 4; // an AudioBuffer: 32-bit floats
  if ('width' in v && 'height' in v) return v.width * v.height * 4; // an ImageBitmap
  return 0; // a parsed script, kept for good
};
const now = () => performance.now();

export class Assets {
  constructor(lang, report) {
    this.lang = lang; // the language shown
    this.own = {}; // per language: the pictures it has its own of, { differ: { kind: Set }, only: { kind: Set } }
    this.sizesIn = new Promise((got) => { this.gotSizes = got; }); // kept once the catalog's sizes are here (setSizes)
    this.sizes = {}; // per kind: each picture's width and height in the game, by its name in lower case
    this.report = report;
    this.audioContext = null; // set once the player has pressed start
    this.items = new Map(); // key → { state: 'queued' | 'loading' | 'retrying' | 'done' | 'failed', value }
    this.queue = [];
    this.running = 0;
    this.waking = null; // the timer of a queue held back (pump)
    this.bytes = 0; // decoded bytes held
    this.kept = new Set(); // 'kind:name' of the files never dropped, as the language shown has them (`pinned`)
    this.dropped = 0; // files dropped to keep under BUDGET
  }

  /** The catalog's `languages`: per language, the pictures whose pixels differ from English and those only it has. */
  setLanguages(languages = {}) {
    for (const [lang, d] of Object.entries(languages)) {
      const sets = (by) => Object.fromEntries(Object.entries(by).map(([kind, names]) => [kind, new Set(Array.isArray(names) ? names : Object.keys(names))]));
      this.own[lang] = { differ: sets(d.differ), only: sets(d.only) };
    }
  }

  /**
   * The catalog's pictures: the size the game gives each. One that comes a whole number of times that size (an
   * upscaled picture, twice it: server/store.mjs, PACK_DIR) is marked so, and is drawn at the game's size all the
   * same (picture-size.js).
   */
  setSizes(pictures = {}) {
    for (const [kind, by] of Object.entries(pictures)) {
      this.sizes[kind] = new Map(Object.entries(by).map(([name, size]) => [name.toLowerCase(), size]));
    }
    for (const item of this.items.values()) if (item.state === 'done' && item.kind in this.sizes) this.mark(item.kind, item.name, item.value); // in before the catalog was
    this.gotSizes();
  }

  /** Marks a picture that came a whole number of times the game's size with that number (picture-size.js). */
  mark(kind, name, bitmap) {
    const size = this.sizes[kind]?.get(String(name).toLowerCase());
    if (!size || !bitmap || !('width' in bitmap)) return;
    const scale = bitmap.width / size[0];
    if (Number.isInteger(scale) && bitmap.height === size[1] * scale) sized(bitmap, scale);
  }

  /** The language shown from now on: pictures that differ are fetched from its copy as they are asked for. */
  setLang(lang) {
    this.lang = lang;
  }

  /** The copy a file comes from: 'en' but for the pictures another language has its own of. */
  sourceOf(kind, name) {
    const n = String(name).toLowerCase();
    // Use the plain header in every language. The Russian credit now sits above the title.
    if (kind === 'imgfrm' && n === 'starbase') return 'en';
    if (kind === 'script') return 'en'; // each with the other languages' lines
    if (kind === 'sound' || kind === 'FACE') return 'en'; // the same in both copies (npm run compare-pictures)
    for (const [lang, o] of Object.entries(this.own)) if (o.only[kind]?.has(n)) return lang;
    return this.own[this.lang]?.differ[kind]?.has(n) ? this.lang : 'en';
  }

  /** Whether some language has its own of this picture: the files a language switch changes. */
  differs(kind, name) {
    const n = String(name).toLowerCase();
    return Object.values(this.own).some((o) => o.differ[kind]?.has(n) || o.only[kind]?.has(n));
  }

  key(kind, name, src = this.sourceOf(kind, name)) {
    return `${kind}:${src}:${String(name).toLowerCase()}`;
  }

  url(kind, name, src = this.sourceOf(kind, name)) {
    const n = encodeURIComponent(String(name).toLowerCase());
    if (kind === 'script') return `/api/script/${src}/${n}`;
    if (kind === 'sound') return `/api/audio/${src}/${n}`;
    return `/api/${PICTURE_ROUTE[kind]}/${src}/${n}`;
  }

  /** The files of `list` ([kind, name] each) stay in once loaded: `trim` passes them by. */
  keep(list) {
    for (const [kind, name] of list) this.kept.add(`${kind}:${String(name).toLowerCase()}`);
  }

  /**
   * Whether `trim` passes a file by: one `keep` names, from the copy the language shown draws it from. Another
   * language's copy of it, left from before a switch, may go like any file: kept by name alone, the menus' art
   * stayed once for every language that had been shown, 144 MB of it upscaled where 82 MB is in use. Until the
   * shown language's copy is in, the other is what is drawn (`get`), and stays.
   */
  pinned(item) {
    if (!this.kept.has(`${item.kind}:${String(item.name).toLowerCase()}`)) return false;
    const src = this.sourceOf(item.kind, item.name);
    return (item.src ?? 'en') === src || this.items.get(this.key(item.kind, item.name, src))?.state !== 'done';
  }

  /** Starts loading a file unless it is loading or loaded; `first` puts it ahead of prefetches. */
  want(kind, name, first = false) {
    const src = this.sourceOf(kind, name);
    const key = this.key(kind, name, src);
    const item = this.items.get(key);
    if (item) {
      if (first && item.state === 'queued' && !item.first) {
        this.queue.splice(this.queue.indexOf(item), 1);
        this.queue.unshift(item);
        item.first = true;
        this.pump(); // it may have been held back as a file looked ahead to
      }
      if (item.state === 'failed' && !item.final && now() - item.failedAt >= AGAIN_MS) { // the network's failure, a while ago
        item.tries = 0;
        this.enqueue(item, first);
      }
      return item;
    }
    const fresh = { kind, name, src, key, state: 'queued', value: null };
    this.items.set(key, fresh);
    this.enqueue(fresh, first);
    return fresh;
  }

  enqueue(item, first) {
    item.state = 'queued';
    item.first = first; // a line or a draw waits for it; else it is looked ahead to
    if (first) this.queue.unshift(item);
    else this.queue.push(item);
    this.pump();
  }

  /** Play again: what the network failed to bring is asked for anew as soon as it is wanted. */
  again() {
    for (const item of this.items.values()) if (item.state === 'failed' && !item.final) item.failedAt = -Infinity;
  }

  /**
   * Looks ahead: a script the one running may load next is fetched now, and with it the first `files` files its lines
   * name, so the `load` line and the scene's first lines don't wait. The rest of its files are asked for when the
   * game enters it (main.js), not before: one script's files can be over 200 MB.
   */
  ahead(stem, files) {
    if (this.items.has(this.key('script', stem))) return;
    this.want('script', stem).ahead = files;
  }

  /** Whether a file looked ahead to must wait: AHEAD_FILL is held, and no file played and idle can go for it. */
  full() {
    if (this.bytes <= AHEAD_FILL) return false;
    this.trim(AHEAD_ROOM, false);
    return this.bytes > AHEAD_FILL;
  }

  pump() {
    while (this.running < PARALLEL && this.queue.length) {
      // files a line waits for are at the head of the queue, and a script is small and names what comes next
      const next = this.queue.find((i) => i.first || i.kind === 'script') || (this.full() ? null : this.queue[0]);
      if (!next) {
        this.waking ||= setTimeout(() => {
          this.waking = null;
          this.pump();
        }, AHEAD_WAIT_MS);
        return;
      }
      const item = next;
      this.queue.splice(this.queue.indexOf(item), 1);
      item.state = 'loading';
      this.running++;
      this.fetch(item)
        .then((value) => {
          item.value = value;
          item.state = 'done';
          item.bytes = sizeOf(value);
          item.loaded = item.used = now();
          item.touched = false;
          this.bytes += item.bytes;
          if (item.kind === 'script') {
            let left = item.ahead ?? Infinity; // looked ahead to: only its first files, until the game enters it
            this.prefetchScript(value, item.ahead === undefined ? null : () => left-- > 0);
          }
          if (this.bytes > BUDGET) this.trim();
        })
        .catch((err) => {
          const tries = item.tries = (item.tries || 0) + 1;
          if (!err?.final && tries <= RETRY_MS.length) {
            item.state = 'retrying'; // neither in nor failed: what waits for it waits on
            setTimeout(() => {
              if (this.items.get(item.key) === item) this.enqueue(item, true);
            }, RETRY_MS[tries - 1]);
            return;
          }
          item.state = 'failed';
          item.final = !!err?.final;
          item.failedAt = now();
          this.report('missing', `${item.kind} ${item.name} (${err?.message ?? err})`);
        })
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  async fetch(item) {
    const res = await fetch(at(this.url(item.kind, item.name, item.src))); // a static copy has it as a file (site.js)
    if (!res.ok) { // a server's own trouble (5xx), or its word to wait or try later, may pass; any other answer is its last
      const final = res.status < 500 && res.status !== 408 && res.status !== 429;
      throw Object.assign(new Error(`HTTP ${res.status}`), { final });
    }
    if (item.kind === 'script') {
      const text = await res.text();
      return read(() => JSON.parse(text));
    }
    if (item.kind === 'sound') {
      const data = await res.arrayBuffer();
      return read(() => this.audioContext.decodeAudioData(data));
    }
    const blob = await res.blob();
    const bitmap = await read(() => createImageBitmap(blob));
    this.mark(item.kind, item.name, bitmap);
    if (item.kind !== 'imgfrm' || item.src !== 'en' || !isLettered(item.name)) return bitmap;
    await this.sizesIn; // the lettering is set at the picture's scale, which the catalog's sizes tell
    this.mark(item.kind, item.name, bitmap);
    const scale = scaleOf(bitmap); // read before the lettering closes the bitmap; the lettered one is a new picture
    return sized(await letter(item.name, bitmap, scale), scale);
  }

  /** The runner's check: every file `needs` names is in, or has failed. */
  ready(needs) {
    let ok = true;
    for (const { kind, name } of needs) {
      const item = this.want(kind, name, true);
      if (item.state !== 'done' && item.state !== 'failed') ok = false;
    }
    return ok;
  }

  /**
   * A file in hand, or null. A file dropped from the cache is wanted again, ahead of the prefetch queue. A picture
   * not yet in from the language now shown gives the other copy's meanwhile, so a switch doesn't blink.
   */
  get(kind, name) {
    const item = name ? this.want(kind, name, true) : null;
    const use = (x) => {
      x.used = now();
      x.touched = true;
      return x.value;
    };
    if (item?.state === 'done') return use(item);
    if (kind !== 'script' && name) {
      for (const src of ['en', ...Object.keys(this.own)]) {
        const other = this.items.get(this.key(kind, name, src));
        if (other?.state === 'done') return use(other);
      }
    }
    return null;
  }

  /**
   * Drops decoded files, in the order BUDGET's note gives, until the cache is a quarter under its budget, or down
   * to `limit`; without `ahead`, only files that were used, so that what was looked ahead to stays. A picture dropped
   * is closed.
   */
  trim(limit = BUDGET * 0.75, ahead = true) {
    const old = now() - KEEP_MS;
    const idle = [...this.items.values()].filter((i) => i.state === 'done' && i.bytes && i.used < old && !this.pinned(i));
    const used = idle.filter((i) => i.touched).sort((a, b) => a.used - b.used);
    const unused = ahead ? idle.filter((i) => !i.touched).sort((a, b) => b.loaded - a.loaded) : [];
    for (const item of [...used, ...unused]) {
      if (this.bytes <= limit) break;
      this.items.delete(item.key);
      this.bytes -= item.bytes;
      this.dropped++;
      // a picture's pixels are let go now, not when the browser next collects what nothing refers to: that can
      // be long after, with four times a picture's bytes in each upscaled one. Idle for KEEP_MS, it is in no
      // frame being drawn; what still refers to it is passed over when drawn (picture-size.js, `paint`)
      item.value?.close?.();
    }
  }

  script = (stem) => this.get('script', stem);
  picture = (kind, name) => this.get(kind, name);
  sound = (name) => this.get('sound', name);

  /**
   * On a script's arrival, every picture and sound its lines name literally starts loading, in order; with `only`,
   * those it lets through (on a language switch, the pictures it changes); with `from` and `to`, those of the
   * instructions from the one to before the other. Not the files a line only names for later (the album's).
   */
  prefetchScript(parsed, only = null, from = 0, to = parsed.instructions.length) {
    for (const ins of parsed.instructions.slice(from, to)) {
      for (const spec of NAME_ARGS[ins.word] || []) {
        if (!['event', 'FACE', 'sound'].includes(spec.from) || spec.later) continue;
        const last = spec.rest ? ins.args.length : spec.arg;
        for (let k = spec.arg; k <= last; k++) {
          const a = ins.args[k - 1];
          if (!a || a.type === 3 || (spec.read === 'string' && a.type === 1 && /^(s\d|str\d)$/i.test(a.text))) continue;
          for (const name of spec.mask ? [a.text, a.text + spec.mask] : [a.text]) if (!only || only(spec.from, name)) this.want(spec.from, name);
        }
      }
    }
  }

  /** Resolves when every file listed is in or has failed. */
  async all(list) {
    for (const [kind, name] of list) this.want(kind, name, true);
    while (!this.ready(list.map(([kind, name]) => ({ kind, name })))) await new Promise((r) => setTimeout(r, 30));
  }
}
