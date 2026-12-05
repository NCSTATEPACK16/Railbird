import { describe, expect, it, vi } from 'vitest';
import { parseCards, type Card } from '../src/cards';
import { HandCategory, evaluate7, evaluateHand } from '../src/evaluator';
import { createHand, step } from '../src/handMachine';
import {
  HOT_TRIPS_PAY_TABLE,
  MODIFIERS,
  MODIFIER_IDS,
  NO_EFFECTS,
  PAYOUT_MODIFIERS,
  INFO_MODIFIERS,
  PEEK_HANDS,
  WHISPER_DECISIONS,
  floorEffects,
  settleModified,
  takePeek,
  takeWhisper,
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
  it('has the five Comp Shop power-ups, each with a name and an effect line', () => {
    expect(MODIFIER_IDS).toEqual(['dealerStumbles', 'insurance4x', 'hotTrips', 'peek', 'whisper']);
    expect([...PAYOUT_MODIFIERS, ...INFO_MODIFIERS]).toEqual([...MODIFIER_IDS]);
    for (const id of MODIFIER_IDS) {
      expect(MODIFIERS[id].name.length).toBeGreaterThan(0);
      expect(MODIFIERS[id].effect.length).toBeGreaterThan(0);
    }
  });

  it('Hot Trips adds 1 to every line of the Trips table, and pays nothing new', () => {
    expect(HOT_TRIPS_PAY_TABLE).toEqual({
      [HandCategory.ThreeOfAKind]: 4,
      [HandCategory.Straight]: 5,
      [HandCategory.Flush]: 8,
      [HandCategory.FullHouse]: 10,
      [HandCategory.FourOfAKind]: 31,
      [HandCategory.StraightFlush]: 41,
      [HandCategory.RoyalFlush]: 51,
    });
    for (const [cat, odds] of Object.entries(TRIPS_PAY_TABLE)) {
      expect(HOT_TRIPS_PAY_TABLE[Number(cat) as HandCategory]).toBe(odds + 1);
    }
    expect(Object.isFrozen(HOT_TRIPS_PAY_TABLE)).toBe(true);
  });

  it('floorEffects keeps one of each, in shop order, with nothing used', () => {
    expect(floorEffects(['hotTrips', 'dealerStumbles', 'hotTrips'])).toEqual({
      active: ['dealerStumbles', 'hotTrips'],
      insuranceUsed: false,
      peeksLeft: 0,
      whispersLeft: 0,
    });
    expect(floorEffects(['whisper', 'peek'])).toEqual({ active: ['peek', 'whisper'], insuranceUsed: false, peeksLeft: 3, whispersLeft: 5 });
    expect(NO_EFFECTS).toEqual({ active: [], insuranceUsed: false, peeksLeft: 0, whispersLeft: 0 });
    expect([PEEK_HANDS, WHISPER_DECISIONS]).toEqual([3, 5]);
  });
});

