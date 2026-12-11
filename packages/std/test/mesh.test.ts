import { describe, expect, it } from 'vitest';
import {
  meshStream,
  packNormal,
  prepareMesh,
  readGltf,
  sampleMesh,
  unpackNormal,
} from '../src/sources/mesh.js';
import { findSources } from '../src/sources/walk.js';
import { loadMesh } from '../src/sources-mesh.js';

/** A small seeded generator, so tests do not depend on core's internals. */
const seeded = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

type Json = Record<string, unknown>;
const enc = new TextEncoder();

/** A .glb from glTF JSON and its binary chunk. */
function glb(json: Json, bin: Uint8Array): Uint8Array {
  let js = enc.encode(JSON.stringify(json));
  js = Uint8Array.from([...js, ...new Array((4 - (js.length % 4)) % 4).fill(32)]);
  const padded = Uint8Array.from([...bin, ...new Array((4 - (bin.length % 4)) % 4).fill(0)]);
  const out = new Uint8Array(12 + 8 + js.length + 8 + padded.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, out.length, true);
  v.setUint32(12, js.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  const b = 20 + js.length;
  v.setUint32(b, padded.length, true);
  v.setUint32(b + 4, 0x004e4942, true);
  out.set(padded, b + 8);
  return out;
}

const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/**
 * glTF JSON for one primitive: float positions, then optional indices of `indexType`
 * (5121, 5123 or 5125), with `node` as the one root node's extra fields.
 */
function model(
  positions: number[],
  indices?: number[],
  { indexType = 5123, node = {} as Json, extra = {} as Json } = {},
) {
  const pos = bytes(new Float32Array(positions));
  const Index = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[indexType] as
    | Uint8ArrayConstructor
    | Uint16ArrayConstructor
    | Uint32ArrayConstructor;
  const idx = indices ? bytes(new Index(indices)) : new Uint8Array();
  const bin = concat(pos, idx);
  const json: Json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, ...node }],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0 }, ...(indices ? { indices: 1 } : {}) }],
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteLength: pos.length },
      ...(indices ? [{ buffer: 0, byteOffset: pos.length, byteLength: idx.length }] : []),
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3' },
      ...(indices
        ? [{ bufferView: 1, componentType: indexType, count: indices.length, type: 'SCALAR' }]
        : []),
    ],
    ...extra,
  };
  return { json, bin };
}

/** The same model as `.gltf` JSON with its buffer as a base64 `data:` URI. */
function embedded(json: Json, bin: Uint8Array): Uint8Array {
  const uri = `data:application/octet-stream;base64,${btoa(String.fromCharCode(...bin))}`;
  const buffers = [{ byteLength: bin.length, uri }];
  return enc.encode(JSON.stringify({ ...json, buffers }));
}

// A unit right triangle in the xy plane, facing +z.
const TRI = [0, 0, 0, 1, 0, 0, 0, 1, 0];
const close = (a: ArrayLike<number>, b: number[], eps = 1e-6) => {
  for (const [i, v] of b.entries()) expect(a[i] as number).toBeCloseTo(v, -Math.log10(eps));
};

