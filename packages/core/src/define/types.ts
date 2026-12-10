import type { Rng } from '../attributes/rng.js';
import type { ParamSchema, ValuesOf } from '../params/types.js';
import type { FrameValues, PhaseOptions } from '../types.js';

/** Extension points available so far (plugin-api spec). */
export type Kind =
  | 'shape'
  | 'operator'
  | 'helper'
  | 'layer'
  | 'pass'
  | 'attribute'
  | 'morph'
  | 'look'
  | 'simulation'
  | 'signal';

/** What a child spec may hold: a plugin kind, or `state` for a scene simulation (ADR-0024). */
export type ChildKind = Kind | 'state';

/**
 * Symbol under which a ref carries its definition (not serialised to JSON). A ref built in
 * code has it; one parsed from JSON does not, and is resolved through the registry.
 *
 * @example
 * ```ts
 * const def = (ref as { [DEF]?: Definition })[DEF] ?? registry.get(ref.name);
 * ```
 */
export const DEF: unique symbol = Symbol.for('pp.definition');

/**
 * Marks a definition as standard (shipped by `@flecker/core` or `@flecker/std`), which may use a
 * reserved `std/*` name. A guard against accidents, not misuse (ADR-0022).
 *
 * @example
 * ```ts
 * // How @flecker/std defines its plugins; scene authors never need it.
 * const sphere = defineShape({ ...def, [STD]: true });
 * ```
 */
export const STD: unique symbol = Symbol.for('pp.std');

/** Context a raw pass receives when it sets up its GL resources. */
export interface PassSetupContext<V> {
  readonly gl: WebGL2RenderingContext;
  readonly params: Readonly<V>;
}
/** Context a raw pass receives every frame. */
export interface PassExecuteContext<V, St> {
  readonly gl: WebGL2RenderingContext;
  readonly frame: FrameValues;
  readonly state: St;
  readonly params: Readonly<V>;
  /**
   * The framebuffer the pass is bound to and should draw into: the linear scene target on
   * `high` and `medium` (ADR-0007), `null` (the canvas) otherwise. Rebind it after drawing
   * into a target of your own.
   */
  readonly framebuffer: WebGLFramebuffer | null;
  /** Colour written here is linear, premultiplied; a present pass encodes it to sRGB. */
  readonly linear: boolean;
}
/** Context a raw pass receives when its GL resources must be released. */
export interface PassDisposeContext<St> {
  readonly gl: WebGL2RenderingContext;
  readonly state: St;
}

/** Hooks of a raw pass (FR-044): direct GL access inside the graph and lifecycle. */
export interface RawPassHooks<V, St> {
  /** Create GL resources. Runs at start-up and again after a context restore. */
  setup?(ctx: PassSetupContext<V>): St;
  /** Draw. Runs once per frame. */
  execute(ctx: PassExecuteContext<V, St>): void;
  /** Release what `setup` created. */
  dispose?(ctx: PassDisposeContext<St>): void;
}

/** Viewport values operator hooks see. */
export interface ViewInfo {
  /** Canvas size in CSS px. */
  readonly width: number;
  readonly height: number;
  /** `min(width, height)`. */
  readonly minSide: number;
  readonly dpr: number;
}

/** What an operator's `frame` hook receives once per frame (ADR-0021). */
export interface FrameContext<V> {
  /** Scene time and elapsed play time, in seconds. */
  readonly time: number;
  readonly elapsed: number;
  readonly view: ViewInfo;
  /** The operator's current param values. */
  readonly values: Readonly<V>;
  /** How many refs each `many` child holds. */
  readonly children: Readonly<Record<string, number>>;
  /** Particles in the set. */
  readonly count: number;
}

/** Hooks of an operator (ADR-0021). Both must be pure; `frame` must not allocate (NFR-006). */
export interface OperatorHooks<V> {
  /** Write the declared `outputs` into `out`; GLSL reads them as `$o.<name>`. */
  frame?(ctx: FrameContext<V>, out: Record<string, number>): void;
  /** Phases this operator adds to the clock, as `<set>.<name>`. */
  phases?(values: Readonly<V>): Record<string, PhaseOptions>;
}

/**
 * A named child a definition holds (ADR-0021): `sequence`'s shapes, `intro`'s field.
 * Kinds `state` and `signal` hold `state(name)` and `signal(name)` refs (ADR-0024).
 */
export interface ChildSpec {
  readonly kind: ChildKind;
  /** A list of refs, called with an index first. */
  readonly many?: boolean;
  /** Used when the scene leaves the child out. */
  readonly default?: Ref | StateRef | SignalRef;
  /** `signal` children: the signal definition expected, e.g. `std/pointerTrail`. */
  readonly type?: string;
}

