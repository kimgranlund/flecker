import type { Rng } from '@flecker/core';

/**
 * A mesh ready to sample (ADR-0043): triangles in mesh heights from the centre of the
 * mesh's bounds, y up (9 floats each), each triangle's unit normal (3 floats), and the
 * cumulative area table over the triangles. The loader builds it; the attribute only picks.
 */
export interface Mesh {
  readonly tris: Float32Array;
  readonly normals: Float32Array;
  readonly cdf: Float64Array;
}

// glTF's JSON, only the parts the reader uses.
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  sparse?: unknown;
}
interface Node {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}
interface Gltf {
  extensionsRequired?: string[];
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: Node[];
  meshes?: {
    primitives: { attributes: { POSITION?: number }; indices?: number; mode?: number }[];
  }[];
  accessors?: Accessor[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  buffers?: { uri?: string; byteLength: number }[];
}

const fail = (why: string): never => {
  throw new Error(`glTF: ${why}`);
};

/** Bytes and reader of each component type the reader takes: unsigned 8, 16, 32 and float. */
const READ: Record<number, [number, (v: DataView, at: number) => number]> = {
  5121: [1, (v, at) => v.getUint8(at)],
  5123: [2, (v, at) => v.getUint16(at, true)],
  5125: [4, (v, at) => v.getUint32(at, true)],
  5126: [4, (v, at) => v.getFloat32(at, true)],
};

/** The values of accessor `i`, `size` per element, checked against its buffer. */
function read(g: Gltf, buffers: Uint8Array[], i: number, size: number): Float64Array {
  const a = g.accessors?.[i] ?? fail(`no accessor ${i}`);
  if (a.sparse) fail('sparse accessors are not supported');
  const [bytes, get] = READ[a.componentType] ?? fail(`accessor ${i} has an unsupported type`);
  if ((a.type === 'VEC3' ? 3 : a.type === 'SCALAR' ? 1 : 0) !== size)
    fail(`accessor ${i} is ${a.type}`);
  const bv = g.bufferViews?.[a.bufferView ?? -1] ?? fail(`accessor ${i} has no data`);
  const buf = buffers[bv.buffer] ?? fail(`no buffer ${bv.buffer}`);
  const stride = bv.byteStride || bytes * size;
  const start = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const end = a.count ? start + (a.count - 1) * stride + bytes * size : start;
  if (end > buf.length || end - (bv.byteOffset ?? 0) > bv.byteLength)
    fail(`accessor ${i} runs past its buffer`);
  const view = new DataView(buf.buffer, buf.byteOffset + start);
  const out = new Float64Array(a.count * size);
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < size; c++) out[k * size + c] = get(view, k * stride + c * bytes);
  return out;
}

/** A node's own transform, column-major. */
function local(n: Node): number[] {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  // biome-ignore format: a matrix reads best in its columns
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ] as number[];
}

/** a × b, both 4 × 4 and column-major. */
function mul(a: number[], b: number[]): number[] {
  const o: number[] = [];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += (a[k * 4 + i] as number) * (b[j * 4 + k] as number);
      o[j * 4 + i] = s;
    }
  return o;
}

/** The buffer a URI names, if it is a base64 `data:` URI. */
function dataUri(uri: string | undefined): Uint8Array {
  const m = /^data:[^,]*;base64,(.*)$/.exec(uri ?? '');
  if (!m)
    return fail(
      uri ? 'a buffer is a separate file; embed it or export .glb' : 'a buffer has no data',
    );
  return Uint8Array.from(atob(m[1] as string), (c) => c.charCodeAt(0));
}

/** Splits a `.glb` into its JSON and binary chunk, or returns null if it is not one. */
function glb(bytes: Uint8Array): { json: Gltf; bin?: Uint8Array | undefined } | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || v.getUint32(0, true) !== 0x46546c67) return null;
  let json: Gltf | undefined;
  let bin: Uint8Array | undefined;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const len = v.getUint32(at, true);
    const body = bytes.subarray(at + 8, at + 8 + len);
    if (body.length < len) fail('the .glb is cut short');
    const type = v.getUint32(at + 4, true);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === 0x004e4942) bin = body;
    at += 8 + len;
  }
  return { json: json ?? fail('the .glb has no JSON chunk'), bin };
}

