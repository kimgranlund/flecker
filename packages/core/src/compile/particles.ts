import { halton, random } from '../attributes/define.js';
import { mulberry32, seedFor } from '../attributes/rng.js';
import { EMIT_FROM } from '../define/define.js';
import type { Registry } from '../define/registry.js';
import { type Issue, resolveRef, resolveValues } from '../define/resolve.js';
import type { Scene } from '../define/scene.js';
import { byTier } from '../define/tier.js';
import {
  type ChildSpec,
  DEF,
  type Definition,
  type DensityRef,
  type DrawRef,
  type Kind,
  type OperatorHooks,
  type ParticleSet,
  type Ref,
  type SignalField,
  type SignalHooks,
  type SignalRef,
  type SimulateRef,
  type SimulationHooks,
  type StateRef,
  type ViewInfo,
} from '../define/types.js';
import { glslType } from '../params/coerce.js';
import type { Param } from '../params/types.js';
import type { PhaseOptions, Tier } from '../types.js';
import { ENCODE_GLSL, writeColor } from './encode.js';
import {
  type AttributeIR,
  type BufferIR,
  hash,
  type PassIR,
  type PhaseIR,
  type ProgramIR,
  type SignalUniformIR,
  type StateIR,
  type TargetIR,
  type UniformIR,
  type UniformType,
} from './ir.js';
import { ident, linkChunk, type ProgramScope, SourceBuilder, uniformStruct } from './link.js';

/** Where a param's value goes: a uniform of one pass. A set's params feed every pass that draws it. */
export interface Binding {
  readonly pass: string;
  readonly uniform: string;
}

/** A param of the compiled scene. */
export interface ParamEntry {
  readonly param: Param;
  /** Current value (coerced). */
  value: unknown;
  /** Uniforms it feeds, one per pass (FR-061); empty for raw-pass params and params no GLSL reads. */
  readonly bindings: Binding[];
  /** Live values object (raw passes, operator hooks) updated on set. */
  readonly target: Record<string, unknown> | null;
  readonly key: string;
  /** Changing it rebuilds the scene (attribute params, `p.count`, `p.ref`). */
  readonly structural?: boolean;
  /** Changing it re-runs operator `phases` hooks. */
  readonly phases?: boolean;
}

/** An operator's per-frame hook with its preallocated context and outputs (ADR-0021). */
export interface FrameOp {
  readonly path: string;
  readonly hook: NonNullable<OperatorHooks<unknown>['frame']>;
  /** Reused every frame: the player writes `time` and `elapsed`, and keeps `view` current. */
  readonly ctx: {
    time: number;
    elapsed: number;
    readonly view: ViewInfo;
    readonly values: Readonly<Record<string, unknown>>;
    readonly children: Readonly<Record<string, number>>;
    readonly count: number;
  };
  readonly out: Record<string, number>;
  readonly outputs: readonly {
    readonly name: string;
    readonly uniform: string;
    readonly int: boolean;
  }[];
  /** Passes whose uniforms the outputs feed. */
  readonly passes: string[];
}

/** An operator that adds clock phases (ADR-0021). */
export interface PhaseSource {
  readonly set: string;
  readonly path: string;
  readonly hook: NonNullable<OperatorHooks<unknown>['phases']>;
  readonly values: Readonly<Record<string, unknown>>;
}

/** A compiled scene signal (signals spec): its uniform arrays and CPU values, updated in place. */
export interface SignalUse {
  readonly key: string;
  readonly path: string;
  readonly def: Definition<'signal'>;
  readonly hooks: SignalHooks<unknown, unknown>;
  readonly values: Readonly<Record<string, unknown>>;
  /** Field → uniform declaration. */
  readonly fields: ReadonlyMap<string, SignalUniformIR>;
  /** Field → live data, `components × max(array, 1)` floats. */
  readonly data: Readonly<Record<string, Float32Array>>;
  /** CPU values (`idleFor`), reset to `defaults` when the signal detaches. */
  readonly cpu: Record<string, number>;
  readonly defaults: Readonly<Record<string, number>>;
}

/** A compiled simulation: the pass that steps it and what its `sleepWhen` hook reads. */
export interface SimUse {
  readonly name: string;
  readonly path: string;
  /** The simulate pass id (`state.<name>`). */
  readonly pass: string;
  readonly sleepWhen: SimulationHooks<unknown>['sleepWhen'] | undefined;
  /** Reused every frame: the player writes `elapsed`. */
  readonly ctx: {
    elapsed: number;
    readonly values: Readonly<Record<string, unknown>>;
    readonly signals: Readonly<Record<string, Readonly<Record<string, number>>>>;
  };
}

/** Shared state of one compile. */
export interface Ctx {
  readonly scene: Scene<unknown>;
  readonly registry: Registry;
  readonly values: ReadonlyMap<string, unknown> | undefined;
  readonly errors: Issue[];
  readonly warnings: Issue[];
  readonly params: Map<string, ParamEntry>;
  readonly clockPhases: ReadonlySet<string>;
  readonly view: ViewInfo;
  /** Scene signals by key. */
  readonly signals: Map<string, SignalUse>;
  /** Valid simulations: state name → set name. */
  readonly states: Map<string, string>;
  /** Sets that have a density pass: set → pass id. */
  readonly densities: Map<string, string>;
  /** Quality tier: `tier()` values resolve to its entry (FR-013). */
  readonly tier: Tier;
  /** Resolved values by plugin path, shared by every set that links the path (`emitFrom`). */
  readonly valuesByPath: Map<string, Record<string, unknown>>;
  /** Screen and draw programs write linear colour for a present pass to encode (ADR-0007). */
  readonly linear: boolean;
}

