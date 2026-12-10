import type { Rng } from '@flecker/core';

/** Decoded pixels, straight (not premultiplied) RGBA, row by row from the top. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/** What makes a pixel worth a particle: its brightness, its darkness or its coverage. */
export type WeighBy = 'luma' | 'dark' | 'alpha';

/** How {@link samplePixels} weighs and spreads its picks. */
export interface PixelOptions {
  readonly by: WeighBy;
  /** Weights below this (0–1) count as 0. */
  readonly threshold: number;
  /** Each weight is raised to this power: above 1 favours the strongest pixels. */
  readonly gamma: number;
  /** Random offset inside the pixel, in pixels. */
  readonly jitter: number;
}

/** Rec. 709 luma of 8-bit sRGB components, 0–1. */
const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/**
 * Seeded picks of pixels in proportion to their weight (ADR-0038): `count × 4` floats, per
 * particle `x, y` in image heights from the centre (y up), the pixel's tone (luma, 0–1) and
 * its sRGB packed as `r·65536 + g·256 + b` (exact in a float). Any count fills the image
 * evenly: repeats land on the same pixels and the jitter spreads them. An image with no
 * weight above the threshold gives zeros.
 */
export function samplePixels(img: Pixels, count: number, rng: Rng, o: PixelOptions): Float32Array {
  const { width: W, height: H, data } = img;
  const out = new Float32Array(count * 4);
  const cdf = new Float64Array(W * H);
  let total = 0;
  for (let i = 0; i < W * H; i++) {
    const a = (data[i * 4 + 3] as number) / 255;
    const l = luma(data[i * 4] as number, data[i * 4 + 1] as number, data[i * 4 + 2] as number);
    const w = o.by === 'alpha' ? a : (o.by === 'dark' ? 1 - l : l) * a;
    if (w > 0 && w >= o.threshold) total += w ** o.gamma;
    cdf[i] = total;
  }
  if (total === 0 || H === 0) return out;
  for (let n = 0; n < count; n++) {
    const r = rng() * total;
    let lo = 0;
    let hi = W * H - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cdf[mid] as number) <= r) lo = mid + 1;
      else hi = mid;
    }
    const x = lo % W;
    const y = (lo / W) | 0;
    const j = lo * 4;
    const R = data[j] as number;
    const G = data[j + 1] as number;
    const B = data[j + 2] as number;
    out[n * 4] = (x + 0.5 + (rng() - 0.5) * o.jitter - W / 2) / H;
    out[n * 4 + 1] = (H / 2 - (y + 0.5 + (rng() - 0.5) * o.jitter)) / H;
    out[n * 4 + 2] = luma(R, G, B);
    out[n * 4 + 3] = R * 65536 + G * 256 + B;
  }
  return out;
}
