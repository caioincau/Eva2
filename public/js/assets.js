// Loads what the game's lines name, from the development server: pictures as ImageBitmaps, sounds as decoded
// AudioBuffers, and parsed scripts. `ready(needs)` is the runner's files-ready check: true once every file a line
// names is in (or has failed, which is reported once and then counts as in), otherwise it starts the loads.
import { NAME_ARGS } from './core/commands.js';

const PICTURE_ROUTE = { event: 'img', imgfrm: 'frm', FACE: 'face' };
const PARALLEL = 6;
// Decoded pictures and sounds kept at most, in bytes. Past it some are dropped, and fetched again (from the browser's
// cache) when a line or a draw asks for them: first files already used and idle longest, then prefetched files not
// used yet, the last prefetched first (the furthest ahead in the script). Nothing used or loaded in the last KEEP_MS
// is dropped. One script's prefetch can be over 200 MB, most of it music.
const BUDGET = 384 * 1024 * 1024;
const KEEP_MS = 5000;
const sizeOf = (v) => {
  if (!v || typeof v !== 'object') return 0;
  if ('numberOfChannels' in v) return v.length * v.numberOfChannels * 4; // an AudioBuffer: 32-bit floats
  if ('width' in v && 'height' in v) return v.width * v.height * 4; // an ImageBitmap
  return 0; // a parsed script, kept for good
};
const now = () => performance.now();

export class Assets {
  constructor(lang, report) {
    this.lang = lang;
    this.report = report;
    this.audioContext = null; // set once the player has pressed start
    this.items = new Map(); // key → { state: 'loading' | 'done' | 'failed', value }
    this.queue = [];
    this.running = 0;
    this.bytes = 0; // decoded bytes held
    this.dropped = 0; // files dropped to keep under BUDGET
  }

  key(kind, name) {
    return `${kind}:${String(name).toLowerCase()}`;
  }

  url(kind, name) {
    const n = encodeURIComponent(String(name).toLowerCase());
    if (kind === 'script') return `/api/script/${this.lang}/${n}`;
    if (kind === 'sound') return `/api/audio/${this.lang}/${n}`;
    return `/api/${PICTURE_ROUTE[kind]}/${this.lang}/${n}`;
  }

  /** Starts loading a file unless it is loading or loaded; `first` puts it ahead of prefetches. */
  want(kind, name, first = false) {
    const key = this.key(kind, name);
    const item = this.items.get(key);
    if (item) {
      if (first && item.state === 'queued') {
        this.queue.splice(this.queue.indexOf(item), 1);
        this.queue.unshift(item);
      }
      return item;
    }
    const fresh = { kind, name, key, state: 'queued', value: null };
    this.items.set(key, fresh);
    if (first) this.queue.unshift(fresh);
    else this.queue.push(fresh);
    this.pump();
    return fresh;
  }

  pump() {
    while (this.running < PARALLEL && this.queue.length) {
      const item = this.queue.shift();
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
          if (item.kind === 'script') this.prefetchScript(value);
          if (this.bytes > BUDGET) this.trim();
        })
        .catch((err) => {
          item.state = 'failed';
          this.report('missing', `${item.kind} ${item.name} (${err.message})`);
        })
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  async fetch(item) {
    const res = await fetch(this.url(item.kind, item.name));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (item.kind === 'script') return res.json();
    if (item.kind === 'sound') {
      const data = await res.arrayBuffer();
      return this.audioContext.decodeAudioData(data);
    }
    return createImageBitmap(await res.blob());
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

  /** A file in hand, or null. A file dropped from the cache is wanted again, ahead of the prefetch queue. */
  get(kind, name) {
    const item = this.items.get(this.key(kind, name)) || (name ? this.want(kind, name, true) : null);
    if (item?.state !== 'done') return null;
    item.used = now();
    item.touched = true;
    return item.value;
  }

  /** Drops decoded files, in the order BUDGET's note gives, until the cache is a quarter under its budget. */
  trim() {
    const old = now() - KEEP_MS;
    const idle = [...this.items.values()].filter((i) => i.state === 'done' && i.bytes && i.used < old);
    const used = idle.filter((i) => i.touched).sort((a, b) => a.used - b.used);
    const ahead = idle.filter((i) => !i.touched).sort((a, b) => b.loaded - a.loaded);
    for (const item of [...used, ...ahead]) {
      if (this.bytes <= BUDGET * 0.75) break;
      this.items.delete(item.key);
      this.bytes -= item.bytes;
      this.dropped++;
    }
  }

  script = (stem) => this.get('script', stem);
  picture = (kind, name) => this.get(kind, name);
  sound = (name) => this.get('sound', name);

  /** On a script's arrival, every picture and sound its lines name literally starts loading, in order. */
  prefetchScript(parsed) {
    for (const ins of parsed.instructions) {
      for (const spec of NAME_ARGS[ins.word] || []) {
        if (!['event', 'FACE', 'sound'].includes(spec.from)) continue;
        const last = spec.rest ? ins.args.length : spec.arg;
        for (let k = spec.arg; k <= last; k++) {
          const a = ins.args[k - 1];
          if (!a || a.type === 3 || (spec.read === 'string' && a.type === 1 && /^(s\d|str\d)$/i.test(a.text))) continue;
          this.want(spec.from, a.text);
          if (spec.mask) this.want(spec.from, a.text + spec.mask);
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
