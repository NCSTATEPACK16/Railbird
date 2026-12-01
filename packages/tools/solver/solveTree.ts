/**
 * PLAN §6 steps 5-6: solve the flop and preflop from the summed accumulators.
 *
 * Flop state (rep, flop): bet2x = (Σ2D + Σ2C/2) / (1081·990); check = Σ2·opt / 2 / (1081·990).
 * Preflop: every board is in 10 of the rep's flops, so ΣD over boards = Σ_flops Σ2D / 20;
 * bet m·x = (m·ΣD + ΣC) / (C(50,5)·990); check = the mean over the 19,600 flops of the flop value.
 */

import {
  RULES,
  canonicalKey,
  cardToString,
  flopRule,
  preflopRule,
  type RuleId,
} from './core';
import { OUTS_SLOTS, RIVER_RULES, type Accumulators, type RiverStats } from './boardPass';
import { BOARDS_PER_HOLDING, DEALERS, N_FLOPS, REPS, RUNOUTS_PER_FLOP, flopIndex } from './tables';

export interface PreflopRow {
  readonly hand: string;
  readonly combos: number;
  readonly bet4x: number;
  readonly bet3x: number;
  readonly check: number;
  /** EV with the basic strategy on every street. */
  readonly basic: number;
  readonly basicRule: RuleId;
}

/** [canonical key, basic rule, best action, cost in Antes, holdings×flops it stands for] */
export type FlopCloseCall = [string, RuleId, 'bet2x' | 'check', number, number];

export interface RiverCell {
  readonly rule: RuleId;
  readonly outs: number;
  /** Share of all river decisions (each starting holding and board equally likely). */
  readonly share: number;
  readonly disagreeShare: number;
  /** Mean cost in Antes where they disagree. */
  readonly meanCost: number;
}

export interface SolveResult {
  readonly preflop: PreflopRow[];
  readonly edgeOptimal: number;
  readonly edgeBasic: number;
  /** edgeBasic - edgeOptimal split by the street where the basic play first costs. */
  readonly gapByStreet: { preflop: number; flop: number; river: number };
  readonly preflopCloseCalls: { hand: string; basicRule: RuleId; best: 'bet4x' | 'bet3x' | 'check'; cost: number }[];
  readonly flopCloseCalls: FlopCloseCall[];
  /** Shares are of (holding, flop) states; "reached" = the basic strategy checked preflop. */
  readonly flopStats: { closeCalls: number; disagreeShare: number; reachedDisagreeShare: number };
  readonly river: { disagreeShare: number; meanCost: number; cells: RiverCell[] };
}

export interface SolveOptions {
  /** Only these rep indices (tests); the edges are then over these classes only. */
  readonly reps?: readonly number[];
}

const FLOP_SCALE = RUNOUTS_PER_FLOP * DEALERS;
const PRE_SCALE = BOARDS_PER_HOLDING * DEALERS;
const FLOPS_PER_HOLDING = 19600;

