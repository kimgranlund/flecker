// Seashell (M13 mesh sources, docs/04-plans/mesh-sources-plan.md): an original spiral
// seashell, examples/m7/seashell.glb from tools/make-mesh.mjs. A sphere of particles gathers
// onto the shell's surface (`std/mesh`), which turns slowly, lighter towards its front.
// The model is loaded with `loadSources` before the scene mounts (ADR-0038, ADR-0043).
// The docs-site example 17 shows it; task 6 tunes it for the gallery. An original scene.
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { backdrop, mesh, meshPoints, ramp, rotate, scale, shape, sphere } from '@flecker/std';

/**
 * An original spiral seashell, drawn by particles that gather onto its surface from a
 * sphere and turn with it.
 *
 * @example
 * ```ts
 * import { loadSources } from '@flecker/std/sources';
 * await loadSources(seashell);
 * mount(canvas, seashell);
 * ```
 */
const seashell = defineScene({
  name: 'showcase/seashell',
  seed: 29,
  particles: {
    shell: particles({
      count: tier({ low: 15_000, medium: 30_000, high: 50_000 }),
      attributes: { surface: meshPoints({ src: 'seashell.glb' }) },
      position: pipe(
        shape(sphere()),
        mesh({ arrive: 3, stagger: 1.5 }),
        rotate({ x: 0.35, spin: 0.15 }),
        scale(0.8, { of: 'height' }),
      ),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#16141C', outer: '#040306', radius: 0.8, falloff: 1.3 })),
    draw(
      'shell',
      ramp({ by: 'life', from: '#5B3A4A', mid: '#E0A88E', to: '#FFF4E6', alpha: 0.45, size: 1.2 }),
    ),
  ],
});

export default seashell;
