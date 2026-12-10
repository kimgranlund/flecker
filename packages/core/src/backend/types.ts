import type { IR } from '../compile/ir.js';
import type { RawPassHooks } from '../define/types.js';
import type { FrameValues } from '../types.js';

/** A raw pass ready to run: its hooks, live param values and scene path. */
export interface RawPass {
  readonly path: string;
  readonly hooks: RawPassHooks<unknown, unknown>;
  readonly params: Readonly<Record<string, unknown>>;
}

/** What a backend reports after a successful `init`. */
export interface Capabilities {
  readonly maxTextureSize: number;
  /** `KHR_parallel_shader_compile` is available (scheduler spec). */
  readonly parallelCompile: boolean;
  /** Density targets are RG16F; otherwise RGBA8, saturating at 4 (pass-graph spec). */
  readonly floatTargets?: boolean;
  /** RGBA16F renders: the scene can draw in linear and present once (ADR-0007). */
  readonly linearTargets?: boolean;
}

/** Options for `Backend.prepare`. */
export interface PrepareOptions {
  /** Report a failure; the pass at `path` (or the plugin use inside it) is skipped. */
  onError(path: string, err: unknown): void;
  /** Write the current value of the param at `path` into `out` (uniform data). */
  uniform(path: string, out: Float32Array): void;
  /** Attribute data of buffer `id` (`count × size` floats), generated on demand. */
  buffer(id: string): Float32Array;
  /** When true, don't wait on parallel compile: block on link status instead (hidden tab, sync swap). */
  sync(): boolean;
  /**
   * When true, the canvas is showing frames (after reveal): warm programs that draw to the
   * canvas in a 1×1 off-screen target instead, since any draw to the canvas between frames
   * would present a cleared buffer (FR-062).
   */
  offscreen?(): boolean;
  /** The live array of signal uniform `name` (`uSig_pointer_pos`), uploaded every frame. */
  signal?(name: string): Float32Array | undefined;
}

/** A step result: `'wait'` means the GPU is still compiling; yield to a timer, not a busy loop. */
export type PrepareStep = 'wait' | undefined;

/** Outcome of a finished `prepare`. */
export interface Prepared {
  /** Passes that will run. */
  readonly active: number;
  /** Passes skipped because they failed to compile, link or set up. */
  readonly failed: number;
}

/**
 * The contract between the runtime and a rendering backend (ir spec). The backend is the
 * only place GL calls happen, apart from raw passes.
 */
export interface Backend {
  /** Acquire a context on `canvas`. Returns `null` when the backend can't run (tier `none`). */
  init(canvas: HTMLCanvasElement): Capabilities | null;
  /**
   * Build the resources for `ir` in steps (scheduler spec). The current passes keep
   * rendering until the generator returns; then the new ones swap in atomically and
   * unused old resources are released.
   */
  prepare(
    ir: IR,
    raw: ReadonlyMap<string, RawPass>,
    opts: PrepareOptions,
  ): Generator<PrepareStep, Prepared>;
  /** Set a uniform of one pass (FR-061: no recompile). `data` holds up to 4 components. */
  setUniform(pass: string, name: string, data: ArrayLike<number>): void;
  /** Release the current passes' resources. */
  releasePasses(): void;
  /** Resize the drawing buffer, in device pixels. */
  resize(width: number, height: number): void;
  /** Run every active pass for one frame. */
  execute(frame: FrameValues): void;
  /**
   * Positions from the capture pass `pass` (`capture.<set>` world, `capture.<set>.screen`
   * after screen-stage operators) at `frame`'s time (ADR-0022): `count × 3` floats, or
   * `null` without that pass. Optional capability.
   */
  capture?(pass: string, frame: FrameValues): Float32Array | null;
  /** Run or skip a pass (a sleeping simulation keeps its last state; NFR-005). */
  setActive?(pass: string, active: boolean): void;
  /** Zero every simulation state (seek, reduced motion; pass-graph spec). */
  clearStates?(): void;
  /** The current state of simulation `name`, `count × 4` floats (tests, devtools). */
  readState?(name: string): Float32Array | null;
  /**
   * Run every active pass but simulations into an offscreen RGBA8 target of `frame`'s buffer
   * size and read it back: premultiplied RGBA rows, bottom row first (FR-093). `null` when
   * it can't (lost context, too large). Optional capability.
   */
  poster?(frame: FrameValues): Uint8Array | null;
  /** Time each active pass on the GPU, or stop (ADR-0034). Returns whether it can. */
  setTiming?(on: boolean): boolean;
  /** Latest GPU ms by pass id while timing is on; a reused map. */
  timings?(): ReadonlyMap<string, number>;
  /** Clear the screen to transparent. */
  clear(): void;
  /** Release everything. The backend can't be used afterwards. */
  dispose(): void;
  onContextLost(cb: () => void): void;
  onContextRestored(cb: () => void): void;
}
