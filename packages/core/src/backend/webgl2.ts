import type {
  IR,
  PassIR,
  ProgramIR,
  SignalUniformIR,
  StateIR,
  TargetIR,
  UniformType,
} from '../compile/ir.js';
import type { FrameValues } from '../types.js';
import { PassTimer } from './timer.js';
import type {
  Backend,
  Capabilities,
  Prepared,
  PrepareOptions,
  PrepareStep,
  RawPass,
} from './types.js';

/** `timings()` while timing is off. */
const NO_TIMES: ReadonlyMap<string, number> = new Map();

// Canvas context attributes (color-and-blending spec, ADR-0014).
const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
};

const COMPLETION_STATUS_KHR = 0x91b1;

interface ProgramRec {
  readonly ir: ProgramIR;
  /** First pass that uses it: where errors outside plugin code are reported. */
  owner: string;
  program: WebGLProgram | null;
  vs: WebGLShader | null;
  fs: WebGLShader | null;
  issued: boolean;
  checked: boolean;
  failed: boolean;
  refs: number;
  readonly locs: Map<string, WebGLUniformLocation | null>;
  /** Pass whose uniform values the program currently holds (programs are shared by hash). */
  lastPass: PassSlot | null;
}

interface UniformSlot {
  readonly name: string;
  readonly type: UniformType;
  readonly data: Float32Array;
  loc: WebGLUniformLocation | null;
  dirty: boolean;
}

interface BufferRec {
  readonly key: string;
  buffer: WebGLBuffer | null;
  refs: number;
}

/** Simulation state: two buffers, read and written alternately (ADR-0024). */
interface StateRec {
  readonly ir: StateIR;
  readonly buffers: (WebGLBuffer | null)[];
  read: number;
  tf: WebGLTransformFeedback | null;
}

/** An offscreen target (density). */
interface TargetRec {
  readonly ir: TargetIR;
  texture: WebGLTexture | null;
  fbo: WebGLFramebuffer | null;
  /** Factor the writer multiplies by and the reader's inverse: 1 for RG16F, ¼ for RGBA8. */
  encode: number;
}

interface SignalSlot {
  readonly ir: SignalUniformIR;
  readonly loc: WebGLUniformLocation | null;
  readonly data: Float32Array | undefined;
}

interface PassSlot {
  readonly id: string;
  readonly ir: PassIR;
  failed: boolean;
  /** False while skipped (a sleeping simulation). */
  active: boolean;
  /** State attributes: location and the state whose read buffer it follows. */
  readonly stateAttrs: { readonly loc: number; readonly state: StateRec }[];
  /** Simulate passes: the state written. Density passes: the target written. */
  writeState: StateRec | null;
  target: TargetRec | null;
  readonly textures: { readonly loc: WebGLUniformLocation | null; readonly target: TargetRec }[];
  readonly signals: SignalSlot[];
  program: ProgramRec | null;
  readonly uniforms: UniformSlot[];
  readonly byName: Map<string, UniformSlot>;
  /** Phase uniforms: location keys (`uPhase_intro`) and phase names, by index. */
  readonly phaseKeys: string[];
  readonly phaseNames: string[];
  readonly raw: RawPass | null;
  state: unknown;
  /** Raw pass `setup` has run. */
  ready: boolean;
  /** Particle passes: vertex array over the set's buffers, and the buffers it holds. */
  vao: WebGLVertexArrayObject | null;
  readonly buffers: BufferRec[];
}

/** An in-flight prepare. */
interface Build {
  readonly gl: WebGL2RenderingContext;
  /** Context generation it started in; a restore makes its objects dead. */
  readonly ctxGen: number;
  readonly fresh: ProgramRec[];
  readonly freshBuffers: BufferRec[];
  readonly states: StateRec[];
  readonly targets: TargetRec[];
  readonly slots: PassSlot[];
  pending?: Map<string, PassSlot>;
  fence: WebGLSync | null;
  swapped: boolean;
}

const RESTART: unique symbol = Symbol('restart');

