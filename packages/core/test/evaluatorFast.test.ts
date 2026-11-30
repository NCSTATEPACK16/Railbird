import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/cards';
import { HandCategory, categoryFloor, categoryOf, evaluate5Fast, evaluate6Fast, evaluateHand } from '../src/evaluator';
import { shuffledDeck } from '../src/rng';

describe('fast 5- and 6-card evaluators', () => {
  it('agree with evaluateHand', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const d = shuffledDeck(seed);
      expect(evaluate5Fast(d[0]!, d[1]!, d[2]!, d[3]!, d[4]!)).toBe(evaluateHand(d.slice(0, 5)));
      expect(evaluate6Fast(d[0]!, d[1]!, d[2]!, d[3]!, d[4]!, d[5]!)).toBe(evaluateHand(d.slice(0, 6)));
    }
  });
});

describe('categoryFloor', () => {
  it('puts the pair floor at the dealer qualifier, 1278', () => {
    expect(categoryFloor(HandCategory.Pair)).toBe(1278);
    expect(categoryOf(1278)).toBe(HandCategory.Pair);
    expect(categoryOf(1277)).toBe(HandCategory.HighCard);
  });

  it('is the lowest score of every category', () => {
    for (let cat = HandCategory.HighCard; cat <= HandCategory.RoyalFlush; cat++) {
      const floor = categoryFloor(cat as HandCategory);
      expect(categoryOf(floor)).toBe(cat);
      if (floor > 1) expect(categoryOf(floor - 1)).toBe(cat - 1);
    }
    expect(evaluateHand(parseCards('As Ks Qs Js Ts'))).toBe(categoryFloor(HandCategory.RoyalFlush));
  });

  it('rejects a non-category', () => {
    expect(() => categoryFloor(42 as HandCategory)).toThrow();
  });
});