describe('information power-ups', () => {
  it('Peek spends one per peeked hand, three a floor, then says no', () => {
    let fx = floorEffects(['peek']);
    for (let left = 2; left >= 0; left--) {
      const r = takePeek(fx);
      expect(r.peek).toBe(true);
      expect(r.effects.peeksLeft).toBe(left);
      fx = r.effects;
    }
    expect(takePeek(fx)).toEqual({ effects: fx, peek: false });
    expect(takePeek(NO_EFFECTS)).toEqual({ effects: NO_EFFECTS, peek: false });
  });

  it("Coach's Whisper covers the next five decisions, then says no", () => {
    let fx = floorEffects(['whisper']);
    for (let i = 0; i < 5; i++) {
      const r = takeWhisper(fx);
      expect(r.whisper).toBe(true);
      fx = r.effects;
    }
    expect(fx.whispersLeft).toBe(0);
    expect(takeWhisper(fx)).toEqual({ effects: fx, whisper: false });
  });

  it('Peek and Whisper never change a payout', () => {
    const fx = floorEffects(['peek', 'whisper']);
    for (const inp of [input(H.pairQ, H.pairK), input(H.aceHigh, s('Kd Jc 8h 5s 3c')), input(H.trips, H.pairK, 1, 10)]) {
      const r = settleModified(inp, fx);
      expect(r.settlement).toEqual({ ...settle(inp), refund: 0, changedBy: [] });
      expect(r.effects).toBe(fx);
    }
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

  it('Dealer Stumbles: when the dealer does not qualify, the Ante pays 1:1 instead of pushing, win or lose', () => {
    const fx = floorEffects(['dealerStumbles']);
    const highCard = s('Kd Jc 8h 5s 3c');
    const win = settleModified(input(H.pairK, highCard), fx).settlement;
    expect(win.dealerQualifies).toBe(false);
    expect(win.ante).toEqual({ stake: 10, outcome: 'win', net: 10 });
    expect(win.net).toBe(settle(input(H.pairK, highCard)).net + 10);
    expect(win.changedBy).toEqual(['dealerStumbles']);
    const loss = settleModified(input(H.aceHigh, s('Ac Kd 8s 6h 2c')), fx).settlement;
    expect(loss.outcome).toBe('lose');
    expect(loss.ante).toEqual({ stake: 10, outcome: 'win', net: 10 });
    expect(loss.play.net).toBe(-40); // only the Ante changes
    expect(loss.net).toBe(settle(input(H.aceHigh, s('Ac Kd 8s 6h 2c'))).net + 10);
  });

  it('Dealer Stumbles changes nothing when the dealer qualifies, or on a fold or a tie', () => {
    const fx = floorEffects(['dealerStumbles']);
    const highCard = s('Kd Jc 8h 5s 3c');
    for (const inp of [input(H.pairK, H.pair2), input(H.aceHigh, H.pair3), input(H.aceHigh, highCard, 'fold'), input(highCard, highCard)]) {
      const r = settleModified(inp, fx).settlement;
      expect(r.net).toBe(settle(inp).net);
      expect(r.changedBy).toEqual([]);
    }
  });

  it('4x Insurance refunds half of the first lost 4x Play bet, then it is spent', () => {
    const fx = floorEffects(['insurance4x']);
    const first = settleModified(input(H.pairQ, H.pairK), fx);
    expect(first.settlement.play).toEqual({ stake: 40, outcome: 'lose', net: -20 });
    expect(first.settlement.refund).toBe(20);
    expect(first.settlement.net).toBe(settle(input(H.pairQ, H.pairK)).net + 20);
    expect(first.settlement.changedBy).toEqual(['insurance4x']);
    expect(first.effects).toEqual({ active: ['insurance4x'], insuranceUsed: true, peeksLeft: 0, whispersLeft: 0 });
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

  it('Hot Trips pays one more on each Trips line and only touches the Trips bet', () => {
    const fx = floorEffects(['hotTrips']);
    const r = settleModified(input(H.trips, H.pairK, 'fold', 10), fx).settlement;
    expect(r.trips).toEqual({ stake: 10, outcome: 'win', net: 40 }); // 3:1 becomes 4:1
    const pure = settle(input(H.trips, H.pairK, 'fold', 10));
    expect({ ...r, trips: pure.trips, net: pure.net, refund: 0, changedBy: [] }).toEqual({ ...pure, refund: 0, changedBy: [] });
    expect(settleModified(input(H.royal, H.pairK, 4, 10), fx).settlement.trips.net).toBe(510);
    expect(settleModified(input(H.flush, H.pairK, 4, 10), fx).settlement.trips.net).toBe(80);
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

  it('the peek EV and the floor rules have no randomness or shuffling either', () => {
    const more = import.meta.glob<string>(['../src/ev/peek.ts', '../src/climb.ts', '../src/climbMeta.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(more)).toHaveLength(3);
    for (const [file, src] of Object.entries(more)) {
      expect(src, file).not.toMatch(/from '\.\.?\/rng'|from '\.\.?\/handMachine'/);
      expect(src, file).not.toMatch(/Math\.random|shuffle|mulberry|createHand/);
    }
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
      fx = takeWhisper(takePeek(fx).effects).effects; // the information power-ups are spent as on a floor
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
        takePeek(floorEffects(subset));
        takeWhisper(floorEffects(subset));
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
