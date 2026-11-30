import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shuffledDeck } from '../src/rng';
import {
  createHand,
  legalEvents,
  legalMultiples,
  step,
  type HandEvent,
  type HandState,
} from '../src/handMachine';

const seed = fc.integer();
const choices = fc.array(fc.nat(), { minLength: 5, maxLength: 5 });

/** Walk a hand to SETTLE, picking among the legal events with `picks`. */
function walk(start: HandState, picks: readonly number[]): { end: HandState; steps: number } {
  let state = step(start, { type: 'PLACE_BETS', ante: 10, trips: 5 });
  let steps = 0;
  while (state.phase !== 'SETTLE' && steps < 10) {
    const pick = picks[steps % picks.length] ?? 0;
    const types = legalEvents(state);
    const type = types[pick % types.length];
    let event: HandEvent;
    if (type === 'PLAY') {
      const ms = legalMultiples(state);
      event = { type, multiple: ms[pick % ms.length] ?? 1 };
    } else {
      event = { type } as HandEvent;
    }
    state = step(state, event);
    steps++;
  }
  return { end: state, steps };
}

describe('hand machine properties', () => {
  it('the same seed always deals the same hand', () => {
    fc.assert(
      fc.property(seed, (s) => {
        const a = createHand({ seed: s });
        const b = createHand({ seed: s });
        expect(a.deal).toEqual(b.deal);
        const all = [...a.deal.player, ...a.deal.dealer, ...a.deal.board];
        expect(new Set(all).size).toBe(9);
      }),
    );
  });

  it('a legal walk reaches SETTLE within 4 decisions', () => {
    fc.assert(
      fc.property(seed, choices, (s, picks) => {
        const { end, steps } = walk(createHand({ seed: s }), picks);
        expect(end.phase).toBe('SETTLE');
        expect(steps).toBeLessThanOrEqual(4);
      }),
    );
  });

  it("Trips never depends on the dealer's cards", () => {
    fc.assert(
      fc.property(seed, choices, fc.integer({ min: 9, max: 50 }), (s, picks, swapAt) => {
        const deck = shuffledDeck(s);
        const swapped = deck.slice();
        // Replace both dealer cards (positions 2, 3) with two undealt cards.
        [swapped[2], swapped[swapAt]] = [deck[swapAt] as number, deck[2] as number];
        [swapped[3], swapped[swapAt + 1]] = [deck[swapAt + 1] as number, deck[3] as number];
        const a = walk(createHand({ deck }), picks).end;
        const b = walk(createHand({ deck: swapped }), picks).end;
        if (a.phase !== 'SETTLE' || b.phase !== 'SETTLE') throw new Error('not settled');
        expect(b.deal.dealer).not.toEqual(a.deal.dealer);
        expect(b.settlement.trips).toEqual(a.settlement.trips);
      }),
    );
  });
});
