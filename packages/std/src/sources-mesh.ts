// @flecker/std/sources/mesh: reads the glTF meshes a scene names (ADR-0043). `loadSources`
// imports it only when a scene has a mesh, so pages without one never load the reader.
import type { Source } from './sources/cache.js';
import { prepareMesh, readGltf } from './sources/mesh.js';

/**
 * Fetches a `.glb` (or a `.gltf` with embedded buffers) and reads it into a mesh ready to
 * sample: triangles in mesh heights, their normals and the area table (FR-108, ADR-0043).
 * Never rejects: a file that cannot be fetched or read gives a source with an `error`
 * naming the URL and the reason. `loadSources` calls it for each mesh a scene names, so a
 * page rarely needs it directly.
 *
 * @example
 * ```ts
 * import { loadMesh } from '@flecker/std/sources/mesh';
 * const source = await loadMesh('/models/kettle.glb');
 * if (source.error) console.warn(source.error);
 * ```
 */
export async function loadMesh(url: string): Promise<Source> {
  try {
    let res: Response;
    try {
      res = await fetch(url, { mode: 'cors' });
    } catch {
      throw new Error('could not be fetched: it needs the same origin or CORS');
    }
    if (!res.ok) throw new Error(`could not be loaded: HTTP ${res.status}`);
    return { mesh: prepareMesh(readGltf(new Uint8Array(await res.arrayBuffer()))) };
  } catch (e) {
    return { error: `${url}: ${(e as Error).message}` };
  }
}
