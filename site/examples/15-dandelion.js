/**
 * Dandelion
 *
 * A gallery scene made of two original drawings: `dandelion-shade.svg`, a soft sphere of
 * seeds in tone, and `dandelion-lines.svg`, the stem and every seed filament in line. The
 * first feeds `imagePoints` and `image`, which gathers the head out of a cloud; the second
 * feeds `pathPoints` and `path`, which draws the lines on, holds them and blows the seeds
 * away before drawing them again. Both sample in heights of the same square drawing, so
 * the two sets land on each other. The scene is the gallery's, in `scenes/dandelion.ts`;
 * the page awaits `loadSources` before mounting it. Move a pointer through it to blow the
 * particles aside.
 */
import { loadSources } from '@flecker/std/sources';
import dandelion from '../../scenes/dandelion.ts';

// The drawings are decoded before the scene is prepared (in Node, where the site build
// loads this module, `loadSources` does nothing).
await loadSources(dandelion);

export default dandelion;
