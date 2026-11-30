import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FULL_DECK } from '../src/cards';
import { mulberry32, shuffle, shuffledDeck, shuffleWith } from '../src/rng';

describe('mulberry32', () => {
  it('matches the reference sequence for seed 1', () => {
    const r = mulberry32(1);
    expect(r()).toBe(0.6270739405881613);
    expect(r()).toBe(0.002735721180215478);
    expect(r()).toBe(0.5274470399599522);
  });

  it('is deterministic and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('coerces seeds to uint32', () => {
    expect(mulberry32(-1)()).toBe(mulberry32(0xffffffff)());
  });
});

describe('shuffle', () => {
  it('returns a permutation of the deck', () => {
    const deck = shuffledDeck(7);
    expect([...deck].sort((a, b) => a - b)).toEqual(FULL_DECK);
  });

  it('does not mutate its input', () => {
    const input = [1, 2, 3, 4, 5];
    shuffle(input, 3);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it('handles empty and single-item lists', () => {
    expect(shuffleWith([], mulberry32(1))).toEqual([]);
    expect(shuffle(['x'], 1)).toEqual(['x']);
  });

  it('gives different decks for different seeds', () => {
    expect(shuffledDeck(1)).not.toEqual(shuffledDeck(2));
  });

  it('same seed always gives the same deck (property)', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        expect(shuffledDeck(seed)).toEqual(shuffledDeck(seed));
      }),
    );
  });
});
