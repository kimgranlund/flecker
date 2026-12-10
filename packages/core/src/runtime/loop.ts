/** The timing functions the frame loop needs; injected so the loop is testable without a browser. */
export interface LoopEnv {
  requestAnimationFrame(cb: (now: number) => void): number;
  cancelAnimationFrame(id: number): void;
}

/**
 * The frame loop (runtime-lifecycle spec, ADR-0013). At most one frame is ever pending.
 * When `wants()` turns false the loop stops; `request()` resumes it, and the first frame
 * after a resume resets the timer so time never jumps.
 */
export class FrameLoop {
  private id = 0;
  private pending = false;
  private resumed = true;
  private last = 0;

  constructor(
    private readonly env: LoopEnv,
    private readonly wants: () => boolean,
    private readonly advancing: () => boolean,
    private readonly maxDt: number,
    private readonly onFrame: (dt: number, now: number) => void,
  ) {
    this.tick = this.tick.bind(this);
  }

  /** Whether a frame is currently requested. */
  get isPending(): boolean {
    return this.pending;
  }

  /** Request a frame if one is wanted and none is pending. */
  request(): void {
    if (this.pending || !this.wants()) return;
    this.pending = true;
    this.id = this.env.requestAnimationFrame(this.tick);
  }

  /** Cancel any pending frame. The next frame resets the timer. */
  cancel(): void {
    if (this.pending) this.env.cancelAnimationFrame(this.id);
    this.pending = false;
    this.resumed = true;
  }

  private tick(now: number): void {
    this.pending = false;
    if (!this.wants()) {
      this.resumed = true;
      return;
    }
    if (this.resumed) {
      this.last = now;
      this.resumed = false;
    }
    const advancing = this.advancing();
    const dt = advancing ? Math.min(Math.max(0, (now - this.last) / 1000), this.maxDt) : 0;
    this.last = now;
    if (!advancing) this.resumed = true;
    this.onFrame(dt, now);
    this.request();
  }
}
