import type { Rng } from '@flecker/core';

/** One subpath, flattened: x, y pairs in the path's own units. */
export type Polyline = number[];

const TAU = 2 * Math.PI;

/**
 * Parse SVG path data (every command of the grammar, absolute and relative) and flatten it
 * into polylines (ADR-0038): curves into `seg` straight pieces, arcs into one piece per
 * 1/`seg` of a half turn (at least one). Parsing stops at the first token that is not a
 * number where one is due, keeping what came before. Subpaths of a single point are dropped.
 */
export function parsePath(d: string, seg = 16): Polyline[] {
  const tok = d.match(/[a-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
  const lines: Polyline[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // The last control point, reflected by S and T.
  let cx = 0;
  let cy = 0;
  let line: Polyline = [];
  const n = () => {
    const t = tok[i++];
    return t === undefined || /^[a-z]$/i.test(t) ? Number.NaN : +t;
  };
  const start = (px: number, py: number) => {
    line = [px, py];
    lines.push(line);
  };
  const put = (px: number, py: number) => {
    if (!line.length) start(x, y);
    line.push(px, py);
    x = px;
    y = py;
  };
  const curve = (pieces: number, at: (t: number) => [number, number]) => {
    for (let k = 1; k <= pieces; k++) {
      const [px, py] = at(k / pieces);
      line.push(px, py);
    }
  };
  while (i < tok.length) {
    if (/^[a-z]$/i.test(tok[i] as string)) cmd = tok[i++] as string;
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    let nx = x;
    let ny = y;
    let kx = Number.NaN;
    let ky = Number.NaN;
    if (C === 'Z') {
      if (line.length) put(sx, sy);
      line = [];
      x = sx;
      y = sy;
      cx = x;
      cy = y;
      cmd = '';
      if (i < tok.length && !/^[a-z]$/i.test(tok[i] as string)) break;
      continue;
    }
    if (C === 'M') {
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(nx + ny)) break;
      start(nx, ny);
      x = nx;
      y = ny;
      sx = nx;
      sy = ny;
      cmd = rel ? 'l' : 'L';
      cx = x;
      cy = y;
      continue;
    }
    if (C === 'L' || C === 'H' || C === 'V') {
      nx = C === 'V' ? x : ox + n();
      ny = C === 'H' ? y : oy + n();
      if (Number.isNaN(nx + ny)) break;
      put(nx, ny);
    } else if (C === 'C' || C === 'S' || C === 'Q' || C === 'T') {
      const quad = C === 'Q' || C === 'T';
      const smooth = C === 'S' || C === 'T';
      const x0 = x;
      const y0 = y;
      const x1 = smooth ? 2 * x0 - cx : ox + n();
      const y1 = smooth ? 2 * y0 - cy : oy + n();
      const x2 = quad ? x1 : ox + n();
      const y2 = quad ? y1 : oy + n();
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(x1 + y1 + x2 + y2 + nx + ny)) break;
      if (!line.length) start(x0, y0);
      curve(seg, (t) => {
        const u = 1 - t;
        return quad
          ? [u * u * x0 + 2 * u * t * x1 + t * t * nx, u * u * y0 + 2 * u * t * y1 + t * t * ny]
          : [
              u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * nx,
              u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ny,
            ];
      });
      x = nx;
      y = ny;
      kx = x2;
      ky = y2;
    } else if (C === 'A') {
      let rx = Math.abs(n());
      let ry = Math.abs(n());
      const phi = (n() * Math.PI) / 180;
      const large = n();
      const sweep = n();
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(rx + ry + phi + large + sweep + nx + ny)) break;
      if (!line.length) start(x, y);
      if (!rx || !ry) line.push(nx, ny);
      else {
        // Endpoint to centre parameterisation (SVG 1.1, appendix F.6.5).
        const co = Math.cos(phi);
        const si = Math.sin(phi);
        const hx = (x - nx) / 2;
        const hy = (y - ny) / 2;
        const px = co * hx + si * hy;
        const py = -si * hx + co * hy;
        const l = (px * px) / (rx * rx) + (py * py) / (ry * ry);
        if (l > 1) {
          rx *= Math.sqrt(l);
          ry *= Math.sqrt(l);
        }
        const num = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
        const den = rx * rx * py * py + ry * ry * px * px;
        const s = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num) / (den || 1));
        const qx = (s * rx * py) / ry;
        const qy = (-s * ry * px) / rx;
        const mx = co * qx - si * qy + (x + nx) / 2;
        const my = si * qx + co * qy + (y + ny) / 2;
        const a0 = Math.atan2((py - qy) / ry, (px - qx) / rx);
        let da = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - a0;
        if (sweep && da < 0) da += TAU;
        if (!sweep && da > 0) da -= TAU;
        curve(Math.max(1, Math.ceil((Math.abs(da) / Math.PI) * seg)), (t) => {
          const a = a0 + da * t;
          const ex = rx * Math.cos(a);
          const ey = ry * Math.sin(a);
          return [mx + co * ex - si * ey, my + si * ex + co * ey];
        });
      }
      x = nx;
      y = ny;
    } else break;
    cx = Number.isNaN(kx) ? x : kx;
    cy = Number.isNaN(ky) ? y : ky;
  }
  return lines.filter((l) => l.length > 2);
}

/**
 * Seeded picks along `lines`, evenly by length (ADR-0038): `count × 4` floats, per particle
 * `x, y` in heights of `viewBox` (`[minX, minY, width, height]`) from its centre, y up; its
 * arc position over the whole drawing, 0–1 in document order; and its subpath's index over
 * the last index (0 for one subpath). `jitter` spreads points across the stroke, in path
 * units. A drawing with no length gives zeros.
 */
export function samplePath(
  lines: readonly Polyline[],
  viewBox: readonly [number, number, number, number],
  count: number,
  rng: Rng,
  jitter: number,
): Float32Array {
  const out = new Float32Array(count * 4);
  const cum: number[] = [];
  const at: number[] = []; // per piece: subpath, index of its end point
  let total = 0;
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li] as Polyline;
    for (let k = 2; k < l.length; k += 2) {
      const dx = (l[k] as number) - (l[k - 2] as number);
      const dy = (l[k + 1] as number) - (l[k - 1] as number);
      total += Math.hypot(dx, dy);
      cum.push(total);
      at.push(li, k);
    }
  }
  const [vx, vy, vw, vh] = viewBox;
  if (total === 0 || !vh) return out;
  const last = Math.max(1, lines.length - 1);
  for (let p = 0; p < count; p++) {
    const r = rng() * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cum[mid] as number) <= r) lo = mid + 1;
      else hi = mid;
    }
    const l = lines[at[lo * 2] as number] as Polyline;
    const k = at[lo * 2 + 1] as number;
    const before = lo ? (cum[lo - 1] as number) : 0;
    const f = (r - before) / ((cum[lo] as number) - before || 1);
    const px = (l[k - 2] as number) + ((l[k] as number) - (l[k - 2] as number)) * f;
    const py = (l[k - 1] as number) + ((l[k + 1] as number) - (l[k - 1] as number)) * f;
    out[p * 4] = (px + (rng() - 0.5) * jitter - vx - vw / 2) / vh;
    out[p * 4 + 1] = (vy + vh / 2 - (py + (rng() - 0.5) * jitter)) / vh;
    out[p * 4 + 2] = r / total;
    out[p * 4 + 3] = (at[lo * 2] as number) / last;
  }
  return out;
}
