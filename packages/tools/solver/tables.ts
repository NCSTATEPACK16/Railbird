/** Static tables for the exact solver. */

import { BLIND_ODDS_BY_SCORE, MAX_SCORE, categoryOf, makeCard, preflopClass, type Card } from './core';

export interface Rep {
  /** Starting-hand class, e.g. 'AKs'. */
  readonly cls: string;
  readonly a: Card;
  readonly b: Card;
  /** Holdings in the class: 6 (pair), 4 (suited) or 12 (offsuit). */
  readonly combos: 6 | 4 | 12;
}

/**
 * One holding per starting-hand class; the whole-game EV is the same for
 * every holding in a class. Pairs use s+h, suited s+s, offsuit s (high) + h (low).
 * Ordered AA, AKs, AKo, AQs, … , 22.
 */
export const REPS: readonly Rep[] = (() => {
  const out: Rep[] = [];
  for (let hi = 12; hi >= 0; hi--) {
    for (let lo = hi; lo >= 0; lo--) {
      if (hi === lo) {
        out.push({ cls: preflopClass([makeCard(hi, 0), makeCard(lo, 1)]), a: makeCard(hi, 0), b: makeCard(lo, 1), combos: 6 });
      } else {
        out.push({ cls: preflopClass([makeCard(hi, 0), makeCard(lo, 0)]), a: makeCard(hi, 0), b: makeCard(lo, 0), combos: 4 });
        out.push({ cls: preflopClass([makeCard(hi, 0), makeCard(lo, 1)]), a: makeCard(hi, 0), b: makeCard(lo, 1), combos: 12 });
      }
    }
  }
  return out;
})();

export const N_REPS = REPS.length;

const REP_INDEX = new Map(REPS.map((r, i) => [r.cls, i]));

export function repIndex(cls: string): number {
  const i = REP_INDEX.get(cls);
  if (i === undefined) throw new Error(`Unknown class ${cls}`);
  return i;
}

/** C(52, 3). */
export const N_FLOPS = 22100;

const choose = (n: number, k: number): number => {
  if (k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};
const C1 = Int32Array.from({ length: 52 }, (_, n) => choose(n, 1));
const C2 = Int32Array.from({ length: 52 }, (_, n) => choose(n, 2));
const C3 = Int32Array.from({ length: 52 }, (_, n) => choose(n, 3));

/** Colex index of a flop with c0 < c1 < c2, in 0..22099. */
export function flopIndex(c0: Card, c1: Card, c2: Card): number {
  return C1[c0]! + C2[c1]! + C3[c2]!;
}

/** Hand category by score. */
export const CATEGORY_BY_SCORE: Int8Array = (() => {
  const t = new Int8Array(MAX_SCORE + 1);
  for (let s = 1; s <= MAX_SCORE; s++) t[s] = categoryOf(s);
  return t;
})();

/** 2 × Blind odds by score: half-Ante units keep the 3:2 flush exact. */
export const BLIND2_BY_SCORE: Float64Array = BLIND_ODDS_BY_SCORE.map((x) => 2 * x);

/** C(50, 5): boards per starting holding. */
export const BOARDS_PER_HOLDING = 2118760;
/** C(47, 2): turn-river runouts per flop state. */
export const RUNOUTS_PER_FLOP = 1081;
/** C(45, 2): dealer holdings per river state. */
export const DEALERS = 990;
