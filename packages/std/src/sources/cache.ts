import type { Mesh } from './mesh.js';

/**
 * A loaded source (ADR-0038, ADR-0043): a decoded image, the path data of an `.svg` file, a
 * mesh, or why it failed. Kept by `loadSources` and read by `std/imagePoints`,
 * `std/pathPoints` and `std/meshPoints`.
 */
export interface Source {
  /** A decoded image; an SVG is decoded with its `viewBox` shape at `SVG_PX` on its long side. */
  readonly img?: HTMLImageElement;
  /** Path data of an `.svg` file's shapes, joined, and its `viewBox`. */
  readonly d?: string;
  readonly viewBox?: readonly [number, number, number, number];
  /** A glTF mesh, ready to sample. */
  readonly mesh?: Mesh;
  /** Why the source failed; `generate()` throws it, so the error carries the scene path. */
  readonly error?: string;
}

/** The long side an SVG image is decoded at, so any `size` up to it rasterises sharp. */
export const SVG_PX = 1024;

/**
 * The cache by kind and URL (`image <url>`, `path <url>`, `mesh <url>`), on `globalThis` so the loader's
 * entry point and the plugins share it even when bundled apart. Made on first use: nothing
 * runs at import, so plugins that never read it stay tree-shaken.
 */
export function store(): Map<string, Source> {
  const g = globalThis as { [k: symbol]: Map<string, Source> | undefined };
  const key = Symbol.for('pp.std.sources');
  let m = g[key];
  if (!m) {
    m = new Map();
    g[key] = m;
  }
  return m;
}

/** The cached source, or a throw that `generate()` turns into an `error` with the path. */
export function cached(kind: 'image' | 'path' | 'mesh', url: string): Source {
  const s = store().get(`${kind} ${url}`);
  if (!s) throw new Error(`${url} is not loaded: await loadSources(scene) before mounting it`);
  if (s.error) throw new Error(s.error);
  return s;
}
