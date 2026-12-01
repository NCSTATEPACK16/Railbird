/**
 * Exact flop EV: every turn/river runout (1,081) × every dealer holding (990),
 * about 1.07M evaluations. Pure and DOM-free, so it can run in a Web Worker.
 *
 * bet2x: the Play bet is settled at showdown on every runout.
 * check: on each runout the player then picks the better of Play 1x and fold.
 */

import { deckWithout, type Card } from '../cards';
import { evaluate7 } from '../evaluator';
import { canonicalKey } from './canonical';
import { RIVER_DEALER_HOLDINGS, riverSumsRaw, type RiverSums } from './river';
import { assertDeal, evResult, type EvResult } from './types';

export type FlopAction = 'bet2x' | 'check';

export interface FlopSums {
  /** Σ D and Σ C over runouts (each already summed over 990 dealer holdings). */
  readonly d: number;
  readonly c: number;
  /** Σ over runouts of max(D + C, fold = -2 × 990). */
  readonly checkOpt: number;
  readonly runouts: number;
}

const FOLD_SUM = -2 * RIVER_DEALER_HOLDINGS;

export function flopSums(hole: readonly Card[], flop: readonly Card[]): FlopSums {
  assertDeal(hole, flop, 3);
  const [h0, h1] = hole as [Card, Card];
  const [f0, f1, f2] = flop as [Card, Card, Card];
  const live = Int32Array.from(deckWithout([...hole, ...flop]));
  const n = live.length;
  const dealerLive = new Int32Array(n - 2);
  const out: RiverSums = { d: 0, c: 0 };
  let d = 0;
  let c = 0;
  let checkOpt = 0;
  let runouts = 0;
  for (let i = 0; i < n - 1; i++) {
    const t = live[i]!;
    for (let j = i + 1; j < n; j++) {
      const r = live[j]!;
      let k = 0;
      for (let x = 0; x < n; x++) if (x !== i && x !== j) dealerLive[k++] = live[x]!;
      const player = evaluate7(h0, h1, f0, f1, f2, t, r);
      riverSumsRaw(player, f0, f1, f2, t, r, dealerLive, k, out);
      d += out.d;
      c += out.c;
      checkOpt += Math.max(out.d + out.c, FOLD_SUM);
      runouts++;
    }
  }
  return { d, c, checkOpt, runouts };
}

/** Default cache, bounded; the oldest entry goes first. */
const DEFAULT_CACHE = new Map<string, EvResult<FlopAction>>();
const DEFAULT_CACHE_LIMIT = 4096;

/** Exact EV of Play 2x vs check (then the best river play), in Antes. */
export function flopEv(
  hole: readonly Card[],
  flop: readonly Card[],
  cache: Map<string, EvResult<FlopAction>> = DEFAULT_CACHE,
): EvResult<FlopAction> {
  assertDeal(hole, flop, 3);
  const key = canonicalKey(hole, flop);
  const hit = cache.get(key);
  if (hit) return hit;
  const s = flopSums(hole, flop);
  const scale = s.runouts * RIVER_DEALER_HOLDINGS;
  const result = evResult<FlopAction>({ bet2x: (2 * s.d + s.c) / scale, check: s.checkOpt / scale });
  if (cache === DEFAULT_CACHE && cache.size >= DEFAULT_CACHE_LIMIT) {
    cache.delete(cache.keys().next().value!);
  }
  cache.set(key, result);
  return result;
}
