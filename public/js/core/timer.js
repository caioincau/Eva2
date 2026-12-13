// The 10 ms clock of timer.* (docs/engine-spec.md, Waits, The 10 ms clock). It runs on real time, through
// load pauses too, as the original's multimedia timer does on its own thread. `now()` gives milliseconds.

export class Timer {
  constructor(now) {
    this.now = now;
    this.running = false;
    this.base = 0; // the time elapsed counts from, while running
    this.stopped = 0; // elapsed, while stopped
    this.target = 0;
  }

  elapsed() {
    return this.running ? Math.floor((this.now() - this.base) / 10) : this.stopped;
  }

  /** timer.start: from 0, running, and the target at 0 with it (0x418d50), so a timer.delta after it counts from the start. */
  start() {
    this.base = this.now();
    this.running = true;
    this.target = 0;
  }

  /** timer.end */
  end() {
    this.stopped = this.elapsed();
    this.running = false;
  }

  /** timer.wait n: with the clock stopped, it starts from 0 with target n; running, the target is elapsed + n. */
  wait(n) {
    if (!this.running) {
      this.start();
      this.target = n;
    } else this.target = this.elapsed() + n;
  }

  /** timer.delta n: n after the previous target, so a run of them keeps time. */
  delta(n) {
    if (!this.running) this.start();
    this.target += n;
  }

  /** timer.abs n: n after timer.start. */
  abs(n) {
    if (!this.running) this.start();
    this.target = n;
  }

  reached() {
    return this.elapsed() >= this.target;
  }

  /** A skip ends a timer wait at once, with elapsed time set to the target (0x418f10). */
  finish() {
    if (this.running) this.base = Math.min(this.base, this.now() - this.target * 10);
    else this.stopped = Math.max(this.stopped, this.target);
  }
}
