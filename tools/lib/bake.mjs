// Compare a devtools preset with a scene's own param values (ADR-0037, step "bake"). Pure,
// so tools/bake-preset.mjs and its tests share it.

export const TIERS = ['high', 'medium', 'low'];

const close = (a, b) =>
  a === b ||
  (typeof a === 'number' &&
    typeof b === 'number' &&
    Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));

/** Whether two param values are the same: numbers within rounding, hex colours in any case. */
export function same(a, b) {
  if (close(a, b)) return true;
  if (typeof a === 'string' && typeof b === 'string')
    return /^#[0-9a-f]+$/i.test(a) && a.toLowerCase() === b.toLowerCase();
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => same(v, b[i]));
  return false;
}

/** A value as the report prints it. */
export const show = (v) => JSON.stringify(v);

/**
 * Read preset JSON (`params.toJSON()`, the devtools Presets panel). Returns `{ preset }` or
 * `{ error }`.
 */
export function readPreset(text) {
  let p;
  try {
    p = JSON.parse(text);
  } catch (err) {
    return { error: `not JSON: ${err.message}` };
  }
  if (p?.version !== 1 || !p.params || typeof p.params !== 'object' || Array.isArray(p.params))
    return { error: 'expected a preset: { "version": 1, "params": { ... } }' };
  return { preset: p };
}

/**
 * The params of `preset` that differ from the scene's.
 * - `byTier`: `{ high, medium, low }`, each a Map of path → value from compiling the scene
 *   at that tier. A param set with `tier()` matches when the preset equals any tier's value.
 * - Returns `{ changed: [{ path, old, new }], unknown: [path], same: n }`; `old` is a value,
 *   or `{ tier: { high, medium, low } }` for a param whose value depends on the tier.
 */
export function diffPreset(byTier, preset) {
  const changed = [];
  const unknown = [];
  let unchanged = 0;
  const high = byTier.high;
  for (const [path, value] of Object.entries(preset.params)) {
    if (!high.has(path)) {
      unknown.push(path);
      continue;
    }
    const values = TIERS.map((t) => byTier[t].get(path));
    if (values.some((v) => same(v, value))) {
      unchanged++;
      continue;
    }
    const perTier = values.some((v) => !same(v, values[0]));
    changed.push({
      path,
      old: perTier ? { tier: Object.fromEntries(TIERS.map((t, i) => [t, values[i]])) } : values[0],
      new: value,
    });
  }
  return { changed, unknown, same: unchanged };
}

/** The report's lines for a diff. */
export function report({ changed, unknown, same: n }) {
  const lines = [];
  for (const c of changed) {
    const old =
      c.old && typeof c.old === 'object' && 'tier' in c.old
        ? `tier(${TIERS.map((t) => `${t} ${show(c.old.tier[t])}`).join(', ')})`
        : show(c.old);
    lines.push(`  ${c.path}: ${old} → ${show(c.new)}`);
  }
  for (const path of unknown) lines.push(`  ${path}: not in this scene`);
  lines.push(
    `${changed.length} changed, ${unknown.length} not in the scene, ${n} as the scene sets them`,
  );
  return lines;
}
