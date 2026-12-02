import { describe, expect, it } from 'vitest';
import { frequentItemValues, type ItemUsage } from '../src/lib/frequencyPrefs';

describe('frequentItemValues (Frequency of Use / Hick)', () => {
  const known = new Set(['a', 'b', 'c', 'd', 'e', 'f']);

  it('returns most-used first and honours the cap', () => {
    const usage: ItemUsage = { a: 9, b: 5, c: 7, d: 3, e: 2, f: 4 };
    expect(frequentItemValues(usage, known)).toEqual(['a', 'c', 'b', 'f', 'd']);
  });

  it('excludes items below the minimum count', () => {
    const usage: ItemUsage = { a: 1, b: 2 };
    expect(frequentItemValues(usage, known)).toEqual(['b']);
  });

  it('excludes values no longer in the catalogue', () => {
    const usage: ItemUsage = { gone: 99, a: 3 };
    expect(frequentItemValues(usage, known)).toEqual(['a']);
  });

  it('breaks count ties by value for a stable order', () => {
    const usage: ItemUsage = { b: 4, a: 4 };
    expect(frequentItemValues(usage, known)).toEqual(['a', 'b']);
  });

  it('empty usage gives an empty list', () => {
    expect(frequentItemValues({}, known)).toEqual([]);
  });
});
