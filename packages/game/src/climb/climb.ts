// High-Limit Climb (brief §6; S7 and docs/specs/2026-12-02-climb-floors.md): four floors of N hands with a
// chip quota, and the Comp Shop before each. Pure (no Phaser, no DOM). The floor rules, prices and power-ups
// are core's; this file runs them on the Coach Table session. Hands are dealt from the run seed exactly as
// they would be with nothing bought; only the settlement goes through core's settleModified, which changes
// payouts and never the cards, and Peek and the Whisper only show what is already there (guardrail 4).
import {
  CLEAR_BONUS,
  CLIMB_START_CHIPS,
  COMPS_PER_CALL,
  evaluate7,
  FLOORS,
  floorEffects,
  floorStatus,
  FULL_HAND_CHIPS,
  nextFloorIndex,
  NO_EFFECTS,
  PRICES,
  settleModified,
  takePeek,
  takeWhisper,
  WELCOME_COMPS,
  type Card,
  type FloorDef,
  type FloorEffects,
  type ModifiedSettlement,
  type ModifierId,
} from '@railbird/core';
import { advance, decide, decision, newSession, startHand, UNIT, type CallResult, type Choice, type Session } from '../coach/session';

export { CLEAR_BONUS, FLOORS, PRICES, WELCOME_COMPS, type FloorDef };
export type { FloorId } from '@railbird/core';
export const RUN_START_CHIPS = CLIMB_START_CHIPS;
/** Ante + Blind + a 4x Play bet: below this the floor ends. */
export const FULL_HAND = FULL_HAND_CHIPS;

export type ClimbPhase = 'shop' | 'floor' | 'cleared' | 'failed';

export interface ClimbRun {
  readonly phase: ClimbPhase;
  /** Index into FLOORS of the floor being shopped for or played (the last one played once the run is over). */
  readonly floor: number;
  readonly floorsCleared: number;
  readonly session: Session;
  readonly comps: number;
  /** Comps earned on the current floor (shown at the floor's end). */
  readonly compsEarned: number;
  /** Power-ups bought for the coming floor. */
  readonly bought: readonly ModifierId[];
  readonly effects: FloorEffects;
  readonly handsPlayed: number;
  readonly trips: boolean;
  /** The last hand's settlement with the floor's modifiers applied. */
  readonly lastSettlement: ModifiedSettlement | null;
  /** Peek: the dealer's hole card shown on this hand, from the flop on; null when not peeking. */
  readonly peek: Card | null;
  /** The chips at the end of the last floor played (the result panel quotes them against its quota). */
  readonly lastFloorBank: number | null;
}

export interface RunOptions {
  readonly seed: number;
  /** Fixed decks by hand number (tests). */
  readonly deck?: (handNo: number) => readonly Card[];
  /** Starting comps (tests); default WELCOME_COMPS. */
  readonly comps?: number;
}

export function newRun(opts: RunOptions): ClimbRun {
  const base = { seed: opts.seed, chips: RUN_START_CHIPS, topUp: false };
  return {
    phase: 'shop',
    floor: 0,
    floorsCleared: 0,
    session: newSession(opts.deck ? { ...base, deck: opts.deck } : base),
    comps: opts.comps ?? WELCOME_COMPS,
    compsEarned: 0,
    bought: [],
    effects: NO_EFFECTS,
    handsPlayed: 0,
    trips: false,
    lastSettlement: null,
    peek: null,
    lastFloorBank: null,
  };
}

/** Seed step between runs in one sitting, so a new run never deals the last one's shoe. */
const NEXT_RUN_SEED = 7919;

/** The run the Comp Shop opens on: a run still in the shop carries on; otherwise a new run starts. */
export function nextRun(saved: ClimbRun | undefined, seed: number): ClimbRun {
  if (saved?.phase === 'shop') return saved;
  return newRun({ seed: saved ? (saved.session.seed + NEXT_RUN_SEED) >>> 0 : seed });
}

export function floorOf(run: ClimbRun): FloorDef {
  return FLOORS[run.floor]!;
}

export function canBuy(run: ClimbRun, id: ModifierId): boolean {
  return run.phase === 'shop' && !run.bought.includes(id) && run.comps >= PRICES[id];
}

