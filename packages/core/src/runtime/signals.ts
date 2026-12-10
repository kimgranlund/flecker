import type { SignalUse } from '../compile/compile.js';
import type { SignalEnv, ViewInfo } from '../define/types.js';

interface Attached {
  readonly use: SignalUse;
  readonly state: unknown;
}

/**
 * Runs a scene's signals (signals spec): attaches the enabled ones, updates their uniform
 * arrays and CPU values once per frame without allocating, and detaches them. A disabled
 * signal keeps zeroed uniforms and default CPU values, so programs are the same either way.
 */
export class SignalRunner {
  private uses: readonly SignalUse[] = [];
  private attached: Attached[] = [];
  private readonly ctx: {
    dt: number;
    elapsed: number;
    view: ViewInfo;
    values: Readonly<Record<string, unknown>>;
    canvas: HTMLCanvasElement;
  };

  constructor(
    canvas: HTMLCanvasElement,
    view: ViewInfo,
    private readonly onError: (path: string, err: unknown) => void,
  ) {
    this.ctx = { dt: 0, elapsed: 0, view, values: {}, canvas };
  }

  /** Detach the current signals, then attach `uses` that are enabled under `env`. */
  set(uses: readonly SignalUse[], env: SignalEnv): void {
    this.detach();
    this.uses = uses;
    for (const use of uses) {
      let enabled = true;
      try {
        enabled = use.hooks.enabled ? use.hooks.enabled(env) !== false : true;
        if (!enabled) continue;
        this.ctx.values = use.values;
        const state = use.hooks.attach ? use.hooks.attach(this.ctx) : undefined;
        this.attached.push({ use, state });
      } catch (err) {
        this.onError(use.path, err);
      }
    }
  }

  /** Re-evaluate `enabled` and start every signal from rest (reduced motion changed). */
  reset(env: SignalEnv): void {
    this.set(this.uses, env);
  }

  /** Run every attached signal's `update`. A signal that throws is detached and reported. */
  update(dt: number, elapsed: number): void {
    const ctx = this.ctx;
    ctx.dt = dt;
    ctx.elapsed = elapsed;
    for (let i = 0; i < this.attached.length; i++) {
      const a = this.attached[i] as Attached;
      const update = a.use.hooks.update;
      if (!update) continue;
      ctx.values = a.use.values;
      try {
        update(a.state, ctx, a.use.data, a.use.cpu);
      } catch (err) {
        this.attached.splice(i--, 1);
        this.release(a);
        this.onError(a.use.path, err);
      }
    }
  }

  /** Detach every signal and zero its values. */
  detach(): void {
    for (const a of this.attached.splice(0)) this.release(a);
    for (const use of this.uses) {
      for (const k of Object.keys(use.data)) use.data[k]?.fill(0);
      Object.assign(use.cpu, use.defaults);
    }
  }

  private release(a: Attached): void {
    try {
      a.use.hooks.detach?.(a.state);
    } catch (err) {
      this.onError(a.use.path, err);
    }
    for (const k of Object.keys(a.use.data)) a.use.data[k]?.fill(0);
    Object.assign(a.use.cpu, a.use.defaults);
  }
}
