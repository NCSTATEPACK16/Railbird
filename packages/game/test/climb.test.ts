import { describe, expect, it } from 'vitest';
import {
  deckWithout,
  floorEffects,
  MODIFIER_IDS,
  NO_EFFECTS,
  PAYOUT_MODIFIERS,
  parseCard,
  parseCards,
  riverAdvice,
  riverEvPeek,
  settle,
  settleModified,
  type Card,
  type ModifierId,
} from '@railbird/core';
import { decision, setEv, UNIT, type Choice } from '../src/coach/session';
import {
  buy,
  canBuy,
  climbAdvance,
  climbDecide,
  climbDeal,
  CLEAR_BONUS,
  enterFloor,
  FLOORS,
  floorOf,
  FULL_HAND,
  newRun,
  nextRun,
  PRICES,
  RUN_START_CHIPS,
  WELCOME_COMPS,
  whispering,
  type ClimbRun,
} from '../src/climb/climb';
import { peekEvFor } from '../src/climb/peekEv';
import { EMPTY_META, loadMeta, MemoryStore, META_KEY, recordRun, saveMeta } from '../src/climb/meta';

function deckOf(text: string): Card[] {
  const top = parseCards(text);
  return [...top, ...deckWithout(top)];
}

const TUNICA = FLOORS[0]!;
const WIN_4X = deckOf('As Ad  Kc Qd  2h 7s 9c Jd 3s'); // aces beat king high; the dealer doesn't qualify
const LOSE_4X = deckOf('Ks Qs  Ac Ad  2h 7s 9c Jd 3c'); // KQ 4x loses to the dealer's aces
const LOW_PAIR = deckOf('Ks Kd  3c 3d  2h 7s 9c Jd 5c'); // kings beat the dealer's 3s
const TRIPS = deckOf('7c 7d  Kc Qd  7h 2s 9c Jd 4s'); // trips of sevens
const WEAK = deckOf('Qh 4c  2s 7d  Kd 8s 6c 2h 9d'); // Q4 checks to the river; the dealer pairs the 2 on the board

/** Follow the strategy's advice through one hand. */
function playHand(run: ClimbRun, choose: (advised: Choice) => Choice = (a) => a): ClimbRun {
  let r = climbDeal(run);
  while (r.session.hand!.phase !== 'SETTLE') {
    const d = decision(r.session);
    r = d ? climbDecide(r, choose(d.advice.action as Choice)).run : climbAdvance(r);
  }
  return r;
}

function floorWith(deck: Card[], bought: ModifierId[] = [], trips = false): ClimbRun {
  let r = newRun({ seed: 1, deck: () => deck, comps: 99 });
  for (const id of bought) r = buy(r, id);
  r = enterFloor(r);
  return { ...r, trips };
}

describe('floors', () => {
  it("Tunica → Atlantic City → Vegas → Monaco, core's floors, all playable", () => {
    expect(FLOORS.map((f) => f.name)).toEqual(['TUNICA', 'ATLANTIC CITY', 'VEGAS', 'MONACO']);
    expect(TUNICA).toMatchObject({ hands: 12, quota: 450 });
    expect(FLOORS.map((f) => f.hands)).toEqual([12, 14, 16, 18]);
  });
});

