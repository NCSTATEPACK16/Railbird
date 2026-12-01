/**
 * The coach's basic strategy for dealer hold'em (PROJECT_BRIEF §5a).
 * Every decision comes from one rule with a stable ID, so mastery can be
 * tracked per rule and Artie can explain it in a line.
 *
 * Definitions (see docs/superpowers/plans/2026-11-30-s2-solver-strategy.md):
 * - "Hidden" means a hole card is part of the made hand, not just a kicker.
 * - "Dealer outs" are the unseen single cards c for which board + c alone
 *   beats the player's hand.
 */

import { RANK_CHARS, deckWithout, rankOf, suitOf, type Card } from './cards';
import { HandCategory, categoryOf, evaluate6Fast, evaluateHand, type HandScore } from './evaluator';
import { assertDeal, type Action } from './ev/types';

export type Street = 'preflop' | 'flop' | 'river';

export type RuleId =
  | 'PF_PAIR'
  | 'PF_ACE'
  | 'PF_KING'
  | 'PF_QUEEN'
  | 'PF_JACK'
  | 'PF_CHECK'
  | 'FL_UNDERPAIR'
  | 'FL_TWO_PAIR'
  | 'FL_HIDDEN_PAIR'
  | 'FL_FLUSH_DRAW'
  | 'FL_CHECK'
  | 'RV_HIDDEN_PAIR'
  | 'RV_21_OUTS'
  | 'RV_FOLD';

export interface Rule {
  readonly street: Street;
  readonly action: Action;
  readonly hint: string;
}

export const RULES: Readonly<Record<RuleId, Rule>> = Object.freeze({
  PF_PAIR: { street: 'preflop', action: 'bet4x', hint: 'Any pair from threes up: bet 4x.' },
  PF_ACE: { street: 'preflop', action: 'bet4x', hint: 'Any ace is worth a 4x bet.' },
  PF_KING: { street: 'preflop', action: 'bet4x', hint: 'King with a suited card, or an offsuit 5 or better: bet 4x.' },
  PF_QUEEN: { street: 'preflop', action: 'bet4x', hint: 'Queen with a suited 6+, or an offsuit 8+: bet 4x.' },
  PF_JACK: { street: 'preflop', action: 'bet4x', hint: 'Jack with a suited 8+, or an offsuit ten: bet 4x.' },
  PF_CHECK: { street: 'preflop', action: 'check', hint: 'Too weak for 4x. Check and see the flop.' },
  FL_UNDERPAIR: { street: 'flop', action: 'check', hint: 'Pocket 2s to 4s under a paired flop, every card higher: check.' },
  FL_TWO_PAIR: { street: 'flop', action: 'bet2x', hint: 'Two pair or better using your cards: bet 2x.' },
  FL_HIDDEN_PAIR: { street: 'flop', action: 'bet2x', hint: 'A pair that uses your card: bet 2x (not pocket deuces).' },
  FL_FLUSH_DRAW: { street: 'flop', action: 'bet2x', hint: 'Four to a flush with your ten or higher in it: bet 2x.' },
  FL_CHECK: { street: 'flop', action: 'check', hint: 'Nothing worth 2x yet. Check to the river.' },
  RV_HIDDEN_PAIR: { street: 'river', action: 'bet1x', hint: 'Your card makes a pair or better: bet 1x.' },
  RV_21_OUTS: { street: 'river', action: 'bet1x', hint: 'Fewer than 21 dealer cards beat you: bet 1x.' },
  RV_FOLD: { street: 'river', action: 'fold', hint: '21 or more dealer cards beat you: fold.' },
});

export interface Advice {
  readonly ruleId: RuleId;
  readonly action: Action;
  readonly hint: string;
}

const advice = (ruleId: RuleId): Advice => ({ ruleId, action: RULES[ruleId].action, hint: RULES[ruleId].hint });

// Ranks: 0 = 2 … 8 = T, 9 = J, 10 = Q, 11 = K, 12 = A.
const R3 = 1;
const R4 = 2;
const R5 = 3;
const R6 = 4;
const R8 = 6;
const RT = 8;
const RJ = 9;
const RQ = 10;
const RK = 11;
const RA = 12;

/** The starting-hand class, e.g. 'AA', 'AKs', 'T9o'. */
export function preflopClass(hole: readonly Card[]): string {
  const [a, b] = hole as [Card, Card];
  const hi = Math.max(rankOf(a), rankOf(b));
  const lo = Math.min(rankOf(a), rankOf(b));
  const name = RANK_CHARS[hi]! + RANK_CHARS[lo]!;
  if (hi === lo) return name;
  return name + (suitOf(a) === suitOf(b) ? 's' : 'o');
}

export function preflopRule(hole: readonly Card[]): RuleId {
  assertDeal(hole, [], 0);
  const [a, b] = hole as [Card, Card];
  const hi = Math.max(rankOf(a), rankOf(b));
  const lo = Math.min(rankOf(a), rankOf(b));
  const suited = suitOf(a) === suitOf(b);
  if (hi === lo) return lo >= R3 ? 'PF_PAIR' : 'PF_CHECK';
  if (hi === RA) return 'PF_ACE';
  if (hi === RK && (suited || lo >= R5)) return 'PF_KING';
  if (hi === RQ && lo >= (suited ? R6 : R8)) return 'PF_QUEEN';
  if (hi === RJ && lo >= (suited ? R8 : RT)) return 'PF_JACK';
  return 'PF_CHECK';
}

export function preflopAdvice(hole: readonly Card[]): Advice {
  return advice(preflopRule(hole));
}

