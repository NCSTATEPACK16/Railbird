/**
 * The solver's per-board step (PLAN §6, steps 1-4).
 *
 * For one final 5-card board:
 *   1. score all C(47,2) = 1,081 holdings and the 47 six-card hands (board + 1);
 *   2. sort the holdings by score;
 *   3. in one walk over the score groups, get each holding's dealer counts
 *      (below / at-or-below its score, and below a pair) restricted to dealer
 *      holdings that share no card with it, by inclusion-exclusion:
 *        disjoint_P(a,b) = all_P - card_P[a] - card_P[b] + [P(holding ab)];
 *   4. for each of the 169 representative holdings, add its river values into
 *      the 10 flop states the board belongs to.
 *
 * Everything is in half-Ante integers (the flush Blind pays 3:2), so the sums
 * are exact in Float64 and don't depend on how boards are split over workers.
 */

import {
  RULES,
  evaluate5Fast,
  evaluate6Fast,
  evaluate7,
  rankOf,
  holeCardPlays,
  riverRule,
  type BoardFacts,
  type HandCategory,
  type RuleId,
} from './core';
import { BLIND2_BY_SCORE, CATEGORY_BY_SCORE, DEALERS, N_FLOPS, N_REPS, REPS, flopIndex } from './tables';
import { QUALIFYING_SCORE } from './core';

export const RIVER_RULES: readonly RuleId[] = ['RV_HIDDEN_PAIR', 'RV_21_OUTS', 'RV_FOLD'];
const RULE_SLOT = new Map(RIVER_RULES.map((r, i) => [r, i]));
/** Outs run 0..45. */
export const OUTS_SLOTS = 46;
const FOLD2 = -2 * 2 * DEALERS;
const LIVE = 47;
const HOLDINGS = 1081;

/** Row = rep * N_FLOPS + flopIndex. All values in half-Antes, summed over runouts and dealers. */
export interface Accumulators {
  /** Σ 2·D. */
  readonly d2: Float64Array;
  /** Σ 2·C. */
  readonly c2: Float64Array;
  /** Σ 2·max(D + C, fold): check, then the best river play. */
  readonly checkOpt2: Float64Array;
  /** Σ 2·(basic river play): check, then the basic strategy's river play. */
  readonly checkBasic2: Float64Array;
}

export interface RiverExample {
  readonly rep: number;
  readonly board: readonly number[];
  readonly rule: RuleId;
  readonly outs: number;
  /** 2 × cost of the basic play vs the best, summed over the 990 dealer holdings. */
  readonly cost2: number;
}

/** River states by [rule slot × 46 + outs], weighted by class combos. */
export interface RiverStats {
  readonly states: Float64Array;
  readonly disagree: Float64Array;
  /** Σ weight × 2 × cost (summed over dealers) where basic and best disagree. */
  readonly cost2: Float64Array;
  top: RiverExample[];
}

export const TOP_EXAMPLES = 400;

/**
 * A total order (costliest first, then rep, then board), so each worker's top
 * list merges into the same global top list however the boards were split.
 */
export function compareExamples(a: RiverExample, b: RiverExample): number {
  if (a.cost2 !== b.cost2) return b.cost2 - a.cost2;
  if (a.rep !== b.rep) return a.rep - b.rep;
  for (let i = 0; i < 5; i++) if (a.board[i] !== b.board[i]) return a.board[i]! - b.board[i]!;
  return 0;
}

export function createAccumulators(): Accumulators {
  const n = N_REPS * N_FLOPS;
  return {
    d2: new Float64Array(n),
    c2: new Float64Array(n),
    checkOpt2: new Float64Array(n),
    checkBasic2: new Float64Array(n),
  };
}

export function createRiverStats(): RiverStats {
  const n = RIVER_RULES.length * OUTS_SLOTS;
  return { states: new Float64Array(n), disagree: new Float64Array(n), cost2: new Float64Array(n), top: [] };
}

