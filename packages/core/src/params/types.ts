/** Unit hint for numeric params (UI and docs only). */
export type Unit = 'px' | 's' | 'rad' | 'ratio';

/** Options every param accepts. */
export interface ParamCommon {
  readonly label?: string;
  readonly group?: string;
  readonly description?: string;
  readonly hidden?: boolean;
  /** Changing this param recompiles instead of updating a uniform. */
  readonly structural?: boolean;
}

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type Vec4 = readonly [number, number, number, number];

export interface FloatParam extends ParamCommon {
  readonly type: 'float';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: Unit;
}
export interface IntParam extends ParamCommon {
  readonly type: 'int';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
}
export interface BoolParam extends ParamCommon {
  readonly type: 'bool';
  readonly default: boolean;
}
export interface VecParam<T extends Vec2 | Vec3 | Vec4> extends ParamCommon {
  readonly type: 'vec2' | 'vec3' | 'vec4';
  readonly default: T;
  readonly min?: number | T;
  readonly max?: number | T;
}
export interface ColorParam extends ParamCommon {
  readonly type: 'color';
  /** sRGB hex: `#rgb`, `#rrggbb` or, with `alpha`, `#rrggbbaa`. */
  readonly default: string;
  readonly alpha?: boolean;
}
export interface EnumParam<V extends string> extends ParamCommon {
  readonly type: 'enum';
  readonly values: readonly V[];
  readonly default: V;
}
export interface AngleParam extends ParamCommon {
  readonly type: 'angle';
  /** Degrees; the uniform is radians. */
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
}
export interface CountParam extends ParamCommon {
  readonly type: 'count';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
}
/** A string, such as a word to sample (ADR-0033). Structural: it has no uniform. */
export interface TextParam extends ParamCommon {
  readonly type: 'text';
  readonly default: string;
  /** Longer strings are cut to this many characters (reported as clamped). Default 64. */
  readonly maxLength?: number;
}
export interface RefParam<R = unknown> extends ParamCommon {
  readonly type: 'ref';
  readonly refKind: string;
  readonly default: R;
}

/** Any param. */
export type Param =
  | FloatParam
  | IntParam
  | BoolParam
  | VecParam<Vec2>
  | VecParam<Vec3>
  | VecParam<Vec4>
  | ColorParam
  // biome-ignore lint/suspicious/noExplicitAny: any enum value set
  | EnumParam<any>
  | AngleParam
  | CountParam
  | TextParam
  | RefParam;

/** A plugin's or scene's params, by name. */
export type ParamSchema = Readonly<Record<string, Param>>;

/** The authored value type of a param. */
export type ValueOf<P> = P extends { readonly default: infer T } ? T : never;

/** Authored values for a schema. */
export type ValuesOf<S extends ParamSchema> = { -readonly [K in keyof S]: ValueOf<S[K]> };
