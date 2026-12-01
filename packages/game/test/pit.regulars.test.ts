import { describe, expect, it } from 'vitest';
import { parseCards } from '@railbird/core';
import { REGULARS, regular, seatPlay, type RegularId } from '../src/pit/regulars';
import { allPitLines } from '../src/pit/pitLines';

const c = parseCards;
const pf = (id: RegularId, hole: string) => regular(id).preflop(c(hole));
const fl = (id: RegularId, hole: string, flop: string) => regular(id).flop(c(hole), c(flop));
const rv = (id: RegularId, hole: string, board: string) => regular(id).river(c(hole), c(board));

describe('the regulars', () => {
  it('are Frank, Nora and Trixie, in seat order, each with a one-line style', () => {
    expect(REGULARS.map((r) => r.id)).toEqual(['frank', 'nora', 'trixie']);
    expect(REGULARS.map((r) => r.title)).toEqual(['4X FRANK', 'NIT NORA', 'TRIPS TRIXIE']);
    for (const r of REGULARS) expect(r.style.length).toBeGreaterThan(10);
    expect(REGULARS.map((r) => r.trips)).toEqual([false, false, true]);
  });

  it('every pit line is free of casino brands and real-money talk', () => {
    for (const line of allPitLines()) {
      expect(line).not.toMatch(/real money|cash|casino|win big|\$/i);
    }
  });
});

describe('4X Frank: 4x a wide range, never folds', () => {
  it.each([
    ['2c 2d', true],
    ['Jc 3d', true],
    ['Kh 2c', true],
    ['7s 2s', true],
    ['Th 9c', false],
    ['8c 3d', false],
  ])('preflop %s → 4x %s', (hole, bet) => expect(pf('frank', hole)).toBe(bet));

  it('flop: 2x with a pair using his card or any four-flush; otherwise check', () => {
    expect(fl('frank', 'Tc 9d', '9h 4s 2c')).toBe(true);
    expect(fl('frank', 'Tc 9c', 'Ac 4c 2h')).toBe(true);
    expect(fl('frank', 'Tc 9d', '4h 4s 2c')).toBe(false); // the pair is on the board
    expect(fl('frank', 'Tc 8d', 'Ah 4s 2c')).toBe(false);
  });

  it('river: always plays', () => {
    expect(rv('frank', 'Tc 8d', 'Ah 4s 2c Kd 3h')).toBe(true);
  });
});

describe('Nit Nora: premium hands only', () => {
  it.each([
    ['9c 9d', true],
    ['8c 8d', false],
    ['Ah Kc', true],
    ['Ah Qc', true],
    ['Ah Jh', true],
    ['Ah Jc', false],
    ['Kh Qh', true],
    ['Kh Qc', false],
    ['Ah 2h', false],
  ])('preflop %s → 4x %s', (hole, bet) => expect(pf('nora', hole)).toBe(bet));

  it('flop: 2x only with two pair or better using her cards', () => {
    expect(fl('nora', 'Kc 9d', 'Kh 9s 2c')).toBe(true);
    expect(fl('nora', 'Kc 9d', 'Kh 5s 2c')).toBe(false);
    expect(fl('nora', 'Ac 3d', '7h 7s 7c')).toBe(false); // trips on the board are not hers
    expect(fl('nora', 'Ac 7d', '7h 7s 2c')).toBe(true);
  });

  it('river: 1x only with a pair or better using her card; otherwise fold', () => {
    expect(rv('nora', 'Kc 3d', 'Kh 9s 2c 5d 8h')).toBe(true);
    expect(rv('nora', 'Ac 3d', '9h 9s 2c 5d 8h')).toBe(false); // only the board's pair
    expect(rv('nora', 'Ac Kd', 'Qh 9s 2c 5d 8h')).toBe(false); // ace high, few dealer outs: folds anyway
  });
});

describe('Trips Trixie: max Trips, loose', () => {
  it.each([
    ['2c 2d', true],
    ['Ac 3d', true],
    ['7s 2s', true],
    ['Kc Qd', false],
  ])('preflop %s → 4x %s', (hole, bet) => expect(pf('trixie', hole)).toBe(bet));

  it('flop: 2x with any pair, even on the board, or a four-flush', () => {
    expect(fl('trixie', 'Tc 8d', '4h 4s 2c')).toBe(true);
    expect(fl('trixie', 'Tc 8c', 'Ac 4c 2h')).toBe(true);
    expect(fl('trixie', 'Tc 8d', 'Ah 4s 2c')).toBe(false);
  });

  it('river: 1x with any pair or ace high; otherwise fold', () => {
    expect(rv('trixie', 'Tc 8d', '4h 4s 2c Kd 3h')).toBe(true);
    expect(rv('trixie', 'Ac 8d', 'Qh 4s 2c Kd 3h')).toBe(true);
    expect(rv('trixie', 'Tc 8d', 'Qh 4s 2c Kd 3h')).toBe(false);
  });
});

describe('seatPlay: a whole hand for one regular', () => {
  const board = c('9h 4s 2c Kd 3h');

  it('a preflop 4x ends the decisions', () => {
    expect(seatPlay(regular('frank'), c('Ac 7d'), board)).toEqual({
      preflop: 'bet4x', flop: null, river: null, play: 4, trips: false,
    });
  });

  it('checks to the flop, then bets 2x', () => {
    expect(seatPlay(regular('frank'), c('Tc 9d'), board)).toEqual({
      preflop: 'check', flop: 'bet2x', river: null, play: 2, trips: false,
    });
  });

  it('checks twice, then plays 1x or folds on the river', () => {
    expect(seatPlay(regular('nora'), c('Tc 8d'), board)).toEqual({
      preflop: 'check', flop: 'check', river: 'fold', play: 'fold', trips: false,
    });
    expect(seatPlay(regular('trixie'), c('Tc 8d'), c('9h 4s 2c 4d 3h'))).toEqual({
      preflop: 'check', flop: 'check', river: 'bet1x', play: 1, trips: true,
    });
  });

  it('is a pure function of the cards', () => {
    const a = seatPlay(regular('trixie'), c('Tc 8d'), board);
    expect(seatPlay(regular('trixie'), c('Tc 8d'), board)).toEqual(a);
  });
});