interface SimLink {
  readonly name: string;
  readonly fn: string;
  readonly path: string;
  readonly def: Definition;
  readonly values: Record<string, unknown>;
  readonly signals: Record<string, Readonly<Record<string, number>>>;
}

interface AttrUse {
  readonly name: string;
  readonly size: 1 | 2 | 3 | 4;
  readonly def: Definition;
  readonly values: Record<string, unknown>;
}

interface Block {
  readonly code: string;
  readonly path: string;
  readonly plugin: string;
}

/** A linked particle set: its pipe, attributes and everything a pass for it needs. */
export interface LinkedSet {
  readonly name: string;
  readonly count: number;
  readonly attributes: readonly AttrUse[];
  readonly scope: ProgramScope;
  readonly structs: readonly string[];
  readonly blocks: readonly Block[];
  /** `position_<set>()` and `screen_<set>()`. */
  readonly position: string;
  /** Simulations of the set, in scene order: each adds `state_<name>` to `Attribs`. */
  readonly sims: readonly SimLink[];
  readonly uniforms: readonly UniformIR[];
  /** Param paths whose uniforms every pass for the set binds. */
  readonly bound: readonly string[];
  readonly frames: readonly FrameOp[];
}

/** Results of compiling a scene's particle sets. */
export interface SetsResult {
  readonly sets: ReadonlyMap<string, LinkedSet>;
  readonly frames: FrameOp[];
  readonly phaseSources: PhaseSource[];
  /** Operator phases by clock name (`main.intro`). */
  readonly phases: Record<string, PhaseOptions>;
  /** Initial values of operator outputs, by uniform path (`<op path>#<name>`). */
  readonly outputs: Map<string, { op: FrameOp; name: string }>;
}

// Call signatures of child kinds, for dispatchers over `many` children (ADR-0021).
const CALLS: Partial<Record<Kind, { ret: string; params: string; args: string }>> = {
  shape: { ret: 'vec3', params: 'float r, float t, vec2 uv', args: 'r, t, uv' },
  morph: { ret: 'vec3', params: 'vec3 a, vec3 b, float k', args: 'a, b, k' },
  operator: { ret: 'vec3', params: 'vec3 p, Attribs a, inout Extra x', args: 'p, a, x' },
};

const FIELD_SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4 } as const;
const UNIFORM_NAME = /^[A-Za-z][A-Za-z0-9]*$/;

const NAME = /^[A-Za-z][A-Za-z0-9]*$/;
const GLSL_TYPE = ['float', 'vec2', 'vec3', 'vec4'] as const;

export function newScope(clockPhases: ReadonlySet<string>, warnings: Issue[]): ProgramScope {
  return {
    phases: clockPhases,
    builtins: new Set(),
    phaseMap: new Map(),
    helpers: new Map(),
    helperCode: [],
    signals: new Map(),
    errors: [],
    warnings,
  };
}

function cloneScope(s: ProgramScope): ProgramScope {
  return {
    phases: s.phases,
    builtins: new Set(s.builtins),
    phaseMap: new Map(s.phaseMap),
    helpers: new Map(s.helpers),
    helperCode: [...s.helperCode],
    signals: new Map(s.signals),
    errors: [],
    warnings: s.warnings,
  };
}

/** Merge a ref's overrides (and any values carried over by path) over its definition's defaults. */
export function valuesFor(
  ctx: Ctx,
  def: Definition,
  ref: Ref,
  path: string,
  fatal: Issue[],
): Record<string, unknown> {
  const cached = ctx.valuesByPath.get(path);
  if (cached) return cached;
  const merged: Record<string, unknown> = {};
  const given = (ref.params ?? {}) as Record<string, unknown>;
  for (const key of Object.keys(given)) merged[key] = byTier(given[key], ctx.tier);
  if (ctx.values) {
    for (const key of Object.keys(def.params)) {
      const v = ctx.values.get(`${path}.${key}`);
      if (v !== undefined) merged[key] = v;
    }
  }
  const before = fatal.length;
  const values = resolveValues(def.params, merged, path, ctx.errors, ctx.warnings, fatal);
  if (fatal.length === before) ctx.valuesByPath.set(path, values);
  return values;
}

/**
 * Resolve the scene's signals (signals spec): param values, the uniform layout their
 * definition gives for them, and preallocated arrays the runtime writes each frame.
 */
export function compileSignals(ctx: Ctx): void {
  const all = ctx.scene.signals ?? {};
  for (const key of Object.keys(all)) {
    const path = `signals.${key}`;
    if (!NAME.test(key)) {
      ctx.errors.push({
        path,
        message: 'signal names must be letters and digits, starting with a letter',
      });
      continue;
    }
    const ref = all[key];
    const def = resolveRef(ref, 'signal', path, ctx.scene, ctx.registry, ctx.errors);
    if (!def) continue;
    const fatal: Issue[] = [];
    const values = valuesFor(ctx, def, ref as Ref, path, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      continue;
    }
    let layout: Readonly<Record<string, SignalField>>;
    try {
      layout = def.uniforms?.(values) ?? {};
    } catch (err) {
      ctx.errors.push({ path, message: `${def.name}: uniforms() threw: ${String(err)}` });
      continue;
    }
    const fields = new Map<string, SignalUniformIR>();
    const data: Record<string, Float32Array> = {};
    for (const [field, spec] of Object.entries(layout)) {
      const type = typeof spec === 'string' ? spec : spec?.type;
      const array = typeof spec === 'string' ? 0 : spec?.array;
      if (
        !UNIFORM_NAME.test(field) ||
        !(type in FIELD_SIZE) ||
        !Number.isInteger(array) ||
        array < 0
      ) {
        ctx.errors.push({ path, message: `${def.name}: bad uniform field "${field}"` });
        continue;
      }
      const uniform = `uSig_${key}_${field}`;
      fields.set(field, { uniform, type, array });
      data[field] = new Float32Array(FIELD_SIZE[type] * Math.max(array, 1));
    }
    for (const k of Object.keys(def.params)) {
      const param = def.params[k] as Param;
      ctx.params.set(`${path}.${k}`, {
        param,
        value: values[k],
        bindings: [],
        target: values,
        key: k,
        ...(param.structural ? { structural: true } : {}),
      });
    }
    const defaults = { ...(def.cpu ?? {}) };
    ctx.signals.set(key, {
      key,
      path,
      def: def as Definition<'signal'>,
      hooks: (def.hooks ?? {}) as SignalHooks<unknown, unknown>,
      values,
      fields,
      data,
      cpu: { ...defaults },
      defaults,
    });
  }
}

