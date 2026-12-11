// Shared by the guide modules: each one's default export runs its code on a stage element,
// checks what its guide says it does, and resolves to a cleanup function. The guide pages
// run them live, and e2e/m9-site.spec.ts runs them in every browser.

/** Resolves when `player` is ready; rejects if it reported an error first. */
export function ready(player) {
  return new Promise((resolve, reject) => {
    let error = null;
    player.on('error', (err) => {
      error ??= err;
      reject(new Error(`${err.path}: ${err.message}`));
    });
    player.on('ready', () => error || resolve());
  });
}

/** Throws unless `ok`, so a guide whose code stops doing what it says fails its test. */
export function check(ok, message) {
  if (!ok) throw new Error(`check failed: ${message}`);
}

/** The colour of the centre pixel of a PNG blob, as `[r, g, b, a]` bytes. */
export async function centre(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const g = canvas.getContext('2d');
  g.drawImage(bmp, 0, 0);
  return [...g.getImageData(bmp.width >> 1, bmp.height >> 1, 1, 1).data];
}
