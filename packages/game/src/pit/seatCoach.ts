// "Ask Artie About Any Seat" (v2): pure coaching evaluation of any Regular's Pit seat.
// Compares what the regular actually did against optimal strategy from @railbird/core.
import { cardToString, flopAdvice, preflopAdvice, riverAdvice, type Card, type Phase } from '@railbird/core';
import type { Pose } from '../table/coachArt';
import type { Seat } from './pit';
import { regular } from './regulars';

const ACTION_LABEL = {
  bet4x: 'BET 4X',
  bet3x: 'BET 3X',
  bet2x: 'BET 2X',
  bet1x: 'BET 1X',
  check: 'CHECK',
  fold: 'FOLD',
} as const;

export interface SeatReview {
  readonly line: string;
  readonly pose: Pose;
}

/**
 * Coach Artie's breakdown of a regular's hand:
 * - Before showdown: reminds you of their table style without peeking at face-down cards.
 * - At showdown / settle: reveals their cards and grades their first betting decision against optimal strategy.
 */
export function reviewSeat(seat: Seat, board: readonly Card[], phase: Phase): SeatReview {
  const reg = regular(seat.id);
  if (!seat.hole || !seat.play) {
    return { line: `${reg.name}: ${reg.style}`, pose: 'advise' };
  }
  const revealed = phase === 'SHOWDOWN' || phase === 'SETTLE';
  if (!revealed) {
    return {
      line: `${reg.name}: ${reg.style} TAP AGAIN AT SHOWDOWN TO GRADE THEIR PLAY.`,
      pose: 'advise',
    };
  }

  const cards = `${cardToString(seat.hole[0]!).toUpperCase()} ${cardToString(seat.hole[1]!).toUpperCase()}`;
  const preOpt = preflopAdvice(seat.hole);
  if (seat.play.preflop !== preOpt.action) {
    const did = ACTION_LABEL[seat.play.preflop];
    const should = ACTION_LABEL[preOpt.action];
    return {
      line: `${reg.name} HAD ${cards}: ${did} PREFLOP — SHOULD ${should}.`,
      pose: 'wince',
    };
  }
  if (seat.play.preflop === 'bet4x') {
    return {
      line: `${reg.name} HAD ${cards}: BET 4X PREFLOP — BY THE BOOK.`,
      pose: 'nod',
    };
  }

  const flopOpt = flopAdvice(seat.hole, board.slice(0, 3));
  if (seat.play.flop && seat.play.flop !== flopOpt.action) {
    const did = ACTION_LABEL[seat.play.flop];
    const should = ACTION_LABEL[flopOpt.action];
    return {
      line: `${reg.name} HAD ${cards}: ${did} ON THE FLOP — SHOULD ${should}.`,
      pose: 'wince',
    };
  }
  if (seat.play.flop === 'bet2x') {
    return {
      line: `${reg.name} HAD ${cards}: BET 2X ON THE FLOP — SHARP CALL.`,
      pose: 'nod',
    };
  }

  const rivOpt = riverAdvice(seat.hole, board);
  if (seat.play.river && seat.play.river !== rivOpt.action) {
    const did = ACTION_LABEL[seat.play.river];
    const should = ACTION_LABEL[rivOpt.action];
    return {
      line: `${reg.name} HAD ${cards}: ${did} ON THE RIVER — SHOULD ${should}.`,
      pose: 'wince',
    };
  }
  const finalDid = seat.play.river ? ACTION_LABEL[seat.play.river] : 'CHECK';
  return {
    line: `${reg.name} HAD ${cards}: ${finalDid} ON THE RIVER — CLEAN HAND.`,
    pose: 'nod',
  };
}
