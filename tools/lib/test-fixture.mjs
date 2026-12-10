// A throwaway repo for the docs site's build tests: one package, @flecker/demo, whose
// src/index.ts is `source`, and a guide page. The caller removes it.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function fixture(source) {
  const dir = mkdtempSync(join(tmpdir(), 'pp-ref-'));
  mkdirSync(join(dir, 'packages/demo/src'), { recursive: true });
  writeFileSync(
    join(dir, 'packages/demo/package.json'),
    JSON.stringify({
      name: '@flecker/demo',
      description: 'A demo.',
      exports: { '.': './dist/index.js' },
    }),
  );
  writeFileSync(join(dir, 'packages/demo/src/index.ts'), source);
  mkdirSync(join(dir, 'pages'));
  writeFileSync(join(dir, 'pages/index.md'), '# Home\n');
  return dir;
}
