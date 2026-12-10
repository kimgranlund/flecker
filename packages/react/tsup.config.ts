import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.tsx'],
  format: ['esm'],
  dts: false, // declarations come from `tsc -p tsconfig.build.json`
  clean: true,
  target: 'es2022',
  sourcemap: true,
  external: ['@flecker/core', 'react', 'react/jsx-runtime'],
  banner: { js: "'use client';" },
});
