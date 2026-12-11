/**
 * Every source a scene names (ADR-0038, ADR-0043, ADR-0044): the `src` of each
 * `std/imagePoints`, `std/pathPoints`, `std/meshPoints` and `std/meshNormals` ref, found
 * anywhere in a scene or a JSON scene, once each, as `image <url>`, `path <url>` or
 * `mesh <url>` keys of the cache. Refs that keep the default (no `src`) name nothing.
 */
export function findSources(scene: unknown): string[] {
  const keys = new Set<string>();
  const seen = new Set<object>();
  const visit = (o: unknown): void => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    const r = o as { name?: unknown; params?: { src?: unknown } };
    const src = r.params?.src;
    if (typeof src === 'string' && src) {
      if (r.name === 'std/imagePoints') keys.add(`image ${src}`);
      else if (r.name === 'std/pathPoints') keys.add(`path ${src}`);
      else if (r.name === 'std/meshPoints' || r.name === 'std/meshNormals') keys.add(`mesh ${src}`);
    }
    for (const v of Object.values(o)) visit(v);
  };
  visit(scene);
  return [...keys];
}
