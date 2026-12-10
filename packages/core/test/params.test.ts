import { describe, expect, it } from 'vitest';
import { p } from '../src/params/builders.js';
import { coerce, glslType, uniformSize, writeUniform } from '../src/params/coerce.js';
import { parseHex, srgbToLinear } from '../src/params/color.js';

describe('params', () => {
  it('builders keep defaults and options', () => {
    expect(p.float(2, { min: 0, max: 4 })).toEqual({ type: 'float', default: 2, min: 0, max: 4 });
    expect(p.count(100).structural).toBe(true);
    expect(p.enum(['a', 'b'], 'b')).toMatchObject({
      type: 'enum',
      values: ['a', 'b'],
      default: 'b',
    });
  });

  it('clamps numbers into range and reports it', () => {
    expect(coerce(p.float(1, { min: 0, max: 2 }), 5)).toEqual({
      ok: true,
      value: 2,
      clamped: true,
    });
    expect(coerce(p.float(1, { min: 0, max: 2 }), 1.5)).toEqual({
      ok: true,
      value: 1.5,
      clamped: false,
    });
    expect(coerce(p.int(1), 2.6)).toMatchObject({ ok: true, value: 3 });
    expect(coerce(p.vec2([0, 0], { min: [0, -1], max: 1 }), [-1, -2])).toEqual({
      ok: true,
      value: [0, -1],
      clamped: true,
    });
  });

  it('rejects wrong types without throwing', () => {
    expect(coerce(p.float(1), '1').ok).toBe(false);
    expect(coerce(p.float(1), Number.NaN).ok).toBe(false);
    expect(coerce(p.bool(true), 1).ok).toBe(false);
    expect(coerce(p.vec3([0, 0, 0]), [1, 2]).ok).toBe(false);
    expect(coerce(p.color('#fff'), 'red').ok).toBe(false);
    expect(coerce(p.color('#fff'), '#ffff').ok).toBe(false);
    expect(coerce(p.color('#fff', { alpha: true }), '#ffff').ok).toBe(true);
    expect(coerce(p.enum(['a', 'b'], 'a'), 'c').ok).toBe(false);
  });

  it('text params are structural strings, cut to maxLength (ADR-0033)', () => {
    expect(p.text('HELLO')).toEqual({ type: 'text', default: 'HELLO', structural: true });
    expect(coerce(p.text('a'), 'WAVE')).toEqual({ ok: true, value: 'WAVE', clamped: false });
    expect(coerce(p.text('a', { maxLength: 3 }), 'WAVES')).toEqual({
      ok: true,
      value: 'WAV',
      clamped: true,
    });
    expect(coerce(p.text('a'), 'x'.repeat(70))).toMatchObject({ clamped: true });
    expect(coerce(p.text('a'), 3)).toMatchObject({ ok: false });
    expect(glslType(p.text('a'))).toBeNull();
  });

  it('parses hex and converts sRGB to linear', () => {
    expect(parseHex('#fff')).toEqual([1, 1, 1, 1]);
    expect(parseHex('#00000080')?.[3]).toBeCloseTo(128 / 255);
    expect(parseHex('#ggg')).toBeNull();
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3);
  });

  it('writes uniform data: linear colour, radians, enum index', () => {
    const f = new Float32Array(4);
    writeUniform(p.color('#5E8484'), '#5E8484', f);
    expect(f[0]).toBeCloseTo(srgbToLinear(0x5e / 255), 5);
    expect(f[1]).toBeCloseTo(srgbToLinear(0x84 / 255), 5);
    writeUniform(p.angle(0), 180, f);
    expect(f[0]).toBeCloseTo(Math.PI);
    const i = new Int32Array(1);
    writeUniform(p.enum(['a', 'b', 'c'], 'a'), 'c', i);
    expect(i[0]).toBe(2);
    expect(glslType(p.color('#fff'))).toBe('vec3');
    expect(glslType(p.color('#fff', { alpha: true }))).toBe('vec4');
    expect(glslType(p.count(3))).toBeNull();
    expect(uniformSize(p.vec4([0, 0, 0, 0]))).toBe(4);
  });
});
