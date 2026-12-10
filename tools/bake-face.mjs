// Bake a portrait photo into a geometry map for a particle scene.
// Usage: node tools/bake-face.mjs <photo> <out.png> [--previews <dir>] [--size 360]
//
// Runs in headless Chromium (canvas decodes the photo; no image libraries needed) and writes
// one RGBA PNG at --size px wide:
//   R  tone: the photo's luminance (0 black … 255 white)
//   G  depth: 0 at the silhouette's edge … 255 nearest the camera
//   B  weight: how many particles a pixel draws (light skin and feature edges get most)
//   A  255 inside the cut-out, 0 for background
//
// Background: a quadratic fitted to the bright pixels round the border models the backdrop;
// pixels close to it that connect to the border are background, then the largest remaining
// region with its holes filled is the subject.
// Depth: the silhouette is inflated (distance to the background, shaped as a circular
// profile, so the head reads as a dome and the neck as a narrower one), plus a band-pass of
// the shading on skin (the photo is front-lit: lit ridges like the nose come forward, shadowed
// hollows like the eye sockets go back). It is a plausible relief, not a measured one.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';

const [photo, out] = process.argv
  .slice(2)
  .filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
if (!photo || !out) {
  console.error(
    'Usage: node tools/bake-face.mjs <photo> <out.png> [--previews <dir>] [--size 360]',
  );
  process.exit(1);
}
const previews = arg('previews');
const size = Number(arg('size', 360));
const mime =
  { '.png': 'image/png', '.webp': 'image/webp' }[extname(photo).toLowerCase()] ?? 'image/jpeg';
const dataUrl = `data:${mime};base64,${readFileSync(photo).toString('base64')}`;

