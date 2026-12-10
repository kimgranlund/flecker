import { p } from '../params/builders.js';
import type { ParamSchema, ValuesOf } from '../params/types.js';
import {
  type ChildSpecs,
  DEF,
  type Definition,
  type DensityRef,
  type DrawRef,
  type Factory,
  type HelperLike,
  type Kind,
  type LayerRef,
  type OperatorHooks,
  type ParticleSet,
  type RawPassHooks,
  type Ref,
  type ScreenRef,
  type SignalField,
  type SignalHooks,
  type SignalRef,
  type SimulateRef,
  type SimulationHooks,
  STD,
  type StateRef,
} from './types.js';

export function make<
  K extends Kind,
  S extends ParamSchema,
  C extends ChildSpecs = Record<never, never>,
>(def: Definition<K, S>): Factory<K, S, C> {
  const frozen = Object.freeze({ ...def, params: Object.freeze({ ...def.params }) }) as Definition<
    K,
    S
  >;
  const names = Object.keys(frozen.children ?? {});
  const factory = ((overrides: Record<string, unknown> = {}) => {
    const params: Record<string, unknown> = {};
    const children: Record<string, unknown> = {};
    for (const key of Object.keys(overrides)) {
      const v = overrides[key];
      if (names.includes(key)) children[key] = Array.isArray(v) ? Object.freeze([...v]) : v;
      else params[key] = v;
    }
    const ref: Record<string, unknown> = { kind: frozen.kind, name: frozen.name, params };
    if (Object.keys(children).length > 0) ref.children = Object.freeze(children);
    Object.defineProperty(ref, DEF, { value: frozen, enumerable: false });
    return Object.freeze(ref);
  }) as unknown as Factory<K, S, C>;
  Object.defineProperty(factory, 'definition', { value: frozen, enumerable: true });
  return factory;
}

interface ChunkInput<S extends ParamSchema> {
  name: string;
  /** Standard plugins only (`@flecker/std`): allows a `std/*` name. */
  [STD]?: true;
  params?: S;
  glsl: string;
  requires?: readonly HelperLike[];
  version?: number;
}

/**
 * Define a shape: `vec3 $fn(float r, float t, vec2 uv)` (plugin-api spec).
 *
 * @example
 * ```ts
 * const ring = defineShape({
 *   name: 'acme/ring',
 *   params: { tilt: p.angle(20) },
 *   glsl: `vec3 $fn(float r, float t, vec2 uv) { return vec3(r * cos(uv.x), r * sin(uv.x) * cos($p.tilt), 0.0); }`,
 * });
 * ```
 */
export function defineShape<S extends ParamSchema = Record<never, never>>(
  def: ChunkInput<S>,
): Factory<'shape', S> {
  return make({ ...def, kind: 'shape', params: def.params ?? ({} as S) });
}

/**
 * Define an operator: `vec3 $fn(vec3 p, Attribs a, inout Extra x)`, applied in pipe order.
 * It may hold child plugins (`$c.name(...)`), write per-frame `outputs` from `hooks.frame`
 * (`$o.name`), add clock phases from `hooks.phases` and declare the attributes it reads
 * (plugin-api spec, ADR-0021).
 *
 * @example
 * ```ts
 * const lift = defineOperator({
 *   name: 'acme/lift',
 *   params: { by: p.float(10, { unit: 'px' }) },
 *   glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p + vec3(0.0, $p.by, 0.0); }`,
 * });
 * pipe(shape(sphere()), lift({ by: 20 }));
 * ```
 */
export function defineOperator<
  S extends ParamSchema = Record<never, never>,
  const C extends ChildSpecs = Record<never, never>,
>(
  def: ChunkInput<S> & {
    stage?: 'world' | 'clip';
    children?: C;
    outputs?: Readonly<Record<string, 'float' | 'int'>>;
    attributes?: Readonly<Record<string, Ref<'attribute'>>>;
    hooks?: OperatorHooks<ValuesOf<S>>;
  },
): Factory<'operator', S, C> {
  return make({
    ...def,
    kind: 'operator',
    params: def.params ?? ({} as S),
    stage: def.stage ?? 'world',
  });
}

