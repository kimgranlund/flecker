import { make } from '../define/define.js';
import { type Factory, STD } from '../define/types.js';
import { p } from '../params/builders.js';
import type { ParamSchema, ValuesOf } from '../params/types.js';
import type { Rng } from './rng.js';
import { halton as haltonAt } from './rng.js';

/**
 * Define an attribute generator (FR-012): `size` floats per particle, filled from a seeded
 * `rng`. Read in GLSL as `$a.<name>`, where the name is the key the set gives it.
 *
 * @example
 * ```ts
 * const ramp = defineAttribute({
 *   name: 'acme/ramp',
 *   size: 1,
 *   generate: (count) => Float32Array.from({ length: count }, (_, i) => i / count),
 * });
 * particles({ count: 1000, attributes: { t: ramp() }, position: pipe(...) });
 * ```
 */
export function defineAttribute<S extends ParamSchema = Record<never, never>>(def: {
  name: string;
  size: 1 | 2 | 3 | 4;
  params?: S;
  generate: (count: number, rng: Rng, values: ValuesOf<S>) => Float32Array;
  version?: number;
  [STD]?: true;
}): Factory<'attribute', S> {
  return make({ ...def, kind: 'attribute', params: def.params ?? ({} as S) });
}

const TAU = Math.PI * 2;

/**
 * Halton(2), Halton(3), scaled: a low-discrepancy 2D sequence, the default `uv` (FR-012).
 * Deterministic; the seed doesn't change it.
 *
 * @example
 * ```ts
 * attributes: { uv: halton({ scale: [Math.PI * 2, Math.PI] }) }
 * ```
 */
export const halton = defineAttribute({
  [STD]: true,
  name: 'std/halton',
  size: 2,
  params: {
    /** Multipliers for the two sequence values, which lie in [0, 1). */
    scale: p.vec2([TAU, TAU]),
  },
  generate(count, _rng, { scale }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = haltonAt(i + 1, 2) * scale[0];
      out[i * 2 + 1] = haltonAt(i + 1, 3) * scale[1];
    }
    return out;
  },
});

/**
 * One uniform random value per particle in `[min, max)`, the default `jitter` (FR-012).
 *
 * @example
 * ```ts
 * attributes: { phase: random({ max: Math.PI * 2 }) }
 * ```
 */
export const random = defineAttribute({
  [STD]: true,
  name: 'std/random',
  size: 1,
  params: {
    /** Lowest value, inclusive. */
    min: p.float(0),
    /** Highest value, exclusive. */
    max: p.float(1),
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = min + rng() * (max - min);
    return out;
  },
});

/**
 * Two uniform random values per particle in `[min, max)` each (FR-012).
 *
 * @example
 * ```ts
 * attributes: { home: random2() }
 * ```
 */
export const random2 = defineAttribute({
  [STD]: true,
  name: 'std/random2',
  size: 2,
  params: {
    /** Lowest value of each component, inclusive. */
    min: p.vec2([0, 0]),
    /** Highest value of each component, exclusive. */
    max: p.vec2([1, 1]),
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = min[0] + rng() * (max[0] - min[0]);
      out[i * 2 + 1] = min[1] + rng() * (max[1] - min[1]);
    }
    return out;
  },
});

/**
 * A random direction per particle, uniform on the unit sphere (FR-012).
 *
 * @example
 * ```ts
 * attributes: { dir: unitVector() }
 * ```
 */
export const unitVector = defineAttribute({
  [STD]: true,
  name: 'std/unitVector',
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
  },
});
