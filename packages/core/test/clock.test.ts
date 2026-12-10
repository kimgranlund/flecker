import { describe, expect, it } from 'vitest';
import { Clock } from '../src/runtime/clock.js';

describe('Clock (FR-020, FR-021, FR-024)', () => {
  it('derives scene time from elapsed, offset and scale', () => {
    const c = new Clock({ timeScale: 0.5, startOffset: 4 });
    expect(c.time).toBe(2);
    c.tick(2);
    expect(c.elapsed).toBe(2);
    expect(c.time).toBe(3);
  });

  it('computes eased phases and their end', () => {
    const c = new Clock({
      phases: { intro: { delay: 1, duration: 2 }, fade: { delay: 0, duration: 4, ease: 'easeIn' } },
    });
    expect(c.end).toBe(4);
    expect(c.phases.intro).toBe(0);
    c.tick(2);
    expect(c.phases.intro).toBe(0.5);
    expect(c.phases.fade).toBeCloseTo(0.25);
    c.tick(10);
    expect(c.phases.intro).toBe(1);
  });

  it('seek gives the same values as playing to the same time', () => {
    const played = new Clock({
      timeScale: 0.34,
      startOffset: 4,
      phases: { intro: { delay: 3, duration: 0.75 } },
    });
    for (let i = 0; i < 120; i++) played.tick(1 / 60);
    const sought = new Clock({
      timeScale: 0.34,
      startOffset: 4,
      phases: { intro: { delay: 3, duration: 0.75 } },
    });
    sought.seek(played.elapsed);
    expect(sought.time).toBeCloseTo(played.time, 9);
    expect(sought.phases.intro).toBeCloseTo(played.phases.intro as number, 9);
  });

  it('never seeks below zero and wraps with loop', () => {
    const c = new Clock({ loop: { duration: 10 } });
    c.seek(-5);
    expect(c.elapsed).toBe(0);
    c.seek(23);
    expect(c.time).toBe(3);
  });
});
