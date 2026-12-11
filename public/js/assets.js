// Loads what the game's lines name, from the development server: pictures as ImageBitmaps, sounds as decoded
// AudioBuffers, and parsed scripts. `ready(needs)` is the runner's files-ready check: true once every file a line
// names is in (or has failed, which is reported once and then counts as in), otherwise it starts the loads.
import { NAME_ARGS } from './core/commands.js';

const PICTURE_ROUTE = { event: 'img', imgfrm: 'frm', FACE: 'face' };
const PARALLEL = 6;

export class Assets {
  constructor(lang, report) {
    this.lang = lang;
    this.report = report;
    this.audioContext = null; // set once the player has pressed start
    this.items = new Map(); // key → { state: 'loading' | 'done' | 'failed', value }
    this.queue = [];
    this.running = 0;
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
          if (item.kind === 'script') this.prefetchScript(value);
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

  get(kind, name) {
    const item = this.items.get(this.key(kind, name));
    return item?.state === 'done' ? item.value : null;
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
