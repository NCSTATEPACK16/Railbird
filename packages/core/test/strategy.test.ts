import { describe, expect, it } from 'vitest';
import { FULL_DECK, deckWithout, parseCards, rankOf, suitOf } from '../src/cards';
import { HandCategory, evaluateHand } from '../src/evaluator';
import { shuffledDeck } from '../src/rng';
import { flopEv } from '../src/ev/flop';
import {
  RIVER_OUTS_LIMIT,
  RULES,
  flopAdvice,
  preflopAdvice,
  preflopClass,
  riverAdvice,
  riverFeatures,
  riverRule,
  type RiverFeatures,
  type RuleId,
} from '../src/strategy';

const pf = (h: string) => preflopAdvice(parseCards(h)).ruleId;
const fl = (h: string, f: string) => flopAdvice(parseCards(h), parseCards(f)).ruleId;

describe('preflopAdvice', () => {
  it.each<[string, RuleId]>([
    ['3c 3d', 'PF_PAIR'],
    ['Ac Ad', 'PF_PAIR'],
    ['2c 2d', 'PF_CHECK'],
    ['As 2d', 'PF_ACE'],
    ['Ks 2s', 'PF_KING'],
    ['Kc 4d', 'PF_CHECK'],
    ['Kc 5d', 'PF_KING'],
    ['Qs 6s', 'PF_QUEEN'],
    ['Qs 5s', 'PF_CHECK'],
    ['Qc 8d', 'PF_QUEEN'],
    ['Qc 7d', 'PF_CHECK'],
    ['Js 8s', 'PF_JACK'],
    ['Js 7s', 'PF_CHECK'],
    ['Jc Td', 'PF_JACK'],
    ['Td Jc', 'PF_JACK'],
    ['Jc 9d', 'PF_CHECK'],
    ['Ts 9s', 'PF_CHECK'],
  ])('%s → %s', (hand, rule) => {
    expect(pf(hand)).toBe(rule);
  });

  it('bets 4x on exactly the brief’s classes and never recommends 3x', () => {
    const bet = new Set<string>();
    for (let i = 0; i < 52; i++) {
      for (let j = i + 1; j < 52; j++) {
        const a = preflopAdvice([FULL_DECK[i]!, FULL_DECK[j]!]);
        expect(a.action === 'bet4x' || a.action === 'check').toBe(true);
        if (a.action === 'bet4x') bet.add(preflopClass([i, j]));
      }
    }
    // Pairs 33+ (12) + A-x (12 suited + 12 offsuit) + K: 11s + 8o (K5o..KQo)
    // + Q: 6s (Q6s..QJs) + 4o (Q8o..QJo) + J: 3s (J8s..JTs) + 1o (JTo).
    expect(bet.size).toBe(12 + 24 + 19 + 10 + 4);
  });
});

describe('preflopClass', () => {
  it('names pairs, suited and offsuit hands high rank first', () => {
    expect(preflopClass(parseCards('Ah As'))).toBe('AA');
    expect(preflopClass(parseCards('Ks As'))).toBe('AKs');
    expect(preflopClass(parseCards('9d Tc'))).toBe('T9o');
  });

  it('has 169 classes', () => {
    const all = new Set<string>();
    for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) all.add(preflopClass([i, j]));
    expect(all.size).toBe(169);
  });
});