/** A reference to the scene simulation `state.<name>` (ADR-0024). GLSL reads it as `$st.<child>`. */
export interface StateRef {
  readonly kind: 'state';
  readonly state: string;
}

/** A reference to the scene signal `signals.<name>` (ADR-0024). GLSL reads `$s.<child>.<field>`. */
export interface SignalRef {
  readonly kind: 'signal';
  readonly signal: string;
}

/** A signal uniform: a GLSL type, or an array of one (signals spec). */
export type SignalField =
  | 'float'
  | 'vec2'
  | 'vec3'
  | 'vec4'
  | { readonly type: 'float' | 'vec2' | 'vec3' | 'vec4'; readonly array: number };

/** What `enabled` sees (FR-034). */
export interface SignalEnv {
  /** `(hover: hover) and (pointer: fine)` matches. */
  readonly finePointer: boolean;
  readonly reducedMotion: boolean;
}

/** What signal hooks receive. One object is reused every frame. */
export interface SignalContext<V> {
  /** Elapsed seconds since the previous frame (not scene time); 0 when paused. */
  readonly dt: number;
  readonly elapsed: number;
  readonly view: ViewInfo;
  readonly values: Readonly<V>;
  readonly canvas: HTMLCanvasElement;
}

/** Hooks of a signal (signals spec). `update` must not allocate (NFR-006). */
export interface SignalHooks<V, St> {
  /** Whether to attach at all. Default: always. */
  enabled?(env: SignalEnv): boolean;
  /** Add passive listeners and preallocate; return the state the other hooks get. */
  attach?(ctx: SignalContext<V>): St;
  /** Write this frame's uniforms and CPU values in place. */
  update?(
    state: St,
    ctx: SignalContext<V>,
    uniforms: Readonly<Record<string, Float32Array>>,
    cpu: Record<string, number>,
  ): void;
  /** Remove listeners. */
  detach?(state: St): void;
}

/** What a simulation's `sleepWhen` sees (pass-graph spec). One object is reused every frame. */
export interface SleepContext<V> {
  readonly values: Readonly<V>;
  /** CPU values of the simulation's signal children, by child name. */
  readonly signals: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Elapsed play time in seconds. */
  readonly elapsed: number;
}

/** Hooks of a simulation. */
export interface SimulationHooks<V> {
  /** Return true to skip the simulate pass this frame; readers keep the last state (NFR-005). */
  sleepWhen?(ctx: SleepContext<V>): boolean;
}

/** Children a definition declares, by name. */
export type ChildSpecs = Readonly<Record<string, ChildSpec>>;

/** A plugin definition (FR-070): `define<Kind>({ name, params, glsl?, requires?, hooks? })`. */
export interface Definition<K extends Kind = Kind, S extends ParamSchema = ParamSchema> {
  readonly kind: K;
  /** Namespaced `scope/name`; `std/*` is reserved for built-ins. */
  readonly name: string;
  readonly params: S;
  /** GLSL chunk with linker placeholders (`$fn`, `$p.x`, `$helper(x)`, …). */
  readonly glsl?: string;
  /** Looks only: the vertex chunk (size and depth) and the fragment chunk (colour). */
  readonly vertex?: string;
  readonly fragment?: string;
  /** Shared GLSL helpers this chunk calls through `$helper(name)` (FR-073). */
  readonly requires?: readonly HelperLike[];
  /** Kind-specific hooks: raw passes put `setup`/`execute`/`dispose` here, operators `frame`/`phases`. */
  // biome-ignore lint/suspicious/noExplicitAny: hook state types vary per plugin
  readonly hooks?:
    | RawPassHooks<any, any>
    | OperatorHooks<any>
    | SignalHooks<any, any>
    | SimulationHooks<any>;
  /** Signals only: uniform layout from param values (signals spec). */
  // biome-ignore lint/suspicious/noExplicitAny: values are typed per plugin by defineSignal
  readonly uniforms?: (values: any) => Readonly<Record<string, SignalField>>;
  /** Signals only: CPU values and their defaults, kept while the signal is disabled. */
  readonly cpu?: Readonly<Record<string, number>>;
  /** Operators only: where in the pipe the operator applies. */
  readonly stage?: 'world' | 'clip';
  /** Child plugins this definition calls through `$c.<name>` (ADR-0021). */
  readonly children?: ChildSpecs;
  /** Operators only: values the `frame` hook writes, read as `$o.<name>`. */
  readonly outputs?: Readonly<Record<string, 'float' | 'int'>>;
  /** Attributes this chunk reads; added to the set unless it has them (plugin-api spec). */
  readonly attributes?: Readonly<Record<string, Ref<'attribute'>>>;
  /** Attributes only: components per particle (1–4). */
  readonly size?: 1 | 2 | 3 | 4;
  /** Attributes only: fill `count × size` floats from the seeded `rng` (ADR-0008). */
  // biome-ignore lint/suspicious/noExplicitAny: values are typed per plugin by defineAttribute
  readonly generate?: (count: number, rng: Rng, values: any) => Float32Array;
  /** Bump when a param's meaning changes (preset migration). */
  readonly version?: number;
  /** Set by standard plugins only (see `STD`). */
  readonly [STD]?: true;
}

