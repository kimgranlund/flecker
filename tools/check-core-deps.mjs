// NFR-012: @flecker/core must have zero runtime dependencies.
// @flecker/std may depend only on @flecker/core, as a peer (ADR-0022).
import { readFileSync } from 'node:fs';

const read = (pkg) =>
  JSON.parse(readFileSync(new URL(`../packages/${pkg}/package.json`, import.meta.url), 'utf8'));
const fields = [
  'dependencies',
  'peerDependencies',
  'optionalDependencies',
  'bundleDependencies',
  'bundledDependencies',
];
const deps = (pkg) => fields.flatMap((f) => Object.keys(pkg[f] ?? {}).map((d) => `${f}:${d}`));

let failed = false;
const core = deps(read('core'));
if (core.length > 0) {
  console.error(
    `@flecker/core must have zero runtime dependencies (NFR-012); found: ${core.join(', ')}`,
  );
  failed = true;
}
const std = deps(read('std')).filter((d) => d !== 'peerDependencies:@flecker/core');
if (std.length > 0) {
  console.error(
    `@flecker/std may only peer-depend on @flecker/core (ADR-0022); found: ${std.join(', ')}`,
  );
  failed = true;
}
if (failed) process.exit(1);
console.log(
  '@flecker/core has zero runtime dependencies (NFR-012); @flecker/std depends only on @flecker/core',
);
