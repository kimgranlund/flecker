/**
 * Portrait
 *
 * A face as a field of particles, from a photo baked offline by `tools/bake-face.mjs` into
 * one map: tone, depth, a sampling weight and the cut-out. The scene and its own plugins are
 * the gallery's, in `scenes/portrait.ts`: `face/points` samples the map when the scene is
 * prepared, and `face/pose` turns the head, slices it into contour lines that drift over it
 * and lights it with a lamp that swings past. Move a pointer across it to brush the
 * particles aside.
 */
import portrait, { loadFaceMap } from '../../scenes/portrait.ts';

// Attributes are made synchronously when the scene is prepared, so the map is decoded
// first. (The site build also imports this module in Node, which has no image decoder.)
if (typeof createImageBitmap === 'function') await loadFaceMap('face-map.png');

export default portrait;
