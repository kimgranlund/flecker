import { parseHex, srgbToLinear } from './color.js';
import type { Param } from './types.js';

/** Result of checking a value against a param (FR-064). */
export type Coerced =
  | { readonly ok: true; readonly value: unknown; readonly clamped: boolean }
  | { readonly ok: false; readonly reason: string };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function clamp(v: number, min: number | undefined, max: number | undefined): number {
  if (min !== undefined && v < min) return min;
  if (max !== undefined && v > max) return max;
  return v;
}

/**
 * Check `value` against `param`: numbers are clamped into range (reported as `clamped`),
 * wrong types are rejected. Never throws.
 */
export function coerce(param: Param, value: unknown): Coerced {
  switch (param.type) {
    case 'float':
    case 'angle':
    case 'int':
    case 'count': {
      if (!isNum(value))
        return { ok: false, reason: `expected a finite number, got ${describe(value)}` };
      const v = param.type === 'int' || param.type === 'count' ? Math.round(value) : value;
      const c = clamp(v, param.min, param.max);
      return { ok: true, value: c, clamped: c !== value };
    }
    case 'bool':
      return typeof value === 'boolean'
        ? { ok: true, value, clamped: false }
        : { ok: false, reason: `expected a boolean, got ${describe(value)}` };
    case 'vec2':
    case 'vec3':
    case 'vec4': {
      const n = Number(param.type[3]);
      if (!Array.isArray(value) || value.length !== n || !value.every(isNum)) {
        return { ok: false, reason: `expected ${n} finite numbers, got ${describe(value)}` };
      }
      let clamped = false;
      const out = value.map((x: number, i: number) => {
        const min = typeof param.min === 'number' ? param.min : param.min?.[i];
        const max = typeof param.max === 'number' ? param.max : param.max?.[i];
        const c = clamp(x, min, max);
        if (c !== x) clamped = true;
        return c;
      });
      return { ok: true, value: out, clamped };
    }
    case 'color':
      if (typeof value !== 'string' || !parseHex(value)) {
        return { ok: false, reason: `expected an sRGB hex colour, got ${describe(value)}` };
      }
      if (!param.alpha && value.length !== 4 && value.length !== 7) {
        return { ok: false, reason: `expected #rgb or #rrggbb (no alpha), got ${value}` };
      }
      return { ok: true, value, clamped: false };
    case 'enum':
      return (param.values as readonly unknown[]).includes(value)
        ? { ok: true, value, clamped: false }
        : {
            ok: false,
            reason: `expected one of ${param.values.join(', ')}, got ${describe(value)}`,
          };
    case 'text': {
      if (typeof value !== 'string')
        return { ok: false, reason: `expected a string, got ${describe(value)}` };
      const max = param.maxLength ?? 64;
      return value.length > max
        ? { ok: true, value: value.slice(0, max), clamped: true }
        : { ok: true, value, clamped: false };
    }
    case 'ref':
      return value !== null && typeof value === 'object'
        ? { ok: true, value, clamped: false }
        : { ok: false, reason: `expected a plugin reference, got ${describe(value)}` };
  }
}

function describe(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `an array of ${v.length}`;
  return String(v);
}

/** GLSL type of a param's uniform, or `null` for structural params. */
export function glslType(param: Param): string | null {
  switch (param.type) {
    case 'float':
    case 'angle':
      return 'float';
    case 'int':
    case 'enum':
      return 'int';
    case 'bool':
      return 'bool';
    case 'vec2':
    case 'vec3':
    case 'vec4':
      return param.type;
    case 'color':
      return param.alpha ? 'vec4' : 'vec3';
    default:
      return null;
  }
}

/** Number of components in a param's uniform. */
export function uniformSize(param: Param): number {
  switch (param.type) {
    case 'vec2':
      return 2;
    case 'vec3':
      return 3;
    case 'vec4':
      return 4;
    case 'color':
      return param.alpha ? 4 : 3;
    default:
      return 1;
  }
}

/** Write a coerced value's uniform data into `out` (linear colour, radians, enum index). */
export function writeUniform(param: Param, value: unknown, out: Float32Array | Int32Array): void {
  switch (param.type) {
    case 'float':
    case 'int':
      out[0] = value as number;
      return;
    case 'angle':
      out[0] = ((value as number) * Math.PI) / 180;
      return;
    case 'bool':
      out[0] = value ? 1 : 0;
      return;
    case 'enum':
      out[0] = (param.values as readonly unknown[]).indexOf(value);
      return;
    case 'vec2':
    case 'vec3':
    case 'vec4':
      out.set(value as number[]);
      return;
    case 'color': {
      const c = parseHex(value as string) ?? [0, 0, 0, 1];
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

/** Whether a param's uniform uses integer storage. */
export function isIntUniform(param: Param): boolean {
  return param.type === 'int' || param.type === 'enum' || param.type === 'bool';
}
