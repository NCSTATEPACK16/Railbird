/**
 * Exact EV when the dealer has shown one hole card (the Climb's Peek, brief §6). Information only: these
 * functions never see a deck order or an RNG; they enumerate the cards the player can't see.
 *
 * River: the dealer's other card is one of 44 live cards. Flop: 1,035 turn/river runouts × 44 dealer cards,
 * about 46k evaluations, so it is cheap enough to run on the main thread. Same terms as river.ts: summed over
 * the dealer holdings, a Play bet of m Antes nets m·D + C, and folding is -2 per holding.
 */

import { deckWithout, isCard, type Card } from '../cards';
import { evaluate7, type HandScore } from '../evaluator';
import { type FlopAction } from './flop';
import { BLIND_ODDS_BY_SCORE, QUALIFYING_SCORE, type RiverAction, type RiverSums } from './river';
import { assertDeal, evResult, type EvResult } from './types';

/**
 * D and C for a player score against the dealer holdings (known, x) for each of the `n` live cards x.
 * No validation: the caller guarantees distinct cards.
 */
export function peekRiverSumsRaw(
  player: HandScore,
  known: Card,
  b0: Card, b1: Card, b2: Card, b3: Card, b4: Card,
  live: ArrayLike<Card>,
  n: number,
  out: RiverSums,
): RiverSums {
  let w = 0;
  let l = 0;
  let nq = 0;
  for (let i = 0; i < n; i++) {
    const dealer = evaluate7(known, live[i]!, b0, b1, b2, b3, b4);
    if (dealer < player) w++;
    else if (dealer > player) l++;
    if (dealer < QUALIFYING_SCORE) nq++;
  }
  const wq = player >= QUALIFYING_SCORE ? w - nq : 0;
  const lq = player >= QUALIFYING_SCORE ? l : n - nq;
  out.d = w - l;
  out.c = BLIND_ODDS_BY_SCORE[player]! * w + wq - lq - l;
  return out;
}

function assertPeek(hole: readonly Card[], board: readonly Card[], boardSize: number, known: Card): void {
  assertDeal(hole, board, boardSize);
  if (!isCard(known) || hole.includes(known) || board.includes(known)) {
    throw new RangeError(`The dealer's shown card must be a live card, got ${known}`);
  }
}

/** Exact EV of Play 1x vs fold on the river with one dealer hole card known, in Antes. */
export function riverEvPeek(hole: readonly Card[], board: readonly Card[], known: Card): EvResult<RiverAction> {
  assertPeek(hole, board, 5, known);
  const [b0, b1, b2, b3, b4] = board as [Card, Card, Card, Card, Card];
  const player = evaluate7(hole[0]!, hole[1]!, b0, b1, b2, b3, b4);
  const live = deckWithout([...hole, ...board, known]);
  const { d, c } = peekRiverSumsRaw(player, known, b0, b1, b2, b3, b4, live, live.length, { d: 0, c: 0 });
  return evResult<RiverAction>({ bet1x: (d + c) / live.length, fold: -2 });
}

/** Exact EV of Play 2x vs check (then the best river play, knowing the card) with one dealer card known. */
export function flopEvPeek(hole: readonly Card[], flop: readonly Card[], known: Card): EvResult<FlopAction> {
  assertPeek(hole, flop, 3, known);
  const [h0, h1] = hole as [Card, Card];
  const [f0, f1, f2] = flop as [Card, Card, Card];
  const live = Int32Array.from(deckWithout([...hole, ...flop, known]));
  const n = live.length;
  const dealerLive = new Int32Array(n - 2);
  const out: RiverSums = { d: 0, c: 0 };
  const fold = -2 * (n - 2);
  let bet = 0;
  let check = 0;
  let runouts = 0;
  for (let i = 0; i < n - 1; i++) {
    const t = live[i]!;
    for (let j = i + 1; j < n; j++) {
      const r = live[j]!;
      let k = 0;
      for (let x = 0; x < n; x++) if (x !== i && x !== j) dealerLive[k++] = live[x]!;
      const player = evaluate7(h0, h1, f0, f1, f2, t, r);
      peekRiverSumsRaw(player, known, f0, f1, f2, t, r, dealerLive, k, out);
      bet += 2 * out.d + out.c;
      check += Math.max(out.d + out.c, fold);
      runouts++;
    }
  }
  const scale = runouts * (n - 2);
  return evResult<FlopAction>({ bet2x: bet / scale, check: check / scale });
}
