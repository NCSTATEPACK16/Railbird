// Checks the committed outputs of the full solve (the solve itself is offline:
// `pnpm --filter @railbird/tools solve`). This is where the M2 gate lives.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const preflopText = read('../../../core/src/data/preflop.json');
const closeCallsText = read('../../solver/out/close-calls.json');
const summary = JSON.parse(read('../../solver/out/summary.json'));
const preflop = JSON.parse(preflopText);
const closeCalls = JSON.parse(closeCallsText);
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('solver outputs', () => {
  it('come from a full solve, not a smoke run', () => {
    expect(summary.smoke).toBe(false);
    expect(summary.boards).toBe(2598960);
  });

  it('match their recorded checksums', () => {
    expect(sha(preflopText)).toBe(summary.checksums['preflop.json']);
    expect(sha(closeCallsText)).toBe(summary.checksums['close-calls.json']);
  });

  it('GATE: optimal-play house edge is 2.19% ± 0.01% of the Ante (Trips excluded)', () => {
    expect(Math.abs(summary.edgeOptimal - 0.0219)).toBeLessThanOrEqual(0.0001);
  });

  it('basic strategy costs a little more than perfect play', () => {
    expect(summary.edgeBasic).toBeGreaterThan(summary.edgeOptimal);
    expect(summary.gap).toBeCloseTo(summary.edgeBasic - summary.edgeOptimal, 15);
    const g = summary.gapByStreet;
    expect(g.preflop + g.flop + g.river).toBeCloseTo(summary.gap, 12);
  });

  it('preflop.json reproduces the optimal edge', () => {
    expect(preflop.classes).toHaveLength(169);
    let combos = 0;
    let ev = 0;
    for (const c of preflop.classes) {
      combos += c.combos;
      ev += c.combos * Math.max(c.bet4x, c.bet3x, c.check);
      // Brief §5a: 3x is never the best play.
      expect(Math.max(c.bet4x, c.check), c.hand).toBeGreaterThan(c.bet3x);
    }
    expect(combos).toBe(1326);
    expect(-ev / combos).toBeCloseTo(summary.edgeOptimal, 12);
  });

  it('the solver’s sampled flop states agree with the runtime flopEv', () => {
    expect(summary.crossChecks.length).toBeGreaterThanOrEqual(12);
    expect(summary.crossChecks.every((c: { ok: boolean }) => c.ok)).toBe(true);
  });

  it('close-call counts match the summary and keys are unique', () => {
    expect(closeCalls.preflop).toHaveLength(summary.closeCalls.preflop);
    expect(closeCalls.flop.rows).toHaveLength(summary.closeCalls.flop);
    const keys = closeCalls.flop.rows.map((r: [string]) => r[0]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(closeCalls.river.examples.length).toBeGreaterThan(0);
  });

  it.runIf(existsSync(fileURLToPath(new URL('../../solver/out/montecarlo.json', import.meta.url))))(
    'the Monte Carlo sanity run brackets the exact basic-strategy edge',
    () => {
      const mc = JSON.parse(read('../../solver/out/montecarlo.json'));
      expect(mc.hands).toBeGreaterThanOrEqual(1_000_000);
      expect(mc.ci95[0]).toBeLessThanOrEqual(summary.edgeBasic);
      expect(mc.ci95[1]).toBeGreaterThanOrEqual(summary.edgeBasic);
    },
  );
});
