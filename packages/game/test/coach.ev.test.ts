import { describe, expect, it } from 'vitest';
import { flopAdvice, parseCards, preflopAdvice, riverAdvice } from '@railbird/core';
import { answer, evFor } from '../src/coach/ev';
import { isCloseCall } from '../src/coach/session';

describe('exact EV for a decision', () => {
  it('preflop aces: 4x is best and not a close call', () => {
    const hole = parseCards('As Ad');
    const ev = evFor('preflop', hole, []);
    expect(ev.action).toBe('bet4x');
    expect(isCloseCall(preflopAdvice(hole), ev)).toBe(false);
  });

  it('flop and river give their own actions', () => {
    const hole = parseCards('7c 2d');
    const board = parseCards('9s Ks 4h Jd 5c');
    const flop = evFor('flop', hole, board);
    expect(Object.keys(flop.evByAction).sort()).toEqual(['bet2x', 'check']);
    expect(isCloseCall(flopAdvice(hole, board.slice(0, 3)), flop)).toBe((flop.mistakeCost.check ?? 0) > 1e-9);
    const river = evFor('river', hole, board);
    expect(Object.keys(river.evByAction).sort()).toEqual(['bet1x', 'fold']);
    expect(typeof isCloseCall(riverAdvice(hole, board), river)).toBe('boolean');
  });

  it('answers a bad request with null instead of throwing', () => {
    expect(answer({ id: 'x', street: 'flop', hole: parseCards('As Ad'), board: parseCards('As') }).ev).toBeNull();
  });
});