/**
 * Define a morph: `vec3 $fn(vec3 a, vec3 b, float k)` blends two positions as `k` goes 0→1
 * (plugin-api spec). `sequence` takes one as its `morph` child.
 *
 * @example
 * ```ts
 * const lerp = defineMorph({ name: 'acme/lerp', glsl: `vec3 $fn(vec3 a, vec3 b, float k) { return mix(a, b, k); }` });
 * ```
 */
export function defineMorph<S extends ParamSchema = Record<never, never>>(
  def: ChunkInput<S>,
): Factory<'morph', S> {
  return make({ ...def, kind: 'morph', params: def.params ?? ({} as S) });
}

/**
 * Define a look for `draw` passes (plugin-api spec). `vertex` is
 * `float $fn(vec3 world, Attribs a, Extra x, out float depth)` and returns the point size in
 * CSS px; `fragment` is `vec4 $fn(vec2 coord, float depth, float jitter, Extra x)` and
 * returns premultiplied linear colour, with `coord` −1…1 across the point.
 *
 * @example
 * ```ts
 * const dot = defineLook({
 *   name: 'acme/dot',
 *   params: { size: p.float(3, { unit: 'px' }), color: p.color('#5E8484') },
 *   vertex: `float $fn(vec3 world, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }`,
 *   fragment: `vec4 $fn(vec2 c, float depth, float jitter, Extra x) { float m = step(dot(c, c), 1.0); return vec4($p.color * m, m); }`,
 * });
 * ```
 */
export function defineLook<S extends ParamSchema = Record<never, never>>(def: {
  name: string;
  params?: S;
  vertex: string;
  fragment: string;
  requires?: readonly HelperLike[];
  version?: number;
  [STD]?: true;
}): Factory<'look', S> {
  return make({ ...def, kind: 'look', params: def.params ?? ({} as S) });
}

/**
 * Define a shared GLSL helper, included once however many chunks use it (FR-073).
 *
 * @example
 * ```ts
 * const rotateY = defineHelper({ name: 'acme/rotateY', glsl: `vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }` });
 * ```
 */
export function defineHelper(
  def: Omit<ChunkInput<Record<never, never>>, 'params'>,
): Factory<'helper', Record<never, never>> {
  return make({ ...def, kind: 'helper', params: {} });
}

/**
 * Define a layer for `screen()` passes: `vec4 $fn(vec2 p)`, where `p` is in CSS px from
 * the canvas centre (y up) and the result is premultiplied linear colour.
 *
 * @example
 * ```ts
 * const disc = defineLayer({
 *   name: 'acme/disc',
 *   params: { radius: p.float(80, { min: 0 }), color: p.color('#5E8484') },
 *   glsl: `vec4 $fn(vec2 p) { float a = step(length(p), $p.radius); return vec4($p.color * a, a); }`,
 * });
 * ```
 */
export function defineLayer<S extends ParamSchema = Record<never, never>>(
  def: ChunkInput<S>,
): Factory<'layer', S> {
  return make({ ...def, kind: 'layer', params: def.params ?? ({} as S) });
}

/**
 * Define a raw pass: direct GL access in `hooks` (FR-044, FR-070). GL resources made in
 * `setup` are re-created after a context restore and released in `dispose`.
 *
 * @example
 * ```ts
 * const clear = definePass({
 *   name: 'acme/clear',
 *   params: { level: p.float(0.5, { min: 0, max: 1 }) },
 *   hooks: {
 *     execute: ({ gl, params }) => {
 *       gl.clearColor(params.level, params.level, params.level, 1);
 *       gl.clear(gl.COLOR_BUFFER_BIT);
 *     },
 *   },
 * });
 * ```
 */
export function definePass<S extends ParamSchema = Record<never, never>, St = undefined>(def: {
  name: string;
  params?: S;
  hooks: RawPassHooks<ValuesOf<S>, St>;
  version?: number;
}): Factory<'pass', S> {
  return make({ ...def, kind: 'pass', params: def.params ?? ({} as S) });
}

const SCREEN = Object.freeze({
  kind: 'pass',
  name: 'std/screen',
  params: Object.freeze({}),
}) as Definition<'pass', Record<never, never>>;

