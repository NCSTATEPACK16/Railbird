import { describe, expect, it } from 'vitest';
import { deckWithout, parseCards, type Card } from '../../src/cards';
import { evaluateHand } from '../../src/evaluator';
import { shuffledDeck } from '../../src/rng';
import { settle, type PlayMultiple } from '../../src/rules';
import { riverEv, riverSums } from '../../src/ev/river';

/** Brute force: Σ settle().net over every dealer holding, for Play = m. */
function bruteSum(hole: Card[], board: Card[], m: PlayMultiple): number {
  const player = evaluateHand([...hole, ...board]);
  const live = deckWithout([...hole, ...board]);
  let sum = 0;
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const dealer = evaluateHand([live[i]!, live[j]!, ...board]);
      sum += settle({ ante: 1, trips: 0, play: m, player, dealer }).net;
    }
  }
  return sum;
}

describe('riverSums', () => {
  it('matches brute-force settle() for Play 1x, 2x and 4x on random deals', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const deck = shuffledDeck(seed);
      const hole = deck.slice(0, 2);
      const board = deck.slice(2, 7);
      const { d, c } = riverSums(hole, board);
      for (const m of [1, 2, 4] as const) {
        expect(m * d + c).toBeCloseTo(bruteSum(hole, board, m), 9);
      }
    }
  });

  it('handles a non-qualifying dealer beating a high-card player', () => {
    // Player 7-high-ish vs many ace-high dealers: those losses are Blind + Play only.
    const hole = parseCards('7c 2d');
    const board = parseCards('Ah Kd 9s 5c 3h');
    const { d, c } = riverSums(hole, board);
    expect(d + c).toBeCloseTo(bruteSum(hole, board, 1), 9);
  });

  it('keeps the 3:2 flush Blind exact', () => {
    const hole = parseCards('Ah 4h');
    const board = parseCards('Kh 9h 2h 7c 7d');
    const { d, c } = riverSums(hole, board);
    expect(Number.isInteger(2 * c)).toBe(true);
    expect(2 * d + c).toBeCloseTo(bruteSum(hole, board, 2), 9);
  });
});

describe('riverEv', () => {
  it('bets 1x with a royal flush and values it by brute force', () => {
    const hole = parseCards('As Ks');
    const board = parseCards('Qs Js Ts 2h 3d');
    const r = riverEv(hole, board);
    expect(r.action).toBe('bet1x');
    expect(r.evByAction.bet1x).toBeCloseTo(bruteSum(hole, board, 1) / 990, 12);
    expect(r.evByAction.bet1x).toBeGreaterThan(500);
    expect(r.mistakeCost.fold).toBeCloseTo(r.evByAction.bet1x + 2, 12);
    expect(r.mistakeCost.bet1x).toBe(0);
  });

  it('values a board that plays as a tie for everyone', () => {
    const r = riverEv(parseCards('2h 3d'), parseCards('As Ks Qs Js Ts'));
    expect(r.evByAction).toEqual({ bet1x: 0, fold: -2 });
    expect(r.action).toBe('bet1x');
  });

  it('folds a hopeless hand', () => {
    const r = riverEv(parseCards('7c 2d'), parseCards('Ah Kd 9s 5c 3h'));
    expect(r.action).toBe('fold');
    expect(r.mistakeCost.bet1x).toBeGreaterThan(0);
  });

  it('rejects bad input', () => {
    expect(() => riverEv(parseCards('As As'), parseCards('2h 3h 4h 5h 6h'))).toThrow();
    expect(() => riverEv(parseCards('As Kd'), parseCards('2h 3h 4h 5h'))).toThrow();
    expect(() => riverEv(parseCards('As Kd'), parseCards('As 3h 4h 5h 6h'))).toThrow();
    expect(() => riverEv([1, 99], parseCards('2h 3h 4h 5h 6h'))).toThrow();
  });
});
