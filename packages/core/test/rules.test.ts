import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/cards';
import { HandCategory, evaluateHand } from '../src/evaluator';
import {
  BLIND_PAY_TABLE,
  DEFAULT_PAY_TABLES,
  TRIPS_PAY_TABLE,
  dealerQualifies,
  settle,
  type BetResult,
  type PlayDecision,
  type SettleInput,
} from '../src/rules';

const s = (hand: string) => evaluateHand(parseCards(hand));

// Named hands (5-card is enough: settle() only sees scores).
const H = {
  royal: s('As Ks Qs Js Ts'),
  straightFlush: s('9d 8d 7d 6d 5d'),
  quads: s('7s 7h 7d 7c Kd'),
  fullHouse: s('7s 7h 7d Kc Kd'),
  flush: s('Ah 9h 7h 4h 2h'),
  straight: s('5d 6c 7h 8s 9d'),
  trips: s('7s 7h 7d Kc 2d'),
  twoPair: s('7s 7h Kd Kc 2d'),
  pairK: s('Kc Kd 7s 4h 2d'),
  pairKsame: s('Kh Ks 7c 4d 2s'),
  pairQ: s('Qc Qd 8s 5h 3d'),
  aceHigh: s('Ad Jc 8h 5s 3c'),
  kingHigh: s('Kc Jd 8s 5h 3d'),
  kingHighSame: s('Kd Jc 8h 5s 3c'),
};

const base = (player: number, dealer: number, play: PlayDecision = 4): SettleInput => ({
  ante: 10,
  trips: 0,
  play,
  player,
  dealer,
});

const bet = (stake: number, outcome: BetResult['outcome'], net: number): BetResult => ({ stake, outcome, net });
const NO_BET = bet(0, 'none', 0);

describe('dealerQualifies', () => {
  it('needs a pair or better', () => {
    expect(dealerQualifies(H.pairQ)).toBe(true);
    expect(dealerQualifies(s('2c 2d 3h 4s 5c'))).toBe(true);
    expect(dealerQualifies(H.aceHigh)).toBe(false);
  });
});

describe('settle: dealer qualifies', () => {
  it('player wins below a straight: Ante 1:1, Blind pushes, Play 1:1', () => {
    const r = settle(base(H.pairK, H.pairQ));
    expect(r.outcome).toBe('win');
    expect(r.dealerQualifies).toBe(true);
    expect(r.ante).toEqual(bet(10, 'win', 10));
    expect(r.blind).toEqual(bet(10, 'push', 0));
    expect(r.play).toEqual(bet(40, 'win', 40));
    expect(r.trips).toEqual(NO_BET);
    expect(r.net).toBe(50);
    expect(r.playerCategory).toBe(HandCategory.Pair);
    expect(r.dealerCategory).toBe(HandCategory.Pair);
  });

  it('player wins with a flush: Blind pays 3:2', () => {
    const r = settle(base(H.flush, H.pairQ));
    expect(r.blind).toEqual(bet(10, 'win', 15));
    expect(r.net).toBe(10 + 15 + 40);
  });

  it('player wins with a royal: Blind 500:1, Trips 50:1', () => {
    const r = settle({ ...base(H.royal, H.pairQ), trips: 5 });
    expect(r.blind).toEqual(bet(10, 'win', 5000));
    expect(r.trips).toEqual(bet(5, 'win', 250));
    expect(r.playerCategory).toBe(HandCategory.RoyalFlush);
  });

  it('dealer wins: Ante, Blind and Play lose', () => {
    const r = settle(base(H.pairQ, H.pairK));
    expect(r.outcome).toBe('lose');
    expect(r.ante).toEqual(bet(10, 'lose', -10));
    expect(r.blind).toEqual(bet(10, 'lose', -10));
    expect(r.play).toEqual(bet(40, 'lose', -40));
    expect(r.net).toBe(-60);
  });

  it('tie: Ante, Blind and Play push', () => {
    const r = settle(base(H.pairK, H.pairKsame));
    expect(r.outcome).toBe('tie');
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.blind).toEqual(bet(10, 'push', 0));
    expect(r.play).toEqual(bet(40, 'push', 0));
    expect(r.net).toBe(0);
  });

  it('tie with a straight or better still pushes the Blind', () => {
    const r = settle(base(H.straight, H.straight));
    expect(r.blind).toEqual(bet(10, 'push', 0));
  });
});