describe('readGltf (FR-107, ADR-0043)', () => {
  it('reads a .glb without indices, and with 8, 16 and 32-bit indices', () => {
    const quad = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
    const want = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0];
    const { json, bin } = model([...TRI]);
    close(readGltf(glb(json, bin)), TRI);
    for (const indexType of [5121, 5123, 5125]) {
      const m = model(quad, [0, 1, 2, 0, 2, 3], { indexType });
      close(readGltf(glb(m.json, m.bin)), want);
    }
  });

  it('reads .gltf JSON whose buffer is a data: URI', () => {
    const { json, bin } = model([...TRI]);
    close(readGltf(embedded(json, bin)), TRI);
  });

  it('reads interleaved positions through byteStride', () => {
    // Each vertex: x, y, z, then one float of something else.
    const inter = new Float32Array([0, 0, 0, 9, 1, 0, 0, 9, 0, 1, 0, 9]);
    const { json } = model([...TRI]);
    (json.bufferViews as Json[])[0] = { buffer: 0, byteLength: 48, byteStride: 16 };
    close(readGltf(glb(json, bytes(inter))), TRI);
  });

  it('applies translation, rotation and scale, a matrix, and a parent node', () => {
    const s = Math.SQRT1_2;
    // A quarter turn about x takes y to z.
    const turned = model([...TRI], undefined, {
      node: { rotation: [s, 0, 0, s], scale: [2, 2, 2], translation: [0, 0, 5] },
    });
    close(readGltf(glb(turned.json, turned.bin)), [0, 0, 5, 2, 0, 5, 0, 0, 7], 1e-5);
    // The same as a matrix on a parent of the mesh's node.
    const parent = model([...TRI]);
    parent.json.nodes = [
      { children: [1], matrix: [2, 0, 0, 0, 0, 0, 2, 0, 0, -2, 0, 0, 0, 0, 5, 1] },
      { mesh: 0 },
    ];
    close(readGltf(glb(parent.json, parent.bin)), [0, 0, 5, 2, 0, 5, 0, 0, 7], 1e-5);
  });

  it('keeps a mirrored triangle front-facing', () => {
    const { json, bin } = model([...TRI], undefined, { node: { scale: [-1, 1, 1] } });
    const tris = readGltf(glb(json, bin));
    expect(prepareMesh(tris).normals[2]).toBeCloseTo(1, 6);
  });

  it('skips primitives that are not triangles', () => {
    const { json, bin } = model([...TRI, 3, 3, 3, 4, 4, 4]);
    (json.accessors as Json[])[0] = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
    const lines = { attributes: { POSITION: 0 }, mode: 1 };
    json.meshes = [{ primitives: [lines, { attributes: { POSITION: 0 } }] }];
    expect(readGltf(glb(json, bin)).length).toBe(9);
  });

  it('refuses what it cannot read, each with a reason', () => {
    const { json, bin } = model([...TRI], [0, 1, 2]);
    const file = glb(json, bin);
    const refuses = (b: Uint8Array, why: RegExp) => expect(() => readGltf(b)).toThrow(why);
    refuses(enc.encode('hello'), /^glTF: not a glTF file$/);
    refuses(file.subarray(0, file.length - 8), /cut short/);
    refuses(
      glb({ ...json, extensionsRequired: ['KHR_draco_mesh_compression'] }, bin),
      /needs KHR_draco_mesh_compression/,
    );
    const sparse = structuredClone(json);
    (sparse.accessors as Json[])[0] = { ...(sparse.accessors as Json[])[0], sparse: {} };
    refuses(glb(sparse, bin), /sparse accessors/);
    refuses(
      enc.encode(JSON.stringify({ ...json, buffers: [{ byteLength: 1, uri: 'mesh.bin' }] })),
      /separate file/,
    );
    const ints = structuredClone(json);
    (ints.accessors as Json[])[0] = { ...(ints.accessors as Json[])[0], componentType: 5123 };
    refuses(glb(ints, bin), /positions must be floats/);
    refuses(
      glb(model([...TRI], [0, 1, 7]).json, model([...TRI], [0, 1, 7]).bin),
      /past the positions/,
    );
    const long = structuredClone(json);
    (long.accessors as Json[])[0] = { ...(long.accessors as Json[])[0], count: 50 };
    refuses(glb(long, bin), /runs past its buffer/);
    refuses(glb({ ...json, scenes: [{ nodes: [] }] }, bin), /no triangles/);
  });
});