/**
 * Reads a `.glb`, or `.gltf` JSON whose buffers are base64 `data:` URIs, into world-space
 * triangles, 9 floats each (ADR-0043): every triangle primitive of every mesh in the
 * default scene, with node transforms applied (a mirroring transform keeps the winding
 * front-facing). Other primitive modes are skipped. Throws an `Error` starting `glTF:` for a
 * file it cannot read: one that is not glTF, is cut short, lists anything in
 * `extensionsRequired` or uses sparse accessors, keeps a buffer in a separate file, or has
 * no triangles.
 */
export function readGltf(bytes: Uint8Array): Float32Array {
  let file: { json: Gltf; bin?: Uint8Array | undefined } | null;
  try {
    file = glb(bytes) ?? { json: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch (e) {
    throw (e as Error).message.startsWith('glTF:') ? e : new Error('glTF: not a glTF file');
  }
  const g = file.json;
  if (typeof g !== 'object' || !g) return fail('not a glTF file');
  if (g.extensionsRequired?.length)
    fail(`needs ${g.extensionsRequired.join(', ')}, which is not supported`);
  const buffers = (g.buffers ?? []).map((b, i) =>
    i === 0 && file.bin && b.uri === undefined ? file.bin : dataUri(b.uri),
  );
  const out: number[] = [];
  const visit = (ni: number, parent: number[], depth: number) => {
    const node = g.nodes?.[ni] ?? fail(`no node ${ni}`);
    if (depth > 64) fail('the node tree is too deep');
    const m = mul(parent, local(node));
    // A negative determinant mirrors the mesh, which reverses its winding.
    const det =
      (m[0] as number) *
        ((m[5] as number) * (m[10] as number) - (m[6] as number) * (m[9] as number)) -
      (m[4] as number) *
        ((m[1] as number) * (m[10] as number) - (m[2] as number) * (m[9] as number)) +
      (m[8] as number) *
        ((m[1] as number) * (m[6] as number) - (m[2] as number) * (m[5] as number));
    const mesh =
      node.mesh === undefined ? undefined : (g.meshes?.[node.mesh] ?? fail(`no mesh ${node.mesh}`));
    for (const prim of mesh?.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined) continue;
      if (g.accessors?.[prim.attributes.POSITION]?.componentType !== 5126)
        fail('positions must be floats');
      const pos = read(g, buffers, prim.attributes.POSITION, 3);
      const idx = prim.indices === undefined ? undefined : read(g, buffers, prim.indices, 1);
      const count = idx ? idx.length : pos.length / 3;
      for (let k = 0; k < count - (count % 3); k++) {
        // Swap a triangle's last two corners when the transform mirrors it.
        const c = det < 0 && k % 3 ? k + (k % 3 === 1 ? 1 : -1) : k;
        const v = idx ? (idx[c] as number) : c;
        if (v * 3 >= pos.length) fail('an index points past the positions');
        const x = pos[v * 3] as number;
        const y = pos[v * 3 + 1] as number;
        const z = pos[v * 3 + 2] as number;
        for (let r = 0; r < 3; r++)
          out.push(
            (m[r] as number) * x +
              (m[4 + r] as number) * y +
              (m[8 + r] as number) * z +
              (m[12 + r] as number),
          );
      }
    }
    for (const c of node.children ?? []) visit(c, m, depth + 1);
  };
  // biome-ignore format: the identity reads best in its columns
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of g.scenes?.[g.scene ?? 0]?.nodes ?? []) visit(r, I, 0);
  if (!out.length) fail('no triangles in the default scene');
  return new Float32Array(out);
}

/** Bits per axis of a packed normal: two of them fit a float's 24-bit mantissa exactly. */
const BITS = 4096;

/**
 * A unit normal packed into one float, exactly (ADR-0043): its octahedron map, 12 bits
 * per axis, as `u × 4096 + v`.
 */
export function packNormal(x: number, y: number, z: number): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l;
  let v = y / l;
  if (z < 0)
    [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)];
  const q = (t: number) => Math.round((t * 0.5 + 0.5) * (BITS - 1));
  return q(u) * BITS + q(v);
}

