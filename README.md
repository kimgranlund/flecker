# Flecker

Flecker plays GPU particle animations in a web page: scenes of particles that morph, flow and
answer the pointer, written as plain data and run by one WebGL2 player.

MIT licence. Before the first release: the packages are not on npm yet, so every route below
starts from a clone.

Docs, with the API reference, the plugin catalogue, the guides and every example running live:
[kimgranlund.github.io/flecker](https://kimgranlund.github.io/flecker/).

## For agents

1. Clone and build: `git clone https://github.com/kimgranlund/flecker.git && cd flecker && pnpm install && pnpm build`
2. Choose plugins from the built-in catalogue in `docs/03-specs/plugin-api.md` (shapes,
   operators, looks, signals, attributes); their params are in the plugin catalogue (step 4).
3. Learn the contract in `docs/03-specs/scene-api.md` (what a scene is) and
   `docs/03-specs/plugin-api.md` (how a plugin is written); errors and events are in
   `docs/03-specs/runtime-lifecycle.md`.
4. Build the reference: `pnpm site` writes the API reference, the plugin catalogue with every
   param, and the live examples to `site/dist/` (generated, not in git).
5. Write a scene by starting from the nearest file in `site/examples/` (seventeen, from
   `01-morphing-shapes.js` to `17-mesh.js`), then mount it as shown under "Use it".
6. Check: `pnpm verify` runs every check (lint, types, unit tests, sizes, docs, three browsers);
   exit code 0 means all passed. For one gallery scene, `node tools/check-scene.mjs <id>` exits
   0 when it draws without errors in Chromium, Firefox and WebKit, 1 when it does not, and 2 on
   bad arguments.

## Install

Before the first release: there is no registry install yet. From a clone (step 1 above), pages
load the built packages from `packages/<name>/dist/` through an import map, as the docs site
does; a bundler resolves `@flecker/*` from the workspace. To work on Flecker itself, read
[`AGENTS.md`](AGENTS.md).

## Use it

### A scene

A scene is data: sets of particles, each with a position pipeline, and passes that draw them.

<!-- region: site/guides/vanilla.js#imports -->
```js
import { defineScene, draw, particles, pipe } from '@flecker/core';
import { depthPoint, rotate, scale, shape, sphere } from '@flecker/std';
import { mount } from '@flecker/vanilla';
```

<!-- region: site/guides/vanilla.js#scene -->
```js
const scene = defineScene({
  name: 'guide/sphere',
  particles: {
    main: particles({
      count: 20_000,
      position: pipe(
        shape(sphere()),
        rotate({ x: 0.3, spin: 0.2 }),
        scale(0.35, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#cfe8ff', size: 1.5 }))],
});
```

### Plain JavaScript

`mount` adds a canvas that fills the element (`stage`, which needs a size) and creates a player:

<!-- region: site/guides/vanilla.js#mount -->
```js
const hero = mount(stage, scene);
hero.player.on('error', (err) => console.warn(`${err.path}: ${err.message}`));
hero.player.on('ready', () => stage.classList.add('is-ready'));
```

You should see a sphere of 20,000 pale blue points, tilted and turning, sized to the element.
The player pauses when the canvas is out of view, follows reduced motion and recovers from a
lost WebGL context; errors arrive as `error` events naming the scene path, never as throws.
`hero.unmount()` removes it. The full file is `site/guides/vanilla.js`.

### A web component, no bundler

Register the plugins a JSON scene names, then define `<flecker-player>`:

<!-- region: site/guides/element.html#script -->
```html
<script type="module">
  import { registry } from '@flecker/core';
  import { registerStd } from '@flecker/std/register';

  // Register the plugins the JSON names, then define the element.
  registerStd(registry);
  await import('@flecker/element/define');
</script>
```

<!-- region: site/guides/element.html#element -->
```html
<flecker-player
  src="rings.json"
  param-passes.0.look.color="#cfe8ff"
  style="position: fixed; inset: 0"
></flecker-player>
```

You should see the scene in `site/guides/rings.json` fill the page. Each `param-<path>`
attribute sets a param; the element sends `flecker-ready` and `flecker-error` events.

### React

`<Stage>` from `@flecker/react` is safe in a server render and swaps scenes without a remount.
The example is `examples/next/app/guide/stage.tsx`, a page of the Next.js app in
`examples/next/`.

### More

The guides in `site/pages/guides/` cover scenes, params and presets, keyframes, posters, JSON
scenes, writing a plugin and devtools. The gallery runs with `node tools/serve.mjs`, then
`http://127.0.0.1:4173/examples/m7/`.

## Packages

All are private until the first release.

| Package | Holds |
|---|---|
| `@flecker/core` | Scene API, compiler, runtime and WebGL2 backend; no dependencies, at most 35 KB gzipped |
| `@flecker/std` | Standard plugins: shapes, operators, looks, signals, helpers, and image, SVG and glTF sources |
| `@flecker/vanilla` | `mount(element, scene)` for plain pages |
| `@flecker/element` | The `<flecker-player>` custom element |
| `@flecker/react` | `<Stage>` and `usePlayer()` for React |
| `@flecker/devtools` | Panels for params, presets, timeline, pass graph, GPU timing and GLSL |

## Links

- [`llms.txt`](llms.txt): this route and its links, for agents without a clone.
- [`docs/INDEX.md`](docs/INDEX.md): the design docs (requirements, specs, decisions, plans) and how they are kept.
- [`docs/03-specs/architecture.md`](docs/03-specs/architecture.md): the layers, from adapters to the WebGL2 backend.
- [`docs/06-decisions/`](docs/06-decisions/): every decision, one ADR each, and the open questions.
- [`AGENTS.md`](AGENTS.md): for changing the repository (commands, rules, current state); `CLAUDE.md` imports it.

## Licence and credits

[MIT](LICENSE). The reference scene reproduces the behaviour of a commercial hero animation
from notes on how it behaves; no code, shaders or assets from it are included.
