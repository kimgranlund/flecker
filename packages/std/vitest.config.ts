import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `scenes/*.ts` and `site/examples/` import `@flecker/std`; resolve it to this package's source in tests.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@flecker\/std\/register$/,
        replacement: fileURLToPath(new URL('./src/register.ts', import.meta.url)),
      },
      {
        find: /^@flecker\/std\/sources$/,
        replacement: fileURLToPath(new URL('./src/sources.ts', import.meta.url)),
      },
      {
        find: /^@flecker\/std$/,
        replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      },
    ],
  },
});