/** Check `scene.state`: each entry a `simulate(set, sim)` on a known set (ADR-0024). */
export function compileStates(ctx: Ctx): void {
  const all = ctx.scene.state ?? {};
  for (const name of Object.keys(all)) {
    const path = `state.${name}`;
    const ref = all[name] as SimulateRef | undefined;
    if (!NAME.test(name)) {
      ctx.errors.push({
        path,
        message: 'state names must be letters and digits, starting with a letter',
      });
    } else if (ref?.kind !== 'simulate') {
      ctx.errors.push({ path, message: 'expected a simulation attached with simulate(set, sim)' });
    } else if (typeof ref.set !== 'string' || !(ref.set in (ctx.scene.particles ?? {}))) {
      ctx.errors.push({
        path: `${path}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`,
      });
    } else ctx.states.set(name, ref.set);
  }
}

/**
 * Resolve and link every particle set (FR-011, FR-017): one `position_<set>()` per set,
 * shared by every pass that draws it. A set that fails to link is reported and skipped.
 */
export function compileSets(ctx: Ctx): SetsResult {
  const sets = new Map<string, LinkedSet>();
  const frames: FrameOp[] = [];
  const phaseSources: PhaseSource[] = [];
  const phases: Record<string, PhaseOptions> = {};
  const outputs = new Map<string, { op: FrameOp; name: string }>();
  const all = ctx.scene.particles ?? {};
  for (const name of Object.keys(all)) {
    const linked = compileSet(ctx, name, all[name] as ParticleSet, phaseSources, phases);
    if (!linked) continue;
    sets.set(name, linked);
    for (const op of linked.frames) {
      frames.push(op);
      for (const o of op.outputs) outputs.set(`${op.path}#${o.name}`, { op, name: o.name });
    }
  }
  return { sets, frames, phaseSources, phases, outputs };
}

