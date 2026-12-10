---
title: Adapters
status: implemented
updated: 2026-12-08
related: [FR-080, FR-081, FR-082, NFR-013, NFR-023, ADR-0001, ADR-0029]
---

# Adapters

## Summary
Adapters create a canvas, call `createPlayer`, forward props to params, and call
`destroy` on unmount. They contain **no** lifecycle, sizing or GL logic ([ADR-0001](../06-decisions/ADR-0001-runtime-first-core.md)).
Each is ≤ 1.5 KB min+gzip without `@flecker/core` and the framework (NFR-013).

## Requirements covered
FR-080 – FR-082, NFR-013, NFR-023.

## Vanilla (`@flecker/vanilla`) — FR-080
```ts
const hero = mount(document.querySelector('#hero')!, scene, { poster: '/hero.png' });
hero.player.on('ready', revealCopy);
hero.unmount();
```
- Creates a `<canvas>` inside the element, styled `position:absolute; inset:0; width:100%; height:100%`.
  A statically positioned element becomes `position: relative` until unmount.
- The third argument is `createPlayer`'s options; `poster` is the player's fallback image,
  and the hide snapshot is the player's own (FR-053).
- Returns `{ player, canvas, unmount }`; `unmount` is safe to call twice. A missing element
  never throws: the player runs on a detached canvas.

## Web component (`@flecker/element`) — FR-081
```html
<script type="module">
  import { registry } from '@flecker/core';
  import { registerStd } from '@flecker/std/register';
  registerStd(registry);
  await import('@flecker/element/define');
</script>
<flecker-player src="/scenes/hero.json" preset="/presets/dark.json"
                 param-passes.2.look.color="#ffffff" poster="/hero.png"></flecker-player>
```
- `src` loads a JSON scene with `loadScene` ([scene-api](scene-api.md#json-form-fr-063)); the
  plugins it names must be registered before it loads. The `scene` property takes a scene
  object instead.
- `preset` loads a params preset ([params](params.md#serialisation-fr-063)) once the player exists.
- `param-<path>` attributes map to `params.set`; values are parsed as JSON when they parse
  (numbers, booleans, arrays) and kept as strings otherwise. Changes are watched.
- `poster` and `tier` go to `createPlayer`.
- Dispatches DOM events `flecker-ready`, `flecker-error` and `flecker-tier`; a failed `src` or `preset`
  fetch is a `flecker-error` with path `src` or `preset`.
- The canvas lives in an open shadow root; `:host` is `display: block; position: relative`.
- `@flecker/element` exports the class and `defineFleckerPlayer(name?)`; `@flecker/element/define`
  registers `<flecker-player>` on import, for pages without a bundler (NFR-023).

## React (`@flecker/react`) — FR-082
```tsx
<Stage scene={hero} params={{ 'passes.2.look.color': color }} onReady={t => setReveal(t)}
       className="absolute inset-0" poster="/hero.png" />
```
- SSR-safe: renders the container (and poster `<img>`, kept until `ready`) on the server;
  creates the canvas and player in `useEffect`. The build starts with `'use client'`.
- `scene` identity change → `player.setScene` (background swap, no remount); `params` →
  changed values in one `params.batch`. Initial params join the first compile.
- `options` (read once), `onReady`, `onError`, `className`, `style` and `children`.
- Exposes `usePlayer()` for imperative access via context (`null` on the server and before mount).
- No `key`-remount on context restore (the runtime handles it).
- Scenes hold plugin definitions, so they are built in client components, not passed from
  server components.
- React is a peer dependency; Next.js appears only in `examples/next/` ([ADR-0029](../06-decisions/ADR-0029-react-and-next-for-adapters.md)).

## Implementation
- **Built (M6):** `packages/vanilla/src/index.ts`, `packages/element/src/` (`index.ts`, `define.ts`), `packages/react/src/index.tsx`. Every package's `exports` has a `default` condition as well as `import`.
- **Examples:** `examples/m7/index.html` (the M7 gallery: vanilla mount, JSON scenes with a custom plugin, scene switching), `examples/m7/element.html` (the element from an import map, no bundler), `examples/next/` (App Router page with `<Stage>`; `pnpm build` builds it, Playwright serves it on port 4180).
- **Tests:** `e2e/adapters.spec.ts` (mount/unmount with no GL objects left, the element with a JSON scene, custom plugin, preset and attributes, errors and removal), `packages/react/test/ssr.test.tsx` (server render), `e2e/next.spec.ts` (server HTML has no canvas; hydration, params and a scene swap on the same canvas), `e2e/demo.spec.ts`.
- **Workspace note:** the Next example aliases `@flecker/core`, `@flecker/std` and `@flecker/react` to their builds in `next.config.mjs`. Through the workspace symlink Turbopack resolved `@flecker/react` to `undefined` during prerender; the packed package installed in a plain Next app needed no alias.
