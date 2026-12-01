import { describe, expect, it } from 'vitest';
import { deckWithout, evResult, parseCards, type Card } from '@railbird/core';
import {
  advance,
  ask,
  decide,
  decision,
  newSession,
  setEv,
  startHand,
  START_CHIPS,
  UNIT,
  type Session,
} from '../src/coach/session';

/** A deck that deals these player, dealer and board cards, then the rest in order. */
function deckOf(player: string, dealer: string, board: string): Card[] {
  const top = parseCards(`${player} ${dealer} ${board}`);
  return [...top, ...deckWithout(top)];
}

function sessionWith(decks: Card[][], chips = START_CHIPS): Session {
  return newSession({ seed: 1, chips, deck: (n) => decks[(n - 1) % decks.length]! });
}

/** CONTINUE until the next decision or the end of the hand. */
function runOut(s: Session): Session {
  while (!decision(s) && s.hand && s.hand.phase !== 'SETTLE') s = advance(s);
  return s;
}

const ACES = deckOf('As Ad', 'Kc Qd', '2h 7s 9c Jd 3s');
const SEVEN_DEUCE = deckOf('7c 2d', 'Kc Qd', '9s Ks 4h Jd 5c');

describe('starting a hand', () => {
  it('posts Ante and Blind of one unit each and counts the hand', () => {
    let s = sessionWith([ACES]);
    expect(s.handNo).toBe(0);
    s = startHand(s, { trips: false });
    expect(s.handNo).toBe(1);
    expect(s.hand?.phase).toBe('PREFLOP');
    expect(s.bank).toBe(START_CHIPS - 2 * UNIT);
  });

  it('posts Trips when it is on', () => {
    const s = startHand(sessionWith([ACES]), { trips: true });
    expect(s.hand && 'trips' in s.hand ? s.hand.trips : -1).toBe(UNIT);
    expect(s.bank).toBe(START_CHIPS - 3 * UNIT);
  });

  it('shuffles a new deck for each hand from the seed, reproducibly', () => {
    const a1 = startHand(newSession({ seed: 7 }), { trips: false });
    const a2 = startHand(newSession({ seed: 7 }), { trips: false });
    expect(a1.hand?.deal).toEqual(a2.hand?.deal);
    let b = runOut(decide(a1, 'bet4x').session);
    b = startHand(b, { trips: false });
    expect(b.hand?.deal).not.toEqual(a1.hand?.deal);
  });

  it('tops up practice chips when the player cannot cover a full hand', () => {
    const s = startHand(sessionWith([ACES], 50), { trips: false });
    expect(s.toppedUp).toBe(true);
    expect(s.bank).toBe(50 + START_CHIPS - 2 * UNIT);
    const t = startHand(sessionWith([ACES], 60), { trips: false });
    expect(t.toppedUp).toBe(false);
  });

  it('refuses to start a hand while one is in play', () => {
    const s = startHand(sessionWith([ACES]), { trips: false });
    expect(() => startHand(s, { trips: false })).toThrow();
  });
});

describe('decisions come from core strategy', () => {
  it('preflop pair: the rule is PF_PAIR, bet 4x', () => {
    const s = startHand(sessionWith([ACES]), { trips: false });
    const d = decision(s)!;
    expect(d.street).toBe('preflop');
    expect(d.advice.ruleId).toBe('PF_PAIR');
    expect(d.advice.action).toBe('bet4x');
    expect(d.choices).toEqual(['bet4x', 'check']);
  });

  it('walks preflop, flop and river after two checks', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    expect(decision(s)!.advice.ruleId).toBe('PF_CHECK');
    s = runOut(decide(s, 'check').session);
    const flop = decision(s)!;
    expect(flop.street).toBe('flop');
    expect(flop.advice.ruleId).toBe('FL_CHECK');
    expect(flop.choices).toEqual(['bet2x', 'check']);
    s = runOut(decide(s, 'check').session);
    const river = decision(s)!;
    expect(river.street).toBe('river');
    expect(river.choices).toEqual(['bet1x', 'fold']);
    expect(river.outs).toBeGreaterThanOrEqual(0);
  });

  it('a bet ends the decisions; the rest runs out to a settlement', () => {
    let s = startHand(sessionWith([ACES]), { trips: false });
    s = decide(s, 'bet4x').session;
    expect(decision(s)).toBeNull();
    s = runOut(s);
    expect(s.hand?.phase).toBe('SETTLE');
  });

  it('rejects a choice that does not belong to the street', () => {
    const s = startHand(sessionWith([ACES]), { trips: false });
    expect(() => decide(s, 'bet2x')).toThrow();
    expect(() => decide(s, 'fold')).toThrow();
  });

  it('rejects a decision when there is none', () => {
    expect(() => decide(sessionWith([ACES]), 'check')).toThrow();
  });
});

