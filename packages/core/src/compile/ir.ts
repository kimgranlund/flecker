import type { SourceMapEntry } from './link.js';

/** GLSL types a uniform can have. */
export type UniformType = 'float' | 'int' | 'bool' | 'vec2' | 'vec3' | 'vec4';

/** A param-driven uniform of one pass. Built-ins (`uTime`, `uView`, `uPhase_*`) are listed in `PassIR.builtins`. */
export interface UniformIR {
  /** Uniform name in the program, e.g. `u_layer_0.radius`. */
  readonly name: string;
  readonly type: UniformType;
  /** Param path whose value feeds it, e.g. `passes.0.layers.0.radius`. */
  readonly path: string;
}

/** A linked program (ir spec). `id` is the hash of its sources, so identical programs are shared. */
export interface ProgramIR {
  readonly id: string;
  readonly lang: 'glsl300es';
  readonly vertex: string;
  readonly fragment: string;
  /** Fragment line ranges → plugin use, for annotated compile errors (NFR-053). */
  readonly sourceMap: readonly SourceMapEntry[];
  /** The same for the vertex shader. */
  readonly vertexSourceMap?: readonly SourceMapEntry[];
  /** Transform-feedback outputs (position capture, ADR-0022). */
  readonly feedback?: readonly string[];
}

/** Vertex attribute data of one particle set (ir spec). */
export interface BufferIR {
  /** `<set>.<attribute>`. */
  readonly id: string;
  /** Hash of generator, params, count and seed: equal keys hold equal data. */
  readonly key: string;
  readonly size: 1 | 2 | 3 | 4;
  readonly count: number;
}

/** A vertex attribute a pass binds: `in <type> a_<name>` from a buffer, or from a state's current buffer. */
export interface AttributeIR {
  readonly name: string;
  readonly buffer: string;
  readonly size: 1 | 2 | 3 | 4;
  /** Set for `state_<name>` attributes: the state (`state:<name>`) whose current buffer to read. */
  readonly state?: string;
}

/** Per-particle simulation state: two `vec4 × count` buffers, swapped each step (ADR-0024). */
export interface StateIR {
  /** `state:<name>`. */
  readonly id: string;
  readonly name: string;
  readonly set: string;
  readonly count: number;
}

/** An offscreen target: `density:<set>`, a `size²` additive count (pass-graph spec). */
export interface TargetIR {
  readonly id: string;
  readonly size: number;
  /** `density`: RG16F when float targets render and blend, else RGBA8 storing a quarter. */
  readonly format: 'density';
}

/** A signal uniform a pass uploads from the signal's live array (signals spec). */
export interface SignalUniformIR {
  /** `uSig_<signal>_<field>`. */
  readonly uniform: string;
  readonly type: 'float' | 'vec2' | 'vec3' | 'vec4';
  /** Array length; 0 for a plain uniform. */
  readonly array: number;
}

/** A clock phase a program reads: `uPhase_<x>` ← `clock.phases[name]`. */
export interface PhaseIR {
  readonly uniform: string;
  readonly name: string;
}

/** One pass, in execution order. `capture` passes run only on `capture(set)`. */
export interface PassIR {
  /** Scene path, e.g. `passes.0`; `capture.<set>` for capture passes. */
  readonly id: string;
  readonly kind: 'screen' | 'raw' | 'draw' | 'capture' | 'simulate' | 'density' | 'present';
  readonly program?: string;
  readonly primitive?: 'fullscreen' | 'points';
  readonly blend: 'none' | 'premultiplied';
  /** Param uniforms this pass uploads. Values are kept per pass, even when the program is shared. */
  readonly uniforms: readonly UniformIR[];
  /** Built-in uniforms the program reads (`uTime`, `uView`). */
  readonly builtins: readonly string[];
  /** Phase uniforms the program reads. */
  readonly phases: readonly PhaseIR[];
  /** Particle set drawn (draw, capture): `count` points with these attributes. */
  readonly set?: string;
  readonly count?: number;
  readonly attributes?: readonly AttributeIR[];
  /** Resources read and written (`state:<name>`, `density:<set>`, `screen`); they order the passes. */
  readonly reads: readonly string[];
  readonly writes: readonly string[];
  /** Simulate passes: the state written (ping-pong). Density passes: the target written. */
  readonly state?: string;
  readonly target?: string;
  /** Targets sampled: sampler uniform → target id. */
  readonly textures?: readonly { readonly uniform: string; readonly target: string }[];
  /** Signal uniforms the program reads. */
  readonly signals?: readonly SignalUniformIR[];
}

/** Compiler output: backend-agnostic data with no GL enums (ADR-0003). */
export interface IR {
  readonly hash: string;
  readonly programs: readonly ProgramIR[];
  readonly buffers: readonly BufferIR[];
  readonly states: readonly StateIR[];
  readonly targets: readonly TargetIR[];
  readonly passes: readonly PassIR[];
}

/** FNV-1a, 32-bit, as 8 hex digits. Stable across runs, for program caching. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