/**
 * A use of a plugin inside a scene: plain data. `params` holds overrides of the plugin's
 * defaults and `children` its nested refs. JSON refs (without `[DEF]`) are resolved
 * through the registry.
 */
export interface Ref<K extends Kind = Kind, S extends ParamSchema = ParamSchema, Ch = unknown> {
  readonly kind: K;
  readonly name: string;
  readonly params: Partial<ValuesOf<S>>;
  readonly children?: Ch;
  readonly [DEF]?: Definition<K, S>;
}

type ChildRef<K extends ChildKind> = K extends 'state'
  ? StateRef
  : K extends 'signal'
    ? SignalRef
    : K extends Kind
      ? Ref<K>
      : never;
type ChildValue<C extends ChildSpec> = C['many'] extends true
  ? readonly ChildRef<C['kind']>[]
  : ChildRef<C['kind']>;

/** What a factory takes: param overrides plus children by name. */
export type FactoryInput<S extends ParamSchema, C extends ChildSpecs> = Partial<ValuesOf<S>> & {
  readonly [N in keyof C]?: ChildValue<C[N]>;
};

/** A plugin factory: call it with overrides (and children) to get a ref. */
export type Factory<
  K extends Kind,
  S extends ParamSchema,
  C extends ChildSpecs = Record<never, never>,
> = (<const O extends FactoryInput<S, C> = Record<never, never>>(
  overrides?: O & NoExtra<O, FactoryInput<S, C>>,
) => Ref<K, S, Pick<O, keyof C & keyof O>>) & { readonly definition: Definition<K, S> };

/** Rejects keys of `O` that `T` doesn't have (generic inference skips excess-property checks). */
type NoExtra<O, T> = { readonly [K in Exclude<keyof O, keyof T>]: never };

/** A helper, by factory or definition. */
export type HelperLike = Definition<'helper', ParamSchema> | Factory<'helper', ParamSchema>;

/** A layer ref, as used by `screen()`. */
export type LayerRef = Ref<'layer', ParamSchema>;

/** The built-in screen pass: full-screen layers composited in order (pass-graph spec). */
export interface ScreenRef<L extends readonly LayerRef[] = readonly LayerRef[]>
  extends Ref<'pass', Record<never, never>> {
  readonly name: 'std/screen';
  readonly layers: L;
}

/** The built-in draw pass: a particle set as points with a look (pass-graph spec). */
export interface DrawRef<L extends Ref<'look'> = Ref<'look'>>
  extends Ref<'pass', Record<never, never>> {
  readonly name: 'std/draw';
  /** Particle set name. */
  readonly set: string;
  readonly look: L;
}

/** The built-in density pass: a set's particles counted into a small target (pass-graph spec). */
export interface DensityRef extends Ref<'pass', ParamSchema> {
  readonly name: 'std/density';
  readonly set: string;
}

/** Any pass ref a scene can hold. */
export type PassRef = Ref<'pass', ParamSchema> | ScreenRef | DrawRef | DensityRef;

/** A simulation attached to a particle set: `simulate(set, sim)` in `scene.state` (ADR-0024). */
export interface SimulateRef<S extends Ref<'simulation'> = Ref<'simulation'>> {
  readonly kind: 'simulate';
  readonly set: string;
  readonly sim: S;
}

/** A particle set (scene-api spec): count, attributes and a position pipe. */
export interface ParticleSet<
  Ops extends readonly Ref<'operator'>[] = readonly Ref<'operator'>[],
  A extends Readonly<Record<string, Ref<'attribute'>>> = Readonly<Record<string, Ref<'attribute'>>>,
> {
  readonly kind: 'particles';
  /** Particles in the set (fixed until tier tables, FR-013). */
  readonly count: number;
  readonly attributes: A;
  readonly position: Ops;
}
