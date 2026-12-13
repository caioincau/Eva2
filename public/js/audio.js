// What is heard: the four channels on Web Audio (docs/engine-spec.md, Sound, For the port). Volume and fade are
// gains; the pan is a balance on mono files (left min(2000 − p, 1000), right min(p, 1000)), and stereo files
// ignore it. Whether a channel counts as playing is the core's business (core/sound.js), not this one's.

const FADE_IN_S = 2.8;
const FADE_OUT_S = 1.8;
const DIP_LEVEL = 0.4;
const GROUP = [null, 'voice', 'se', 'se', 'music']; // each channel's volume setting
// Every sound of the game is at this rate (`npm run verify` holds each file to it). A context decodes a sound to
// its own rate, and one left at the machine's (48,000 as a rule) makes more than twice the samples of each: a tune
// 44 MB where it is 20 MB, in four times the time. The browser brings the context's output to the machine's rate.
export const SOUND_RATE = 22050;

export class AudioOut {
  constructor(assets) {
    this.assets = assets;
    this.ctx = null;
    this.channels = [];
    this.levels = { voice: 1, se: 1, music: 1 }; // the player's own volumes, over the scripts' (setLevel)
    this.groups = null;
  }

  /**
   * Called from the start gesture, so the browser lets it play. `rate`: the context's, or 0 for the machine's own;
   * a browser that refuses the rate gets its own too.
   */
  start(rate = SOUND_RATE) {
    try {
      this.ctx = rate ? new AudioContext({ sampleRate: rate }) : new AudioContext();
    } catch {
      this.ctx = new AudioContext();
    }
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    if (this.muted) this.master.gain.value = 0;
    this.groups = {};
    for (const [name, level] of Object.entries(this.levels)) {
      const node = this.ctx.createGain();
      node.gain.value = level * level;
      node.connect(this.master);
      this.groups[name] = node;
    }
    this.channels = [null, 1, 2, 3, 4].map((n) => {
      if (!n) return null;
      const c = {
        source: null,
        volume: this.ctx.createGain(),
        fade: this.ctx.createGain(),
        left: this.ctx.createGain(),
        right: this.ctx.createGain(),
        merger: this.ctx.createChannelMerger(2),
      };
      c.left.connect(c.merger, 0, 0);
      c.right.connect(c.merger, 0, 1);
      c.merger.connect(c.fade);
      c.fade.connect(c.volume);
      c.volume.connect(this.groups[GROUP[n]]);
      return c;
    });
    return this.ctx;
  }

  /**
   * The port's volume setting for the voices, the sound effects (both channels) or the music: 0 to 1, squared into a
   * gain so that even steps sound even.
   */
  setLevel(group, level) {
    this.levels[group] = level;
    if (this.groups) this.groups[group].gain.value = level * level;
  }

  /** The sound knob: every channel silent, or not. */
  mute(on) {
    this.muted = on;
    if (this.master) this.master.gain.value = on ? 0 : 1;
  }

  resume() {
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  }

  suspend() {
    if (this.ctx?.state === 'running') this.ctx.suspend();
  }

  ch(n) {
    return this.ctx ? this.channels[n] : null;
  }

  play(n, name, loop, { volume, pan, fadeIn }) {
    const c = this.ch(n);
    if (!c) return;
    this.stopSource(c);
    const buffer = this.assets.sound(name);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    if (buffer.numberOfChannels === 1) {
      src.connect(c.left);
      src.connect(c.right);
    } else {
      const split = this.ctx.createChannelSplitter(2);
      src.connect(split);
      split.connect(c.merger, 0, 0);
      split.connect(c.merger, 1, 1);
    }
    this.volume(n, volume);
    this.pan(n, pan);
    const t = this.ctx.currentTime;
    c.fade.gain.cancelScheduledValues(t);
    if (fadeIn) {
      c.fade.gain.setValueAtTime(0, t);
      c.fade.gain.linearRampToValueAtTime(1, t + FADE_IN_S);
    } else c.fade.gain.setValueAtTime(1, t);
    src.onended = () => {
      if (c.source === src) c.source = null;
    };
    src.start();
    c.source = src;
  }

  stopSource(c) {
    if (!c.source) return;
    const src = c.source;
    c.source = null;
    try {
      src.stop();
    } catch {
      // already stopped
    }
    src.disconnect();
  }

  stop(n) {
    const c = this.ch(n);
    if (!c) return;
    this.stopSource(c);
    c.fade.gain.cancelScheduledValues(this.ctx.currentTime);
    c.fade.gain.setValueAtTime(1, this.ctx.currentTime);
  }

  volume(n, v) {
    const c = this.ch(n);
    if (c) c.volume.gain.setValueAtTime(v / 1000, this.ctx.currentTime);
  }

  pan(n, p) {
    const c = this.ch(n);
    if (!c) return;
    const t = this.ctx.currentTime;
    c.left.gain.setValueAtTime(Math.min(2000 - p, 1000) / 1000, t);
    c.right.gain.setValueAtTime(Math.min(p, 1000) / 1000, t);
  }

  /** A fade-in set on a playing channel starts it again from silence. */
  fadeIn(n) {
    const c = this.ch(n);
    if (!c?.source) return;
    const t = this.ctx.currentTime;
    c.fade.gain.cancelScheduledValues(t);
    c.fade.gain.setValueAtTime(0, t);
    c.fade.gain.linearRampToValueAtTime(1, t + FADE_IN_S);
  }

  /** Down to silence over 1.8 s from full, then the channel stops. */
  fadeOut(n) {
    const c = this.ch(n);
    if (!c?.source) return;
    const t = this.ctx.currentTime;
    const level = c.fade.gain.value;
    const end = t + FADE_OUT_S * level;
    c.fade.gain.cancelScheduledValues(t);
    c.fade.gain.setValueAtTime(level, t);
    c.fade.gain.linearRampToValueAtTime(0, end);
    const src = c.source;
    try {
      src.stop(end);
    } catch {
      // already stopped
    }
  }

  /** Toward 40 %, 2.8 s from full, and it stays there. */
  dip(n) {
    const c = this.ch(n);
    if (!c) return;
    const t = this.ctx.currentTime;
    const level = c.fade.gain.value;
    c.fade.gain.cancelScheduledValues(t);
    c.fade.gain.setValueAtTime(level, t);
    c.fade.gain.linearRampToValueAtTime(DIP_LEVEL, t + (FADE_IN_S * Math.abs(level - DIP_LEVEL)) / 0.6);
  }
}
