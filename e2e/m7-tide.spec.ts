import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, ready } from './helpers.js';

test('std/grid lays cols × rows points on a centred lattice by index', async ({ page }) => {
  await open(page);
  await mountScene(
    page,
    `const { grid, flatPoint } = std;
     return pp.defineScene({
       particles: { main: pp.particles({ count: 12, position: pp.pipe(grid({ cols: 4, rows: 3, width: 3, depth: 2 })) }) },
       passes: [pp.draw('main', flatPoint())],
     });`,
    { reveal: false, capture: true },
  );
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const pos = (await page.evaluate(`Array.from(window.player.capture('main'))`)) as number[];
  for (let i = 0; i < 12; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    expect(pos[i * 3]).toBeCloseTo(col - 1.5, 5);
    expect(pos[i * 3 + 1]).toBeCloseTo(row - 1, 5);
    expect(pos[i * 3 + 2]).toBe(0);
  }
});

// A small Tide on the 300 × 200 fixture canvas, with no swells, so only ripples move it.
const TILT = -1.12;
const SHEET = `const { grid, rotate, scale, ripple, drops, flatPoint } = std;
  return pp.defineScene({
    particles: {
      sheet: pp.particles({
        count: 60 * 40,
        position: pp.pipe(
          grid({ cols: 60, rows: 40, width: 2.6, depth: 2.6 }),
          rotate({ x: ${TILT} }),
          scale(0.5, { of: 'maxSide' }),
          ripple(pp.signal('drops'), { squash: ${Math.cos(TILT)}, amplitude: 30 }),
        ),
      }),
    },
    signals: { drops: drops() },
    passes: [pp.draw('sheet', flatPoint())],
  });`;

const screenPos = (page: Page) =>
  page.evaluate(`Array.from(window.player.capture('sheet', 'screen'))`) as Promise<number[]>;

/** Click the fixture canvas at (x, y) CSS px from its centre, y up; return before and after. */
async function pressAndCapture(page: Page, at: { x: number; y: number }) {
  await mountScene(page, SHEET, { reveal: false, capture: true });
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  await page.waitForTimeout(200);
  const before = await screenPos(page);
  const box = (await page.locator('canvas').boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await page.mouse.click(box.x + box.width / 2 + at.x, box.y + box.height / 2 - at.y);
  await page.waitForTimeout(600);
  return { before, after: await screenPos(page), side: Math.min(box.width, box.height) };
}

test('std/ripple: a press drops rings that move the sheet near it, not far away (ADR-0032)', async ({
  page,
}) => {
  await open(page);
  const at = { x: -20, y: -10 };
  const { before, after, side } = await pressAndCapture(page, at);
  let near = 0;
  let far = 0;
  for (let i = 0; i < before.length / 3; i++) {
    const x = before[i * 3] as number;
    const y = before[i * 3 + 1] as number;
    const moved = Math.abs((after[i * 3 + 1] as number) - y);
    const d = Math.hypot(x - at.x, (y - at.y) / Math.cos(TILT));
    if (d < 0.08 * side) near = Math.max(near, moved);
    if (d > 0.6 * side) far = Math.max(far, moved);
  }
  expect(near).toBeGreaterThan(2);
  expect(far).toBeLessThan(0.01);
});

test('std/drops stays off under reduced motion (FR-034)', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await open(page);
  const { before, after } = await pressAndCapture(page, { x: 0, y: -10 });
  let moved = 0;
  for (let i = 0; i < before.length; i++)
    moved = Math.max(moved, Math.abs((after[i] as number) - (before[i] as number)));
  expect(moved).toBeLessThan(0.01);
  await ctx.close();
});

test('Tide loads in the gallery and draws without errors (FR-100)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/#tide');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#title')).toHaveText('Tide');
  await expect(page.locator('#log')).not.toContainText('error');
  await expect(page.locator('#log')).not.toContainText('warn');
  expect(errors).toEqual([]);
});
