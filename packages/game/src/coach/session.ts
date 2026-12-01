// The Coach Table session: one hand after another, graded against core's strategy rules.
// Pure (no Phaser, no DOM). Every rule lives in @railbird/core: the hand machine steps the hand,
// settle() pays it, and the strategy functions give the advice. This module only keeps score.
import {
  createHand,
  flopAdvice,
  preflopAdvice,
  riverAdvice,
  riverFeatures,
  step,
  type Action,
  type Advice,
  type Card,
  type HandEvent,
  type HandState,
  type RuleId,
  type Street,
} from '@railbird/core';

export const UNIT = 10;
export const START_CHIPS = 1000;
/** Ante + Blind + the biggest Play bet (4x); Trips adds one more unit. */
const FULL_HAND = 6 * UNIT;
/** EV differences below this are float noise, not a close call. */
const EV_EPS = 1e-9;

/** Core's EvResult for any street (preflop, flop or river actions). */
export interface DecisionEv {
  readonly action: Action;
  readonly evByAction: Readonly<Partial<Record<Action, number>>>;
  readonly mistakeCost: Readonly<Partial<Record<Action, number>>>;
}

export type Choice = 'bet4x' | 'check' | 'bet2x' | 'bet1x' | 'fold';
export type Verdict = 'right' | 'wrong';

export const CHOICES: Readonly<Record<Street, readonly [Choice, Choice]>> = {
  preflop: ['bet4x', 'check'],
  flop: ['bet2x', 'check'],
  river: ['bet1x', 'fold'],
};

export interface Decision {
  /** Unique per decision; an EV computed for an older decision is dropped. */
  readonly id: string;
  readonly street: Street;
  readonly advice: Advice;
  /** Dealer outs on the river (the RV_21_OUTS count); null before the river. */
  readonly outs: number | null;
  readonly choices: readonly [Choice, Choice];
  readonly hole: readonly Card[];
  readonly board: readonly Card[];
}

export interface CallResult {
  readonly id: string;
  readonly street: Street;
  readonly ruleId: RuleId;
  readonly advised: Action;
  readonly choice: Choice;
  readonly verdict: Verdict;
  readonly close: boolean;
  readonly asked: boolean;
  /** The exact-EV best action, when the EV was known at decision time. */
  readonly solverAction: Action | null;
}

export interface Session {
  readonly seed: number;
  /** Hands started so far; the current hand's number. */
  readonly handNo: number;
  /** Chips not on the felt. Stakes leave the bank when placed and come back at settlement. */
  readonly bank: number;
  readonly hand: HandState | null;
  readonly streak: number;
  readonly best: number;
  /** Ask Artie was used for the current decision. */
  readonly asked: boolean;
  /** The exact EV for the current decision, once known. */
  readonly ev: DecisionEv | null;
  readonly calls: readonly CallResult[];
  /** Practice chips were topped up when this hand started. */
  readonly toppedUp: boolean;
  /** The last settled hand's net, or null before one settles. */
  readonly lastNet: number | null;
  readonly deck: ((handNo: number) => readonly Card[]) | null;
  /** Hand out more practice chips when the bank can't cover a hand (off in Heat Check). */
  readonly topUp: boolean;
}

export interface SessionOptions {
  readonly seed: number;
  readonly chips?: number;
  /** Fixed decks by hand number (tests); otherwise each hand is shuffled from the seed. */
  readonly deck?: (handNo: number) => readonly Card[];
  /** Default true. */
  readonly topUp?: boolean;
}

export function newSession(opts: SessionOptions): Session {
  return {
    seed: opts.seed >>> 0,
    handNo: 0,
    bank: opts.chips ?? START_CHIPS,
    hand: null,
    streak: 0,
    best: 0,
    asked: false,
    ev: null,
    calls: [],
    toppedUp: false,
    lastNet: null,
    deck: opts.deck ?? null,
    topUp: opts.topUp ?? true,
  };
}

export function canStartHand(s: Session): boolean {
  return s.hand === null || s.hand.phase === 'SETTLE';
}

export function startHand(s: Session, opts: { trips: boolean }): Session {
  if (!canStartHand(s)) throw new Error(`A hand is in play (${s.hand?.phase})`);
  const handNo = s.handNo + 1;
  const trips = opts.trips ? UNIT : 0;
  const toppedUp = s.topUp && s.bank < FULL_HAND + trips;
  const bank = toppedUp ? s.bank + START_CHIPS : s.bank;
  const fresh = s.deck ? createHand({ deck: s.deck(handNo) }) : createHand({ seed: (s.seed + handNo - 1) >>> 0 });
  const hand = step(fresh, { type: 'PLACE_BETS', ante: UNIT, trips });
  return { ...s, handNo, bank: bank - 2 * UNIT - trips, hand, asked: false, ev: null, calls: [], toppedUp };
}