describe('streak', () => {
  it('a right call without asking adds one', () => {
    const s = startHand(sessionWith([ACES]), { trips: false });
    const { session, call } = decide(s, 'bet4x');
    expect(call.verdict).toBe('right');
    expect(call.asked).toBe(false);
    expect(session.streak).toBe(1);
    expect(session.best).toBe(1);
  });

  it('a right call after asking leaves it unchanged', () => {
    let s = startHand(sessionWith([ACES, ACES]), { trips: false });
    s = runOut(decide(s, 'bet4x').session);
    s = startHand(s, { trips: false });
    s = ask(s);
    expect(s.asked).toBe(true);
    const { session, call } = decide(s, 'bet4x');
    expect(call.verdict).toBe('right');
    expect(call.asked).toBe(true);
    expect(session.streak).toBe(1);
  });

  it('a wrong call resets it, asked or not, and keeps the best', () => {
    let s = startHand(sessionWith([ACES, ACES]), { trips: false });
    s = runOut(decide(s, 'bet4x').session);
    s = startHand(s, { trips: false });
    const wrong = decide(ask(s), 'check');
    expect(wrong.call.verdict).toBe('wrong');
    expect(wrong.session.streak).toBe(0);
    expect(wrong.session.best).toBe(1);
  });

  it('asking is per decision', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = ask(s);
    s = runOut(decide(s, 'check').session);
    expect(s.asked).toBe(false);
    const flop = decide(s, 'check');
    expect(flop.call.asked).toBe(false);
    expect(flop.session.streak).toBe(1);
  });

  it('asking when there is no decision does nothing', () => {
    const s = sessionWith([ACES]);
    expect(ask(s)).toBe(s);
  });
});

describe('close calls', () => {
  it('a close call accepts the solver action as right and flags the call', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = runOut(decide(s, 'check').session);
    const d = decision(s)!;
    expect(d.advice.action).toBe('check');
    // The rule says check, but the math prefers 2x by a hair.
    s = setEv(s, d.id, evResult({ bet2x: -0.5, check: -0.51 }));
    const bet = decide(s, 'bet2x');
    expect(bet.call.close).toBe(true);
    expect(bet.call.verdict).toBe('right');
    expect(bet.call.solverAction).toBe('bet2x');
    const check = decide(s, 'check');
    expect(check.call.close).toBe(true);
    expect(check.call.verdict).toBe('right');
  });

  it('not close when the rule action is the best action', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = runOut(decide(s, 'check').session);
    s = setEv(s, decision(s)!.id, evResult({ bet2x: -0.6, check: -0.5 }));
    const bet = decide(s, 'bet2x');
    expect(bet.call.close).toBe(false);
    expect(bet.call.verdict).toBe('wrong');
  });

  it('without an EV the call is graded as not close', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = runOut(decide(s, 'check').session);
    const { call } = decide(s, 'bet2x');
    expect(call.close).toBe(false);
    expect(call.solverAction).toBeNull();
  });

  it('ignores an EV that arrives for an earlier decision', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    const preflopId = decision(s)!.id;
    s = runOut(decide(s, 'check').session);
    const stale = setEv(s, preflopId, evResult({ bet2x: 1, check: 0 }));
    expect(stale).toBe(s);
    expect(stale.ev).toBeNull();
  });
});

describe('chips', () => {
  it('pays the settlement back into the bank', () => {
    let s = startHand(sessionWith([ACES]), { trips: true });
    s = decide(s, 'bet4x').session;
    expect(s.bank).toBe(START_CHIPS - 3 * UNIT - 4 * UNIT);
    s = runOut(s);
    if (s.hand?.phase !== 'SETTLE') throw new Error('not settled');
    const st = s.hand.settlement;
    expect(s.bank).toBe(START_CHIPS + st.net);
    expect(s.lastNet).toBe(st.net);
  });

  it('a river fold loses Ante and Blind only', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = runOut(decide(s, 'check').session);
    s = runOut(decide(s, 'check').session);
    s = runOut(decide(s, 'fold').session);
    expect(s.hand?.phase).toBe('SETTLE');
    expect(s.bank).toBe(START_CHIPS - 2 * UNIT);
    expect(s.lastNet).toBe(-2 * UNIT);
  });

  it('records every call of the hand and clears them on the next hand', () => {
    let s = startHand(sessionWith([SEVEN_DEUCE]), { trips: false });
    s = runOut(decide(s, 'check').session);
    s = runOut(decide(s, 'bet2x').session);
    expect(s.calls.map((c) => c.street)).toEqual(['preflop', 'flop']);
    s = startHand(s, { trips: false });
    expect(s.calls).toEqual([]);
  });
});