describe('flopAdvice', () => {
  it.each<[string, string, RuleId]>([
    ['2c 2d', '2h 9s Kd', 'FL_TWO_PAIR'],
    ['2c 2d', '5h 9s Kd', 'FL_CHECK'],
    ['2c 2d', '9h 9s Kd', 'FL_UNDERPAIR'],
    ['2c 2d', '3h 3s 4d', 'FL_UNDERPAIR'],
    ['3c 3d', 'Th Ts Jd', 'FL_UNDERPAIR'],
    ['4c 4d', 'Th Ts Jd', 'FL_UNDERPAIR'],
    ['4c 4d', '5h 5s 6d', 'FL_UNDERPAIR'],
    ['5c 5d', 'Th Ts Jd', 'FL_TWO_PAIR'], // 55 and up still bet
    ['3c 3d', '2h 2s 9d', 'FL_TWO_PAIR'], // the board pair is below the pocket pair
    ['4c 4d', '9h 9s 2d', 'FL_TWO_PAIR'], // a flop card is below the pocket pair
    ['4c 4d', '9h 9s 4s', 'FL_TWO_PAIR'], // full house
    ['2c 2d', '9h 9s 2s', 'FL_TWO_PAIR'], // full house
    ['3c 3d', '5h 9s Kd', 'FL_HIDDEN_PAIR'],
    ['Ac 7d', '7h 9s Kd', 'FL_HIDDEN_PAIR'],
    ['2c 7d', '2h 9s Kd', 'FL_HIDDEN_PAIR'],
    ['Ac 4d', '9h 9s Kd', 'FL_CHECK'],
    ['Ah Qd', '9h 9s 9d', 'FL_CHECK'],
    ['Ah 9c', '9h 9s 9d', 'FL_TWO_PAIR'],
    ['As 3s', 'Ks 8s 2d', 'FL_FLUSH_DRAW'],
    ['9s 3s', 'Ks 8s 2s', 'FL_TWO_PAIR'],
    ['9s 3s', 'Ks 8s 2d', 'FL_CHECK'],
    ['Ts 3c', 'Ks 8s 2s', 'FL_FLUSH_DRAW'],
    ['9s 3c', 'Ks 8s 2s', 'FL_CHECK'],
    ['Ac 9c', '9h Ad 2s', 'FL_TWO_PAIR'],
    ['5c 4d', '6h 7s 8d', 'FL_TWO_PAIR'],
  ])('%s on %s → %s', (hole, flop, rule) => {
    expect(fl(hole, flop)).toBe(rule);
  });
});

/** Outs by brute force with the validating evaluator. */
function bruteOuts(hole: number[], board: number[]): number {
  const player = evaluateHand([...hole, ...board]);
  return deckWithout([...hole, ...board]).filter((c) => evaluateHand([...board, c]) > player).length;
}

describe('riverFeatures', () => {
  it('describes a board pair with no help', () => {
    const hole = parseCards('Ac 4d');
    const board = parseCards('2h 2s 5d 9c Qh');
    const f = riverFeatures(hole, board);
    expect(f).toEqual({ hidden: false, dealerOuts: bruteOuts(hole, board) });
    // 5s, 9s, Qs (3 each) and the last two 2s beat A-4 here; a K or A does not.
    expect(f.dealerOuts).toBe(11);
  });

  it('counts outs by brute force on random deals', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const d = shuffledDeck(seed);
      expect(riverFeatures(d.slice(0, 2), d.slice(2, 7)).dealerOuts).toBe(bruteOuts(d.slice(0, 2), d.slice(2, 7)));
    }
  });
});

describe('holeCardPlays (river "hidden")', () => {
  const hidden = (h: string, b: string) => riverFeatures(parseCards(h), parseCards(b)).hidden;

  it('counts a pair or better that a hole card makes', () => {
    expect(hidden('3c 3d', '2h 7s 9d Jc Kh')).toBe(true); // pocket pair
    expect(hidden('9c 4d', '2h 7s 9d Jc Kh')).toBe(true); // pairs the board
    expect(hidden('Ac 4d', '2h 2s 5d 9c Ah')).toBe(true); // two pair over a board pair
    expect(hidden('Qc 3d', 'Ks Kh 7d 7s Qh')).toBe(true); // KKQQ beats the board's KK77
    expect(hidden('Qc Qd', 'Ks Kh 7d 7s 2h')).toBe(true); // pocket QQ over the board's 77
    expect(hidden('Ac Ad', 'Ks Kh Kd 7s 7h')).toBe(true); // KKKAA beats the board's KKK77
    expect(hidden('Kc 2d', '7s 7h 7d Ks Kh')).toBe(true); // KKK77 beats the board's 777KK
  });

  it('counts a higher straight or flush that a hole card makes', () => {
    expect(hidden('Tc 3d', '5s 6h 7d 8s 9h')).toBe(true);
    expect(hidden('6h 2d', 'Ah Kh 7h 5h 4h')).toBe(true); // A-K-7-6-5 beats the board's A-K-7-5-4
    expect(hidden('3h 2d', 'Ah Kh 7h 5h 4h')).toBe(false); // the 3h is below the board flush
    expect(hidden('Th 2d', 'Ah Kh Qh Jh 9h')).toBe(true); // royal flush
  });

  it('does not count a counterfeited hole card', () => {
    expect(hidden('2c 3d', 'Ks Kh 7d 7s 2h')).toBe(false); // 22 loses to the board's two pair
    expect(hidden('5c 5d', 'Ks Kh 7d 7s 2h')).toBe(false); // pocket 55 only adds a kicker
    expect(hidden('7c 2d', 'Ks Kh Kd 7s 7h')).toBe(false); // the board's full house plays
    expect(hidden('2c 3d', 'Ks Kh Kd Kc 9h')).toBe(false); // a kicker to board quads
    expect(hidden('4c 3d', '5s 6h 7d 8s 9h')).toBe(false); // the board straight plays
    expect(hidden('2h 2d', 'Ah Kh Qh Jh 9h')).toBe(false); // the board flush plays
    expect(hidden('Ac 4d', '2h 2s 5d 9c Qh')).toBe(false); // the pair is only on the board
  });
});

