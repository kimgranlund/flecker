/**
 * Image
 *
 * `imagePoints` samples particles from a picture: a PNG, JPG or SVG URL, drawn at `size`
 * pixels and picked in proportion to each pixel's brightness, darkness or coverage. The page
 * awaits `loadSources` from `@flecker/std/sources` before mounting, as it would load a font for
 * text. The picture here is a small SVG written into the example: a shaded moon and a few
 * stars. `image` gathers the particles out of a cloud onto their pixels, lifts the light ones
 * forward and passes each pixel's tone to `ramp` through `x.life`.
 */
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { backdrop, image, imagePoints, ramp, scale } from '@flecker/std';
import { loadSources } from '@flecker/std/sources';

const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">
  <defs><radialGradient id="g" cx="0.35" cy="0.35" r="0.75">
    <stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#333"/>
  </radialGradient>
  <mask id="m"><rect width="160" height="100" fill="#fff"/><circle cx="96" cy="44" r="32"/></mask></defs>
  <circle cx="80" cy="50" r="38" fill="url(#g)" mask="url(#m)"/>
  <g fill="#ddd"><circle cx="22" cy="24" r="2.5"/><circle cx="136" cy="30" r="2"/>
  <circle cx="128" cy="78" r="3"/><circle cx="30" cy="80" r="1.8"/></g>
</svg>`;

const scene = defineScene({
  name: 'examples/image',
  seed: 13,
  particles: {
    moon: particles({
      count: tier({ low: 15_000, medium: 25_000, high: 40_000 }),
      attributes: {
        pixels: imagePoints({
          src: `data:image/svg+xml,${encodeURIComponent(art)}`,
          by: 'alpha',
          size: 320,
        }),
      },
      position: pipe(image({ assemble: 2.5, relief: 0.15 }), scale(0.85, { of: 'height' })),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#10131C', outer: '#030406' })),
    draw('moon', ramp({ by: 'life', from: '#1B2236', mid: '#8FA3C8', to: '#FFF4E0', size: 1.3 })),
  ],
});

// Sources are decoded before the scene is prepared (in Node, where the site build loads
// this module, `loadSources` does nothing).
await loadSources(scene);

export default scene;