const LOG_LINE = /^(?:ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/gm;

/**
 * The WebGL2 backend (ADR-0003). It builds linked programs from the IR (with
 * `KHR_parallel_shader_compile` when present), keeps uniform values per pass, runs raw
 * passes, resets GL state around each pass, and skips a pass that fails (ADR-0018, ADR-0019).
 *
 * @example
 * ```ts
 * const player = createPlayer(canvas, scene, { backend: new WebGL2Backend() });
 * ```
 */
export class WebGL2Backend implements Backend {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private parallel = false;
  private vao: WebGLVertexArrayObject | null = null;
  private slots: PassSlot[] = [];
  private pending: Map<string, PassSlot> | null = null;
  private readonly bySlotId = new Map<string, PassSlot>();
  private readonly programs = new Map<string, ProgramRec>();
  /** Attribute buffers by data key, shared across passes and swaps. */
  private readonly buffers = new Map<string, BufferRec>();
  /** Simulation states and offscreen targets of the current passes. */
  private states: StateRec[] = [];
  private targets: TargetRec[] = [];
  private floatTargets = false;
  /** RGBA16F renders (ADR-0007): checked once per context. */
  private linearTargets = false;
  /** The linear scene target the present pass encodes; sized to the drawing buffer. */
  private scene: { tex: WebGLTexture | null; fbo: WebGLFramebuffer | null; w: number; h: number } =
    { tex: null, fbo: null, w: 0, h: 0 };
  /** Framebuffer screen, draw and raw passes write: the scene target when presenting, else the canvas. */
  private drawFbo: WebGLFramebuffer | null = null;
  /** The present pass of the live passes, if any. */
  private presentSlot: PassSlot | null = null;
  /** 1×1 RGBA16F target to warm programs that draw to the linear scene in (drivers specialise per format). */
  private warmTarget: { tex: WebGLTexture | null; fbo: WebGLFramebuffer | null } = {
    tex: null,
    fbo: null,
  };
  /** 1×1 RGBA8 target to warm canvas programs in once frames are showing (background swaps). */
  private canvasWarm: { tex: WebGLTexture | null; fbo: WebGLFramebuffer | null } = {
    tex: null,
    fbo: null,
  };
  /** A texture is bound to unit 0 (unbound between passes). */
  private textured = false;
  private readonly wantFloat: boolean;
  private current: { ir: IR; raw: ReadonlyMap<string, RawPass>; opts: PrepareOptions } | null =
    null;
  private lost = false;
  /** Where the screen is: `null` for the canvas, a poster's target while one renders (FR-093). */
  private outFbo: WebGLFramebuffer | null = null;
  /** Per-pass GPU timing while devtools has it on (ADR-0034). */
  private timer: PassTimer | null = null;
  /** Bumped on every context restore: GL objects from earlier generations are dead. */
  private ctxGen = 0;
  private lostCb: () => void = () => {};
  private restoredCb: () => void = () => {};
  private readonly ctx = {
    gl: null as unknown as WebGL2RenderingContext,
    frame: null as unknown as FrameValues,
    state: null as unknown,
    params: null as unknown as Readonly<Record<string, unknown>>,
    framebuffer: null as WebGLFramebuffer | null,
    linear: false,
  };

  /**
   * @param options.floatTargets `false` forces 8-bit density targets (tests of the fallback).
   */
  constructor(options: { floatTargets?: boolean } = {}) {
    this.wantFloat = options.floatTargets !== false;
  }

  private readonly handleLost = (e: Event): void => {
    e.preventDefault();
    this.lost = true;
    this.lostCb();
  };

  private readonly handleRestored = (): void => {
    this.lost = false;
    this.ctxGen++;
    const gl = this.gl;
    // Every GL object died with the context: forget them, then rebuild synchronously. A
    // prepare in flight notices the new generation and starts over.
    for (const rec of this.programs.values()) rec.program = rec.vs = rec.fs = null;
    this.programs.clear();
    this.scene = { tex: null, fbo: null, w: 0, h: 0 };
    this.canvasWarm = { tex: null, fbo: null };
    this.drawFbo = null;
    this.presentSlot = null;
    // Extensions are per context: enable them again on the new one.
    if (gl) this.probe(gl);
    if (this.timer && gl) {
      this.timer.dispose(gl, false);
      this.timer = PassTimer.create(gl);
    }
    for (const rec of this.buffers.values()) rec.buffer = null;
    this.buffers.clear();
    this.states = [];
    this.targets = [];
    this.textured = false;
    this.slots = [];
    this.bySlotId.clear();
    this.vao = gl ? gl.createVertexArray() : null;
    const cur = this.current;
    if (cur) {
      const steps = this.prepare(cur.ir, cur.raw, { ...cur.opts, sync: () => true });
      while (!steps.next().done) {
        // run to the end
      }
    }
    this.restoredCb();
  };

  init(canvas: HTMLCanvasElement): Capabilities | null {
    const gl = canvas.getContext('webgl2', CONTEXT_ATTRIBUTES);
    if (!gl) return null;
    this.gl = gl;
    this.canvas = canvas;
    this.ctx.gl = gl;
    this.probe(gl);
    this.vao = gl.createVertexArray();
    canvas.addEventListener('webglcontextlost', this.handleLost);
    canvas.addEventListener('webglcontextrestored', this.handleRestored);
    return {
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      parallelCompile: this.parallel,
      floatTargets: this.floatTargets,
      linearTargets: this.linearTargets,
    };
  }

  // Enable the extensions and check that a half-float colour target renders.
  private probe(gl: WebGL2RenderingContext): void {
    this.parallel = gl.getExtension('KHR_parallel_shader_compile') !== null;
    this.floatTargets = this.wantFloat && gl.getExtension('EXT_color_buffer_float') !== null;
    this.linearTargets = false;
    this.warmTarget = { tex: null, fbo: null };
    if (!this.floatTargets) return;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.linearTargets = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (this.linearTargets) {
      this.warmTarget = { tex, fbo };
    } else {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
    }
  }

  // Size the linear scene target to the drawing buffer; reallocates only when the size changes.
  private sceneTarget(gl: WebGL2RenderingContext, w: number, h: number): WebGLFramebuffer | null {
    const sc = this.scene;
    if (sc.fbo && sc.w === w && sc.h === h) return sc.fbo;
    this.dropScene(gl);
    if (w <= 0 || h <= 0) return null;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    this.scene = { tex, fbo, w, h };
    return fbo;
  }

  private dropScene(gl: WebGL2RenderingContext | null): void {
    const sc = this.scene;
    if (gl && !this.lost) {
      if (sc.fbo) gl.deleteFramebuffer(sc.fbo);
      if (sc.tex) gl.deleteTexture(sc.tex);
    }
    this.scene = { tex: null, fbo: null, w: 0, h: 0 };
  }

  *prepare(
    ir: IR,
    raw: ReadonlyMap<string, RawPass>,
    opts: PrepareOptions,
  ): Generator<PrepareStep, Prepared> {
    for (;;) {
      const gl = this.gl;
      if (!gl) return { active: 0, failed: ir.passes.length };
      const b: Build = {
        gl,
        ctxGen: this.ctxGen,
        fresh: [],
        freshBuffers: [],
        states: [],
        targets: [],
        slots: [],
        fence: null,
        swapped: false,
      };
      try {
        const result = yield* this.build(b, ir, raw, opts);
        if (result !== RESTART) return result;
      } finally {
        if (!b.swapped) this.abandon(b);
      }
      // The context was restored mid-prepare: everything built so far is dead; start over.
    }
  }

  // Release what an unfinished prepare built, if those objects still belong to a live context.
  private abandon(b: Build): void {
    if (this.pending && this.pending === b.pending) this.pending = null;
    if (b.ctxGen !== this.ctxGen || this.lost) return;
    const gl = b.gl;
    if (b.fence) gl.deleteSync(b.fence);
    b.fence = null;
    for (const slot of b.slots) {
      if (slot.raw && !slot.failed && slot.ready) {
        try {
          slot.raw.hooks.dispose?.({ gl, state: slot.state });
        } catch {
          // Disposal failures can't be acted on.
        }
      }
    }
    for (const slot of b.slots) if (slot.vao) gl.deleteVertexArray(slot.vao);
    for (const rec of b.fresh) if (rec.refs === 0) this.deleteProgram(rec, gl);
    for (const rec of b.freshBuffers) if (rec.refs === 0) this.deleteBuffer(rec, gl);
    this.deleteResources(gl, b.states, b.targets);
  }

  private deleteResources(
    gl: WebGL2RenderingContext,
    states: readonly StateRec[],
    targets: readonly TargetRec[],
  ): void {
    if (this.lost) return;
    for (const st of states) {
      for (const buf of st.buffers) if (buf) gl.deleteBuffer(buf);
      if (st.tf) gl.deleteTransformFeedback(st.tf);
      st.tf = null;
    }
    for (const t of targets) {
      if (t.fbo) gl.deleteFramebuffer(t.fbo);
      if (t.texture) gl.deleteTexture(t.texture);
      t.fbo = t.texture = null;
    }
  }

  // A density target: RG16F when float colour buffers are available, else RGBA8 (¼ scale).
  private createTarget(gl: WebGL2RenderingContext, ir: TargetIR): TargetRec {
    const rec: TargetRec = { ir, texture: null, fbo: null, encode: 1 };
    const make = (float: boolean): boolean => {
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (float) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, ir.size, ir.size);
      else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ir.size, ir.size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (ok) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        return false;
      }
      rec.texture = tex;
      rec.fbo = fbo;
      rec.encode = float ? 1 : 0.25;
      return true;
    };
    if (!(this.floatTargets && make(true))) make(false);
    return rec;
  }

  private *build(
    b: Build,
    ir: IR,
    raw: ReadonlyMap<string, RawPass>,
    opts: PrepareOptions,
  ): Generator<PrepareStep, Prepared | typeof RESTART> {
    const { gl, fresh, slots } = b;
    // After every step: stop if the backend was disposed or the context restored meanwhile.
    const gone = (): Prepared | typeof RESTART | null => {
      if (this.gl !== gl) return { active: 0, failed: ir.passes.length };
      return this.ctxGen !== b.ctxGen ? RESTART : null;
    };
    let stop: Prepared | typeof RESTART | null;
    // 1. Programs: reuse by hash, compile the rest.
    const recs = new Map<string, ProgramRec>();
    for (const p of ir.programs) {
      let rec = this.programs.get(p.id);
      if (!rec) {
        rec = {
          ir: p,
          owner: '',
          program: null,
          vs: null,
          fs: null,
          issued: false,
          checked: false,
          failed: false,
          refs: 0,
          locs: new Map(),
          lastPass: null,
        };
        this.programs.set(p.id, rec);
        fresh.push(rec);
      }
      recs.set(p.id, rec);
    }
    for (const pass of ir.passes) {
      const rec = pass.program ? recs.get(pass.program) : undefined;
      if (rec && !rec.owner) rec.owner = pass.id;
    }
    for (const rec of fresh) {
      if (this.lost) break;
      this.issue(gl, rec);
      if (!this.parallel) this.check(gl, rec, opts);
      yield;
      stop = gone();
      if (stop) return stop;
    }
    if (this.parallel) {
      while (!this.lost && !opts.sync() && fresh.some((r) => r.issued && !this.done(gl, r))) {
        yield 'wait';
        stop = gone();
        if (stop) return stop;
      }
      for (const rec of fresh) {
        if (this.lost) break;
        this.check(gl, rec, opts);
        yield;
        stop = gone();
        if (stop) return stop;
      }
    }

    // 1c. Attribute buffers: reuse by data key, otherwise generate and upload one per step.
    const bufs = new Map<string, BufferRec>();
    for (const bir of ir.buffers) {
      if (this.lost) break;
      let rec = this.buffers.get(bir.key);
      if (!rec) {
        rec = { key: bir.key, buffer: gl.createBuffer(), refs: 0 };
        this.buffers.set(bir.key, rec);
        b.freshBuffers.push(rec);
        let data: Float32Array;
        try {
          data = opts.buffer(bir.id);
        } catch (err) {
          opts.onError(`particles.${bir.id.replace('.', '.attributes.')}`, err);
          data = new Float32Array(bir.count * bir.size);
        }
        if (data.length !== bir.count * bir.size) {
          opts.onError(
            `particles.${bir.id.replace('.', '.attributes.')}`,
            new Error(
              `generate() returned ${data.length} floats, expected ${bir.count * bir.size}`,
            ),
          );
          const fixed = new Float32Array(bir.count * bir.size);
          fixed.set(data.subarray(0, fixed.length));
          data = fixed;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, rec.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        yield;
        stop = gone();
        if (stop) return stop;
      }
      bufs.set(bir.id, rec);
    }

    // 1d. Simulation state buffers (zeroed) and offscreen targets, new for every prepare.
    const stateRecs = new Map<string, StateRec>();
    const targetRecs = new Map<string, TargetRec>();
    if (!this.lost) {
      for (const sir of ir.states) {
        const st: StateRec = { ir: sir, buffers: [], read: 0, tf: gl.createTransformFeedback() };
        for (let i = 0; i < 2; i++) {
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, sir.count * 16, gl.DYNAMIC_COPY);
          st.buffers.push(buf);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        b.states.push(st);
        stateRecs.set(sir.id, st);
      }
      for (const tir of ir.targets) {
        const t = this.createTarget(gl, tir);
        b.targets.push(t);
        targetRecs.set(tir.id, t);
        if (!t.fbo) opts.onError(tir.id, new Error('could not create the render target'));
      }
      yield;
      stop = gone();
      if (stop) return stop;
    }

    // 2. Pass slots with per-pass uniform data.
    const pending = new Map<string, PassSlot>();
    this.pending = pending;
    b.pending = pending;
    for (const pass of ir.passes) {
      const program = pass.program ? (recs.get(pass.program) ?? null) : null;
      const slot: PassSlot = {
        id: pass.id,
        ir: pass,
        failed: (pass.kind === 'screen' || pass.kind === 'present') && (!program || program.failed),
        active: true,
        stateAttrs: [],
        writeState: pass.state ? (stateRecs.get(pass.state) ?? null) : null,
        target: pass.target ? (targetRecs.get(pass.target) ?? null) : null,
        textures: [],
        signals: [],
        program,
        uniforms: [],
        byName: new Map(),
        phaseKeys: [],
        phaseNames: [],
        raw: raw.get(pass.id) ?? null,
        state: undefined,
        ready: false,
        vao: null,
        buffers: [],
      };
      if (pass.primitive === 'points' && !this.lost) {
        if (!program || program.failed || !program.program) slot.failed = true;
        else if (pass.state && !slot.writeState) slot.failed = true;
        else if (pass.target && !slot.target?.fbo) slot.failed = true;
        else {
          const vao = gl.createVertexArray();
          slot.vao = vao;
          gl.bindVertexArray(vao);
          for (const a of pass.attributes ?? []) {
            const st = a.state ? stateRecs.get(a.state) : undefined;
            const rec = a.state ? undefined : bufs.get(a.buffer);
            if (!st && !rec) continue;
            if (rec) slot.buffers.push(rec);
            const loc = gl.getAttribLocation(program.program, `a_${a.name}`);
            if (loc < 0) continue; // optimised out: the GLSL never reads it
            if (st) slot.stateAttrs.push({ loc, state: st });
            gl.bindBuffer(
              gl.ARRAY_BUFFER,
              st ? (st.buffers[st.read] as WebGLBuffer) : (rec?.buffer ?? null),
            );
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, 0, 0);
          }
          gl.bindVertexArray(null);
          gl.bindBuffer(gl.ARRAY_BUFFER, null);
          for (const t of pass.textures ?? []) {
            const target = targetRecs.get(t.target);
            if (target) slot.textures.push({ loc: program.locs.get(t.uniform) ?? null, target });
          }
          for (const sig of pass.signals ?? []) {
            const loc = program.locs.get(sig.uniform) ?? program.locs.get(`${sig.uniform}[0]`);
            if (loc) slot.signals.push({ ir: sig, loc, data: opts.signal?.(sig.uniform) });
          }
        }
      }
      for (const u of pass.uniforms) {
        const data = new Float32Array(4);
        opts.uniform(u.path, data);
        const us: UniformSlot = {
          name: u.name,
          type: u.type,
          data,
          loc: program?.locs.get(u.name) ?? null,
          dirty: true,
        };
        slot.uniforms.push(us);
        slot.byName.set(u.name, us);
      }
      for (const ph of pass.phases) {
        slot.phaseKeys.push(ph.uniform);
        slot.phaseNames.push(ph.name);
      }
      if (pass.kind === 'raw' && !slot.raw) slot.failed = true;
      slots.push(slot);
      pending.set(pass.id, slot);
    }

    // 2b. Warm each new program with one draw using its pass's real state (blend, vertex
    // array) and wait on a fence, so drivers that finish compiling or specialise at first draw
    // do it one program per task, not all in the first frame.
    if (!opts.sync()) {
      const presenting = ir.passes.some((p) => p.kind === 'present');
      for (const rec of fresh) {
        if (this.lost || opts.sync()) break;
        const slot = slots.find((s) => s.program === rec && s.ir.kind !== 'capture' && !s.failed);
        if (!slot) continue;
        const fence = this.warm(gl, rec, slot, presenting, opts.offscreen?.() === true);
        if (!fence) continue;
        b.fence = fence;
        while (
          !this.lost &&
          !opts.sync() &&
          gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED
        ) {
          yield 'wait';
          stop = gone();
          if (stop) return stop;
        }
        b.fence = null;
        gl.deleteSync(fence);
        yield;
        stop = gone();
        if (stop) return stop;
      }
    }

    // 3. Raw pass setup, one per step.
    for (const slot of slots) {
      if (!slot.raw || slot.failed || this.lost) continue;
      this.setupRaw(gl, slot, opts);
      yield;
      stop = gone();
      if (stop) return stop;
    }

    // 4. Atomic swap: retain the new programs, release what the old passes no longer share.
    b.swapped = true;
    this.current = { ir, raw, opts };
    for (const slot of slots) {
      if (slot.program) slot.program.refs++;
      for (const rec of slot.buffers) rec.refs++;
    }
    const old = this.slots;
    const oldStates = this.states;
    const oldTargets = this.targets;
    this.states = b.states;
    this.targets = b.targets;
    this.slots = slots;
    this.pending = null;
    this.bySlotId.clear();
    for (const slot of slots) this.bySlotId.set(slot.id, slot);
    this.presentSlot = slots.find((sl) => sl.ir.kind === 'present') ?? null;
    if (!this.presentSlot) this.dropScene(gl);
    this.releaseSlots(old);
    this.deleteResources(gl, oldStates, oldTargets);
    for (const rec of fresh) if (rec.refs === 0) this.deleteProgram(rec, gl);
    for (const rec of b.freshBuffers) if (rec.refs === 0) this.deleteBuffer(rec, gl);

    // Only passes that draw to the screen count as passes that render.
    let failed = 0;
    let active = 0;
    for (const slot of slots) {
      const k = slot.ir.kind;
      if (slot.failed) failed++;
      else if (k === 'draw' || k === 'screen' || k === 'raw') active++;
    }
    return { active, failed };
  }

  setUniform(pass: string, name: string, data: ArrayLike<number>): void {
    writeUniform(this.bySlotId.get(pass), name, data);
    if (this.pending) writeUniform(this.pending.get(pass), name, data);
  }

  setActive(pass: string, active: boolean): void {
    const slot = this.bySlotId.get(pass);
    if (slot) slot.active = active;
  }

  clearStates(): void {
    const gl = this.gl;
    if (!gl || this.lost) return;
    for (const st of this.states) {
      for (const buf of st.buffers) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, st.ir.count * 16, gl.DYNAMIC_COPY);
      }
      st.read = 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  readState(name: string): Float32Array | null {
    const gl = this.gl;
    const st = this.states.find((s) => s.ir.name === name);
    if (!gl || this.lost || !st) return null;
    const out = new Float32Array(st.ir.count * 4);
    gl.bindBuffer(gl.COPY_READ_BUFFER, st.buffers[st.read] as WebGLBuffer);
    gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, out);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    return out;
  }

  releasePasses(): void {
    this.releaseSlots(this.slots);
    if (this.gl) this.deleteResources(this.gl, this.states, this.targets);
    this.states = [];
    this.targets = [];
    this.slots = [];
    this.bySlotId.clear();
    this.presentSlot = null;
    this.dropScene(this.gl);
    this.current = null;
  }

  resize(width: number, height: number): void {
    const canvas = this.canvas;
    if (!canvas) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  setTiming(on: boolean): boolean {
    const gl = this.gl;
    if (!gl) return false;
    if (!on) {
      this.timer?.dispose(gl, !this.lost);
      this.timer = null;
      return gl.getExtension('EXT_disjoint_timer_query_webgl2') !== null;
    }
    this.timer ??= PassTimer.create(gl);
    return this.timer !== null;
  }

  timings(): ReadonlyMap<string, number> {
    return this.timer?.times ?? NO_TIMES;
  }

  execute(frame: FrameValues): void {
    const gl = this.gl;
    if (!gl || this.lost) return;
    // A poster neither times its passes nor steps simulations (they read zero state).
    const poster = this.outFbo !== null;
    const timer = poster ? null : this.timer;
    timer?.poll(gl);
    const ctx = this.ctx;
    ctx.frame = frame;
    // ADR-0007: with a present pass, everything that draws to the screen writes the linear
    // scene target, cleared each frame (unlike the canvas, an FBO keeps its contents).
    const present = this.presentSlot;
    const linear =
      present && !present.failed
        ? this.sceneTarget(gl, frame.bufferWidth, frame.bufferHeight)
        : null;
    this.drawFbo = linear ?? this.outFbo;
    ctx.framebuffer = this.drawFbo;
    ctx.linear = linear !== null;
    if (this.drawFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawFbo);
      gl.viewport(0, 0, frame.bufferWidth, frame.bufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i] as PassSlot;
      const kind = slot.ir.kind;
      if (slot.failed || !slot.active || kind === 'capture' || kind === 'present') continue;
      if (poster && kind === 'simulate') continue;
      this.resetState(gl, frame);
      timer?.begin(gl, slot.id);
      if (kind === 'simulate' && slot.program) {
        this.simulate(gl, slot, slot.program, frame);
      } else if (kind === 'density' && slot.program) {
        this.density(gl, slot, slot.program, frame);
      } else if (slot.raw) {
        ctx.state = slot.state;
        ctx.params = slot.raw.params;
        try {
          slot.raw.hooks.execute(ctx);
        } catch (err) {
          slot.failed = true;
          this.current?.opts.onError(slot.id, err);
        }
      } else if (slot.program) {
        this.draw(gl, slot, slot.program, frame);
      }
      timer?.end(gl);
    }
    this.resetState(gl, frame);
    if (linear && present?.program) {
      // Encode the linear scene onto the canvas: one full-screen triangle, no blending.
      const rec = present.program;
      timer?.begin(gl, present.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
      gl.useProgram(rec.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
      const loc = rec.locs.get('uScene');
      if (loc) gl.uniform1i(loc, 0);
      this.textured = true;
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      timer?.end(gl);
      this.drawFbo = this.outFbo;
      this.resetState(gl, frame);
    }
    this.drawFbo = null;
  }

  poster(frame: FrameValues): Uint8Array | null {
    const gl = this.gl;
    const w = frame.bufferWidth;
    const h = frame.bufferHeight;
    if (!gl || this.lost || w <= 0 || h <= 0) return null;
    const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    if (w > max || h > max) return null;
    const rb = gl.createRenderbuffer();
    const fbo = gl.createFramebuffer();
    try {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.outFbo = fbo;
      this.execute(frame);
      const out = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    } finally {
      this.outFbo = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fbo);
      gl.deleteRenderbuffer(rb);
    }
  }

  clear(): void {
    const gl = this.gl;
    if (!gl || this.lost) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  dispose(): void {
    this.releasePasses();
    const gl = this.gl;
    if (gl) this.timer?.dispose(gl, !this.lost);
    this.timer = null;
    for (const rec of this.programs.values()) this.deleteProgram(rec);
    this.programs.clear();
    for (const rec of this.buffers.values()) this.deleteBuffer(rec);
    this.buffers.clear();
    if (gl && !this.lost && this.vao) gl.deleteVertexArray(this.vao);
    if (gl && !this.lost) {
      if (this.warmTarget.fbo) gl.deleteFramebuffer(this.warmTarget.fbo);
      if (this.warmTarget.tex) gl.deleteTexture(this.warmTarget.tex);
      if (this.canvasWarm.fbo) gl.deleteFramebuffer(this.canvasWarm.fbo);
      if (this.canvasWarm.tex) gl.deleteTexture(this.canvasWarm.tex);
    }
    this.warmTarget = { tex: null, fbo: null };
    this.canvasWarm = { tex: null, fbo: null };
    this.vao = null;
    this.canvas?.removeEventListener('webglcontextlost', this.handleLost);
    this.canvas?.removeEventListener('webglcontextrestored', this.handleRestored);
    this.gl = null;
    this.canvas = null;
    this.lostCb = () => {};
    this.restoredCb = () => {};
  }

  onContextLost(cb: () => void): void {
    this.lostCb = cb;
  }

  onContextRestored(cb: () => void): void {
    this.restoredCb = cb;
  }

  // ---- programs ----------------------------------------------------------------

  private issue(gl: WebGL2RenderingContext, rec: ProgramRec): void {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    rec.vs = vs;
    rec.fs = fs;
    rec.program = program;
    if (!vs || !fs || !program) return;
    gl.shaderSource(vs, rec.ir.vertex);
    gl.shaderSource(fs, rec.ir.fragment);
    gl.compileShader(vs);
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    if (rec.ir.feedback)
      gl.transformFeedbackVaryings(program, [...rec.ir.feedback], gl.SEPARATE_ATTRIBS);
    gl.linkProgram(program);
    rec.issued = true;
  }

  private done(gl: WebGL2RenderingContext, rec: ProgramRec): boolean {
    return !rec.program || gl.getProgramParameter(rec.program, COMPLETION_STATUS_KHR) === true;
  }

  // Check link status (blocks until the driver is done) and look up uniform locations.
  private check(gl: WebGL2RenderingContext, rec: ProgramRec, opts: PrepareOptions): void {
    if (rec.checked) return;
    rec.checked = true;
    const program = rec.program;
    if (!program || !rec.issued) {
      rec.failed = true;
      if (!gl.isContextLost())
        opts.onError(rec.owner, new Error('could not create a shader program'));
      return;
    }
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
      rec.failed = true;
      if (gl.isContextLost()) return;
      for (const [path, message] of this.annotate(gl, rec)) opts.onError(path, new Error(message));
      return;
    }
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) rec.locs.set(info.name, gl.getUniformLocation(program, info.name));
    }
  }

  // Map compiler log lines back to plugin uses through the source map (NFR-040, NFR-053).
  private annotate(gl: WebGL2RenderingContext, rec: ProgramRec): [string, string][] {
    const out: [string, string][] = [];
    const fsLog = (rec.fs && gl.getShaderInfoLog(rec.fs)) || '';
    const vsLog = (rec.vs && gl.getShaderInfoLog(rec.vs)) || '';
    const progLog = gl.getProgramInfoLog(rec.program as WebGLProgram) || '';
    const scan = (log: string, map: ProgramIR['sourceMap'], stage: string) => {
      for (const m of log.matchAll(LOG_LINE)) {
        const line = Number(m[1]);
        const msg = (m[2] ?? '').trim();
        const entry = map.find((e) => line >= e.start && line <= e.end);
        if (entry)
          out.push([entry.path, `${entry.plugin}, line ${line - entry.start + 1}: ${msg}`]);
        else out.push([rec.owner, `${stage} shader line ${line}: ${msg}`]);
      }
    };
    scan(fsLog, rec.ir.sourceMap, 'fragment');
    scan(vsLog, rec.ir.vertexSourceMap ?? [], 'vertex');
    if (out.length === 0) {
      const log = [fsLog, vsLog, progLog]
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n');
      out.push([rec.owner, `shader failed to compile: ${log || 'no log'}`]);
    }
    return out;
  }

  // The 1×1 RGBA8 off-screen warm target, made on first use.
  private offscreenWarm(gl: WebGL2RenderingContext): WebGLFramebuffer | null {
    if (this.canvasWarm.fbo) return this.canvasWarm.fbo;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.canvasWarm = { tex, fbo };
    return fbo;
  }

  // One draw of `rec` into a 1×1 scissor of the canvas (hidden during start-up and cleared
  // before reveal), with the pass's blend state, then a fence the caller polls. Drivers
  // specialise programs per target and state, so an off-screen target doesn't warm this one.
  private warm(
    gl: WebGL2RenderingContext,
    rec: ProgramRec,
    slot: PassSlot,
    presenting: boolean,
    offscreen: boolean,
  ): WebGLSync | null {
    const pass = slot.ir;
    const blend = pass.blend;
    if (rec.failed || !rec.program) return null;
    // Passes that write the screen draw into the linear scene target when a present pass runs.
    const linear = presenting && pass.writes.includes('screen') && pass.kind !== 'raw';
    gl.bindFramebuffer(
      gl.FRAMEBUFFER,
      linear ? this.warmTarget.fbo : offscreen ? this.offscreenWarm(gl) : null,
    );
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    gl.useProgram(rec.program);
    if (blend === 'premultiplied') {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    // One point through the pass's own vertex array (drivers specialise on vertex layout);
    // a non-zero view keeps the vertex maths finite.
    const view = rec.locs.get('uView');
    if (view) gl.uniform4f(view, 1, 1, 1, 1);
    gl.bindVertexArray(pass.primitive === 'points' ? slot.vao : this.vao);
    // Simulate programs draw nothing; without feedback bound, a discarded point is harmless.
    if (pass.kind === 'simulate') gl.enable(gl.RASTERIZER_DISCARD);
    if (pass.primitive === 'points') gl.drawArrays(gl.POINTS, 0, 1);
    else gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    gl.useProgram(null);
    rec.lastPass = null;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return fence;
  }

  private deleteBuffer(rec: BufferRec, gl: WebGL2RenderingContext | null = this.gl): void {
    if (this.buffers.get(rec.key) === rec) this.buffers.delete(rec.key);
    if (gl && !this.lost && rec.buffer) gl.deleteBuffer(rec.buffer);
    rec.buffer = null;
  }

  private deleteProgram(rec: ProgramRec, gl: WebGL2RenderingContext | null = this.gl): void {
    if (this.programs.get(rec.ir.id) === rec) this.programs.delete(rec.ir.id);
    if (!gl || this.lost) return;
    if (rec.program) gl.deleteProgram(rec.program);
    if (rec.vs) gl.deleteShader(rec.vs);
    if (rec.fs) gl.deleteShader(rec.fs);
    rec.program = rec.vs = rec.fs = null;
  }

  // ---- passes ------------------------------------------------------------------

  private setupRaw(gl: WebGL2RenderingContext, slot: PassSlot, opts: PrepareOptions): void {
    const hooks = slot.raw?.hooks;
    if (typeof hooks?.execute !== 'function') {
      slot.failed = true;
      opts.onError(slot.id, new Error('pass has no hooks.execute function'));
      return;
    }
    try {
      slot.state = hooks.setup ? hooks.setup({ gl, params: slot.raw?.params ?? {} }) : undefined;
      slot.ready = true;
    } catch (err) {
      slot.failed = true;
      opts.onError(slot.id, err);
    }
  }

  private releaseSlots(slots: readonly PassSlot[]): void {
    const gl = this.gl;
    for (const slot of slots) {
      const hooks = slot.raw?.hooks;
      if (gl && !this.lost && slot.raw && slot.ready && !slot.failed && hooks?.dispose) {
        try {
          hooks.dispose({ gl, state: slot.state });
        } catch {
          // Disposal failures can't be acted on; the context is released with the canvas.
        }
      }
      const rec = slot.program;
      if (rec) {
        if (rec.lastPass === slot) rec.lastPass = null;
        rec.refs--;
        if (rec.refs <= 0) this.deleteProgram(rec);
      }
      if (gl && !this.lost && slot.vao) gl.deleteVertexArray(slot.vao);
      slot.vao = null;
      for (const buf of slot.buffers) {
        buf.refs--;
        if (buf.refs <= 0) this.deleteBuffer(buf);
      }
    }
  }

  private draw(
    gl: WebGL2RenderingContext,
    slot: PassSlot,
    rec: ProgramRec,
    frame: FrameValues,
  ): void {
    this.bind(gl, slot, rec, frame);
    if (slot.ir.blend === 'premultiplied') {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (slot.ir.primitive === 'points') {
      gl.bindVertexArray(slot.vao);
      this.pointStates(gl, slot);
      this.bindTextures(gl, slot, rec);
      gl.drawArrays(gl.POINTS, 0, slot.ir.count ?? 0);
    } else {
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  // Point state attributes at each state's current read buffer (the vertex array is bound).
  private pointStates(gl: WebGL2RenderingContext, slot: PassSlot): void {
    const attrs = slot.stateAttrs;
    if (attrs.length === 0) return;
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i] as PassSlot['stateAttrs'][number];
      gl.bindBuffer(gl.ARRAY_BUFFER, a.state.buffers[a.state.read] as WebGLBuffer);
      gl.vertexAttribPointer(a.loc, 4, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  private bindTextures(gl: WebGL2RenderingContext, slot: PassSlot, rec: ProgramRec): void {
    const tex = slot.textures;
    for (let i = 0; i < tex.length; i++) {
      const t = tex[i] as PassSlot['textures'][number];
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.target.texture);
      if (t.loc) gl.uniform1i(t.loc, i);
      const decode = rec.locs.get('uDensityDecode');
      if (decode) gl.uniform1f(decode, 1 / t.target.encode);
      this.textured = true;
    }
    if (tex.length > 0) gl.activeTexture(gl.TEXTURE0);
  }

  // One simulation step: read state → write the other buffer by transform feedback (ADR-0024).
  private simulate(
    gl: WebGL2RenderingContext,
    slot: PassSlot,
    rec: ProgramRec,
    frame: FrameValues,
  ): void {
    const st = slot.writeState as StateRec;
    const write = 1 - st.read;
    this.bind(gl, slot, rec, frame);
    gl.bindVertexArray(slot.vao);
    this.pointStates(gl, slot);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, st.tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, st.buffers[write] as WebGLBuffer);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, slot.ir.count ?? 0);
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    st.read = write;
  }

  // Count the set's particles into its density target, additively.
  private density(
    gl: WebGL2RenderingContext,
    slot: PassSlot,
    rec: ProgramRec,
    frame: FrameValues,
  ): void {
    const t = slot.target as TargetRec;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.ir.size, t.ir.size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.bind(gl, slot, rec, frame);
    const encode = rec.locs.get('uDensityEncode');
    if (encode) gl.uniform1f(encode, t.encode);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(slot.vao);
    this.pointStates(gl, slot);
    gl.drawArrays(gl.POINTS, 0, slot.ir.count ?? 0);
  }

  capture(pass: string, frame: FrameValues): Float32Array | null {
    const gl = this.gl;
    if (!gl || this.lost) return null;
    const slot = this.slots.find((s) => s.ir.kind === 'capture' && s.id === pass);
    const rec = slot?.program;
    if (!slot || slot.failed || !rec?.program || !slot.vao) return null;
    const count = slot.ir.count ?? 0;
    const out = new Float32Array(count * 3);
    const tf = gl.createTransformFeedback();
    const buf = gl.createBuffer();
    try {
      this.resetState(gl, frame);
      this.bind(gl, slot, rec, frame);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, out.byteLength, gl.STREAM_READ);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buf);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindVertexArray(slot.vao);
      this.pointStates(gl, slot);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.bindBuffer(gl.COPY_READ_BUFFER, buf);
      gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, out);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    } finally {
      gl.deleteBuffer(buf);
      gl.deleteTransformFeedback(tf);
      this.resetState(gl, frame);
    }
    return out;
  }

  // Use the program and upload this pass's uniforms and the built-ins.
  private bind(
    gl: WebGL2RenderingContext,
    slot: PassSlot,
    rec: ProgramRec,
    frame: FrameValues,
  ): void {
    gl.useProgram(rec.program);
    // Uniform state lives in the program, which identical passes share: upload all of this
    // pass's values when another pass used the program last, otherwise only what changed.
    const all = rec.lastPass !== slot;
    rec.lastPass = slot;
    for (let i = 0; i < slot.uniforms.length; i++) {
      const u = slot.uniforms[i] as UniformSlot;
      if (!all && !u.dirty) continue;
      u.dirty = false;
      upload(gl, u);
    }
    const locs = rec.locs;
    const time = locs.get('uTime');
    if (time) gl.uniform1f(time, frame.time);
    const view = locs.get('uView');
    if (view)
      gl.uniform4f(view, frame.width, frame.height, Math.min(frame.width, frame.height), frame.dpr);
    const dt = locs.get('uDt');
    if (dt) gl.uniform1f(dt, frame.dt);
    for (let i = 0; i < slot.phaseKeys.length; i++) {
      const loc = locs.get(slot.phaseKeys[i] as string);
      if (loc) gl.uniform1f(loc, frame.phases[slot.phaseNames[i] as string] ?? 0);
    }
    const sigs = slot.signals;
    for (let i = 0; i < sigs.length; i++) {
      const sg = sigs[i] as SignalSlot;
      const d = sg.data;
      if (!d) continue;
      switch (sg.ir.type) {
        case 'float':
          gl.uniform1fv(sg.loc, d);
          break;
        case 'vec2':
          gl.uniform2fv(sg.loc, d);
          break;
        case 'vec3':
          gl.uniform3fv(sg.loc, d);
          break;
        case 'vec4':
          gl.uniform4fv(sg.loc, d);
          break;
      }
    }
  }

  // The GL state the runtime relies on: default framebuffer, full viewport, nothing bound.
  private resetState(gl: WebGL2RenderingContext, frame: FrameValues): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawFbo);
    gl.viewport(0, 0, frame.bufferWidth, frame.bufferHeight);
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    if (this.textured) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.textured = false;
    }
  }
}

// Copy `data` into a pass's uniform and mark it for upload (no allocation: runs per frame).
function writeUniform(slot: PassSlot | undefined, name: string, data: ArrayLike<number>): void {
  const u = slot?.byName.get(name);
  if (!u) return;
  for (let i = 0; i < data.length && i < 4; i++) u.data[i] = data[i] as number;
  u.dirty = true;
}

function upload(gl: WebGL2RenderingContext, u: UniformSlot): void {
  const loc = u.loc;
  if (!loc) return;
  const d = u.data;
  switch (u.type) {
    case 'float':
      gl.uniform1f(loc, d[0] as number);
      return;
    case 'int':
    case 'bool':
      gl.uniform1i(loc, d[0] as number);
      return;
    case 'vec2':
      gl.uniform2fv(loc, d, 0, 2);
      return;
    case 'vec3':
      gl.uniform3fv(loc, d, 0, 3);
      return;
    case 'vec4':
      gl.uniform4fv(loc, d, 0, 4);
      return;
  }
}
