/** Quality tier picked by the capability probe (quality-tiers spec). */
export type Tier = 'high' | 'medium' | 'low';

/** Named easing for clock phases. */
export type Ease = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

/** A named 0→1 progress value derived from elapsed time, such as `intro`. */
export interface PhaseOptions {
  /** Seconds of elapsed time before the phase starts. */
  delay: number;
  /** Seconds the phase takes to go from 0 to 1. */
  duration: number;
  /** Easing applied to the progress. Default `linear`. */
  ease?: Ease;
}

/** Clock settings carried by a scene (clock-timeline spec). */
export interface ClockOptions {
  /** Multiplier from elapsed time to scene time. Default 1. */
  timeScale?: number;
  /** Seconds added to elapsed time before scaling, to begin mid-cycle (FR-024). */
  startOffset?: number;
  /** Named phases, such as `intro`. */
  phases?: Record<string, PhaseOptions>;
  /** Optional global loop: scene time wraps at this many seconds. */
  loop?: { duration: number };
}

/**
 * Per-frame values handed to passes and to `frame` listeners. One object is reused
 * every frame, so copy any value you need to keep.
 */
export interface FrameValues {
  /** Scene time in seconds (scaled, offset, pausable, seekable). */
  readonly time: number;
  /** Elapsed play time in seconds (pausable, seekable, unscaled). */
  readonly elapsed: number;
  /** Seconds since the player started running, unaffected by pause. */
  readonly wall: number;
  /** Clamped seconds since the previous frame; 0 when paused or frozen. */
  readonly dt: number;
  /** Canvas size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixel ratio after clamping. */
  readonly dpr: number;
  /** Drawing-buffer size in device pixels. */
  readonly bufferWidth: number;
  readonly bufferHeight: number;
  /** Phase progress values, 0→1, by name. */
  readonly phases: Readonly<Record<string, number>>;
}

/** Information passed to `frame` listeners. */
export type FrameInfo = FrameValues;

/** Options for `createPlayer` (runtime-lifecycle spec). */
export interface PlayerOptions {
  /** DPR clamp range. Default `[1, 2]`. */
  dpr?: [min: number, max: number];
  /** `respect` (default) freezes time under `prefers-reduced-motion: reduce`. */
  reducedMotion?: 'respect' | 'ignore';
  /** Canvas fade-in, in seconds, run on the compositor. `false` shows it at once. Default `{ duration: 2.1 }`. */
  reveal?: { duration: number; easing?: string } | false;
  /** Show a still of the last frame while the page is hidden. Default `true`. */
  snapshotOnHide?: boolean;
  /** Image shown when WebGL2 is unavailable. */
  poster?: string | (() => Promise<Blob>);
  /** Upper bound for a frame's `dt`, in seconds. Default `1/30`. */
  maxDt?: number;
  /** Start playing once ready. Default `true`. */
  autoplay?: boolean;
  /** Rendering backend. Default `new WebGL2Backend()`. */
  backend?: import('./backend/types.js').Backend;
  /** Compile a capture pass per set so `player.capture(set)` works (tests, devtools; ADR-0022). */
  capture?: boolean;
  /** Use this tier instead of probing the device (quality-tiers spec). WebGL2 is still required. */
  tier?: Tier;
  /**
   * Step down one tier when frames stay slow (ADR-0015). On by default, off when `tier` is
   * forced. An object tunes it: `minFps` (default 50), `window` and `warmup` in seconds
   * (default 2 each). Never steps back up.
   */
  adaptive?: boolean | { minFps?: number; window?: number; warmup?: number };
}

/** Player states (runtime-lifecycle spec state machine). */
export type PlayerState =
  | 'idle'
  | 'preparing'
  | 'running'
  | 'paused'
  | 'lost'
  | 'fallback'
  | 'destroyed';

/** Events a player emits. */
export interface PlayerEvents {
  /** Fires exactly once, with a `document.timeline` time, also on failure and fallback (FR-050). */
  ready: (timelineTime: number) => void;
  frame: (info: FrameInfo) => void;
  tier: (tier: Tier | 'none') => void;
  /** Never thrown into host code. */
  error: (err: import('./errors.js').PlayerError) => void;
  /** Recoverable problems: clamped values, unused params (ADR-0019). */
  warn: (w: import('./errors.js').PlayerError) => void;
  contextlost: () => void;
  contextrestored: () => void;
  /**
   * A compile became current: at start-up, after a `setScene` swap, a structural param
   * change, a tier change and a context restore. Devtools refresh on it (ADR-0034).
   */
  scene: () => void;
}

