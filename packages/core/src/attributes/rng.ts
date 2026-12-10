import { hash } from '../compile/ir.js';

/** A seeded generator of floats in [0, 1). */
export type Rng = () => number;

/**
 * Mulberry32: a small, fast, seeded PRNG. Same seed, same sequence, in every engine
 * (ADR-0008).
 *
 * @example
 * ```ts
 * const rng = mulberry32(1);
 * rng(); // 0.6270739405881613, always
 * ```
 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The seed of one attribute of one set: `hash(sceneSeed, set, attribute)`, so changing one
 * set or attribute leaves the others' data unchanged (scene-api spec).
 */
export function seedFor(sceneSeed: number, set: string, attribute: string): number {
  return Number.parseInt(hash(`${sceneSeed}\u0000${set}\u0000${attribute}`), 16);
}

/** Element `i` (from 1) of the Halton sequence in `base`: a low-discrepancy value in [0, 1). */
export function halton(i: number, base: number): number {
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
