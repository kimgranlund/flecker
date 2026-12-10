// Write a scene module's default export as JSON (FR-063), for pages that load scenes with
// `loadScene` or `<flecker-player src>`. Usage:
//   node tools/export-scene.mjs scenes/reference-hero.ts examples/m7/reference-hero.json
// Bare `@flecker/*` imports resolve to this workspace's builds, so run `pnpm build` first.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSceneModule, writeSceneJSON } from './lib/scene-module.mjs';

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('usage: node tools/export-scene.mjs <scene.ts> <out.json>');
  process.exit(1);
}
await writeSceneJSON((await loadSceneModule(src)).default, out);
console.log(`wrote ${out} from ${pathToFileURL(resolve(src)).pathname}`);
