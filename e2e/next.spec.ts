import { expect, test } from '@playwright/test';

const NEXT = 'http://127.0.0.1:4180/';

test.describe('Next.js example (FR-082, ADR-0029)', () => {
  test('the server render has the page and the stage container, but no canvas', async ({
    request,
  }) => {
    const html = await (await request.get(NEXT)).text();
    expect(html).toContain('Server-rendered copy under the hero.');
    expect(html).toContain('style="position:relative;');
    expect(html).not.toContain('<canvas');
  });

  test('hydrates, reaches ready, forwards params and swaps scenes without a remount', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(NEXT);
    await expect(page.locator('#status')).toHaveText('ready');
    const canvas = await page.evaluateHandle(() => document.querySelector('canvas'));
    const get = (path: string) =>
      page.evaluate(
        (p) =>
          (
            window as unknown as { player: { params: { get(p: string): unknown } } }
          ).player.params.get(p),
        path,
      );
    expect(await get('passes.2.look.alpha')).toBe(0.5);
    await page.locator('#alpha').fill('0.25');
    await expect.poll(() => get('passes.2.look.alpha')).toBe(0.25);
    await page.locator('#swap').click();
    await expect.poll(() => get('passes.0.look.color')).toBe('#E0E0E0');
    expect(await get('passes.0.look.size')).toBe(2.5);
    // Back to the hero: its memoised params object is unchanged and must apply again.
    await page.locator('#swap').click();
    await expect.poll(() => get('passes.2.look.alpha')).toBe(0.25);
    // Same canvas, same player: setScene, not a remount (FR-005).
    expect(await page.evaluate((c) => c === document.querySelector('canvas'), canvas)).toBe(true);
    expect(await page.locator('canvas').count()).toBe(1);
    expect(errors).toEqual([]);
  });

  // FR-113: the React code in the getting-started guide is this page.
  test('the guide page reaches ready; changing the size and pausing raise no error', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`${NEXT}guide`);
    await expect(page.locator('output')).toHaveText('ready');
    await page.getByLabel('Point size').fill('3');
    await expect(page.locator('canvas')).toHaveCount(1);
    await page.getByRole('button', { name: 'Pause' }).click();
    expect(errors).toEqual([]);
  });

  test('a scene change re-applies an unchanged params object', async ({ page }) => {
    await page.goto(`${NEXT}stable`);
    const get = () =>
      page.evaluate(() =>
        (
          window as unknown as { player: { params: { get(p: string): unknown } } | null }
        ).player?.params.get('passes.0.look.size'),
      );
    await expect.poll(get).toBe(4.5);
    await page.locator('#swap').click();
    // The new scene's default is 2; the same PARAMS object must be set on it too.
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as { player: { params: { get(p: string): unknown } } }
          ).player.params.get('passes.0.look.size'),
        ),
      )
      .toBe(4.5);
  });
});
