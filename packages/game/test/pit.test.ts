import { describe, expect, it } from 'vitest';
import { deckWithout, evaluate7, parseCards, settle, shuffledDeck, type Card } from '@railbird/core';
import { decision, START_CHIPS, UNIT } from '../src/coach/session';
import {
  HISTORY,
  newPit,
  pitAdvance,
  pitDecide,
  seatTag,
  SEAT_START,
  seatCost,
  startPitHand,
  watch,
  WATCH_HANDS,
  type Pit,
} from '../src/pit/pit';

/** Player, dealer, board, then Frank, Nora and Trixie, then the rest. */
function deckOf(text: string): Card[] {
  const top = parseCards(text);
  return [...top, ...deckWithout(top)];
}

// Frank 4x (any ace), Nora checks then folds, Trixie 4x (pair) with Trips.
const HAND = deckOf('As Kd  Qc Jd  9h 4s 2c 7d 3h  Ac 8d  Tc 6d  5s 5h');

/** CONTINUE until the next decision or the end of the hand. */
function runOut(p: Pit): Pit {
  while (!decision(p.session) && p.session.hand && p.session.hand.phase !== 'SETTLE') p = pitAdvance(p);
  return p;
}

function play(p: Pit, choice: 'bet4x' | 'check' | 'bet2x' | 'bet1x' | 'fold'): Pit {
  return runOut(pitDecide(p, choice).pit);
}

