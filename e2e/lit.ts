import type { Page } from '@playwright/test';

/**
 * The share of a screenshot's pixels that are lit (r + g + b over 90), decoded in `page`
 * (FR-112, ADR-0037). Read pixels from an element screenshot, as the page shows them: a
 * WebGL canvas read back says nothing without `preserveDrawingBuffer`, and Safari drops
 * additive light (alpha 0) on a transparent canvas that Chromium shows
 * (docs/03-specs/color-and-blending.md). Used by e2e/m9-site.spec.ts and tools/check-scene.mjs.
 */
export async function litShare(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (data) => {
    const bmp = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
    if (!g) return 0;
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let n = 0;
    for (let i = 0; i < px.length; i += 4)
      if ((px[i] ?? 0) + (px[i + 1] ?? 0) + (px[i + 2] ?? 0) > 90) n++;
    return n / (bmp.width * bmp.height);
  }, png.toString('base64'));
}
