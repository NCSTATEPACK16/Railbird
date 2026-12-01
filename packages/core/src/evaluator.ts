/**
 * Hand evaluation behind our own interface. Only this file knows about phe,
 * so a faster native or WASM evaluator can replace it later.
 *
 * HandScore: 1..7462, HIGHER IS BETTER, equal scores tie.
 */

import pheEvaluate5 from 'phe/lib/evaluator5.js';
import pheEvaluate6 from 'phe/lib/evaluator6.js';
import pheEvaluate7 from 'phe/lib/evaluator7.js';
import { isCard, type Card } from './cards';

export type HandScore = number;

export const HandCategory = {
  HighCard: 0,
  Pair: 1,
  TwoPair: 2,
  ThreeOfAKind: 3,
  Straight: 4,
  Flush: 5,
  FullHouse: 6,
  FourOfAKind: 7,
  StraightFlush: 8,
  RoyalFlush: 9,
} as const;
export type HandCategory = (typeof HandCategory)[keyof typeof HandCategory];

export const CATEGORY_NAMES: readonly string[] = Object.freeze([
  'High Card',
  'Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
]);

/** The royal flush. */
export const MAX_SCORE: HandScore = 7462;

const fromPhe = (value: number): HandScore => MAX_SCORE + 1 - value;

/**
 * Hot path for the solver and EV code: no allocation and NO VALIDATION.
 * The caller guarantees 7 distinct cards in 0..51; otherwise the result is garbage.
 */
export function evaluate7(a: Card, b: Card, c: Card, d: Card, e: Card, f: Card, g: Card): HandScore {
  return fromPhe(pheEvaluate7(a, b, c, d, e, f, g));
}

/** Hot path, 5 cards: no allocation and NO VALIDATION (see evaluate7). */
export function evaluate5Fast(a: Card, b: Card, c: Card, d: Card, e: Card): HandScore {
  return fromPhe(pheEvaluate5(a, b, c, d, e));
}

/** Hot path, 6 cards: no allocation and NO VALIDATION (see evaluate7). */
export function evaluate6Fast(a: Card, b: Card, c: Card, d: Card, e: Card, f: Card): HandScore {
  return fromPhe(pheEvaluate6(a, b, c, d, e, f));
}

/** Best five-card hand out of 5, 6 or 7 distinct cards. Validates its input. */
export function evaluateHand(cards: readonly Card[]): HandScore {
  if (!cards.every(isCard) || new Set(cards).size !== cards.length) {
    throw new RangeError(`Need distinct cards in 0..51, got [${cards.join(', ')}]`);
  }
  const [a, b, c, d, e, f, g] = cards as [Card, Card, Card, Card, Card, Card, Card];
  switch (cards.length) {
    case 5:
      return fromPhe(pheEvaluate5(a, b, c, d, e));
    case 6:
      return fromPhe(pheEvaluate6(a, b, c, d, e, f));
    case 7:
      return fromPhe(pheEvaluate7(a, b, c, d, e, f, g));
    default:
      throw new Error(`Can only evaluate 5, 6 or 7 cards, got ${cards.length}`);
  }
}

/** Category boundaries, as the lowest score in each category, best first. */
const CATEGORY_FLOORS: readonly (readonly [HandScore, HandCategory])[] = [
  [fromPhe(1), HandCategory.RoyalFlush],
  [fromPhe(10), HandCategory.StraightFlush],
  [fromPhe(166), HandCategory.FourOfAKind],
  [fromPhe(322), HandCategory.FullHouse],
  [fromPhe(1599), HandCategory.Flush],
  [fromPhe(1609), HandCategory.Straight],
  [fromPhe(2467), HandCategory.ThreeOfAKind],
  [fromPhe(3325), HandCategory.TwoPair],
  [fromPhe(6185), HandCategory.Pair],
  [1, HandCategory.HighCard],
];

/** The lowest score in a category, e.g. categoryFloor(Pair) = 1278 (the dealer's qualifier). */
export function categoryFloor(category: HandCategory): HandScore {
  const row = CATEGORY_FLOORS.find(([, c]) => c === category);
  if (!row) throw new Error(`Not a hand category: ${String(category)}`);
  return row[0];
}

export function categoryOf(score: HandScore): HandCategory {
  if (!Number.isInteger(score) || score < 1 || score > MAX_SCORE) {
    throw new Error(`Not a hand score: ${score}`);
  }
  for (const [floor, category] of CATEGORY_FLOORS) {
    if (score >= floor) return category;
  }
  /* v8 ignore next */
  throw new Error('unreachable');
}