/** The unit normal a {@link packNormal} value holds. */
export function unpackNormal(p: number): [number, number, number] {
  let u = (Math.floor(p / BITS) / (BITS - 1)) * 2 - 1;
  let v = ((p % BITS) / (BITS - 1)) * 2 - 1;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0)
    [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)];
  const l = Math.hypot(u, v, z) || 1;
  return [u / l, v / l, z / l];
}

/**
 * Centres world-space triangles on their bounds and scales them to mesh heights (the
 * bounds' y extent, or the largest extent for a flat mesh lying in y), then builds each
 * triangle's unit normal and the cumulative area table (ADR-0043). Triangles of no area
 * add nothing and are never picked.
 */
export function prepareMesh(world: Float32Array): Mesh {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < world.length; i++) {
    const a = i % 3;
    lo[a] = Math.min(lo[a] as number, world[i] as number);
    hi[a] = Math.max(hi[a] as number, world[i] as number);
  }
  const ext = hi.map((h, a) => h - (lo[a] as number));
  const unit = (ext[1] as number) || Math.max(...ext) || 1;
  const tris = new Float32Array(world.length);
  for (let i = 0; i < world.length; i++) {
    const a = i % 3;
    tris[i] = ((world[i] as number) - ((lo[a] as number) + (hi[a] as number)) / 2) / unit;
  }
  const n = tris.length / 9;
  const normals = new Float32Array(n * 3);
  const cdf = new Float64Array(n);
  let total = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const e = [3, 4, 5, 6, 7, 8].map(
      (k) => (tris[o + k] as number) - (tris[o + (k % 3)] as number),
    );
    const [ux, uy, uz, vx, vy, vz] = e as [number, number, number, number, number, number];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const len = Math.hypot(cx, cy, cz);
    total += len / 2;
    cdf[t] = total;
    normals.set(len ? [cx / len, cy / len, cz / len] : [0, 0, 1], t * 3);
  }
  return { tris, normals, cdf };
}

/**
 * The stream a mesh's points are drawn from (ADR-0044): Mulberry32 seeded by an FNV-1a hash
 * of `src` and `seed`, so `std/meshPoints` and `std/meshNormals` with the same `src` and
 * `seed` pick the same triangles and points.
 */
export function meshStream(src: string, seed: number): Rng {
  let a = 0x811c9dc5 ^ seed;
  for (let i = 0; i < src.length; i++) a = Math.imul(a ^ src.charCodeAt(i), 0x01000193);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seeded points on a mesh's surface, evenly by area (FR-107, ADR-0043). With `size` 4,
 * `count × 4` floats: per particle `x, y, z` in mesh heights and its triangle's packed
 * normal. With `size` 3, the same picks' unit normals instead (ADR-0044). A triangle is drawn
 * in proportion to its area through the table, then a point uniformly inside it. A mesh of
 * no area gives zeros.
 */
export function sampleMesh(mesh: Mesh, count: number, rng: Rng, size: 3 | 4 = 4): Float32Array {
  const { tris, normals, cdf } = mesh;
  const out = new Float32Array(count * size);
  const total = cdf[cdf.length - 1] ?? 0;
  if (!(total > 0)) return out;
  for (let p = 0; p < count; p++) {
    const r = rng() * total;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cdf[mid] as number) <= r) lo = mid + 1;
      else hi = mid;
    }
    let s = rng();
    let t = rng();
    if (s + t > 1) {
      s = 1 - s;
      t = 1 - t;
    }
    if (size === 3) {
      out.set(normals.subarray(lo * 3, lo * 3 + 3), p * 3);
      continue;
    }
    const o = lo * 9;
    for (let a = 0; a < 3; a++) {
      const A = tris[o + a] as number;
      out[p * 4 + a] =
        A + s * ((tris[o + 3 + a] as number) - A) + t * ((tris[o + 6 + a] as number) - A);
    }
    out[p * 4 + 3] = packNormal(
      normals[lo * 3] as number,
      normals[lo * 3 + 1] as number,
      normals[lo * 3 + 2] as number,
    );
  }
  return out;
}