describe('packNormal', () => {
  it('round-trips directions on both hemispheres within 0.1°, exactly in a float', () => {
    const rng = seeded(7);
    for (let i = 0; i < 2000; i++) {
      const z = rng() * 2 - 1;
      const a = rng() * 2 * Math.PI;
      const r = Math.sqrt(1 - z * z);
      const n = [r * Math.cos(a), r * Math.sin(a), z] as const;
      const p = packNormal(...n);
      expect(Math.fround(p)).toBe(p);
      const [x, y, w] = unpackNormal(p);
      expect(x * n[0] + y * n[1] + w * n[2]).toBeGreaterThan(Math.cos((0.1 * Math.PI) / 180));
    }
    const axes: [number, number, number][] = [
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [0, -1, 0],
    ];
    for (const n of axes) close(unpackNormal(packNormal(...n)), n, 1e-3);
  });
});

describe('prepareMesh and sampleMesh (FR-107, ADR-0043)', () => {
  // Two triangles in the xy plane: areas 1 and 3 (a 2 × 1 and a 2 × 3 right triangle).
  const world = new Float32Array([0, 0, 0, 2, 0, 0, 0, 1, 0, 10, 0, 0, 12, 0, 0, 10, 3, 0]);

  it('centres the mesh on its bounds and scales it to mesh heights', () => {
    const { tris } = prepareMesh(world);
    const ys = [...tris].filter((_, i) => i % 3 === 1);
    const xs = [...tris].filter((_, i) => i % 3 === 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1, 6);
    expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 6);
    // A mesh flat in y is scaled by its largest extent instead.
    const flat = prepareMesh(new Float32Array([0, 0, 0, 4, 0, 0, 0, 0, 2]));
    expect(Math.max(...flat.tris) - Math.min(...flat.tris)).toBeCloseTo(1, 6);
  });

  it('picks triangles by area, each point inside its triangle, with its normal', () => {
    const mesh = prepareMesh(world);
    const pts = sampleMesh(mesh, 8000, seeded(3));
    const t = mesh.tris;
    let big = 0;
    for (let p = 0; p < 8000; p++) {
      const x = pts[p * 4] as number;
      const y = pts[p * 4 + 1] as number;
      expect(pts[p * 4 + 2]).toBe(0);
      expect(pts[p * 4 + 3]).toBe(packNormal(0, 0, 1));
      // Which triangle: the big one lies right of x = (10 - 6) / 3 - 2 in mesh heights.
      const k = x > (t[9] as number) - 1e-5 ? 1 : 0;
      big += k;
      // Inside the right triangle with its corner at (ax, ay), legs w along x and h along y.
      const ax = t[k * 9] as number;
      const ay = t[k * 9 + 1] as number;
      const w = (t[k * 9 + 3] as number) - ax;
      const h = (t[k * 9 + 7] as number) - ay;
      const u = (x - ax) / w;
      const v = (y - ay) / h;
      expect(u).toBeGreaterThanOrEqual(-1e-5);
      expect(v).toBeGreaterThanOrEqual(-1e-5);
      expect(u + v).toBeLessThanOrEqual(1 + 1e-5);
    }
    // Three quarters of the area, so about three quarters of the points.
    expect(big / 8000).toBeGreaterThan(0.73);
    expect(big / 8000).toBeLessThan(0.77);
  });

  it('gives the same points for the same seed, and others for another', () => {
    const mesh = prepareMesh(world);
    expect(sampleMesh(mesh, 500, seeded(9))).toEqual(sampleMesh(mesh, 500, seeded(9)));
    expect(sampleMesh(mesh, 500, seeded(9))).not.toEqual(sampleMesh(mesh, 500, seeded(10)));
  });

  it('never picks a triangle of no area, and gives zeros for a mesh with none', () => {
    const withLine = new Float32Array([...world.slice(0, 9), 5, 5, 0, 6, 6, 0, 7, 7, 0]);
    const mesh = prepareMesh(withLine);
    expect(mesh.cdf[1]).toBe(mesh.cdf[0]);
    const pts = sampleMesh(mesh, 2000, seeded(4));
    const t = mesh.tris;
    for (let p = 0; p < 2000; p++)
      expect(pts[p * 4] as number).toBeLessThan((t[3] as number) + 1e-5);
    const none = prepareMesh(new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]));
    expect(sampleMesh(none, 10, seeded(1)).every((v) => v === 0)).toBe(true);
  });
});

