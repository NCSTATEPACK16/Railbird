import { describe, expect, it, vi } from 'vitest';
import { parseCards, type Card } from '../src/cards';
import { HandCategory, evaluate7, evaluateHand } from '../src/evaluator';
import { createHand, step } from '../src/handMachine';
import {
  HOT_TRIPS_PAY_TABLE,
  MODIFIERS,
  MODIFIER_IDS,
  NO_EFFECTS,
  STUMBLE_QUALIFIER,
  floorEffects,
  settleModified,
  type FloorEffects,
  type ModifierId,
  type ModifiedInput,
} from '../src/modifiers';
import { mulberry32, shuffleWith } from '../src/rng';
import { FULL_DECK } from '../src/cards';
import { TRIPS_PAY_TABLE, settle, type PlayDecision } from '../src/rules';

const s = (hand: string) => evaluateHand(parseCards(hand));
const H = {
  pair2: s('2c 2d 9h 7s 5c'),
  pair3: s('3c 3d 9h 7s 5c'),
  pair4low: s('4c 4d 5h 3s 2c'),
  pairK: s('Kc Kd 7s 4h 2d'),
  pairQ: s('Qc Qd 8s 5h 3d'),
  aceHigh: s('Ad Jc 8h 5s 3c'),
  trips: s('7s 7h 7d Kc 2d'),
  straight: s('5d 6c 7h 8s 9d'),
  flush: s('Ah 9h 7h 4h 2h'),
  fullHouse: s('7s 7h 7d Kc Kd'),
  royal: s('As Ks Qs Js Ts'),
};

const input = (player: number, dealer: number, play: PlayDecision = 4, trips = 0): ModifiedInput => ({
  ante: 10,
  trips,
  play,
  player,
  dealer,
});

/** Every subset of the modifiers, the empty one first. */
const SUBSETS: ModifierId[][] = Array.from({ length: 1 << MODIFIER_IDS.length }, (_, m) =>
  MODIFIER_IDS.filter((_, i) => (m >> i) & 1),
);

describe('modifier data', () => {
  it('has the three Comp Shop power-ups, each with a name and an effect line', () => {
    expect(MODIFIER_IDS).toEqual(['dealerStumbles', 'insurance4x', 'hotTrips']);
    for (const id of MODIFIER_IDS) {
      expect(MODIFIERS[id].name.length).toBeGreaterThan(0);
      expect(MODIFIERS[id].effect.length).toBeGreaterThan(0);
    }
  });

  it('Dealer Stumbles qualifies from the lowest pair of 4s', () => {
    expect(STUMBLE_QUALIFIER).toBe(H.pair4low);
    expect(H.pair3).toBeLessThan(STUMBLE_QUALIFIER);
  });

  it('Hot Trips pays every hand at the next better hand\'s odds; the Royal stays on top', () => {
    expect(HOT_TRIPS_PAY_TABLE).toEqual({
      [HandCategory.ThreeOfAKind]: TRIPS_PAY_TABLE[HandCategory.Straight],
      [HandCategory.Straight]: TRIPS_PAY_TABLE[HandCategory.Flush],
      [HandCategory.Flush]: TRIPS_PAY_TABLE[HandCategory.FullHouse],
      [HandCategory.FullHouse]: TRIPS_PAY_TABLE[HandCategory.FourOfAKind],
      [HandCategory.FourOfAKind]: TRIPS_PAY_TABLE[HandCategory.StraightFlush],
      [HandCategory.StraightFlush]: TRIPS_PAY_TABLE[HandCategory.RoyalFlush],
      [HandCategory.RoyalFlush]: TRIPS_PAY_TABLE[HandCategory.RoyalFlush],
    });
    expect(Object.isFrozen(HOT_TRIPS_PAY_TABLE)).toBe(true);
  });

  it('floorEffects keeps one of each, in shop order, with insurance unused', () => {
    expect(floorEffects(['hotTrips', 'dealerStumbles', 'hotTrips'])).toEqual({
      active: ['dealerStumbles', 'hotTrips'],
      insuranceUsed: false,
    });
    expect(NO_EFFECTS).toEqual({ active: [], insuranceUsed: false });
  });
});

