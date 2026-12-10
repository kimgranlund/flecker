import type { ParamSchema } from '../params/types.js';
import { BUILTINS } from './define.js';
import { type Definition, type Factory, type Kind, STD } from './types.js';

const NAME = /^[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Why a definition's name is invalid, or `null` when it's fine. */
export function checkName(name: unknown, def?: Definition): string | null {
  if (typeof name !== 'string' || !NAME.test(name))
    return `plugin name must be "scope/name", got ${JSON.stringify(name)}`;
  if (name.startsWith('std/') && !BUILTINS.has(name) && def?.[STD] !== true)
    return `"std/*" names are reserved for built-ins: ${name}`;
  return null;
}

type DefLike = Definition | Factory<Kind, ParamSchema>;
const toDef = (d: DefLike): Definition => ('definition' in d ? d.definition : d) as Definition;

/** Result of `register`. */
export type RegisterResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

/**
 * Plugins by name, so JSON scenes can reference them (FR-071). Use the global `registry`
 * or pass `plugins` to `defineScene` for scene-local ones.
 *
 * @example
 * ```ts
 * registry.register(disc);
 * registry.get('acme/disc'); // the definition
 * ```
 */
export class Registry {
  private readonly defs = new Map<string, Definition>();

  /** Register a plugin. Registering a different definition under a taken name fails unless `override`. */
  register(plugin: DefLike, options: { override?: boolean } = {}): RegisterResult {
    const def = toDef(plugin);
    const bad = checkName(def?.name, def);
    if (bad) return { ok: false, reason: bad };
    if (BUILTINS.has(def.name)) return { ok: false, reason: `${def.name} is a built-in` };
    const existing = this.defs.get(def.name);
    if (existing && existing !== def && !options.override) {
      return { ok: false, reason: `${def.name} is already registered with a different definition` };
    }
    this.defs.set(def.name, def);
    return { ok: true };
  }

  /** Look up a definition by name (built-ins first). */
  get(name: string): Definition | undefined {
    return BUILTINS.get(name) ?? this.defs.get(name);
  }

  /** Remove a plugin (tests, hot reload). */
  unregister(name: string): void {
    this.defs.delete(name);
  }
}

/**
 * The global plugin registry: plugins a JSON scene may name (FR-063). `define*` functions
 * don't register; register what JSON scenes need, or all of `@flecker/std` with `registerStd`.
 *
 * @example
 * ```ts
 * import { loadScene, registry } from '@flecker/core';
 * registry.register(acmeDisc);
 * const scene = loadScene(json); // may now name `acme/disc`
 * ```
 */
export const registry: Registry = new Registry();
