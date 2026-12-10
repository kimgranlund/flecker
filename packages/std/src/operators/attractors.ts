import { p, type Rng } from '@flecker/core';
import { defineStdAttribute, defineStdOperator } from '../std.js';

type V3 = [number, number, number];
/** Writes the system's derivative at (x, y, z) into `out`. */
type Field<K> = (x: number, y: number, z: number, k: K, out: Float64Array) => void;

/**
 * Samples of an attractor's orbit (FR-103): seeded starts burnt in for `burn` steps of `dt`,
 * then one sample every 1–`stride` steps, so the samples follow the time the orbit spends in
 * each region. Each sample gets a seeded lifetime phase in `w`. Runs once, at prepare time.
 */
function orbit<K>(count: number, rng: Rng, k: K, f: Field<K>, start: V3, dt: number): Float32Array {
  const out = new Float32Array(count * 4);
  const chains = 16;
  // Allocation-free RK4: this runs for every sample at prepare time, during scene swaps.
  const q = new Float64Array(3);
  const a = new Float64Array(3);
  const b = new Float64Array(3);
  const c = new Float64Array(3);
  const d = new Float64Array(3);
  const h = dt / 2;
  const step = () => {
    const x = q[0] as number;
    const y = q[1] as number;
    const z = q[2] as number;
    f(x, y, z, k, a);
    f(x + h * (a[0] as number), y + h * (a[1] as number), z + h * (a[2] as number), k, b);
    f(x + h * (b[0] as number), y + h * (b[1] as number), z + h * (b[2] as number), k, c);
    f(x + dt * (c[0] as number), y + dt * (c[1] as number), z + dt * (c[2] as number), k, d);
    for (let j = 0; j < 3; j++)
      q[j] =
        (q[j] as number) +
        (dt / 6) *
          ((a[j] as number) + 2 * (b[j] as number) + 2 * (c[j] as number) + (d[j] as number));
  };
  let i = 0;
  for (let ch = 0; ch < chains; ch++) {
    q[0] = start[0] + rng() - 0.5;
    q[1] = start[1] + rng() - 0.5;
    q[2] = start[2] + rng() - 0.5;
    for (let s = 0; s < 2000; s++) step();
    const end = Math.round(((ch + 1) * count) / chains);
    for (; i < end; i++) {
      const n = 1 + Math.floor(rng() * 6);
      for (let s = 0; s < n; s++) step();
      out[i * 4] = q[0] as number;
      out[i * 4 + 1] = q[1] as number;
      out[i * 4 + 2] = q[2] as number;
      out[i * 4 + 3] = rng();
    }
  }
  return out;
}

