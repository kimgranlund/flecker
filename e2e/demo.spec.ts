import { expect, type Page, test } from '@playwright/test';

type W = {
  player: { params: { get(p: string): unknown }; tier: string };
};
const get = (page: Page, path: string) =>
  page.evaluate((p) => (window as unknown as W).player.params.get(p), path);

test('M7 gallery: steps through every scene on one canvas by button, key and hash (FR-100, FR-062)', async ({
  page,
}, info) => {
  // Each swap takes under a second alone; with every worker busy, one has taken over 5 s.
  // This test checks the order of scenes, not their timing (m7-perf does that on the GPU).
  test.setTimeout(90_000);
  const SWAP = { timeout: 15_000 };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/#galaxy');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#title')).toHaveText('Galaxy');
  await expect(page.locator('#counter')).toHaveText('1 / 10');
  // The panel starts closed on phones so it doesn't cover the scene, open on wide screens.
  const phone = info.project.name === 'webkit-iphone';
  await expect(page.locator('#panel')).toHaveJSProperty('open', !phone);
  await expect(page.locator('#title')).toBeVisible();
  const canvas = await page.evaluateHandle(() => document.querySelector('canvas'));

  await page.locator('#next').click();
  await expect(page.locator('#log')).toContainText('swapped to showcase/currents', SWAP);
  await expect(page).toHaveURL(/#currents$/);
  await expect(page.locator('#title')).toHaveText('Currents');
  await page.locator('#next').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to showcase/tide', SWAP);
  await expect(page.locator('#title')).toHaveText('Tide');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to showcase/attractor', SWAP);
  await expect(page.locator('#title')).toHaveText('Attractor');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to showcase/wordmark', SWAP);
  await expect(page.locator('#title')).toHaveText('Wordmark');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to showcase/portrait', SWAP);
  // face/* are this page's plugins; the map loads before any scene mounts or swaps in.
  await expect(page.locator('#title')).toHaveText('Portrait');
  await page.keyboard.press('ArrowRight');
  // Its two drawings are decoded by loadSources before it swaps in (ADR-0038).
  await expect(page.locator('#log')).toContainText('swapped to showcase/dandelion', SWAP);
  await expect(page.locator('#title')).toHaveText('Dandelion');
  await page.keyboard.press('ArrowRight');
  // Its model is read by loadSources, through @flecker/std/sources/mesh (ADR-0043).
  await expect(page.locator('#log')).toContainText('swapped to showcase/seashell', SWAP);
  await expect(page.locator('#title')).toHaveText('Seashell');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to reference/hero', SWAP);
  await expect(page.locator('#title')).toHaveText('Reference hero');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log')).toContainText('swapped to demo/tint-sphere', SWAP);
  // demo/tint is this page's own plugin, named in the JSON scene (FR-071).
  expect(await get(page, 'passes.0.look.color')).toBe('#9ad1ff');
  await page.keyboard.press('ArrowRight'); // wraps round
  await expect(page.locator('#title')).toHaveText('Galaxy');
  await page.evaluate(() => {
    location.hash = 'tint-sphere';
  });
  await expect(page.locator('#counter')).toHaveText('10 / 10');
  await page.locator('#prev').click();
  await expect(page.locator('#title')).toHaveText('Reference hero');

  expect(await page.evaluate((c) => c === document.querySelector('canvas'), canvas)).toBe(true);
  await expect(page.locator('#tierOut')).toHaveText(/tier: (high|medium|low)/);
  await expect(page.locator('#log')).not.toContainText('error');
  await expect(page.locator('#log')).not.toContainText('warn');
  expect(errors).toEqual([]);
});

test('M7 gallery: a control sets its param on every set it names', async ({ page }) => {
  await page.goto('/examples/m7/?tier=low#galaxy');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#tierOut')).toHaveText('tier: low');
  await expect(page.locator('#tier')).toHaveValue('low');
  const wind = page.locator('#c-particles-stars-position-0-shape-wind');
  await expect(wind).toHaveValue('5.4');
  await wind.evaluate((el: HTMLInputElement) => {
    el.value = '7';
    el.dispatchEvent(new Event('input'));
  });
  expect(await get(page, 'particles.stars.position.0.shape.wind')).toBe(7);
  expect(await get(page, 'particles.haze.position.0.shape.wind')).toBe(7);
  await expect(page.locator('#log')).not.toContainText('error');
});

test('M7 element page: <flecker-player> from an import map, attributes as params (NFR-023)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/element.html');
  await expect(page.locator('#log')).toContainText('ready');
  const getEl = (path: string) =>
    page.evaluate(
      (p) =>
        (
          document.getElementById('hero') as unknown as {
            player: { params: { get(p: string): unknown } };
          }
        ).player.params.get(p),
      path,
    );
  expect(await getEl('passes.2.look.color')).toBe('#cfe8ff');
  expect(await getEl('passes.2.look.alpha')).toBe(0.4);
  await page.locator('#alpha').fill('0.7');
  await expect.poll(() => getEl('passes.2.look.alpha')).toBe(0.7);
  await expect(page.locator('#log')).not.toContainText('error');
  expect(errors).toEqual([]);
});
