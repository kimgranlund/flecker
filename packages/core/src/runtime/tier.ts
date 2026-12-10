import type { Tier } from '../types.js';

/** What the tier probe looks at (quality-tiers spec). Every field but `maxTextureSize` is optional. */
export interface ProbeInput {
  readonly maxTextureSize: number;
  readonly cores?: number | undefined;
  /** `navigator.deviceMemory`, in GB (Chromium only). */
  readonly memory?: number | undefined;
  /** A coarse primary pointer on a screen whose short side is under 500 CSS px. */
  readonly smallTouch?: boolean | undefined;
  /** `navigator.connection.saveData` or `prefers-reduced-data: reduce`. */
  readonly saveData?: boolean | undefined;
}

const ORDER: readonly Tier[] = ['low', 'medium', 'high'];

/** The lower of two tiers. */
export function minTier(a: Tier, b: Tier): Tier {
  return ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b;
}

/** The next tier down, or `null` from `low`. */
export function stepDown(t: Tier): Tier | null {
  const i = ORDER.indexOf(t);
  return i > 0 ? (ORDER[i - 1] as Tier) : null;
}

/** Pick a tier from device capabilities (quality-tiers spec probe table). */
export function probeTier(input: ProbeInput): Tier {
  let t: Tier = 'high';
  if (
    (input.cores !== undefined && input.cores <= 4) ||
    (input.memory !== undefined && input.memory <= 4) ||
    input.smallTouch === true
  ) {
    t = 'medium';
  }
  if (input.maxTextureSize < 2048 || input.saveData === true) t = 'low';
  return t;
}

/** Read the probe's inputs from the browser. */
export function browserProbe(maxTextureSize: number): ProbeInput {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  return {
    maxTextureSize,
    cores: nav.hardwareConcurrency || undefined,
    memory: nav.deviceMemory,
    smallTouch: mq('(pointer: coarse)') && Math.min(screen.width, screen.height) < 500,
    saveData: nav.connection?.saveData === true || mq('(prefers-reduced-data: reduce)'),
  };
}

/** Per-tier runtime settings (quality-tiers spec "What tiers change"). */
export const TIER_SETTINGS: Readonly<
  Record<
    Tier,
    { readonly dprCap: number; readonly startupMs: number; readonly backgroundMs: number }
  >
> = {
  high: { dprCap: Number.POSITIVE_INFINITY, startupMs: 8, backgroundMs: 4 },
  medium: { dprCap: 1.5, startupMs: 6, backgroundMs: 3 },
  low: { dprCap: 1, startupMs: 4, backgroundMs: 2 },
};
