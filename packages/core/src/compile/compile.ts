import type { RawPass } from '../backend/types.js';
import type { Registry } from '../define/registry.js';
import { type Issue, resolveRef } from '../define/resolve.js';
import type { Scene } from '../define/scene.js';
import type { DensityRef, DrawRef, RawPassHooks, ScreenRef, ViewInfo } from '../define/types.js';
import { glslType } from '../params/coerce.js';
import type { Param } from '../params/types.js';
import type { PhaseOptions, Tier } from '../types.js';
import { ENCODE_GLSL, presentPass, writeColor } from './encode.js';
import { orderPasses } from './graph.js';
import {
  type BufferIR,
  hash,
  type IR,
  type PassIR,
  type ProgramIR,
  type StateIR,
  type TargetIR,
  type UniformIR,
  type UniformType,
} from './ir.js';
import { ident, linkChunk, SourceBuilder, uniformStruct } from './link.js';
import {
  type Ctx,
  compileCapture,
  compileDensity,
  compileDraw,
  compileSets,
  compileSignals,
  compileSimulate,
  compileStates,
  type FrameOp,
  newScope,
  type ParamEntry,
  type PhaseSource,
  type SignalUse,
  type SimUse,
  setStates,
  valuesFor,
} from './particles.js';
import { compileTimeline, type Track } from './timeline.js';

export type {
  Binding,
  FrameOp,
  ParamEntry,
  PhaseSource,
  SignalUse,
  SimUse,
} from './particles.js';

/** Options for `compile`. */
export interface CompileOptions {
  /** Param values by path, so a recompile keeps what `params.set` changed. */
  readonly values?: ReadonlyMap<string, unknown>;
  /** Add a capture pass per set (`player.capture`, ADR-0022). */
  readonly capture?: boolean;
  /** Viewport object operator `frame` hooks read; the player keeps it current. */
  readonly view?: ViewInfo;
  /** Quality tier `tier()` values resolve for. Default `high`. */
  readonly tier?: Tier;
  /**
   * Render screen and draw passes in linear colour and add a `present` pass that encodes to
   * sRGB at the end (ADR-0007). The player turns it on for `high` and `medium` when the
   * backend can render to half-float targets; otherwise each draw encodes as it writes.
   */
  readonly linear?: boolean;
}

/** Result of `compile`. Problems never throw; they come back as issues with paths. */
export interface CompileResult {
  readonly ir: IR;
  /** Raw passes by pass id; kept beside the IR because hooks are functions. */
  readonly raw: ReadonlyMap<string, RawPass>;
  /** Every param by path (`passes.0.layers.1.radius`, `particles.main.position.0.hold`). */
  readonly params: ReadonlyMap<string, ParamEntry>;
  /** Attribute data by buffer id, generated on demand from the scene seed (ADR-0008). */
  readonly buffers: ReadonlyMap<string, () => Float32Array>;
  /** Operator frame hooks, run once per frame before drawing (ADR-0021). */
  readonly frames: readonly FrameOp[];
  /** Operator phases by clock name, and where they come from. */
  readonly phases: Readonly<Record<string, PhaseOptions>>;
  readonly phaseSources: readonly PhaseSource[];
  /** Operator outputs by uniform path (`<op path>#<name>`). */
  readonly outputs: ReadonlyMap<string, { op: FrameOp; name: string }>;
  /** Scene signals, with the arrays their hooks write (signals spec). */
  readonly signals: readonly SignalUse[];
  /** Signal arrays by uniform name (`uSig_pointer_points`), for the backend to upload. */
  readonly signalData: ReadonlyMap<string, Float32Array>;
  /** Simulations and their `sleepWhen` hooks (ADR-0024). */
  readonly sims: readonly SimUse[];
  /** Keyframe tracks, mixed each frame into their params' uniforms (ADR-0035). */
  readonly tracks: readonly Track[];
  readonly errors: readonly Issue[];
  readonly warnings: readonly Issue[];
}

