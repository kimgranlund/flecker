import { existsSync, readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { litShare } from './lit.js';

// FR-112: every live example on the docs site reaches `ready` with no error, in every
// browser, and a page holds its WebGL context only while the canvas is on screen
// (ADR-0036). The site is built by `pnpm site` (part of `pnpm verify`) into site/dist/.
// PP_SITE_URL points the pages at another copy of the site, such as the one
// tools/publish-site.mjs serves under /flecker/ before it pushes (FR-114).
const SITE = (process.env.PP_SITE_URL ?? '/site/dist').replace(/\/$/, '');
const dir = new URL('../site/dist/examples/', import.meta.url);
const slugs = existsSync(dir)
  ? readdirSync(dir)
      .filter((f) => f.endsWith('.html') && f !== 'index.html')
      .map((f) => f.replace(/\.html$/, ''))
  : [];

test('the docs site is built', () => {
  expect(slugs.length, 'site/dist/examples is empty: run pnpm site').toBeGreaterThan(5);
});

for (const slug of slugs) {
  test(`example ${slug} runs with no error`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
    });
    await page.goto(`${SITE}/examples/${slug}.html`);
    const stage = page.locator('#stage');
    await expect(stage).toHaveAttribute('data-state', /ready|error/, { timeout: 30_000 });
    expect(await page.locator('#status').textContent()).toBe('Running');
    await expect(stage.locator('canvas')).toHaveCount(1);
    // Errors after ready (a failed recompile, say) show too: give the first frames a moment.
    await page.waitForTimeout(500);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    expect(problems).toEqual([]);
    // It draws something you can see. Read from a screenshot, as the page shows it: a
    // canvas read back says nothing, and Safari drops additive light (alpha 0) on a
    // transparent canvas that Chromium shows (docs/03-specs/color-and-blending.md).
    await page.waitForTimeout(1000);
    const lit = await litShare(page, await stage.screenshot());
    expect(lit, 'share of the stage lit').toBeGreaterThan(0.03);
  });
}

// FR-112: the examples index runs every example in a grid of tiles, each only while it is on
// screen, so the page never holds a WebGL context per example at once.
test('the examples index runs each tile while it is on screen', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
  });
  await page.goto(`${SITE}/examples/index.html`);
  const tiles = page.locator('[data-example]');
  expect(await tiles.count()).toBe(slugs.length);
  let most = 0;
  for (const slug of slugs) {
    const tile = page.locator(`[data-example="${slug}"]`);
    await tile.scrollIntoViewIfNeeded();
    await expect(tile, slug).toHaveAttribute('data-state', /ready|error/, { timeout: 30_000 });
    await expect(page.locator(`#status-${slug}`), slug).toHaveText('Running');
    await expect(tile.locator('canvas')).toHaveCount(1);
    most = Math.max(most, await page.locator('[data-example] canvas').count());
  }
  // Tiles that left the screen let their context go: never every example at once.
  expect(most).toBeLessThan(slugs.length);
  await page.locator(`[data-example="${slugs[0]}"]`).scrollIntoViewIfNeeded();
  await expect(page.locator(`[data-example="${slugs.at(-1)}"]`)).toHaveAttribute(
    'data-state',
    'idle',
  );
  expect(problems).toEqual([]);
});

// FR-110, FR-111: every reference and plugin page opens with no error, with an entry per
// export or plugin and a params table per plugin that has params.
for (const section of ['api', 'plugins']) {
  const pages = existsSync(new URL(`../site/dist/${section}/`, import.meta.url))
    ? readdirSync(new URL(`../site/dist/${section}/`, import.meta.url)).filter((f) =>
        f.endsWith('.html'),
      )
    : [];
  test(`every ${section} page opens with its entries`, async ({ page }) => {
    expect(pages.length, `site/dist/${section} is empty: run pnpm site`).toBeGreaterThan(0);
    const problems: string[] = [];
    page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
    });
    for (const file of pages) {
      await page.goto(`${SITE}/${section}/${file}`);
      await expect(page.locator('main h1'), file).toHaveCount(1);
      if (file !== 'index.html')
        expect(await page.locator('main section[id]').count(), file).toBeGreaterThan(0);
    }
    expect(problems).toEqual([]);
  });
}

// FR-113: guide code is files the tests run. Each guide stage runs a module from
// site/guides/ that checks what its guide says (a preset round-trips, a keyframed colour
// changes, a poster is a PNG) and rejects otherwise.
const guides = new URL('../site/dist/guides/', import.meta.url);
const guidePages = existsSync(guides) ? readdirSync(guides).filter((f) => f.endsWith('.html')) : [];

test('the guides are built', () => {
  expect(guidePages.length, 'site/dist/guides is empty: run pnpm site').toBeGreaterThan(3);
});

for (const file of guidePages) {
  test(`guide ${file}: its code runs and passes its checks`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
    });
    await page.goto(`${SITE}/guides/${file}`);
    for (const stage of await page.locator('[data-run]').all()) {
      await stage.scrollIntoViewIfNeeded();
      await expect(stage).toHaveAttribute('data-state', /ready|error/, { timeout: 30_000 });
      const status = stage.locator('xpath=..').locator('[data-run-status]');
      expect(await status.textContent(), (await stage.getAttribute('data-run')) ?? '').toBe(
        'Running',
      );
    }
    for (const frame of await page.locator('iframe').all()) {
      await frame.scrollIntoViewIfNeeded();
      const root = frame.contentFrame().locator('html');
      await expect(root).toHaveAttribute('data-state', /ready|error/, { timeout: 30_000 });
      expect(await root.getAttribute('data-error')).toBeNull();
      await expect(root).toHaveAttribute('data-state', 'ready');
    }
    expect(problems).toEqual([]);
  });
}

test('an example unmounts when its canvas leaves the screen and mounts again on return', async ({
  page,
}) => {
  test.skip(slugs.length === 0, 'site not built');
  await page.setViewportSize({ width: 800, height: 500 });
  await page.goto(`${SITE}/examples/${slugs[0]}.html`);
  const stage = page.locator('#stage');
  await expect(stage).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(stage).toHaveAttribute('data-state', 'idle');
  await expect(stage.locator('canvas')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(stage).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(stage.locator('canvas')).toHaveCount(1);
});
