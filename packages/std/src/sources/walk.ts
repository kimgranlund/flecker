/**
 * Every source a scene names (ADR-0038): the `src` of each `std/imagePoints` and
 * `std/pathPoints` ref, found anywhere in a scene or a JSON scene, once each, as
 * `image <url>` or `path <url>` keys of the cache. Refs that keep the default (no `src`)
 * name nothing.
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
    }
    for (const v of Object.values(o)) visit(v);
  };
  visit(scene);
  return [...keys];
}
