import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Smoke test: the built ESM bundle of @flecker/core evaluates in every browser (NFR-020, NFR-023).
const bundle = readFileSync(new URL('../packages/core/dist/index.js', import.meta.url), 'utf8');

test('@flecker/core ESM bundle loads in the browser', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setContent('<!doctype html><title>core</title>');
  await page.addScriptTag({
    type: 'module',
    content: `${bundle}\nwindow.__ppVersion = VERSION;`,
  });

  await expect
    .poll(() => page.evaluate(() => (window as { __ppVersion?: string }).__ppVersion))
    .toBe('0.0.0');
  expect(errors).toEqual([]);
});