const DRAW = Object.freeze({
  kind: 'pass',
  name: 'std/draw',
  params: Object.freeze({}),
}) as Definition<'pass', Record<never, never>>;

const DENSITY_PARAMS = {
  /** Side of the square density texture, in texels; it keeps this size on every tier. */
  size: p.int(128, { min: 8, max: 1024, structural: true }),
  /** Amount each particle adds to the density where it lands. */
  contribution: p.float(0.07, { min: 0 }),
};

const DENSITY = Object.freeze({
  kind: 'pass',
  name: 'std/density',
  params: Object.freeze(DENSITY_PARAMS),
}) as Definition<'pass', typeof DENSITY_PARAMS>;

/** The built-in definitions, looked up before the registry. */
export const BUILTINS: ReadonlyMap<string, Definition> = new Map<string, Definition>([
  [SCREEN.name, SCREEN],
  [DRAW.name, DRAW],
  [DENSITY.name, DENSITY],
]);

/**
 * Count a set's particles into a small additive target (pass-graph spec, FR-041). Draws of
 * the set read it as `x.density`. Params live at `passes.<i>.size` and `passes.<i>.contribution`.
 *
 * @example
 * ```ts
 * passes: [density('main', { contribution: 0.07 }), draw('main', depthPoint())]
 * ```
 */
export function density(
  set: string,
  params: { size?: number; contribution?: number } = {},
): DensityRef {
  const ref = { kind: 'pass' as const, name: 'std/density' as const, params: { ...params }, set };
  Object.defineProperty(ref, DEF, { value: DENSITY, enumerable: false });
  return Object.freeze(ref);
}

/**
 * Define a simulation: per-particle `vec4` state updated every frame (FR-030, ADR-0024).
 * `glsl` is `vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt)`, where `s` is the particle's
 * position in CSS px from the canvas centre and `dt` elapsed seconds. Attach it with
 * `simulate(set, sim)` in `scene.state`; plugins read it through a `state(name)` child.
 *
 * @example
 * ```ts
 * const fade = defineSimulation({
 *   name: 'acme/fade',
 *   params: { rate: p.float(1) },
 *   glsl: `vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) { return prev * exp(-$p.rate * dt); }`,
 * });
 * ```
 */
export function defineSimulation<
  S extends ParamSchema = Record<never, never>,
  const C extends ChildSpecs = Record<never, never>,
>(
  def: ChunkInput<S> & {
    children?: C;
    attributes?: Readonly<Record<string, Ref<'attribute'>>>;
    hooks?: SimulationHooks<ValuesOf<S>>;
  },
): Factory<'simulation', S, C> {
  return make({ ...def, kind: 'simulation', params: def.params ?? ({} as S) });
}

/**
 * Define a signal: page input turned into uniforms once per frame (FR-033, FR-035, signals
 * spec). `uniforms` gives the layout from param values; `update` writes the arrays in place.
 *
 * @example
 * ```ts
 * const level = defineSignal({
 *   name: 'acme/level',
 *   uniforms: () => ({ value: 'float' }),
 *   hooks: { update: (_s, ctx, u) => { u.value[0] = Math.sin(ctx.elapsed); } },
 * });
 * ```
 */
export function defineSignal<S extends ParamSchema = Record<never, never>, St = undefined>(def: {
  name: string;
  params?: S;
  uniforms: (values: ValuesOf<S>) => Readonly<Record<string, SignalField>>;
  cpu?: Readonly<Record<string, number>>;
  hooks?: SignalHooks<ValuesOf<S>, St>;
  version?: number;
  [STD]?: true;
}): Factory<'signal', S> {
  return make({ ...def, kind: 'signal', params: def.params ?? ({} as S) });
}

/**
 * Attach a simulation to a particle set (ADR-0024). Use it in `scene.state`; its params
 * live at `state.<name>.<param>`.
 *
 * @example
 * ```ts
 * defineScene({ state: { scatter: simulate('main', scatter({ trail: signal('pointer') })) } });
 * ```
 */
export function simulate<const S extends Ref<'simulation'>>(set: string, sim: S): SimulateRef<S> {
  return Object.freeze({ kind: 'simulate' as const, set, sim });
}

