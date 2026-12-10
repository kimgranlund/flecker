import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/define.ts'],
  format: ['esm'],
  dts: false, // declarations come from `tsc -p tsconfig.build.json`
  clean: true,
  target: 'es2022',
  sourcemap: true,
  external: ['@flecker/core'],
});
