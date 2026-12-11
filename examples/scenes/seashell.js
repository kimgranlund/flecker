// Seashell (M13 mesh sources, docs/04-plans/mesh-sources-plan.md task 6; lit in M14,
// docs/04-plans/mesh-shading-plan.md): an original spiral seashell, examples/m7/seashell.glb
// from tools/make-mesh.mjs. A sphere of particles gathers onto the shell's surface
// (`std/mesh`), which leans towards the viewer and turns slowly under a light from the upper
// left that stays put (`std/light`, after `rotate`; ADR-0044). The pointer's path blows
// particles aside and a spring swings them back (std/spring). The model is loaded with
// `loadSources` before the scene mounts (ADR-0038, ADR-0043). An original scene.
import {
  defineScene,
  draw,
  particles,
  pipe,
  screen,
  signal,
  simulate,
  state,
  tier,
} from '@flecker/core';
import {
  backdrop,
  displace,
  light,
  mesh,
  meshNormals,
  meshPoints,
  pointerTrail,
  ramp,
  rotate,
  scale,
  shape,
  sphere,
  spring,
} from '@flecker/std';

/**
 * Seashell: particles on the surface of an original spiral shell, gathered from a sphere,
 * turning slowly under a fixed light, swept aside by the pointer and sprung back.
 *
 * Params: `particles.shell.position.0.radius` (the sphere it gathers from),
 * `particles.shell.position.1.arrive` and `.stagger` (the gathering, s),
 * `particles.shell.position.2.x` (lean) and `.spin` (rad/s),
 * `particles.shell.position.3.direction`, `.ambient` and `.wrap` (the light),
 * `particles.shell.position.4.factor` (size), `passes.0.layer.*` (backdrop),
 * `passes.1.look.from` (shadow), `.mid`, `.to` (lit), `.alpha`, `.size`.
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
      attributes: {
        surface: meshPoints({ src: 'seashell.glb' }),
        normals: meshNormals({ src: 'seashell.glb' }),
      },
      position: pipe(
        shape(sphere(), { radius: 0.6 }),
        mesh({ arrive: 3, stagger: 1.5 }),
        rotate({ x: 0.35, spin: 0.15 }),
        light({ direction: [-0.5, 0.6, 0.6], ambient: 0.12, wrap: 0.35 }),
        scale(0.55, { of: 'height' }),
        displace(state('shell'), { speedHighlight: 300 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60, speedGain: 1e4 }) },
  state: {
    shell: simulate(
      'shell',
      spring({ trail: signal('pointer'), falloff: 0.08, frequency: 2.5, dampingRatio: 0.4 }),
    ),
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