function streetOf(hand: HandState): Street | null {
  if (hand.phase === 'PREFLOP') return 'preflop';
  if (hand.phase === 'FLOP' && hand.play === null) return 'flop';
  if (hand.phase === 'RIVER' && hand.play === null) return 'river';
  return null;
}

/** The decision the player faces now, or null (betting, run-out, showdown, settled). */
export function decision(s: Session): Decision | null {
  const hand = s.hand;
  if (!hand) return null;
  const street = streetOf(hand);
  if (!street) return null;
  const hole = hand.deal.player;
  const id = `${s.handNo}:${street}`;
  if (street === 'preflop') {
    return { id, street, advice: preflopAdvice(hole), outs: null, choices: CHOICES.preflop, hole, board: [] };
  }
  if (street === 'flop') {
    const board = hand.deal.board.slice(0, 3);
    return { id, street, advice: flopAdvice(hole, board), outs: null, choices: CHOICES.flop, hole, board };
  }
  const board = hand.deal.board;
  return {
    id,
    street,
    advice: riverAdvice(hole, board),
    outs: riverFeatures(hole, board).dealerOuts,
    choices: CHOICES.river,
    hole,
    board,
  };
}

export function ask(s: Session): Session {
  if (!decision(s) || s.asked) return s;
  return { ...s, asked: true };
}

/** Stores the exact EV for decision `id`; an EV for any other decision is stale and dropped. */
export function setEv(s: Session, id: string, ev: DecisionEv): Session {
  const d = decision(s);
  if (!d || d.id !== id) return s;
  return { ...s, ev };
}

const EVENTS: Readonly<Record<Choice, HandEvent>> = {
  bet4x: { type: 'PLAY', multiple: 4 },
  bet2x: { type: 'PLAY', multiple: 2 },
  bet1x: { type: 'PLAY', multiple: 1 },
  check: { type: 'CHECK' },
  fold: { type: 'FOLD' },
};
const PLAY_UNITS: Readonly<Record<Choice, number>> = { bet4x: 4, bet2x: 2, bet1x: 1, check: 0, fold: 0 };

export function isCloseCall(advice: Advice, ev: DecisionEv | null): boolean {
  if (!ev) return false;
  const cost = ev.mistakeCost[advice.action];
  return cost !== undefined && cost > EV_EPS;
}

export function decide(s: Session, choice: Choice): { session: Session; call: CallResult } {
  const d = decision(s);
  if (!d || !s.hand) throw new Error('No decision to make');
  if (!d.choices.includes(choice)) throw new Error(`${choice} is not a ${d.street} choice`);
  const close = isCloseCall(d.advice, s.ev);
  const solverAction = s.ev?.action ?? null;
  const right = choice === d.advice.action || (close && choice === solverAction);
  const streak = !right ? 0 : s.asked ? s.streak : s.streak + 1;
  const call: CallResult = {
    id: d.id,
    street: d.street,
    ruleId: d.advice.ruleId,
    advised: d.advice.action,
    choice,
    verdict: right ? 'right' : 'wrong',
    close,
    asked: s.asked,
    solverAction,
  };
  const hand = step(s.hand, EVENTS[choice]);
  const session: Session = {
    ...s,
    hand,
    bank: s.bank - PLAY_UNITS[choice] * UNIT,
    streak,
    best: Math.max(s.best, streak),
    asked: false,
    ev: null,
    calls: [...s.calls, call],
  };
  return { session, call };
}

/** One CONTINUE: deals the next street after a Play bet, reveals at showdown, then settles. */
export function advance(s: Session): Session {
  const hand = s.hand;
  if (!hand || decision(s) || hand.phase === 'SETTLE' || hand.phase === 'BET') {
    throw new Error(`Nothing to advance (${hand?.phase ?? 'no hand'})`);
  }
  const next = step(hand, { type: 'CONTINUE' });
  if (next.phase !== 'SETTLE') return { ...s, hand: next };
  const st = next.settlement;
  const returned = [st.ante, st.blind, st.play, st.trips].reduce((sum, b) => sum + b.stake + b.net, 0);
  return { ...s, hand: next, bank: s.bank + returned, lastNet: st.net };
}

/** Every call this hand matched the rules (or the math, in a close call). */
export function cleanHand(s: Session): boolean {
  return s.calls.every((c) => c.verdict === 'right');
}