// The slide along the orbit, shared by the three operators: midpoint steps of the system's
// field over the particle's age in its lifetime cycle, then centred and scaled. FIELD is the
// system's derivative of `q`.
const slide = (attr: string, field: string) => /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 o = $a.${attr};
  float u = fract($time / $p.life + o.w);
  x.life = u;
  float h = u * $p.life * $p.speed / float($p.steps);
  vec3 q = o.xyz;
  for (int i = 0; i < $p.steps; i++) {
    vec3 m = q;
    vec3 d = ${field};
    m = q + 0.5 * h * d;
    q += h * ${field};
  }
  return (q - $p.center) * $p.size;
}`;

/** The system's coefficients plus the slide's params. A plain call, so it can be marked pure. */
function withSlide<K extends object>(k: K, speed: number, center: V3, size: number, steps = 12) {
  return Object.assign({}, k, {
    /** Seconds each particle slides along the orbit before it starts over. */
    life: p.float(3, { min: 0.1, unit: 's' }),
    /** Units of the system's time travelled per second of the particle's life. */
    speed: p.float(speed, { min: 0 }),
    /** Midpoint steps per slide; a longer or faster slide needs more to stay on the orbit. */
    steps: p.int(steps, { min: 1, max: 64 }),
    /** Point of the system's space placed at the origin. */
    center: p.vec3(center),
    /** Scale from the system's units to output units. */
    size: p.float(size, { min: 0 }),
  });
}

// ---- Lorenz
type LorenzK = { sigma: number; rho: number; beta: number };
const lorenzField: Field<LorenzK> = (x, y, z, k, out) => {
  out[0] = k.sigma * (y - x);
  out[1] = x * (k.rho - z) - y;
  out[2] = x * y - k.beta * z;
};
const lorenzParams = {
  /** The σ coefficient of the Lorenz system, in dx = σ(y − x). */
  sigma: /* @__PURE__ */ p.float(10),
  /** The ρ coefficient of the Lorenz system, in dy = x(ρ − z) − y. */
  rho: /* @__PURE__ */ p.float(28),
  /** The β coefficient of the Lorenz system, in dz = xy − βz. */
  beta: /* @__PURE__ */ p.float(8 / 3),
};

/**
 * Samples of the Lorenz orbit for `lorenz`, made on the CPU at prepare time (xyz, and a
 * lifetime phase in w). Give it the same coefficients as the operator.
 *
 * @example
 * ```ts
 * attributes: { lorenzOrbit: lorenzOrbit({ rho: 30 }) }
 * ```
 */
export const lorenzOrbit = /* @__PURE__ */ defineStdAttribute({
  name: 'std/lorenzOrbit',
  size: 4,
  params: lorenzParams,
  generate: (count, rng, k) => orbit(count, rng, k, lorenzField, [1, 1, 25], 0.005),
});

/**
 * The Lorenz attractor as a streaming cloud (FR-103): each particle starts on a sample of
 * the orbit (`lorenzOrbit`) and slides along it for its lifetime of `life` seconds, at
 * `speed` units of the system's time a second, in `steps` midpoint steps of
 * dx = σ(y − x), dy = x(ρ − z) − y, dz = xy − βz; then the wrap starts it over. Steps
 * longer than about 0.05 of the system's time diverge (the default is 28 over 1.05). Output is
 * `(q − center) × size`, about unit size. Writes `x.life`. Ignores the incoming position.
 *
 * @example
 * ```ts
 * pipe(lorenz(), rotate({ x: -1.4, spin: 0.15 }), scale(0.42, { of: 'minSide' }))
 * ```
 */
export const lorenz = /* @__PURE__ */ defineStdOperator({
  name: 'std/lorenz',
  params: /* @__PURE__ */ withSlide(lorenzParams, 0.35, [0, 0, 25], 0.042, 28),
  attributes: { lorenzOrbit: /* @__PURE__ */ lorenzOrbit() },
  glsl: /* @__PURE__ */ slide(
    'lorenzOrbit',
    'vec3($p.sigma * (m.y - m.x), m.x * ($p.rho - m.z) - m.y, m.x * m.y - $p.beta * m.z)',
  ),
});

// ---- Aizawa
type AizawaK = { a: number; b: number; c: number; d: number; e: number; f: number };
const aizawaField: Field<AizawaK> = (x, y, z, k, out) => {
  out[0] = (z - k.b) * x - k.d * y;
  out[1] = k.d * x + (z - k.b) * y;
  out[2] = k.c + k.a * z - (z * z * z) / 3 - (x * x + y * y) * (1 + k.e * z) + k.f * z * x * x * x;
};
const aizawaParams = {
  /** The a coefficient of the Aizawa system, in the `az` term of dz. */
  a: /* @__PURE__ */ p.float(0.95),
  /** The b coefficient of the Aizawa system, in the `(z − b)` terms of dx and dy. */
  b: /* @__PURE__ */ p.float(0.7),
  /** The c coefficient of the Aizawa system, the constant term of dz. */
  c: /* @__PURE__ */ p.float(0.6),
  /** The d coefficient of the Aizawa system, which spins x and y about the axis. */
  d: /* @__PURE__ */ p.float(3.5),
  /** The e coefficient of the Aizawa system, in the `(1 + ez)` term of dz. */
  e: /* @__PURE__ */ p.float(0.25),
  /** The f coefficient of the Aizawa system, in the `fzx³` term of dz. */
  f: /* @__PURE__ */ p.float(0.1),
};

/**
 * Samples of the Aizawa orbit for `aizawa` (xyz, and a lifetime phase in w). Give it the
 * same coefficients as the operator.
 *
 * @example
 * ```ts
 * attributes: { aizawaOrbit: aizawaOrbit() }
 * ```
 */
export const aizawaOrbit = /* @__PURE__ */ defineStdAttribute({
  name: 'std/aizawaOrbit',
  size: 4,
  params: aizawaParams,
  generate: (count, rng, k) => orbit(count, rng, k, aizawaField, [0.1, 0, 0], 0.01),
});

/**
 * The Aizawa attractor (a sphere pierced by a tube along its axis) as a streaming cloud,
 * like `lorenz`: dx = (z − b)x − dy, dy = dx + (z − b)y,
 * dz = c + az − z³/3 − (x² + y²)(1 + ez) + fzx³. Writes `x.life`.
 *
 * @example
 * ```ts
 * pipe(aizawa(), rotate({ x: -1.2, spin: 0.2 }), scale(0.4, { of: 'minSide' }))
 * ```
 */
export const aizawa = /* @__PURE__ */ defineStdOperator({
  name: 'std/aizawa',
  params: /* @__PURE__ */ withSlide(aizawaParams, 1, [0, 0, 0.6], 0.75),
  attributes: { aizawaOrbit: /* @__PURE__ */ aizawaOrbit() },
  glsl: /* @__PURE__ */ slide(
    'aizawaOrbit',
    'vec3((m.z - $p.b) * m.x - $p.d * m.y, $p.d * m.x + (m.z - $p.b) * m.y, $p.c + $p.a * m.z - m.z * m.z * m.z / (1.0 + 2.0) - (m.x * m.x + m.y * m.y) * (1.0 + $p.e * m.z) + $p.f * m.z * m.x * m.x * m.x)',
  ),
});

// ---- Thomas
type ThomasK = { b: number };
const thomasField: Field<ThomasK> = (x, y, z, k, out) => {
  out[0] = Math.sin(y) - k.b * x;
  out[1] = Math.sin(z) - k.b * y;
  out[2] = Math.sin(x) - k.b * z;
};
const thomasParams = {
  /** The b coefficient of the Thomas system, the damping in each `− b·x` term. */
  b: /* @__PURE__ */ p.float(0.19, { min: 0 }),
};

/**
 * Samples of the Thomas orbit for `thomas` (xyz, and a lifetime phase in w). Give it the
 * same `b` as the operator.
 *
 * @example
 * ```ts
 * attributes: { thomasOrbit: thomasOrbit({ b: 0.2 }) }
 * ```
 */
export const thomasOrbit = /* @__PURE__ */ defineStdAttribute({
  name: 'std/thomasOrbit',
  size: 4,
  params: thomasParams,
  generate: (count, rng, k) => orbit(count, rng, k, thomasField, [1, 0, -1], 0.05),
});

/**
 * Thomas's cyclically symmetric attractor as a streaming cloud, like `lorenz`:
 * dx = sin y − bx, dy = sin z − by, dz = sin x − bz. Smaller `b` is more chaotic.
 * Writes `x.life`.
 *
 * @example
 * ```ts
 * pipe(thomas(), rotate({ x: 0.6, spin: 0.2 }), scale(0.4, { of: 'minSide' }))
 * ```
 */
export const thomas = /* @__PURE__ */ defineStdOperator({
  name: 'std/thomas',
  params: /* @__PURE__ */ withSlide(thomasParams, 2, [0, 0, 0], 0.2),
  attributes: { thomasOrbit: /* @__PURE__ */ thomasOrbit() },
  glsl: /* @__PURE__ */ slide(
    'thomasOrbit',
    'vec3(sin(m.y) - $p.b * m.x, sin(m.z) - $p.b * m.y, sin(m.x) - $p.b * m.z)',
  ),
});
