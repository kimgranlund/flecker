import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/register.ts', 'src/sources.ts', 'src/sources-mesh.ts'],
  // No shared chunks: each entry inlines what it uses (the sources cache meets on globalThis).
  splitting: false,
  format: ['esm'],
  dts: false, // declarations come from `tsc -p tsconfig.build.json`
  clean: true,
  target: 'es2022',
  sourcemap: true,
  // ./sources-mesh.js stays a dynamic import of its own entry (ADR-0043).
  external: ['@flecker/core', '@flecker/std', './sources-mesh.js'],
});