/** Holding k ↔ live positions (I[k] < J[k]); PAIR[i*47+j] = k. */
const I = new Int32Array(HOLDINGS);
const J = new Int32Array(HOLDINGS);
const PAIR = new Int32Array(LIVE * LIVE).fill(-1);
{
  let k = 0;
  for (let i = 0; i < LIVE; i++)
    for (let j = i + 1; j < LIVE; j++) {
      I[k] = i;
      J[k] = j;
      PAIR[i * LIVE + j] = k;
      PAIR[j * LIVE + i] = k;
      k++;
    }
}

/** The 10 ways to pick a flop's 3 positions out of the board's 5. */
const FLOP_PICKS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) out.push([a, b, c]);
  return out;
})();

export interface Scratch {
  readonly live: Int32Array;
  readonly pos: Int32Array;
  readonly score: Int32Array;
  readonly keys: Int32Array;
  readonly below: Int32Array;
  readonly above: Int32Array;
  readonly cnt: Int32Array;
  readonly nqCnt: Int32Array;
  readonly s6: Int32Array;
  readonly s6Desc: Int32Array;
  readonly flops: Int32Array;
  readonly features: { hidden: boolean; dealerOuts: number };
  readonly rankCounts: Int32Array;
}

export function createScratch(): Scratch {
  return {
    live: new Int32Array(LIVE),
    pos: new Int32Array(52),
    score: new Int32Array(HOLDINGS),
    keys: new Int32Array(HOLDINGS),
    below: new Int32Array(HOLDINGS),
    above: new Int32Array(HOLDINGS),
    cnt: new Int32Array(52),
    nqCnt: new Int32Array(52),
    s6: new Int32Array(LIVE),
    s6Desc: new Int32Array(LIVE),
    flops: new Int32Array(10),
    features: { hidden: false, dealerOuts: 0 },
    rankCounts: new Int32Array(13),
  };
}

/** Basic-strategy river decision per rule slot: does it bet 1x? */
const RULE_BETS = RIVER_RULES.map((r) => RULES[r].action === 'bet1x');

/**
 * Adds one board (5 cards, ascending) into the accumulators and river stats.
 * No validation: the caller passes distinct sorted cards.
 */
