import { expect, type Page, test } from '@playwright/test';

// Mean RGB of a small square of the page, from a screenshot decoded in the page.
async function meanRGB(
  page: Page,
  x: number,
  y: number,
  size = 24,
): Promise<[number, number, number]> {
  const png = await page.screenshot({
    clip: { x: x - size / 2, y: y - size / 2, width: size, height: size },
  });
  return page.evaluate(async (b64): Promise<[number, number, number]> => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let r = 0;
    let g2 = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i] ?? 0;
      g2 += d[i + 1] ?? 0;
      b += d[i + 2] ?? 0;
    }
    const n = d.length / 4;
    return [r / n, g2 / n, b / n];
  }, png.toString('base64'));
}

test('M7 galaxy: loads, draws a warm core over a dark backdrop, no errors (FR-100, FR-102)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/#galaxy');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#title')).toHaveText('Galaxy');
  await page.waitForFunction(
    () => (window as unknown as { player: { state: string } }).player.state === 'running',
  );
  await page.waitForTimeout(1500); // past the reveal
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const core = await meanRGB(page, width / 2, height / 2);
  // Backdrop only: centred, below the nav and above the tilted disc.
  const corner = await meanRGB(page, width / 2, 80);
  // The core is bright and warm (ramp `from`); the backdrop is near black.
  expect(Math.max(...core)).toBeGreaterThan(120);
  expect(core[0]).toBeGreaterThanOrEqual(core[2]);
  expect(Math.max(...corner)).toBeLessThan(60); // backdrop inner #171127 peaks at 39
  await expect(page.locator('#log')).not.toContainText('error');
  await expect(page.locator('#log')).not.toContainText('warn');
  expect(errors).toEqual([]);
});
