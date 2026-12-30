import { describe, expect, it } from 'vitest';
import { parseCards } from '@railbird/core';
import { reviewSeat } from '../src/pit/seatCoach';
import { regular, seatPlay } from '../src/pit/regulars';
import type { Seat } from '../src/pit/pit';

describe('Ask Artie About Any Seat (seatCoach)', () => {
  const board = parseCards('9h 4s 2c 7d 3h');

  it('does not leak hidden hole cards before showdown', () => {
    const hole = parseCards('As 4d') as [number, number];
    const seat: Seat = {
      id: 'nora',
      bank: 1000,
      history: [1000],
      hole,
      play: seatPlay(regular('nora'), hole, board),
      result: null,
    };
    const r = reviewSeat(seat, board, 'PREFLOP');
    expect(r.line).toContain('NORA');
    expect(r.line).not.toContain('AS');
    expect(r.pose).toBe('advise');
  });

  it('catches when Nit Nora misses a 4x preflop bet with an Ace at showdown', () => {
    const hole = parseCards('As 4d') as [number, number];
    const seat: Seat = {
      id: 'nora',
      bank: 1000,
      history: [1000],
      hole,
      play: seatPlay(regular('nora'), hole, board),
      result: null,
    };
    const r = reviewSeat(seat, board, 'SETTLE');
    expect(r.line).toContain('NORA HAD AS 4D');
    expect(r.line).toContain('SHOULD BET 4X');
    expect(r.pose).toBe('wince');
  });

  it('nods when Frank plays Pocket Aces by the book', () => {
    const hole = parseCards('Ac Ad') as [number, number];
    const seat: Seat = {
      id: 'frank',
      bank: 1000,
      history: [1000],
      hole,
      play: seatPlay(regular('frank'), hole, board),
      result: null,
    };
    const r = reviewSeat(seat, board, 'SETTLE');
    expect(r.line).toContain('FRANK HAD AC AD');
    expect(r.line).toContain('BY THE BOOK');
    expect(r.pose).toBe('nod');
  });
});
