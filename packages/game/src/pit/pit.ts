// Regulars' Pit (brief §6, PLAN §9 S7): the player and three AI regulars against one dealer hand.
// Pure (no Phaser, no DOM). The player's side is the Coach Table session; each regular settles with
// core's settle() under the pure rules (default tables and qualifier; power-ups never reach the Pit).
import { evaluate7, settle, shuffledDeck, type Card, type Phase, type Settlement } from '@railbird/core';
import {
  advance,
  decide,
  decision,
  newSession,
  startHand,
  UNIT,
  type CallResult,
  type Choice,
  type Session,
} from '../coach/session';
import { REGULARS, regular, seatPlay, type RegularId, type SeatPlay } from './regulars';

export const SEAT_START = 1000;
/** Banks kept for each sparkline (the newest last). */
export const HISTORY = 40;
export const WATCH_HANDS = 25;

/** What a regular needs to sit in for a hand: Ante, Blind, a 4x Play bet, and Trips if they bet it. */
export function seatCost(id: RegularId): number {
  return 6 * UNIT + (regular(id).trips ? UNIT : 0);
}

export interface Seat {
  readonly id: RegularId;
  readonly bank: number;
  /** Bank after each of the last hands, oldest first; starts with SEAT_START. */
  readonly history: readonly number[];
  readonly hole: readonly [Card, Card] | null;
  readonly play: SeatPlay | null;
  /** Set once the hand settles. */
  readonly result: Settlement | null;
}

export interface WatchReport {
  readonly hands: number;
  /** The player's chip change over the watched hands. */
  readonly you: number;
  /** Each regular's chip change, in seat order. */
  readonly seats: readonly number[];
}

export interface Pit {
  readonly session: Session;
  readonly seats: readonly Seat[];
  /** The last WATCH run, until the next hand is dealt. */
  readonly watched: WatchReport | null;
}

export interface PitOptions {
  readonly seed: number;
  /** Fixed 15+ card decks by hand number (tests); otherwise each hand is shuffled from the seed. */
  readonly deck?: (handNo: number) => readonly Card[];
}

export function newPit(opts: PitOptions): Pit {
  const session = newSession(opts.deck ? { seed: opts.seed, deck: opts.deck } : { seed: opts.seed });
  const seats = REGULARS.map((r) => ({ id: r.id, bank: SEAT_START, history: [SEAT_START], hole: null, play: null, result: null }));
  return { session, seats, watched: null };
}

/** The whole deck for hand n: cards 0–8 are the Coach Table deal, 9–14 the regulars' hole cards. */
function deckFor(s: Session, handNo: number): readonly Card[] {
  return s.deck ? s.deck(handNo) : shuffledDeck((s.seed + handNo - 1) >>> 0);
}

export function startPitHand(p: Pit, opts: { trips: boolean }): Pit {
  const session = startHand(p.session, opts);
  const deck = deckFor(session, session.handNo);
  const board = session.hand!.deal.board;
  const seats = p.seats.map((seat, i) => {
    // No top-up for the regulars: one who can't cover a full hand sits out, bank frozen.
    if (seat.bank < seatCost(seat.id)) return { ...seat, hole: null, play: null, result: null };
    const hole = [deck[9 + 2 * i]!, deck[10 + 2 * i]!] as const;
    return { ...seat, hole, play: seatPlay(REGULARS[i]!, hole, board), result: null };
  });
  return { session, seats, watched: null };
}

export function pitDecide(p: Pit, choice: Choice): { pit: Pit; call: CallResult } {
  const { session, call } = decide(p.session, choice);
  return { pit: { ...p, session }, call };
}

/** One CONTINUE for the player's hand; when it settles, every regular settles too. */
export function pitAdvance(p: Pit): Pit {
  const session = advance(p.session);
  const hand = session.hand!;
  if (hand.phase !== 'SETTLE') return { ...p, session };
  const { dealer, board } = hand.deal;
  const dealerScore = evaluate7(dealer[0], dealer[1], ...board);
  const seats = p.seats.map((seat) => {
    const { hole, play } = seat;
    if (!hole || !play) return seat;
    const result = settle({
      ante: UNIT,
      trips: play.trips ? UNIT : 0,
      play: play.play,
      player: evaluate7(hole[0], hole[1], ...board),
      dealer: dealerScore,
    });
    const bank = seat.bank + result.net;
    return { ...seat, bank, history: [...seat.history, bank].slice(-HISTORY), result };
  });
  return { ...p, session, seats };
}

const SHORT: Record<string, string> = { bet4x: '4X', bet2x: '2X', bet1x: '1X', check: 'CHECK', fold: 'FOLD' };

function finalAction(play: SeatPlay): string {
  return SHORT[play.river ?? play.flop ?? play.preflop]!;
}

/** What a regular's tag shows at this phase: nothing while the player decides preflop, then each action
 *  as the hand reaches it, then the final bet and the hand's net. */
export function seatTag(seat: Seat, phase: Phase): string {
  const play = seat.play;
  if (!play && seat.bank < seatCost(seat.id)) return 'OUT';
  if (!play || phase === 'BET' || phase === 'PREFLOP') return '';
  if (phase === 'FLOP') return SHORT[play.preflop]!;
  if (phase === 'RIVER') return SHORT[play.flop ?? play.preflop]!;
  if (phase === 'SHOWDOWN' || !seat.result) return finalAction(play);
  const net = seat.result.net;
  return `${finalAction(play)} ${net > 0 ? `+${net}` : net === 0 ? 'PUSH' : net}`;
}

/**
 * WATCH n: Artie plays the player's seat by the book (the strategy rule's action, no Trips) for n hands,
 * so the regulars' drift shows. The streak and best streak are left as they were.
 */
export function watch(p: Pit, hands: number): Pit {
  const s0 = p.session;
  if (s0.hand && s0.hand.phase !== 'SETTLE') throw new Error('Finish the hand before watching');
  let pit = p;
  for (let i = 0; i < hands; i++) {
    pit = startPitHand(pit, { trips: false });
    while (pit.session.hand!.phase !== 'SETTLE') {
      const d = decision(pit.session);
      pit = d ? pitDecide(pit, d.advice.action as Choice).pit : pitAdvance(pit);
    }
  }
  const session = { ...pit.session, streak: s0.streak, best: s0.best, calls: [] };
  const watched = { hands, you: session.bank - s0.bank, seats: pit.seats.map((s, i) => s.bank - p.seats[i]!.bank) };
  return { ...pit, session, watched };
}