describe('riverRule', () => {
  const base: RiverFeatures = { hidden: false, dealerOuts: 30 };

  it('bets a hidden pair or better', () => {
    expect(riverRule({ ...base, hidden: true })).toBe('RV_HIDDEN_PAIR');
  });

  it('bets with fewer than 21 dealer outs and folds at 21', () => {
    expect(RIVER_OUTS_LIMIT).toBe(21);
    expect(riverRule({ ...base, dealerOuts: 20 })).toBe('RV_21_OUTS');
    expect(riverRule({ ...base, dealerOuts: 21 })).toBe('RV_FOLD');
  });

  it('riverAdvice wires features to the rule', () => {
    expect(riverAdvice(parseCards('3c 3d'), parseCards('2h 7s 9d Jc Kh')).ruleId).toBe('RV_HIDDEN_PAIR');
    expect(riverAdvice(parseCards('Ac 4d'), parseCards('2h 2s 5d 9c Qh')).ruleId).toBe('RV_21_OUTS');
    expect(riverAdvice(parseCards('3c 2d'), parseCards('Ah Kd 9s 7c 5h')).action).toBe('fold');
    // Counterfeited: the exact EV folds this (costs 0.97 Antes to bet).
    expect(riverAdvice(parseCards('2c 3d'), parseCards('Ks Kh 7d 7s 2h')).action).toBe('fold');
  });
});

describe('FL_UNDERPAIR follows the exact flop EV at its boundary', () => {
  // Golden cases from the solver: check where the rule checks, bet 2x just outside it.
  it.each<[string, string, 'check' | 'bet2x']>([
    ['2c 2d', '3h 3s 4d', 'check'],
    ['2c 2d', 'Kh Ks Ad', 'check'],
    ['3c 3d', 'Th Ts Jd', 'check'],
    ['4c 4d', 'Th Ts Jd', 'check'],
    ['5c 5d', 'Th Ts Jd', 'bet2x'],
    ['3c 3d', '2h 2s 9d', 'bet2x'],
    ['4c 4d', '9h 9s 2d', 'bet2x'],
  ])('%s on %s: exact EV says %s, and so does the rule', (hole, flop, best) => {
    const ev = flopEv(parseCards(hole), parseCards(flop), new Map());
    expect(ev.action).toBe(best);
    expect(flopAdvice(parseCards(hole), parseCards(flop)).action).toBe(best);
  });
});

describe('RULES', () => {
  it('has short hint text about this game only', () => {
    for (const [id, rule] of Object.entries(RULES)) {
      expect(rule.hint.length, id).toBeGreaterThan(0);
      expect(rule.hint.length, id).toBeLessThanOrEqual(80);
      expect(rule.hint, id).not.toMatch(/casino|money|cash|\$|real|dollar|wager/i);
      expect(id.startsWith({ preflop: 'PF_', flop: 'FL_', river: 'RV_' }[rule.street])).toBe(true);
    }
  });

  it('advice carries its rule’s action and hint', () => {
    const a = preflopAdvice(parseCards('Ah 2c'));
    expect(a).toEqual({ ruleId: 'PF_ACE', action: RULES.PF_ACE.action, hint: RULES.PF_ACE.hint });
  });

  it('rejects bad input', () => {
    expect(() => preflopAdvice(parseCards('As As'))).toThrow();
    expect(() => flopAdvice(parseCards('As Kd'), parseCards('2h 3h'))).toThrow();
    expect(() => riverAdvice(parseCards('As Kd'), parseCards('As 3h 4h 5h 6h'))).toThrow();
  });
});

// Keep helpers referenced for the suit/rank sanity of the test fixtures.
it('fixtures use the s/h/d/c encoding', () => {
  expect(suitOf(parseCards('2h')[0]!)).toBe(1);
  expect(rankOf(parseCards('Ah')[0]!)).toBe(12);
});
