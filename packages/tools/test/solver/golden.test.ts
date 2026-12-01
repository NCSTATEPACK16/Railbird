// Golden tests: the coach's basic strategy and the exact EV agree everywhere
// except on the solver's generated close-call list.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  canonicalKey,
  flopAdvice,
  flopEv,
  mulberry32,
  parseCards,
  preflopAdvice,
  preflopEv,
  riverAdvice,
  riverEv,
  riverFeatures,
  shuffledDeck,
  type Card,
} from '../../solver/core';
import { REPS } from '../../solver/tables';

const closeCalls = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../solver/out/close-calls.json', import.meta.url)), 'utf8'),
);

/** Cost of the basic play vs the best play, from an EvResult. */
const costOf = (ev: { mistakeCost: Record<string, number> }, action: string) => ev.mistakeCost[action]!;

describe('golden: preflop', () => {
  const listed = new Map<string, { cost: number }>(closeCalls.preflop.map((c: { hand: string; cost: number }) => [c.hand, c]));

  it.each(REPS.map((r) => [r.cls, r] as const))('%s', (_cls, rep) => {
    const hole = [rep.a, rep.b];
    const cost = costOf(preflopEv(hole), preflopAdvice(hole).action);
    const entry = listed.get(rep.cls);
    if (entry) expect(cost).toBeCloseTo(entry.cost, 12);
    else expect(cost).toBe(0);
  });
});

// Each flopEv call is ~1M evaluations (~40 ms), so these get a longer timeout.
describe('golden: flop', { timeout: 60_000 }, () => {
  const rows = closeCalls.flop.rows as [string, string, string, number, number][];
  const listed = new Map(rows.map((r) => [r[0], r]));
  const parseKey = (key: string): [Card[], Card[]] => {
    const [h, f] = key.split('|') as [string, string];
    return [parseCards(h.match(/../g)!.join(' ')), parseCards(f.match(/../g)!.join(' '))];
  };

  it('agrees on 60 random flop states except listed ones', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const d = shuffledDeck(5000 + seed);
      const hole = d.slice(0, 2);
      const flop = d.slice(2, 5);
      const cost = costOf(flopEv(hole, flop, new Map()), flopAdvice(hole, flop).action);
      const entry = listed.get(canonicalKey(hole, flop));
      if (entry) expect(cost).toBeCloseTo(entry[3], 6);
      else expect(cost, canonicalKey(hole, flop)).toBe(0);
    }
  });

  it('disagrees, at the listed cost, on sampled listed states', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 12; i++) {
      const row = rows[Math.floor(rng() * rows.length)]!;
      const [hole, flop] = parseKey(row[0]);
      const ev = flopEv(hole, flop, new Map());
      const basic = flopAdvice(hole, flop);
      expect(basic.ruleId).toBe(row[1]);
      expect(ev.action).toBe(row[2]);
      expect(costOf(ev, basic.action)).toBeCloseTo(row[3], 6);
    }
  });
});

describe('golden: river', { timeout: 60_000 }, () => {
  const cells = new Map<string, { disagreeShare: number }>(
    closeCalls.river.cells.map((c: { rule: string; outs: number; disagreeShare: number }) => [`${c.rule}:${c.outs}`, c]),
  );

  it('only disagrees in (rule, outs) cells the solver lists, at about the solver’s rate', () => {
    const n = 3000;
    let disagree = 0;
    for (let seed = 1; seed <= n; seed++) {
      const d = shuffledDeck(90000 + seed);
      const hole = d.slice(0, 2);
      const board = d.slice(2, 7);
      const basic = riverAdvice(hole, board);
      if (costOf(riverEv(hole, board), basic.action) > 0) {
        disagree++;
        const cell = cells.get(`${basic.ruleId}:${riverFeatures(hole, board).dealerOuts}`);
        expect(cell?.disagreeShare ?? 0).toBeGreaterThan(0);
      }
    }
    // Binomial check, 5 standard deviations.
    const p = closeCalls.river.disagreeShare;
    expect(Math.abs(disagree / n - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / n) + 1 / n);
  });

  it('the listed river examples re-verify', () => {
    for (const e of closeCalls.river.examples.slice(0, 20)) {
      const [h, b] = (e.key as string).split('|') as [string, string];
      const hole = parseCards(h.match(/../g)!.join(' '));
      const board = parseCards(b.match(/../g)!.join(' '));
      const basic = riverAdvice(hole, board);
      expect(basic.ruleId).toBe(e.basicRule);
      expect(costOf(riverEv(hole, board), basic.action)).toBeCloseTo(e.cost, 9);
    }
  });
});
