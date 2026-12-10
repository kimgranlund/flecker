import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: false, // declarations come from `tsc -p tsconfig.build.json` (tsup dts needs the TS 5/6 compiler API)
    clean: true,
    target: 'es2022',
    sourcemap: true,
  },
  // The compiler for the repository's tools (src/tools.ts), its own bundle so the public
  // entry and its size are unchanged; not in package.json `exports`.
  { entry: ['src/tools.ts'], format: ['esm'], dts: false, target: 'es2022' },
]);