describe('meshStream and normals (FR-046, ADR-0044)', () => {
  // Three triangles facing +z, +x and a slant, so every normal differs.
  const world = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 2, 1, 0, 2, 0, 1, 0, 0, 2, 1, 0, 2, 0, 1, 3,
  ]);

  it('gives the unit normal of each pick with size 3, the one size 4 packs', () => {
    const mesh = prepareMesh(world);
    const pts = sampleMesh(mesh, 3000, meshStream('/a.glb', 1));
    const nrm = sampleMesh(mesh, 3000, meshStream('/a.glb', 1), 3);
    expect(nrm.length).toBe(9000);
    const seen = new Set<string>();
    for (let p = 0; p < 3000; p++) {
      const n = [nrm[p * 3], nrm[p * 3 + 1], nrm[p * 3 + 2]] as number[];
      expect(Math.hypot(...n)).toBeCloseTo(1, 5);
      const u = unpackNormal(pts[p * 4 + 3] as number);
      for (let k = 0; k < 3; k++)
        expect(Math.abs((u[k] as number) - (n[k] as number))).toBeLessThan(2e-3);
      seen.add(n.map((v) => v.toFixed(2)).join());
    }
    expect(seen.size).toBe(3);
  });

  it('is the same stream for the same src and seed, another for either changed', () => {
    const take = (r: () => number) => Array.from({ length: 5 }, r);
    expect(take(meshStream('/a.glb', 1))).toEqual(take(meshStream('/a.glb', 1)));
    expect(take(meshStream('/a.glb', 1))).not.toEqual(take(meshStream('/a.glb', 2)));
    expect(take(meshStream('/a.glb', 1))).not.toEqual(take(meshStream('/b.glb', 1)));
    for (const v of take(meshStream('/a.glb', 7))) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('loadMesh and the walk (FR-108, ADR-0043)', () => {
  const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
  const { json, bin } = model([...TRI]);
  const url = `data:model/gltf-binary;base64,${b64(glb(json, bin))}`;

  it('finds each std/meshPoints src once, beside images and paths', () => {
    const ref = (name: string, src?: string) => ({ name, params: src ? { src } : {} });
    const scene = {
      a: [ref('std/meshPoints', '/m.glb'), ref('std/meshPoints', '/m.glb')],
      b: { c: ref('std/meshPoints'), d: ref('std/imagePoints', '/i.png') },
      e: ref('std/meshNormals', '/n.glb'),
    };
    expect(findSources(scene).sort()).toEqual(['image /i.png', 'mesh /m.glb', 'mesh /n.glb']);
  });

  it('reads a mesh from its URL, ready to sample', async () => {
    const src = await loadMesh(url);
    expect(src.error).toBeUndefined();
    expect(src.mesh?.tris.length).toBe(9);
    expect(src.mesh?.cdf[0]).toBeGreaterThan(0);
  });

  it('gives an error naming the URL for a file it cannot read, and never rejects', async () => {
    const bad = `data:model/gltf-binary;base64,${b64(new Uint8Array([1, 2, 3]))}`;
    expect((await loadMesh(bad)).error).toBe(`${bad}: glTF: not a glTF file`);
    const draco = `data:model/gltf+json;base64,${b64(enc.encode(JSON.stringify({ ...json, extensionsRequired: ['KHR_draco_mesh_compression'] })))}`;
    expect((await loadMesh(draco)).error).toMatch(/: glTF: needs KHR_draco_mesh_compression/);
  });

  it('gives a fetch error for a host it cannot reach (the HTTP status is checked in e2e)', async () => {
    expect((await loadMesh('http://127.0.0.1:1/x.glb')).error).toMatch(
      /^http:\/\/127\.0\.0\.1:1\/x\.glb: could not be fetched/,
    );
  });
});
