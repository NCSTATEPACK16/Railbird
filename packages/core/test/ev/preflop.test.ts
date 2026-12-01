import { describe, expect, it } from 'vitest';
import { PREFLOP_TABLE, parseCards, preflopEv } from '../../src/index';

describe('preflopEv (from preflop.json)', () => {
  it('bets 4x with aces and checks seven-deuce offsuit', () => {
    const aa = preflopEv(parseCards('Ah Ad'));
    expect(aa.action).toBe('bet4x');
    expect(aa.evByAction.bet4x).toBeGreaterThan(aa.evByAction.bet3x);
    const junk = preflopEv(parseCards('7c 2d'));
    expect(junk.action).toBe('check');
    expect(junk.mistakeCost.bet4x).toBeGreaterThan(0);
  });

  it('is the same for every holding in a class', () => {
    expect(preflopEv(parseCards('Ks Qs'))).toEqual(preflopEv(parseCards('Kd Qd')));
    expect(PREFLOP_TABLE).toHaveLength(169);
  });

  it('rejects bad input', () => {
    expect(() => preflopEv(parseCards('As As'))).toThrow();
  });
});