function compileSet(
  ctx: Ctx,
  name: string,
  set: ParticleSet,
  phaseSources: PhaseSource[],
  phases: Record<string, PhaseOptions>,
): LinkedSet | null {
  const base = `particles.${name}`;
  if (set?.kind === 'particles') set = { ...set, count: byTier(set.count, ctx.tier) };
  if (!NAME.test(name)) {
    ctx.errors.push({
      path: base,
      message: 'set names must be letters and digits, starting with a letter',
    });
    return null;
  }
  if (set?.kind !== 'particles') {
    ctx.errors.push({ path: base, message: 'expected a particle set made with particles()' });
    return null;
  }
  if (!Number.isInteger(set.count) || set.count < 1) {
    ctx.errors.push({
      path: `${base}.count`,
      message: `count must be a whole number ≥ 1, got ${String(set.count)}`,
    });
    return null;
  }
  const ops = Array.isArray(set.position) ? set.position : [];
  if (ops.length === 0) {
    ctx.errors.push({ path: `${base}.position`, message: 'the pipe needs at least one operator' });
    return null;
  }
  const expanded = expandEmitFrom(ctx, name, set, ops);
  if (!expanded) return null;

  const scope = newScope(ctx.clockPhases, ctx.warnings);
  const structs: string[] = [];
  const blocks: Block[] = [];
  const uniforms: UniformIR[] = [];
  const pending: [string, ParamEntry][] = [];
  const setFrames: FrameOp[] = [];
  const declared = new Map<string, { ref: Ref<'attribute'>; path: string; by: string }>();
  const usedAttribs: { name: string; path: string }[] = [];

  const sims: SimLink[] = [];
  type Use = {
    values: Record<string, unknown>;
    signals: Record<string, Readonly<Record<string, number>>>;
  };
  let lastUse = null as Use | null;
  const link = (ref: unknown, kind: Kind, path: string, id: string): string | null => {
    const def = resolveRef(ref, kind, path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return null;
    const r = ref as Ref;
    const values = valuesFor(ctx, def, r, path, scope.errors);

    // Children first, so they're declared before the chunk that calls them.
    const children = new Map<string, string>();
    const states = new Map<string, string>();
    const signals = new Map<
      string,
      { key: string; fields: ReadonlyMap<string, SignalUniformIR> }
    >();
    const signalCpu: Record<string, Readonly<Record<string, number>>> = {};
    const counts: Record<string, number> = {};
    const specs = def.children ?? {};
    const given = (r.children ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(given)) {
      if (!(key in specs))
        scope.errors.push({ path: `${path}.${key}`, message: `${def.name} has no child "${key}"` });
    }
    for (const [cname, spec] of Object.entries(specs) as [string, ChildSpec][]) {
      const cpath = `${path}.${cname}`;
      if (spec.kind === 'state' || spec.kind === 'signal') {
        const cref = (given[cname] ?? spec.default) as StateRef | SignalRef | undefined;
        if (spec.kind === 'state') {
          const sname = cref?.kind === 'state' ? cref.state : undefined;
          const owner = sname === undefined ? undefined : ctx.states.get(sname);
          if (sname === undefined)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs state(name) in "${cname}"`,
            });
          else if (owner === undefined)
            scope.errors.push({
              path: cpath,
              message: `unknown state "${sname}"; add it to the scene's state`,
            });
          else if (owner !== name)
            scope.errors.push({
              path: cpath,
              message: `state "${sname}" belongs to set "${owner}"; only programs of that set can read it`,
            });
          else states.set(cname, `a.state_${sname}`);
        } else {
          const key = cref?.kind === 'signal' ? cref.signal : undefined;
          const sig = key === undefined ? undefined : ctx.signals.get(key);
          if (key === undefined)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs signal(name) in "${cname}"`,
            });
          else if (!sig)
            scope.errors.push({
              path: cpath,
              message: `unknown signal "${key}"; add it to the scene's signals`,
            });
          else if (spec.type && sig.def.name !== spec.type)
            scope.errors.push({
              path: cpath,
              message: `signal "${key}" is ${sig.def.name}, expected ${spec.type}`,
            });
          else {
            signals.set(cname, { key, fields: sig.fields });
            signalCpu[cname] = sig.cpu;
          }
        }
        continue;
      }
      const ckind = spec.kind as Kind;
      const call = CALLS[ckind];
      if (!call) {
        scope.errors.push({
          path: cpath,
          message: `children of kind ${spec.kind} can't be called from GLSL`,
        });
        continue;
      }
      const cref = given[cname] ?? spec.default;
      if (spec.many) {
        const list = Array.isArray(cref) ? cref : [];
        if (list.length === 0) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs at least one ${spec.kind} in "${cname}"`,
          });
          continue;
        }
        const fns = list.map((c, j) => link(c, ckind, `${cpath}.${j}`, `${id}_${cname}_${j}`));
        if (fns.some((f) => f === null)) continue;
        const dispatcher = `${id}_${cname}`;
        const last = fns.length - 1;
        const lines = fns.map((f, j) =>
          j === last
            ? `  return ${f}(${call.args});`
            : `  if (i == ${j}) return ${f}(${call.args});`,
        );
        blocks.push({
          code: `${call.ret} ${dispatcher}(int i, ${call.params}) {\n${lines.join('\n')}\n}`,
          path: cpath,
          plugin: def.name,
        });
        children.set(cname, dispatcher);
        counts[cname] = list.length;
      } else {
        if (!cref) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs a ${spec.kind} in "${cname}"`,
          });
          continue;
        }
        const fn = link(cref, ckind, cpath, `${id}_${cname}`);
        if (fn) children.set(cname, fn);
      }
    }

    // Outputs set by the frame hook, read as `$o.<name>`.
    const outs = new Map<string, string>();
    const extra: [string, string][] = [];
    const outList: { name: string; uniform: string; int: boolean }[] = [];
    for (const [oname, type] of Object.entries(def.outputs ?? {})) {
      const uniform = `u_${id}.o_${oname}`;
      outs.set(oname, uniform);
      extra.push([type, `o_${oname}`]);
      outList.push({ name: oname, uniform, int: type === 'int' });
      uniforms.push({ name: uniform, type: type as UniformType, path: `${path}#${oname}` });
    }

    // Phases the operator adds to the clock, named `<set>.<name>`.
    const hooks = def.hooks as OperatorHooks<unknown> | undefined;
    const own = new Map<string, readonly [string, string]>();
    let hasPhases = false;
    if (kind === 'operator' && typeof hooks?.phases === 'function') {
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
        attribs: kind === 'operator' || kind === 'simulation',
        children,
        outputs: outs,
        phases: own,
        states,
        signals,
      },
      scope,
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
      const param = def.params[key] as Param;
      const uniform = usedSet.has(key) ? `u_${id}.${key}` : null;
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
          value: values[key],
          bindings: [],
          target: values,
          key,
          ...(hasPhases ? { phases: true } : {}),
        },
      ]);
    }

    if (kind === 'operator' && typeof hooks?.frame === 'function') {
      const out: Record<string, number> = {};
      // A float output starts as -0, so V8 gives the field a double representation: starting
      // at the integer 0, the first fractional value would deopt the hook (ADR-0027, Q-016).
      for (const o of outList) out[o.name] = o.int ? 0 : -0;
      setFrames.push({
        path,
        hook: hooks.frame,
        ctx: { time: 0, elapsed: 0, view: ctx.view, values, children: counts, count: set.count },
        out,
        outputs: outList,
        passes: [],
      });
    } else if (outList.length > 0) {
      ctx.warnings.push({ path, message: `${def.name} declares outputs but has no hooks.frame` });
    }
    return fn;
  };

  const world: string[] = [];
  const clip: string[] = [];
  for (const { op, path, id } of expanded.ops) {
    const fn = link(op, 'operator', path, id);
    if (fn) (stageOf(ctx, op) === 'clip' ? clip : world).push(fn);
  }
  for (const [sname, sref] of Object.entries(ctx.scene.state ?? {})) {
    if (ctx.states.get(sname) !== name) continue;
    const path = `state.${sname}`;
    lastUse = null;
    const fn = link((sref as SimulateRef).sim, 'simulation', path, `sim_${sname}`);
    const use = lastUse as Use | null;
    const def = resolveRef(
      (sref as SimulateRef).sim,
      'simulation',
      path,
      ctx.scene,
      ctx.registry,
      [],
    );
    if (fn && use && def)
      sims.push({ name: sname, fn, path, def, values: use.values, signals: use.signals });
  }

  // Attributes: defaults, then the set's own, then what plugins declare (scene-api spec).
  const attrs = new Map<string, { ref: Ref<'attribute'>; path: string }>([
    ['uv', { ref: halton(), path: `${base}.attributes.uv` }],
    ['jitter', { ref: random(), path: `${base}.attributes.jitter` }],
  ]);
  for (const [aname, aref] of Object.entries({ ...expanded.attributes, ...set.attributes }))
    attrs.set(aname, { ref: aref, path: `${base}.attributes.${aname}` });
  const attributes: AttrUse[] = [];
  const rejected = new Set<string>(); // already reported: don't report reads of it again
  for (const [aname, d] of declared) {
    if ((set.attributes && aname in set.attributes) || aname === 'uv' || aname === 'jitter')
      continue;
    // A name-only declaration (a literal ref, not a factory's, with no params) brings no
    // generator of its own: the set must give it, whatever the registry knows (ADR-0038).
    if (!(DEF in d.ref) && Object.keys(d.ref.params ?? {}).length === 0) {
      if (attrs.has(aname)) continue; // emitFrom's source gave it
      scope.errors.push({
        path: `${base}.attributes.${aname}`,
        message: `${d.by} reads "${aname}", a ${d.ref.name} the set must give as attributes.${aname}`,
      });
      rejected.add(aname);
    } else attrs.set(aname, { ref: d.ref, path: `${base}.attributes.${aname}` });
  }
  for (const aname of [...attrs.keys()].sort()) {
    const { ref, path } = attrs.get(aname) as { ref: Ref<'attribute'>; path: string };
    if (!NAME.test(aname) || aname === 'index') {
      scope.errors.push({
        path,
        message: `attribute names must be letters and digits, and not "index"`,
      });
      continue;
    }
    const def = resolveRef(ref, 'attribute', path, ctx.scene, ctx.registry, scope.errors);
    if (!def) continue;
    if (!def.size || typeof def.generate !== 'function') {
      scope.errors.push({ path, message: `${def.name} has no size or generate()` });
      continue;
    }
    const values = valuesFor(ctx, def, ref, path, scope.errors);
    const want = declared.get(aname)?.ref;
    const wantDef = want ? resolveRef(want, 'attribute', path, ctx.scene, ctx.registry, []) : null;
    if (wantDef?.size && wantDef.size !== def.size) {
      scope.errors.push({
        path,
        message: `${declared.get(aname)?.path} reads "${aname}" with ${wantDef.size} components, the set gives ${def.size}`,
      });
      rejected.add(aname);
      continue;
    }
    attributes.push({ name: aname, size: def.size, def, values });
    for (const key of Object.keys(def.params)) {
      pending.push([
        `${path}.${key}`,
        {
          param: def.params[key] as Param,
          value: values[key],
          bindings: [],
          target: values,
          key,
          structural: true,
        },
      ]);
    }
  }
  const have = new Set([
    'index',
    ...rejected,
    ...attributes.map((a) => a.name),
    ...sims.map((sm) => `state_${sm.name}`),
  ]);
  for (const u of usedAttribs) {
    if (!have.has(u.name))
      scope.errors.push({
        path: u.path,
        message: `reads attribute "${u.name}", which set "${name}" doesn't have`,
      });
  }

  if (scope.errors.length > 0) {
    // ADR-0019: a set that can't link is skipped, with every pass that draws it.
    ctx.errors.push(...scope.errors);
    return null;
  }
  // A path linked by two sets (emitFrom) keeps one entry; both sets bind to it.
  for (const [path, entry] of pending) if (!ctx.params.has(path)) ctx.params.set(path, entry);

  scope.builtins.add('uTime');
  const position = [
    `vec3 position_${name}(Attribs a, inout Extra x) {`,
    '  vec3 p = vec3(0.0);',
    ...world.map((fn) => `  p = ${fn}(p, a, x);`),
    '  return p;',
    '}',
    `vec3 screen_${name}(vec3 s, Attribs a, inout Extra x) {`,
    ...clip.map((fn) => `  s = ${fn}(s, a, x);`),
    '  return s;',
    '}',
  ].join('\n');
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
    bound: pending.filter(([, e]) => !e.structural).map(([p]) => p),
    frames: setFrames,
  };
}

