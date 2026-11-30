import { describe, expect, it } from 'vitest';
import {
  deckWithout,
  flopEv,
  parseCards,
  riverAdvice,
  riverSums,
  shuffledDeck,
  type Card,
} from '../../solver/core';
import { N_FLOPS, REPS, flopIndex, repIndex } from '../../solver/tables';
import { createAccumulators, createRiverStats, createScratch, runBoard, RIVER_RULES } from '../../solver/boardPass';

const sorted = (cards: Card[]) => Int32Array.from([...cards].sort((a, b) => a - b));

describe('tables', () => {
  it('has 169 representatives covering 1,326 holdings', () => {
    expect(REPS).toHaveLength(169);
    expect(REPS.reduce((n, r) => n + r.combos, 0)).toBe(1326);
    expect(new Set(REPS.map((r) => r.cls)).size).toBe(169);
    expect(REPS[repIndex('AKs')]!.cls).toBe('AKs');
  });

  it('indexes all 22,100 flops one-to-one', () => {
    const seen = new Uint8Array(N_FLOPS);
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++)
        for (let c = b + 1; c < 52; c++) seen[flopIndex(a, b, c)]!++;
    expect(N_FLOPS).toBe(22100);
    expect(seen.every((x) => x === 1)).toBe(true);
  });
});

/** Runs one board on fresh accumulators and returns the rows of its first flop. */
function oneBoard(board: Card[]) {
  const acc = createAccumulators();
  const b = sorted(board);
  runBoard(b, acc, createRiverStats(), createScratch());
  return { acc, flop: flopIndex(b[0]!, b[1]!, b[2]!) };
}

describe('runBoard', () => {
  const boards: Card[][] = [
    parseCards('As Ks Qs Js Ts'), // royal plays
    parseCards('7h 7d 7c 7s 2d'), // quads plays
    parseCards('5c 6c 7c 8c 9c'), // straight flush plays
    parseCards('2h 2s 5d 9c Qh'),
    ...Array.from({ length: 25 }, (_, i) => shuffledDeck(100 + i).slice(0, 5)),
  ];

  it('matches riverSums for every representative on varied boards', () => {
    for (const board of boards) {
      const { acc, flop } = oneBoard(board);
      REPS.forEach((rep, r) => {
        const row = r * N_FLOPS + flop;
        if (board.includes(rep.a) || board.includes(rep.b)) {
          expect(acc.d2[row]).toBe(0);
          return;
        }
        const { d, c } = riverSums([rep.a, rep.b], board);
        expect(acc.d2[row], `${rep.cls} on ${board}`).toBe(2 * d);
        expect(acc.c2[row], `${rep.cls} on ${board}`).toBe(2 * c);
        expect(acc.checkOpt2[row]).toBe(2 * Math.max(d + c, -1980));
      });
    }
  });

  it('adds each board into all ten of its flops', () => {
    const board = parseCards('3d 8h Tc Js Ad');
    const acc = createAccumulators();
    runBoard(sorted(board), acc, createRiverStats(), createScratch());
    const r = repIndex('22');
    const rows = [] as number[];
    for (let i = 0; i < N_FLOPS; i++) if (acc.d2[r * N_FLOPS + i] !== 0) rows.push(i);
    expect(rows).toHaveLength(10);
  });
});

describe('runBoard over every runout of one flop', () => {
  // All 1,176 boards containing Kd 9s 4c give the full (rep, flop) rows for it.
  const flop = parseCards('Kd 9s 4c');
  const acc = createAccumulators();
  const stats = createRiverStats();
  const scratch = createScratch();
  const rest = deckWithout(flop);
  for (let i = 0; i < rest.length; i++)
    for (let j = i + 1; j < rest.length; j++) runBoard(sorted([...flop, rest[i]!, rest[j]!]), acc, stats, scratch);
  const f = flopIndex(...([...flop].sort((a, b) => a - b) as [number, number, number]));
  const scale = 1081 * 990;

  it('gives the same flop EV as flopEv for AKo', () => {
    const row = repIndex('AKo') * N_FLOPS + f;
    const rep = REPS[repIndex('AKo')]!;
    const ev = flopEv([rep.a, rep.b], flop, new Map());
    expect((acc.d2[row]! + acc.c2[row]! / 2) / scale).toBeCloseTo(ev.evByAction.bet2x, 12);
    expect(acc.checkOpt2[row]! / 2 / scale).toBeCloseTo(ev.evByAction.check, 12);
  });

  it('values the basic-strategy river line with core’s riverAdvice', () => {
    const rep = REPS[repIndex('Q8o')]!;
    const hole = [rep.a, rep.b];
    const live = deckWithout([...hole, ...flop]);
    let expected = 0;
    for (let i = 0; i < live.length; i++)
      for (let j = i + 1; j < live.length; j++) {
        const board = [...flop, live[i]!, live[j]!];
        const { d, c } = riverSums(hole, board);
        expected += riverAdvice(hole, board).action === 'bet1x' ? 2 * (d + c) : -3960;
      }
    expect(acc.checkBasic2[repIndex('Q8o') * N_FLOPS + f]).toBe(expected);
  });

  it('records river states and disagreements by rule and outs', () => {
    const total = stats.states.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
    const disagree = stats.disagree.reduce((a, b) => a + b, 0);
    expect(disagree).toBeGreaterThan(0);
    expect(disagree).toBeLessThan(total);
    expect(stats.states).toHaveLength(RIVER_RULES.length * 46);
    expect(stats.top.length).toBeGreaterThan(0);
    for (let i = 1; i < stats.top.length; i++) expect(stats.top[i - 1]!.cost2).toBeGreaterThanOrEqual(stats.top[i]!.cost2);
  });
});
