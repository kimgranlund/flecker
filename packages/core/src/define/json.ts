import { registry as globalRegistry, type Registry } from './registry.js';
import type { Issue } from './resolve.js';
import { defineScene, type Scene } from './scene.js';
import { tier } from './tier.js';
import type { Definition } from './types.js';

/** A scene as JSON (FR-063): plugins are referenced by their registered names. */
export interface SceneJSON {
  readonly kind: 'scene';
  readonly version: 1;
  readonly name?: string;
  readonly seed?: number;
  readonly clock?: Record<string, unknown>;
  readonly particles?: Record<string, unknown>;
  readonly passes?: readonly unknown[];
  readonly state?: Record<string, unknown>;
  readonly signals?: Record<string, unknown>;
  /** Keyframes by param path (ADR-0035). */
  readonly timeline?: Record<string, unknown>;
  /** Names of plugins the scene needs, each registered before loading. */
  readonly plugins?: readonly string[];
}

/** Result of `loadScene`. */
export type LoadSceneResult =
  | { readonly ok: true; readonly scene: Scene }
  | { readonly ok: false; readonly issues: readonly Issue[] };

/**
 * A scene as plain JSON data (FR-063): refs keep their names and values, `tier()` tables
 * become `{ "$tier": { low, medium, high } }`, and scene-local plugins become names.
 *
 * @example
 * ```ts
 * const text = JSON.stringify(sceneToJSON(hero));
 * ```
 */
export function sceneToJSON(scene: Scene<unknown>): SceneJSON {
  return JSON.parse(JSON.stringify({ ...scene, plugins: scene.plugins.map((d) => d.name) }));
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

// Copy JSON data, turning `{ "$tier": {...} }` back into `tier()` tables.
function revive(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(revive);
  if (!isObj(v)) return v;
  const t = v.$tier;
  if (isObj(t) && Object.keys(v).length === 1) {
    return tier({ low: revive(t.low), medium: revive(t.medium), high: revive(t.high) });
  }
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v)) out[k] = revive(v[k]);
  return out;
}

/**
 * Load a scene from JSON text or parsed data (FR-063). Plugins are looked up by name in
 * `registry` (default: the global one) when the scene compiles; names in `plugins` must
 * already be registered. Never throws: problems come back as issues with dot paths.
 *
 * @example
 * ```ts
 * registerStd(registry);
 * const r = loadScene(await (await fetch('/scenes/hero.json')).text());
 * if (r.ok) player.setScene(r.scene);
 * ```
 */
export function loadScene(
  json: string | SceneJSON | unknown,
  options: { registry?: Registry } = {},
): LoadSceneResult {
  const reg = options.registry ?? globalRegistry;
  const issues: Issue[] = [];
  let data: unknown = json;
  if (typeof json === 'string') {
    try {
      data = JSON.parse(json);
    } catch (err) {
      return { ok: false, issues: [{ path: '', message: `invalid JSON: ${String(err)}` }] };
    }
  }
  if (!isObj(data) || data.kind !== 'scene') {
    return { ok: false, issues: [{ path: 'kind', message: 'expected a scene ("kind": "scene")' }] };
  }
  const d = revive(data) as Record<string, unknown>;
  if (d.version !== 1)
    issues.push({ path: 'version', message: `unsupported version ${String(d.version)}` });
  if (d.name !== undefined && typeof d.name !== 'string')
    issues.push({ path: 'name', message: 'expected a string' });
  if (d.seed !== undefined && typeof d.seed !== 'number')
    issues.push({ path: 'seed', message: 'expected a number' });
  for (const k of ['clock', 'particles', 'state', 'signals', 'timeline']) {
    if (d[k] !== undefined && !isObj(d[k])) issues.push({ path: k, message: 'expected an object' });
  }
  if (d.passes !== undefined && !Array.isArray(d.passes))
    issues.push({ path: 'passes', message: 'expected an array' });
  const plugins: Definition[] = [];
  const names = d.plugins ?? [];
  if (!Array.isArray(names)) issues.push({ path: 'plugins', message: 'expected an array' });
  else
    names.forEach((n, i) => {
      const def = typeof n === 'string' ? reg.get(n) : undefined;
      if (def) plugins.push(def);
      else
        issues.push({
          path: `plugins.${i}`,
          message: `unknown plugin ${JSON.stringify(n)}: register it before loading`,
        });
    });
  if (issues.length > 0) return { ok: false, issues };
  const scene = defineScene({
    ...(d as object),
    passes: (d.passes ?? []) as never,
    plugins,
  } as Parameters<typeof defineScene>[0]) as Scene;
  return { ok: true, scene };
}
