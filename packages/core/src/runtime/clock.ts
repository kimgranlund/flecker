import type { ClockOptions, Ease, PhaseOptions } from '../types.js';

const EASES: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => t * (2 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
};

/**
 * Turns elapsed play time into scene time and phase progress (clock-timeline spec).
 * Scene time = `(elapsed + startOffset) × timeScale`, optionally wrapped by `loop`.
 *
 * @example
 * ```ts
 * const clock = new Clock({ timeScale: 0.5, phases: { intro: { delay: 1, duration: 2 } } });
 * clock.tick(2);
 * clock.time;           // 1
 * clock.phases.intro;   // 0.5
 * ```
 */
export class Clock {
  /** Seconds since the player started running, unaffected by pause. */
  wall = 0;
  /** Seconds of play: pausable and seekable, unscaled. */
  elapsed = 0;
  /** Scene time in seconds. */
  time = 0;
  /** Phase progress values, 0→1, by name. */
  readonly phases: Record<string, number> = {};
  /** Elapsed time at which the last phase ends (0 with no phases). */
  end = 0;

  private names: string[] = [];
  private all: Record<string, PhaseOptions> = {};
  private readonly scale: number;
  private readonly offset: number;
  private readonly loop: number;

  constructor(private readonly options: ClockOptions = {}) {
    this.scale = options.timeScale ?? 1;
    this.offset = options.startOffset ?? 0;
    this.loop = options.loop?.duration ?? 0;
    this.setPhases({});
  }

  /**
   * Set the phases operators declare (`main.intro`), alongside the scene's own
   * (clock-timeline spec). Not for the frame loop: it allocates.
   */
  setPhases(extra: Readonly<Record<string, PhaseOptions>>): void {
    this.all = { ...this.options.phases, ...extra };
    for (const name of this.names) if (!(name in this.all)) delete this.phases[name];
    this.names = Object.keys(this.all);
    let end = 0;
    for (const name of this.names) {
      const p = this.all[name];
      if (p) end = Math.max(end, p.delay + p.duration);
      this.phases[name] = 0;
    }
    this.end = end;
    this.update();
  }

  /** Advance elapsed time by `dt` seconds. */
  tick(dt: number): void {
    this.elapsed += dt;
    this.update();
  }

  /** Set elapsed time to `t` seconds (never negative). */
  seek(t: number): void {
    this.elapsed = Math.max(0, t);
    this.update();
  }

  private update(): void {
    let t = (this.elapsed + this.offset) * this.scale;
    if (this.loop > 0) t = ((t % this.loop) + this.loop) % this.loop;
    this.time = t;
    const phases = this.all;
    for (let i = 0; i < this.names.length; i++) {
      const name = this.names[i] as string;
      const p = phases[name];
      if (!p) continue;
      const k =
        p.duration > 0 ? (this.elapsed - p.delay) / p.duration : this.elapsed >= p.delay ? 1 : 0;
      this.phases[name] = EASES[p.ease ?? 'linear'](Math.min(1, Math.max(0, k)));
    }
  }
}
