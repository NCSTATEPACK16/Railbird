// High-Limit Climb (brief §6, PLAN §9 S7): floors of N hands with a chip quota, and the Comp Shop before
// each floor. Pure (no Phaser, no DOM). Hands are the Coach Table session's, dealt from the run seed exactly
// as they would be with nothing bought; only the settlement goes through core's settleModified, which
// changes payouts and never the cards (guardrail 4).
import {
  evaluate7,
  floorEffects,
  NO_EFFECTS,
  settleModified,
  type Card,
  type FloorEffects,
  type ModifiedSettlement,
  type ModifierId,
} from '@railbird/core';
import { advance, decide, newSession, startHand, UNIT, type CallResult, type Choice, type Session } from '../coach/session';

export type FloorId = 'tunica' | 'atlanticCity' | 'vegas' | 'monaco';

export interface FloorDef {
  readonly id: FloorId;
  readonly name: string;
  readonly hands: number;
  /** Chips needed at the end of the floor. */
  readonly quota: number;
  /** Built in this version. */
  readonly playable: boolean;
}

// Provisional balance (docs/specs/2026-12-01-s7-full-loop.md). Floors 2-4 are placeholders, not tuned.
export const FLOORS: readonly FloorDef[] = Object.freeze([
  { id: 'tunica', name: 'TUNICA', hands: 12, quota: 450, playable: true },
  { id: 'atlanticCity', name: 'ATLANTIC CITY', hands: 12, quota: 500, playable: false },
  { id: 'vegas', name: 'VEGAS', hands: 15, quota: 550, playable: false },
  { id: 'monaco', name: 'MONACO', hands: 15, quota: 600, playable: false },
]);

export const RUN_START_CHIPS = 500;
export const WELCOME_COMPS = 12;
export const COMPS_PER_CALL = 1;
export const CLEAR_BONUS = 5;
// Each power-up is worth about 1.7–1.8 Antes a 12-hand floor (S7 spec). Hot Trips costs less because it only
// pays with Trips on, and Trips' swing lowers the chance of making the quota.
export const PRICES: Readonly<Record<ModifierId, number>> = Object.freeze({ dealerStumbles: 8, insurance4x: 8, hotTrips: 6 });
/** Ante + Blind + a 4x Play bet: below this the floor ends. */
export const FULL_HAND = 6 * UNIT;

export type ClimbPhase = 'shop' | 'floor' | 'cleared' | 'failed';

export interface ClimbRun {
  readonly phase: ClimbPhase;
  /** Index into FLOORS of the floor being shopped for or played. */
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
  return { ...run, phase: 'floor', effects: floorEffects(run.bought), handsPlayed: 0, compsEarned: 0, lastSettlement: null };
}

export function canDeal(run: ClimbRun): boolean {
  const h = run.session.hand;
  return run.phase === 'floor' && (h === null || h.phase === 'SETTLE');
}

export function climbDeal(run: ClimbRun): ClimbRun {
  if (!canDeal(run)) throw new Error(`Can't deal now (${run.phase})`);
  // There's no top-up on a floor: Trips sits out a hand the bank can't cover with a 4x Play bet as well.
  const trips = run.trips && run.session.bank >= FULL_HAND + UNIT;
  return { ...run, session: startHand(run.session, { trips }), lastSettlement: null };
}

/** A call earns comps when it's right (graded as at the Coach Table), never for winning. */
export function climbDecide(run: ClimbRun, choice: Choice): { run: ClimbRun; call: CallResult } {
  const { session, call } = decide(run.session, choice);
  const earned = call.verdict === 'right' ? COMPS_PER_CALL : 0;
  return { run: { ...run, session, comps: run.comps + earned, compsEarned: run.compsEarned + earned }, call };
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
  const floor = floorOf(run);
  const broke = run.session.bank < FULL_HAND;
  if (run.handsPlayed < floor.hands && !broke) return run;
  if (run.session.bank < floor.quota) return { ...run, phase: 'failed' };
  const cleared = {
    ...run,
    floorsCleared: run.floorsCleared + 1,
    comps: run.comps + CLEAR_BONUS,
    compsEarned: run.compsEarned + CLEAR_BONUS,
  };
  const next = FLOORS[run.floor + 1];
  if (!next?.playable) return { ...cleared, phase: 'cleared' };
  return { ...cleared, phase: 'shop', floor: run.floor + 1, bought: [], effects: NO_EFFECTS };
}
