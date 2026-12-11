// The eight save slots (docs/engine-spec.md, Saves), kept in env.storage as JSON under `save0` … `save7`.
// A save is what the last savepoint noted (the script, its line, the call stack cut to its depth then, the
// channels' volumes and pans) with the music's name and every variable at the moment of saving.

export const SLOTS = 8;
const VERSION = 1;

export class Saves {
  /** `storage`: { get(key) → string | null, set(key, text), remove(key) }, or null for no saving. */
  constructor(storage) {
    this.storage = storage || null;
    this.used = new Array(SLOTS).fill(false);
    this.rescan();
  }

  key(n) {
    return `save${n}`;
  }

  /** Which slots hold a save (0x41b7e0, after open, save and delete). */
  rescan() {
    for (let n = 0; n < SLOTS; n++) this.used[n] = this.read(n) !== null;
  }

  read(n) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return null;
    try {
      const text = this.storage.get(this.key(n));
      const rec = text ? JSON.parse(text) : null;
      return rec && rec.version === VERSION ? rec : null;
    } catch {
      return null;
    }
  }

  write(n, rec) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return;
    this.storage.set(this.key(n), JSON.stringify({ version: VERSION, ...rec }));
    this.rescan();
  }

  remove(n) {
    if (!this.storage || !(n >= 0 && n < SLOTS)) return;
    this.storage.remove(this.key(n));
    this.rescan();
  }
}
