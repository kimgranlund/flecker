import type { Tier } from '../types.js';

const TIER = Symbol.for('pp.tier');

/** A value per quality tier, made with `tier()`. */
export interface TierTable<T> {
  readonly [TIER]: true;
  readonly low: T;
  readonly medium: T;
  readonly high: T;
}

/**
 * A value that depends on the quality tier (FR-013, quality-tiers spec). Use it for a set's
 * `count` or any plugin param; the compiler picks the entry for the player's tier, and a
 * tier change recompiles with the new entry. Typed as `T` so it fits wherever `T` does.
 *
 * @example
 * ```ts
 * particles({ count: tier({ low: 25_000, medium: 45_000, high: 70_000 }), position })
 * ```
 */
export function tier<T>(table: { low: T; medium: T; high: T }): T {
  const t = { [TIER]: true, low: table.low, medium: table.medium, high: table.high };
  // JSON form: `{ "$tier": { low, medium, high } }`, revived by `loadScene` (FR-063).
  Object.defineProperty(t, 'toJSON', { value: () => ({ $tier: table }) });
  return t as TierTable<T> as T;
}

/** `v` resolved for `t`: a `tier()` table's entry, or `v` itself. */
export function byTier<T>(v: T, t: Tier): T {
  return v !== null && typeof v === 'object' && (v as Partial<TierTable<T>>)[TIER] === true
    ? (v as unknown as TierTable<T>)[t]
    : v;
}
