import { describe, expect, it } from 'vitest';
import type { PlayerError } from '../src/errors.js';
import { Emitter } from '../src/runtime/emitter.js';

type Events = {
  ready: (t: number) => void;
  error: (e: PlayerError) => void;
};

describe('Emitter (FR-004, NFR-032)', () => {
  it('delivers events and unsubscribes', () => {
    const em = new Emitter<Events>();
    const seen: number[] = [];
    const off = em.on('ready', (t) => seen.push(t));
    em.emit('ready', 1);
    off();
    em.emit('ready', 2);
    expect(seen).toEqual([1]);
  });

  it('turns a throwing listener into one error event with a path', () => {
    const em = new Emitter<Events>();
    const errors: PlayerError[] = [];
    let after = 0;
    em.on('ready', () => {
      throw new Error('boom');
    });
    em.on('ready', () => {
      after++;
    });
    em.on('error', (e) => errors.push(e));
    expect(() => em.emit('ready', 1)).not.toThrow();
    expect(after).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.path).toBe('on.ready');
    expect(errors[0]?.message).toBe('boom');
  });

  it('swallows a throwing error listener without recursion', () => {
    const em = new Emitter<Events>();
    let calls = 0;
    em.on('error', () => {
      calls++;
      throw new Error('again');
    });
    em.on('ready', () => {
      throw new Error('boom');
    });
    expect(() => em.emit('ready', 1)).not.toThrow();
    expect(calls).toBe(1);
  });

  it('is safe when a listener unsubscribes during emit', () => {
    const em = new Emitter<Events>();
    const seen: string[] = [];
    const offA = em.on('ready', () => {
      seen.push('a');
      offA();
    });
    em.on('ready', () => seen.push('b'));
    em.emit('ready', 0);
    em.emit('ready', 0);
    expect(seen).toEqual(['a', 'b', 'b']);
  });
});
