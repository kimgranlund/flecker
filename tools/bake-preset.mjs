// Bake a tuned preset into a scene (ADR-0037, the particle-scene skill's step 5). Usage:
//   node tools/bake-preset.mjs scenes/<name>.ts <preset.json>            list what differs
//   node tools/bake-preset.mjs scenes/<name>.ts <preset.json> --check    fail unless none
//                                                       does; then rewrite the gallery JSON
// The preset is the devtools Presets panel's JSON (`params.toJSON()`). The script compiles
// the scene in Node at every tier and prints each param whose value differs (path, old, new);
// write those values into the scene source by hand, where each is set, then run --check. It
// never edits TypeScript. --check also writes examples/m7/<name>.json (or --out <file>) when
// that file exists. A scene's own plugins (exports with a `definition`) are registered.
// Run `pnpm build` first: the scene loads against the built packages.
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { diffPreset, readPreset, report, TIERS } from './lib/bake.mjs';
import { loadSceneModule, pkg, writeSceneJSON } from './lib/scene-module.mjs';

let check = false;
let out;
const files = [];
for (const args = process.argv.slice(2); args.length; ) {
  const a = args.shift();
  if (a === '--check') check = true;
  else if (a === '--out') out = args.shift();
  else files.push(a);
}
const [src, presetFile] = files;
if (!src || !presetFile) {
  console.error(
    'usage: node tools/bake-preset.mjs <scene.ts> <preset.json> [--check] [--out <file.json>]',
  );
  process.exit(2);
}

const { preset, error } = readPreset(readFileSync(presetFile, 'utf8'));
if (error) {
  console.error(`${presetFile}: ${error}`);
  process.exit(2);
}
const mod = await loadSceneModule(src);
const scene = mod.default;
if (preset.scene !== undefined && scene.name !== undefined && preset.scene !== scene.name) {
  console.error(`${presetFile} is a preset for ${preset.scene}, not ${scene.name}`);
  process.exit(2);
}

const { Registry } = await import(pkg('core'));
const { compile } = await import(pkg('core', 'tools'));
const { registerStd } = await import(pkg('std', 'register'));
const registry = new Registry();
registerStd(registry);
for (const v of Object.values(mod)) if (v?.definition?.name) registry.register(v);
const byTier = {};
for (const tier of TIERS) {
  const r = compile(scene, registry, { tier });
  if (r.errors.length) {
    for (const e of r.errors) console.error(`${e.path}: ${e.message}`);
    process.exit(2);
  }
  byTier[tier] = new Map([...r.params].map(([path, e]) => [path, e.value]));
}

const diff = diffPreset(byTier, preset);
console.log(`${src} against ${presetFile}:`);
for (const line of report(diff)) console.log(line);
if (!check) process.exit(0);
if (diff.changed.length || diff.unknown.length) {
  console.error('--check: the scene does not match the preset yet');
  process.exit(1);
}
const json = out ?? `examples/m7/${basename(src).replace(/\.ts$/, '')}.json`;
if (out || existsSync(json)) {
  await writeSceneJSON(scene, json);
  console.log(`matches; wrote ${json}`);
} else console.log(`matches; no ${json} to write (pass --out to write one)`);
