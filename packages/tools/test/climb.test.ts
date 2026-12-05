import { describe, expect, it } from 'vitest';
import { basicEvGivenCard, deal9, peekGain, playBasic, playFloor, quotaFor, simulateRuns, whisperGain } from '../climb/lib';
import { deckWithout, FLOORS, flopAdvice, flopEv, mulberry32, parseCards } from '../solver/core';

describe('climb sim', () => {
  it('deal9 deals 9 distinct cards', () => {
    const c = deal9(mulberry32(1));
    expect(new Set(c).size).toBe(9);
    expect(c.every((x) => x >= 0 && x < 52)).toBe(true);
  });

  it('plays a floor until core says it is over, and only fails under the quota', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 200; i++) {
      const r = playFloor(rng, FLOORS[0]!, 500);
      expect(r.hands).toBeLessThanOrEqual(12);
      expect(r.status).toBe(r.bank >= 450 ? 'cleared' : 'failed');
      if (r.hands < 12) expect(r.bank).toBeLessThan(60);
    }
  });

  it('counts each floor reached and cleared, never more clears than reaches', () => {
    const s = simulateRuns(mulberry32(3), 300);
    expect(s.reached[0]).toBe(300);
    for (let f = 0; f < FLOORS.length; f++) {
      expect(s.cleared[f]!).toBeLessThanOrEqual(s.reached[f]!);
      if (f > 0) expect(s.reached[f]).toBe(s.cleared[f - 1]);
    }
  });

  it('quotaFor picks the quota closest to the target clear rate', () => {
    const banks = Array.from({ length: 100 }, (_, i) => (i + 1) * 10); // 10..1000
    expect(quotaFor(banks, 0.5)).toBe(510); // 50 of 100 banks are >= 510
    expect(quotaFor(banks, 0.9)).toBe(110);
  });

  it('the book plays 1 to 3 decisions a hand', () => {
    const rng = mulberry32(11);
    for (let i = 0; i < 100; i++) expect([1, 2, 3]).toContain(playBasic(deal9(rng)).decisions);
  });

  // Six flop solves with a peek, plus one per card the dealer could show: ~0.5 s here, slower on a busy CI runner.
  it('a peek is never worth less than nothing, and when the book bets 2x its EV averages to the blind one', { timeout: 60_000 }, () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 6; i++) {
      const c = deal9(rng);
      expect(peekGain(c.slice(0, 2), c.slice(4, 7), c[2]!)).toBeGreaterThanOrEqual(-1e-12);
    }
    const hole = parseCards('Qs 8d');
    const flop = parseCards('Qc 5h 2s');
    expect(flopAdvice(hole, flop).action).toBe('bet2x');
    const live = deckWithout([...hole, ...flop]);
    const mean = live.reduce((a, d) => a + basicEvGivenCard(hole, flop, d), 0) / live.length;
    expect(mean).toBeCloseTo(flopEv(hole, flop, new Map()).evByAction.bet2x, 10);
  });

  it("the Whisper's gain is zero preflop and never negative", () => {
    const c = parseCards('7h 2c 9s 9d Kd 8s 6c 2h 9c');
    expect(whisperGain('preflop', c.slice(0, 2), [])).toBe(0);
    expect(whisperGain('river', c.slice(0, 2), c.slice(4, 9))).toBeGreaterThanOrEqual(0);
  });
});