describe('a run', () => {
  it('starts in the Comp Shop with 500 chips and the welcome comps', () => {
    const r = newRun({ seed: 3 });
    expect(r.phase).toBe('shop');
    expect(floorOf(r)).toBe(TUNICA);
    expect(r.session.bank).toBe(RUN_START_CHIPS);
    expect(r.comps).toBe(WELCOME_COMPS);
  });

  it('buys power-ups with comps: one of each, only in the shop, only if affordable', () => {
    let r = newRun({ seed: 3 });
    expect(canBuy(r, 'hotTrips')).toBe(true);
    r = buy(r, 'hotTrips');
    expect(r.comps).toBe(WELCOME_COMPS - PRICES.hotTrips);
    expect(r.bought).toEqual(['hotTrips']);
    expect(canBuy(r, 'hotTrips')).toBe(false); // owned
    expect(r.comps).toBeLessThan(PRICES.insurance4x);
    expect(canBuy(r, 'insurance4x')).toBe(false); // can't afford
    expect(() => buy(r, 'insurance4x')).toThrow();
    r = enterFloor(r);
    expect(r.phase).toBe('floor');
    expect(r.effects.active).toEqual(['hotTrips']);
    expect(canBuy({ ...r, comps: 99 }, 'dealerStumbles')).toBe(false); // not in the shop
  });

  it('prices: Stumbles 8, Insurance 8, Hot Trips 6, Peek 2, Whisper 2; welcome comps buy one payout item, not two', () => {
    expect(PRICES).toEqual({ dealerStumbles: 8, insurance4x: 8, hotTrips: 6, peek: 2, whisper: 2 });
    const pays = PAYOUT_MODIFIERS;
    const cheapestPair = Math.min(...pays.flatMap((a) => pays.filter((b) => b !== a).map((b) => PRICES[a] + PRICES[b])));
    expect(cheapestPair).toBeGreaterThan(WELCOME_COMPS);
    for (const id of MODIFIER_IDS) expect(canBuy(newRun({ seed: 1 }), id)).toBe(true);
  });

  it('earns one comp per correct decision, never for wins', () => {
    let r = floorWith(LOSE_4X);
    const comps = r.comps;
    r = playHand(r); // KQ: 4x is right, and it loses
    expect(r.session.lastNet).toBeLessThan(0);
    expect(r.comps).toBe(comps + 1);
    r = playHand({ ...r, session: { ...r.session } }, (a) => (a === 'bet4x' ? 'check' : a === 'check' ? 'bet2x' : a));
    expect(r.comps).toBe(comps + 1); // wrong calls earn nothing
  });

  it('with nothing bought, each hand settles exactly as settle() under the pure rules', () => {
    for (const deck of [WIN_4X, LOSE_4X, LOW_PAIR, TRIPS]) {
      const r = playHand(floorWith(deck, [], true));
      const h = r.session.hand!;
      expect(h.phase === 'SETTLE' && h.settlement).toMatchObject(
        settle({ ante: UNIT, trips: UNIT, play: 4, player: scoreOf(h, 'player'), dealer: scoreOf(h, 'dealer') }),
      );
    }
  });

  it('Dealer Stumbles: the dealer doesn\'t qualify, so the Ante pays 1:1 instead of pushing', () => {
    const pure = playHand(floorWith(WIN_4X));
    const r = playHand(floorWith(WIN_4X, ['dealerStumbles']));
    expect(r.lastSettlement!.dealerQualifies).toBe(false);
    expect(r.lastSettlement!.ante.outcome).toBe('win');
    expect(r.lastSettlement!.changedBy).toEqual(['dealerStumbles']);
    expect(r.session.bank).toBe(pure.session.bank + UNIT);
    // A dealer pair of 3s still qualifies: nothing changes.
    expect(playHand(floorWith(LOW_PAIR, ['dealerStumbles'])).session.bank).toBe(playHand(floorWith(LOW_PAIR)).session.bank);
  });

  it('4x Insurance refunds half of the first lost 4x bet, once a floor', () => {
    const pure = playHand(floorWith(LOSE_4X));
    let r = playHand(floorWith(LOSE_4X, ['insurance4x']));
    expect(r.lastSettlement!.refund).toBe(2 * UNIT);
    expect(r.session.bank).toBe(pure.session.bank + 2 * UNIT);
    expect(r.effects.insuranceUsed).toBe(true);
    r = playHand(r);
    expect(r.lastSettlement!.refund).toBe(0);
  });

  it('Hot Trips pays one tier higher on the Trips bet', () => {
    const pure = playHand(floorWith(TRIPS, [], true));
    const r = playHand(floorWith(TRIPS, ['hotTrips'], true));
    expect(r.lastSettlement!.trips.net).toBe(4 * UNIT);
    expect(r.session.bank).toBe(pure.session.bank + UNIT);
  });

  it('settles through core\'s settleModified', () => {
    const r = playHand(floorWith(LOSE_4X, [...MODIFIER_IDS], true));
    const h = r.session.hand!;
    const expected = settleModified(
      { ante: UNIT, trips: UNIT, play: 4, player: scoreOf(h, 'player'), dealer: scoreOf(h, 'dealer') },
      floorEffects([...MODIFIER_IDS]),
    ).settlement;
    expect(r.lastSettlement).toEqual(expected);
  });
});

