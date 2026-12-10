import type { Timeline } from '../compile/timeline.js';
import type { ParamSchema, ValueOf } from '../params/types.js';
import type { ClockOptions } from '../types.js';
import type {
  Definition,
  DensityRef,
  DrawRef,
  Factory,
  Kind,
  LayerRef,
  ParticleSet,
  PassRef,
  Ref,
  ScreenRef,
  SimulateRef,
} from './types.js';

type U2I<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;
type Flat<T> = { [K in keyof T]: T[K] } & {};
type Idx<T extends readonly unknown[]> = Exclude<keyof T, keyof unknown[]> & `${number}`;
type Prev = [never, 0, 1, 2, 3];
type SchemaPaths<S, Prefix extends string> = S extends ParamSchema
  ? { [K in keyof S & string as `${Prefix}.${K}`]: ValueOf<S[K]> }
  : never;
/** Paths of one ref: its params, then its children's, a few levels deep (ADR-0021). */
type RefPaths<R, Prefix extends string, D extends number = 3> = [D] extends [never]
  ? never
  : R extends Ref<Kind, infer S, infer Ch>
    ? SchemaPaths<S, Prefix> | ChildPaths<Ch, Prefix, Prev[D]>
    : never;
type ChildPaths<Ch, Prefix extends string, D extends number> = [D] extends [never]
  ? never
  : Ch extends object
    ? string extends keyof Ch
      ? never
      : {
          [N in keyof Ch & string]: Ch[N] extends readonly unknown[]
            ? { [J in Idx<Ch[N]>]: RefPaths<Ch[N][J], `${Prefix}.${N}.${J}`, D> }[Idx<Ch[N]>]
            : RefPaths<Ch[N], `${Prefix}.${N}`, D>;
        }[keyof Ch & string]
    : never;
type ListPaths<Rs extends readonly unknown[], Prefix extends string> = {
  [I in Idx<Rs>]: RefPaths<Rs[I], `${Prefix}.${I}`>;
}[Idx<Rs>];
type PassPaths<Ps extends readonly unknown[]> = {
  [I in Idx<Ps>]: Ps[I] extends ScreenRef<infer Ls>
    ? ListPaths<Ls, `passes.${I}.layers`>
    : Ps[I] extends DrawRef<infer L>
      ? RefPaths<L, `passes.${I}.look`>
      : Ps[I] extends DensityRef
        ? { [K in `passes.${I}.size` | `passes.${I}.contribution`]: number }
        : Ps[I] extends Ref<'pass', infer S>
          ? SchemaPaths<S, `passes.${I}`>
          : never;
}[Idx<Ps>];
type SetPaths<Pt> = {
  [N in keyof Pt & string]: Pt[N] extends ParticleSet<infer Ops, infer A>
    ?
        | ListPaths<Ops, `particles.${N}.position`>
        | { [K in keyof A & string]: RefPaths<A[K], `particles.${N}.attributes.${K}`> }[keyof A &
            string]
    : never;
}[keyof Pt & string];

/**
 * Param paths and value types of a scene, for type-checked `params.set` (NFR-050):
 * `passes.<i>.layers.<j>.<p>`, `passes.<i>.look.<p>`, `particles.<set>.position.<i>.<p>`
 * and children such as `particles.<set>.position.<i>.shapes.<j>.<p>`.
 */
export type ParamMap<
  Ps extends readonly unknown[],
  Pt = Record<never, never>,
  St = Record<never, never>,
  Sg = Record<never, never>,
> = [PassPaths<Ps> | SetPaths<Pt> | StatePaths<St> | SignalPaths<Sg>] extends [never]
  ? Record<never, never>
  : Flat<U2I<PassPaths<Ps> | SetPaths<Pt> | StatePaths<St> | SignalPaths<Sg>>>;