/**
 * The operators a set links, with their paths and ids: its own, or for `emitFrom(src)` first
 * the source set's world-stage operators at the source's paths (ADR-0026), plus the source's
 * own attributes so the copied operators find what they read.
 */
function expandEmitFrom(
  ctx: Ctx,
  name: string,
  set: ParticleSet,
  ops: readonly unknown[],
): {
  ops: { op: unknown; path: string; id: string }[];
  attributes: Readonly<Record<string, Ref<'attribute'>>>;
} | null {
  const base = `particles.${name}`;
  const isEmit = (op: unknown) => (op as { name?: unknown })?.name === EMIT_FROM;
  const own = ops.map((op, i) => ({ op, path: `${base}.position.${i}`, id: `op_${i}` }));
  const late = own.findIndex((o, i) => i > 0 && isEmit(o.op));
  if (late > 0) {
    ctx.errors.push({
      path: `${base}.position.${late}`,
      message: 'emitFrom must be first in the pipe',
    });
    return null;
  }
  if (!isEmit(ops[0])) return { ops: own, attributes: {} };
  const from = (ops[0] as { from?: unknown }).from;
  const path = `${base}.position.0`;
  const src = typeof from === 'string' ? ctx.scene.particles?.[from] : undefined;
  let problem: string | null = null;
  if (from === name) problem = "a set can't emit from itself";
  else if (src?.kind !== 'particles') problem = `unknown particle set "${String(from)}"`;
  else if (Array.isArray(src.position) && isEmit(src.position[0]))
    problem = `set "${from}" itself uses emitFrom; emit from the set it starts from`;
  if (problem || !src) {
    ctx.errors.push({ path, message: problem ?? 'unknown particle set' });
    return null;
  }
  const copied = (Array.isArray(src.position) ? src.position : [])
    .map((op, i) => ({ op, path: `particles.${from}.position.${i}`, id: `src_${i}` }))
    .filter((o) => stageOf(ctx, o.op) === 'world');
  return { ops: [...copied, ...own.slice(1)], attributes: src.attributes ?? {} };
}