describe('modifiers never change the cards a Climb floor deals', () => {
  const subsets: ModifierId[][] = Array.from({ length: 1 << MODIFIER_IDS.length }, (_, m) => MODIFIER_IDS.filter((_, i) => (m >> i) & 1));

  function dealt(bought: ModifierId[]): number[][] {
    let r = newRun({ seed: 20261201, comps: 99 });
    for (const id of bought) r = buy(r, id);
    r = { ...enterFloor(r), trips: true };
    const cards: number[][] = [];
    while (r.phase === 'floor') {
      r = playHand(r);
      const d = r.session.hand!.deal;
      cards.push([...d.player, ...d.dealer, ...d.board]);
    }
    return cards;
  }

  it('the same seed deals the identical card sequence with and without every modifier (all 32 subsets)', () => {
    expect(subsets).toHaveLength(32);
    const pure = dealt([]);
    expect(pure.length).toBeGreaterThan(0);
    for (const subset of subsets) {
      const run = dealt(subset);
      const n = Math.min(run.length, pure.length); // a floor can end early when the chips run out
      expect(run.slice(0, n), subset.join(',')).toEqual(pure.slice(0, n));
    }
  });
});

function clearFloor(r: ClimbRun): ClimbRun {
  const floor = floorOf(r);
  for (let i = 0; i < floor.hands; i++) r = playHand(r);
  return r;
}

describe('the floor ends', () => {
  it('after 12 hands at or above the quota: Tunica is cleared, with the bonus, and the shop opens for Atlantic City', () => {
    const r = clearFloor(floorWith(WIN_4X, ['dealerStumbles']));
    expect(r.session.bank).toBeGreaterThanOrEqual(TUNICA.quota);
    expect(r.phase).toBe('shop');
    expect(r.floor).toBe(1);
    expect(floorOf(r).name).toBe('ATLANTIC CITY');
    expect(r.floorsCleared).toBe(1);
    expect(r.lastFloorBank).toBe(r.session.bank);
    expect(r.comps).toBe(99 - PRICES.dealerStumbles + TUNICA.hands + CLEAR_BONUS);
    expect(r.bought).toEqual([]); // power-ups last one floor
    expect(r.effects).toEqual(NO_EFFECTS);
    expect(() => climbDeal(r)).toThrow();
    expect(nextRun(r, 1)).toBe(r); // the shop carries the run on
  });

  it('chips and comps carry into the next floor, which has more hands and a higher quota', () => {
    const after = clearFloor(floorWith(WIN_4X));
    const ac = enterFloor(after);
    expect(ac.phase).toBe('floor');
    expect(ac.session.bank).toBe(after.session.bank);
    expect(ac.comps).toBe(after.comps);
    expect(ac.handsPlayed).toBe(0);
    expect(floorOf(ac)).toMatchObject({ name: 'ATLANTIC CITY', hands: 14 });
  });

  it('clearing Monaco clears the run: four floors, then phase cleared', () => {
    let r = floorWith(WIN_4X);
    for (let f = 0; f < FLOORS.length; f++) {
      if (f > 0) r = enterFloor(r);
      r = clearFloor(r);
    }
    expect(r.phase).toBe('cleared');
    expect(r.floorsCleared).toBe(4);
    expect(r.floor).toBe(3);
    const meta = recordRun(EMPTY_META, r);
    expect(meta).toEqual({ bestFloor: 4, bestReached: 4, runs: 1, clears: 1, unlocks: ['atlanticCity', 'vegas', 'monaco'] });
  });

  it('failing the quota on floor 2 ends the run there', () => {
    let r = enterFloor(clearFloor(floorWith(WIN_4X)));
    r = { ...r, session: { ...r.session, deck: () => LOSE_4X } };
    while (r.phase === 'floor') r = playHand(r);
    expect(r.phase).toBe('failed');
    expect(r.floor).toBe(1);
    expect(r.floorsCleared).toBe(1);
    expect(recordRun(EMPTY_META, r)).toEqual({ bestFloor: 1, bestReached: 2, runs: 1, clears: 0, unlocks: ['atlanticCity'] });
  });

  it('below the quota at the end of the floor: the run is over', () => {
    let r = floorWith(LOSE_4X);
    while (r.phase === 'floor') r = playHand(r);
    expect(r.session.bank).toBeLessThan(TUNICA.quota);
    expect(r.phase).toBe('failed');
    expect(r.floorsCleared).toBe(0);
  });

  it('never deals a Trips bet the bank cannot cover with a 4x Play bet', () => {
    let r = floorWith(LOSE_4X, [], true);
    r = { ...r, session: { ...r.session, bank: FULL_HAND + 5 } };
    r = climbDeal(r);
    const h = r.session.hand!;
    expect(h.phase !== 'BET' && h.trips).toBe(0); // Trips sits this one out
    expect(r.session.bank).toBe(FULL_HAND + 5 - 2 * UNIT);
    r = climbDecide(r, 'bet4x').run;
    expect(r.session.bank).toBeGreaterThanOrEqual(0);
    expect(r.trips).toBe(true); // the toggle stays as the player set it
  });

  it('early, when the chips can no longer cover a full hand', () => {
    let r = floorWith(LOSE_4X);
    r = { ...r, session: { ...r.session, bank: 100 } };
    r = playHand(r); // -60 → 40 left
    expect(r.phase).toBe('failed');
    expect(r.handsPlayed).toBe(1);
  });
});

