/**
 * Exact river EV: enumerate all C(45,2) = 990 dealer holdings.
 *
 * Summed over the dealer holdings, the net of a Play bet of m Antes is m·D + C:
 *   W = dealer scores below the player, L = above, NQ = dealer below a pair;
 *   Wq/Lq = wins/losses against a qualifying dealer;
 *   D = W - L and C = bp·W + Wq - Lq - L, where bp is the Blind odds.
 * Folding is -2 per holding (Ante + Blind).
 */

import { deckWithout, type Card } from '../cards';
import { MAX_SCORE, categoryFloor, categoryOf, evaluate7, type HandScore } from '../evaluator';
import { DEFAULT_PAY_TABLES, DEALER_QUALIFIER } from '../rules';
import { assertDeal, evResult, type EvResult } from './types';

export type RiverAction = 'bet1x' | 'fold';

/** Dealer holdings on the river. */
export const RIVER_DEALER_HOLDINGS = 990;

/** The lowest qualifying dealer score (a pair). */
export const QUALIFYING_SCORE: HandScore = categoryFloor(DEALER_QUALIFIER);

/** Blind odds (to 1) by player score, 0 where the Blind pushes. */
export const BLIND_ODDS_BY_SCORE: Float64Array = (() => {
  const t = new Float64Array(MAX_SCORE + 1);
  for (let s = 1; s <= MAX_SCORE; s++) t[s] = DEFAULT_PAY_TABLES.blind[categoryOf(s)] ?? 0;
  return t;
})();

/** Reusable output for the allocation-free inner loop. */
export interface RiverSums {
  d: number;
  c: number;
}

/**
 * D and C for a player score against every holding of the `n` live cards.
 * No validation: the caller guarantees distinct cards.
 */
export function riverSumsRaw(
  player: HandScore,
  b0: Card, b1: Card, b2: Card, b3: Card, b4: Card,
  live: ArrayLike<Card>,
  n: number,
  out: RiverSums,
): RiverSums {
  let w = 0;
  let l = 0;
  let nq = 0;
  let total = 0;
  for (let i = 0; i < n - 1; i++) {
    const x = live[i]!;
    for (let j = i + 1; j < n; j++) {
      const dealer = evaluate7(x, live[j]!, b0, b1, b2, b3, b4);
      if (dealer < player) w++;
      else if (dealer > player) l++;
      if (dealer < QUALIFYING_SCORE) nq++;
      total++;
    }
  }
  let wq: number;
  let lq: number;
  if (player >= QUALIFYING_SCORE) {
    wq = w - nq;
    lq = l;
  } else {
    wq = 0;
    lq = total - nq;
  }
  out.d = w - l;
  out.c = BLIND_ODDS_BY_SCORE[player]! * w + wq - lq - l;
  return out;
}

/** D and C summed over the 990 dealer holdings. */
export function riverSums(hole: readonly Card[], board: readonly Card[]): RiverSums {
  assertDeal(hole, board, 5);
  const [b0, b1, b2, b3, b4] = board as [Card, Card, Card, Card, Card];
  const player = evaluate7(hole[0]!, hole[1]!, b0, b1, b2, b3, b4);
  const live = deckWithout([...hole, ...board]);
  return riverSumsRaw(player, b0, b1, b2, b3, b4, live, live.length, { d: 0, c: 0 });
}

/** Exact EV of Play 1x vs fold on the river, in Antes. */
export function riverEv(hole: readonly Card[], board: readonly Card[]): EvResult<RiverAction> {
  const { d, c } = riverSums(hole, board);
  return evResult<RiverAction>({ bet1x: (d + c) / RIVER_DEALER_HOLDINGS, fold: -2 });
}