export function buy(run: ClimbRun, id: ModifierId): ClimbRun {
  if (!canBuy(run, id)) throw new Error(`Can't buy ${id} now`);
  return { ...run, comps: run.comps - PRICES[id], bought: [...run.bought, id] };
}

/** Leaves the shop: the bought power-ups are live for this floor. */
export function enterFloor(run: ClimbRun): ClimbRun {
  if (run.phase !== 'shop') throw new Error(`Not in the shop (${run.phase})`);
  return { ...run, phase: 'floor', effects: floorEffects(run.bought), handsPlayed: 0, compsEarned: 0, lastSettlement: null, peek: null };
}

export function canDeal(run: ClimbRun): boolean {
  const h = run.session.hand;
  return run.phase === 'floor' && (h === null || h.phase === 'SETTLE');
}

export function climbDeal(run: ClimbRun): ClimbRun {
  if (!canDeal(run)) throw new Error(`Can't deal now (${run.phase})`);
  // There's no top-up on a floor: Trips sits out a hand the bank can't cover with a 4x Play bet as well.
  const trips = run.trips && run.session.bank >= FULL_HAND + UNIT;
  return { ...run, session: startHand(run.session, { trips }), lastSettlement: null, peek: null };
}

/** True while Coach's Whisper should show the exact EV of this decision. */
export function whispering(run: ClimbRun): boolean {
  return run.phase === 'floor' && run.effects.whispersLeft > 0 && decision(run.session) !== null;
}

/**
 * A call earns comps when it's right (graded as at the Coach Table, with the decision's EV in the session),
 * never for winning. A check before the flop spends a Peek if one is left: the dealer's first hole card shows
 * from the flop on. A decision Coach's Whisper spoke for spends one (`whispered`: the scene says whether it
 * did; pure callers default to yes).
 */
export function climbDecide(run: ClimbRun, choice: Choice, opts: { whispered?: boolean } = {}): { run: ClimbRun; call: CallResult } {
  const street = decision(run.session)?.street;
  const { session, call } = decide(run.session, choice);
  const earned = call.verdict === 'right' ? COMPS_PER_CALL : 0;
  let effects = opts.whispered === false ? run.effects : takeWhisper(run.effects).effects;
  let peek = run.peek;
  if (street === 'preflop' && choice === 'check') {
    const p = takePeek(effects);
    effects = p.effects;
    if (p.peek) peek = run.session.hand!.deal.dealer[0];
  }
  return { run: { ...run, session, effects, peek, comps: run.comps + earned, compsEarned: run.compsEarned + earned }, call };
}

/** One CONTINUE; at settlement the floor's modifiers are applied and the floor may end. */
export function climbAdvance(run: ClimbRun): ClimbRun {
  const session = advance(run.session);
  const hand = session.hand!;
  if (hand.phase !== 'SETTLE') return { ...run, session };
  const { player, dealer, board } = hand.deal;
  const { settlement, effects } = settleModified(
    {
      ante: hand.ante,
      trips: hand.trips,
      play: hand.play,
      player: evaluate7(player[0], player[1], ...board),
      dealer: evaluate7(dealer[0], dealer[1], ...board),
    },
    run.effects,
  );
  // advance() paid the pure settlement; pay the difference the modifiers make.
  const settled: Session = {
    ...session,
    hand: { ...hand, settlement },
    bank: session.bank + settlement.net - hand.settlement.net,
    lastNet: settlement.net,
  };
  return endOfHand({ ...run, session: settled, effects, handsPlayed: run.handsPlayed + 1, lastSettlement: settlement });
}

function endOfHand(run: ClimbRun): ClimbRun {
  const status = floorStatus(floorOf(run), run.handsPlayed, run.session.bank);
  if (status === 'playing') return run;
  const ended = { ...run, lastFloorBank: run.session.bank };
  if (status === 'failed') return { ...ended, phase: 'failed' };
  const cleared = {
    ...ended,
    floorsCleared: run.floorsCleared + 1,
    comps: run.comps + CLEAR_BONUS,
    compsEarned: run.compsEarned + CLEAR_BONUS,
  };
  const next = nextFloorIndex(run.floor);
  if (next === null) return { ...cleared, phase: 'cleared' };
  // The power-ups were this floor's only; the next floor's shop starts empty-handed.
  return { ...cleared, phase: 'shop', floor: next, bought: [], effects: NO_EFFECTS };
}