// Everything below `bake` runs in the page.
async function bake({ dataUrl, size }) {
  const img = await createImageBitmap(await (await fetch(dataUrl)).blob(), {
    colorSpaceConversion: 'none',
  });
  const W = size;
  const H = Math.round((img.height / img.width) * size);
  const N = W * H;
  const cv = new OffscreenCanvas(W, H);
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, W, H);
  const rgba = cx.getImageData(0, 0, W, H).data;
  const L = new Float32Array(N);
  for (let i = 0; i < N; i++)
    L[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;

  // Separable box blur, applied three times ≈ gaussian with sigma ≈ r.
  const blur = (src, r) => {
    const a = Float32Array.from(src);
    const b = new Float32Array(N);
    r = Math.max(1, Math.round(r));
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < H; y++) {
        let s = 0;
        for (let x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))];
        for (let x = 0; x < W; x++) {
          b[y * W + x] = s / (2 * r + 1);
          s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)];
        }
      }
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let y = -r; y <= r; y++) s += b[Math.min(H - 1, Math.max(0, y)) * W + x];
        for (let y = 0; y < H; y++) {
          a[y * W + x] = s / (2 * r + 1);
          s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x];
        }
      }
    }
    return a;
  };

  // 1. Backdrop model: least-squares quadratic over bright border pixels.
  const band = Math.round(W * 0.04);
  const rows = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (x >= band && x < W - band && y >= band && y < H - band) continue;
      const l = L[y * W + x];
      if (l < 0.55) continue;
      const u = x / W - 0.5;
      const v = y / H - 0.5;
      rows.push([[1, u, v, u * u, v * v, u * v], l]);
    }
  const A = Array.from({ length: 6 }, () => new Float64Array(7));
  for (const [f, l] of rows)
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j];
      A[i][6] += f[i] * l;
    }
  for (let i = 0; i < 6; i++) A[i][i] += 1e-6;
  for (let c = 0; c < 6; c++) {
    let p = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 6; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < 7; j++) A[r][j] -= k * A[c][j];
    }
  }
  const coef = A.map((row, i) => row[6] / row[i]);
  const bg = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / W - 0.5;
      const v = y / H - 0.5;
      const f = [1, u, v, u * u, v * v, u * v];
      bg[y * W + x] = f.reduce((s, fi, i) => s + fi * coef[i], 0);
    }

  // 2. Background = pixels near the backdrop that connect to the border.
  const Ls = blur(L, 1);
  const near = new Uint8Array(N);
  for (let i = 0; i < N; i++) near[i] = Math.abs(Ls[i] - bg[i]) < 0.05 ? 1 : 0;
  const flood = (seedOk, pass) => {
    const seen = new Uint8Array(N);
    const stack = [];
    for (let x = 0; x < W; x++)
      for (const y of [0, H - 1]) if (seedOk(y * W + x)) stack.push(y * W + x);
    for (let y = 0; y < H; y++)
      for (const x of [0, W - 1]) if (seedOk(y * W + x)) stack.push(y * W + x);
    for (const i of stack) seen[i] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % W;
      const y = (i / W) | 0;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < W - 1 ? i + 1 : -1,
        y > 0 ? i - W : -1,
        y < H - 1 ? i + W : -1,
      ])
        if (j >= 0 && !seen[j] && pass(j)) {
          seen[j] = 1;
          stack.push(j);
        }
    }
    return seen;
  };
  const back = flood(
    (i) => near[i] === 1,
    (j) => near[j] === 1,
  );
  let mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = back[i] ? 0 : 1;
  // Largest component.
  const label = new Int32Array(N).fill(-1);
  let best = -1;
  let bestSize = 0;
  for (let s = 0, id = 0; s < N; s++) {
    if (!mask[s] || label[s] >= 0) continue;
    const stack = [s];
    label[s] = id;
    let n = 0;
    while (stack.length) {
      const i = stack.pop();
      n++;
      const x = i % W;
      const y = (i / W) | 0;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < W - 1 ? i + 1 : -1,
        y > 0 ? i - W : -1,
        y < H - 1 ? i + W : -1,
      ])
        if (j >= 0 && mask[j] && label[j] < 0) {
          label[j] = id;
          stack.push(j);
        }
    }
    if (n > bestSize) {
      bestSize = n;
      best = id;
    }
    id++;
  }
  for (let i = 0; i < N; i++) mask[i] = label[i] === best ? 1 : 0;
  // Fill holes: background not reachable from the border becomes subject.
  const outside = flood(
    (i) => mask[i] === 0,
    (j) => mask[j] === 0,
  );
  for (let i = 0; i < N; i++) if (!outside[i]) mask[i] = 1;
  // Smooth the edge.
  const soft = blur(mask, 1.5);
  mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = soft[i] > 0.65 ? 1 : 0;

  // 3. Distance to the background (chamfer 3-4; the image border is not an edge).
  const INF = 1e9;
  const d = new Float32Array(N);
  for (let i = 0; i < N; i++) d[i] = mask[i] ? INF : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? INF : d[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!d[i]) continue;
      d[i] = Math.min(
        d[i],
        at(x - 1, y) + 3,
        at(x, y - 1) + 3,
        at(x - 1, y - 1) + 4,
        at(x + 1, y - 1) + 4,
      );
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!d[i]) continue;
      d[i] = Math.min(
        d[i],
        at(x + 1, y) + 3,
        at(x, y + 1) + 3,
        at(x + 1, y + 1) + 4,
        at(x - 1, y + 1) + 4,
      );
    }
  for (let i = 0; i < N; i++) d[i] = d[i] >= INF ? W : d[i] / 3;

  // 4. Depth. The head is an ellipsoid fitted to the silhouette above the neck; the neck and
  // shoulders are a thinner inflation set back from it; shading relief rides on the head.
  const widths = new Float32Array(H);
  const sumX = new Float32Array(H);
  let top = H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (mask[y * W + x]) {
        widths[y]++;
        sumX[y] += x;
        if (y < top) top = y;
      }
  let headRow = top;
  for (let y = Math.round(H * 0.15); y < H * 0.6; y++) if (widths[y] > widths[headRow]) headRow = y;
  let neckRow = headRow + 1;
  for (let y = headRow + 1; y < H * 0.95; y++) if (widths[y] < widths[neckRow]) neckRow = y;
  const hx = sumX[headRow] / widths[headRow];
  const ha = widths[headRow] / 2;
  const hb = ((neckRow - top) / 2) * 1.04;
  const hy = top + hb;
  // A shallow head with a flat front: a full ellipsoid reads as a balloon.
  const Zh = ha * 0.6;
  const R = W * 0.1;
  const lo = blur(L, W * 0.06);
  const mid = blur(L, W * 0.01);
  const tone6 = blur(L, W * 0.015);
  const z = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      const u = (x - hx) / ha;
      const v = (y - hy) / hb;
      const e = 1 - u * u - v * v;
      const head = e > 0 ? e ** 0.3 * Zh : 0;
      const t = Math.min(d[i], R) / R;
      const body = Math.sqrt(1 - (1 - t) * (1 - t)) * R * 1.4;
      // Smooth max, so the jaw meets the neck without a crease.
      const k = W * 0.03;
      const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (head - body)) / k));
      const base = body + (head - body) * h + k * h * (1 - h);
      const skin = Math.min(1, Math.max(0, (tone6[i] - 0.3) / 0.2));
      const cap = W * 0.04;
      const relief =
        cap * Math.tanh(((mid[i] - lo[i]) * W * 0.3) / cap) * skin * Math.min(1, e * 3);
      z[i] = base + (e > 0 ? relief : 0);
    }
  const zs = blur(z, W * 0.004);
  let zmax = 0;
  for (let i = 0; i < N; i++) if (mask[i]) zmax = Math.max(zmax, zs[i]);

  // 5. Weight: light skin plus feature edges.
  const g = blur(L, W * 0.003);
  const weight = new Float32Array(N);
  let wmax = 0;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      const gx = g[i + 1] - g[i - 1];
      const gy = g[i + W] - g[i - W];
      const edge = Math.min(1, Math.hypot(gx, gy) * 9);
      // The outer few pixels hold backdrop bleed (a light halo): fade them out.
      const rim = Math.min(1, d[i] / (W * 0.012));
      weight[i] = (0.06 + L[i] ** 1.8 + 0.7 * edge * rim) * rim;
      wmax = Math.max(wmax, weight[i]);
    }

  const map = new ImageData(W, H);
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    map.data[i * 4] = Math.round(L[i] * Math.min(1, d[i] / (W * 0.012)) * 255);
    map.data[i * 4 + 1] = Math.round(Math.max(0, zs[i] / zmax) * 255);
    map.data[i * 4 + 2] = Math.max(1, Math.round((weight[i] / wmax) * 255));
    map.data[i * 4 + 3] = 255;
  }
  const toUrl = async (imageData, w = W, h = H) => {
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').putImageData(imageData, 0, 0);
    const b = await c.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await b.arrayBuffer());
  };
  const channel = (fn) => {
    const im = new ImageData(W, H);
    for (let i = 0; i < N; i++) {
      const v = fn(i);
      im.data.set([v, v, v, 255], i * 4);
    }
    return im;
  };
  const cut = new ImageData(W, H);
  for (let i = 0; i < N; i++)
    cut.data.set([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], mask[i] ? 255 : 0], i * 4);
  // A turned point preview: 3/4 view, depth in px over the width.
  const turned = (angle) => {
    const S = 480;
    const im = new ImageData(S, S);
    const acc = new Float32Array(S * S);
    const k = S / Math.max(W, H);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (let y = 0; y < H; y += 1)
      for (let x = 0; x < W; x += 1) {
        const i = y * W + x;
        if (!mask[i]) continue;
        const px = x - W / 2;
        const pz = zs[i];
        const rx = px * ca + pz * sa;
        const sx = Math.round(S / 2 + rx * k);
        const sy = Math.round((y - H / 2) * k + S / 2);
        if (sx >= 0 && sx < S && sy >= 0 && sy < S) acc[sy * S + sx] += 0.25 + L[i];
      }
    for (let i = 0; i < S * S; i++) {
      const v = Math.min(255, acc[i] * 120);
      im.data.set([v, v, v, 255], i * 4);
    }
    return toUrl(im, S, S);
  };
  const result = {
    W,
    H,
    zmaxOverWidth: zmax / W,
    map: Array.from(await toUrl(map)),
    previews: {
      cutout: Array.from(await toUrl(cut)),
      depth: Array.from(
        await toUrl(channel((i) => (mask[i] ? Math.round((zs[i] / zmax) * 255) : 0))),
      ),
      weight: Array.from(await toUrl(channel((i) => Math.round((weight[i] / wmax) * 255)))),
      turned: Array.from(await turned(0.6)),
      profile: Array.from(await turned(1.45)),
    },
  };
  return result;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('about:blank');
  const r = await page.evaluate(bake, { dataUrl, size });
  writeFileSync(out, Buffer.from(r.map));
  console.log(`${out}: ${r.W}×${r.H}, relief ${(r.zmaxOverWidth * 100).toFixed(1)}% of the width`);
  if (previews) {
    mkdirSync(previews, { recursive: true });
    for (const [name, bytes] of Object.entries(r.previews))
      writeFileSync(join(previews, `${name}.png`), Buffer.from(bytes));
    console.log(`previews in ${previews}`);
  }
} finally {
  await browser.close();
}
