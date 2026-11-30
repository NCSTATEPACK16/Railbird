import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FULL_DECK, parseCards, type Card } from '../src/cards';
import {
  CATEGORY_NAMES,
  HandCategory,
  MAX_SCORE,
  categoryOf,
  evaluate7,
  evaluateHand,
} from '../src/evaluator';

const score = (hand: string) => evaluateHand(parseCards(hand));
const category = (hand: string) => categoryOf(score(hand));

describe('evaluator categories (7 cards)', () => {
  it.each([
    ['Ah Kh Qh Jh Th 2c 3d', HandCategory.RoyalFlush],
    ['9h Kh Qh Jh Th 2c 3d', HandCategory.StraightFlush],
    ['Ah 2h 3h 4h 5h 9c Kd', HandCategory.StraightFlush],
    ['7s 7h 7d 7c Kd 2c 3h', HandCategory.FourOfAKind],
    ['7s 7h 7d Kc Kd 2c 3h', HandCategory.FullHouse],
    ['2h 7h 9h Jh Kh 2c 3d', HandCategory.Flush],
    ['5d 6c 7h 8s 9d Kc 2h', HandCategory.Straight],
    ['7s 7h 7d Kc 2d 4c 9h', HandCategory.ThreeOfAKind],
    ['7s 7h Kd Kc 2d 4c 9h', HandCategory.TwoPair],
    ['7s 7h Kd Qc 2d 4c 9h', HandCategory.Pair],
    ['7s 3h Kd Qc 2d 4c 9h', HandCategory.HighCard],
  ])('%s → %s', (hand, expected) => {
    expect(category(hand)).toBe(expected);
  });

  it('scores the royal flush as the maximum', () => {
    expect(score('Ah Kh Qh Jh Th 2c 3d')).toBe(MAX_SCORE);
    expect(score('As Ks Qs Js Ts')).toBe(MAX_SCORE);
  });

  it('ranks the wheel as the lowest straight', () => {
    expect(category('Ad 2c 3h 4s 5d 9c Kh')).toBe(HandCategory.Straight);
    expect(score('Ad 2c 3h 4s 5d 9c Kh')).toBeLessThan(score('2d 3c 4h 5s 6d 9c Kh'));
  });

  it('ranks the steel wheel below other straight flushes', () => {
    expect(score('Ah 2h 3h 4h 5h')).toBeLessThan(score('2h 3h 4h 5h 6h'));
  });

  it('uses kickers', () => {
    expect(score('Ah Ad Kc 7s 5d 3c 2h')).toBeGreaterThan(score('Ah Ad Qc 7s 5d 3c 2h'));
    expect(score('Ah Ad Kc 7s 5d')).toBe(score('As Ac Kd 7h 5s'));
  });

  it('names every category', () => {
    expect(CATEGORY_NAMES).toHaveLength(10);
    expect(CATEGORY_NAMES[HandCategory.RoyalFlush]).toBe('Royal Flush');
    expect(CATEGORY_NAMES[HandCategory.HighCard]).toBe('High Card');
  });
});

describe('evaluateHand sizes', () => {
  it('evaluates 5 and 6 cards', () => {
    expect(category('Kc Kd 7s 7h 2d')).toBe(HandCategory.TwoPair);
    expect(category('Kc Kd Ks 7h 7d 2d')).toBe(HandCategory.FullHouse);
  });

  it('throws on other sizes', () => {
    expect(() => evaluateHand(parseCards('Ah Kh Qh Jh'))).toThrow();
    expect(() => evaluateHand(parseCards('Ah Kh Qh Jh Th 9h 8h 7h'))).toThrow();
  });

  it('throws on duplicate or invalid cards', () => {
    expect(() => evaluateHand(parseCards('Ah Ah Ah Ah Ah'))).toThrow();
    expect(() => evaluateHand(parseCards('Ah Kh Qh Jh Th 2c 2c'))).toThrow();
    expect(() => evaluateHand([52, 1, 2, 3, 4, 5, 6])).toThrow();
    expect(() => evaluateHand([-1, 1, 2, 3, 4])).toThrow();
  });

  it('throws on an out-of-range score', () => {
    expect(() => categoryOf(0)).toThrow();
    expect(() => categoryOf(MAX_SCORE + 1)).toThrow();
  });
});

function fiveCardSubsets(cards: readonly Card[]): Card[][] {
  const out: Card[][] = [];
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j < 7; j++) {
      out.push(cards.filter((_, k) => k !== i && k !== j));
    }
  }
  return out;
}

const sevenCards = fc.shuffledSubarray([...FULL_DECK], { minLength: 7, maxLength: 7 });

describe('evaluate7 properties', () => {
  it('equals the best of the 21 five-card hands', () => {
    fc.assert(
      fc.property(sevenCards, (cards) => {
        const best = Math.max(...fiveCardSubsets(cards).map(evaluateHand));
        const [a, b, c, d, e, f, g] = cards as [Card, Card, Card, Card, Card, Card, Card];
        expect(evaluate7(a, b, c, d, e, f, g)).toBe(best);
        expect(evaluateHand(cards)).toBe(best);
      }),
      { numRuns: 500 },
    );
  });

  it('does not depend on card order', () => {
    fc.assert(
      fc.property(sevenCards, fc.integer(), (cards, salt) => {
        const rotated = cards.map((_, i) => cards[(i + Math.abs(salt)) % 7] as Card);
        expect(evaluateHand(rotated)).toBe(evaluateHand(cards));
      }),
    );
  });
});