/**
 * Refer to the scene simulation `state.<name>` from a plugin's `state` child.
 *
 * @example
 * ```ts
 * pipe(shape(sphere()), displace({ by: state('scatter') }))
 * ```
 */
export function state(name: string): StateRef {
  return Object.freeze({ kind: 'state' as const, state: name });
}

/**
 * Refer to the scene signal `signals.<name>` from a plugin's `signal` child.
 *
 * @example
 * ```ts
 * scatter({ trail: signal('pointer') })
 * ```
 */
export function signal(name: string): SignalRef {
  return Object.freeze({ kind: 'signal' as const, signal: name });
}

/**
 * A full-screen pass that composites `layer` plugins in order, later layers on top.
 *
 * @example
 * ```ts
 * const scene = defineScene({ passes: [screen(disc(), disc({ radius: 20 }))] });
 * ```
 */
export function screen<const L extends readonly LayerRef[]>(...layers: L): ScreenRef<L> {
  const ref = {
    kind: 'pass' as const,
    name: 'std/screen' as const,
    params: {},
    layers: Object.freeze([...layers]) as unknown as L,
  };
  Object.defineProperty(ref, DEF, { value: SCREEN, enumerable: false });
  return Object.freeze(ref);
}

/**
 * Draw a particle set as points with a look (pass-graph spec). Look params live at
 * `passes.<i>.look.<name>`.
 *
 * @example
 * ```ts
 * defineScene({ particles: { main }, passes: [draw('main', flatPoint({ color: '#5E8484' }))] });
 * ```
 */
export function draw<const L extends Ref<'look'>>(set: string, look: L): DrawRef<L> {
  const ref = { kind: 'pass' as const, name: 'std/draw' as const, params: {}, set, look };
  Object.defineProperty(ref, DEF, { value: DRAW, enumerable: false });
  return Object.freeze(ref);
}

/**
 * Compose operators into a position pipe, applied in order (FR-017).
 *
 * @example
 * ```ts
 * pipe(sequence([shell(), braid()]), scale(0.48, { of: 'minSide' }))
 * ```
 */
/** Name `emitFrom` refs carry; the compiler expands them (ADR-0026). */
export const EMIT_FROM = 'core/emitFrom';

/**
 * Start a pipe from another set's world-stage operators, run on this set's own attributes
 * (FR-018, ADR-0026): the set lies on the source's shape and follows its params, but not
 * its screen-stage operators such as `displace`. Must be first in the pipe.
 *
 * @example
 * ```ts
 * sparks: particles({ count: 4000, position: pipe(emitFrom('main'), drift()) })
 * ```
 */
export function emitFrom(set: string): Ref<'operator', Record<never, never>> {
  return Object.freeze({ kind: 'operator' as const, name: EMIT_FROM, params: {}, from: set });
}

/**
 * A particle set's position pipe (FR-011): operators applied in order, each to the position
 * the one before it made. The first is usually `shape` (or `emitFrom`).
 *
 * @example
 * ```ts
 * particles({ count: 20000, position: pipe(shape(sphere()), scale(240), repel(signal('pointer'))) })
 * ```
 */
export function pipe<const Ops extends readonly Ref<'operator'>[]>(...ops: Ops): Ops {
  return Object.freeze([...ops]) as unknown as Ops;
}

/**
 * A particle set (FR-011): `count` particles, their attributes and a position pipe.
 * Every set gets `uv` (Halton × 2π) and `jitter` (random) unless it names its own, and
 * `index` is always available (scene-api spec).
 *
 * @example
 * ```ts
 * const main = particles({ count: 70_000, position: pipe(shape(sphere()), scale(200)) });
 * ```
 */
export function particles<
  const Ops extends readonly Ref<'operator'>[],
  const A extends Readonly<Record<string, Ref<'attribute'>>> = Record<never, never>,
>(set: { count: number; attributes?: A; position: Ops }): ParticleSet<Ops, A> {
  return Object.freeze({
    kind: 'particles' as const,
    count: set.count,
    attributes: Object.freeze({ ...(set.attributes ?? ({} as A)) }),
    position: Object.freeze([...set.position]) as unknown as Ops,
  });
}
