import { fileURLToPath } from 'node:url';

// `scenes/` lives at the repo root, outside this app: let the compiler reach it, and resolve
// the packages it imports to this workspace's builds. `@flecker/react` is aliased too: through
// the workspace symlink Turbopack resolved its module to `undefined` during prerender (a
// packed tarball installed in a plain Next app needs no alias, checked 2026-12-08).
const root = fileURLToPath(new URL('../..', import.meta.url));

/** @type {import('next').NextConfig} */
export default {
  experimental: { externalDir: true },
  outputFileTracingRoot: root,
  turbopack: {
    root,
    resolveAlias: {
      '@flecker/core': '../../packages/core/dist/index.js',
      '@flecker/std': '../../packages/std/dist/index.js',
      '@flecker/react': '../../packages/react/dist/index.js',
    },
  },
};