/** Category of the cards on the table alone, judged by rank counts (3 cards: high card, pair or trips). */
function boardRankCategory(board: readonly Card[]): HandCategory {
  const counts = new Map<number, number>();
  for (const c of board) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  const max = Math.max(...counts.values());
  return max >= 3 ? HandCategory.ThreeOfAKind : max === 2 ? HandCategory.Pair : HandCategory.HighCard;
}

const holeOnBoard = (hole: readonly Card[], board: readonly Card[]): boolean =>
  hole.some((h) => board.some((b) => rankOf(b) === rankOf(h)));

export function flopRule(hole: readonly Card[], flop: readonly Card[]): RuleId {
  assertDeal(hole, flop, 3);
  const [a, b] = hole as [Card, Card];
  const pocketPair = rankOf(a) === rankOf(b);
  // The exact solver: a tiny pocket pair under a paired flop is two pair on
  // paper but loses value betting 2x (see the S2 plan, finding 6).
  if (
    pocketPair &&
    rankOf(a) <= R4 &&
    boardRankCategory(flop) === HandCategory.Pair &&
    flop.every((c) => rankOf(c) > rankOf(a))
  ) {
    return 'FL_UNDERPAIR';
  }
  const category = categoryOf(evaluateHand([...hole, ...flop]));
  if (category >= HandCategory.TwoPair && category > boardRankCategory(flop)) return 'FL_TWO_PAIR';
  if ((pocketPair && rankOf(a) >= R3) || holeOnBoard(hole, flop)) return 'FL_HIDDEN_PAIR';
  for (let suit = 0; suit < 4; suit++) {
    const inSuit = [...hole, ...flop].filter((c) => suitOf(c) === suit).length;
    const hiddenHigh = hole.some((c) => suitOf(c) === suit && rankOf(c) >= RT);
    if (inSuit === 4 && hiddenHigh) return 'FL_FLUSH_DRAW';
  }
  return 'FL_CHECK';
}

export function flopAdvice(hole: readonly Card[], flop: readonly Card[]): Advice {
  return advice(flopRule(hole, flop));
}

/** Everything the river rule looks at. The solver computes these in bulk. */
export interface RiverFeatures {
  /** A hole card is part of the player's made hand, pair or better (see holeCardPlays). */
  readonly hidden: boolean;
  /** Unseen single cards that, with the board alone, beat the player. */
  readonly dealerOuts: number;
}

/** Bet 1x with fewer than this many dealer outs. */
export const RIVER_OUTS_LIMIT = 21;

/** What holeCardPlays needs to know about a 5-card board; the solver computes it once per board. */
export interface BoardFacts {
  readonly score: HandScore;
  readonly category: HandCategory;
  /** Bit r is set when rank r is on the board. */
  readonly rankMask: number;
  /** The lower pair's rank when the board is two pair, else -1. */
  readonly lowPairRank: number;
}

export function boardFacts(board: readonly Card[]): BoardFacts {
  const score = evaluateHand(board);
  const counts = new Array<number>(13).fill(0);
  let rankMask = 0;
  for (const c of board) {
    counts[rankOf(c)]!++;
    rankMask |= 1 << rankOf(c);
  }
  const category = categoryOf(score);
  const lowPairRank = category === HandCategory.TwoPair ? counts.findIndex((n) => n === 2) : -1;
  return { score, category, rankMask, lowPairRank };
}

/**
 * River "hidden": the player has a pair or better and a hole card is part of
 * the made hand, not just a kicker. A counterfeited card (2-3 on K-K-7-7-2)
 * doesn't count. Within the board's own category, a hole card plays only if
 * it lifts a two pair, straight, flush or full house above the board's;
 * an equal pair, trips or quads can't use one.
 */
export function holeCardPlays(
  playerScore: HandScore,
  playerCategory: HandCategory,
  rankA: number,
  rankB: number,
  board: BoardFacts,
): boolean {
  if (playerCategory < HandCategory.Pair) return false;
  if (playerCategory > board.category) return true;
  switch (playerCategory) {
    case HandCategory.TwoPair: {
      // The board is X-X-Y-Y-z. A hole card can only add a pair (pocket pair, or
      // matching z); it plays if that pair outranks Y.
      const y = board.lowPairRank;
      const paired = (r: number): boolean => ((board.rankMask >> r) & 1) === 1;
      return (rankA === rankB && rankA > y) || (paired(rankA) && rankA > y) || (paired(rankB) && rankB > y);
    }
    case HandCategory.Straight:
    case HandCategory.Flush:
    case HandCategory.FullHouse:
    case HandCategory.StraightFlush:
      // No kickers in these hands: beating the board means a hole card is in it.
      return playerScore > board.score;
    default:
      return false;
  }
}

export function riverFeatures(hole: readonly Card[], board: readonly Card[]): RiverFeatures {
  assertDeal(hole, board, 5);
  const [b0, b1, b2, b3, b4] = board as [Card, Card, Card, Card, Card];
  const player = evaluateHand([...hole, ...board]);
  let dealerOuts = 0;
  for (const c of deckWithout([...hole, ...board])) {
    if (evaluate6Fast(b0, b1, b2, b3, b4, c) > player) dealerOuts++;
  }
  const hidden = holeCardPlays(player, categoryOf(player), rankOf(hole[0]!), rankOf(hole[1]!), boardFacts(board));
  return { hidden, dealerOuts };
}

export function riverRule(f: RiverFeatures): RuleId {
  if (f.hidden) return 'RV_HIDDEN_PAIR';
  return f.dealerOuts < RIVER_OUTS_LIMIT ? 'RV_21_OUTS' : 'RV_FOLD';
}

export function riverAdvice(hole: readonly Card[], board: readonly Card[]): Advice {
  return advice(riverRule(riverFeatures(hole, board)));
}