describe('settleModified', () => {
  const cases: [string, ModifiedInput][] = [
    ['win vs a low pair', input(H.pairK, H.pair3)],
    ['loss to a low pair', input(H.aceHigh, H.pair2)],
    ['4x loss', input(H.pairQ, H.pairK)],
    ['2x loss', input(H.pairQ, H.pairK, 2)],
    ['fold with Trips', input(H.trips, H.pairK, 'fold', 10)],
    ['Trips straight', input(H.straight, H.pairK, 1, 10)],
    ['tie', input(H.pairK, H.pairK)],
  ];

  it.each(cases)('with no modifiers equals settle(): %s', (_, inp) => {
    const { settlement, effects } = settleModified(inp, NO_EFFECTS);
    expect(settlement).toEqual({ ...settle(inp), refund: 0, changedBy: [] });
    expect(effects).toBe(NO_EFFECTS);
  });

  it('Dealer Stumbles: a pair of 3s no longer qualifies, so the Ante pushes either way', () => {
    const fx = floorEffects(['dealerStumbles']);
    const win = settleModified(input(H.pairK, H.pair3), fx).settlement;
    expect(win.dealerQualifies).toBe(false);
    expect(win.ante).toEqual({ stake: 10, outcome: 'push', net: 0 });
    expect(win.net).toBe(settle(input(H.pairK, H.pair3)).net - 10);
    expect(win.changedBy).toEqual(['dealerStumbles']);
    const loss = settleModified(input(H.aceHigh, H.pair2), fx).settlement;
    expect(loss.ante.outcome).toBe('push');
    expect(loss.net).toBe(settle(input(H.aceHigh, H.pair2)).net + 10);
    // A pair of 4s or better still qualifies; nothing changes.
    expect(settleModified(input(H.pairK, H.pairQ), fx).settlement.changedBy).toEqual([]);
  });

  it('Dealer Stumbles changes nothing on a fold or a tie, even against 2s or 3s', () => {
    const fx = floorEffects(['dealerStumbles']);
    const fold = settleModified(input(H.aceHigh, H.pair3, 'fold'), fx).settlement;
    expect(fold.net).toBe(settle(input(H.aceHigh, H.pair3, 'fold')).net);
    expect(fold.changedBy).toEqual([]);
    const tie = settleModified(input(H.pair3, H.pair3), fx).settlement;
    expect(tie.net).toBe(settle(input(H.pair3, H.pair3)).net);
    expect(tie.changedBy).toEqual([]);
  });

  it('4x Insurance refunds half of the first lost 4x Play bet, then it is spent', () => {
    const fx = floorEffects(['insurance4x']);
    const first = settleModified(input(H.pairQ, H.pairK), fx);
    expect(first.settlement.play).toEqual({ stake: 40, outcome: 'lose', net: -20 });
    expect(first.settlement.refund).toBe(20);
    expect(first.settlement.net).toBe(settle(input(H.pairQ, H.pairK)).net + 20);
    expect(first.settlement.changedBy).toEqual(['insurance4x']);
    expect(first.effects).toEqual({ active: ['insurance4x'], insuranceUsed: true });
    const second = settleModified(input(H.pairQ, H.pairK), first.effects);
    expect(second.settlement.refund).toBe(0);
    expect(second.settlement.play.net).toBe(-40);
  });

  it('4x Insurance ignores 4x wins, ties and smaller Play bets', () => {
    const fx = floorEffects(['insurance4x']);
    for (const inp of [input(H.pairK, H.pairQ), input(H.pairK, H.pairK), input(H.pairQ, H.pairK, 2), input(H.pairQ, H.pairK, 'fold')]) {
      const r = settleModified(inp, fx);
      expect(r.settlement.refund).toBe(0);
      expect(r.effects).toBe(fx);
    }
  });

  it('Hot Trips pays one tier higher and only touches the Trips bet', () => {
    const fx = floorEffects(['hotTrips']);
    const r = settleModified(input(H.trips, H.pairK, 'fold', 10), fx).settlement;
    expect(r.trips).toEqual({ stake: 10, outcome: 'win', net: 40 });
    const pure = settle(input(H.trips, H.pairK, 'fold', 10));
    expect({ ...r, trips: pure.trips, net: pure.net, refund: 0, changedBy: [] }).toEqual({ ...pure, refund: 0, changedBy: [] });
    expect(settleModified(input(H.royal, H.pairK, 4, 10), fx).settlement.trips.net).toBe(500);
    expect(settleModified(input(H.pairK, H.pairQ, 4, 10), fx).settlement.trips.net).toBe(-10);
    expect(settleModified(input(H.trips, H.pairK, 4, 0), fx).settlement.changedBy).toEqual([]);
  });

  it('never mutates its input', () => {
    const inp = Object.freeze(input(H.pairQ, H.pairK, 4, 10));
    const fx = Object.freeze(floorEffects([...MODIFIER_IDS]));
    expect(() => settleModified(inp, fx)).not.toThrow();
  });
});