describe('the Pit', () => {
  it('seats three regulars with 1,000 chips each beside the player', () => {
    const p = newPit({ seed: 7 });
    expect(p.seats.map((s) => s.id)).toEqual(['frank', 'nora', 'trixie']);
    expect(p.seats.every((s) => s.bank === SEAT_START && s.history.length === 1)).toBe(true);
    expect(p.session.bank).toBe(START_CHIPS);
  });

  it('deals each regular cards 9–14 of the same shuffled deck the player and dealer come from', () => {
    let p = newPit({ seed: 1234 });
    p = startPitHand(p, { trips: false });
    const deck = shuffledDeck(1234);
    expect(p.session.hand!.deal.player).toEqual(deck.slice(0, 2));
    expect(p.session.hand!.deal.dealer).toEqual(deck.slice(2, 4));
    expect(p.seats.map((s) => s.hole)).toEqual([deck.slice(9, 11), deck.slice(11, 13), deck.slice(13, 15)]);
    p = play(p, 'bet4x');
    p = startPitHand(p, { trips: false });
    expect(p.seats[0]!.hole).toEqual(shuffledDeck(1235).slice(9, 11));
  });

  it('every seat settles against the same dealer hand with the pure rules', () => {
    let p = startPitHand(newPit({ seed: 1, deck: () => HAND }), { trips: false });
    p = play(p, 'bet4x');
    const { deal } = p.session.hand!;
    const dealer = evaluate7(deal.dealer[0], deal.dealer[1], ...deal.board);
    for (const seat of p.seats) {
      const player = evaluate7(seat.hole![0], seat.hole![1], ...deal.board);
      const expected = settle({ ante: UNIT, trips: seat.play!.trips ? UNIT : 0, play: seat.play!.play, player, dealer });
      expect(seat.result).toEqual(expected);
      expect(seat.bank).toBe(SEAT_START + expected.net);
      expect(seat.history).toEqual([SEAT_START, SEAT_START + expected.net]);
    }
    expect(p.seats.map((s) => s.play!.play)).toEqual([4, 'fold', 4]);
    expect(p.seats[2]!.result!.trips.stake).toBe(UNIT);
  });

  it('tags show each regular\'s action as the hand gets to it, then the net', () => {
    let p = startPitHand(newPit({ seed: 1, deck: () => HAND }), { trips: false });
    expect(p.seats.map((s) => seatTag(s, p.session.hand!.phase))).toEqual(['', '', '']);
    p = pitDecide(p, 'check').pit;
    expect(p.session.hand!.phase).toBe('FLOP');
    expect(p.seats.map((s) => seatTag(s, 'FLOP'))).toEqual(['4X', 'CHECK', '4X']);
    expect(p.seats.map((s) => seatTag(s, 'RIVER'))).toEqual(['4X', 'CHECK', '4X']);
    expect(p.seats.map((s) => seatTag(s, 'SHOWDOWN'))).toEqual(['4X', 'FOLD', '4X']);
    p = runOut(pitDecide(runOut(pitDecide(p, 'check').pit), 'fold').pit);
    const nets = p.seats.map((s) => s.result!.net);
    expect(p.seats.map((s) => seatTag(s, 'SETTLE'))).toEqual(
      nets.map((n, i) => `${['4X', 'FOLD', '4X'][i]} ${n > 0 ? `+${n}` : n === 0 ? 'PUSH' : n}`),
    );
  });

  it('a regular who can no longer cover a full hand sits out, bank frozen, tagged OUT', () => {
    let p = newPit({ seed: 1, deck: () => HAND });
    p = { ...p, seats: p.seats.map((s, i) => (i === 0 ? { ...s, bank: seatCost('frank') - 1 } : s)) };
    p = startPitHand(p, { trips: false });
    expect(p.seats[0]!.hole).toBeNull();
    expect(p.seats[0]!.play).toBeNull();
    expect(seatTag(p.seats[0]!, 'FLOP')).toBe('OUT');
    p = play(p, 'bet4x');
    expect(p.seats[0]!.bank).toBe(seatCost('frank') - 1);
    expect(p.seats[0]!.result).toBeNull();
    expect(seatTag(p.seats[0]!, 'SETTLE')).toBe('OUT');
    expect(p.seats[1]!.result).not.toBeNull(); // the others play on
  });

  it('no regular\'s bank goes below zero, however long they play', () => {
    const p = watch(newPit({ seed: 42 }), 400);
    for (const s of p.seats) expect(s.bank).toBeGreaterThanOrEqual(0);
    expect(seatCost('trixie')).toBe(7 * UNIT); // Ante, Blind, 4x Play and Trips
    expect(seatCost('frank')).toBe(6 * UNIT);
  });

  it('keeps the last HISTORY banks for the sparkline', () => {
    let p = newPit({ seed: 99 });
    p = watch(p, HISTORY + 5);
    expect(p.seats.every((s) => s.history.length === HISTORY)).toBe(true);
    expect(p.seats.every((s) => s.history[HISTORY - 1] === s.bank)).toBe(true);
  });

  it('WATCH 25: Artie plays your seat by the book for 25 hands; your streak is untouched', () => {
    let p = newPit({ seed: 5 });
    p = startPitHand(p, { trips: false });
    p = play(p, decision(p.session)!.advice.action as 'bet4x' | 'check');
    if (decision(p.session)) p = play(p, decision(p.session)!.advice.action as 'bet2x' | 'check');
    if (decision(p.session)) p = play(p, decision(p.session)!.advice.action as 'bet1x' | 'fold');
    const before = p.session;
    const w = watch(p, WATCH_HANDS);
    expect(w.session.handNo).toBe(before.handNo + WATCH_HANDS);
    expect(w.session.hand!.phase).toBe('SETTLE');
    expect(w.session.streak).toBe(before.streak);
    expect(w.session.best).toBe(before.best);
    expect(w.watched).toEqual({ hands: WATCH_HANDS, you: w.session.bank - before.bank, seats: w.seats.map((s, i) => s.bank - p.seats[i]!.bank) });
    // The same hands as playing them one by one with the advice.
    let q = p;
    for (let i = 0; i < WATCH_HANDS; i++) {
      q = startPitHand(q, { trips: false });
      for (let d = decision(q.session); d; d = decision(q.session)) q = play(q, d.advice.action as 'check');
    }
    expect(q.session.bank).toBe(w.session.bank);
    expect(q.seats.map((s) => s.bank)).toEqual(w.seats.map((s) => s.bank));
  });

  it('can only watch between hands', () => {
    const p = startPitHand(newPit({ seed: 5 }), { trips: false });
    expect(() => watch(p, 3)).toThrow();
  });
});