function stageOf(ctx: Ctx, op: unknown): 'world' | 'clip' {
  const def = resolveRef(op, 'operator', '', ctx.scene, ctx.registry, []);
  return def?.stage === 'clip' ? 'clip' : 'world';
}

/** Buffers of a set, with the closures that generate their data from the scene seed. */
export function setBuffers(
  scene: Scene<unknown>,
  set: LinkedSet,
  out: BufferIR[],
  gen: Map<string, () => Float32Array>,
): AttributeIR[] {
  const seed = scene.seed ?? 1;
  const states: AttributeIR[] = set.sims.map((sm) => ({
    name: `state_${sm.name}`,
    buffer: '',
    size: 4,
    state: `state:${sm.name}`,
  }));
  return [
    ...states,
    ...set.attributes.map((a) => {
      const id = `${set.name}.${a.name}`;
      const key = hash(
        `${a.def.name}\u0000${JSON.stringify(a.values)}\u0000${set.count}\u0000${seed}\u0000${id}`,
      );
      if (!gen.has(id)) {
        out.push({ id, key, size: a.size, count: set.count });
        const generate = a.def.generate as (n: number, r: () => number, v: unknown) => Float32Array;
        gen.set(id, () =>
          generate(set.count, mulberry32(seedFor(seed, set.name, a.name)), a.values),
        );
      }
      return { name: a.name, buffer: id, size: a.size };
    }),
  ];
}

function header(scope: ProgramScope): string {
  const lines = ['#version 300 es', 'precision highp float;', 'precision highp int;'];
  for (const b of [...scope.builtins].sort())
    lines.push(`uniform ${b === 'uView' ? 'vec4' : 'float'} ${b};`);
  for (const u of [...scope.signals.values()].sort((a, b) => (a.uniform < b.uniform ? -1 : 1)))
    lines.push(`uniform ${u.type} ${u.uniform}${u.array > 0 ? `[${u.array}]` : ''};`);
  return lines.join('\n');
}

function signalsOf(...scopes: ProgramScope[]): SignalUniformIR[] {
  const all = new Map<string, SignalUniformIR>();
  for (const s of scopes) for (const [k, v] of s.signals) all.set(k, v);
  return [...all.values()];
}

// Resources a program of the set reads: every state of the set.
function stateReads(set: LinkedSet): string[] {
  return set.sims.map((sm) => `state:${sm.name}`);
}

function phasesOf(scope: ProgramScope): PhaseIR[] {
  return [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name }));
}

// The vertex prelude every particle program shares: attributes, Attribs, Extra, the pipe.
function vertexBody(set: LinkedSet, scope: ProgramScope, src: SourceBuilder): void {
  const attrs = [
    ...set.attributes.map((a) => ({ name: a.name, size: a.size })),
    ...set.sims.map((sm) => ({ name: `state_${sm.name}`, size: 4 as const })),
  ];
  if (attrs.length > 0)
    src.add(attrs.map((a) => `in ${GLSL_TYPE[a.size - 1]} a_${a.name};`).join('\n'));
  src.add(
    [
      'struct Attribs {',
      '  float index;',
      ...attrs.map((a) => `  ${GLSL_TYPE[a.size - 1]} ${a.name};`),
      '};',
      `Attribs readAttribs() { return Attribs(float(gl_VertexID)${attrs.map((a) => `, a_${a.name}`).join('')}); }`,
      EXTRA,
    ].join('\n'),
  );
  for (const s of set.structs) src.add(s);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const b of set.blocks) src.addMapped(b.code, b.path, b.plugin);
  src.add(set.position);
}

// `normal` stays in the vertex stage: the fragment stage rebuilds Extra with a zero normal (ADR-0044).
const EXTRA =
  'struct Extra { float intro; float highlight; float density; float life; vec3 normal; };';