describe('modifiers never touch the deck, the shuffle or the RNG', () => {
  const sources = import.meta.glob<string>('../src/modifiers.ts', { query: '?raw', import: 'default', eager: true });
  const text = Object.values(sources)[0]!;

  it('modifiers.ts imports no RNG or deck code and has no randomness', () => {
    expect(text).not.toMatch(/from '\.\/rng'|from '\.\/handMachine'/);
    expect(text).not.toMatch(/Math\.random|shuffle|mulberry|FULL_DECK|deckWithout|createHand/);
  });

  /** A Climb-like floor: 12 hands from one seeded stream, each settled with the floor's modifiers. */
  function floor(seed: number, active: readonly ModifierId[]): { cards: Card[][]; next: number; net: number } {
    const rng = mulberry32(seed);
    let fx: FloorEffects = floorEffects(active);
    const cards: Card[][] = [];
    let net = 0;
    for (let i = 0; i < 12; i++) {
      const deck = shuffleWith(FULL_DECK, rng);
      cards.push(deck.slice(0, 9));
      let hand = step(createHand({ deck }), { type: 'PLACE_BETS', ante: 10, trips: 10 });
      hand = step(hand, { type: 'PLAY', multiple: 4 });
      const d = hand.deal;
      const player = evaluate7(d.player[0], d.player[1], ...d.board);
      const dealer = evaluate7(d.dealer[0], d.dealer[1], ...d.board);
      const r = settleModified({ ante: 10, trips: 10, play: 4, player, dealer }, fx);
      fx = r.effects;
      net += r.settlement.net;
    }
    return { cards, next: rng(), net };
  }

  it('the same seed deals the identical card sequence with and without every modifier', () => {
    for (const seed of [1, 42, 20261201, 0xdeadbeef]) {
      const pure = floor(seed, []);
      for (const subset of SUBSETS) {
        const run = floor(seed, subset);
        expect(run.cards, `seed ${seed} with [${subset.join(', ')}]`).toEqual(pure.cards);
        expect(run.next).toBe(pure.next); // the stream is exactly where it would be: no extra draws
      }
    }
  });

  it('the hand machine deals the same hand from a seed whatever the floor has bought', () => {
    for (let seed = 0; seed < 50; seed++) {
      const a = createHand({ seed });
      for (const subset of SUBSETS) {
        floorEffects(subset);
        expect(createHand({ seed }).deal).toEqual(a.deal);
      }
    }
  });

  it('applying modifiers never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('a modifier asked for randomness');
    });
    try {
      for (const subset of SUBSETS) {
        settleModified(input(H.pairQ, H.pairK, 4, 10), floorEffects(subset));
        settleModified(input(H.trips, H.pair3, 1, 10), floorEffects(subset));
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