describe("settle: dealer doesn't qualify", () => {
  it('player wins below a straight: Ante pushes, Blind pushes, Play 1:1', () => {
    const r = settle(base(H.pairK, H.aceHigh));
    expect(r.outcome).toBe('win');
    expect(r.dealerQualifies).toBe(false);
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.blind).toEqual(bet(10, 'push', 0));
    expect(r.play).toEqual(bet(40, 'win', 40));
    expect(r.net).toBe(40);
  });

  it('player wins with a straight: Ante pushes, Blind 1:1, Play 1:1', () => {
    const r = settle(base(H.straight, H.aceHigh));
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.blind).toEqual(bet(10, 'win', 10));
    expect(r.play).toEqual(bet(40, 'win', 40));
  });

  it('dealer still beats the player: Ante pushes, Blind and Play lose', () => {
    const r = settle(base(H.kingHigh, H.aceHigh));
    expect(r.outcome).toBe('lose');
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.blind).toEqual(bet(10, 'lose', -10));
    expect(r.play).toEqual(bet(40, 'lose', -40));
    expect(r.net).toBe(-50);
  });

  it('tie: everything pushes', () => {
    const r = settle(base(H.kingHigh, H.kingHighSame));
    expect(r.outcome).toBe('tie');
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.blind).toEqual(bet(10, 'push', 0));
    expect(r.play).toEqual(bet(40, 'push', 0));
  });
});

describe('settle: fold', () => {
  it.each([
    ['dealer qualifies', H.pairQ],
    ["dealer doesn't qualify", H.aceHigh],
  ])('loses Ante and Blind, no Play (%s)', (_, dealer) => {
    const r = settle({ ...base(H.kingHigh, dealer, 'fold'), trips: 5 });
    expect(r.outcome).toBe('fold');
    expect(r.ante).toEqual(bet(10, 'lose', -10));
    expect(r.blind).toEqual(bet(10, 'lose', -10));
    expect(r.play).toEqual(NO_BET);
    expect(r.trips).toEqual(bet(5, 'lose', -5));
    expect(r.net).toBe(-25);
  });

  it('a folded hand that would have won still loses Ante and Blind; Trips still pays', () => {
    const r = settle({ ...base(H.fullHouse, H.aceHigh, 'fold'), trips: 5 });
    expect(r.outcome).toBe('fold');
    expect(r.ante.net).toBe(-10);
    expect(r.blind.net).toBe(-10);
    expect(r.trips).toEqual(bet(5, 'win', 45));
  });
});

describe('settle: Play stake', () => {
  it.each([1, 2, 3, 4] as const)('Play %ix stakes multiple × Ante', (m) => {
    const r = settle(base(H.pairK, H.pairQ, m));
    expect(r.play).toEqual(bet(10 * m, 'win', 10 * m));
  });
});

describe('settle: Trips', () => {
  it.each([
    ['royal', H.royal, 50],
    ['straight flush', H.straightFlush, 40],
    ['quads', H.quads, 30],
    ['full house', H.fullHouse, 9],
    ['flush', H.flush, 7],
    ['straight', H.straight, 4],
    ['three of a kind', H.trips, 3],
  ])('%s pays %s:1 on its own, whoever wins the hand', (_, player, odds) => {
    const r = settle({ ...base(player, H.royal), trips: 5 });
    expect(r.trips).toEqual(bet(5, 'win', 5 * odds));
  });

  it('two pair or worse loses', () => {
    expect(settle({ ...base(H.twoPair, H.pairQ), trips: 5 }).trips).toEqual(bet(5, 'lose', -5));
    expect(settle({ ...base(H.kingHigh, H.pairQ), trips: 5 }).trips).toEqual(bet(5, 'lose', -5));
  });
});

