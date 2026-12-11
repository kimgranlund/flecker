/**
 * Mesh
 *
 * Particles on the surface of a 3D model. `meshPoints` reads `seashell.glb`, an original
 * spiral shell made by `tools/make-mesh.mjs`, and gives each particle a point on its
 * surface, evenly by area; `meshNormals` gives each point's surface normal. `mesh` moves
 * each particle there from where `shape(sphere())` put it, so the sphere gathers into the
 * shell, which `rotate` then turns, normals and all. `light`, after it, shades each
 * particle by its normal against a light that stays put while the shell turns. The scene
 * is in `scenes/seashell.ts`; the page awaits `loadSources` before mounting it.
 */
import { loadSources } from '@flecker/std/sources';
import seashell from '../../scenes/seashell.ts';

// The model is read before the scene is prepared (in Node, where the site build loads this
// module, `loadSources` does nothing).
await loadSources(seashell);

export default seashell;
