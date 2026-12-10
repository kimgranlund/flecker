import type { Issue } from '../define/resolve.js';
import { coerce, writeUniform } from '../params/coerce.js';
import type { Ease } from '../types.js';
import type { ParamEntry } from './particles.js';

/** One key of a timeline track: `[time, value, ease?]`, time in scene seconds (ADR-0035). */
export type Keyframe = readonly [time: number, value: unknown, ease?: Ease];

/** A scene's keyframes: param path → keys, strictly increasing in time (FR-023). */
export type Timeline = Readonly<Record<string, readonly Keyframe[]>>;

const EASES: readonly Ease[] = ['linear', 'easeIn', 'easeOut', 'easeInOut'];
const KEYFRAMED = new Set(['float', 'int', 'angle', 'vec2', 'vec3', 'vec4', 'color']);

/** A compiled track: typed arrays the player mixes each frame without allocating. */
export interface Track {
  readonly path: string;
  readonly entry: ParamEntry;
  readonly times: Float64Array;
  /** Uniform data of each key, 4 floats a key (colours already linear). */
  readonly data: Float32Array;
  /** Ease of the segment ending at each key, as an index into `linear, easeIn, easeOut, easeInOut`. */
  readonly eases: Uint8Array;
  /** Components written (1–4). */
  readonly size: number;
  /** The mixed value, reused every frame. */
  readonly out: Float32Array;
  /** Vector value handed to a raw pass or hook, written in place; `null` for scalars. */
  readonly vec: number[] | null;
}

const SIZES: Readonly<Record<string, number>> = { vec2: 2, vec3: 3, vec4: 4, color: 4 };

/**
 * Compile `timeline` against the scene's params (ADR-0035). A bad track is an error at
 * `timeline.<path>` and is left out; the others run.
 */
export function compileTimeline(
  timeline: Timeline | undefined,
  params: ReadonlyMap<string, ParamEntry>,
  errors: Issue[],
): Track[] {
  const tracks: Track[] = [];
  if (!timeline || typeof timeline !== 'object') return tracks;
  for (const [path, keys] of Object.entries(timeline)) {
    const at = `timeline.${path}`;
    const fail = (message: string): void => {
      errors.push({ path: at, message });
    };
    const entry = params.get(path);
    if (!entry) {
      fail(`unknown param path "${path}"`);
      continue;
    }
    const param = entry.param;
    if (entry.structural) {
      fail('a structural param rebuilds the scene and can’t be keyframed');
      continue;
    }
    if (!KEYFRAMED.has(param.type)) {
      fail(`a ${param.type} param has no values between keys and can’t be keyframed`);
      continue;
    }
    if (param.type === 'color' && entry.target) {
      fail('a colour read by a raw pass or hook can’t be keyframed (a string per frame)');
      continue;
    }
    if (!Array.isArray(keys) || keys.length === 0) {
      fail('expected an array of [time, value, ease?] keys');
      continue;
    }
    const n = keys.length;
    const times = new Float64Array(n);
    const data = new Float32Array(n * 4);
    const eases = new Uint8Array(n);
    const one = new Float32Array(4);
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const key = keys[i];
      const where = `${at}.${i}`;
      if (!Array.isArray(key) || key.length < 2 || key.length > 3) {
        errors.push({ path: where, message: 'expected [time, value, ease?]' });
        ok = false;
        break;
      }
      const [t, value, ease] = key as unknown as Keyframe;
      if (
        typeof t !== 'number' ||
        !Number.isFinite(t) ||
        (i > 0 && t <= (times[i - 1] as number))
      ) {
        errors.push({ path: `${where}.0`, message: 'key times must be finite and increasing' });
        ok = false;
        break;
      }
      const e = ease === undefined ? 0 : EASES.indexOf(ease);
      if (e < 0) {
        errors.push({ path: `${where}.2`, message: `unknown ease ${JSON.stringify(ease)}` });
        ok = false;
        break;
      }
      const c = coerce(param, value);
      if (!c.ok) {
        errors.push({ path: `${where}.1`, message: c.reason });
        ok = false;
        break;
      }
      one.fill(0);
      if (param.type === 'color' && !param.alpha) one[3] = 1;
      writeUniform(param, c.value, one);
      times[i] = t;
      data.set(one, i * 4);
      eases[i] = e;
    }
    if (!ok) continue;
    const size = SIZES[param.type] ?? 1;
    const vec = entry.target && size > 1 ? Array.from(data.subarray(0, size)) : null;
    tracks.push({ path, entry, times, data, eases, size, out: new Float32Array(4), vec });
  }
  return tracks;
}

/** Mix `track` at scene time `t` into `track.out` (ADR-0035). Allocates nothing. */
export function sampleTrack(track: Track, t: number): Float32Array {
  const { times, data, out } = track;
  const n = times.length;
  let i = 0;
  while (i < n && (times[i] as number) <= t) i++;
  // i: first key after t. Before the first or after the last key, that key's value holds.
  const a = i === 0 ? 0 : i - 1;
  const b = i === n ? n - 1 : i;
  let k = 0;
  if (a !== b) {
    const ta = times[a] as number;
    const u = (t - ta) / ((times[b] as number) - ta);
    // The clock's eases, inlined: a call per track per frame boxed its double argument.
    const e = track.eases[b] as number;
    k =
      e === 0
        ? u
        : e === 1
          ? u * u
          : e === 2
            ? u * (2 - u)
            : u < 0.5
              ? 2 * u * u
              : -1 + (4 - 2 * u) * u;
  }
  for (let j = 0; j < 4; j++) {
    const x = data[a * 4 + j] as number;
    out[j] = x + ((data[b * 4 + j] as number) - x) * k;
  }
  if (track.entry.param.type === 'int') out[0] = Math.round(out[0] as number);
  return out;
}
