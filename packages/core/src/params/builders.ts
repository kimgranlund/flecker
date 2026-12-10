import type {
  AngleParam,
  BoolParam,
  ColorParam,
  CountParam,
  EnumParam,
  FloatParam,
  IntParam,
  ParamCommon,
  RefParam,
  TextParam,
  Vec2,
  Vec3,
  Vec4,
  VecParam,
} from './types.js';

type Opts<P> = Omit<P, 'type' | 'default'>;

/**
 * Param builders: every tunable value is a typed param with a default, range and
 * metadata (FR-060, ADR-0006, ADR-0012).
 *
 * @example
 * ```ts
 * const params = {
 *   radius: p.float(80, { min: 0, max: 400, unit: 'px' }),
 *   color: p.color('#5E8484'),
 *   mode: p.enum(['fill', 'ring'], 'fill'),
 * };
 * ```
 */
export const p = {
  float: (d: number, o: Opts<FloatParam> = {}): FloatParam => ({ ...o, type: 'float', default: d }),
  int: (d: number, o: Opts<IntParam> = {}): IntParam => ({ ...o, type: 'int', default: d }),
  bool: (d: boolean, o: ParamCommon = {}): BoolParam => ({ ...o, type: 'bool', default: d }),
  vec2: (d: Vec2, o: Opts<VecParam<Vec2>> = {}): VecParam<Vec2> => ({
    ...o,
    type: 'vec2',
    default: d,
  }),
  vec3: (d: Vec3, o: Opts<VecParam<Vec3>> = {}): VecParam<Vec3> => ({
    ...o,
    type: 'vec3',
    default: d,
  }),
  vec4: (d: Vec4, o: Opts<VecParam<Vec4>> = {}): VecParam<Vec4> => ({
    ...o,
    type: 'vec4',
    default: d,
  }),
  color: (hex: string, o: Opts<ColorParam> = {}): ColorParam => ({
    ...o,
    type: 'color',
    default: hex,
  }),
  enum: <const V extends string>(
    values: readonly V[],
    d: V,
    o: ParamCommon = {},
  ): EnumParam<V> => ({
    ...o,
    type: 'enum',
    values,
    default: d,
  }),
  angle: (degrees: number, o: Opts<AngleParam> = {}): AngleParam => ({
    ...o,
    type: 'angle',
    default: degrees,
  }),
  count: (d: number, o: Opts<CountParam> = {}): CountParam => ({
    ...o,
    type: 'count',
    default: d,
    structural: true,
  }),
  /** A string such as a word to sample; structural, so a change rebuilds (ADR-0033). */
  text: (d: string, o: Opts<TextParam> = {}): TextParam => ({
    ...o,
    type: 'text',
    default: d,
    structural: true,
  }),
  ref: <R>(refKind: string, d: R, o: ParamCommon = {}): RefParam<R> => ({
    ...o,
    type: 'ref',
    refKind,
    default: d,
    structural: true,
  }),
};
