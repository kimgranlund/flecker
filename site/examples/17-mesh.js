/**
 * Mesh
 *
 * Particles on the surface of a 3D model. `meshPoints` reads `seashell.glb`, an original
 * spiral shell made by `tools/make-mesh.mjs`, and gives each particle a point on its
 * surface, evenly by area. `mesh` moves each particle there from where `shape(sphere())`
 * put it, so the sphere gathers into the shell, which `rotate` then turns. The colour is
 * the shell's own depth, lighter towards its front. The scene is in `scenes/seashell.ts`;
 * the page awaits `loadSources` before mounting it.
 */
import { loadSources } from '@flecker/std/sources';
import seashell from '../../scenes/seashell.ts';

// The model is read before the scene is prepared (in Node, where the site build loads this
// module, `loadSources` does nothing).
await loadSources(seashell);

export default seashell;