export function solveTree(acc: Accumulators, stats: RiverStats, options: SolveOptions = {}): SolveResult {
  const reps = options.reps ?? REPS.map((_, i) => i);
  const preflop: PreflopRow[] = [];
  const preflopCloseCalls: SolveResult['preflopCloseCalls'] = [];
  const flopMap = new Map<string, FlopCloseCall>();
  let flopStates = 0;
  let flopDisagree = 0;
  let flopReachedStates = 0;
  let flopReachedDisagree = 0;
  let totalCombos = 0;
  let evOpt = 0;
  let evBasic = 0;
  const gap = { preflop: 0, flop: 0, river: 0 };

  for (const r of reps) {
    const rep = REPS[r]!;
    const hole = [rep.a, rep.b];
    const pfRule = preflopRule(hole);
    const pfChecks = RULES[pfRule].action === 'check';
    let sumD2 = 0;
    let sumC2 = 0;
    let sumFlopOpt = 0;
    let sumFlopBasic = 0;
    let sumFlopCost = 0; // flopOpt - EV(basic flop action, best play after)
    let sumRiverCost = 0; // basic checks the flop: checkOpt - checkBasic
    let flops = 0;
    for (let c0 = 0; c0 < 52; c0++) {
      if (c0 === rep.a || c0 === rep.b) continue;
      for (let c1 = c0 + 1; c1 < 52; c1++) {
        if (c1 === rep.a || c1 === rep.b) continue;
        for (let c2 = c1 + 1; c2 < 52; c2++) {
          if (c2 === rep.a || c2 === rep.b) continue;
          const row = r * N_FLOPS + flopIndex(c0, c1, c2);
          const d2 = acc.d2[row]!;
          const c2v = acc.c2[row]!;
          const bet2x = (d2 + c2v / 2) / FLOP_SCALE;
          const checkOpt = acc.checkOpt2[row]! / 2 / FLOP_SCALE;
          const checkBasic = acc.checkBasic2[row]! / 2 / FLOP_SCALE;
          const best = bet2x >= checkOpt ? 'bet2x' : 'check';
          const flopOpt = Math.max(bet2x, checkOpt);
          const rule = flopRule(hole, [c0, c1, c2]);
          const basicBets = RULES[rule].action === 'bet2x';
          const flopCost = flopOpt - (basicBets ? bet2x : checkOpt);
          sumD2 += d2;
          sumC2 += c2v;
          sumFlopOpt += flopOpt;
          sumFlopBasic += basicBets ? bet2x : checkBasic;
          sumFlopCost += flopCost;
          if (!basicBets) sumRiverCost += checkOpt - checkBasic;
          flops++;
          flopStates += rep.combos;
          if (pfChecks) flopReachedStates += rep.combos;
          if (flopCost > 0) {
            flopDisagree += rep.combos;
            if (pfChecks) flopReachedDisagree += rep.combos;
            const key = canonicalKey(hole, [c0, c1, c2]);
            const seen = flopMap.get(key);
            if (seen) seen[4] += rep.combos;
            else flopMap.set(key, [key, rule, best, round6(flopCost), rep.combos]);
          }
        }
      }
    }
    if (flops !== FLOPS_PER_HOLDING) throw new Error(`${rep.cls}: ${flops} flops`);

    const sumD = sumD2 / 20;
    const sumC = sumC2 / 20;
    const bet4x = (4 * sumD + sumC) / PRE_SCALE;
    const bet3x = (3 * sumD + sumC) / PRE_SCALE;
    const check = sumFlopOpt / flops;
    const best = Math.max(bet4x, bet3x, check);
    const basic = pfChecks ? sumFlopBasic / flops : bet4x;
    preflop.push({ hand: rep.cls, combos: rep.combos, bet4x, bet3x, check, basic, basicRule: pfRule });

    const pfCost = best - (pfChecks ? check : bet4x);
    if (pfCost > 0) {
      const bestAction = bet4x === best ? 'bet4x' : bet3x === best ? 'bet3x' : 'check';
      preflopCloseCalls.push({ hand: rep.cls, basicRule: pfRule, best: bestAction, cost: pfCost });
    }
    totalCombos += rep.combos;
    evOpt += rep.combos * best;
    evBasic += rep.combos * basic;
    gap.preflop += rep.combos * pfCost;
    if (pfChecks) {
      gap.flop += (rep.combos * sumFlopCost) / flops;
      gap.river += (rep.combos * sumRiverCost) / flops;
    }
  }

  const cells: RiverCell[] = [];
  const totalStates = stats.states.reduce((a, b) => a + b, 0);
  let totalDisagree = 0;
  let totalCost = 0;
  RIVER_RULES.forEach((rule, slot) => {
    for (let outs = 0; outs < OUTS_SLOTS; outs++) {
      const i = slot * OUTS_SLOTS + outs;
      const n = stats.states[i]!;
      if (n === 0) continue;
      const dis = stats.disagree[i]!;
      totalDisagree += dis;
      totalCost += stats.cost2[i]!;
      cells.push({
        rule,
        outs,
        share: n / totalStates,
        disagreeShare: dis / totalStates,
        meanCost: dis === 0 ? 0 : stats.cost2[i]! / 2 / DEALERS / dis,
      });
    }
  });

  const flopCloseCalls = [...flopMap.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return {
    preflop,
    edgeOptimal: -evOpt / totalCombos,
    edgeBasic: -evBasic / totalCombos,
    gapByStreet: { preflop: gap.preflop / totalCombos, flop: gap.flop / totalCombos, river: gap.river / totalCombos },
    preflopCloseCalls,
    flopCloseCalls,
    flopStats: {
      closeCalls: flopCloseCalls.length,
      disagreeShare: flopDisagree / flopStates,
      reachedDisagreeShare: flopReachedStates === 0 ? 0 : flopReachedDisagree / flopReachedStates,
    },
    river: {
      disagreeShare: totalStates === 0 ? 0 : totalDisagree / totalStates,
      meanCost: totalDisagree === 0 ? 0 : totalCost / 2 / DEALERS / totalDisagree,
      cells,
    },
  };
}

const round6 = (x: number): number => Math.round(x * 1e6) / 1e6;

/** Readable text for a card list, e.g. "AsKh". */
export const cardsText = (cards: readonly number[]): string => cards.map(cardToString).join('');
