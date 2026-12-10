import { DEF, STD } from '@flecker/core';
import { describe, expect, it } from 'vitest';
import * as std from '../src/index.js';

describe('@flecker/std plugins (ADR-0022)', () => {
  const entries = Object.entries(std);

  it('every export is a standard plugin factory with a std/* name', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [, factory] of entries) {
      const def = (factory as { definition?: { name: string; [STD]?: true } }).definition;
      expect(def?.name).toMatch(/^std\//);
      expect(def?.[STD]).toBe(true);
      expect((factory as () => { [DEF]?: unknown })()[DEF]).toBe(def);
    }
  });
});
