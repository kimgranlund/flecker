// src/params/builders.ts
var p = {
  float: (d, o = {}) => ({ ...o, type: "float", default: d }),
  int: (d, o = {}) => ({ ...o, type: "int", default: d }),
  bool: (d, o = {}) => ({ ...o, type: "bool", default: d }),
  vec2: (d, o = {}) => ({
    ...o,
    type: "vec2",
    default: d
  }),
  vec3: (d, o = {}) => ({
    ...o,
    type: "vec3",
    default: d
  }),
  vec4: (d, o = {}) => ({
    ...o,
    type: "vec4",
    default: d
  }),
  color: (hex, o = {}) => ({
    ...o,
    type: "color",
    default: hex
  }),
  enum: (values, d, o = {}) => ({
    ...o,
    type: "enum",
    values,
    default: d
  }),
  angle: (degrees, o = {}) => ({
    ...o,
    type: "angle",
    default: degrees
  }),
  count: (d, o = {}) => ({
    ...o,
    type: "count",
    default: d,
    structural: true
  }),
  /** A string such as a word to sample; structural, so a change rebuilds (ADR-0033). */
  text: (d, o = {}) => ({
    ...o,
    type: "text",
    default: d,
    structural: true
  }),
  ref: (refKind, d, o = {}) => ({
    ...o,
    type: "ref",
    refKind,
    default: d,
    structural: true
  })
};

// src/define/types.ts
var DEF = /* @__PURE__ */ Symbol.for("pp.definition");
var STD = /* @__PURE__ */ Symbol.for("pp.std");

// src/define/define.ts
function make(def) {
  const frozen = Object.freeze({ ...def, params: Object.freeze({ ...def.params }) });
  const names = Object.keys(frozen.children ?? {});
  const factory = ((overrides = {}) => {
    const params = {};
    const children = {};
    for (const key of Object.keys(overrides)) {
      const v = overrides[key];
      if (names.includes(key)) children[key] = Array.isArray(v) ? Object.freeze([...v]) : v;
      else params[key] = v;
    }
    const ref = { kind: frozen.kind, name: frozen.name, params };
    if (Object.keys(children).length > 0) ref.children = Object.freeze(children);
    Object.defineProperty(ref, DEF, { value: frozen, enumerable: false });
    return Object.freeze(ref);
  });
  Object.defineProperty(factory, "definition", { value: frozen, enumerable: true });
  return factory;
}
function defineShape(def) {
  return make({ ...def, kind: "shape", params: def.params ?? {} });
}
function defineOperator(def) {
  return make({
    ...def,
    kind: "operator",
    params: def.params ?? {},
    stage: def.stage ?? "world"
  });
}
function defineMorph(def) {
  return make({ ...def, kind: "morph", params: def.params ?? {} });
}
function defineLook(def) {
  return make({ ...def, kind: "look", params: def.params ?? {} });
}
function defineHelper(def) {
  return make({ ...def, kind: "helper", params: {} });
}
function defineLayer(def) {
  return make({ ...def, kind: "layer", params: def.params ?? {} });
}
function definePass(def) {
  return make({ ...def, kind: "pass", params: def.params ?? {} });
}
var SCREEN = Object.freeze({
  kind: "pass",
  name: "std/screen",
  params: Object.freeze({})
});
var DRAW = Object.freeze({
  kind: "pass",
  name: "std/draw",
  params: Object.freeze({})
});
var DENSITY_PARAMS = {
  /** Side of the square density texture, in texels; it keeps this size on every tier. */
  size: p.int(128, { min: 8, max: 1024, structural: true }),
  /** Amount each particle adds to the density where it lands. */
  contribution: p.float(0.07, { min: 0 })
};
var DENSITY = Object.freeze({
  kind: "pass",
  name: "std/density",
  params: Object.freeze(DENSITY_PARAMS)
});
var BUILTINS = /* @__PURE__ */ new Map([
  [SCREEN.name, SCREEN],
  [DRAW.name, DRAW],
  [DENSITY.name, DENSITY]
]);
function density(set, params = {}) {
  const ref = { kind: "pass", name: "std/density", params: { ...params }, set };
  Object.defineProperty(ref, DEF, { value: DENSITY, enumerable: false });
  return Object.freeze(ref);
}
function defineSimulation(def) {
  return make({ ...def, kind: "simulation", params: def.params ?? {} });
}
function defineSignal(def) {
  return make({ ...def, kind: "signal", params: def.params ?? {} });
}
function simulate(set, sim) {
  return Object.freeze({ kind: "simulate", set, sim });
}
function state(name) {
  return Object.freeze({ kind: "state", state: name });
}
function signal(name) {
  return Object.freeze({ kind: "signal", signal: name });
}
function screen2(...layers) {
  const ref = {
    kind: "pass",
    name: "std/screen",
    params: {},
    layers: Object.freeze([...layers])
  };
  Object.defineProperty(ref, DEF, { value: SCREEN, enumerable: false });
  return Object.freeze(ref);
}
function draw(set, look) {
  const ref = { kind: "pass", name: "std/draw", params: {}, set, look };
  Object.defineProperty(ref, DEF, { value: DRAW, enumerable: false });
  return Object.freeze(ref);
}
var EMIT_FROM = "core/emitFrom";
function emitFrom(set) {
  return Object.freeze({ kind: "operator", name: EMIT_FROM, params: {}, from: set });
}
function pipe(...ops) {
  return Object.freeze([...ops]);
}
function particles(set) {
  return Object.freeze({
    kind: "particles",
    count: set.count,
    attributes: Object.freeze({ ...set.attributes ?? {} }),
    position: Object.freeze([...set.position])
  });
}

// src/compile/ir.ts
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// src/attributes/rng.ts
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seedFor(sceneSeed, set, attribute) {
  return Number.parseInt(hash(`${sceneSeed}\0${set}\0${attribute}`), 16);
}
function halton(i, base) {
  let f = 1;
  let r = 0;
  let n = i;
  while (n > 0) {
    f /= base;
    r += f * (n % base);
    n = Math.floor(n / base);
  }
  return r;
}

// src/attributes/define.ts
function defineAttribute(def) {
  return make({ ...def, kind: "attribute", params: def.params ?? {} });
}
var TAU = Math.PI * 2;
var halton2 = defineAttribute({
  [STD]: true,
  name: "std/halton",
  size: 2,
  params: {
    /** Multipliers for the two sequence values, which lie in [0, 1). */
    scale: p.vec2([TAU, TAU])
  },
  generate(count, _rng, { scale }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = halton(i + 1, 2) * scale[0];
      out[i * 2 + 1] = halton(i + 1, 3) * scale[1];
    }
    return out;
  }
});
var random = defineAttribute({
  [STD]: true,
  name: "std/random",
  size: 1,
  params: {
    /** Lowest value, inclusive. */
    min: p.float(0),
    /** Highest value, exclusive. */
    max: p.float(1)
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = min + rng() * (max - min);
    return out;
  }
});
var random2 = defineAttribute({
  [STD]: true,
  name: "std/random2",
  size: 2,
  params: {
    /** Lowest value of each component, inclusive. */
    min: p.vec2([0, 0]),
    /** Highest value of each component, exclusive. */
    max: p.vec2([1, 1])
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = min[0] + rng() * (max[0] - min[0]);
      out[i * 2 + 1] = min[1] + rng() * (max[1] - min[1]);
    }
    return out;
  }
});
var unitVector = defineAttribute({
  [STD]: true,
  name: "std/unitVector",
  size: 3,
  generate(count, rng) {
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const z = rng() * 2 - 1;
      const a = rng() * TAU;
      const r = Math.sqrt(1 - z * z);
      out[i * 3] = r * Math.cos(a);
      out[i * 3 + 1] = r * Math.sin(a);
      out[i * 3 + 2] = z;
    }
    return out;
  }
});

// src/backend/timer.ts
var RING = 64;
var PassTimer = class _PassTimer {
  constructor(ext) {
    this.ext = ext;
  }
  ext;
  /** Latest milliseconds by pass id. */
  times = /* @__PURE__ */ new Map();
  queries = new Array(RING).fill(null);
  ids = new Array(RING).fill("");
  head = 0;
  size = 0;
  open = false;
  /** A timer for `gl`, or `null` when the context can't time. */
  static create(gl) {
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    return ext ? new _PassTimer(ext) : null;
  }
  /** Read every finished query, oldest first. A disjoint period voids what is in flight. */
  poll(gl) {
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.size > 0) {
      const q = this.queries[this.head];
      if (!disjoint && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) {
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        this.times.set(this.ids[this.head], ns / 1e6);
      }
      this.head = (this.head + 1) % RING;
      this.size--;
    }
  }
  /** Start timing pass `id`; skipped when every query is in flight. */
  begin(gl, id) {
    if (this.size === RING) return;
    const i = (this.head + this.size) % RING;
    let q = this.queries[i];
    if (!q) {
      q = gl.createQuery();
      if (!q) return;
      this.queries[i] = q;
    }
    this.ids[i] = id;
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.size++;
    this.open = true;
  }
  /** End the query `begin` started, if it did. */
  end(gl) {
    if (!this.open) return;
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }
  /** Delete the queries (`live` false after a context loss: they are already gone). */
  dispose(gl, live) {
    if (this.open && live) gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of this.queries) if (q && live) gl.deleteQuery(q);
    this.queries.fill(null);
    this.times.clear();
    this.size = 0;
    this.open = false;
  }
};