export function runBoard(board: Int32Array, acc: Accumulators, stats: RiverStats, s: Scratch): void {
  const b0 = board[0]!;
  const b1 = board[1]!;
  const b2 = board[2]!;
  const b3 = board[3]!;
  const b4 = board[4]!;
  const { live, pos, score, keys, below, above, cnt, nqCnt, s6, s6Desc, flops, features, rankCounts } = s;

  // Live cards, ascending, and the board's rank mask.
  pos.fill(-1);
  let n = 0;
  let bi = 0;
  for (let c = 0; c < 52; c++) {
    if (bi < 5 && board[bi] === c) {
      bi++;
      continue;
    }
    pos[c] = n;
    live[n++] = c;
  }
  const rankMask = (1 << rankOf(b0)) | (1 << rankOf(b1)) | (1 << rankOf(b2)) | (1 << rankOf(b3)) | (1 << rankOf(b4));
  const boardScore = evaluate5Fast(b0, b1, b2, b3, b4);
  const boardCategory = CATEGORY_BY_SCORE[boardScore]! as HandCategory;
  rankCounts.fill(0);
  for (let i = 0; i < 5; i++) rankCounts[rankOf(board[i]!)]!++;
  const facts: BoardFacts = {
    score: boardScore,
    category: boardCategory,
    rankMask,
    lowPairRank: boardCategory === 2 /* TwoPair */ ? rankCounts.indexOf(2) : -1,
  };

  // 1. Scores.
  for (let k = 0; k < HOLDINGS; k++) {
    const sc = evaluate7(b0, b1, b2, b3, b4, live[I[k]!]!, live[J[k]!]!);
    score[k] = sc;
    keys[k] = sc * 2048 + k;
  }
  for (let p = 0; p < LIVE; p++) {
    const sc = evaluate6Fast(b0, b1, b2, b3, b4, live[p]!);
    s6[p] = sc;
    s6Desc[p] = sc;
  }
  s6Desc.sort();
  s6Desc.reverse();

  // 2-3. Sort, then walk the groups of equal score.
  keys.sort();
  cnt.fill(0);
  let processed = 0;
  let nqAll = -1;
  for (let g = 0; g < HOLDINGS; ) {
    const sc = keys[g]! >> 11;
    let e = g + 1;
    while (e < HOLDINGS && keys[e]! >> 11 === sc) e++;
    if (nqAll < 0 && sc >= QUALIFYING_SCORE) {
      nqAll = processed;
      nqCnt.set(cnt);
    }
    for (let x = g; x < e; x++) {
      const k = keys[x]! & 2047;
      below[k] = processed - cnt[live[I[k]!]!]! - cnt[live[J[k]!]!]!;
    }
    for (let x = g; x < e; x++) {
      const k = keys[x]! & 2047;
      cnt[live[I[k]!]!]!++;
      cnt[live[J[k]!]!]!++;
    }
    processed = e;
    for (let x = g; x < e; x++) {
      const k = keys[x]! & 2047;
      const atOrBelow = processed - cnt[live[I[k]!]!]! - cnt[live[J[k]!]!]! + 1;
      above[k] = DEALERS - atOrBelow;
    }
    g = e;
  }
  if (nqAll < 0) {
    nqAll = processed;
    nqCnt.set(cnt);
  }

  // 4. The 10 flops of this board.
  const bs = [b0, b1, b2, b3, b4];
  for (let f = 0; f < 10; f++) {
    const [x, y, z] = FLOP_PICKS[f]!;
    flops[f] = flopIndex(bs[x]!, bs[y]!, bs[z]!);
  }

  for (let r = 0; r < N_REPS; r++) {
    const rep = REPS[r]!;
    const pa = pos[rep.a]!;
    const pb = pos[rep.b]!;
    if (pa < 0 || pb < 0) continue;
    const k = PAIR[pa * LIVE + pb]!;
    const sc = score[k]!;
    const w = below[k]!;
    const l = above[k]!;
    const nq = nqAll - nqCnt[rep.a]! - nqCnt[rep.b]! + (sc < QUALIFYING_SCORE ? 1 : 0);
    let wq: number;
    let lq: number;
    if (sc >= QUALIFYING_SCORE) {
      wq = w - nq;
      lq = l;
    } else {
      wq = 0;
      lq = DEALERS - nq;
    }
    const d2 = 2 * (w - l);
    const c2 = BLIND2_BY_SCORE[sc]! * w + 2 * (wq - lq - l);
    const bet2 = d2 + c2; // 2 × (D + C)
    const opt2 = bet2 > FOLD2 ? bet2 : FOLD2;

    // Basic strategy: the same riverRule as the game, fed precomputed features.
    let outs = 0;
    for (let p = 0; p < LIVE && s6Desc[p]! > sc; p++) outs++;
    if (s6[pa]! > sc) outs--;
    if (s6[pb]! > sc) outs--;
    features.hidden = holeCardPlays(sc, CATEGORY_BY_SCORE[sc]! as HandCategory, rankOf(rep.a), rankOf(rep.b), facts);
    features.dealerOuts = outs;
    const slot = RULE_SLOT.get(riverRule(features))!;
    const basic2 = RULE_BETS[slot] ? bet2 : FOLD2;

    const base = r * N_FLOPS;
    for (let f = 0; f < 10; f++) {
      const row = base + flops[f]!;
      acc.d2[row]! += d2;
      acc.c2[row]! += c2;
      acc.checkOpt2[row]! += opt2;
      acc.checkBasic2[row]! += basic2;
    }

    const cell = slot * OUTS_SLOTS + outs;
    stats.states[cell]! += rep.combos;
    const cost2 = opt2 - basic2;
    if (cost2 > 0) {
      stats.disagree[cell]! += rep.combos;
      stats.cost2[cell]! += rep.combos * cost2;
      const top = stats.top;
      // Most disagreements are cheaper than the last kept example: skip them
      // before allocating anything.
      if (top.length === TOP_EXAMPLES && cost2 < top[TOP_EXAMPLES - 1]!.cost2) continue;
      const example = { rep: r, board: [b0, b1, b2, b3, b4], rule: RIVER_RULES[slot]!, outs, cost2 };
      if (top.length < TOP_EXAMPLES || compareExamples(example, top[top.length - 1]!) < 0) {
        top.push(example);
        top.sort(compareExamples);
        if (top.length > TOP_EXAMPLES) top.pop();
      }
    }
  }
}