describe('the next run', () => {
  it('carries on a run that is in the shop', () => {
    const r = buy(newRun({ seed: 3 }), 'dealerStumbles');
    expect(nextRun(r, 3)).toBe(r);
  });

  it('starts fresh from the default seed when there is no run', () => {
    expect(nextRun(undefined, 3)).toEqual(newRun({ seed: 3 }));
  });

  it('after a finished run, deals a different shoe', () => {
    const done: ClimbRun = { ...newRun({ seed: 3 }), phase: 'failed' };
    const fresh = nextRun(done, 3);
    expect(fresh.phase).toBe('shop');
    expect(fresh.session.seed).not.toBe(3);
    expect(nextRun({ ...fresh, phase: 'cleared' }, 3).session.seed).not.toBe(fresh.session.seed);
  });
});

describe('meta-unlocks persist', () => {
  it('starts empty and survives junk in the store', () => {
    const store = new MemoryStore();
    expect(loadMeta(store)).toEqual(EMPTY_META);
    store.setItem(META_KEY, '{not json');
    expect(loadMeta(store)).toEqual(EMPTY_META);
    store.setItem(META_KEY, JSON.stringify({ bestFloor: 'x', runs: 2 }));
    expect(loadMeta(store)).toEqual({ ...EMPTY_META, runs: 2, bestReached: 1 });
  });

  it('keeps only known floors in the unlocks, once each', () => {
    const store = new MemoryStore();
    store.setItem(META_KEY, JSON.stringify({ unlocks: ['atlanticCity', 'bogus', 'atlanticCity', 7, 'vegas'] }));
    expect(loadMeta(store).unlocks).toEqual(['atlanticCity', 'vegas']);
  });

  it('records a run: best floor, furthest floor, runs, clears, unlocks; and saves them', () => {
    const r: ClimbRun = { ...clearFloor(floorWith(WIN_4X)), phase: 'failed' };
    const meta = recordRun(EMPTY_META, r);
    expect(meta).toEqual({ bestFloor: 1, bestReached: 2, runs: 1, clears: 0, unlocks: ['atlanticCity'] });
    const store = new MemoryStore();
    saveMeta(store, meta);
    expect(loadMeta(store)).toEqual(meta);
    // A later failed run keeps the bests and the unlock.
    expect(recordRun(meta, { phase: 'failed', floorsCleared: 0, floor: 0 })).toEqual({ ...meta, runs: 2 });
  });

  it('refuses to record a run that is still going', () => {
    expect(() => recordRun(EMPTY_META, newRun({ seed: 1 }))).toThrow();
  });

  it('a store that throws (private browsing) does not break the game', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(loadMeta(broken)).toEqual(EMPTY_META);
    expect(() => saveMeta(broken, EMPTY_META)).not.toThrow();
  });
});

