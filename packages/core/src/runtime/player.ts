import type { Backend, Prepared, PrepareOptions, PrepareStep } from '../backend/types.js';
import { WebGL2Backend } from '../backend/webgl2.js';
import { type CompileResult, compile, type ParamEntry } from '../compile/compile.js';
import type { Binding } from '../compile/particles.js';
import { sampleTrack, type Track } from '../compile/timeline.js';
import { registry } from '../define/registry.js';
import type { Scene as SceneOf } from '../define/scene.js';
import { PlayerError, toPlayerError } from '../errors.js';
import { writeUniform } from '../params/coerce.js';
import type {
  FrameValues,
  Inspection,
  ParamInfo,
  Player,
  PlayerDebug,
  PlayerEvents,
  PlayerOptions,
  PlayerState,
  PosterSize,
  Tier,
} from '../types.js';
import { Clock } from './clock.js';
import { Emitter } from './emitter.js';
import { FrameLoop } from './loop.js';
import { ParamStore, type Params } from './params.js';
import { browserEnv, runTask, type TaskHandle } from './scheduler.js';
import { SignalRunner } from './signals.js';
import { browserProbe, probeTier, stepDown, TIER_SETTINGS } from './tier.js';

/** Premultiplied RGBA, bottom row first (as GL reads it), to a PNG. */
async function encodePng(px: Uint8Array, w: number, h: number): Promise<Blob> {
  const img = new ImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const from = (h - 1 - y) * w * 4;
    const to = y * w * 4;
    for (let i = 0; i < w * 4; i += 4) {
      const a = px[from + i + 3] as number;
      const k = a > 0 ? 255 / a : 0;
      d[to + i] = (px[from + i] as number) * k;
      d[to + i + 1] = (px[from + i + 1] as number) * k;
      d[to + i + 2] = (px[from + i + 2] as number) * k;
      d[to + i + 3] = a;
    }
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h);
    (c.getContext('2d') as OffscreenCanvasRenderingContext2D).putImageData(img, 0, 0);
    return c.convertToBlob({ type: 'image/png' });
  }
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  (c.getContext('2d') as CanvasRenderingContext2D).putImageData(img, 0, 0);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  );
}

/** `debug.passTimes()` without a timing backend. */
const NO_TIMES: ReadonlyMap<string, number> = new Map();

type Scene = SceneOf<unknown>;

const DEFAULT_REVEAL: { duration: number; easing?: string } = { duration: 2.1 };
const DEFAULT_DPR: [number, number] = [1, 2];
const DEFAULT_MAX_DT = 1 / 30;
/** Adaptive downgrade defaults (ADR-0015): seconds of warm-up and window, frames per second. */
const ADAPTIVE = { minFps: 50, window: 2, warmup: 2 };
/** A gap between frames longer than this is a stall or a tab switch: start the window again. */
const STALL_MS = 250;

interface MutableFrame {
  time: number;
  elapsed: number;
  wall: number;
  dt: number;
  width: number;
  height: number;
  dpr: number;
  bufferWidth: number;
  bufferHeight: number;
  phases: Readonly<Record<string, number>>;
}

function timelineTime(): number {
  const t = document.timeline?.currentTime;
  return typeof t === 'number' ? t : performance.now();
}

/**
 * Create a player for `scene` on `canvas` (FR-001). Start-up runs after the current task,
 * so listeners added right after this call see `ready`. Never throws: problems are
 * reported as `error` events and the player falls back.
 *
 * @example
 * ```ts
 * const player = createPlayer(canvas, scene, { reveal: { duration: 1 } });
 * player.on('ready', (t) => console.log('ready at', t));
 * ```
 */
export function createPlayer<M>(
  canvas: HTMLCanvasElement,
  scene: SceneOf<M>,
  options: PlayerOptions = {},
): Player<M> {
  return new PlayerImpl(canvas, scene as Scene, options ?? {}) as unknown as Player<M>;
}

class PlayerImpl implements Player {
  state: PlayerState = 'idle';
  tier: Tier | 'none' = 'none';
  clock: Clock;
  readonly params: Params;

