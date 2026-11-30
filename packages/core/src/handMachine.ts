/**
 * One hand of dealer hold'em as a pure, typed state machine:
 * BET → PREFLOP → FLOP → RIVER → SHOWDOWN → SETTLE.
 *
 * `step(state, event)` returns a new state or throws IllegalEventError.
 * The whole deal is fixed when the hand is created (seeded), so a hand is
 * replayable from its seed. The UI shows only `visibleBoard` and, from
 * SHOWDOWN on, the dealer's cards.
 */

import { isCard, type Card } from './cards';
import { evaluate7 } from './evaluator';
import { shuffledDeck } from './rng';
import {
  DEFAULT_PAY_TABLES,
  assertStakes,
  settle,
  type PayTables,
  type PlayDecision,
  type PlayMultiple,
  type PreflopMultiple,
  type Settlement,
} from './rules';

export type Phase = 'BET' | 'PREFLOP' | 'FLOP' | 'RIVER' | 'SHOWDOWN' | 'SETTLE';

export interface Deal {
  readonly player: readonly [Card, Card];
  readonly dealer: readonly [Card, Card];
  readonly board: readonly [Card, Card, Card, Card, Card];
}

export type HandEvent =
  | { readonly type: 'PLACE_BETS'; readonly ante: number; readonly trips: number }
  | { readonly type: 'CHECK' }
  | { readonly type: 'PLAY'; readonly multiple: PlayMultiple }
  | { readonly type: 'FOLD' }
  | { readonly type: 'CONTINUE' };

export type HandEventType = HandEvent['type'];

interface Base {
  readonly deal: Deal;
  readonly tables: PayTables;
  /** The seed the deck was shuffled with, or null for a given deck. */
  readonly seed: number | null;
}

interface Staked extends Base {
  readonly ante: number;
  readonly trips: number;
}

export interface BetState extends Base {
  readonly phase: 'BET';
}
export interface PreflopState extends Staked {
  readonly phase: 'PREFLOP';
  readonly play: null;
}
export interface FlopState extends Staked {
  readonly phase: 'FLOP';
  readonly play: PreflopMultiple | null;
}
export interface RiverState extends Staked {
  readonly phase: 'RIVER';
  readonly play: Exclude<PlayMultiple, 1> | null;
}
export interface ShowdownState extends Staked {
  readonly phase: 'SHOWDOWN';
  readonly play: PlayDecision;
}
export interface SettleState extends Staked {
  readonly phase: 'SETTLE';
  readonly play: PlayDecision;
  readonly settlement: Settlement;
}

export type HandState = BetState | PreflopState | FlopState | RiverState | ShowdownState | SettleState;

export class IllegalEventError extends Error {
  readonly phase: Phase;
  readonly event: HandEvent;

  constructor(phase: Phase, event: HandEvent) {
    super(`Event ${event.type} is not legal in phase ${phase}`);
    this.name = 'IllegalEventError';
    this.phase = phase;
    this.event = event;
  }
}

export type CreateHandOptions =
  | { readonly seed: number; readonly tables?: PayTables }
  | { readonly deck: readonly Card[]; readonly tables?: PayTables };

/**
 * Deck order: player = deck[0..1], dealer = deck[2..3], board = deck[4..8].
 * A seed must be an integer; it is stored in its canonical uint32 form
 * (the form the RNG uses), so equal stored seeds always mean equal deals.
 */
export function createHand(opts: CreateHandOptions): BetState {
  if ('seed' in opts && !Number.isInteger(opts.seed)) {
    throw new RangeError(`A seed must be an integer, got ${opts.seed}`);
  }
  const seed = 'seed' in opts ? opts.seed >>> 0 : null;
  const deck = seed === null ? (opts as { deck: readonly Card[] }).deck : shuffledDeck(seed);
  const used = deck.slice(0, 9);
  if (used.length < 9 || new Set(used).size !== 9 || !used.every(isCard)) {
    throw new RangeError('A deck needs at least 9 distinct valid cards');
  }
  const [p1, p2, d1, d2, b1, b2, b3, b4, b5] = used as [Card, Card, Card, Card, Card, Card, Card, Card, Card];
  return {
    phase: 'BET',
    deal: { player: [p1, p2], dealer: [d1, d2], board: [b1, b2, b3, b4, b5] },
    tables: opts.tables ?? DEFAULT_PAY_TABLES,
    seed,
  };
}

export function legalEvents(state: HandState): HandEventType[] {
  switch (state.phase) {
    case 'BET':
      return ['PLACE_BETS'];
    case 'PREFLOP':
      return ['CHECK', 'PLAY'];
    case 'FLOP':
      return state.play === null ? ['CHECK', 'PLAY'] : ['CONTINUE'];
    case 'RIVER':
      return state.play === null ? ['PLAY', 'FOLD'] : ['CONTINUE'];
    case 'SHOWDOWN':
      return ['CONTINUE'];
    case 'SETTLE':
      return [];
  }
}

/** The Play multiples allowed right now, best first. */
export function legalMultiples(state: HandState): PlayMultiple[] {
  if (state.phase === 'PREFLOP') return [4, 3];
  if (state.phase === 'FLOP' && state.play === null) return [2];
  if (state.phase === 'RIVER' && state.play === null) return [1];
  return [];
}

export function visibleBoard(state: HandState): readonly Card[] {
  switch (state.phase) {
    case 'BET':
    case 'PREFLOP':
      return [];
    case 'FLOP':
      return state.deal.board.slice(0, 3);
    default:
      return state.deal.board;
  }
}

export function dealerRevealed(state: HandState): boolean {
  return state.phase === 'SHOWDOWN' || state.phase === 'SETTLE';
}

function isLegal(state: HandState, event: HandEvent): boolean {
  if (!legalEvents(state).includes(event.type)) return false;
  return event.type !== 'PLAY' || legalMultiples(state).includes(event.multiple);
}

function scoreOf(hole: readonly [Card, Card], board: Deal['board']): number {
  return evaluate7(hole[0], hole[1], board[0], board[1], board[2], board[3], board[4]);
}

export function step(state: HandState, event: HandEvent): HandState {
  if (!isLegal(state, event)) throw new IllegalEventError(state.phase, event);

  switch (state.phase) {
    case 'BET': {
      const { ante, trips } = event as Extract<HandEvent, { type: 'PLACE_BETS' }>;
      assertStakes(ante, trips);
      return { ...state, phase: 'PREFLOP', ante, trips, play: null };
    }
    case 'PREFLOP':
      return { ...state, phase: 'FLOP', play: event.type === 'PLAY' ? (event.multiple as PreflopMultiple) : null };
    case 'FLOP':
      return { ...state, phase: 'RIVER', play: event.type === 'PLAY' ? 2 : state.play };
    case 'RIVER':
      return { ...state, phase: 'SHOWDOWN', play: event.type === 'FOLD' ? 'fold' : (state.play ?? 1) };
    case 'SHOWDOWN': {
      const settlement = settle({
        ante: state.ante,
        trips: state.trips,
        play: state.play,
        player: scoreOf(state.deal.player, state.deal.board),
        dealer: scoreOf(state.deal.dealer, state.deal.board),
        tables: state.tables,
      });
      return { ...state, phase: 'SETTLE', settlement };
    }
    /* v8 ignore next 2 -- SETTLE has no legal events, so isLegal already threw */
    case 'SETTLE':
      throw new IllegalEventError(state.phase, event);
  }
}