type StatePaths<St> = {
  [N in keyof St & string]: St[N] extends SimulateRef<infer S> ? RefPaths<S, `state.${N}`> : never;
}[keyof St & string];
type SignalPaths<Sg> = {
  [N in keyof Sg & string]: RefPaths<Sg[N], `signals.${N}`>;
}[keyof Sg & string];

/** A scene: plain data plus plugin refs (scene-api spec, M2 subset). `M` maps param paths to value types. */
export interface Scene<M = Record<string, unknown>> {
  readonly kind: 'scene';
  readonly version: 1;
  /** Optional scene name, such as `acme/hero`; presets name the scene they were saved from. */
  readonly name?: string;
  /** Seed of every attribute generator (ADR-0008). Default 1. */
  readonly seed: number;
  readonly clock: ClockOptions;
  /** Particle sets by name (FR-011). */
  readonly particles: Readonly<Record<string, ParticleSet>>;
  readonly passes: readonly PassRef[];
  /** Simulations by name, each attached to a set (ADR-0024). */
  readonly state: Readonly<Record<string, SimulateRef>>;
  /** Signals by name (signals spec). */
  readonly signals: Readonly<Record<string, Ref<'signal'>>>;
  /** Scene-local plugins, used before the global registry. */
  readonly plugins: readonly Definition[];
  /** Keyframes by param path, in scene time (FR-023, ADR-0035). */
  readonly timeline?: Timeline;
  /** Type-only: param paths → value types. */
  readonly __params?: M;
}

/** Input to `defineScene`. */
export interface SceneInput<
  Ps extends readonly PassRef[],
  Pt extends Readonly<Record<string, ParticleSet>> = Record<never, never>,
  St extends Readonly<Record<string, SimulateRef>> = Record<never, never>,
  Sg extends Readonly<Record<string, Ref<'signal'>>> = Record<never, never>,
> {
  name?: string;
  seed?: number;
  clock?: ClockOptions;
  particles?: Pt;
  passes?: Ps;
  state?: St;
  signals?: Sg;
  plugins?: readonly (Definition | Factory<Kind, ParamSchema>)[];
  /**
   * Keyframes by param path: `[time, value, ease?]` keys in scene time (FR-023, ADR-0035).
   * Value params only; colours mix in linear light.
   */
  timeline?: Timeline;
}

/**
 * Define a scene (scene-api spec). Param paths are typed from the passes you pass in.
 *
 * @example
 * ```ts
 * const scene = defineScene({ clock: { startOffset: 4 }, passes: [screen(disc())] });
 * player.params.set('passes.0.layers.0.radius', 40); // type-checked
 * ```
 */
export function defineScene<
  const Ps extends readonly PassRef[] = readonly [],
  const Pt extends Readonly<Record<string, ParticleSet>> = Record<never, never>,
  const St extends Readonly<Record<string, SimulateRef>> = Record<never, never>,
  const Sg extends Readonly<Record<string, Ref<'signal'>>> = Record<never, never>,
>(input: SceneInput<Ps, Pt, St, Sg> = {}): Scene<ParamMap<Ps, Pt, St, Sg>> {
  return Object.freeze({
    kind: 'scene' as const,
    version: 1 as const,
    ...(input.name === undefined ? {} : { name: input.name }),
    seed: input.seed ?? 1,
    particles: Object.freeze({ ...(input.particles ?? {}) }) as Readonly<
      Record<string, ParticleSet>
    >,
    clock: Object.freeze({ ...input.clock }),
    passes: Object.freeze([...(input.passes ?? [])]),
    state: Object.freeze({ ...(input.state ?? {}) }) as Readonly<Record<string, SimulateRef>>,
    signals: Object.freeze({ ...(input.signals ?? {}) }) as Readonly<Record<string, Ref<'signal'>>>,
    plugins: Object.freeze(
      (input.plugins ?? []).map((d) => ('definition' in d ? d.definition : d) as Definition),
    ),
    ...(input.timeline === undefined ? {} : { timeline: input.timeline }),
  });
}

export type { LayerRef };