/** Compile a `draw` pass: the set's pipe plus the look's size and colour chunks (glsl-linker spec). */
export function compileDraw(
  ctx: Ctx,
  ref: DrawRef,
  id: string,
  sets: ReadonlyMap<string, LinkedSet>,
  buffers: BufferIR[],
  gen: Map<string, () => Float32Array>,
): { pass: PassIR; program: ProgramIR } | null {
  const set = typeof ref.set === 'string' ? sets.get(ref.set) : undefined;
  if (!set) {
    // A set that failed to link was reported already; only report a missing one.
    if (typeof ref.set !== 'string' || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`,
      });
    return null;
  }
  const lookPath = `${id}.look`;
  const errors: Issue[] = [];
  const def = resolveRef(ref.look, 'look', lookPath, ctx.scene, ctx.registry, errors);
  if (!def) {
    ctx.errors.push(...errors);
    return null;
  }
  const values = valuesFor(ctx, def, ref.look, lookPath, errors);
  const fn = `look_${ident(def.name)}`;
  const vscope = cloneScope(set.scope);
  vscope.builtins.add('uView');
  const vlink = linkChunk(
    {
      def,
      path: lookPath,
      fn,
      uniform: 'u_look',
      attribs: true,
      source: def.vertex ?? '',
      warnUnused: false,
    },
    vscope,
  );
  const fscope = newScope(ctx.clockPhases, ctx.warnings);
  const flink = linkChunk(
    { def, path: lookPath, fn, uniform: 'u_look', source: def.fragment ?? '', warnUnused: false },
    fscope,
  );
  errors.push(...vscope.errors, ...fscope.errors);
  const have = new Set(['index', ...set.attributes.map((a) => a.name)]);
  for (const a of vlink.usedAttribs)
    if (!have.has(a))
      errors.push({
        path: lookPath,
        message: `reads attribute "${a}", which set "${set.name}" doesn't have`,
      });
  if (errors.length > 0) {
    ctx.errors.push(...errors);
    return null;
  }

  // One struct for both stages, so they declare the same uniform type.
  const used = [...new Set([...vlink.usedParams, ...flink.usedParams])];
  const usedSet = new Set(used);
  const struct = uniformStruct('look', def.params, used);
  const uniforms: UniformIR[] = [...set.uniforms];
  for (const key of Object.keys(def.params)) {
    const param = def.params[key] as Param;
    const path = `${lookPath}.${key}`;
    const uniform = usedSet.has(key) ? `u_look.${key}` : null;
    if (uniform) uniforms.push({ name: uniform, type: glslType(param) as UniformType, path });
    else if (glslType(param) !== null)
      ctx.warnings.push({ path, message: `${def.name}: param "${key}" is never read in GLSL` });
    ctx.params.set(path, {
      param,
      value: values[key],
      bindings: uniform ? [{ pass: id, uniform }] : [],
      target: values,
      key,
    });
  }
  bindSet(ctx, set, id);

  const hasJitter = set.attributes.some((a) => a.name === 'jitter');
  const densityPass = ctx.densities.get(set.name);
  const vs = new SourceBuilder();
  vs.add(header(vscope));
  if (densityPass) vs.add('uniform sampler2D uDensity;\nuniform float uDensityDecode;');
  vs.add('out float vDepth;\nout float vJitter;\nout vec4 vExtra;');
  vertexBody(set, vscope, vs);
  if (struct) vs.add(struct);
  vs.addMapped(vlink.code, lookPath, def.name);
  vs.add(
    [
      'void main() {',
      '  Attribs a = readAttribs();',
      '  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));',
      `  vec3 world = position_${set.name}(a, x);`,
      `  vec3 s = screen_${set.name}(world, a, x);`,
      '  vec4 clip = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);',
      densityPass
        ? '  x.density = texture(uDensity, clip.xy * 0.5 + 0.5).r * uDensityDecode;'
        : '  x.density = 0.0;',
      '  float depth = 0.5;',
      `  gl_PointSize = max(${fn}(world, a, x, depth), 0.0) * uView.w;`,
      '  gl_Position = clip;',
      '  vDepth = depth;',
      `  vJitter = ${hasJitter ? 'a.jitter' : '0.0'};`,
      '  vExtra = vec4(x.intro, x.highlight, x.density, x.life);',
      '}',
    ].join('\n'),
  );

  const fs = new SourceBuilder();
  fs.add(header(fscope));
  fs.add('in float vDepth;\nin float vJitter;\nin vec4 vExtra;\nout vec4 outColor;');
  fs.add(EXTRA);
  if (struct) fs.add(struct);
  for (const h of fscope.helperCode) fs.addMapped(h.code, h.path, h.plugin);
  fs.addMapped(flink.code, lookPath, def.name);
  fs.add(ENCODE_GLSL);
  fs.add(
    [
      'void main() {',
      '  vec2 coord = gl_PointCoord * 2.0 - 1.0;',
      `  vec4 c = ${fn}(vec2(coord.x, -coord.y), vDepth, vJitter, Extra(vExtra.x, vExtra.y, vExtra.z, vExtra.w, vec3(0.0)));`,
      `  ${writeColor(ctx.linear, 'c')}`,
      '}',
    ].join('\n'),
  );

  const vertex = vs.toString();
  const fragment = fs.toString();
  const program: ProgramIR = {
    id: hash(`${vertex}\u0000${fragment}`),
    lang: 'glsl300es',
    vertex,
    fragment,
    sourceMap: fs.map,
    vertexSourceMap: vs.map,
  };
  const pass: PassIR = {
    id,
    kind: 'draw',
    program: program.id,
    primitive: 'points',
    blend: 'premultiplied',
    uniforms,
    builtins: [...new Set([...vscope.builtins, ...fscope.builtins])]
      .filter((b) => !b.startsWith('uPhase_'))
      .sort(),
    phases: [
      ...new Map([...phasesOf(vscope), ...phasesOf(fscope)].map((p) => [p.uniform, p])).values(),
    ],
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: densityPass ? [...stateReads(set), `density:${set.name}`] : stateReads(set),
    writes: ['screen'],
    ...(densityPass ? { textures: [{ uniform: 'uDensity', target: `density:${set.name}` }] } : {}),
    signals: signalsOf(vscope, fscope),
  };
  return { pass, program };
}

/** A capture pass: `position_<set>()` into a transform-feedback buffer (ADR-0022). */
export function compileCapture(
  ctx: Ctx,
  set: LinkedSet,
  buffers: BufferIR[],
  gen: Map<string, () => Float32Array>,
  stage: 'world' | 'screen' = 'world',
): { pass: PassIR; program: ProgramIR } {
  const id = stage === 'world' ? `capture.${set.name}` : `capture.${set.name}.screen`;
  const scope = cloneScope(set.scope);
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add('out vec3 vCapture;');
  vertexBody(set, scope, vs);
  vs.add(
    [
      'void main() {',
      '  Attribs a = readAttribs();',
      '  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));',
      `  vCapture = position_${set.name}(a, x);`,
      stage === 'screen' ? `  vCapture = screen_${set.name}(vCapture, a, x);` : '',
      '  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);',
      '}',
    ].join('\n'),
  );
  const vertex = vs.toString();
  const fragment =
    '#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n';
  bindSet(ctx, set, id);
  const program: ProgramIR = {
    id: hash(`${vertex}\u0000${fragment}\u0000capture`),
    lang: 'glsl300es',
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ['vCapture'],
  };
  const pass: PassIR = {
    id,
    kind: 'capture',
    program: program.id,
    primitive: 'points',
    blend: 'none',
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith('uPhase_')).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [],
    signals: signalsOf(scope),
  };
  return { pass, program };
}

