// Load a scene module (`scenes/<name>.ts`) in Node against this workspace's builds, for the
// scene tools (export-scene, bake-preset; ADR-0037). Its types are stripped and its bare
// `@flecker/core` and `@flecker/std` imports point at the built packages, so run `pnpm build` first.
// It is imported from a data: URL, so a scene may import only those packages.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { resolve } from 'node:path';

const root = new URL('../../', import.meta.url);

/** The URL of a built package entry: `pkg('core')`, `pkg('std', 'register')`. */
export const pkg = (name, entry = 'index') =>
  new URL(`packages/${name}/dist/${entry}.js`, root).href;

/** The scene module at `path` (its default export is the scene). */
export async function loadSceneModule(path) {
  const code = stripTypeScriptTypes(readFileSync(path, 'utf8'))
    .replaceAll("'@flecker/core'", `'${pkg('core')}'`)
    .replaceAll("'@flecker/std'", `'${pkg('std')}'`);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

/**
 * Write `scene` as JSON (FR-063) to `out`, as tools/export-scene.mjs does, then format it with
 * Biome, so `pnpm verify` accepts it (`JSON.stringify` puts each array element on its own line).
 */
export async function writeSceneJSON(scene, out) {
  const { sceneToJSON } = await import(pkg('core'));
  writeFileSync(resolve(out), `${JSON.stringify(sceneToJSON(scene), null, 2)}\n`);
  const biome = new URL('node_modules/.bin/biome', root).pathname;
  execFileSync(biome, ['format', '--write', resolve(out)], { stdio: 'ignore' });
}
