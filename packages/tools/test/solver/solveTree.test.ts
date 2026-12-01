import { describe, expect, it } from 'vitest';
import { createAccumulators, createRiverStats, OUTS_SLOTS } from '../../solver/boardPass';
import { solveTree } from '../../solver/solveTree';
import { N_FLOPS, REPS, flopIndex, repIndex } from '../../solver/tables';

const SCALE = 1081 * 990;

/** Fills every flop row of a rep with per-runout-per-dealer values D, C, opt, basic (in Antes). */
function fill(acc: ReturnType<typeof createAccumulators>, r: number, v: { d: number; c: number; opt: number; basic: number }) {
  const rep = REPS[r]!;
  for (let a = 0; a < 52; a++)
    for (let b = a + 1; b < 52; b++)
      for (let c = b + 1; c < 52; c++) {
        if ([a, b, c].includes(rep.a) || [a, b, c].includes(rep.b)) continue;
        const row = r * N_FLOPS + flopIndex(a, b, c);
        acc.d2[row] = 2 * v.d * SCALE;
        acc.c2[row] = 2 * v.c * SCALE;
        acc.checkOpt2[row] = 2 * v.opt * SCALE;
        acc.checkBasic2[row] = 2 * v.basic * SCALE;
      }
}

describe('solveTree on synthetic accumulators', () => {
  const acc = createAccumulators();
  const AA = repIndex('AA');
  const o72 = repIndex('72o');
  // AA: D = 0.5, C = 0.1 per dealer → bet4x = 2.1, bet3x = 1.6; bet2x = 1.1 > check 0.3.
  fill(acc, AA, { d: 0.5, c: 0.1, opt: 0.3, basic: 0.2 });
  // 72o: D = -0.6, C = -0.5 → bet4x = -2.9; bet2x = -1.7; check = -1.0 (basic river -1.2).
  fill(acc, o72, { d: -0.6, c: -0.5, opt: -1.0, basic: -1.2 });
  const stats = createRiverStats();
  stats.states[0] = 10;
  stats.states[OUTS_SLOTS + 5] = 30;
  stats.disagree[OUTS_SLOTS + 5] = 3;
  stats.cost2[OUTS_SLOTS + 5] = 3 * 2 * 990 * 0.25;
  const res = solveTree(acc, stats, { reps: [AA, o72] });

  it('solves the preflop in closed form', () => {
    const aa = res.preflop.find((p) => p.hand === 'AA')!;
    expect(aa.bet4x).toBeCloseTo(4 * 0.5 + 0.1, 12);
    expect(aa.bet3x).toBeCloseTo(3 * 0.5 + 0.1, 12);
    expect(aa.check).toBeCloseTo(2 * 0.5 + 0.1, 12);
    expect(aa.basic).toBeCloseTo(aa.bet4x, 12);
    const x = res.preflop.find((p) => p.hand === '72o')!;
    expect(x.bet4x).toBeCloseTo(-2.9, 12);
    expect(x.check).toBeCloseTo(-1.0, 12);
  });

  it('weights the edge by combos', () => {
    expect(res.edgeOptimal).toBeCloseTo(-(6 * 2.1 + 12 * -1.0) / 18, 12);
    expect(res.edgeBasic).toBeGreaterThanOrEqual(res.edgeOptimal);
    const g = res.gapByStreet;
    expect(g.preflop + g.flop + g.river).toBeCloseTo(res.edgeBasic - res.edgeOptimal, 12);
  });

  it('finds no preflop close call when the basic play is best', () => {
    expect(res.preflopCloseCalls).toEqual([]);
  });

  it('summarises river disagreements', () => {
    expect(res.river.disagreeShare).toBeCloseTo(3 / 40, 12);
    expect(res.river.meanCost).toBeCloseTo(0.25, 12);
  });

  it('lists a preflop close call with its cost', () => {
    const acc2 = createAccumulators();
    fill(acc2, AA, { d: 0.1, c: -1, opt: 2, basic: 2 }); // check (2) beats bet4x (-0.6)
    const r2 = solveTree(acc2, createRiverStats(), { reps: [AA] });
    expect(r2.preflopCloseCalls).toEqual([{ hand: 'AA', basicRule: 'PF_PAIR', best: 'check', cost: expect.closeTo(2.6, 12) }]);
    // Check (2) beats bet2x (2·0.1 - 1) on every flop, so the flop close calls are exactly the
    // flops where the basic strategy bets 2x; suit-isomorphic flops collapse into one row.
    const keys = new Set(r2.flopCloseCalls.map((c) => c[0]));
    expect(keys.size).toBe(r2.flopCloseCalls.length);
    expect(r2.flopCloseCalls.every((c) => c[2] === 'check' && c[1] !== 'FL_CHECK')).toBe(true);
    const weight = r2.flopCloseCalls.reduce((n, c) => n + c[4], 0);
    expect(weight / 6).toBeCloseTo(r2.flopStats.disagreeShare * 19600, 6);
  });
});
