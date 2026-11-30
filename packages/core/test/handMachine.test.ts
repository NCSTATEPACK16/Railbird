import { describe, expect, it } from 'vitest';
import { parseCards, type Card } from '../src/cards';
import { evaluateHand } from '../src/evaluator';
import {
  IllegalEventError,
  createHand,
  dealerRevealed,
  legalEvents,
  legalMultiples,
  step,
  visibleBoard,
  type HandEvent,
  type HandState,
  type SettleState,
} from '../src/handMachine';
import { settle } from '../src/rules';

// Deck order: player 0-1, dealer 2-3, board 4-8, then the rest.
// Player AA, dealer KK, board 7 2 9 J 4 (rainbow-ish): player wins with aces.
const RIGGED = parseCards('Ah Ad Kc Ks 7d 2c 9h Js 4d 3s 5h');

const bets: HandEvent = { type: 'PLACE_BETS', ante: 10, trips: 5 };
const C: HandEvent = { type: 'CONTINUE' };
const CHECK: HandEvent = { type: 'CHECK' };
const FOLD: HandEvent = { type: 'FOLD' };
const play = (multiple: 1 | 2 | 3 | 4): HandEvent => ({ type: 'PLAY', multiple });

const run = (state: HandState, events: HandEvent[]) => events.reduce(step, state);
const fresh = () => createHand({ deck: RIGGED });

function asSettled(state: HandState): SettleState {
  if (state.phase !== 'SETTLE') throw new Error(`expected SETTLE, got ${state.phase}`);
  return state;
}
const settled = (state: HandState) => asSettled(state).settlement;

describe('createHand', () => {
  it('deals player, dealer and board from the deck in order', () => {
    const h = fresh();
    expect(h.phase).toBe('BET');
    expect(h.deal.player).toEqual(parseCards('Ah Ad'));
    expect(h.deal.dealer).toEqual(parseCards('Kc Ks'));
    expect(h.deal.board).toEqual(parseCards('7d 2c 9h Js 4d'));
    expect(h.seed).toBeNull();
  });

  it('deals from a seed', () => {
    const h = createHand({ seed: 123 });
    expect(h.seed).toBe(123);
    const all = [...h.deal.player, ...h.deal.dealer, ...h.deal.board];
    expect(new Set(all).size).toBe(9);
  });

  it('stores the seed in its canonical uint32 form and rejects non-integers', () => {
    expect(createHand({ seed: -1 }).seed).toBe(0xffffffff);
    expect(createHand({ seed: -1 }).deal).toEqual(createHand({ seed: 0xffffffff }).deal);
    expect(() => createHand({ seed: 1.5 })).toThrow(RangeError);
    expect(() => createHand({ seed: Number.NaN })).toThrow(RangeError);
  });

  it.each([
    ['8 cards', RIGGED.slice(0, 8)],
    ['a duplicate', [...RIGGED.slice(0, 8), RIGGED[0] as Card]],
    ['card 52', [...RIGGED.slice(0, 8), 52]],
  ])('rejects a deck with %s', (_, deck) => {
    expect(() => createHand({ deck })).toThrow();
  });
});

describe('hand lines', () => {
  it('4x preflop runs out to SETTLE', () => {
    const end = asSettled(run(fresh(), [bets, play(4), C, C, C]));
    const r = end.settlement;
    expect(end.play).toBe(4);
    const player = evaluateHand([...end.deal.player, ...end.deal.board]);
    const dealer = evaluateHand([...end.deal.dealer, ...end.deal.board]);
    expect(r).toEqual(settle({ ante: 10, trips: 5, play: 4, player, dealer }));
    expect(r.outcome).toBe('win');
    expect(r.play.stake).toBe(40);
  });

  it('3x preflop', () => {
    expect(settled(run(fresh(), [bets, play(3), C, C, C])).play.stake).toBe(30);
  });

  it('check then 2x on the flop', () => {
    const end = asSettled(run(fresh(), [bets, CHECK, play(2), C, C]));
    expect(end.play).toBe(2);
    expect(settled(end).play.stake).toBe(20);
  });

  it('check, check, then 1x on the river', () => {
    expect(settled(run(fresh(), [bets, CHECK, CHECK, play(1), C])).play.stake).toBe(10);
  });

  it('check, check, fold: loses Ante and Blind, Trips still resolves', () => {
    const r = settled(run(fresh(), [bets, CHECK, CHECK, FOLD, C]));
    expect(r.outcome).toBe('fold');
    expect(r.ante.net).toBe(-10);
    expect(r.blind.net).toBe(-10);
    expect(r.trips).toEqual({ stake: 5, outcome: 'lose', net: -5 });
  });

  it('uses custom pay tables', () => {
    const tables = { blind: {}, trips: {} };
    const r = settled(run(createHand({ deck: RIGGED, tables }), [bets, play(4), C, C, C]));
    expect(r.blind.outcome).toBe('push');
  });
});