/** One param of the current scene, for devtools (ADR-0034). */
export interface ParamInfo {
  /** Dot path, e.g. `passes.0.look.color`. */
  readonly path: string;
  /** Its schema: type, default, range, unit, options. */
  readonly param: import('./params/types.js').Param;
  readonly value: unknown;
  /** Changing it rebuilds the scene in the background instead of setting a uniform. */
  readonly structural: boolean;
}

/** What `player.debug.inspect()` returns (ADR-0034). */
export interface Inspection {
  /** The current IR as compiled: passes in order, programs with GLSL and source maps. Read-only. */
  readonly ir: import('./compile/ir.js').IR;
  readonly params: readonly ParamInfo[];
  readonly tier: Tier | 'none';
}

/** The size of a poster (FR-093). Each defaults to the player's current one. */
export interface PosterSize {
  /** CSS px, the scene's world units (ADR-0005). */
  readonly width?: number;
  readonly height?: number;
  /** Device pixels per CSS px: the PNG is `width × dpr` by `height × dpr`. */
  readonly dpr?: number;
}

/** `player.debug`: what devtools reads from a player (ADR-0034). */
export interface PlayerDebug {
  /**
   * The current scene as compiled, with every param's schema and value, or `null` before the
   * first compile. Allocates: call it on the `scene` event, not every frame.
   *
   * @example
   * ```ts
   * player.on('scene', () => console.log(player.debug.inspect()?.ir.passes.map((p) => p.id)));
   * ```
   */
  inspect(): Inspection | null;
  /**
   * Turn per-pass GPU timing on or off. Returns whether the context can time passes
   * (`EXT_disjoint_timer_query_webgl2`); while off, no query is made.
   *
   * @example
   * ```ts
   * const { debug } = player;
   * if (debug.timePasses(true)) setInterval(() => console.log(debug.passTimes()), 1000);
   * ```
   */
  timePasses(on: boolean): boolean;
  /**
   * The latest GPU milliseconds by pass id while timing is on, a few frames late; empty
   * otherwise. The map is reused, so read it rather than keep it.
   */
  passTimes(): ReadonlyMap<string, number>;
}

/** A running particle player. Every method is safe to call in any state and never throws. */
export interface Player<M = Record<string, unknown>> {
  readonly state: PlayerState;
  /** Typed param access by dot path (params spec, NFR-050). */
  readonly params: import('./runtime/params.js').Params<M>;
  readonly tier: Tier | 'none';
  readonly clock: import('./runtime/clock.js').Clock;
  play(): void;
  pause(): void;
  /** Jump to elapsed time `t` (seconds). Stateless output matches continuous play (FR-021). */
  seek(t: number): void;
  /**
   * Replace the scene without a remount (FR-005). It compiles and prepares in the background
   * while the current scene keeps drawing, then swaps (FR-062); the promise settles then, or
   * when a newer call supersedes it. Programs shared by hash are reused. Until the swap,
   * `params` address the new scene: sets are queued for it.
   */
  setScene(scene: import('./define/scene.js').Scene<unknown>): Promise<void>;
  /**
   * Render one frame at elapsed time `t` (default: now) off screen and return it as a PNG
   * (FR-093). The canvas keeps playing; pointer effects and simulations restart from rest,
   * as after `seek`. Resolves `null` with an `error` event when it can't (before `ready`, in
   * fallback, a lost context, a size over the GPU's limit).
   *
   * @example
   * ```ts
   * const png = await player.poster(4, { width: 1200, height: 630, dpr: 1 });
   * if (png) open(URL.createObjectURL(png));
   * ```
   */
  poster(t?: number, size?: PosterSize): Promise<Blob | null>;
  /**
   * Positions of every particle of `set` at the current time, `count × 3` floats (CSS px,
   * y up): `world` after the position pipe, `screen` after screen-stage operators too.
   * Needs `createPlayer(…, { capture: true })`; `null` otherwise.
   */
  capture(set: string, stage?: 'world' | 'screen'): Float32Array | null;
  /**
   * The current state of simulation `name`, `count × 4` floats, or `null` (tests, devtools;
   * reads back from the GPU, so don't call it every frame).
   */
  readState(name: string): Float32Array | null;
  /** Simulations that stepped on the last frame, by name: `false` while asleep or paused (NFR-005). */
  readonly awake: Readonly<Record<string, boolean>>;
  /**
   * Read-only views and switches for devtools and tests (ADR-0034). Nothing here runs until
   * called; pass timing stays off until `debug.timePasses(true)`.
   */
  readonly debug: PlayerDebug;
  /** Subscribe to an event. Returns an unsubscribe function. */
  on<E extends keyof PlayerEvents>(event: E, cb: PlayerEvents[E]): () => void;
  /** Release every GL object, observer and listener (NFR-041). */
  destroy(): void;
}
