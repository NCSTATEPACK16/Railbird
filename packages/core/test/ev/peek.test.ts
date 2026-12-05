import { describe, expect, it } from 'vitest';
import { deckWithout, parseCard, parseCards, type Card } from '../../src/cards';
import { evaluate7 } from '../../src/evaluator';
import { flopEv } from '../../src/ev/flop';
import { flopEvPeek, riverEvPeek } from '../../src/ev/peek';
import { riverEv } from '../../src/ev/river';
import { settle } from '../../src/rules';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('riverEvPeek', () => {
  const hole = parseCards('Kh 9c');
  const board = parseCards('Kd 7s 4c 2h Jd');

  it('matches a brute-force settle() over every second dealer card', () => {
    const known = parseCard('As');
    const live = deckWithout([...hole, ...board, known]);
    const nets = live.map((x) => {
      const player = evaluate7(hole[0]!, hole[1]!, ...(board as [Card, Card, Card, Card, Card]));
      const dealer = evaluate7(known, x, ...(board as [Card, Card, Card, Card, Card]));
      return settle({ ante: 1, trips: 0, play: 1, player, dealer }).net;
    });
    const ev = riverEvPeek(hole, board, known);
    expect(ev.evByAction.bet1x).toBeCloseTo(mean(nets), 12);
    expect(ev.evByAction.fold).toBe(-2);
  });

  it('averaged over every card the dealer could show, Play 1x is worth exactly the blind river EV', () => {
    const shown = deckWithout([...hole, ...board]).map((d) => riverEvPeek(hole, board, d).evByAction.bet1x);
    expect(mean(shown)).toBeCloseTo(riverEv(hole, board).evByAction.bet1x, 12);
  });

  it('can turn a call into a fold: the dealer shows a card that pairs the board', () => {
    const weak = parseCards('Qh 4c');
    const b = parseCards('Kd 8s 6c 2h 9d');
    expect(riverEv(weak, b).action).toBe('bet1x'); // queen high, just worth a call blind
    expect(riverEvPeek(weak, b, parseCard('2s')).action).toBe('fold'); // the dealer has at least a pair of 2s
    expect(riverEvPeek(weak, b, parseCard('3s')).action).toBe('bet1x');
  });

  it('rejects a dealer card that is already on the table', () => {
    expect(() => riverEvPeek(hole, board, board[0]!)).toThrow(RangeError);
    expect(() => riverEvPeek(hole, board, 52 as Card)).toThrow(RangeError);
  });
});

// The averaging test solves the flop once per card the dealer could show: 45 × ~45k evaluations. About 1 s
// here with coverage, but over 5 s on a 2-core CI runner testing every package at once, so a longer timeout
// (as the solver's golden tests do).
describe('flopEvPeek', { timeout: 60_000 }, () => {
  const hole = parseCards('Qs 8d');
  const flop = parseCards('Qc 5h 2s');

  it('averaged over every card the dealer could show, Play 2x is worth exactly the blind flop EV', () => {
    const blind = flopEv(hole, flop, new Map());
    const live = deckWithout([...hole, ...flop]);
    const peeks = live.map((d) => flopEvPeek(hole, flop, d));
    expect(mean(peeks.map((p) => p.evByAction.bet2x))).toBeCloseTo(blind.evByAction.bet2x, 10);
    // Knowing a card never lowers the value of checking (the river call can use it).
    expect(mean(peeks.map((p) => p.evByAction.check))).toBeGreaterThanOrEqual(blind.evByAction.check - 1e-12);
  });

  it('rejects a dealer card that is already on the table', () => {
    expect(() => flopEvPeek(hole, flop, hole[0]!)).toThrow(RangeError);
  });
});