// src/backend/webgl2.ts
var NO_TIMES = /* @__PURE__ */ new Map();
var CONTEXT_ATTRIBUTES = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false
};
var COMPLETION_STATUS_KHR = 37297;
var RESTART = /* @__PURE__ */ Symbol("restart");
var LOG_LINE = /^(?:ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/gm;
var WebGL2Backend = class {
  gl = null;
  canvas = null;
  parallel = false;
  vao = null;
  slots = [];
  pending = null;
  bySlotId = /* @__PURE__ */ new Map();
  programs = /* @__PURE__ */ new Map();
  /** Attribute buffers by data key, shared across passes and swaps. */
  buffers = /* @__PURE__ */ new Map();
  /** Simulation states and offscreen targets of the current passes. */
  states = [];
  targets = [];
  floatTargets = false;
  /** RGBA16F renders (ADR-0007): checked once per context. */
  linearTargets = false;
  /** The linear scene target the present pass encodes; sized to the drawing buffer. */
  scene = { tex: null, fbo: null, w: 0, h: 0 };
  /** Framebuffer screen, draw and raw passes write: the scene target when presenting, else the canvas. */
  drawFbo = null;
  /** The present pass of the live passes, if any. */
  presentSlot = null;
  /** 1×1 RGBA16F target to warm programs that draw to the linear scene in (drivers specialise per format). */
  warmTarget = {
    tex: null,
    fbo: null
  };
  /** 1×1 RGBA8 target to warm canvas programs in once frames are showing (background swaps). */
  canvasWarm = {
    tex: null,
    fbo: null
  };
  /** A texture is bound to unit 0 (unbound between passes). */
  textured = false;
  wantFloat;
  current = null;
  lost = false;
  /** Where the screen is: `null` for the canvas, a poster's target while one renders (FR-093). */
  outFbo = null;
  /** Per-pass GPU timing while devtools has it on (ADR-0034). */
  timer = null;
  /** Bumped on every context restore: GL objects from earlier generations are dead. */
  ctxGen = 0;
  lostCb = () => {
  };
  restoredCb = () => {
  };
  ctx = {
    gl: null,
    frame: null,
    state: null,
    params: null,
    framebuffer: null,
    linear: false
  };
  /**
   * @param options.floatTargets `false` forces 8-bit density targets (tests of the fallback).
   */
  constructor(options = {}) {
    this.wantFloat = options.floatTargets !== false;
  }
  handleLost = (e) => {
    e.preventDefault();
    this.lost = true;
    this.lostCb();
  };
  handleRestored = () => {
    this.lost = false;
    this.ctxGen++;
    const gl = this.gl;
    for (const rec of this.programs.values()) rec.program = rec.vs = rec.fs = null;
    this.programs.clear();
    this.scene = { tex: null, fbo: null, w: 0, h: 0 };
    this.canvasWarm = { tex: null, fbo: null };
    this.drawFbo = null;
    this.presentSlot = null;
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
      }
    }
    this.restoredCb();
  };
  init(canvas) {
    const gl = canvas.getContext("webgl2", CONTEXT_ATTRIBUTES);
    if (!gl) return null;
    this.gl = gl;
    this.canvas = canvas;
    this.ctx.gl = gl;
    this.probe(gl);
    this.vao = gl.createVertexArray();
    canvas.addEventListener("webglcontextlost", this.handleLost);
    canvas.addEventListener("webglcontextrestored", this.handleRestored);
    return {
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      parallelCompile: this.parallel,
      floatTargets: this.floatTargets,
      linearTargets: this.linearTargets
    };
  }
  // Enable the extensions and check that a half-float colour target renders.
  probe(gl) {
    this.parallel = gl.getExtension("KHR_parallel_shader_compile") !== null;
    this.floatTargets = this.wantFloat && gl.getExtension("EXT_color_buffer_float") !== null;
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
  sceneTarget(gl, w, h) {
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
  dropScene(gl) {
    const sc = this.scene;
    if (gl && !this.lost) {
      if (sc.fbo) gl.deleteFramebuffer(sc.fbo);
      if (sc.tex) gl.deleteTexture(sc.tex);
    }
    this.scene = { tex: null, fbo: null, w: 0, h: 0 };
  }
  *prepare(ir, raw, opts) {
    for (; ; ) {
      const gl = this.gl;
      if (!gl) return { active: 0, failed: ir.passes.length };
      const b = {
        gl,
        ctxGen: this.ctxGen,
        fresh: [],
        freshBuffers: [],
        states: [],
        targets: [],
        slots: [],
        fence: null,
        swapped: false
      };
      try {
        const result = yield* this.build(b, ir, raw, opts);
        if (result !== RESTART) return result;
      } finally {
        if (!b.swapped) this.abandon(b);
      }
    }
  }
  // Release what an unfinished prepare built, if those objects still belong to a live context.
  abandon(b) {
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
        }
      }
    }
    for (const slot of b.slots) if (slot.vao) gl.deleteVertexArray(slot.vao);
    for (const rec of b.fresh) if (rec.refs === 0) this.deleteProgram(rec, gl);
    for (const rec of b.freshBuffers) if (rec.refs === 0) this.deleteBuffer(rec, gl);
    this.deleteResources(gl, b.states, b.targets);
  }
  deleteResources(gl, states, targets) {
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
  createTarget(gl, ir) {
    const rec = { ir, texture: null, fbo: null, encode: 1 };
    const make2 = (float) => {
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
    if (!(this.floatTargets && make2(true))) make2(false);
    return rec;
  }
  *build(b, ir, raw, opts) {
    const { gl, fresh, slots } = b;
    const gone = () => {
      if (this.gl !== gl) return { active: 0, failed: ir.passes.length };
      return this.ctxGen !== b.ctxGen ? RESTART : null;
    };
    let stop;
    const recs = /* @__PURE__ */ new Map();
    for (const p2 of ir.programs) {
      let rec = this.programs.get(p2.id);
      if (!rec) {
        rec = {
          ir: p2,
          owner: "",
          program: null,
          vs: null,
          fs: null,
          issued: false,
          checked: false,
          failed: false,
          refs: 0,
          locs: /* @__PURE__ */ new Map(),
          lastPass: null
        };
        this.programs.set(p2.id, rec);
        fresh.push(rec);
      }
      recs.set(p2.id, rec);
    }
    for (const pass of ir.passes) {
      const rec = pass.program ? recs.get(pass.program) : void 0;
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
        yield "wait";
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
    const bufs = /* @__PURE__ */ new Map();
    for (const bir of ir.buffers) {
      if (this.lost) break;
      let rec = this.buffers.get(bir.key);
      if (!rec) {
        rec = { key: bir.key, buffer: gl.createBuffer(), refs: 0 };
        this.buffers.set(bir.key, rec);
        b.freshBuffers.push(rec);
        let data;
        try {
          data = opts.buffer(bir.id);
        } catch (err) {
          opts.onError(`particles.${bir.id.replace(".", ".attributes.")}`, err);
          data = new Float32Array(bir.count * bir.size);
        }
        if (data.length !== bir.count * bir.size) {
          opts.onError(
            `particles.${bir.id.replace(".", ".attributes.")}`,
            new Error(
              `generate() returned ${data.length} floats, expected ${bir.count * bir.size}`
            )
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
    const stateRecs = /* @__PURE__ */ new Map();
    const targetRecs = /* @__PURE__ */ new Map();
    if (!this.lost) {
      for (const sir of ir.states) {
        const st = { ir: sir, buffers: [], read: 0, tf: gl.createTransformFeedback() };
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
        if (!t.fbo) opts.onError(tir.id, new Error("could not create the render target"));
      }
      yield;
      stop = gone();
      if (stop) return stop;
    }
    const pending = /* @__PURE__ */ new Map();
    this.pending = pending;
    b.pending = pending;
    for (const pass of ir.passes) {
      const program = pass.program ? recs.get(pass.program) ?? null : null;
      const slot = {
        id: pass.id,
        ir: pass,
        failed: (pass.kind === "screen" || pass.kind === "present") && (!program || program.failed),
        active: true,
        stateAttrs: [],
        writeState: pass.state ? stateRecs.get(pass.state) ?? null : null,
        target: pass.target ? targetRecs.get(pass.target) ?? null : null,
        textures: [],
        signals: [],
        program,
        uniforms: [],
        byName: /* @__PURE__ */ new Map(),
        phaseKeys: [],
        phaseNames: [],
        raw: raw.get(pass.id) ?? null,
        state: void 0,
        ready: false,
        vao: null,
        buffers: []
      };
      if (pass.primitive === "points" && !this.lost) {
        if (!program || program.failed || !program.program) slot.failed = true;
        else if (pass.state && !slot.writeState) slot.failed = true;
        else if (pass.target && !slot.target?.fbo) slot.failed = true;
        else {
          const vao = gl.createVertexArray();
          slot.vao = vao;
          gl.bindVertexArray(vao);
          for (const a of pass.attributes ?? []) {
            const st = a.state ? stateRecs.get(a.state) : void 0;
            const rec = a.state ? void 0 : bufs.get(a.buffer);
            if (!st && !rec) continue;
            if (rec) slot.buffers.push(rec);
            const loc = gl.getAttribLocation(program.program, `a_${a.name}`);
            if (loc < 0) continue;
            if (st) slot.stateAttrs.push({ loc, state: st });
            gl.bindBuffer(
              gl.ARRAY_BUFFER,
              st ? st.buffers[st.read] : rec?.buffer ?? null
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
        const us = {
          name: u.name,
          type: u.type,
          data,
          loc: program?.locs.get(u.name) ?? null,
          dirty: true
        };
        slot.uniforms.push(us);
        slot.byName.set(u.name, us);
      }
      for (const ph of pass.phases) {
        slot.phaseKeys.push(ph.uniform);
        slot.phaseNames.push(ph.name);
      }
      if (pass.kind === "raw" && !slot.raw) slot.failed = true;
      slots.push(slot);
      pending.set(pass.id, slot);
    }
    if (!opts.sync()) {
      const presenting = ir.passes.some((p2) => p2.kind === "present");
      for (const rec of fresh) {
        if (this.lost || opts.sync()) break;
        const slot = slots.find((s) => s.program === rec && s.ir.kind !== "capture" && !s.failed);
        if (!slot) continue;
        const fence = this.warm(gl, rec, slot, presenting, opts.offscreen?.() === true);
        if (!fence) continue;
        b.fence = fence;
        while (!this.lost && !opts.sync() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          yield "wait";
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
    for (const slot of slots) {
      if (!slot.raw || slot.failed || this.lost) continue;
      this.setupRaw(gl, slot, opts);
      yield;
      stop = gone();
      if (stop) return stop;
    }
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
    this.presentSlot = slots.find((sl) => sl.ir.kind === "present") ?? null;
    if (!this.presentSlot) this.dropScene(gl);
    this.releaseSlots(old);
    this.deleteResources(gl, oldStates, oldTargets);
    for (const rec of fresh) if (rec.refs === 0) this.deleteProgram(rec, gl);
    for (const rec of b.freshBuffers) if (rec.refs === 0) this.deleteBuffer(rec, gl);
    let failed = 0;
    let active = 0;
    for (const slot of slots) {
      const k = slot.ir.kind;
      if (slot.failed) failed++;
      else if (k === "draw" || k === "screen" || k === "raw") active++;
    }
    return { active, failed };
  }
  setUniform(pass, name, data) {
    writeUniform(this.bySlotId.get(pass), name, data);
    if (this.pending) writeUniform(this.pending.get(pass), name, data);
  }
  setActive(pass, active) {
    const slot = this.bySlotId.get(pass);
    if (slot) slot.active = active;
  }
  clearStates() {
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
  readState(name) {
    const gl = this.gl;
    const st = this.states.find((s) => s.ir.name === name);
    if (!gl || this.lost || !st) return null;
    const out = new Float32Array(st.ir.count * 4);
    gl.bindBuffer(gl.COPY_READ_BUFFER, st.buffers[st.read]);
    gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, out);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    return out;
  }
  releasePasses() {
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
  resize(width, height) {
    const canvas = this.canvas;
    if (!canvas) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  setTiming(on) {
    const gl = this.gl;
    if (!gl) return false;
    if (!on) {
      this.timer?.dispose(gl, !this.lost);
      this.timer = null;
      return gl.getExtension("EXT_disjoint_timer_query_webgl2") !== null;
    }
    this.timer ??= PassTimer.create(gl);
    return this.timer !== null;
  }
  timings() {
    return this.timer?.times ?? NO_TIMES;
  }
  execute(frame) {
    const gl = this.gl;
    if (!gl || this.lost) return;
    const poster = this.outFbo !== null;
    const timer = poster ? null : this.timer;
    timer?.poll(gl);
    const ctx = this.ctx;
    ctx.frame = frame;
    const present = this.presentSlot;
    const linear = present && !present.failed ? this.sceneTarget(gl, frame.bufferWidth, frame.bufferHeight) : null;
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
      const slot = this.slots[i];
      const kind = slot.ir.kind;
      if (slot.failed || !slot.active || kind === "capture" || kind === "present") continue;
      if (poster && kind === "simulate") continue;
      this.resetState(gl, frame);
      timer?.begin(gl, slot.id);
      if (kind === "simulate" && slot.program) {
        this.simulate(gl, slot, slot.program, frame);
      } else if (kind === "density" && slot.program) {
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
      const rec = present.program;
      timer?.begin(gl, present.id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
      gl.useProgram(rec.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
      const loc = rec.locs.get("uScene");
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
  poster(frame) {
    const gl = this.gl;
    const w = frame.bufferWidth;
    const h = frame.bufferHeight;
    if (!gl || this.lost || w <= 0 || h <= 0) return null;
    const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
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
  clear() {
    const gl = this.gl;
    if (!gl || this.lost) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  dispose() {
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
    this.canvas?.removeEventListener("webglcontextlost", this.handleLost);
    this.canvas?.removeEventListener("webglcontextrestored", this.handleRestored);
    this.gl = null;
    this.canvas = null;
    this.lostCb = () => {
    };
    this.restoredCb = () => {
    };
  }
  onContextLost(cb) {
    this.lostCb = cb;
  }
  onContextRestored(cb) {
    this.restoredCb = cb;
  }
  // ---- programs ----------------------------------------------------------------
  issue(gl, rec) {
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
  done(gl, rec) {
    return !rec.program || gl.getProgramParameter(rec.program, COMPLETION_STATUS_KHR) === true;
  }
  // Check link status (blocks until the driver is done) and look up uniform locations.
  check(gl, rec, opts) {
    if (rec.checked) return;
    rec.checked = true;
    const program = rec.program;
    if (!program || !rec.issued) {
      rec.failed = true;
      if (!gl.isContextLost())
        opts.onError(rec.owner, new Error("could not create a shader program"));
      return;
    }
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
      rec.failed = true;
      if (gl.isContextLost()) return;
      for (const [path, message] of this.annotate(gl, rec)) opts.onError(path, new Error(message));
      return;
    }
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) rec.locs.set(info.name, gl.getUniformLocation(program, info.name));
    }
  }
  // Map compiler log lines back to plugin uses through the source map (NFR-040, NFR-053).
  annotate(gl, rec) {
    const out = [];
    const fsLog = rec.fs && gl.getShaderInfoLog(rec.fs) || "";
    const vsLog = rec.vs && gl.getShaderInfoLog(rec.vs) || "";
    const progLog = gl.getProgramInfoLog(rec.program) || "";
    const scan = (log, map, stage) => {
      for (const m of log.matchAll(LOG_LINE)) {
        const line = Number(m[1]);
        const msg = (m[2] ?? "").trim();
        const entry = map.find((e) => line >= e.start && line <= e.end);
        if (entry)
          out.push([entry.path, `${entry.plugin}, line ${line - entry.start + 1}: ${msg}`]);
        else out.push([rec.owner, `${stage} shader line ${line}: ${msg}`]);
      }
    };
    scan(fsLog, rec.ir.sourceMap, "fragment");
    scan(vsLog, rec.ir.vertexSourceMap ?? [], "vertex");
    if (out.length === 0) {
      const log = [fsLog, vsLog, progLog].map((s) => s.trim()).filter(Boolean).join("\n");
      out.push([rec.owner, `shader failed to compile: ${log || "no log"}`]);
    }
    return out;
  }
  // The 1×1 RGBA8 off-screen warm target, made on first use.
  offscreenWarm(gl) {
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
  warm(gl, rec, slot, presenting, offscreen) {
    const pass = slot.ir;
    const blend = pass.blend;
    if (rec.failed || !rec.program) return null;
    const linear = presenting && pass.writes.includes("screen") && pass.kind !== "raw";
    gl.bindFramebuffer(
      gl.FRAMEBUFFER,
      linear ? this.warmTarget.fbo : offscreen ? this.offscreenWarm(gl) : null
    );
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    gl.useProgram(rec.program);
    if (blend === "premultiplied") {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    const view = rec.locs.get("uView");
    if (view) gl.uniform4f(view, 1, 1, 1, 1);
    gl.bindVertexArray(pass.primitive === "points" ? slot.vao : this.vao);
    if (pass.kind === "simulate") gl.enable(gl.RASTERIZER_DISCARD);
    if (pass.primitive === "points") gl.drawArrays(gl.POINTS, 0, 1);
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
  deleteBuffer(rec, gl = this.gl) {
    if (this.buffers.get(rec.key) === rec) this.buffers.delete(rec.key);
    if (gl && !this.lost && rec.buffer) gl.deleteBuffer(rec.buffer);
    rec.buffer = null;
  }
  deleteProgram(rec, gl = this.gl) {
    if (this.programs.get(rec.ir.id) === rec) this.programs.delete(rec.ir.id);
    if (!gl || this.lost) return;
    if (rec.program) gl.deleteProgram(rec.program);
    if (rec.vs) gl.deleteShader(rec.vs);
    if (rec.fs) gl.deleteShader(rec.fs);
    rec.program = rec.vs = rec.fs = null;
  }
  // ---- passes ------------------------------------------------------------------
  setupRaw(gl, slot, opts) {
    const hooks = slot.raw?.hooks;
    if (typeof hooks?.execute !== "function") {
      slot.failed = true;
      opts.onError(slot.id, new Error("pass has no hooks.execute function"));
      return;
    }
    try {
      slot.state = hooks.setup ? hooks.setup({ gl, params: slot.raw?.params ?? {} }) : void 0;
      slot.ready = true;
    } catch (err) {
      slot.failed = true;
      opts.onError(slot.id, err);
    }
  }
  releaseSlots(slots) {
    const gl = this.gl;
    for (const slot of slots) {
      const hooks = slot.raw?.hooks;
      if (gl && !this.lost && slot.raw && slot.ready && !slot.failed && hooks?.dispose) {
        try {
          hooks.dispose({ gl, state: slot.state });
        } catch {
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
  draw(gl, slot, rec, frame) {
    this.bind(gl, slot, rec, frame);
    if (slot.ir.blend === "premultiplied") {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (slot.ir.primitive === "points") {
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
  pointStates(gl, slot) {
    const attrs = slot.stateAttrs;
    if (attrs.length === 0) return;
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i];
      gl.bindBuffer(gl.ARRAY_BUFFER, a.state.buffers[a.state.read]);
      gl.vertexAttribPointer(a.loc, 4, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  bindTextures(gl, slot, rec) {
    const tex = slot.textures;
    for (let i = 0; i < tex.length; i++) {
      const t = tex[i];
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.target.texture);
      if (t.loc) gl.uniform1i(t.loc, i);
      const decode = rec.locs.get("uDensityDecode");
      if (decode) gl.uniform1f(decode, 1 / t.target.encode);
      this.textured = true;
    }
    if (tex.length > 0) gl.activeTexture(gl.TEXTURE0);
  }
  // One simulation step: read state → write the other buffer by transform feedback (ADR-0024).
  simulate(gl, slot, rec, frame) {
    const st = slot.writeState;
    const write = 1 - st.read;
    this.bind(gl, slot, rec, frame);
    gl.bindVertexArray(slot.vao);
    this.pointStates(gl, slot);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, st.tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, st.buffers[write]);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, slot.ir.count ?? 0);
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    st.read = write;
  }
  // Count the set's particles into its density target, additively.
  density(gl, slot, rec, frame) {
    const t = slot.target;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.ir.size, t.ir.size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.bind(gl, slot, rec, frame);
    const encode = rec.locs.get("uDensityEncode");
    if (encode) gl.uniform1f(encode, t.encode);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(slot.vao);
    this.pointStates(gl, slot);
    gl.drawArrays(gl.POINTS, 0, slot.ir.count ?? 0);
  }
  capture(pass, frame) {
    const gl = this.gl;
    if (!gl || this.lost) return null;
    const slot = this.slots.find((s) => s.ir.kind === "capture" && s.id === pass);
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
  bind(gl, slot, rec, frame) {
    gl.useProgram(rec.program);
    const all = rec.lastPass !== slot;
    rec.lastPass = slot;
    for (let i = 0; i < slot.uniforms.length; i++) {
      const u = slot.uniforms[i];
      if (!all && !u.dirty) continue;
      u.dirty = false;
      upload(gl, u);
    }
    const locs = rec.locs;
    const time = locs.get("uTime");
    if (time) gl.uniform1f(time, frame.time);
    const view = locs.get("uView");
    if (view)
      gl.uniform4f(view, frame.width, frame.height, Math.min(frame.width, frame.height), frame.dpr);
    const dt = locs.get("uDt");
    if (dt) gl.uniform1f(dt, frame.dt);
    for (let i = 0; i < slot.phaseKeys.length; i++) {
      const loc = locs.get(slot.phaseKeys[i]);
      if (loc) gl.uniform1f(loc, frame.phases[slot.phaseNames[i]] ?? 0);
    }
    const sigs = slot.signals;
    for (let i = 0; i < sigs.length; i++) {
      const sg = sigs[i];
      const d = sg.data;
      if (!d) continue;
      switch (sg.ir.type) {
        case "float":
          gl.uniform1fv(sg.loc, d);
          break;
        case "vec2":
          gl.uniform2fv(sg.loc, d);
          break;
        case "vec3":
          gl.uniform3fv(sg.loc, d);
          break;
        case "vec4":
          gl.uniform4fv(sg.loc, d);
          break;
      }
    }
  }
  // The GL state the runtime relies on: default framebuffer, full viewport, nothing bound.
  resetState(gl, frame) {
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
};
function writeUniform(slot, name, data) {
  const u = slot?.byName.get(name);
  if (!u) return;
  for (let i = 0; i < data.length && i < 4; i++) u.data[i] = data[i];
  u.dirty = true;
}
function upload(gl, u) {
  const loc = u.loc;
  if (!loc) return;
  const d = u.data;
  switch (u.type) {
    case "float":
      gl.uniform1f(loc, d[0]);
      return;
    case "int":
    case "bool":
      gl.uniform1i(loc, d[0]);
      return;
    case "vec2":
      gl.uniform2fv(loc, d, 0, 2);
      return;
    case "vec3":
      gl.uniform3fv(loc, d, 0, 3);
      return;
    case "vec4":
      gl.uniform4fv(loc, d, 0, 4);
      return;
  }
}

// src/define/registry.ts
var NAME = /^[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_-]*$/;
function checkName(name, def) {
  if (typeof name !== "string" || !NAME.test(name))
    return `plugin name must be "scope/name", got ${JSON.stringify(name)}`;
  if (name.startsWith("std/") && !BUILTINS.has(name) && def?.[STD] !== true)
    return `"std/*" names are reserved for built-ins: ${name}`;
  return null;
}
var toDef = (d) => "definition" in d ? d.definition : d;
var Registry = class {
  defs = /* @__PURE__ */ new Map();
  /** Register a plugin. Registering a different definition under a taken name fails unless `override`. */
  register(plugin, options = {}) {
    const def = toDef(plugin);
    const bad = checkName(def?.name, def);
    if (bad) return { ok: false, reason: bad };
    if (BUILTINS.has(def.name)) return { ok: false, reason: `${def.name} is a built-in` };
    const existing = this.defs.get(def.name);
    if (existing && existing !== def && !options.override) {
      return { ok: false, reason: `${def.name} is already registered with a different definition` };
    }
    this.defs.set(def.name, def);
    return { ok: true };
  }
  /** Look up a definition by name (built-ins first). */
  get(name) {
    return BUILTINS.get(name) ?? this.defs.get(name);
  }
  /** Remove a plugin (tests, hot reload). */
  unregister(name) {
    this.defs.delete(name);
  }
};
var registry = new Registry();

// src/define/scene.ts
function defineScene(input = {}) {
  return Object.freeze({
    kind: "scene",
    version: 1,
    ...input.name === void 0 ? {} : { name: input.name },
    seed: input.seed ?? 1,
    particles: Object.freeze({ ...input.particles ?? {} }),
    clock: Object.freeze({ ...input.clock }),
    passes: Object.freeze([...input.passes ?? []]),
    state: Object.freeze({ ...input.state ?? {} }),
    signals: Object.freeze({ ...input.signals ?? {} }),
    plugins: Object.freeze(
      (input.plugins ?? []).map((d) => "definition" in d ? d.definition : d)
    ),
    ...input.timeline === void 0 ? {} : { timeline: input.timeline }
  });
}

// src/define/tier.ts
var TIER = /* @__PURE__ */ Symbol.for("pp.tier");
function tier(table) {
  const t = { [TIER]: true, low: table.low, medium: table.medium, high: table.high };
  Object.defineProperty(t, "toJSON", { value: () => ({ $tier: table }) });
  return t;
}
function byTier(v, t) {
  return v !== null && typeof v === "object" && v[TIER] === true ? v[t] : v;
}

// src/define/json.ts
function sceneToJSON(scene) {
  return JSON.parse(JSON.stringify({ ...scene, plugins: scene.plugins.map((d) => d.name) }));
}
var isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function revive(v) {
  if (Array.isArray(v)) return v.map(revive);
  if (!isObj(v)) return v;
  const t = v.$tier;
  if (isObj(t) && Object.keys(v).length === 1) {
    return tier({ low: revive(t.low), medium: revive(t.medium), high: revive(t.high) });
  }
  const out = {};
  for (const k of Object.keys(v)) out[k] = revive(v[k]);
  return out;
}
function loadScene(json, options = {}) {
  const reg = options.registry ?? registry;
  const issues = [];
  let data = json;
  if (typeof json === "string") {
    try {
      data = JSON.parse(json);
    } catch (err) {
      return { ok: false, issues: [{ path: "", message: `invalid JSON: ${String(err)}` }] };
    }
  }
  if (!isObj(data) || data.kind !== "scene") {
    return { ok: false, issues: [{ path: "kind", message: 'expected a scene ("kind": "scene")' }] };
  }
  const d = revive(data);
  if (d.version !== 1)
    issues.push({ path: "version", message: `unsupported version ${String(d.version)}` });
  if (d.name !== void 0 && typeof d.name !== "string")
    issues.push({ path: "name", message: "expected a string" });
  if (d.seed !== void 0 && typeof d.seed !== "number")
    issues.push({ path: "seed", message: "expected a number" });
  for (const k of ["clock", "particles", "state", "signals", "timeline"]) {
    if (d[k] !== void 0 && !isObj(d[k])) issues.push({ path: k, message: "expected an object" });
  }
  if (d.passes !== void 0 && !Array.isArray(d.passes))
    issues.push({ path: "passes", message: "expected an array" });
  const plugins = [];
  const names = d.plugins ?? [];
  if (!Array.isArray(names)) issues.push({ path: "plugins", message: "expected an array" });
  else
    names.forEach((n, i) => {
      const def = typeof n === "string" ? reg.get(n) : void 0;
      if (def) plugins.push(def);
      else
        issues.push({
          path: `plugins.${i}`,
          message: `unknown plugin ${JSON.stringify(n)}: register it before loading`
        });
    });
  if (issues.length > 0) return { ok: false, issues };
  const scene = defineScene({
    ...d,
    passes: d.passes ?? [],
    plugins
  });
  return { ok: true, scene };
}

// src/errors.ts
var PlayerError = class extends Error {
  name = "PlayerError";
  /** Scene path, such as `passes[1]`, or a runtime area such as `startup`. */
  path;
  constructor(path, message, cause) {
    super(message, cause === void 0 ? void 0 : { cause });
    this.path = path;
  }
};
function toPlayerError(path, err) {
  if (err instanceof PlayerError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new PlayerError(path, message, err);
}

// src/runtime/clock.ts
var EASES = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => t * (2 - t),
  easeInOut: (t) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
};
var Clock = class {
  constructor(options = {}) {
    this.options = options;
    this.scale = options.timeScale ?? 1;
    this.offset = options.startOffset ?? 0;
    this.loop = options.loop?.duration ?? 0;
    this.setPhases({});
  }
  options;
  /** Seconds since the player started running, unaffected by pause. */
  wall = 0;
  /** Seconds of play: pausable and seekable, unscaled. */
  elapsed = 0;
  /** Scene time in seconds. */
  time = 0;
  /** Phase progress values, 0→1, by name. */
  phases = {};
  /** Elapsed time at which the last phase ends (0 with no phases). */
  end = 0;
  names = [];
  all = {};
  scale;
  offset;
  loop;
  /**
   * Set the phases operators declare (`main.intro`), alongside the scene's own
   * (clock-timeline spec). Not for the frame loop: it allocates.
   */
  setPhases(extra) {
    this.all = { ...this.options.phases, ...extra };
    for (const name of this.names) if (!(name in this.all)) delete this.phases[name];
    this.names = Object.keys(this.all);
    let end = 0;
    for (const name of this.names) {
      const p2 = this.all[name];
      if (p2) end = Math.max(end, p2.delay + p2.duration);
      this.phases[name] = 0;
    }
    this.end = end;
    this.update();
  }
  /** Advance elapsed time by `dt` seconds. */
  tick(dt) {
    this.elapsed += dt;
    this.update();
  }
  /** Set elapsed time to `t` seconds (never negative). */
  seek(t) {
    this.elapsed = Math.max(0, t);
    this.update();
  }
  update() {
    let t = (this.elapsed + this.offset) * this.scale;
    if (this.loop > 0) t = (t % this.loop + this.loop) % this.loop;
    this.time = t;
    const phases = this.all;
    for (let i = 0; i < this.names.length; i++) {
      const name = this.names[i];
      const p2 = phases[name];
      if (!p2) continue;
      const k = p2.duration > 0 ? (this.elapsed - p2.delay) / p2.duration : this.elapsed >= p2.delay ? 1 : 0;
      this.phases[name] = EASES[p2.ease ?? "linear"](Math.min(1, Math.max(0, k)));
    }
  }
};

// src/params/color.ts
function parseHex(hex) {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex);
  if (!m) return null;
  let h = m[1];
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const n = (i) => Number.parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length === 8 ? n(6) : 1];
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// src/params/coerce.ts
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
function clamp(v, min, max) {
  if (min !== void 0 && v < min) return min;
  if (max !== void 0 && v > max) return max;
  return v;
}
function coerce(param, value) {
  switch (param.type) {
    case "float":
    case "angle":
    case "int":
    case "count": {
      if (!isNum(value))
        return { ok: false, reason: `expected a finite number, got ${describe(value)}` };
      const v = param.type === "int" || param.type === "count" ? Math.round(value) : value;
      const c = clamp(v, param.min, param.max);
      return { ok: true, value: c, clamped: c !== value };
    }
    case "bool":
      return typeof value === "boolean" ? { ok: true, value, clamped: false } : { ok: false, reason: `expected a boolean, got ${describe(value)}` };
    case "vec2":
    case "vec3":
    case "vec4": {
      const n = Number(param.type[3]);
      if (!Array.isArray(value) || value.length !== n || !value.every(isNum)) {
        return { ok: false, reason: `expected ${n} finite numbers, got ${describe(value)}` };
      }
      let clamped = false;
      const out = value.map((x, i) => {
        const min = typeof param.min === "number" ? param.min : param.min?.[i];
        const max = typeof param.max === "number" ? param.max : param.max?.[i];
        const c = clamp(x, min, max);
        if (c !== x) clamped = true;
        return c;
      });
      return { ok: true, value: out, clamped };
    }
    case "color":
      if (typeof value !== "string" || !parseHex(value)) {
        return { ok: false, reason: `expected an sRGB hex colour, got ${describe(value)}` };
      }
      if (!param.alpha && value.length !== 4 && value.length !== 7) {
        return { ok: false, reason: `expected #rgb or #rrggbb (no alpha), got ${value}` };
      }
      return { ok: true, value, clamped: false };
    case "enum":
      return param.values.includes(value) ? { ok: true, value, clamped: false } : {
        ok: false,
        reason: `expected one of ${param.values.join(", ")}, got ${describe(value)}`
      };
    case "text": {
      if (typeof value !== "string")
        return { ok: false, reason: `expected a string, got ${describe(value)}` };
      const max = param.maxLength ?? 64;
      return value.length > max ? { ok: true, value: value.slice(0, max), clamped: true } : { ok: true, value, clamped: false };
    }
    case "ref":
      return value !== null && typeof value === "object" ? { ok: true, value, clamped: false } : { ok: false, reason: `expected a plugin reference, got ${describe(value)}` };
  }
}
function describe(v) {
  if (typeof v === "string") return JSON.stringify(v);
  if (Array.isArray(v)) return `an array of ${v.length}`;
  return String(v);
}
function glslType(param) {
  switch (param.type) {
    case "float":
    case "angle":
      return "float";
    case "int":
    case "enum":
      return "int";
    case "bool":
      return "bool";
    case "vec2":
    case "vec3":
    case "vec4":
      return param.type;
    case "color":
      return param.alpha ? "vec4" : "vec3";
    default:
      return null;
  }
}
function writeUniform2(param, value, out) {
  switch (param.type) {
    case "float":
    case "int":
      out[0] = value;
      return;
    case "angle":
      out[0] = value * Math.PI / 180;
      return;
    case "bool":
      out[0] = value ? 1 : 0;
      return;
    case "enum":
      out[0] = param.values.indexOf(value);
      return;
    case "vec2":
    case "vec3":
    case "vec4":
      out.set(value);
      return;
    case "color": {
      const c = parseHex(value) ?? [0, 0, 0, 1];
      out[0] = srgbToLinear(c[0]);
      out[1] = srgbToLinear(c[1]);
      out[2] = srgbToLinear(c[2]);
      if (param.alpha) out[3] = c[3];
      return;
    }
    default:
      return;
  }
}

// src/define/resolve.ts
function lookup(ref, scene, registry2) {
  const own = ref[DEF];
  if (own) return own;
  return scene.plugins.find((d) => d.name === ref.name) ?? registry2.get(ref.name);
}
function resolveValues(schema, overrides, path, errors, warnings, fatal = errors) {
  const out = {};
  for (const key of Object.keys(schema)) {
    const param = schema[key];
    if (!param) continue;
    const d = coerce(param, param.default);
    if (!d.ok) {
      fatal.push({ path: `${path}.${key}`, message: `invalid default: ${d.reason}` });
      continue;
    }
    if (d.clamped)
      warnings.push({
        path: `${path}.${key}`,
        message: `default clamped to ${JSON.stringify(d.value)}`
      });
    out[key] = d.value;
    if (!overrides || !(key in overrides)) continue;
    const r = coerce(param, overrides[key]);
    if (!r.ok) errors.push({ path: `${path}.${key}`, message: r.reason });
    else {
      out[key] = r.value;
      if (r.clamped)
        warnings.push({ path: `${path}.${key}`, message: `value clamped to ${String(r.value)}` });
    }
  }
  for (const key of Object.keys(overrides ?? {})) {
    if (!(key in schema))
      errors.push({ path: `${path}.${key}`, message: `unknown param "${key}"` });
  }
  return out;
}
function resolveRef(ref, kind, path, scene, registry2, errors) {
  if (!ref || typeof ref !== "object" || typeof ref.name !== "string") {
    errors.push({ path, message: "expected a plugin reference" });
    return null;
  }
  const r = ref;
  const def = lookup(r, scene, registry2);
  if (!def) {
    errors.push({
      path,
      message: `unknown plugin "${r.name}": register it or add it to the scene's plugins`
    });
    return null;
  }
  const bad = checkName(def.name, def);
  if (bad) {
    errors.push({ path, message: bad });
    return null;
  }
  if (def.kind !== kind) {
    errors.push({ path, message: `${def.name} is a ${def.kind}, expected a ${kind}` });
    return null;
  }
  return def;
}

// src/compile/encode.ts
var ENCODE_GLSL = `vec3 pp_srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec4 pp_encode(vec4 c) {
  float a = clamp(c.a, 0.0, 1.0);
  vec3 inside = min(max(c.rgb, vec3(0.0)), vec3(a));
  vec3 light = max(c.rgb, vec3(0.0)) - inside; // exactly 0 when rgb <= alpha
  vec3 covered = a > 0.0 ? inside / a : vec3(0.0);
  return vec4(pp_srgb(covered) * a + pp_srgb(light), a);
}`;
function writeColor(linear, c) {
  return linear ? `outColor = ${c};` : `outColor = pp_encode(${c});`;
}
var PRESENT_VERTEX = `#version 300 es
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;
var PRESENT_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
out vec4 outColor;
${ENCODE_GLSL}
void main() {
  outColor = pp_encode(texelFetch(uScene, ivec2(gl_FragCoord.xy), 0));
}
`;
function presentPass() {
  const program = {
    id: hash(`${PRESENT_VERTEX}\0${PRESENT_FRAGMENT}`),
    lang: "glsl300es",
    vertex: PRESENT_VERTEX,
    fragment: PRESENT_FRAGMENT,
    sourceMap: []
  };
  const pass = {
    id: "present",
    kind: "present",
    program: program.id,
    primitive: "fullscreen",
    blend: "none",
    uniforms: [],
    builtins: [],
    phases: [],
    reads: ["screen"],
    writes: []
  };
  return { pass, program };
}

// src/compile/graph.ts
function orderPasses(passes, errors) {
  const n = passes.length;
  const writers = /* @__PURE__ */ new Map();
  passes.forEach((p2, i) => {
    for (const w of p2.writes) {
      if (w === "screen") continue;
      const list = writers.get(w);
      if (list) list.push(i);
      else writers.set(w, [i]);
    }
  });
  const edges = passes.map(() => []);
  const indegree = new Array(n).fill(0);
  const add = (from, to) => {
    const out = edges[from];
    if (from === to || out.includes(to)) return;
    out.push(to);
    indegree[to] = indegree[to] + 1;
  };
  passes.forEach((p2, i) => {
    for (const r of p2.reads) for (const w of writers.get(r) ?? []) add(w, i);
  });
  let last = -1;
  passes.forEach((p2, i) => {
    if (!p2.writes.includes("screen")) return;
    if (last >= 0) add(last, i);
    last = i;
  });
  const done = new Array(n).fill(false);
  const order = [];
  for (; ; ) {
    let next2 = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && indegree[i] === 0) {
        next2 = i;
        break;
      }
    }
    if (next2 < 0) break;
    done[next2] = true;
    order.push(passes[next2]);
    for (const to of edges[next2]) indegree[to] = indegree[to] - 1;
  }
  if (order.length < n) {
    const stuck = passes.filter((_, i) => !done[i]);
    for (const p2 of stuck)
      errors.push({
        path: p2.id,
        message: `passes ${stuck.map((s) => s.id).join(", ")} read each other's output in a cycle`
      });
  }
  return order;
}

// src/compile/tokenize.ts
var isIdStart = (c) => c >= "a" && c <= "z" || c >= "A" && c <= "Z" || c === "_";
var isId = (c) => isIdStart(c) || c >= "0" && c <= "9";
var isDigit = (c) => c >= "0" && c <= "9";
function tokenize(src) {
  const out = [];
  let i = 0;
  let line = 1;
  let lineStart = true;
  const push = (kind, value) => {
    out.push({ kind, value, line });
    for (const ch of value) if (ch === "\n") line++;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      push("nl", c);
      i++;
      lineStart = true;
      continue;
    }
    if (c === " " || c === "	" || c === "\r") {
      let j = i + 1;
      while (j < src.length && (src[j] === " " || src[j] === "	" || src[j] === "\r")) j++;
      push("ws", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "#" && lineStart) {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("pp", src.slice(i, j));
      i = j;
      continue;
    }
    lineStart = false;
    if (c === "/" && src[i + 1] === "/") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("comment", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      push("comment", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "$" && isIdStart(src[i + 1] ?? "")) {
      let j = i + 2;
      while (j < src.length && isId(src[j])) j++;
      push("ph", src.slice(i, j));
      i = j;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < src.length && isId(src[j])) j++;
      push("ident", src.slice(i, j));
      i = j;
      continue;
    }
    if (isDigit(c) || c === "." && isDigit(src[i + 1] ?? "")) {
      let j = i + 1;
      while (j < src.length && (isId(src[j]) || src[j] === ".")) j++;
      push("num", src.slice(i, j));
      i = j;
      continue;
    }
    push("punct", c);
    i++;
  }
  return out;
}

// src/compile/link.ts
var BANNED = /* @__PURE__ */ new Set(["uniform", "in", "out", "attribute", "varying", "layout", "buffer"]);
function ident(name) {
  const short = name.slice(name.indexOf("/") + 1);
  return short.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "x";
}
var next = (t, i) => {
  let j = i;
  while (j < t.length && (t[j]?.kind === "ws" || t[j]?.kind === "nl" || t[j]?.kind === "comment"))
    j++;
  return j;
};
var prev = (t, i) => {
  let j = i;
  while (j >= 0 && (t[j]?.kind === "ws" || t[j]?.kind === "nl" || t[j]?.kind === "comment")) j--;
  return j;
};
function topLevelNames(t) {
  const names = /* @__PURE__ */ new Set();
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const tok = t[i];
    if (tok.kind === "punct") {
      if (tok.value === "{" || tok.value === "(") depth++;
      else if (tok.value === "}" || tok.value === ")") depth--;
      continue;
    }
    if (depth !== 0 || tok.kind !== "ident") continue;
    const before = t[prev(t, i - 1)];
    const after = t[next(t, i + 1)];
    const declared = before?.kind === "ident" && before.value === "struct" || before?.kind === "ident" && after?.kind === "punct" && (after.value === "(" || after.value === "=" || after.value === ";" || after.value === "[");
    if (declared) names.add(tok.value);
  }
  return names;
}
function linkChunk(use, scope) {
  const { def, path } = use;
  const src = use.source ?? def.glsl ?? "";
  const t = tokenize(src);
  const errors = scope.errors;
  const err = (line, message) => errors.push({ path, message: `${def.name}, line ${line}: ${message}` });
  let depth = 0;
  for (const tok of t) {
    if (tok.kind === "punct") {
      if (tok.value === "{" || tok.value === "(") depth++;
      else if (tok.value === "}" || tok.value === ")") depth--;
    } else if (tok.kind === "ident" && depth === 0 && BANNED.has(tok.value)) {
      err(
        tok.line,
        `chunks can't declare "${tok.value}" at file scope; use params ($p.name) instead`
      );
    } else if (tok.kind === "pp" && /^#\s*(version|extension)\b/.test(tok.value)) {
      err(tok.line, `chunks can't contain ${tok.value.split(/\s+/)[0]}; the linker writes it`);
    }
  }
  const locals = topLevelNames(t);
  const params = def.params;
  const used = /* @__PURE__ */ new Set();
  const attribs = /* @__PURE__ */ new Set();
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const tok = t[i];
    switch (tok.kind) {
      case "comment":
        out += tok.value.replace(/[^\n]/g, "");
        continue;
      case "ident":
        out += locals.has(tok.value) ? `${use.fn}_${tok.value}` : tok.value;
        continue;
      case "ph":
        break;
      default:
        out += tok.value;
        continue;
    }
    const name = tok.value;
    const field = () => {
      const dot = t[i + 1];
      const id = t[i + 2];
      if (dot?.value !== "." || id?.kind !== "ident") return null;
      i += 2;
      return id.value;
    };
    const arg = () => {
      const open = next(t, i + 1);
      const id = next(t, open + 1);
      const close = next(t, id + 1);
      if (t[open]?.value !== "(" || t[id]?.kind !== "ident" || t[close]?.value !== ")") return null;
      i = close;
      return t[id].value;
    };
    if (name === "$fn") {
      out += use.fn;
    } else if (name === "$p") {
      const key = field();
      const param = key === null ? void 0 : params[key];
      if (key === null) err(tok.line, "$p must be followed by .name");
      else if (!param) err(tok.line, `unknown param "$p.${key}"`);
      else if (glslType(param) === null)
        err(tok.line, `$p.${key} is structural and has no GLSL value`);
      else used.add(key);
      out += key === null ? "0.0" : `${use.uniform}.${key}`;
    } else if (name === "$a") {
      const key = field();
      if (key === null) err(tok.line, "$a must be followed by .name");
      else if (!use.attribs)
        err(tok.line, `$a.${key}: attributes aren't available in ${def.kind} chunks`);
      else attribs.add(key);
      out += use.attribs && key !== null ? `a.${key}` : "0.0";
    } else if (name === "$c") {
      const key = field();
      const fn = key === null ? void 0 : use.children?.get(key);
      if (key === null) err(tok.line, "$c must be followed by a child name: $c.shapes(...)");
      else if (!fn) err(tok.line, `unknown child "$c.${key}"; declare it in children`);
      out += fn ?? "pp_missing";
    } else if (name === "$o") {
      const key = field();
      const expr = key === null ? void 0 : use.outputs?.get(key);
      if (key === null) err(tok.line, "$o must be followed by .name");
      else if (!expr) err(tok.line, `unknown output "$o.${key}"; declare it in outputs`);
      out += expr ?? "0.0";
    } else if (name === "$st") {
      const key = field();
      const expr = key === null ? void 0 : use.states?.get(key);
      if (key === null) err(tok.line, "$st must be followed by a child name: $st.scatter");
      else if (!expr) err(tok.line, `unknown state child "$st.${key}"; declare it in children`);
      else if (!use.attribs)
        err(tok.line, `$st.${key}: state isn't available in ${def.kind} chunks`);
      out += expr && use.attribs ? expr : "vec4(0.0)";
    } else if (name === "$s") {
      const key = field();
      const f = key === null ? null : field();
      const sig = key === null ? void 0 : use.signals?.get(key);
      const u = f === null ? void 0 : sig?.fields.get(f);
      if (key === null || f === null)
        err(tok.line, "$s must be followed by a child and a field: $s.trail.points");
      else if (!sig) err(tok.line, `unknown signal child "$s.${key}"; declare it in children`);
      else if (!u) err(tok.line, `signal "${sig.key}" has no field "${f}"`);
      if (u) scope.signals.set(u.uniform, u);
      out += u ? u.uniform : "0.0";
    } else if (name === "$time") {
      scope.builtins.add("uTime");
      out += "uTime";
    } else if (name === "$view") {
      scope.builtins.add("uView");
      out += "uView";
    } else if (name === "$phase") {
      const phase = arg();
      const own = phase === null ? void 0 : use.phases?.get(phase);
      if (phase === null) err(tok.line, "$phase needs a phase name: $phase(intro)");
      else if (own) {
        scope.builtins.add(own[0]);
        scope.phaseMap.set(own[0], own[1]);
      } else if (!scope.phases.has(phase))
        err(tok.line, `unknown phase "${phase}"; add it to the scene clock`);
      else {
        scope.builtins.add(`uPhase_${phase}`);
        scope.phaseMap.set(`uPhase_${phase}`, phase);
      }
      out += phase === null ? "0.0" : own?.[0] ?? `uPhase_${phase}`;
    } else if (name === "$helper") {
      const h = arg();
      const fn = h === null ? null : helperFor(def, h, path, scope);
      if (h === null) err(tok.line, "$helper needs a helper name: $helper(rotateY)");
      else if (fn === null) err(tok.line, `helper "${h}" isn't in this plugin's requires`);
      out += fn ?? "pp_missing";
    } else {
      err(tok.line, `unknown placeholder "${name}"`);
      out += name;
    }
  }
  const hooks = def.hooks;
  const cpu = !!hooks && ("frame" in hooks || "phases" in hooks || "sleepWhen" in hooks);
  for (const key of use.warnUnused === false || cpu ? [] : Object.keys(params)) {
    const param = params[key];
    if (param && !used.has(key) && glslType(param) !== null) {
      scope.warnings.push({
        path: `${path}.${key}`,
        message: `${def.name}: param "${key}" is never read in GLSL`
      });
    }
  }
  return { code: out, usedParams: [...used], usedAttribs: [...attribs] };
}
function helperFor(owner, name, path, scope) {
  for (const h of owner.requires ?? []) {
    const def = "definition" in h ? h.definition : h;
    if (def.name === name || def.name.slice(def.name.indexOf("/") + 1) === name) {
      return linkHelper(def, path, scope, /* @__PURE__ */ new Set());
    }
  }
  return null;
}
function linkHelper(def, path, scope, visiting) {
  const known = scope.helpers.get(def);
  if (known) return known;
  const fn = `h_${def.name.replace(/[^A-Za-z0-9]+/g, "_")}`;
  if (visiting.has(def)) {
    scope.errors.push({ path, message: `helper ${def.name} requires itself` });
    return fn;
  }
  visiting.add(def);
  for (const dep of def.requires ?? []) {
    linkHelper("definition" in dep ? dep.definition : dep, path, scope, visiting);
  }
  const linked = linkChunk({ def, path, fn, uniform: "pp_none" }, scope);
  scope.helpers.set(def, fn);
  scope.helperCode.push({ code: linked.code, path, plugin: def.name });
  return fn;
}
var SourceBuilder = class {
  text = "";
  line = 1;
  map = [];
  /** Append linker-written code. */
  add(code) {
    const s = code.endsWith("\n") ? code : `${code}
`;
    this.text += s;
    this.line += countLines(s);
  }
  /** Append a plugin's linked code, mapped to its scene path. */
  addMapped(code, path, plugin) {
    const start = this.line;
    this.add(code);
    this.map.push({ start, end: this.line - 1, path, plugin });
  }
  toString() {
    return this.text;
  }
};
function countLines(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}
function uniformStruct(id, schema, used, extra = []) {
  if (used.length === 0 && extra.length === 0) return "";
  const fields = [
    ...used.map((k) => `  ${glslType(schema[k])} ${k};`),
    ...extra.map(([type, name]) => `  ${type} ${name};`)
  ].join("\n");
  return `struct S_${id} {
${fields}
};
uniform S_${id} u_${id};
`;
}

// src/compile/particles.ts
var CALLS = {
  shape: { ret: "vec3", params: "float r, float t, vec2 uv", args: "r, t, uv" },
  morph: { ret: "vec3", params: "vec3 a, vec3 b, float k", args: "a, b, k" },
  operator: { ret: "vec3", params: "vec3 p, Attribs a, inout Extra x", args: "p, a, x" }
};
var FIELD_SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
var UNIFORM_NAME = /^[A-Za-z][A-Za-z0-9]*$/;
var NAME2 = /^[A-Za-z][A-Za-z0-9]*$/;
var GLSL_TYPE = ["float", "vec2", "vec3", "vec4"];
function newScope(clockPhases, warnings) {
  return {
    phases: clockPhases,
    builtins: /* @__PURE__ */ new Set(),
    phaseMap: /* @__PURE__ */ new Map(),
    helpers: /* @__PURE__ */ new Map(),
    helperCode: [],
    signals: /* @__PURE__ */ new Map(),
    errors: [],
    warnings
  };
}
function cloneScope(s) {
  return {
    phases: s.phases,
    builtins: new Set(s.builtins),
    phaseMap: new Map(s.phaseMap),
    helpers: new Map(s.helpers),
    helperCode: [...s.helperCode],
    signals: new Map(s.signals),
    errors: [],
    warnings: s.warnings
  };
}
function valuesFor(ctx, def, ref, path, fatal) {
  const cached = ctx.valuesByPath.get(path);
  if (cached) return cached;
  const merged = {};
  const given = ref.params ?? {};
  for (const key of Object.keys(given)) merged[key] = byTier(given[key], ctx.tier);
  if (ctx.values) {
    for (const key of Object.keys(def.params)) {
      const v = ctx.values.get(`${path}.${key}`);
      if (v !== void 0) merged[key] = v;
    }
  }
  const before = fatal.length;
  const values = resolveValues(def.params, merged, path, ctx.errors, ctx.warnings, fatal);
  if (fatal.length === before) ctx.valuesByPath.set(path, values);
  return values;
}
function compileSignals(ctx) {
  const all = ctx.scene.signals ?? {};
  for (const key of Object.keys(all)) {
    const path = `signals.${key}`;
    if (!NAME2.test(key)) {
      ctx.errors.push({
        path,
        message: "signal names must be letters and digits, starting with a letter"
      });
      continue;
    }
    const ref = all[key];
    const def = resolveRef(ref, "signal", path, ctx.scene, ctx.registry, ctx.errors);
    if (!def) continue;
    const fatal = [];
    const values = valuesFor(ctx, def, ref, path, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      continue;
    }
    let layout;
    try {
      layout = def.uniforms?.(values) ?? {};
    } catch (err) {
      ctx.errors.push({ path, message: `${def.name}: uniforms() threw: ${String(err)}` });
      continue;
    }
    const fields = /* @__PURE__ */ new Map();
    const data = {};
    for (const [field, spec] of Object.entries(layout)) {
      const type = typeof spec === "string" ? spec : spec?.type;
      const array = typeof spec === "string" ? 0 : spec?.array;
      if (!UNIFORM_NAME.test(field) || !(type in FIELD_SIZE) || !Number.isInteger(array) || array < 0) {
        ctx.errors.push({ path, message: `${def.name}: bad uniform field "${field}"` });
        continue;
      }
      const uniform = `uSig_${key}_${field}`;
      fields.set(field, { uniform, type, array });
      data[field] = new Float32Array(FIELD_SIZE[type] * Math.max(array, 1));
    }
    for (const k of Object.keys(def.params)) {
      const param = def.params[k];
      ctx.params.set(`${path}.${k}`, {
        param,
        value: values[k],
        bindings: [],
        target: values,
        key: k,
        ...param.structural ? { structural: true } : {}
      });
    }
    const defaults = { ...def.cpu ?? {} };
    ctx.signals.set(key, {
      key,
      path,
      def,
      hooks: def.hooks ?? {},
      values,
      fields,
      data,
      cpu: { ...defaults },
      defaults
    });
  }
}
function compileStates(ctx) {
  const all = ctx.scene.state ?? {};
  for (const name of Object.keys(all)) {
    const path = `state.${name}`;
    const ref = all[name];
    if (!NAME2.test(name)) {
      ctx.errors.push({
        path,
        message: "state names must be letters and digits, starting with a letter"
      });
    } else if (ref?.kind !== "simulate") {
      ctx.errors.push({ path, message: "expected a simulation attached with simulate(set, sim)" });
    } else if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {}))) {
      ctx.errors.push({
        path: `${path}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    } else ctx.states.set(name, ref.set);
  }
}
function compileSets(ctx) {
  const sets = /* @__PURE__ */ new Map();
  const frames = [];
  const phaseSources = [];
  const phases = {};
  const outputs = /* @__PURE__ */ new Map();
  const all = ctx.scene.particles ?? {};
  for (const name of Object.keys(all)) {
    const linked = compileSet(ctx, name, all[name], phaseSources, phases);
    if (!linked) continue;
    sets.set(name, linked);
    for (const op of linked.frames) {
      frames.push(op);
      for (const o of op.outputs) outputs.set(`${op.path}#${o.name}`, { op, name: o.name });
    }
  }
  return { sets, frames, phaseSources, phases, outputs };
}
function compileSet(ctx, name, set, phaseSources, phases) {
  const base = `particles.${name}`;
  if (set?.kind === "particles") set = { ...set, count: byTier(set.count, ctx.tier) };
  if (!NAME2.test(name)) {
    ctx.errors.push({
      path: base,
      message: "set names must be letters and digits, starting with a letter"
    });
    return null;
  }
  if (set?.kind !== "particles") {
    ctx.errors.push({ path: base, message: "expected a particle set made with particles()" });
    return null;
  }
  if (!Number.isInteger(set.count) || set.count < 1) {
    ctx.errors.push({
      path: `${base}.count`,
      message: `count must be a whole number \u2265 1, got ${String(set.count)}`
    });
    return null;
  }
  const ops = Array.isArray(set.position) ? set.position : [];
  if (ops.length === 0) {
    ctx.errors.push({ path: `${base}.position`, message: "the pipe needs at least one operator" });
    return null;
  }
  const expanded = expandEmitFrom(ctx, name, set, ops);
  if (!expanded) return null;
  const scope = newScope(ctx.clockPhases, ctx.warnings);
  const structs = [];
  const blocks = [];
  const uniforms = [];
  const pending = [];
  const setFrames = [];
  const declared = /* @__PURE__ */ new Map();
  const usedAttribs = [];
  const sims = [];
  let lastUse = null;
  const link = (ref, kind, path, id) => {
    const def = resolveRef(ref, kind, path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return null;
    const r = ref;
    const values = valuesFor(ctx, def, r, path, scope.errors);
    const children = /* @__PURE__ */ new Map();
    const states = /* @__PURE__ */ new Map();
    const signals = /* @__PURE__ */ new Map();
    const signalCpu = {};
    const counts = {};
    const specs = def.children ?? {};
    const given = r.children ?? {};
    for (const key of Object.keys(given)) {
      if (!(key in specs))
        scope.errors.push({ path: `${path}.${key}`, message: `${def.name} has no child "${key}"` });
    }
    for (const [cname, spec] of Object.entries(specs)) {
      const cpath = `${path}.${cname}`;
      if (spec.kind === "state" || spec.kind === "signal") {
        const cref2 = given[cname] ?? spec.default;
        if (spec.kind === "state") {
          const sname = cref2?.kind === "state" ? cref2.state : void 0;
          const owner = sname === void 0 ? void 0 : ctx.states.get(sname);
          if (sname === void 0)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs state(name) in "${cname}"`
            });
          else if (owner === void 0)
            scope.errors.push({
              path: cpath,
              message: `unknown state "${sname}"; add it to the scene's state`
            });
          else if (owner !== name)
            scope.errors.push({
              path: cpath,
              message: `state "${sname}" belongs to set "${owner}"; only programs of that set can read it`
            });
          else states.set(cname, `a.state_${sname}`);
        } else {
          const key = cref2?.kind === "signal" ? cref2.signal : void 0;
          const sig = key === void 0 ? void 0 : ctx.signals.get(key);
          if (key === void 0)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs signal(name) in "${cname}"`
            });
          else if (!sig)
            scope.errors.push({
              path: cpath,
              message: `unknown signal "${key}"; add it to the scene's signals`
            });
          else if (spec.type && sig.def.name !== spec.type)
            scope.errors.push({
              path: cpath,
              message: `signal "${key}" is ${sig.def.name}, expected ${spec.type}`
            });
          else {
            signals.set(cname, { key, fields: sig.fields });
            signalCpu[cname] = sig.cpu;
          }
        }
        continue;
      }
      const ckind = spec.kind;
      const call = CALLS[ckind];
      if (!call) {
        scope.errors.push({
          path: cpath,
          message: `children of kind ${spec.kind} can't be called from GLSL`
        });
        continue;
      }
      const cref = given[cname] ?? spec.default;
      if (spec.many) {
        const list = Array.isArray(cref) ? cref : [];
        if (list.length === 0) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs at least one ${spec.kind} in "${cname}"`
          });
          continue;
        }
        const fns = list.map((c, j) => link(c, ckind, `${cpath}.${j}`, `${id}_${cname}_${j}`));
        if (fns.some((f) => f === null)) continue;
        const dispatcher = `${id}_${cname}`;
        const last = fns.length - 1;
        const lines = fns.map(
          (f, j) => j === last ? `  return ${f}(${call.args});` : `  if (i == ${j}) return ${f}(${call.args});`
        );
        blocks.push({
          code: `${call.ret} ${dispatcher}(int i, ${call.params}) {
${lines.join("\n")}
}`,
          path: cpath,
          plugin: def.name
        });
        children.set(cname, dispatcher);
        counts[cname] = list.length;
      } else {
        if (!cref) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs a ${spec.kind} in "${cname}"`
          });
          continue;
        }
        const fn2 = link(cref, ckind, cpath, `${id}_${cname}`);
        if (fn2) children.set(cname, fn2);
      }
    }
    const outs = /* @__PURE__ */ new Map();
    const extra = [];
    const outList = [];
    for (const [oname, type] of Object.entries(def.outputs ?? {})) {
      const uniform = `u_${id}.o_${oname}`;
      outs.set(oname, uniform);
      extra.push([type, `o_${oname}`]);
      outList.push({ name: oname, uniform, int: type === "int" });
      uniforms.push({ name: uniform, type, path: `${path}#${oname}` });
    }
    const hooks = def.hooks;
    const own = /* @__PURE__ */ new Map();
    let hasPhases = false;
    if (kind === "operator" && typeof hooks?.phases === "function") {
      try {
        const declaredPhases = hooks.phases(values) ?? {};
        for (const [pname, opt] of Object.entries(declaredPhases)) {
          const clockName = `${name}.${pname}`;
          if (clockName in phases || ctx.clockPhases.has(clockName)) {
            scope.errors.push({ path, message: `phase "${clockName}" is declared twice` });
            continue;
          }
          phases[clockName] = { ...opt };
          own.set(pname, [`uPhase_${name}_${ident(pname)}`, clockName]);
        }
        phaseSources.push({ set: name, path, hook: hooks.phases, values });
        hasPhases = true;
      } catch (err) {
        scope.errors.push({ path, message: `${def.name}: hooks.phases threw: ${String(err)}` });
      }
    }
    const fn = `${id}_${ident(def.name)}`;
    const linked = linkChunk(
      {
        def,
        path,
        fn,
        uniform: `u_${id}`,
        attribs: kind === "operator" || kind === "simulation",
        children,
        outputs: outs,
        phases: own,
        states,
        signals
      },
      scope
    );
    lastUse = { values, signals: signalCpu };
    for (const a of linked.usedAttribs) usedAttribs.push({ name: a, path });
    for (const [aname, aref] of Object.entries(def.attributes ?? {})) {
      if (!declared.has(aname)) declared.set(aname, { ref: aref, path, by: def.name });
    }
    const struct = uniformStruct(id, def.params, linked.usedParams, extra);
    if (struct) structs.push(struct);
    blocks.push({ code: linked.code, path, plugin: def.name });
    const usedSet = new Set(linked.usedParams);
    for (const key of Object.keys(def.params)) {
      const param = def.params[key];
      const uniform = usedSet.has(key) ? `u_${id}.${key}` : null;
      if (uniform)
        uniforms.push({
          name: uniform,
          type: glslType(param),
          path: `${path}.${key}`
        });
      pending.push([
        `${path}.${key}`,
        {
          param,
          value: values[key],
          bindings: [],
          target: values,
          key,
          ...hasPhases ? { phases: true } : {}
        }
      ]);
    }
    if (kind === "operator" && typeof hooks?.frame === "function") {
      const out = {};
      for (const o of outList) out[o.name] = o.int ? 0 : -0;
      setFrames.push({
        path,
        hook: hooks.frame,
        ctx: { time: 0, elapsed: 0, view: ctx.view, values, children: counts, count: set.count },
        out,
        outputs: outList,
        passes: []
      });
    } else if (outList.length > 0) {
      ctx.warnings.push({ path, message: `${def.name} declares outputs but has no hooks.frame` });
    }
    return fn;
  };
  const world = [];
  const clip = [];
  for (const { op, path, id } of expanded.ops) {
    const fn = link(op, "operator", path, id);
    if (fn) (stageOf(ctx, op) === "clip" ? clip : world).push(fn);
  }
  for (const [sname, sref] of Object.entries(ctx.scene.state ?? {})) {
    if (ctx.states.get(sname) !== name) continue;
    const path = `state.${sname}`;
    lastUse = null;
    const fn = link(sref.sim, "simulation", path, `sim_${sname}`);
    const use = lastUse;
    const def = resolveRef(
      sref.sim,
      "simulation",
      path,
      ctx.scene,
      ctx.registry,
      []
    );
    if (fn && use && def)
      sims.push({ name: sname, fn, path, def, values: use.values, signals: use.signals });
  }
  const attrs = /* @__PURE__ */ new Map([
    ["uv", { ref: halton2(), path: `${base}.attributes.uv` }],
    ["jitter", { ref: random(), path: `${base}.attributes.jitter` }]
  ]);
  for (const [aname, aref] of Object.entries({ ...expanded.attributes, ...set.attributes }))
    attrs.set(aname, { ref: aref, path: `${base}.attributes.${aname}` });
  const attributes = [];
  const rejected = /* @__PURE__ */ new Set();
  for (const [aname, d] of declared) {
    if (set.attributes && aname in set.attributes || aname === "uv" || aname === "jitter")
      continue;
    if (!(DEF in d.ref) && Object.keys(d.ref.params ?? {}).length === 0) {
      if (attrs.has(aname)) continue;
      scope.errors.push({
        path: `${base}.attributes.${aname}`,
        message: `${d.by} reads "${aname}", a ${d.ref.name} the set must give as attributes.${aname}`
      });
      rejected.add(aname);
    } else attrs.set(aname, { ref: d.ref, path: `${base}.attributes.${aname}` });
  }
  for (const aname of [...attrs.keys()].sort()) {
    const { ref, path } = attrs.get(aname);
    if (!NAME2.test(aname) || aname === "index") {
      scope.errors.push({
        path,
        message: `attribute names must be letters and digits, and not "index"`
      });
      continue;
    }
    const def = resolveRef(ref, "attribute", path, ctx.scene, ctx.registry, scope.errors);
    if (!def) continue;
    if (!def.size || typeof def.generate !== "function") {
      scope.errors.push({ path, message: `${def.name} has no size or generate()` });
      continue;
    }
    const values = valuesFor(ctx, def, ref, path, scope.errors);
    const want = declared.get(aname)?.ref;
    const wantDef = want ? resolveRef(want, "attribute", path, ctx.scene, ctx.registry, []) : null;
    if (wantDef?.size && wantDef.size !== def.size) {
      scope.errors.push({
        path,
        message: `${declared.get(aname)?.path} reads "${aname}" with ${wantDef.size} components, the set gives ${def.size}`
      });
      rejected.add(aname);
      continue;
    }
    attributes.push({ name: aname, size: def.size, def, values });
    for (const key of Object.keys(def.params)) {
      pending.push([
        `${path}.${key}`,
        {
          param: def.params[key],
          value: values[key],
          bindings: [],
          target: values,
          key,
          structural: true
        }
      ]);
    }
  }
  const have = /* @__PURE__ */ new Set([
    "index",
    ...rejected,
    ...attributes.map((a) => a.name),
    ...sims.map((sm) => `state_${sm.name}`)
  ]);
  for (const u of usedAttribs) {
    if (!have.has(u.name))
      scope.errors.push({
        path: u.path,
        message: `reads attribute "${u.name}", which set "${name}" doesn't have`
      });
  }
  if (scope.errors.length > 0) {
    ctx.errors.push(...scope.errors);
    return null;
  }
  for (const [path, entry] of pending) if (!ctx.params.has(path)) ctx.params.set(path, entry);
  scope.builtins.add("uTime");
  const position = [
    `vec3 position_${name}(Attribs a, inout Extra x) {`,
    "  vec3 p = vec3(0.0);",
    ...world.map((fn) => `  p = ${fn}(p, a, x);`),
    "  return p;",
    "}",
    `vec3 screen_${name}(vec3 s, Attribs a, inout Extra x) {`,
    ...clip.map((fn) => `  s = ${fn}(s, a, x);`),
    "  return s;",
    "}"
  ].join("\n");
  return {
    name,
    count: set.count,
    attributes,
    scope,
    structs,
    blocks,
    position,
    sims,
    uniforms,
    bound: pending.filter(([, e]) => !e.structural).map(([p2]) => p2),
    frames: setFrames
  };
}
function expandEmitFrom(ctx, name, set, ops) {
  const base = `particles.${name}`;
  const isEmit = (op) => op?.name === EMIT_FROM;
  const own = ops.map((op, i) => ({ op, path: `${base}.position.${i}`, id: `op_${i}` }));
  const late = own.findIndex((o, i) => i > 0 && isEmit(o.op));
  if (late > 0) {
    ctx.errors.push({
      path: `${base}.position.${late}`,
      message: "emitFrom must be first in the pipe"
    });
    return null;
  }
  if (!isEmit(ops[0])) return { ops: own, attributes: {} };
  const from = ops[0].from;
  const path = `${base}.position.0`;
  const src = typeof from === "string" ? ctx.scene.particles?.[from] : void 0;
  let problem = null;
  if (from === name) problem = "a set can't emit from itself";
  else if (src?.kind !== "particles") problem = `unknown particle set "${String(from)}"`;
  else if (Array.isArray(src.position) && isEmit(src.position[0]))
    problem = `set "${from}" itself uses emitFrom; emit from the set it starts from`;
  if (problem || !src) {
    ctx.errors.push({ path, message: problem ?? "unknown particle set" });
    return null;
  }
  const copied = (Array.isArray(src.position) ? src.position : []).map((op, i) => ({ op, path: `particles.${from}.position.${i}`, id: `src_${i}` })).filter((o) => stageOf(ctx, o.op) === "world");
  return { ops: [...copied, ...own.slice(1)], attributes: src.attributes ?? {} };
}
function stageOf(ctx, op) {
  const def = resolveRef(op, "operator", "", ctx.scene, ctx.registry, []);
  return def?.stage === "clip" ? "clip" : "world";
}
function setBuffers(scene, set, out, gen) {
  const seed = scene.seed ?? 1;
  const states = set.sims.map((sm) => ({
    name: `state_${sm.name}`,
    buffer: "",
    size: 4,
    state: `state:${sm.name}`
  }));
  return [
    ...states,
    ...set.attributes.map((a) => {
      const id = `${set.name}.${a.name}`;
      const key = hash(
        `${a.def.name}\0${JSON.stringify(a.values)}\0${set.count}\0${seed}\0${id}`
      );
      if (!gen.has(id)) {
        out.push({ id, key, size: a.size, count: set.count });
        const generate = a.def.generate;
        gen.set(
          id,
          () => generate(set.count, mulberry32(seedFor(seed, set.name, a.name)), a.values)
        );
      }
      return { name: a.name, buffer: id, size: a.size };
    })
  ];
}
function header(scope) {
  const lines = ["#version 300 es", "precision highp float;", "precision highp int;"];
  for (const b of [...scope.builtins].sort())
    lines.push(`uniform ${b === "uView" ? "vec4" : "float"} ${b};`);
  for (const u of [...scope.signals.values()].sort((a, b) => a.uniform < b.uniform ? -1 : 1))
    lines.push(`uniform ${u.type} ${u.uniform}${u.array > 0 ? `[${u.array}]` : ""};`);
  return lines.join("\n");
}
function signalsOf(...scopes) {
  const all = /* @__PURE__ */ new Map();
  for (const s of scopes) for (const [k, v] of s.signals) all.set(k, v);
  return [...all.values()];
}
function stateReads(set) {
  return set.sims.map((sm) => `state:${sm.name}`);
}
function phasesOf(scope) {
  return [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name }));
}
function vertexBody(set, scope, src) {
  const attrs = [
    ...set.attributes.map((a) => ({ name: a.name, size: a.size })),
    ...set.sims.map((sm) => ({ name: `state_${sm.name}`, size: 4 }))
  ];
  if (attrs.length > 0)
    src.add(attrs.map((a) => `in ${GLSL_TYPE[a.size - 1]} a_${a.name};`).join("\n"));
  src.add(
    [
      "struct Attribs {",
      "  float index;",
      ...attrs.map((a) => `  ${GLSL_TYPE[a.size - 1]} ${a.name};`),
      "};",
      `Attribs readAttribs() { return Attribs(float(gl_VertexID)${attrs.map((a) => `, a_${a.name}`).join("")}); }`,
      EXTRA
    ].join("\n")
  );
  for (const s of set.structs) src.add(s);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const b of set.blocks) src.addMapped(b.code, b.path, b.plugin);
  src.add(set.position);
}
var EXTRA = "struct Extra { float intro; float highlight; float density; float life; vec3 normal; };";
function compileDraw(ctx, ref, id, sets, buffers, gen) {
  const set = typeof ref.set === "string" ? sets.get(ref.set) : void 0;
  if (!set) {
    if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    return null;
  }
  const lookPath = `${id}.look`;
  const errors = [];
  const def = resolveRef(ref.look, "look", lookPath, ctx.scene, ctx.registry, errors);
  if (!def) {
    ctx.errors.push(...errors);
    return null;
  }
  const values = valuesFor(ctx, def, ref.look, lookPath, errors);
  const fn = `look_${ident(def.name)}`;
  const vscope = cloneScope(set.scope);
  vscope.builtins.add("uView");
  const vlink = linkChunk(
    {
      def,
      path: lookPath,
      fn,
      uniform: "u_look",
      attribs: true,
      source: def.vertex ?? "",
      warnUnused: false
    },
    vscope
  );
  const fscope = newScope(ctx.clockPhases, ctx.warnings);
  const flink = linkChunk(
    { def, path: lookPath, fn, uniform: "u_look", source: def.fragment ?? "", warnUnused: false },
    fscope
  );
  errors.push(...vscope.errors, ...fscope.errors);
  const have = /* @__PURE__ */ new Set(["index", ...set.attributes.map((a) => a.name)]);
  for (const a of vlink.usedAttribs)
    if (!have.has(a))
      errors.push({
        path: lookPath,
        message: `reads attribute "${a}", which set "${set.name}" doesn't have`
      });
  if (errors.length > 0) {
    ctx.errors.push(...errors);
    return null;
  }
  const used = [.../* @__PURE__ */ new Set([...vlink.usedParams, ...flink.usedParams])];
  const usedSet = new Set(used);
  const struct = uniformStruct("look", def.params, used);
  const uniforms = [...set.uniforms];
  for (const key of Object.keys(def.params)) {
    const param = def.params[key];
    const path = `${lookPath}.${key}`;
    const uniform = usedSet.has(key) ? `u_look.${key}` : null;
    if (uniform) uniforms.push({ name: uniform, type: glslType(param), path });
    else if (glslType(param) !== null)
      ctx.warnings.push({ path, message: `${def.name}: param "${key}" is never read in GLSL` });
    ctx.params.set(path, {
      param,
      value: values[key],
      bindings: uniform ? [{ pass: id, uniform }] : [],
      target: values,
      key
    });
  }
  bindSet(ctx, set, id);
  const hasJitter = set.attributes.some((a) => a.name === "jitter");
  const densityPass = ctx.densities.get(set.name);
  const vs = new SourceBuilder();
  vs.add(header(vscope));
  if (densityPass) vs.add("uniform sampler2D uDensity;\nuniform float uDensityDecode;");
  vs.add("out float vDepth;\nout float vJitter;\nout vec4 vExtra;");
  vertexBody(set, vscope, vs);
  if (struct) vs.add(struct);
  vs.addMapped(vlink.code, lookPath, def.name);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 world = position_${set.name}(a, x);`,
      `  vec3 s = screen_${set.name}(world, a, x);`,
      "  vec4 clip = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);",
      densityPass ? "  x.density = texture(uDensity, clip.xy * 0.5 + 0.5).r * uDensityDecode;" : "  x.density = 0.0;",
      "  float depth = 0.5;",
      `  gl_PointSize = max(${fn}(world, a, x, depth), 0.0) * uView.w;`,
      "  gl_Position = clip;",
      "  vDepth = depth;",
      `  vJitter = ${hasJitter ? "a.jitter" : "0.0"};`,
      "  vExtra = vec4(x.intro, x.highlight, x.density, x.life);",
      "}"
    ].join("\n")
  );
  const fs = new SourceBuilder();
  fs.add(header(fscope));
  fs.add("in float vDepth;\nin float vJitter;\nin vec4 vExtra;\nout vec4 outColor;");
  fs.add(EXTRA);
  if (struct) fs.add(struct);
  for (const h of fscope.helperCode) fs.addMapped(h.code, h.path, h.plugin);
  fs.addMapped(flink.code, lookPath, def.name);
  fs.add(ENCODE_GLSL);
  fs.add(
    [
      "void main() {",
      "  vec2 coord = gl_PointCoord * 2.0 - 1.0;",
      `  vec4 c = ${fn}(vec2(coord.x, -coord.y), vDepth, vJitter, Extra(vExtra.x, vExtra.y, vExtra.z, vExtra.w, vec3(0.0)));`,
      `  ${writeColor(ctx.linear, "c")}`,
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = fs.toString();
  const program = {
    id: hash(`${vertex}\0${fragment}`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: fs.map,
    vertexSourceMap: vs.map
  };
  const pass = {
    id,
    kind: "draw",
    program: program.id,
    primitive: "points",
    blend: "premultiplied",
    uniforms,
    builtins: [.../* @__PURE__ */ new Set([...vscope.builtins, ...fscope.builtins])].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: [
      ...new Map([...phasesOf(vscope), ...phasesOf(fscope)].map((p2) => [p2.uniform, p2])).values()
    ],
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: densityPass ? [...stateReads(set), `density:${set.name}`] : stateReads(set),
    writes: ["screen"],
    ...densityPass ? { textures: [{ uniform: "uDensity", target: `density:${set.name}` }] } : {},
    signals: signalsOf(vscope, fscope)
  };
  return { pass, program };
}
function compileCapture(ctx, set, buffers, gen, stage = "world") {
  const id = stage === "world" ? `capture.${set.name}` : `capture.${set.name}.screen`;
  const scope = cloneScope(set.scope);
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add("out vec3 vCapture;");
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vCapture = position_${set.name}(a, x);`,
      stage === "screen" ? `  vCapture = screen_${set.name}(vCapture, a, x);` : "",
      "  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = "#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n";
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${fragment}\0capture`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ["vCapture"]
  };
  const pass = {
    id,
    kind: "capture",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [],
    signals: signalsOf(scope)
  };
  return { pass, program };
}
var FS_NONE = "#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n";
function compileSimulate(ctx, set, sim, buffers, gen) {
  const id = sim.path;
  const scope = cloneScope(set.scope);
  scope.builtins.add("uDt");
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add("out vec4 vNext;");
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 world = position_${set.name}(a, x);`,
      `  vNext = ${sim.fn}(a.state_${sim.name}, a, world.xy, uDt);`,
      "  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${FS_NONE}\0simulate`),
    lang: "glsl300es",
    vertex,
    fragment: FS_NONE,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ["vNext"]
  };
  const pass = {
    id,
    kind: "simulate",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [`state:${sim.name}`],
    state: `state:${sim.name}`,
    signals: signalsOf(scope)
  };
  const hooks = sim.def.hooks;
  const use = {
    name: sim.name,
    path: sim.path,
    pass: id,
    sleepWhen: typeof hooks?.sleepWhen === "function" ? hooks.sleepWhen : void 0,
    ctx: { elapsed: 0, values: sim.values, signals: sim.signals }
  };
  return { pass, program, sim: use };
}
function setStates(set) {
  return set.sims.map((sm) => ({
    id: `state:${sm.name}`,
    name: sm.name,
    set: set.name,
    count: set.count
  }));
}
function compileDensity(ctx, ref, id, sets, buffers, gen) {
  const set = typeof ref.set === "string" ? sets.get(ref.set) : void 0;
  if (!set) {
    if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    return null;
  }
  if (ctx.densities.get(set.name) !== id) {
    ctx.errors.push({ path: id, message: `set "${set.name}" already has a density pass` });
    return null;
  }
  const def = resolveRef(ref, "pass", id, ctx.scene, ctx.registry, ctx.errors);
  if (!def) return null;
  const fatal = [];
  const values = valuesFor(ctx, def, ref, id, fatal);
  if (fatal.length > 0) {
    ctx.errors.push(...fatal);
    return null;
  }
  for (const key of Object.keys(def.params)) {
    ctx.params.set(`${id}.${key}`, {
      param: def.params[key],
      value: values[key],
      bindings: key === "contribution" ? [{ pass: id, uniform: "uContribution" }] : [],
      target: values,
      key
    });
  }
  const scope = cloneScope(set.scope);
  scope.builtins.add("uView");
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 s = screen_${set.name}(position_${set.name}(a, x), a, x);`,
      "  gl_Position = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);",
      "  gl_PointSize = 1.0;",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = "#version 300 es\nprecision highp float;\nuniform float uContribution;\nuniform float uDensityEncode;\nout vec4 o;\nvoid main() { o = vec4(uContribution * uDensityEncode, 0.0, 0.0, 0.0); }\n";
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${fragment}`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map
  };
  const target = {
    id: `density:${set.name}`,
    // The same size on every tier: a smaller target piles the additive splats onto fewer
    // pixels and costs more GPU time, not less (M5 profile). Scenes can use tier() for it.
    size: Math.max(8, Math.round(values.size)),
    format: "density"
  };
  const pass = {
    id,
    kind: "density",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: [
      ...set.uniforms,
      { name: "uContribution", type: "float", path: `${id}.contribution` }
    ],
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [target.id],
    target: target.id,
    signals: signalsOf(scope)
  };
  return { pass, program, target };
}
function bindSet(ctx, set, pass) {
  const byPath = new Map(set.uniforms.map((u) => [u.path, u.name]));
  for (const path of set.bound) {
    const entry = ctx.params.get(path);
    const uniform = byPath.get(path);
    if (entry && uniform) entry.bindings.push({ pass, uniform });
  }
  for (const op of set.frames) op.passes.push(pass);
}

// src/compile/timeline.ts
var EASES2 = ["linear", "easeIn", "easeOut", "easeInOut"];
var KEYFRAMED = /* @__PURE__ */ new Set(["float", "int", "angle", "vec2", "vec3", "vec4", "color"]);
var SIZES = { vec2: 2, vec3: 3, vec4: 4, color: 4 };
function compileTimeline(timeline, params, errors) {
  const tracks = [];
  if (!timeline || typeof timeline !== "object") return tracks;
  for (const [path, keys] of Object.entries(timeline)) {
    const at = `timeline.${path}`;
    const fail = (message) => {
      errors.push({ path: at, message });
    };
    const entry = params.get(path);
    if (!entry) {
      fail(`unknown param path "${path}"`);
      continue;
    }
    const param = entry.param;
    if (entry.structural) {
      fail("a structural param rebuilds the scene and can\u2019t be keyframed");
      continue;
    }
    if (!KEYFRAMED.has(param.type)) {
      fail(`a ${param.type} param has no values between keys and can\u2019t be keyframed`);
      continue;
    }
    if (param.type === "color" && entry.target) {
      fail("a colour read by a raw pass or hook can\u2019t be keyframed (a string per frame)");
      continue;
    }
    if (!Array.isArray(keys) || keys.length === 0) {
      fail("expected an array of [time, value, ease?] keys");
      continue;
    }
    const n = keys.length;
    const times = new Float64Array(n);
    const data = new Float32Array(n * 4);
    const eases = new Uint8Array(n);
    const one = new Float32Array(4);
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const key = keys[i];
      const where = `${at}.${i}`;
      if (!Array.isArray(key) || key.length < 2 || key.length > 3) {
        errors.push({ path: where, message: "expected [time, value, ease?]" });
        ok = false;
        break;
      }
      const [t, value, ease] = key;
      if (typeof t !== "number" || !Number.isFinite(t) || i > 0 && t <= times[i - 1]) {
        errors.push({ path: `${where}.0`, message: "key times must be finite and increasing" });
        ok = false;
        break;
      }
      const e = ease === void 0 ? 0 : EASES2.indexOf(ease);
      if (e < 0) {
        errors.push({ path: `${where}.2`, message: `unknown ease ${JSON.stringify(ease)}` });
        ok = false;
        break;
      }
      const c = coerce(param, value);
      if (!c.ok) {
        errors.push({ path: `${where}.1`, message: c.reason });
        ok = false;
        break;
      }
      one.fill(0);
      if (param.type === "color" && !param.alpha) one[3] = 1;
      writeUniform2(param, c.value, one);
      times[i] = t;
      data.set(one, i * 4);
      eases[i] = e;
    }
    if (!ok) continue;
    const size = SIZES[param.type] ?? 1;
    const vec = entry.target && size > 1 ? Array.from(data.subarray(0, size)) : null;
    tracks.push({ path, entry, times, data, eases, size, out: new Float32Array(4), vec });
  }
  return tracks;
}
function sampleTrack(track, t) {
  const { times, data, out } = track;
  const n = times.length;
  let i = 0;
  while (i < n && times[i] <= t) i++;
  const a = i === 0 ? 0 : i - 1;
  const b = i === n ? n - 1 : i;
  let k = 0;
  if (a !== b) {
    const ta = times[a];
    const u = (t - ta) / (times[b] - ta);
    const e = track.eases[b];
    k = e === 0 ? u : e === 1 ? u * u : e === 2 ? u * (2 - u) : u < 0.5 ? 2 * u * u : -1 + (4 - 2 * u) * u;
  }
  for (let j = 0; j < 4; j++) {
    const x = data[a * 4 + j];
    out[j] = x + (data[b * 4 + j] - x) * k;
  }
  if (track.entry.param.type === "int") out[0] = Math.round(out[0]);
  return out;
}

// src/compile/compile.ts
var SCREEN_VERTEX = `#version 300 es
uniform vec4 uView;
out vec2 vPx;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vPx = c * 0.5 * uView.xy;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;
function compile(scene, registry2, options = {}) {
  const ctx = {
    scene,
    registry: registry2,
    values: options.values,
    errors: [],
    warnings: [],
    params: /* @__PURE__ */ new Map(),
    clockPhases: new Set(Object.keys(scene.clock?.phases ?? {})),
    view: options.view ?? { width: 0, height: 0, minSide: 0, dpr: 1 },
    signals: /* @__PURE__ */ new Map(),
    states: /* @__PURE__ */ new Map(),
    densities: /* @__PURE__ */ new Map(),
    tier: options.tier ?? "high",
    valuesByPath: /* @__PURE__ */ new Map(),
    linear: options.linear === true
  };
  const programs = /* @__PURE__ */ new Map();
  const passes = [];
  const buffers = [];
  const states = [];
  const targets = [];
  const sims = [];
  const gen = /* @__PURE__ */ new Map();
  const raw = /* @__PURE__ */ new Map();
  compileSignals(ctx);
  compileStates(ctx);
  (scene.passes ?? []).forEach((ref, i) => {
    const set = ref?.set;
    if (ref?.name === "std/density" && typeof set === "string" && !ctx.densities.has(set))
      ctx.densities.set(set, `passes.${i}`);
  });
  const sets = compileSets(ctx);
  for (const set of sets.sets.values()) {
    states.push(...setStates(set));
    for (const sim of set.sims) {
      const built = compileSimulate(ctx, set, sim, buffers, gen);
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      sims.push(built.sim);
    }
  }
  (scene.passes ?? []).forEach((ref, i) => {
    const id = `passes.${i}`;
    const def = resolveRef(ref, "pass", id, scene, registry2, ctx.errors);
    if (!def) return;
    if (def.name === "std/density") {
      const built = compileDensity(ctx, ref, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      targets.push(built.target);
      return;
    }
    if (def.name === "std/screen" || def.name === "std/draw") {
      const built = def.name === "std/screen" ? compileScreen(ctx, ref, id) : compileDraw(ctx, ref, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      return;
    }
    const hooks = def.hooks;
    if (typeof hooks?.execute !== "function") {
      ctx.errors.push({ path: id, message: `${def.name} has no hooks.execute` });
      return;
    }
    const fatal = [];
    const v = valuesFor(ctx, def, ref, id, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      return;
    }
    for (const key of Object.keys(v)) {
      ctx.params.set(`${id}.${key}`, {
        param: def.params[key],
        value: v[key],
        bindings: [],
        target: v,
        key
      });
    }
    raw.set(id, { path: id, hooks, params: v });
    passes.push({
      id,
      kind: "raw",
      blend: "none",
      uniforms: [],
      builtins: [],
      phases: [],
      reads: [],
      writes: ["screen"]
    });
  });
  if (options.capture) {
    for (const set of sets.sets.values()) {
      for (const stage of ["world", "screen"]) {
        const built = compileCapture(ctx, set, buffers, gen, stage);
        programs.set(built.program.id, built.program);
        passes.push(built.pass);
      }
    }
  }
  const ordered = orderPasses(passes, ctx.errors);
  if (ctx.linear && ordered.some((p2) => p2.writes.includes("screen"))) {
    const present = presentPass();
    programs.set(present.program.id, present.program);
    ordered.push(present.pass);
  }
  const used = new Set(ordered.map((p2) => p2.program));
  const progs = [...programs.values()].filter((p2) => used.has(p2.id));
  const irHash = hash(
    ordered.map((p2) => `${p2.id}:${p2.kind}:${p2.program ?? ""}`).join("|") + buffers.map((b) => b.key).join("|") + states.map((st) => `${st.id}:${st.count}`).join("|") + targets.map((t) => `${t.id}:${t.size}`).join("|")
  );
  const signalData = /* @__PURE__ */ new Map();
  for (const sig of ctx.signals.values())
    for (const [field, u] of sig.fields) signalData.set(u.uniform, sig.data[field]);
  return {
    ir: { hash: irHash, programs: progs, buffers, states, targets, passes: ordered },
    signals: [...ctx.signals.values()],
    signalData,
    sims,
    raw,
    params: ctx.params,
    tracks: compileTimeline(scene.timeline, ctx.params, ctx.errors),
    buffers: gen,
    frames: sets.frames,
    phases: sets.phases,
    phaseSources: sets.phaseSources,
    outputs: sets.outputs,
    errors: ctx.errors,
    warnings: ctx.warnings
  };
}
function compileScreen(ctx, ref, id) {
  const layers = Array.isArray(ref.layers) ? ref.layers : [];
  if (layers.length === 0) {
    ctx.warnings.push({ path: id, message: "screen pass has no layers" });
    return null;
  }
  const scope = newScope(ctx.clockPhases, ctx.warnings);
  scope.builtins.add("uView");
  const chunks = [];
  const uniforms = [];
  const pending = [];
  layers.forEach((layer, j) => {
    const path = `${id}.layers.${j}`;
    const def = resolveRef(layer, "layer", path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return;
    const instance = `layer_${j}`;
    const fn = `${instance}_${ident(def.name)}`;
    const v = valuesFor(ctx, def, layer, path, scope.errors);
    const linked = linkChunk({ def, path, fn, uniform: `u_${instance}` }, scope);
    const usedSet = new Set(linked.usedParams);
    for (const key of Object.keys(def.params)) {
      const param = def.params[key];
      const uniform = usedSet.has(key) ? `u_${instance}.${key}` : null;
      if (uniform)
        uniforms.push({
          name: uniform,
          type: glslType(param),
          path: `${path}.${key}`
        });
      pending.push([
        `${path}.${key}`,
        {
          param,
          value: v[key],
          bindings: uniform ? [{ pass: id, uniform }] : [],
          target: null,
          key
        }
      ]);
    }
    chunks.push({
      code: linked.code,
      path,
      plugin: def.name,
      fn,
      struct: uniformStruct(instance, def.params, linked.usedParams)
    });
  });
  if (scope.errors.length > 0) {
    ctx.errors.push(...scope.errors);
    return null;
  }
  for (const [path, entry] of pending) ctx.params.set(path, entry);
  const src = new SourceBuilder();
  src.add("#version 300 es\nprecision highp float;\nprecision highp int;");
  for (const b of [...scope.builtins].sort())
    src.add(`uniform ${b === "uView" ? "vec4" : "float"} ${b};`);
  src.add("in vec2 vPx;\nout vec4 outColor;");
  for (const c of chunks) if (c.struct) src.add(c.struct);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const c of chunks) src.addMapped(c.code, c.path, c.plugin);
  src.add(ENCODE_GLSL);
  const body = chunks.map((c) => `  c = ${c.fn}(vPx);
  acc = c + acc * (1.0 - c.a);`).join("\n");
  src.add(
    `void main() {
  vec4 acc = vec4(0.0);
  vec4 c;
${body}
  ${writeColor(ctx.linear, "acc")}
}`
  );
  const fragment = src.toString();
  const program = {
    id: hash(`${SCREEN_VERTEX}\0${fragment}`),
    lang: "glsl300es",
    vertex: SCREEN_VERTEX,
    fragment,
    sourceMap: src.map
  };
  const pass = {
    id,
    kind: "screen",
    program: program.id,
    primitive: "fullscreen",
    blend: "premultiplied",
    uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name })),
    reads: [],
    writes: ["screen"]
  };
  return { pass, program };
}

// src/runtime/emitter.ts
var Emitter = class {
  listeners = {};
  on(event, cb) {
    this.listeners[event] = [...this.listeners[event] ?? [], cb];
    return () => {
      const list = this.listeners[event];
      if (list) this.listeners[event] = list.filter((l) => l !== cb);
    };
  }
  emit(event, arg) {
    const list = this.listeners[event];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      try {
        list[i](arg);
      } catch (err) {
        if (event !== "error") {
          this.emit(
            "error",
            toPlayerError(`on.${String(event)}`, err)
          );
        }
      }
    }
  }
  clear() {
    this.listeners = {};
  }
};

// src/runtime/loop.ts
var FrameLoop = class {
  constructor(env, wants, advancing, maxDt, onFrame) {
    this.env = env;
    this.wants = wants;
    this.advancing = advancing;
    this.maxDt = maxDt;
    this.onFrame = onFrame;
    this.tick = this.tick.bind(this);
  }
  env;
  wants;
  advancing;
  maxDt;
  onFrame;
  id = 0;
  pending = false;
  resumed = true;
  last = 0;
  /** Whether a frame is currently requested. */
  get isPending() {
    return this.pending;
  }
  /** Request a frame if one is wanted and none is pending. */
  request() {
    if (this.pending || !this.wants()) return;
    this.pending = true;
    this.id = this.env.requestAnimationFrame(this.tick);
  }
  /** Cancel any pending frame. The next frame resets the timer. */
  cancel() {
    if (this.pending) this.env.cancelAnimationFrame(this.id);
    this.pending = false;
    this.resumed = true;
  }
  tick(now) {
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
    const dt = advancing ? Math.min(Math.max(0, (now - this.last) / 1e3), this.maxDt) : 0;
    this.last = now;
    if (!advancing) this.resumed = true;
    this.onFrame(dt, now);
    this.request();
  }
};

// src/runtime/params.ts
var ParamStore = class {
  constructor(host) {
    this.host = host;
  }
  host;
  subs = /* @__PURE__ */ new Map();
  warned = /* @__PURE__ */ new Set();
  /** Paths changed through `set`, so a tier change keeps them (quality-tiers spec). */
  touched = /* @__PURE__ */ new Set();
  /** Sets made before the scene first compiled; the compile takes them as values. */
  pending = /* @__PURE__ */ new Map();
  depth = 0;
  structural = false;
  get(path) {
    const v = this.host.entries()?.get(path)?.value;
    return Array.isArray(v) ? [...v] : v;
  }
  set(path, value) {
    const entries = this.host.entries();
    if (!entries) {
      this.pending.set(path, value);
      this.touched.add(path);
      return;
    }
    const entry = entries.get(path);
    if (!entry) {
      this.host.error(path, `unknown param path "${path}"`);
      return;
    }
    const r = coerce(entry.param, value);
    if (!r.ok) {
      this.host.error(path, r.reason);
      return;
    }
    if (r.clamped && !this.warned.has(path)) {
      this.warned.add(path);
      this.host.warn(path, `value clamped to ${JSON.stringify(r.value)}`);
    }
    if (same(entry.value, r.value)) return;
    entry.value = r.value;
    this.touched.add(path);
    if (entry.param.structural || entry.structural) {
      this.structural = true;
      if (this.depth === 0) this.flush();
    } else {
      this.host.apply(path, entry);
    }
    const subs = this.subs.get(path);
    if (subs) {
      for (const cb of [...subs]) {
        try {
          cb(this.get(path));
        } catch (err) {
          this.host.error(`params.subscribe.${path}`, "subscriber threw", err);
        }
      }
    }
  }
  batch(fn) {
    this.depth++;
    try {
      fn();
    } catch (err) {
      this.host.error("params.batch", "batch callback threw", err);
    } finally {
      this.depth--;
      if (this.depth === 0) this.flush();
    }
  }
  subscribe(path, cb) {
    let set = this.subs.get(path);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.subs.set(path, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }
  toJSON() {
    const params = {};
    for (const [path, v] of this.values()) params[path] = v;
    const scene = this.host.sceneName();
    return scene === void 0 ? { version: 1, params } : { version: 1, scene, params };
  }
  load(preset) {
    let p2 = preset;
    try {
      if (typeof preset === "string") p2 = JSON.parse(preset);
    } catch (err) {
      this.host.error("params.load", "invalid preset JSON", err);
      return;
    }
    const d = p2;
    if (!d || typeof d !== "object" || d.version !== 1 || !d.params || typeof d.params !== "object") {
      this.host.error("params.load", 'expected a preset: { "version": 1, "params": { ... } }');
      return;
    }
    const name = this.host.sceneName();
    if (d.scene !== void 0 && name !== void 0 && d.scene !== name)
      this.host.warn("params.load", `preset is for scene "${d.scene}", not "${name}"`);
    const entries = this.host.entries();
    const params = d.params;
    this.batch(() => {
      for (const path of Object.keys(params)) {
        if (entries && !entries.has(path))
          this.host.warn(path, `preset path "${path}" is not in this scene; skipped`);
        else this.set(path, params[path]);
      }
    });
  }
  /** Take the sets made before the first compile (the compile reports unknown paths). */
  takePending() {
    if (this.pending.size === 0) return null;
    const out = new Map(this.pending);
    this.pending.clear();
    return out;
  }
  /** Current values by path, carried over when the scene is recompiled. */
  values() {
    const out = /* @__PURE__ */ new Map();
    for (const [path, e] of this.host.entries() ?? []) out.set(path, e.value);
    return out;
  }
  /** Values of the params changed through `set` only; the rest take the scene's (tier) defaults. */
  changed() {
    const out = /* @__PURE__ */ new Map();
    const entries = this.host.entries();
    for (const path of this.touched) {
      const e = entries?.get(path);
      if (e) out.set(path, e.value);
    }
    return out;
  }
  /** Forget which params were set (a new scene). */
  forget() {
    this.touched.clear();
    this.pending.clear();
  }
  /** Forget subscribers (destroy). */
  clear() {
    this.subs.clear();
  }
  flush() {
    if (!this.structural) return;
    this.structural = false;
    this.host.restructure();
  }
};
function same(a, b) {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

// src/runtime/scheduler.ts
var channel = null;
var queue = [];
var browserEnv = {
  now: () => performance.now(),
  post(cb) {
    if (typeof MessageChannel !== "function") {
      setTimeout(cb, 0);
      return;
    }
    if (!channel) {
      channel = new MessageChannel();
      channel.port1.onmessage = () => queue.shift()?.();
    }
    queue.push(cb);
    channel.port2.postMessage(null);
  },
  later: (cb) => setTimeout(cb, 4)
};
function runTask(steps, env, budgetMs, done, onError) {
  let over = false;
  let running = false;
  const stop = () => {
    try {
      steps.return(void 0);
    } catch (err) {
      onError(err);
    }
  };
  const tick = () => {
    if (over) return;
    running = true;
    const start = env.now();
    try {
      for (; ; ) {
        const r = steps.next();
        if (over) {
          if (!r.done) stop();
          return;
        }
        if (r.done) {
          over = true;
          done(r.value);
          return;
        }
        if (r.value === "wait") {
          env.later(tick);
          return;
        }
        if (env.now() - start >= budgetMs) {
          env.post(tick);
          return;
        }
      }
    } catch (err) {
      over = true;
      onError(err);
    } finally {
      running = false;
    }
  };
  env.post(tick);
  return {
    cancel() {
      if (over) return;
      over = true;
      if (!running) stop();
    }
  };
}

// src/runtime/signals.ts
var SignalRunner = class {
  constructor(canvas, view, onError) {
    this.onError = onError;
    this.ctx = { dt: 0, elapsed: 0, view, values: {}, canvas };
  }
  onError;
  uses = [];
  attached = [];
  ctx;
  /** Detach the current signals, then attach `uses` that are enabled under `env`. */
  set(uses, env) {
    this.detach();
    this.uses = uses;
    for (const use of uses) {
      let enabled = true;
      try {
        enabled = use.hooks.enabled ? use.hooks.enabled(env) !== false : true;
        if (!enabled) continue;
        this.ctx.values = use.values;
        const state2 = use.hooks.attach ? use.hooks.attach(this.ctx) : void 0;
        this.attached.push({ use, state: state2 });
      } catch (err) {
        this.onError(use.path, err);
      }
    }
  }
  /** Re-evaluate `enabled` and start every signal from rest (reduced motion changed). */
  reset(env) {
    this.set(this.uses, env);
  }
  /** Run every attached signal's `update`. A signal that throws is detached and reported. */
  update(dt, elapsed) {
    const ctx = this.ctx;
    ctx.dt = dt;
    ctx.elapsed = elapsed;
    for (let i = 0; i < this.attached.length; i++) {
      const a = this.attached[i];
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
  detach() {
    for (const a of this.attached.splice(0)) this.release(a);
    for (const use of this.uses) {
      for (const k of Object.keys(use.data)) use.data[k]?.fill(0);
      Object.assign(use.cpu, use.defaults);
    }
  }
  release(a) {
    try {
      a.use.hooks.detach?.(a.state);
    } catch (err) {
      this.onError(a.use.path, err);
    }
    for (const k of Object.keys(a.use.data)) a.use.data[k]?.fill(0);
    Object.assign(a.use.cpu, a.use.defaults);
  }
};

// src/runtime/tier.ts
var ORDER = ["low", "medium", "high"];
function stepDown(t) {
  const i = ORDER.indexOf(t);
  return i > 0 ? ORDER[i - 1] : null;
}
function probeTier(input) {
  let t = "high";
  if (input.cores !== void 0 && input.cores <= 4 || input.memory !== void 0 && input.memory <= 4 || input.smallTouch === true) {
    t = "medium";
  }
  if (input.maxTextureSize < 2048 || input.saveData === true) t = "low";
  return t;
}
function browserProbe(maxTextureSize) {
  const nav = navigator;
  const mq = (q) => typeof matchMedia === "function" && matchMedia(q).matches;
  return {
    maxTextureSize,
    cores: nav.hardwareConcurrency || void 0,
    memory: nav.deviceMemory,
    smallTouch: mq("(pointer: coarse)") && Math.min(screen.width, screen.height) < 500,
    saveData: nav.connection?.saveData === true || mq("(prefers-reduced-data: reduce)")
  };
}
var TIER_SETTINGS = {
  high: { dprCap: Number.POSITIVE_INFINITY, startupMs: 8, backgroundMs: 4 },
  medium: { dprCap: 1.5, startupMs: 6, backgroundMs: 3 },
  low: { dprCap: 1, startupMs: 4, backgroundMs: 2 }
};

// src/runtime/player.ts
async function encodePng(px, w, h) {
  const img = new ImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const from = (h - 1 - y) * w * 4;
    const to = y * w * 4;
    for (let i = 0; i < w * 4; i += 4) {
      const a = px[from + i + 3];
      const k = a > 0 ? 255 / a : 0;
      d[to + i] = px[from + i] * k;
      d[to + i + 1] = px[from + i + 1] * k;
      d[to + i + 2] = px[from + i + 2] * k;
      d[to + i + 3] = a;
    }
  }
  if (typeof OffscreenCanvas !== "undefined") {
    const c2 = new OffscreenCanvas(w, h);
    c2.getContext("2d").putImageData(img, 0, 0);
    return c2.convertToBlob({ type: "image/png" });
  }
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  c.getContext("2d").putImageData(img, 0, 0);
  return new Promise(
    (resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error("PNG encoding failed")), "image/png")
  );
}
var NO_TIMES2 = /* @__PURE__ */ new Map();
var DEFAULT_REVEAL = { duration: 2.1 };
var DEFAULT_DPR = [1, 2];
var DEFAULT_MAX_DT = 1 / 30;
var ADAPTIVE = { minFps: 50, window: 2, warmup: 2 };
var STALL_MS = 250;
function timelineTime() {
  const t = document.timeline?.currentTime;
  return typeof t === "number" ? t : performance.now();
}
function createPlayer(canvas, scene, options = {}) {
  return new PlayerImpl(canvas, scene, options ?? {});
}
var PlayerImpl = class {
  constructor(canvas, scene, options) {
    this.canvas = canvas;
    this.options = options;
    this.scene = scene;
    this.clock = new Clock(scene?.clock);
    this.container = canvas?.parentElement ?? canvas;
    this.backend = options.backend ?? new WebGL2Backend();
    const a = options.adaptive ?? options.tier === void 0;
    this.adaptive = a === false ? null : { ...ADAPTIVE, ...a === true ? {} : a };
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
      phases: this.clock.phases
    };
    this.loop = new FrameLoop(
      {
        requestAnimationFrame: (cb) => requestAnimationFrame(cb),
        cancelAnimationFrame: (id) => cancelAnimationFrame(id)
      },
      () => this.wantsFrame(),
      () => this.state === "running" && !this.reduced,
      options.maxDt ?? DEFAULT_MAX_DT,
      (dt, now) => this.renderFrame(dt, now)
    );
    this.store = new ParamStore({
      entries: () => this.nextScene ? null : this.compiled?.params ?? null,
      apply: (_path, entry) => this.applyParam(entry),
      restructure: () => this.restructure(),
      warn: (path, message) => this.emitter.emit("warn", new PlayerError(path, message)),
      error: (path, message, cause) => this.emitter.emit("error", new PlayerError(path, message, cause)),
      sceneName: () => this.scene.name
    });
    this.params = this.store;
    this.signals = new SignalRunner(
      canvas,
      this.view,
      (path, err) => this.emitter.emit("error", toPlayerError(path, err))
    );
    queueMicrotask(() => this.start());
  }
  canvas;
  options;
  state = "idle";
  tier = "none";
  clock;
  params;
  emitter = new Emitter();
  backend;
  loop;
  frame;
  cleanups = [];
  container;
  scene;
  readyFired = false;
  dirty = true;
  inView = true;
  reduced = false;
  /** The backend renders to half-float targets: high and medium present in linear (ADR-0007). */
  linearTargets = false;
  stateBeforeLoss = "running";
  runStart = 0;
  reveal = null;
  revealStart = 0;
  overlay = null;
  posterImg = null;
  posterUrl = null;
  dprQuery = null;
  compiled = null;
  task = null;
  /** Bumped by every compile, so a compile superseded by a listener's setScene is dropped. */
  prepareToken = 0;
  /** Resolves the promise of the background swap in flight (FR-062). */
  settleSwap = null;
  /** A `setScene` is being prepared: params queue for the new scene until it swaps in. */
  nextScene = null;
  scratch = new Float32Array(4);
  store;
  /** Viewport values operator frame hooks read; updated in place on resize. */
  view = { width: 0, height: 0, minSide: 0, dpr: 1 };
  /** Frame hooks that threw: skipped until the scene is recompiled. */
  brokenHooks = /* @__PURE__ */ new Set();
  /** Simulations that stepped on the last frame. */
  awake = {};
  debug = {
    inspect: () => this.inspect(),
    timePasses: (on) => this.timePasses(on),
    passTimes: () => this.passTimes()
  };
  signals;
  finePointer = false;
  /** Adaptive downgrade (ADR-0015): settings, or null when off. */
  adaptive;
  perfStart = 0;
  perfLast = 0;
  perfSum = 0;
  perfFrames = 0;
  warmUntil = 0;
  // ---- public API ---------------------------------------------------------------
  on(event, cb) {
    return this.emitter.on(event, cb);
  }
  play() {
    if (this.state !== "paused") return;
    this.state = "running";
    this.resetPerf();
    this.update();
  }
  pause() {
    if (this.state !== "running") return;
    this.state = "paused";
    for (const k of Object.keys(this.awake)) this.awake[k] = false;
    this.update();
  }
  seek(t) {
    if (this.state === "destroyed" || this.state === "fallback") return;
    if (!Number.isFinite(t)) {
      this.fail("seek", new Error(`seek time must be a finite number, got ${t}`), false);
      return;
    }
    this.clock.seek(t);
    this.backend.clearStates?.();
    this.markDirty();
  }
  async poster(t, size = {}) {
    const live = this.state === "running" || this.state === "paused";
    if (!this.compiled || !live || !this.backend.poster) return null;
    const time = t ?? this.clock.elapsed;
    const f = this.frame;
    const v = this.view;
    const width = size.width ?? f.width;
    const height = size.height ?? f.height;
    const dpr = size.dpr ?? f.dpr;
    const sizes = [width, height, dpr].every((n) => Number.isFinite(n) && n > 0);
    if (!(Number.isFinite(time) && time >= 0) || !sizes) {
      this.fail("poster", new Error("poster time and size must be positive finite numbers"), false);
      return null;
    }
    const saved = { w: f.width, h: f.height, dpr: f.dpr, bw: f.bufferWidth, bh: f.bufferHeight };
    const elapsed = this.clock.elapsed;
    let pixels = null;
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    try {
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
      this.fail("poster", err, false);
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
      if (this.state !== "destroyed")
        this.fail("poster", new Error("could not render the poster"), false);
      return null;
    }
    try {
      return await encodePng(pixels, bw, bh);
    } catch (err) {
      this.fail("poster", err, false);
      return null;
    }
  }
  capture(set, stage = "world") {
    if (!this.compiled || this.state === "destroyed" || this.state === "fallback") return null;
    const id = stage === "screen" ? `capture.${set}.screen` : `capture.${set}`;
    try {
      this.syncFrame(0);
      return this.backend.capture?.(id, this.frame) ?? null;
    } catch (err) {
      this.fail(id, err, false);
      return null;
    }
  }
  readState(name) {
    if (!this.compiled || this.state === "destroyed" || this.state === "fallback") return null;
    try {
      return this.backend.readState?.(name) ?? null;
    } catch (err) {
      this.fail(`state.${name}`, err, false);
      return null;
    }
  }
  inspect() {
    const c = this.compiled;
    if (!c || this.state === "destroyed") return null;
    const params = [];
    for (const [path, e] of c.params)
      params.push({ path, param: e.param, value: e.value, structural: e.structural === true });
    return { ir: c.ir, params, tier: this.tier };
  }
  timePasses(on) {
    if (this.state === "destroyed") return false;
    try {
      return this.backend.setTiming?.(on) ?? false;
    } catch (err) {
      this.fail("debug.timePasses", err, false);
      return false;
    }
  }
  passTimes() {
    return this.backend.timings?.() ?? NO_TIMES2;
  }
  async setScene(scene) {
    if (this.state === "destroyed" || this.state === "fallback" || this.state === "idle") return;
    try {
      if (scene?.kind !== "scene") {
        throw new PlayerError("scene", "setScene needs a scene made with defineScene");
      }
      if (this.state === "preparing") {
        this.useScene(scene);
        this.task?.cancel();
        this.beginPrepare();
        return;
      }
      this.nextScene = scene;
      this.store.forget();
      await this.background(
        () => this.compileScene(void 0, scene),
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
        "setScene"
      );
      if (this.nextScene === scene) this.nextScene = null;
    } catch (err) {
      if (this.nextScene === scene) this.nextScene = null;
      this.fail("setScene", err, false);
    }
  }
  // Make `scene` current with a fresh clock; `forget` drops params set for the old scene.
  useScene(scene, forget = true) {
    this.scene = scene;
    if (forget) this.store.forget();
    this.clock = new Clock(scene.clock);
    this.frame.phases = this.clock.phases;
  }
  destroy() {
    if (this.state === "destroyed") return;
    this.state = "destroyed";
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
      }
    }
    this.reveal?.cancel();
    this.reveal = null;
    try {
      this.backend.dispose();
    } catch {
    }
    this.overlay?.remove();
    this.overlay = null;
    this.posterImg?.remove();
    this.posterImg = null;
    if (this.posterUrl) URL.revokeObjectURL(this.posterUrl);
    this.emitter.clear();
  }
  // ---- start-up -----------------------------------------------------------------
  start() {
    if (this.state !== "idle") return;
    try {
      if (!(this.canvas instanceof HTMLCanvasElement)) {
        throw new PlayerError("canvas", "createPlayer needs an HTMLCanvasElement");
      }
      if (this.scene?.kind !== "scene") {
        throw new PlayerError("scene", "createPlayer needs a scene made with defineScene");
      }
      this.state = "preparing";
      this.canvas.setAttribute("aria-hidden", "true");
      this.canvas.tabIndex = -1;
      this.canvas.style.opacity = "0";
      const caps = this.backend.init(this.canvas);
      if (!caps) {
        this.fallback();
        return;
      }
      this.linearTargets = caps.linearTargets === true;
      this.tier = this.options.tier ?? probeTier(browserProbe(caps.maxTextureSize));
      this.emitter.emit("tier", this.tier);
      if (this.state !== "preparing") return;
      this.listen();
      this.measure();
      this.beginPrepare();
    } catch (err) {
      this.fail("startup", err, true);
    }
  }
  // Compile, then prepare in budgeted steps (scheduler spec). Never waits on rAF, so a
  // player mounted in a hidden tab still reaches `ready`.
  beginPrepare(values) {
    const token = ++this.prepareToken;
    const compiled = this.compileScene(values);
    if (this.state !== "preparing" || token !== this.prepareToken) return;
    this.adopt(compiled);
    this.task = runTask(
      this.backend.prepare(compiled.ir, compiled.raw, this.prepareOptions(compiled)),
      browserEnv,
      TIER_SETTINGS[this.tier === "none" ? "high" : this.tier].startupMs,
      (prepared) => this.finishStart(prepared),
      (err) => this.fail("startup", err, true)
    );
  }
  finishStart(prepared) {
    this.task = null;
    const lost = this.state === "lost";
    if (this.state !== "preparing" && !lost) return;
    try {
      if (prepared.active === 0 && this.scene.passes.length > 0) {
        this.fallback();
        return;
      }
      if (this.reduced) this.freezeAtPhaseEnd();
      this.runStart = performance.now();
      this.resetPerf();
      const next2 = this.options.autoplay === false ? "paused" : "running";
      if (lost) this.stateBeforeLoss = next2;
      else this.state = next2;
      this.startReveal();
      this.fireReady();
      this.markDirty();
    } catch (err) {
      this.fail("startup", err, true);
    }
  }
  compileScene(given, scene = this.scene) {
    const pending = this.store.takePending();
    const values = pending ? new Map([...given ?? [], ...pending]) : given;
    const r = compile(scene, registry, {
      ...values ? { values } : {},
      capture: this.options.capture === true,
      view: this.view,
      tier: this.tier === "none" ? "high" : this.tier,
      linear: this.linearTargets && (this.tier === "high" || this.tier === "medium")
    });
    for (const e of r.errors) this.emitter.emit("error", new PlayerError(e.path, e.message));
    for (const w of r.warnings) this.emitter.emit("warn", new PlayerError(w.path, w.message));
    for (const path of pending?.keys() ?? [])
      if (!r.params.has(path))
        this.emitter.emit("error", new PlayerError(path, `unknown param path "${path}"`));
    return r;
  }
  prepareOptions(compiled) {
    return {
      onError: (path, err) => this.emitter.emit("error", toPlayerError(path, err)),
      uniform: (path, out) => {
        const e = compiled.params.get(path);
        if (e) writeUniform2(e.param, e.value, out);
        const o = compiled.outputs.get(path);
        if (o) out[0] = o.op.out[o.name] ?? 0;
      },
      buffer: (id) => compiled.buffers.get(id)?.() ?? new Float32Array(0),
      signal: (name) => compiled.signalData.get(name),
      sync: () => document.visibilityState === "hidden",
      offscreen: () => this.state !== "preparing"
    };
  }
  // Compile in the first step, prepare in budgeted background steps while the current
  // scene keeps drawing, then swap (scheduler spec, FR-062, NFR-004). Starting another
  // swap cancels this one (last write wins); the promise settles either way.
  background(make2, swap, path) {
    this.task?.cancel();
    this.settleSwap?.();
    let compiled = null;
    const self = this;
    function* steps() {
      compiled = make2();
      yield;
      return yield* self.backend.prepare(compiled.ir, compiled.raw, self.prepareOptions(compiled));
    }
    return new Promise((resolve) => {
      const settle = () => {
        this.task = null;
        if (this.settleSwap === settle) this.settleSwap = null;
        resolve();
      };
      this.settleSwap = settle;
      this.task = runTask(
        steps(),
        browserEnv,
        TIER_SETTINGS[this.tier === "none" ? "high" : this.tier].backgroundMs,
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
        }
      );
    });
  }
  // Values set while a recompile was being prepared changed the old entries: carry them over.
  carry(compiled, before) {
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
  adopt(compiled) {
    this.compiled = compiled;
    this.brokenHooks.clear();
    this.clock.setPhases(compiled.phases);
    this.frame.phases = this.clock.phases;
    for (const k of Object.keys(this.awake)) delete this.awake[k];
    for (const sim of compiled.sims) this.awake[sim.name] = false;
    this.signals.set(compiled.signals, this.env());
    this.emitter.emit("scene");
  }
  env() {
    return { finePointer: this.finePointer, reducedMotion: this.reduced };
  }
  // Signals or motion settings changed: signals restart from rest, simulations clear.
  resetMotion() {
    this.signals.reset(this.env());
    this.backend.clearStates?.();
  }
  // Each simulation steps only while time advances and its sleepWhen hook says it's awake.
  runSims(dt) {
    const sims = this.compiled?.sims;
    if (!sims) return;
    for (let i = 0; i < sims.length; i++) {
      const sim = sims[i];
      let run = dt > 0;
      if (run && sim.sleepWhen && !this.brokenHooks.has(sim)) {
        sim.ctx.elapsed = this.frame.elapsed;
        try {
          run = !sim.sleepWhen(sim.ctx);
        } catch (err) {
          this.brokenHooks.add(sim);
          this.emitter.emit("error", toPlayerError(sim.path, err));
        }
      }
      if (this.awake[sim.name] !== run) this.awake[sim.name] = run;
      this.backend.setActive?.(sim.pass, run);
    }
  }
  applyParam(entry) {
    if (entry.target) entry.target[entry.key] = entry.value;
    if (entry.bindings.length > 0) {
      this.scratch.fill(0);
      writeUniform2(entry.param, entry.value, this.scratch);
      for (const b of entry.bindings) this.backend.setUniform(b.pass, b.uniform, this.scratch);
    }
    if (entry.phases) this.updatePhases();
    this.markDirty();
  }
  // An operator phase param changed (intro delay or duration): update the clock, no recompile.
  updatePhases() {
    const compiled = this.compiled;
    if (!compiled) return;
    const phases = {};
    for (const src of compiled.phaseSources) {
      try {
        for (const [name, opt] of Object.entries(src.hook(src.values) ?? {}))
          phases[`${src.set}.${name}`] = { ...opt };
      } catch (err) {
        this.emitter.emit("error", toPlayerError(src.path, err));
      }
    }
    this.clock.setPhases(phases);
    this.frame.phases = this.clock.phases;
    if (this.reduced) this.freezeAtPhaseEnd();
  }
  // Operator frame hooks (ADR-0021): pure, allocation-free, run before every draw.
  // Keyframes (ADR-0035): mix each track at scene time straight into its param's uniforms,
  // and in place for raw passes and hooks. No params.set, no allocation.
  runTracks(t) {
    const tracks = this.compiled?.tracks;
    if (!tracks) return;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      const out = sampleTrack(track, t);
      const e = track.entry;
      for (let j = 0; j < e.bindings.length; j++) {
        const b = e.bindings[j];
        this.backend.setUniform(b.pass, b.uniform, out);
      }
      if (!e.target) continue;
      if (track.vec) {
        for (let j = 0; j < track.size; j++) track.vec[j] = out[j];
        e.target[e.key] = track.vec;
      } else {
        e.target[e.key] = e.param.type === "angle" ? out[0] * 180 / Math.PI : out[0];
      }
    }
  }
  runFrameHooks() {
    const frames = this.compiled?.frames;
    if (!frames) return;
    const f = this.frame;
    const s = this.scratch;
    for (let i = 0; i < frames.length; i++) {
      const op = frames[i];
      if (this.brokenHooks.has(op)) continue;
      op.ctx.time = f.time;
      op.ctx.elapsed = f.elapsed;
      try {
        op.hook(op.ctx, op.out);
      } catch (err) {
        this.brokenHooks.add(op);
        this.emitter.emit("error", toPlayerError(op.path, err));
        continue;
      }
      for (let j = 0; j < op.outputs.length; j++) {
        const o = op.outputs[j];
        const v = op.out[o.name] ?? 0;
        s[0] = o.int ? Math.round(v) : v;
        for (let k = 0; k < op.passes.length; k++)
          this.backend.setUniform(op.passes[k], o.uniform, s);
      }
    }
  }
  restructure() {
    if (this.state === "destroyed" || this.state === "fallback") return;
    try {
      const values = this.store.values();
      if (this.state === "preparing") {
        this.task?.cancel();
        this.beginPrepare(values);
        return;
      }
      void this.background(
        () => this.compileScene(values),
        (compiled) => this.carry(compiled, values),
        "params"
      );
    } catch (err) {
      this.fail("params", err, false);
    }
  }
  fallback() {
    this.state = "fallback";
    this.tier = "none";
    this.backend.dispose();
    this.emitter.emit("tier", "none");
    if (this.state !== "fallback") return;
    this.showPoster();
    this.fireReady();
  }
  fail(path, err, fatal) {
    this.emitter.emit("error", toPlayerError(path, err));
    if (fatal && this.state !== "destroyed" && this.state !== "fallback") {
      this.loop.cancel();
      this.fallback();
    }
  }
  fireReady() {
    if (this.readyFired || this.state === "destroyed") return;
    this.readyFired = true;
    this.emitter.emit("ready", this.revealStart || timelineTime());
  }
  startReveal() {
    const reveal = this.options.reveal ?? DEFAULT_REVEAL;
    this.canvas.style.opacity = "1";
    this.revealStart = timelineTime();
    if (reveal === false || typeof this.canvas.animate !== "function") return;
    const anim = this.canvas.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reveal.duration * 1e3,
      easing: reveal.easing ?? "ease",
      fill: "backwards"
    });
    anim.startTime = this.revealStart;
    this.reveal = anim;
    anim.finished.then(
      () => {
        if (this.reveal === anim) this.reveal = null;
      },
      () => {
      }
    );
  }
  showPoster() {
    const poster = this.options.poster;
    if (!poster || !this.canvas?.parentElement) return;
    const img = document.createElement("img");
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    this.placeOver(img);
    this.posterImg = img;
    const reveal = this.options.reveal ?? DEFAULT_REVEAL;
    const show = (src) => {
      if (this.state === "destroyed") return;
      img.src = src;
      this.canvas.after(img);
      if (reveal !== false && typeof img.animate === "function") {
        img.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: reveal.duration * 1e3,
          fill: "backwards"
        });
      }
    };
    if (typeof poster === "string") {
      show(poster);
    } else {
      poster().then(
        (blob) => {
          if (this.state === "destroyed") return;
          this.posterUrl = URL.createObjectURL(blob);
          show(this.posterUrl);
        },
        (err) => this.emitter.emit("error", toPlayerError("options.poster", err))
      );
    }
  }
  // ---- environment: size, visibility, motion, page lifecycle, context ---------------
  listen() {
    const add = (target, type, fn) => {
      target.addEventListener(type, fn);
      this.cleanups.push(() => target.removeEventListener(type, fn));
    };
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(() => this.measure());
      ro.observe(this.container);
      this.cleanups.push(() => ro.disconnect());
    }
    this.watchDpr();
    if (typeof IntersectionObserver === "function") {
      const io = new IntersectionObserver(
        (entries) => {
          const last = entries[entries.length - 1];
          if (last) this.inView = last.isIntersecting;
          this.resetPerf();
          this.update();
        },
        { threshold: 0 }
      );
      io.observe(this.container);
      this.cleanups.push(() => io.disconnect());
    }
    add(document, "visibilitychange", () => {
      if (document.visibilityState === "hidden") this.snapshot();
      else this.hideSnapshot();
      this.resetPerf();
      this.update();
    });
    add(window, "pagehide", () => this.snapshot());
    add(window, "pageshow", () => this.hideSnapshot());
    if (this.options.reducedMotion !== "ignore" && typeof matchMedia === "function") {
      const mq = matchMedia("(prefers-reduced-motion: reduce)");
      this.reduced = mq.matches;
      add(mq, "change", () => {
        this.reduced = mq.matches;
        if (this.reduced) {
          this.reveal?.finish();
          this.freezeAtPhaseEnd();
        }
        this.resetMotion();
        this.markDirty();
      });
    }
    if (typeof matchMedia === "function") {
      const fine = matchMedia("(hover: hover) and (pointer: fine)");
      this.finePointer = fine.matches;
      add(fine, "change", () => {
        this.finePointer = fine.matches;
        this.resetMotion();
      });
    }
    this.backend.onContextLost(() => {
      if (this.state === "destroyed" || this.state === "lost") return;
      this.stateBeforeLoss = this.state;
      this.state = "lost";
      this.loop.cancel();
      this.emitter.emit("contextlost");
    });
    this.backend.onContextRestored(() => {
      if (this.state !== "lost") return;
      this.state = this.stateBeforeLoss === "paused" ? "paused" : "running";
      this.emitter.emit("contextrestored");
      this.resetPerf();
      this.markDirty();
    });
  }
  watchDpr() {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const onChange = () => {
      mq.removeEventListener("change", onChange);
      this.measure();
      if (this.state !== "destroyed") this.watchDpr();
    };
    mq.addEventListener("change", onChange);
    this.dprQuery = mq;
    this.cleanups.push(() => {
      if (this.dprQuery === mq) mq.removeEventListener("change", onChange);
    });
  }
  // Sizing (FR-003): container CSS size × clamped DPR.
  measure() {
    if (this.state === "destroyed") return;
    const [min, max] = this.options.dpr ?? DEFAULT_DPR;
    const cap = this.tier === "none" ? max : Math.min(max, TIER_SETTINGS[this.tier].dprCap);
    const dpr = Math.min(Math.max(devicePixelRatio || 1, min), Math.max(min, cap));
    const rect = this.container.getBoundingClientRect();
    const f = this.frame;
    const bw = Math.max(1, Math.round(rect.width * dpr));
    const bh = Math.max(1, Math.round(rect.height * dpr));
    if (f.width === rect.width && f.height === rect.height && f.dpr === dpr && f.bufferWidth === bw && f.bufferHeight === bh) {
      return;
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
  wantsFrame() {
    if (!this.inView || document.visibilityState === "hidden") return false;
    if (this.state === "running") return !this.reduced || this.dirty;
    return this.state === "paused" && this.dirty;
  }
  update() {
    if (this.wantsFrame()) this.loop.request();
    else if (!this.inView || document.visibilityState === "hidden") this.loop.cancel();
  }
  // FR-052: under reduced motion, time freezes at the end of the last declared phase.
  freezeAtPhaseEnd() {
    if (this.clock.elapsed < this.clock.end) this.clock.seek(this.clock.end);
  }
  markDirty() {
    this.dirty = true;
    this.update();
  }
  syncFrame(dt) {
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
  renderFrame(dt, now) {
    this.clock.wall = (now - this.runStart) / 1e3;
    if (dt > 0) this.clock.tick(dt);
    this.syncFrame(dt);
    this.backend.execute(this.frame);
    this.dirty = false;
    this.emitter.emit("frame", this.frame);
    if (this.adaptive && dt > 0) this.watchFrameTime(now);
  }
  // ---- adaptive downgrade (quality-tiers spec, ADR-0015) --------------------------
  // Forget frames so far: the next frames start a fresh window after a short warm-up.
  resetPerf() {
    this.perfLast = 0;
    this.perfSum = 0;
    this.perfFrames = 0;
    if (this.adaptive) this.warmUntil = performance.now() + this.adaptive.warmup * 1e3;
  }
  // Average frame interval over the window; step down once when it stays under minFps.
  watchFrameTime(now) {
    const a = this.adaptive;
    if (this.task || this.tier === "none" || this.tier === "low" || now < this.warmUntil) return;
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
    if (now - this.perfStart < a.window * 1e3) return;
    const slow = this.perfSum / this.perfFrames > 1e3 / a.minFps;
    this.perfStart = now;
    this.perfSum = 0;
    this.perfFrames = 0;
    if (slow) this.downgrade();
  }
  // Recompile for the next tier down and prepare it in budgeted steps while the current
  // tier keeps drawing; the backend swaps at the end (scheduler spec, NFR-004).
  downgrade() {
    const next2 = this.tier === "none" ? null : stepDown(this.tier);
    if (!next2) return;
    this.tier = next2;
    this.emitter.emit("tier", next2);
    if (this.state === "destroyed" || this.state === "fallback") return;
    this.measure();
    const values = this.store.changed();
    const before = this.store.values();
    void this.background(
      () => this.compileScene(values),
      (compiled) => {
        this.carry(compiled, before);
        this.resetPerf();
      },
      "tier"
    );
  }
  // ---- snapshot on hide (FR-053, ADR-0014) --------------------------------------
  snapshot() {
    if (this.options.snapshotOnHide === false) return;
    if (this.state !== "running" && this.state !== "paused") return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    try {
      this.syncFrame(0);
      this.backend.execute(this.frame);
      let overlay = this.overlay;
      if (!overlay) {
        overlay = document.createElement("canvas");
        overlay.setAttribute("aria-hidden", "true");
        overlay.dataset.ppSnapshot = "";
        this.overlay = overlay;
      }
      overlay.width = this.canvas.width;
      overlay.height = this.canvas.height;
      this.placeOver(overlay);
      overlay.getContext("2d")?.drawImage(this.canvas, 0, 0);
      overlay.style.display = "";
      if (!overlay.isConnected) this.canvas.after(overlay);
    } catch (err) {
      this.emitter.emit("error", toPlayerError("snapshot", err));
    }
  }
  hideSnapshot() {
    if (this.overlay) this.overlay.style.display = "none";
  }
  placeOver(el) {
    const c = this.canvas;
    Object.assign(el.style, {
      position: "absolute",
      left: `${c.offsetLeft}px`,
      top: `${c.offsetTop}px`,
      width: `${c.offsetWidth}px`,
      height: `${c.offsetHeight}px`,
      pointerEvents: "none"
    });
  }
};

// src/index.ts
var VERSION = "0.0.0";
export {
  Clock,
  DEF,
  PlayerError,
  Registry,
  STD,
  VERSION,
  WebGL2Backend,
  createPlayer,
  defineAttribute,
  defineHelper,
  defineLayer,
  defineLook,
  defineMorph,
  defineOperator,
  definePass,
  defineScene,
  defineShape,
  defineSignal,
  defineSimulation,
  density,
  draw,
  emitFrom,
  halton2 as halton,
  loadScene,
  p,
  particles,
  pipe,
  random,
  random2,
  registry,
  sceneToJSON,
  screen2 as screen,
  signal,
  simulate,
  state,
  tier,
  unitVector
};
//# sourceMappingURL=index.js.map