  private readonly emitter = new Emitter<PlayerEvents>();
  private readonly backend: Backend;
  private readonly loop: FrameLoop;
  private readonly frame: MutableFrame;
  private readonly cleanups: (() => void)[] = [];
  private readonly container: Element;
  private scene: Scene;
  private readyFired = false;
  private dirty = true;
  private inView = true;
  private reduced = false;
  /** The backend renders to half-float targets: high and medium present in linear (ADR-0007). */
  private linearTargets = false;
  private stateBeforeLoss: PlayerState = 'running';
  private runStart = 0;
  private reveal: Animation | null = null;
  private revealStart = 0;
  private overlay: HTMLCanvasElement | null = null;
  private posterImg: HTMLImageElement | null = null;
  private posterUrl: string | null = null;
  private dprQuery: MediaQueryList | null = null;
  private compiled: CompileResult | null = null;
  private task: TaskHandle | null = null;
  /** Bumped by every compile, so a compile superseded by a listener's setScene is dropped. */
  private prepareToken = 0;
  /** Resolves the promise of the background swap in flight (FR-062). */
  private settleSwap: (() => void) | null = null;
  /** A `setScene` is being prepared: params queue for the new scene until it swaps in. */
  private nextScene: Scene | null = null;
  private readonly scratch = new Float32Array(4);
  private readonly store: ParamStore;
  /** Viewport values operator frame hooks read; updated in place on resize. */
  private readonly view = { width: 0, height: 0, minSide: 0, dpr: 1 };
  /** Frame hooks that threw: skipped until the scene is recompiled. */
  private readonly brokenHooks = new Set<object>();
  /** Simulations that stepped on the last frame. */
  readonly awake: Record<string, boolean> = {};
  readonly debug: PlayerDebug = {
    inspect: () => this.inspect(),
    timePasses: (on) => this.timePasses(on),
    passTimes: () => this.passTimes(),
  };
  private readonly signals: SignalRunner;
  private finePointer = false;
  /** Adaptive downgrade (ADR-0015): settings, or null when off. */
  private readonly adaptive: { minFps: number; window: number; warmup: number } | null;
  private perfStart = 0;
  private perfLast = 0;
  private perfSum = 0;
  private perfFrames = 0;
  private warmUntil = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    scene: Scene,
    private readonly options: PlayerOptions,
  ) {
    this.scene = scene;
    this.clock = new Clock(scene?.clock);
    this.container = canvas?.parentElement ?? canvas;
    this.backend = options.backend ?? new WebGL2Backend();
    // A forced tier is the author's choice, so it isn't adapted unless asked for.
    const a = options.adaptive ?? options.tier === undefined;
    this.adaptive = a === false ? null : { ...ADAPTIVE, ...(a === true ? {} : a) };
    this.frame = {
      time: 0,
      elapsed: 0,
      wall: 0,
      dt: 0,
      width: 0,
      height: 0,
      dpr: 1,
      bufferWidth: 0,
      bufferHeight: 0,
      phases: this.clock.phases,
    };
    this.loop = new FrameLoop(
      {
        requestAnimationFrame: (cb) => requestAnimationFrame(cb),
        cancelAnimationFrame: (id) => cancelAnimationFrame(id),
      },
      () => this.wantsFrame(),
      () => this.state === 'running' && !this.reduced,
      options.maxDt ?? DEFAULT_MAX_DT,
      (dt, now) => this.renderFrame(dt, now),
    );
    this.store = new ParamStore({
      entries: () => (this.nextScene ? null : (this.compiled?.params ?? null)),
      apply: (_path, entry) => this.applyParam(entry),
      restructure: () => this.restructure(),
      warn: (path, message) => this.emitter.emit('warn', new PlayerError(path, message)),
      error: (path, message, cause) =>
        this.emitter.emit('error', new PlayerError(path, message, cause)),
      sceneName: () => this.scene.name,
    });
    this.params = this.store;
    this.signals = new SignalRunner(canvas, this.view, (path, err) =>
      this.emitter.emit('error', toPlayerError(path, err)),
    );
    queueMicrotask(() => this.start());
  }

  // ---- public API ---------------------------------------------------------------

  on<E extends keyof PlayerEvents>(event: E, cb: PlayerEvents[E]): () => void {
    return this.emitter.on(event, cb);
  }

  play(): void {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.resetPerf();
    this.update();
  }

  pause(): void {
    if (this.state !== 'running') return;
    this.state = 'paused';
    for (const k of Object.keys(this.awake)) this.awake[k] = false;
    this.update();
  }

  seek(t: number): void {
    if (this.state === 'destroyed' || this.state === 'fallback') return;
    if (!Number.isFinite(t)) {
      this.fail('seek', new Error(`seek time must be a finite number, got ${t}`), false);
      return;
    }
    this.clock.seek(t);
    // Simulation state belongs to the moment it was made: start from rest (pass-graph spec).
    this.backend.clearStates?.();
    this.markDirty();
  }

  async poster(t?: number, size: PosterSize = {}): Promise<Blob | null> {
    const live = this.state === 'running' || this.state === 'paused';
    if (!this.compiled || !live || !this.backend.poster) return null;
    const time = t ?? this.clock.elapsed;
    const f = this.frame;
    const v = this.view;
    const width = size.width ?? f.width;
    const height = size.height ?? f.height;
    const dpr = size.dpr ?? f.dpr;
    const sizes = [width, height, dpr].every((n) => Number.isFinite(n) && n > 0);
    if (!(Number.isFinite(time) && time >= 0) || !sizes) {
      this.fail('poster', new Error('poster time and size must be positive finite numbers'), false);
      return null;
    }
    const saved = { w: f.width, h: f.height, dpr: f.dpr, bw: f.bufferWidth, bh: f.bufferHeight };
    const elapsed = this.clock.elapsed;
    let pixels: Uint8Array | null = null;
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    try {
      // Pointer effects and simulations restart from rest, as after a seek (clock-timeline spec).
      this.resetMotion();
      f.width = v.width = width;
      f.height = v.height = height;
      f.dpr = v.dpr = dpr;
      v.minSide = Math.min(width, height);
      f.bufferWidth = bw;
      f.bufferHeight = bh;
      this.clock.seek(time);
      this.syncFrame(0);
      pixels = this.backend.poster(this.frame);
    } catch (err) {
      this.fail('poster', err, false);
    } finally {
      f.width = v.width = saved.w;
      f.height = v.height = saved.h;
      f.dpr = v.dpr = saved.dpr;
      v.minSide = Math.min(saved.w, saved.h);
      f.bufferWidth = saved.bw;
      f.bufferHeight = saved.bh;
      this.clock.seek(elapsed);
      this.syncFrame(0);
      this.markDirty();
    }
    if (!pixels) {
      if (this.state !== 'destroyed')
        this.fail('poster', new Error('could not render the poster'), false);
      return null;
    }
    try {
      return await encodePng(pixels, bw, bh);
    } catch (err) {
      this.fail('poster', err, false);
      return null;
    }
  }

  capture(set: string, stage: 'world' | 'screen' = 'world'): Float32Array | null {
    if (!this.compiled || this.state === 'destroyed' || this.state === 'fallback') return null;
    const id = stage === 'screen' ? `capture.${set}.screen` : `capture.${set}`;
    try {
      this.syncFrame(0);
      return this.backend.capture?.(id, this.frame) ?? null;
    } catch (err) {
      this.fail(id, err, false);
      return null;
    }
  }

  readState(name: string): Float32Array | null {
    if (!this.compiled || this.state === 'destroyed' || this.state === 'fallback') return null;
    try {
      return this.backend.readState?.(name) ?? null;
    } catch (err) {
      this.fail(`state.${name}`, err, false);
      return null;
    }
  }

  private inspect(): Inspection | null {
    const c = this.compiled;
    if (!c || this.state === 'destroyed') return null;
    const params: ParamInfo[] = [];
    for (const [path, e] of c.params)
      params.push({ path, param: e.param, value: e.value, structural: e.structural === true });
    return { ir: c.ir, params, tier: this.tier };
  }

  private timePasses(on: boolean): boolean {
    if (this.state === 'destroyed') return false;
    try {
      return this.backend.setTiming?.(on) ?? false;
    } catch (err) {
      this.fail('debug.timePasses', err, false);
      return false;
    }
  }

  private passTimes(): ReadonlyMap<string, number> {
    return this.backend.timings?.() ?? NO_TIMES;
  }

  async setScene(scene: Scene): Promise<void> {
    if (this.state === 'destroyed' || this.state === 'fallback' || this.state === 'idle') return;
    try {
      if (scene?.kind !== 'scene') {
        throw new PlayerError('scene', 'setScene needs a scene made with defineScene');
      }
      if (this.state === 'preparing') {
        // Start-up is still preparing the old scene: restart it with this one.
        this.useScene(scene);
        this.task?.cancel();
        this.beginPrepare();
        return;
      }
      // FR-005, FR-062: the current scene keeps drawing while the new one compiles and
      // prepares in budgeted steps; it swaps in at the end. A newer call wins. Params set
      // from here on address the new scene, so forget the old scene's now, not at the swap.
      this.nextScene = scene;
      this.store.forget();
      await this.background(
        () => this.compileScene(undefined, scene),
        (compiled) => {
          this.nextScene = null;
          const queued = this.store.takePending();
          this.useScene(scene, false);
          this.adopt(compiled);
          if (this.reduced) this.freezeAtPhaseEnd();
          if (queued)
            this.store.batch(() => {
              for (const [k, v] of queued) this.store.set(k, v);
            });
        },
        'setScene',
      );
      // A failed swap must not leave params queuing for a scene that never arrives.
      if (this.nextScene === scene) this.nextScene = null;
    } catch (err) {
      if (this.nextScene === scene) this.nextScene = null;
      this.fail('setScene', err, false);
    }
  }

  // Make `scene` current with a fresh clock; `forget` drops params set for the old scene.
  private useScene(scene: Scene, forget = true): void {
    this.scene = scene;
    if (forget) this.store.forget();
    this.clock = new Clock(scene.clock);
    this.frame.phases = this.clock.phases;
  }

  destroy(): void {
    if (this.state === 'destroyed') return;
    this.state = 'destroyed';
    this.loop.cancel();
    this.task?.cancel();
    this.task = null;
    this.settleSwap?.();
    this.settleSwap = null;
    this.nextScene = null;
    this.store.clear();
    this.signals.detach();
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        // Cleanup must finish for every item; nothing to report after destroy.
      }
    }
    this.reveal?.cancel();
    this.reveal = null;
    try {
      this.backend.dispose();
    } catch {
      // Same as above.
    }
    this.overlay?.remove();
    this.overlay = null;
    this.posterImg?.remove();
    this.posterImg = null;
    if (this.posterUrl) URL.revokeObjectURL(this.posterUrl);
    this.emitter.clear();
  }

  // ---- start-up -----------------------------------------------------------------

  private start(): void {
    if (this.state !== 'idle') return; // destroyed before start-up began
    try {
      if (!(this.canvas instanceof HTMLCanvasElement)) {
        throw new PlayerError('canvas', 'createPlayer needs an HTMLCanvasElement');
      }
      if (this.scene?.kind !== 'scene') {
        throw new PlayerError('scene', 'createPlayer needs a scene made with defineScene');
      }
      this.state = 'preparing';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.canvas.tabIndex = -1;
      this.canvas.style.opacity = '0';

      const caps = this.backend.init(this.canvas);
      if (!caps) {
        this.fallback();
        return;
      }
      this.linearTargets = caps.linearTargets === true;
      this.tier = this.options.tier ?? probeTier(browserProbe(caps.maxTextureSize));
      this.emitter.emit('tier', this.tier);
      if (this.state !== 'preparing') return; // destroyed by a listener

      this.listen();
      this.measure();
      this.beginPrepare();
    } catch (err) {
      this.fail('startup', err, true);
    }
  }

  // Compile, then prepare in budgeted steps (scheduler spec). Never waits on rAF, so a
  // player mounted in a hidden tab still reaches `ready`.
  private beginPrepare(values?: ReadonlyMap<string, unknown>): void {
    const token = ++this.prepareToken;
    const compiled = this.compileScene(values);
    if (this.state !== 'preparing' || token !== this.prepareToken) return;
    this.adopt(compiled);
    this.task = runTask(
      this.backend.prepare(compiled.ir, compiled.raw, this.prepareOptions(compiled)),
      browserEnv,
      TIER_SETTINGS[this.tier === 'none' ? 'high' : this.tier].startupMs,
      (prepared) => this.finishStart(prepared),
      (err) => this.fail('startup', err, true),
    );
  }

  private finishStart(prepared: Prepared): void {
    this.task = null;
    const lost = this.state === 'lost';
    if (this.state !== 'preparing' && !lost) return;
    try {
      // ADR-0019: fall back to the poster only when no pass can render.
      if (prepared.active === 0 && this.scene.passes.length > 0) {
        this.fallback();
        return;
      }
      // No synchronous warm frame: prepare already warmed each program with its own state
      // (ADR-0020), and a full frame here would be one long task for large sets (NFR-004).
      if (this.reduced) this.freezeAtPhaseEnd();
      this.runStart = performance.now();
      this.resetPerf();
      const next = this.options.autoplay === false ? 'paused' : 'running';
      if (lost) this.stateBeforeLoss = next;
      else this.state = next;
      this.startReveal();
      this.fireReady();
      this.markDirty();
    } catch (err) {
      this.fail('startup', err, true);
    }
  }

  private compileScene(given?: ReadonlyMap<string, unknown>, scene = this.scene): CompileResult {
    // Sets made before the first compile join the values; unknown paths are errors as usual.
    const pending = this.store.takePending();
    const values = pending ? new Map([...(given ?? []), ...pending]) : given;
    const r = compile(scene, registry, {
      ...(values ? { values } : {}),
      capture: this.options.capture === true,
      view: this.view,
      tier: this.tier === 'none' ? 'high' : this.tier,
      linear: this.linearTargets && (this.tier === 'high' || this.tier === 'medium'),
    });
    for (const e of r.errors) this.emitter.emit('error', new PlayerError(e.path, e.message));
    for (const w of r.warnings) this.emitter.emit('warn', new PlayerError(w.path, w.message));
    for (const path of pending?.keys() ?? [])
      if (!r.params.has(path))
        this.emitter.emit('error', new PlayerError(path, `unknown param path "${path}"`));
    return r;
  }

  private prepareOptions(compiled: CompileResult): PrepareOptions {
    return {
      onError: (path, err) => this.emitter.emit('error', toPlayerError(path, err)),
      uniform: (path, out) => {
        const e = compiled.params.get(path);
        if (e) writeUniform(e.param, e.value, out);
        const o = compiled.outputs.get(path);
        if (o) out[0] = o.op.out[o.name] ?? 0;
      },
      buffer: (id) => compiled.buffers.get(id)?.() ?? new Float32Array(0),
      signal: (name) => compiled.signalData.get(name),
      sync: () => document.visibilityState === 'hidden',
      offscreen: () => this.state !== 'preparing',
    };
  }

  // Compile in the first step, prepare in budgeted background steps while the current
  // scene keeps drawing, then swap (scheduler spec, FR-062, NFR-004). Starting another
  // swap cancels this one (last write wins); the promise settles either way.
  private background(
    make: () => CompileResult,
    swap: (compiled: CompileResult) => void,
    path: string,
  ): Promise<void> {
    this.task?.cancel();
    this.settleSwap?.();
    let compiled: CompileResult | null = null;
    const self = this;
    function* steps(): Generator<PrepareStep, Prepared> {
      compiled = make();
      yield;
      return yield* self.backend.prepare(compiled.ir, compiled.raw, self.prepareOptions(compiled));
    }
    return new Promise((resolve) => {
      const settle = (): void => {
        this.task = null;
        if (this.settleSwap === settle) this.settleSwap = null;
        resolve();
      };
      this.settleSwap = settle;
      this.task = runTask(
        steps(),
        browserEnv,
        TIER_SETTINGS[this.tier === 'none' ? 'high' : this.tier].backgroundMs,
        () => {
          settle();
          try {
            if (compiled) swap(compiled);
          } catch (err) {
            this.fail(path, err, false);
          }
          this.markDirty();
        },
        (err) => {
          settle();
          this.fail(path, err, false);
        },
      );
    });
  }

  // Values set while a recompile was being prepared changed the old entries: carry them over.
  private carry(compiled: CompileResult, before: ReadonlyMap<string, unknown>): void {
    const old = this.compiled?.params;
    this.adopt(compiled);
    if (!old) return;
    for (const [path, e] of old) {
      const n = compiled.params.get(path);
      if (n && e.value !== before.get(path) && n.value !== e.value) {
        n.value = e.value;
        this.applyParam(n);
      }
    }
  }

  // Make `compiled` current: its operator phases join the clock (ADR-0021), its signals attach.
  private adopt(compiled: CompileResult): void {
    this.compiled = compiled;
    this.brokenHooks.clear();
    this.clock.setPhases(compiled.phases);
    this.frame.phases = this.clock.phases;
    for (const k of Object.keys(this.awake)) delete this.awake[k];
    for (const sim of compiled.sims) this.awake[sim.name] = false;
    this.signals.set(compiled.signals, this.env());
    this.emitter.emit('scene');
  }

  private env(): { finePointer: boolean; reducedMotion: boolean } {
    return { finePointer: this.finePointer, reducedMotion: this.reduced };
  }

  // Signals or motion settings changed: signals restart from rest, simulations clear.
  private resetMotion(): void {
    this.signals.reset(this.env());
    this.backend.clearStates?.();
  }

  // Each simulation steps only while time advances and its sleepWhen hook says it's awake.
  private runSims(dt: number): void {
    const sims = this.compiled?.sims;
    if (!sims) return;
    for (let i = 0; i < sims.length; i++) {
      const sim = sims[i] as (typeof sims)[number];
      let run = dt > 0;
      if (run && sim.sleepWhen && !this.brokenHooks.has(sim)) {
        sim.ctx.elapsed = this.frame.elapsed;
        try {
          run = !sim.sleepWhen(sim.ctx);
        } catch (err) {
          this.brokenHooks.add(sim);
          this.emitter.emit('error', toPlayerError(sim.path, err));
        }
      }
      if (this.awake[sim.name] !== run) this.awake[sim.name] = run;
      this.backend.setActive?.(sim.pass, run);
    }
  }

  private applyParam(entry: ParamEntry): void {
    if (entry.target) entry.target[entry.key] = entry.value;
    if (entry.bindings.length > 0) {
      this.scratch.fill(0);
      writeUniform(entry.param, entry.value, this.scratch);
      for (const b of entry.bindings) this.backend.setUniform(b.pass, b.uniform, this.scratch);
    }
    if (entry.phases) this.updatePhases();
    this.markDirty();
  }

  // An operator phase param changed (intro delay or duration): update the clock, no recompile.
  private updatePhases(): void {
    const compiled = this.compiled;
    if (!compiled) return;
    const phases: Record<string, import('../types.js').PhaseOptions> = {};
    for (const src of compiled.phaseSources) {
      try {
        for (const [name, opt] of Object.entries(src.hook(src.values) ?? {}))
          phases[`${src.set}.${name}`] = { ...opt };
      } catch (err) {
        this.emitter.emit('error', toPlayerError(src.path, err));
      }
    }
    this.clock.setPhases(phases);
    this.frame.phases = this.clock.phases;
    if (this.reduced) this.freezeAtPhaseEnd();
  }

  // Operator frame hooks (ADR-0021): pure, allocation-free, run before every draw.
  // Keyframes (ADR-0035): mix each track at scene time straight into its param's uniforms,
  // and in place for raw passes and hooks. No params.set, no allocation.
  private runTracks(t: number): void {
    const tracks = this.compiled?.tracks;
    if (!tracks) return;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i] as Track;
      const out = sampleTrack(track, t);
      const e = track.entry;
      for (let j = 0; j < e.bindings.length; j++) {
        const b = e.bindings[j] as Binding;
        this.backend.setUniform(b.pass, b.uniform, out);
      }
      if (!e.target) continue;
      if (track.vec) {
        for (let j = 0; j < track.size; j++) track.vec[j] = out[j] as number;
        e.target[e.key] = track.vec;
      } else {
        e.target[e.key] = e.param.type === 'angle' ? ((out[0] as number) * 180) / Math.PI : out[0];
      }
    }
  }

  private runFrameHooks(): void {
    const frames = this.compiled?.frames;
    if (!frames) return;
    const f = this.frame;
    const s = this.scratch;
    for (let i = 0; i < frames.length; i++) {
      const op = frames[i] as (typeof frames)[number];
      if (this.brokenHooks.has(op)) continue;
      op.ctx.time = f.time;
      op.ctx.elapsed = f.elapsed;
      try {
        op.hook(op.ctx, op.out);
      } catch (err) {
        // Outputs keep their last values; the hook is skipped until the next compile.
        this.brokenHooks.add(op);
        this.emitter.emit('error', toPlayerError(op.path, err));
        continue;
      }
      for (let j = 0; j < op.outputs.length; j++) {
        const o = op.outputs[j] as (typeof op.outputs)[number];
        const v = op.out[o.name] ?? 0;
        s[0] = o.int ? Math.round(v) : v;
        for (let k = 0; k < op.passes.length; k++)
          this.backend.setUniform(op.passes[k] as string, o.uniform, s);
      }
    }
  }

  private restructure(): void {
    if (this.state === 'destroyed' || this.state === 'fallback') return;
    try {
      const values = this.store.values();
      if (this.state === 'preparing') {
        this.task?.cancel();
        this.beginPrepare(values);
        return;
      }
      void this.background(
        () => this.compileScene(values),
        (compiled) => this.carry(compiled, values),
        'params',
      );
    } catch (err) {
      this.fail('params', err, false);
    }
  }

  private fallback(): void {
    this.state = 'fallback';
    this.tier = 'none';
    this.backend.dispose();
    this.emitter.emit('tier', 'none');
    if (this.state !== 'fallback') return;
    this.showPoster();
    this.fireReady();
  }

  private fail(path: string, err: unknown, fatal: boolean): void {
    this.emitter.emit('error', toPlayerError(path, err));
    if (fatal && this.state !== 'destroyed' && this.state !== 'fallback') {
      this.loop.cancel();
      this.fallback();
    }
  }

  private fireReady(): void {
    if (this.readyFired || this.state === 'destroyed') return;
    this.readyFired = true;
    this.emitter.emit('ready', this.revealStart || timelineTime());
  }

  private startReveal(): void {
    const reveal = this.options.reveal ?? DEFAULT_REVEAL;
    this.canvas.style.opacity = '1';
    this.revealStart = timelineTime();
    if (reveal === false || typeof this.canvas.animate !== 'function') return;
    const anim = this.canvas.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reveal.duration * 1000,
      easing: reveal.easing ?? 'ease',
      fill: 'backwards',
    });
    anim.startTime = this.revealStart;
    this.reveal = anim;
    anim.finished.then(
      () => {
        if (this.reveal === anim) this.reveal = null;
      },
      () => {},
    );
  }

  private showPoster(): void {
    const poster = this.options.poster;
    if (!poster || !this.canvas?.parentElement) return;
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    this.placeOver(img);
    this.posterImg = img;
    const reveal = this.options.reveal ?? DEFAULT_REVEAL;
    const show = (src: string) => {
      if (this.state === 'destroyed') return;
      img.src = src;
      this.canvas.after(img);
      if (reveal !== false && typeof img.animate === 'function') {
        img.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: reveal.duration * 1000,
          fill: 'backwards',
        });
      }
    };
    if (typeof poster === 'string') {
      show(poster);
    } else {
      poster().then(
        (blob) => {
          if (this.state === 'destroyed') return;
          this.posterUrl = URL.createObjectURL(blob);
          show(this.posterUrl);
        },
        (err) => this.emitter.emit('error', toPlayerError('options.poster', err)),
      );
    }
  }

  // ---- environment: size, visibility, motion, page lifecycle, context ---------------

  private listen(): void {
    const add = <T extends EventTarget>(target: T, type: string, fn: EventListener) => {
      target.addEventListener(type, fn);
      this.cleanups.push(() => target.removeEventListener(type, fn));
    };

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => this.measure());
      ro.observe(this.container);
      this.cleanups.push(() => ro.disconnect());
    }
    this.watchDpr();

    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(
        (entries) => {
          const last = entries[entries.length - 1];
          if (last) this.inView = last.isIntersecting;
          this.resetPerf();
          this.update();
        },
        { threshold: 0 },
      );
      io.observe(this.container);
      this.cleanups.push(() => io.disconnect());
    }

    add(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.snapshot();
      else this.hideSnapshot();
      this.resetPerf();
      this.update();
    });
    add(window, 'pagehide', () => this.snapshot());
    add(window, 'pageshow', () => this.hideSnapshot());

    if (this.options.reducedMotion !== 'ignore' && typeof matchMedia === 'function') {
      const mq = matchMedia('(prefers-reduced-motion: reduce)');
      this.reduced = mq.matches;
      add(mq, 'change', () => {
        this.reduced = mq.matches;
        if (this.reduced) {
          this.reveal?.finish();
          this.freezeAtPhaseEnd();
        }
        this.resetMotion();
        this.markDirty();
      });
    }
    if (typeof matchMedia === 'function') {
      const fine = matchMedia('(hover: hover) and (pointer: fine)');
      this.finePointer = fine.matches;
      add(fine, 'change', () => {
        this.finePointer = fine.matches;
        this.resetMotion();
      });
    }

    this.backend.onContextLost(() => {
      if (this.state === 'destroyed' || this.state === 'lost') return;
      this.stateBeforeLoss = this.state;
      this.state = 'lost';
      this.loop.cancel();
      this.emitter.emit('contextlost');
    });
    this.backend.onContextRestored(() => {
      if (this.state !== 'lost') return;
      this.state = this.stateBeforeLoss === 'paused' ? 'paused' : 'running';
      this.emitter.emit('contextrestored');
      this.resetPerf();
      this.markDirty();
    });
  }

  private watchDpr(): void {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const onChange = () => {
      mq.removeEventListener('change', onChange);
      this.measure();
      if (this.state !== 'destroyed') this.watchDpr();
    };
    mq.addEventListener('change', onChange);
    this.dprQuery = mq;
    this.cleanups.push(() => {
      if (this.dprQuery === mq) mq.removeEventListener('change', onChange);
    });
  }

  // Sizing (FR-003): container CSS size × clamped DPR.
  private measure(): void {
    if (this.state === 'destroyed') return;
    const [min, max] = this.options.dpr ?? DEFAULT_DPR;
    const cap = this.tier === 'none' ? max : Math.min(max, TIER_SETTINGS[this.tier].dprCap);
    const dpr = Math.min(Math.max(devicePixelRatio || 1, min), Math.max(min, cap));
    const rect = this.container.getBoundingClientRect();
    const f = this.frame;
    const bw = Math.max(1, Math.round(rect.width * dpr));
    const bh = Math.max(1, Math.round(rect.height * dpr));
    if (
      f.width === rect.width &&
      f.height === rect.height &&
      f.dpr === dpr &&
      f.bufferWidth === bw &&
      f.bufferHeight === bh
    ) {
      return; // unchanged: no redraw
    }
    f.width = rect.width;
    f.height = rect.height;
    f.dpr = dpr;
    this.view.width = rect.width;
    this.view.height = rect.height;
    this.view.minSide = Math.min(rect.width, rect.height);
    this.view.dpr = dpr;
    f.bufferWidth = bw;
    f.bufferHeight = bh;
    this.backend.resize(bw, bh);
    this.markDirty();
  }

  // ---- frames -------------------------------------------------------------------

  private wantsFrame(): boolean {
    if (!this.inView || document.visibilityState === 'hidden') return false;
    if (this.state === 'running') return !this.reduced || this.dirty;
    return this.state === 'paused' && this.dirty;
  }

  private update(): void {
    if (this.wantsFrame()) this.loop.request();
    else if (!this.inView || document.visibilityState === 'hidden') this.loop.cancel();
  }

  // FR-052: under reduced motion, time freezes at the end of the last declared phase.
  private freezeAtPhaseEnd(): void {
    if (this.clock.elapsed < this.clock.end) this.clock.seek(this.clock.end);
  }

  private markDirty(): void {
    this.dirty = true;
    this.update();
  }

  private syncFrame(dt: number): void {
    const f = this.frame;
    const c = this.clock;
    f.time = c.time;
    f.elapsed = c.elapsed;
    f.wall = c.wall;
    f.dt = dt;
    this.signals.update(dt, c.elapsed);
    this.runTracks(c.time);
    this.runFrameHooks();
    this.runSims(dt);
  }

  private renderFrame(dt: number, now: number): void {
    this.clock.wall = (now - this.runStart) / 1000;
    if (dt > 0) this.clock.tick(dt);
    this.syncFrame(dt);
    this.backend.execute(this.frame);
    this.dirty = false;
    this.emitter.emit('frame', this.frame as FrameValues);
    if (this.adaptive && dt > 0) this.watchFrameTime(now);
  }

  // ---- adaptive downgrade (quality-tiers spec, ADR-0015) --------------------------

  // Forget frames so far: the next frames start a fresh window after a short warm-up.
  private resetPerf(): void {
    this.perfLast = 0;
    this.perfSum = 0;
    this.perfFrames = 0;
    if (this.adaptive) this.warmUntil = performance.now() + this.adaptive.warmup * 1000;
  }

  // Average frame interval over the window; step down once when it stays under minFps.
  private watchFrameTime(now: number): void {
    const a = this.adaptive as { minFps: number; window: number; warmup: number };
    if (this.task || this.tier === 'none' || this.tier === 'low' || now < this.warmUntil) return;
    const gap = this.perfLast > 0 ? now - this.perfLast : 0;
    this.perfLast = now;
    if (gap === 0 || gap > STALL_MS) {
      this.perfStart = now;
      this.perfSum = 0;
      this.perfFrames = 0;
      return;
    }
    this.perfSum += gap;
    this.perfFrames++;
    if (now - this.perfStart < a.window * 1000) return;
    const slow = this.perfSum / this.perfFrames > 1000 / a.minFps;
    this.perfStart = now;
    this.perfSum = 0;
    this.perfFrames = 0;
    if (slow) this.downgrade();
  }

  // Recompile for the next tier down and prepare it in budgeted steps while the current
  // tier keeps drawing; the backend swaps at the end (scheduler spec, NFR-004).
  private downgrade(): void {
    const next = this.tier === 'none' ? null : stepDown(this.tier);
    if (!next) return;
    this.tier = next;
    this.emitter.emit('tier', next);
    if (this.state === 'destroyed' || this.state === 'fallback') return;
    this.measure();
    // Compile in the task's first step, not in the frame that noticed the slowdown.
    const values = this.store.changed();
    const before = this.store.values();
    void this.background(
      () => this.compileScene(values),
      (compiled) => {
        this.carry(compiled, before);
        this.resetPerf();
      },
      'tier',
    );
  }

  // ---- snapshot on hide (FR-053, ADR-0014) --------------------------------------

  private snapshot(): void {
    if (this.options.snapshotOnHide === false) return;
    if (this.state !== 'running' && this.state !== 'paused') return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    try {
      // Render one more frame and copy it in the same task, before compositing.
      this.syncFrame(0);
      this.backend.execute(this.frame);
      let overlay = this.overlay;
      if (!overlay) {
        overlay = document.createElement('canvas');
        overlay.setAttribute('aria-hidden', 'true');
        overlay.dataset.ppSnapshot = '';
        this.overlay = overlay;
      }
      overlay.width = this.canvas.width;
      overlay.height = this.canvas.height;
      this.placeOver(overlay);
      overlay.getContext('2d')?.drawImage(this.canvas, 0, 0);
      overlay.style.display = '';
      if (!overlay.isConnected) this.canvas.after(overlay);
    } catch (err) {
      this.emitter.emit('error', toPlayerError('snapshot', err));
    }
  }

  private hideSnapshot(): void {
    if (this.overlay) this.overlay.style.display = 'none';
  }

  private placeOver(el: HTMLElement): void {
    const c = this.canvas;
    Object.assign(el.style, {
      position: 'absolute',
      left: `${c.offsetLeft}px`,
      top: `${c.offsetTop}px`,
      width: `${c.offsetWidth}px`,
      height: `${c.offsetHeight}px`,
      pointerEvents: 'none',
    });
  }
}
