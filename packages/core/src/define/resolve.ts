import { coerce } from '../params/coerce.js';
import type { ParamSchema } from '../params/types.js';
import type { Registry } from './registry.js';
import { checkName } from './registry.js';
import type { Scene } from './scene.js';
import { DEF, type Definition, type Ref } from './types.js';

/** A problem found while resolving a scene, with its dot path (ADR-0019). */
export interface Issue {
  readonly path: string;
  readonly message: string;
}

/** Find the definition a ref points at: its own, then scene plugins, then the registry. */
export function lookup(
  ref: Ref,
  scene: Scene<unknown>,
  registry: Registry,
): Definition | undefined {
  const own = (ref as { [DEF]?: Definition })[DEF];
  if (own) return own;
  return scene.plugins.find((d) => d.name === ref.name) ?? registry.get(ref.name);
}

/**
 * Merge a ref's overrides over its definition's defaults, checking each value (FR-064).
 * Invalid values fall back to the default and are reported as errors; clamped values as warnings.
 * An invalid default can't fall back to anything: it goes to `fatal`, and the caller skips the use.
 */
export function resolveValues(
  schema: ParamSchema,
  overrides: Readonly<Record<string, unknown>> | undefined,
  path: string,
  errors: Issue[],
  warnings: Issue[],
  fatal: Issue[] = errors,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(schema)) {
    const param = schema[key];
    if (!param) continue;
    // Defaults come from plugin authors: check them too, so a bad default can't reach a uniform.
    const d = coerce(param, param.default);
    if (!d.ok) {
      fatal.push({ path: `${path}.${key}`, message: `invalid default: ${d.reason}` });
      continue;
    }
    if (d.clamped)
      warnings.push({
        path: `${path}.${key}`,
        message: `default clamped to ${JSON.stringify(d.value)}`,
      });
    out[key] = d.value;
    if (!overrides || !(key in overrides)) continue;
    const r = coerce(param, overrides[key]);
    if (!r.ok) errors.push({ path: `${path}.${key}`, message: r.reason });
    else {
      out[key] = r.value;
      if (r.clamped)
        warnings.push({ path: `${path}.${key}`, message: `value clamped to ${String(r.value)}` });
    }
  }
  for (const key of Object.keys(overrides ?? {})) {
    if (!(key in schema))
      errors.push({ path: `${path}.${key}`, message: `unknown param "${key}"` });
  }
  return out;
}

/** Check a ref resolves to a valid definition of the expected kind. */
export function resolveRef(
  ref: unknown,
  kind: Definition['kind'],
  path: string,
  scene: Scene<unknown>,
  registry: Registry,
  errors: Issue[],
): Definition | null {
  if (!ref || typeof ref !== 'object' || typeof (ref as Ref).name !== 'string') {
    errors.push({ path, message: 'expected a plugin reference' });
    return null;
  }
  const r = ref as Ref;
  const def = lookup(r, scene, registry);
  if (!def) {
    errors.push({
      path,
      message: `unknown plugin "${r.name}": register it or add it to the scene's plugins`,
    });
    return null;
  }
  const bad = checkName(def.name, def);
  if (bad) {
    errors.push({ path, message: bad });
    return null;
  }
  if (def.kind !== kind) {
    errors.push({ path, message: `${def.name} is a ${def.kind}, expected a ${kind}` });
    return null;
  }
  return def;
}
