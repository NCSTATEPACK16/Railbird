import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_SCORE } from '../src/evaluator';
import { settle, type PlayDecision } from '../src/rules';

const score = fc.integer({ min: 1, max: MAX_SCORE });
const ante = fc.integer({ min: 1, max: 1000 });
const trips = fc.integer({ min: 0, max: 1000 });
const play = fc.constantFrom<PlayDecision>(1, 2, 3, 4, 'fold');
const multiple = fc.constantFrom<PlayDecision>(1, 2, 3, 4);

describe('settle properties', () => {
  it('a fold never pays Ante, Blind or Play', () => {
    fc.assert(
      fc.property(ante, trips, score, score, (a, t, p, d) => {
        const r = settle({ ante: a, trips: t, play: 'fold', player: p, dealer: d });
        expect(r.ante.net).toBeLessThanOrEqual(0);
        expect(r.blind.net).toBeLessThanOrEqual(0);
        expect(r.play.net).toBe(0);
        expect(r.play.stake).toBe(0);
      }),
    );
  });

  it('the Trips result never depends on the dealer', () => {
    fc.assert(
      fc.property(ante, trips, play, score, score, score, (a, t, pl, p, d1, d2) => {
        const r1 = settle({ ante: a, trips: t, play: pl, player: p, dealer: d1 });
        const r2 = settle({ ante: a, trips: t, play: pl, player: p, dealer: d2 });
        expect(r1.trips).toEqual(r2.trips);
      }),
    );
  });

  it('a tie always pushes Ante, Blind and Play', () => {
    fc.assert(
      fc.property(ante, trips, multiple, score, (a, t, m, both) => {
        const r = settle({ ante: a, trips: t, play: m, player: both, dealer: both });
        expect(r.outcome).toBe('tie');
        for (const b of [r.ante, r.blind, r.play]) {
          expect(b.outcome).toBe('push');
          expect(b.net).toBe(0);
        }
      }),
    );
  });

  it('net is the sum of the four bets', () => {
    fc.assert(
      fc.property(ante, trips, play, score, score, (a, t, pl, p, d) => {
        const r = settle({ ante: a, trips: t, play: pl, player: p, dealer: d });
        expect(r.net).toBe(r.ante.net + r.blind.net + r.play.net + r.trips.net);
        expect(r.blind.stake).toBe(r.ante.stake);
      }),
    );
  });
});
