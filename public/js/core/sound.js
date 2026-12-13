// The four sound channels as the script sees them (docs/engine-spec.md, Sound): each keeps its volume and pan,
// its fade mode and when its sound stops counting as playing. What is heard is the player's job (`env.audio`);
// whether a channel is playing is decided here from the sound's length, so a suspended audio clock can't hold a
// voice wait.

export const CHANNEL = { voice: 1, se: 2, se2: 3, music: 4 };
const FADE = { none: 0, in: 1, out: 2, dip: 3, clear: 4 };

class Channel {
  constructor(n) {
    this.n = n;
    this.volume = 1000;
    this.pan = 1000;
    this.fade = FADE.none;
    this.name = null;
    this.loop = false;
    this.until = 0; // counts as playing before this time (length + 250 ms from the play)
  }
}

export class Sound {
  constructor(env, lengths) {
    this.env = env;
    this.lengths = lengths; // stem → ms
    this.channels = [null, 1, 2, 3, 4].map((n) => (n ? new Channel(n) : null));
    this.musicName = ''; // the name music.continue compares with
    this.queuedVoice = null; // `voice name`
    this.muted = false;
    this.musicOn = false; // the port's: music was started and not stopped or faded out since (for its own records)
  }

  ch(n) {
    return this.channels[n] || null;
  }

  get audio() {
    return this.env.audio;
  }

  /** Plays `name` on channel n. `keepFade` is sound.play's way, which doesn't clear the fade. */
  play(n, name, loop = false, keepFade = false) {
    const c = this.ch(n);
    if (!c || !name) return;
    if (!keepFade && c.fade !== FADE.in) c.fade = FADE.none; // a play clears the fade unless a fade-in is set
    const len = this.lengths[name.toLowerCase().replace(/\.mpi$/i, '')];
    if (len === undefined) this.env.report('missing', `sound ${name}`);
    c.name = name;
    c.loop = !!loop;
    if (n === CHANNEL.music) this.musicOn = true;
    c.until = this.env.now() + (len ?? 0) + 250;
    this.audio?.play(n, name, c.loop, { volume: c.volume, pan: c.pan, fadeIn: c.fade === FADE.in });
    if (c.fade === FADE.in) c.fade = FADE.none;
  }

  stop(n) {
    const c = this.ch(n);
    if (!c) return;
    c.fade = FADE.none;
    if (n === CHANNEL.music) this.musicOn = false;
    this.audio?.stop(n);
  }

  stopAll() {
    for (let n = 1; n <= 4; n++) this.stop(n);
  }

  volume(n, v) {
    const c = this.ch(n);
    if (!c) return;
    c.volume = Math.max(0, Math.min(1000, v));
    this.audio?.volume(n, c.volume);
  }

  pan(n, p) {
    const c = this.ch(n);
    if (!c) return;
    c.pan = Math.max(0, Math.min(2000, p));
    this.audio?.pan(n, c.pan);
  }

  reset(n) {
    this.volume(n, 1000);
    this.pan(n, 1000);
  }

  fadeIn(n) {
    const c = this.ch(n);
    if (!c) return;
    c.fade = FADE.in;
    this.audio?.fadeIn(n);
  }

  fadeOut(n) {
    const c = this.ch(n);
    if (!c) return;
    c.fade = FADE.out;
    if (n === CHANNEL.music) this.musicOn = false;
    this.audio?.fadeOut(n);
  }

  /** sound.effect n,mode: 0 none, 1 in, 2 out, 3 dip to 40 %, 4 clear unless fading in. */
  effect(n, mode) {
    const c = this.ch(n);
    if (!c) return;
    if (mode === FADE.in) this.fadeIn(n);
    else if (mode === FADE.out) this.fadeOut(n);
    else if (mode === FADE.dip) {
      c.fade = FADE.dip;
      this.audio?.dip(n);
    } else if (mode === FADE.clear && c.fade === FADE.in) {
      // a fade-in that is set stays
    } else { // the fade is taken off, and what is heard is told so: a fade-out under way would still end in a stop
      c.fade = FADE.none;
      this.audio?.clearFade(n);
    }
  }

  /** Playing until 250 ms after its end; only a play sets this, so a stop doesn't cut it short (0x430820). */
  playing(n) {
    const c = this.ch(n);
    return !!c && this.env.now() < c.until;
  }

  /** The system panel's sound knob: every channel silent, or not, until the game closes (0x432e90). */
  mute(on) {
    this.muted = !!on;
    this.audio?.mute?.(this.muted);
  }

  /** The port's: every channel silent and none counting as playing, for a load or jump made from outside the scripts. */
  silence() {
    this.stopAll();
    this.queuedVoice = null;
    for (let n = 1; n <= 4; n++) this.ch(n).until = 0;
  }

  /** For a save: each channel's volume and pan. */
  levels() {
    return [1, 2, 3, 4].map((n) => [this.ch(n).volume, this.ch(n).pan]);
  }
}
