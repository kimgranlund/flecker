import type { ParamEntry } from '../compile/compile.js';
import { coerce } from '../params/coerce.js';

/** Typed access to a player's params (params spec). `M` maps dot paths to value types. */
export interface Params<M = Record<string, unknown>> {
  /** Current value at `path`, or `undefined` for an unknown path. */
  get<K extends keyof M & string>(path: K): M[K] | undefined;
  /**
   * Set a value. Values update uniforms without recompiling (FR-061); structural params
   * re-prepare the scene. Bad values are rejected with an `error`, out-of-range ones are
   * clamped with a `warn` (FR-064). Never throws.
   */
  set<K extends keyof M & string>(path: K, value: M[K]): void;
  /** Apply several sets with at most one re-prepare. */
  batch(fn: () => void): void;
  /** Call `cb` after each change at `path`. Returns an unsubscribe function. */
  subscribe<K extends keyof M & string>(path: K, cb: (value: M[K]) => void): () => void;
  /**
   * Every current value as a preset (FR-063): `{ version: 1, scene, params }`, where
   * `scene` is the scene's `name` and `params` maps dot paths to values.
   */
  toJSON(): Preset;
  /**
   * Apply a preset in one batch (at most one re-prepare). Unknown paths are reported with
   * `warn` and skipped (forward compatibility); bad values are `error`s. Never throws.
   */
  load(preset: Preset | string): void;
}

/** A params preset (params spec, FR-063). */
export interface Preset {
  readonly version: 1;
  /** Name of the scene it was saved from, if the scene has one. */
  readonly scene?: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/** What the store needs from the player. */
export interface ParamHost {
  entries(): ReadonlyMap<string, ParamEntry> | null;
  apply(path: string, entry: ParamEntry): void;
  restructure(): void;
  warn(path: string, message: string): void;
  error(path: string, message: string, cause?: unknown): void;
  /** The scene's name, for presets. */
  sceneName(): string | undefined;
}

/** The param store behind `player.params`. */
export class ParamStore implements Params<Record<string, unknown>> {
  private readonly subs = new Map<string, Set<(v: unknown) => void>>();
  private readonly warned = new Set<string>();
  /** Paths changed through `set`, so a tier change keeps them (quality-tiers spec). */
  private readonly touched = new Set<string>();
  /** Sets made before the scene first compiled; the compile takes them as values. */
  private readonly pending = new Map<string, unknown>();
  private depth = 0;
  private structural = false;

  constructor(private readonly host: ParamHost) {}

  get(path: string): unknown {
    const v = this.host.entries()?.get(path)?.value;
    return Array.isArray(v) ? [...v] : v;
  }

  set(path: string, value: unknown): void {
    const entries = this.host.entries();
    if (!entries) {
      this.pending.set(path, value);
      this.touched.add(path);
      return;
    }
    const entry = entries.get(path);
    if (!entry) {
      this.host.error(path, `unknown param path "${path}"`);
      return;
    }
    const r = coerce(entry.param, value);
    if (!r.ok) {
      this.host.error(path, r.reason);
      return;
    }
    if (r.clamped && !this.warned.has(path)) {
      this.warned.add(path);
      this.host.warn(path, `value clamped to ${JSON.stringify(r.value)}`);
    }
    if (same(entry.value, r.value)) return;
    entry.value = r.value;
    this.touched.add(path);
    if (entry.param.structural || entry.structural) {
      this.structural = true;
      if (this.depth === 0) this.flush();
    } else {
      this.host.apply(path, entry);
    }
    const subs = this.subs.get(path);
    if (subs) {
      for (const cb of [...subs]) {
        try {
          cb(this.get(path));
        } catch (err) {
          this.host.error(`params.subscribe.${path}`, 'subscriber threw', err);
        }
      }
    }
  }

  batch(fn: () => void): void {
    this.depth++;
    try {
      fn();
    } catch (err) {
      this.host.error('params.batch', 'batch callback threw', err);
    } finally {
      this.depth--;
      if (this.depth === 0) this.flush();
    }
  }

  subscribe(path: string, cb: (value: unknown) => void): () => void {
    let set = this.subs.get(path);
    if (!set) {
      set = new Set();
      this.subs.set(path, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  toJSON(): Preset {
    const params: Record<string, unknown> = {};
    for (const [path, v] of this.values()) params[path] = v;
    const scene = this.host.sceneName();
    return scene === undefined ? { version: 1, params } : { version: 1, scene, params };
  }

  load(preset: Preset | string): void {
    let p: unknown = preset;
    try {
      if (typeof preset === 'string') p = JSON.parse(preset);
    } catch (err) {
      this.host.error('params.load', 'invalid preset JSON', err);
      return;
    }
    const d = p as Partial<Preset> | null;
    if (
      !d ||
      typeof d !== 'object' ||
      d.version !== 1 ||
      !d.params ||
      typeof d.params !== 'object'
    ) {
      this.host.error('params.load', 'expected a preset: { "version": 1, "params": { ... } }');
      return;
    }
    const name = this.host.sceneName();
    if (d.scene !== undefined && name !== undefined && d.scene !== name)
      this.host.warn('params.load', `preset is for scene "${d.scene}", not "${name}"`);
    const entries = this.host.entries();
    const params = d.params;
    this.batch(() => {
      for (const path of Object.keys(params)) {
        if (entries && !entries.has(path))
          this.host.warn(path, `preset path "${path}" is not in this scene; skipped`);
        else this.set(path, params[path]);
      }
    });
  }

  /** Take the sets made before the first compile (the compile reports unknown paths). */
  takePending(): Map<string, unknown> | null {
    if (this.pending.size === 0) return null;
    const out = new Map(this.pending);
    this.pending.clear();
    return out;
  }

  /** Current values by path, carried over when the scene is recompiled. */
  values(): Map<string, unknown> {
    const out = new Map<string, unknown>();
    for (const [path, e] of this.host.entries() ?? []) out.set(path, e.value);
    return out;
  }

  /** Values of the params changed through `set` only; the rest take the scene's (tier) defaults. */
  changed(): Map<string, unknown> {
    const out = new Map<string, unknown>();
    const entries = this.host.entries();
    for (const path of this.touched) {
      const e = entries?.get(path);
      if (e) out.set(path, e.value);
    }
    return out;
  }

  /** Forget which params were set (a new scene). */
  forget(): void {
    this.touched.clear();
    this.pending.clear();
  }

  /** Forget subscribers (destroy). */
  clear(): void {
    this.subs.clear();
  }

  private flush(): void {
    if (!this.structural) return;
    this.structural = false;
    this.host.restructure();
  }
}

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}