describe('Peek', () => {
  it('a check before the flop shows the dealer\'s first card; a 4x bet spends nothing', () => {
    let r = floorWith(WIN_4X, ['peek']);
    r = playHand(r); // aces: 4x preflop, no flop decision
    expect(r.effects.peeksLeft).toBe(3);
    r = climbDeal({ ...r, session: { ...r.session, deck: () => WEAK } });
    expect(r.peek).toBeNull();
    r = climbDecide(r, 'check').run;
    expect(r.peek).toBe(parseCard('2s'));
    expect(r.effects.peeksLeft).toBe(2);
    expect(r.peek).toBe(r.session.hand!.deal.dealer[0]); // the card that was dealt, nothing new
  });

  it('three peeks a floor, then no more; the next deal clears the shown card', () => {
    let r = floorWith(WEAK, ['peek']);
    const peeks: (number | null)[] = [];
    for (let i = 0; i < 4; i++) {
      r = climbDeal(r);
      r = climbDecide(r, 'check').run;
      peeks.push(r.peek);
      while (r.session.hand!.phase !== 'SETTLE') {
        const d = decision(r.session);
        r = d ? climbDecide(r, d.advice.action as Choice).run : climbAdvance(r);
      }
    }
    expect(peeks).toEqual([parseCard('2s'), parseCard('2s'), parseCard('2s'), null]);
    expect(r.effects.peeksLeft).toBe(0);
    expect(climbDeal(r).peek).toBeNull();
  });

  it('a peek-aware fold is graded right even where the book says call', () => {
    let r = floorWith(WEAK, ['peek']);
    r = climbDeal(r);
    r = climbDecide(r, 'check').run; // preflop
    r = climbDecide(r, 'check').run; // flop
    const d = decision(r.session)!;
    expect(d.street).toBe('river');
    expect(riverAdvice(d.hole, d.board).action).toBe('bet1x');
    const ev = peekEvFor({ id: d.id, street: d.street, hole: d.hole, board: d.board }, r.peek)!;
    expect(ev).toEqual(riverEvPeek(d.hole, d.board, parseCard('2s')));
    expect(ev.action).toBe('fold');
    const { call } = climbDecide({ ...r, session: setEv(r.session, d.id, ev) }, 'fold');
    expect(call.verdict).toBe('right');
    expect(call.close).toBe(true);
  });

  it('peekEvFor answers only flop and river decisions with a shown card', () => {
    const hole = parseCards('Qh 4c');
    expect(peekEvFor({ id: 'x', street: 'preflop', hole, board: [] }, parseCard('2s'))).toBeNull();
    expect(peekEvFor({ id: 'x', street: 'river', hole, board: parseCards('Kd 8s 6c 2h 9d') }, null)).toBeNull();
    expect(peekEvFor({ id: 'x', street: 'flop', hole, board: parseCards('Kd 8s 6c') }, parseCard('2s'))!.action).toBeDefined();
  });
});

describe("Coach's Whisper", () => {
  it('covers the next five decisions, then stops', () => {
    let r = floorWith(WEAK, ['whisper']);
    r = climbDeal(r);
    const seen: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      if (!decision(r.session)) {
        while (r.session.hand!.phase !== 'SETTLE') r = climbAdvance(r);
        r = climbDeal(r);
      }
      seen.push(whispering(r));
      r = climbDecide(r, decision(r.session)!.advice.action as Choice).run;
    }
    expect(seen).toEqual([true, true, true, true, true, false, false]);
    expect(r.effects.whispersLeft).toBe(0);
  });

  it('a decision the scene did not whisper (no EV came back) spends nothing', () => {
    let r = climbDeal(floorWith(WEAK, ['whisper']));
    r = climbDecide(r, 'check', { whispered: false }).run;
    expect(r.effects.whispersLeft).toBe(5);
    r = climbDecide(r, 'check', { whispered: true }).run;
    expect(r.effects.whispersLeft).toBe(4);
  });

  it('is off without the buy, and between hands', () => {
    const r = climbDeal(floorWith(WEAK));
    expect(whispering(r)).toBe(false);
    expect(whispering(floorWith(WEAK, ['whisper']))).toBe(false); // no decision yet
  });
});

// ---------------------------------------------------------------- helpers

import { evaluate7, type HandState } from '@railbird/core';

function scoreOf(h: HandState, who: 'player' | 'dealer'): number {
  const hole = h.deal[who];
  return evaluate7(hole[0], hole[1], ...h.deal.board);
}