export const SCREEN_VERTEX = `#version 300 es
uniform vec4 uView;
out vec2 vPx;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vPx = c * 0.5 * uView.xy;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;

/**
 * Compile a scene to IR (glsl-linker and ir specs). Particle sets link once each; every
 * pass that draws a set includes its `position_<set>()` (FR-017).
 */
export function compile(
  scene: Scene<unknown>,
  registry: Registry,
  options: CompileOptions = {},
): CompileResult {
  const ctx: Ctx = {
    scene,
    registry,
    values: options.values,
    errors: [],
    warnings: [],
    params: new Map(),
    clockPhases: new Set(Object.keys(scene.clock?.phases ?? {})),
    view: options.view ?? { width: 0, height: 0, minSide: 0, dpr: 1 },
    signals: new Map(),
    states: new Map(),
    densities: new Map(),
    tier: options.tier ?? 'high',
    valuesByPath: new Map(),
    linear: options.linear === true,
  };
  const programs = new Map<string, ProgramIR>();
  const passes: PassIR[] = [];
  const buffers: BufferIR[] = [];
  const states: StateIR[] = [];
  const targets: TargetIR[] = [];
  const sims: SimUse[] = [];
  const gen = new Map<string, () => Float32Array>();
  const raw = new Map<string, RawPass>();
  compileSignals(ctx);
  compileStates(ctx);
  (scene.passes ?? []).forEach((ref, i) => {
    const set = (ref as DensityRef)?.set;
    if (ref?.name === 'std/density' && typeof set === 'string' && !ctx.densities.has(set))
      ctx.densities.set(set, `passes.${i}`);
  });
  const sets = compileSets(ctx);

  // Simulations first in declaration order; the graph puts every pass after what it reads.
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
    const def = resolveRef(ref, 'pass', id, scene, registry, ctx.errors);
    if (!def) return;
    if (def.name === 'std/density') {
      const built = compileDensity(ctx, ref as DensityRef, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      targets.push(built.target);
      return;
    }
    if (def.name === 'std/screen' || def.name === 'std/draw') {
      const built =
        def.name === 'std/screen'
          ? compileScreen(ctx, ref as ScreenRef, id)
          : compileDraw(ctx, ref as DrawRef, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      return;
    }
    const hooks = def.hooks as RawPassHooks<unknown, unknown> | undefined;
    if (typeof hooks?.execute !== 'function') {
      ctx.errors.push({ path: id, message: `${def.name} has no hooks.execute` });
      return;
    }
    const fatal: Issue[] = [];
    const v = valuesFor(ctx, def, ref, id, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      return;
    }
    for (const key of Object.keys(v)) {
      ctx.params.set(`${id}.${key}`, {
        param: def.params[key] as Param,
        value: v[key],
        bindings: [],
        target: v,
        key,
      });
    }
    raw.set(id, { path: id, hooks, params: v });
    passes.push({
      id,
      kind: 'raw',
      blend: 'none',
      uniforms: [],
      builtins: [],
      phases: [],
      reads: [],
      writes: ['screen'],
    });
  });

  if (options.capture) {
    for (const set of sets.sets.values()) {
      for (const stage of ['world', 'screen'] as const) {
        const built = compileCapture(ctx, set, buffers, gen, stage);
        programs.set(built.program.id, built.program);
        passes.push(built.pass);
      }
    }
  }

  const ordered = orderPasses(passes, ctx.errors);
  if (ctx.linear && ordered.some((p) => p.writes.includes('screen'))) {
    const present = presentPass();
    programs.set(present.program.id, present.program);
    ordered.push(present.pass);
  }
  const used = new Set(ordered.map((p) => p.program));
  const progs = [...programs.values()].filter((p) => used.has(p.id));
  const irHash = hash(
    ordered.map((p) => `${p.id}:${p.kind}:${p.program ?? ''}`).join('|') +
      buffers.map((b) => b.key).join('|') +
      states.map((st) => `${st.id}:${st.count}`).join('|') +
      targets.map((t) => `${t.id}:${t.size}`).join('|'),
  );
  const signalData = new Map<string, Float32Array>();
  for (const sig of ctx.signals.values())
    for (const [field, u] of sig.fields) signalData.set(u.uniform, sig.data[field] as Float32Array);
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
    warnings: ctx.warnings,
  };
}

function compileScreen(
  ctx: Ctx,
  ref: ScreenRef,
  id: string,
): { pass: PassIR; program: ProgramIR } | null {
  const layers = Array.isArray(ref.layers) ? ref.layers : [];
  if (layers.length === 0) {
    ctx.warnings.push({ path: id, message: 'screen pass has no layers' });
    return null;
  }
  const scope = newScope(ctx.clockPhases, ctx.warnings);
  scope.builtins.add('uView');
  const chunks: { code: string; path: string; plugin: string; fn: string; struct: string }[] = [];
  const uniforms: UniformIR[] = [];
  const pending: [string, ParamEntry][] = [];
  layers.forEach((layer, j) => {
    const path = `${id}.layers.${j}`;
    const def = resolveRef(layer, 'layer', path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return;
    const instance = `layer_${j}`;
    const fn = `${instance}_${ident(def.name)}`;
    const v = valuesFor(ctx, def, layer, path, scope.errors);
    const linked = linkChunk({ def, path, fn, uniform: `u_${instance}` }, scope);
    const usedSet = new Set(linked.usedParams);
    for (const key of Object.keys(def.params)) {
      const param = def.params[key] as Param;
      const uniform = usedSet.has(key) ? `u_${instance}.${key}` : null;
      if (uniform)
        uniforms.push({
          name: uniform,
          type: glslType(param) as UniformType,
          path: `${path}.${key}`,
        });
      pending.push([
        `${path}.${key}`,
        {
          param,
          value: v[key],
          bindings: uniform ? [{ pass: id, uniform }] : [],
          target: null,
          key,
        },
      ]);
    }
    chunks.push({
      code: linked.code,
      path,
      plugin: def.name,
      fn,
      struct: uniformStruct(instance, def.params, linked.usedParams),
    });
  });
  if (scope.errors.length > 0) {
    // ADR-0019: a pass that can't link is skipped; the rest of the scene still runs.
    ctx.errors.push(...scope.errors);
    return null;
  }
  for (const [path, entry] of pending) ctx.params.set(path, entry);

  const src = new SourceBuilder();
  src.add('#version 300 es\nprecision highp float;\nprecision highp int;');
  for (const b of [...scope.builtins].sort())
    src.add(`uniform ${b === 'uView' ? 'vec4' : 'float'} ${b};`);
  src.add('in vec2 vPx;\nout vec4 outColor;');
  for (const c of chunks) if (c.struct) src.add(c.struct);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const c of chunks) src.addMapped(c.code, c.path, c.plugin);
  src.add(ENCODE_GLSL);
  const body = chunks.map((c) => `  c = ${c.fn}(vPx);\n  acc = c + acc * (1.0 - c.a);`).join('\n');
  src.add(
    `void main() {\n  vec4 acc = vec4(0.0);\n  vec4 c;\n${body}\n  ${writeColor(ctx.linear, 'acc')}\n}`,
  );
  const fragment = src.toString();
  const program: ProgramIR = {
    id: hash(`${SCREEN_VERTEX}\u0000${fragment}`),
    lang: 'glsl300es',
    vertex: SCREEN_VERTEX,
    fragment,
    sourceMap: src.map,
  };
  const pass: PassIR = {
    id,
    kind: 'screen',
    program: program.id,
    primitive: 'fullscreen',
    blend: 'premultiplied',
    uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith('uPhase_')).sort(),
    phases: [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name })),
    reads: [],
    writes: ['screen'],
  };
  return { pass, program };
}
