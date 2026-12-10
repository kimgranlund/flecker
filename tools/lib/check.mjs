// The judgements tools/check-scene.mjs makes (ADR-0037, step "prove"). Pure, so they are
// tested without a browser.

/** A stage is dark below this share of lit pixels (the same line as e2e/m9-site.spec.ts). */
export const MIN_LIT = 0.03;

/**
 * A warning when a scene JSON draws particles with nothing opaque under them: no `screen`
 * pass before its first `draw`. Additive looks (`ramp`, `glowPoint`) add light with alpha 0,
 * which WebKit drops on a transparent canvas, so such a scene can draw nothing there with no
 * error (color-and-blending). Returns null when a screen pass comes first or nothing draws.
 */
export function additiveWarning(json) {
  const passes = Array.isArray(json?.passes) ? json.passes : [];
  const is = (p, name) => p?.kind === 'pass' && p.name === name;
  const first = passes.findIndex((p) => is(p, 'std/draw'));
  if (first < 0) return null;
  if (passes.slice(0, first).some((p) => is(p, 'std/screen'))) return null;
  const looks = [
    ...new Set(passes.filter((p) => is(p, 'std/draw')).map((p) => p.look?.name ?? '?')),
  ];
  return `no screen pass before the first draw: ${looks.join(', ')} may add light on a transparent canvas, which WebKit drops; put screen(backdrop(...)) first, or use an opaque look`;
}

/** Frame statistics from frame timestamps in ms: median and longest gap. */
export function frameStats(at) {
  const gaps = at
    .slice(1)
    .map((t, i) => t - at[i])
    .sort((a, b) => a - b);
  if (!gaps.length) return { frames: at.length, medianMs: null, maxMs: null };
  return {
    frames: at.length,
    medianMs: gaps[Math.floor(gaps.length / 2)],
    maxMs: gaps[gaps.length - 1],
  };
}

/** Whether one browser's run passes: no errors and a lit stage. */
export const passes = (run) => run.errors.length === 0 && run.lit > MIN_LIT;