describe('visibility', () => {
  it('shows 0, 3 then 5 board cards and reveals the dealer at showdown', () => {
    const states: HandState[] = [fresh()];
    for (const e of [bets, CHECK, CHECK, play(1), C]) states.push(step(states.at(-1) as HandState, e));
    expect(states.map((s) => s.phase)).toEqual(['BET', 'PREFLOP', 'FLOP', 'RIVER', 'SHOWDOWN', 'SETTLE']);
    expect(states.map((s) => visibleBoard(s).length)).toEqual([0, 0, 3, 5, 5, 5]);
    expect(states.map(dealerRevealed)).toEqual([false, false, false, false, true, true]);
    expect(visibleBoard(states[2] as HandState)).toEqual(parseCards('7d 2c 9h'));
  });
});

describe('legal events', () => {
  it('lists events and multiples per phase', () => {
    const bet = fresh();
    const pre = step(bet, bets);
    const flopNoPlay = step(pre, CHECK);
    const flopPlayed = step(pre, play(4));
    const riverNoPlay = step(flopNoPlay, CHECK);
    const riverPlayed = step(flopNoPlay, play(2));
    const showdown = step(riverNoPlay, FOLD);
    const end = step(showdown, C);

    expect(legalEvents(bet)).toEqual(['PLACE_BETS']);
    expect(legalEvents(pre)).toEqual(['CHECK', 'PLAY']);
    expect(legalMultiples(pre)).toEqual([4, 3]);
    expect(legalEvents(flopNoPlay)).toEqual(['CHECK', 'PLAY']);
    expect(legalMultiples(flopNoPlay)).toEqual([2]);
    expect(legalEvents(flopPlayed)).toEqual(['CONTINUE']);
    expect(legalMultiples(flopPlayed)).toEqual([]);
    expect(legalEvents(riverNoPlay)).toEqual(['PLAY', 'FOLD']);
    expect(legalMultiples(riverNoPlay)).toEqual([1]);
    expect(legalEvents(riverPlayed)).toEqual(['CONTINUE']);
    expect(legalEvents(showdown)).toEqual(['CONTINUE']);
    expect(legalEvents(end)).toEqual([]);
    expect(legalMultiples(bet)).toEqual([]);
  });
});

describe('illegal events throw', () => {
  const pre = () => step(fresh(), bets);
  it.each<[string, () => HandState, HandEvent]>([
    ['bet before PLACE_BETS', fresh, CHECK],
    ['PLAY 2 preflop', pre, play(2)],
    ['PLAY 1 preflop', pre, play(1)],
    ['FOLD preflop', pre, FOLD],
    ['CONTINUE preflop', pre, C],
    ['PLACE_BETS twice', pre, bets],
    ['FOLD on the flop', () => step(pre(), CHECK), FOLD],
    ['PLAY 4 on the flop', () => step(pre(), CHECK), play(4)],
    ['PLAY after 4x', () => step(pre(), play(4)), play(2)],
    ['CHECK after 4x', () => step(pre(), play(4)), CHECK],
    ['CHECK on the river', () => run(pre(), [CHECK, CHECK]), CHECK],
    ['PLAY 2 on the river', () => run(pre(), [CHECK, CHECK]), play(2)],
    ['FOLD at showdown', () => run(pre(), [play(4), C, C]), FOLD],
    ['anything after SETTLE', () => run(pre(), [play(4), C, C, C]), C],
  ])('%s', (_, make, event) => {
    const state = make();
    const err = (() => {
      try {
        step(state, event);
      } catch (e) {
        return e;
      }
      return undefined;
    })();
    expect(err).toBeInstanceOf(IllegalEventError);
    expect((err as IllegalEventError).phase).toBe(state.phase);
    expect((err as IllegalEventError).event).toEqual(event);
  });

  it('rejects invalid stakes', () => {
    expect(() => step(fresh(), { type: 'PLACE_BETS', ante: 0, trips: 0 })).toThrow(RangeError);
    expect(() => step(fresh(), { type: 'PLACE_BETS', ante: 5, trips: -1 })).toThrow(RangeError);
  });
});

describe('purity of step', () => {
  it('does not mutate the input state', () => {
    const pre = step(fresh(), bets);
    const snapshot = JSON.parse(JSON.stringify(pre)) as unknown;
    step(pre, play(4));
    expect(pre).toEqual(snapshot);
  });
});