describe('settle: tables are data', () => {
  it('ships the brief §4 tables', () => {
    expect(BLIND_PAY_TABLE).toEqual({
      [HandCategory.RoyalFlush]: 500,
      [HandCategory.StraightFlush]: 50,
      [HandCategory.FourOfAKind]: 10,
      [HandCategory.FullHouse]: 3,
      [HandCategory.Flush]: 1.5,
      [HandCategory.Straight]: 1,
    });
    expect(TRIPS_PAY_TABLE).toEqual({
      [HandCategory.RoyalFlush]: 50,
      [HandCategory.StraightFlush]: 40,
      [HandCategory.FourOfAKind]: 30,
      [HandCategory.FullHouse]: 9,
      [HandCategory.Flush]: 7,
      [HandCategory.Straight]: 4,
      [HandCategory.ThreeOfAKind]: 3,
    });
    expect(DEFAULT_PAY_TABLES).toEqual({ blind: BLIND_PAY_TABLE, trips: TRIPS_PAY_TABLE });
    expect(Object.isFrozen(BLIND_PAY_TABLE)).toBe(true);
    expect(Object.isFrozen(TRIPS_PAY_TABLE)).toBe(true);
  });

  it('uses custom tables when given', () => {
    const tables = { blind: BLIND_PAY_TABLE, trips: { ...TRIPS_PAY_TABLE, [HandCategory.Flush]: 100 } };
    const r = settle({ ...base(H.flush, H.pairQ), trips: 1, tables });
    expect(r.trips).toEqual(bet(1, 'win', 100));
  });
});

describe('settle: validation', () => {
  it.each([
    ['ante 0', { ante: 0 }],
    ['ante NaN', { ante: Number.NaN }],
    ['ante Infinity', { ante: Number.POSITIVE_INFINITY }],
    ['trips -1', { trips: -1 }],
    ['trips NaN', { trips: Number.NaN }],
    ['player score 0', { player: 0 }],
    ['dealer score 9000', { dealer: 9000 }],
  ])('throws on %s', (_, patch) => {
    expect(() => settle({ ...base(H.pairK, H.pairQ), ...patch })).toThrow();
  });

  it('throws on a Play multiple outside 1-4', () => {
    expect(() => settle(base(H.pairK, H.pairQ, 5 as PlayDecision))).toThrow();
  });
});

describe('settle: the qualifier option (Climb modifiers only)', () => {
  const pair3 = s('3c 3d 9h 7s 5c');
  const pair4 = s('4c 4d 5h 3s 2c');

  it('defaults to a pair or better', () => {
    expect(settle(base(H.pairK, pair3)).dealerQualifies).toBe(true);
    expect(settle({ ...base(H.pairK, pair3), qualifier: undefined })).toEqual(settle(base(H.pairK, pair3)));
  });

  it('a higher qualifier turns a qualifying low pair into an Ante push', () => {
    const r = settle({ ...base(H.pairK, pair3), qualifier: pair4 });
    expect(r.dealerQualifies).toBe(false);
    expect(r.ante).toEqual(bet(10, 'push', 0));
    expect(r.play).toEqual(bet(40, 'win', 40));
    expect(settle({ ...base(H.pairK, pair4), qualifier: pair4 }).dealerQualifies).toBe(true);
  });

  it('dealerQualifies takes the same threshold', () => {
    expect(dealerQualifies(pair3, pair4)).toBe(false);
    expect(dealerQualifies(pair4, pair4)).toBe(true);
  });

  it.each([0, 9000, 1.5, Number.NaN])('throws on qualifier %s', (q) => {
    expect(() => settle({ ...base(H.pairK, H.pairQ), qualifier: q })).toThrow();
  });
});