const FS_NONE =
  '#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n';

/**
 * A simulate pass: the set's pipe, then the simulation's step, written to the next state
 * buffer by transform feedback with rasterisation off (ADR-0024).
 */
export function compileSimulate(
  ctx: Ctx,
  set: LinkedSet,
  sim: SimLink,
  buffers: BufferIR[],
  gen: Map<string, () => Float32Array>,
): { pass: PassIR; program: ProgramIR; sim: SimUse } {
  const id = sim.path;
  const scope = cloneScope(set.scope);
  scope.builtins.add('uDt');
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add('out vec4 vNext;');
  vertexBody(set, scope, vs);
  vs.add(
    [
      'void main() {',
      '  Attribs a = readAttribs();',
      '  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));',
      `  vec3 world = position_${set.name}(a, x);`,
      `  vNext = ${sim.fn}(a.state_${sim.name}, a, world.xy, uDt);`,
      '  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);',
      '}',
    ].join('\n'),
  );
  const vertex = vs.toString();
  bindSet(ctx, set, id);
  const program: ProgramIR = {
    id: hash(`${vertex}\u0000${FS_NONE}\u0000simulate`),
    lang: 'glsl300es',
    vertex,
    fragment: FS_NONE,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ['vNext'],
  };
  const pass: PassIR = {
    id,
    kind: 'simulate',
    program: program.id,
    primitive: 'points',
    blend: 'none',
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith('uPhase_')).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [`state:${sim.name}`],
    state: `state:${sim.name}`,
    signals: signalsOf(scope),
  };
  const hooks = sim.def.hooks as SimulationHooks<unknown> | undefined;
  const use: SimUse = {
    name: sim.name,
    path: sim.path,
    pass: id,
    sleepWhen: typeof hooks?.sleepWhen === 'function' ? hooks.sleepWhen : undefined,
    ctx: { elapsed: 0, values: sim.values, signals: sim.signals },
  };
  return { pass, program, sim: use };
}

/** The state buffers of a set's simulations. */
export function setStates(set: LinkedSet): StateIR[] {
  return set.sims.map((sm) => ({
    id: `state:${sm.name}`,
    name: sm.name,
    set: set.name,
    count: set.count,
  }));
}

/**
 * A density pass: every particle of the set, after screen-stage operators, as a 1 px
 * point added into a small target (pass-graph spec, FR-041).
 */
export function compileDensity(
  ctx: Ctx,
  ref: DensityRef,
  id: string,
  sets: ReadonlyMap<string, LinkedSet>,
  buffers: BufferIR[],
  gen: Map<string, () => Float32Array>,
): { pass: PassIR; program: ProgramIR; target: TargetIR } | null {
  const set = typeof ref.set === 'string' ? sets.get(ref.set) : undefined;
  if (!set) {
    if (typeof ref.set !== 'string' || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`,
      });
    return null;
  }
  if (ctx.densities.get(set.name) !== id) {
    ctx.errors.push({ path: id, message: `set "${set.name}" already has a density pass` });
    return null;
  }
  const def = resolveRef(ref, 'pass', id, ctx.scene, ctx.registry, ctx.errors);
  if (!def) return null;
  const fatal: Issue[] = [];
  const values = valuesFor(ctx, def, ref, id, fatal);
  if (fatal.length > 0) {
    ctx.errors.push(...fatal);
    return null;
  }
  for (const key of Object.keys(def.params)) {
    ctx.params.set(`${id}.${key}`, {
      param: def.params[key] as Param,
      value: values[key],
      bindings: key === 'contribution' ? [{ pass: id, uniform: 'uContribution' }] : [],
      target: values,
      key,
    });
  }
  const scope = cloneScope(set.scope);
  scope.builtins.add('uView');
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vertexBody(set, scope, vs);
  vs.add(
    [
      'void main() {',
      '  Attribs a = readAttribs();',
      '  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));',
      `  vec3 s = screen_${set.name}(position_${set.name}(a, x), a, x);`,
      '  gl_Position = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);',
      '  gl_PointSize = 1.0;',
      '}',
    ].join('\n'),
  );
  const vertex = vs.toString();
  const fragment =
    '#version 300 es\nprecision highp float;\nuniform float uContribution;\nuniform float uDensityEncode;\nout vec4 o;\nvoid main() { o = vec4(uContribution * uDensityEncode, 0.0, 0.0, 0.0); }\n';
  bindSet(ctx, set, id);
  const program: ProgramIR = {
    id: hash(`${vertex}\u0000${fragment}`),
    lang: 'glsl300es',
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map,
  };
  const target: TargetIR = {
    id: `density:${set.name}`,
    // The same size on every tier: a smaller target piles the additive splats onto fewer
    // pixels and costs more GPU time, not less (M5 profile). Scenes can use tier() for it.
    size: Math.max(8, Math.round(values.size as number)),
    format: 'density',
  };
  const pass: PassIR = {
    id,
    kind: 'density',
    program: program.id,
    primitive: 'points',
    blend: 'none',
    uniforms: [
      ...set.uniforms,
      { name: 'uContribution', type: 'float', path: `${id}.contribution` },
    ],
    builtins: [...scope.builtins].filter((b) => !b.startsWith('uPhase_')).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [target.id],
    target: target.id,
    signals: signalsOf(scope),
  };
  return { pass, program, target };
}

// A set's params and outputs feed every pass that draws it (1:N bindings).
function bindSet(ctx: Ctx, set: LinkedSet, pass: string): void {
  const byPath = new Map(set.uniforms.map((u) => [u.path, u.name]));
  for (const path of set.bound) {
    const entry = ctx.params.get(path);
    const uniform = byPath.get(path);
    if (entry && uniform) entry.bindings.push({ pass, uniform });
  }
  for (const op of set.frames) op.passes.push(pass);
}
