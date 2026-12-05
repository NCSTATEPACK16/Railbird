/**
 * High-Limit Climb rules (brief §6): the four floors, their quotas and when a floor ends, plus the Comp
 * Shop prices. Pure data and arithmetic on chip counts; the cards come from the hand machine as anywhere
 * else, and nothing here sees a deck or an RNG.
 *
 * Balance (docs/specs/2026-12-02-climb-floors.md §5): quotas are set with packages/tools/climb so a
 * basic-strategy player who buys nothing clears each floor, once reached, at the target rate.
 */

import type { ModifierId } from './modifiers';

export type FloorId = 'tunica' | 'atlanticCity' | 'vegas' | 'monaco';

export interface FloorDef {
  readonly id: FloorId;
  readonly name: string;
  readonly hands: number;
  /** Chips needed at the end of the floor. */
  readonly quota: number;
  /** Share of basic-strategy players (nothing bought) who should clear it once there; the quota is tuned to it. */
  readonly targetClearRate: number;
}

export const FLOORS: readonly FloorDef[] = Object.freeze([
  Object.freeze({ id: 'tunica', name: 'TUNICA', hands: 12, quota: 450, targetClearRate: 0.64 }),
  Object.freeze({ id: 'atlanticCity', name: 'ATLANTIC CITY', hands: 14, quota: 550, targetClearRate: 0.55 }),
  Object.freeze({ id: 'vegas', name: 'VEGAS', hands: 16, quota: 710, targetClearRate: 0.45 }),
  Object.freeze({ id: 'monaco', name: 'MONACO', hands: 18, quota: 940, targetClearRate: 0.35 }),
] as const satisfies readonly FloorDef[]);

export const CLIMB_START_CHIPS = 500;
export const CLIMB_ANTE = 10;
/** Ante + Blind + a 4x Play bet: a bank below this can't play a hand, so the floor ends. */
export const FULL_HAND_CHIPS = 6 * CLIMB_ANTE;
export const WELCOME_COMPS = 12;
export const COMPS_PER_CALL = 1;
export const CLEAR_BONUS = 5;

export type FloorStatus = 'playing' | 'cleared' | 'failed';

/** Where a floor stands after `handsPlayed` hands with `bank` chips not on the felt. */
export function floorStatus(floor: FloorDef, handsPlayed: number, bank: number): FloorStatus {
  if (handsPlayed < floor.hands && bank >= FULL_HAND_CHIPS) return 'playing';
  return bank >= floor.quota ? 'cleared' : 'failed';
}

/** The floor after a cleared one, or null when Monaco is cleared and the run with it. */
export function nextFloorIndex(index: number): number | null {
  return index + 1 < FLOORS.length ? index + 1 : null;
}

// ---------------------------------------------------------------- Comp Shop prices

/** S7's rate: Dealer Stumbles costs 8 comps for about 1.7 Antes of value a 12-hand floor. */
export const COMPS_PER_ANTE = 8 / 1.7;
export const MIN_PRICE = 2;

/**
 * Measured value of each power-up to a basic-strategy player, in Antes over a 12-hand floor (Tunica). Hot
 * Trips is with Trips on. Sources: the S7 spec, and this spec §5 for Peek and Whisper.
 */
export const MEASURED_VALUE: Readonly<Record<ModifierId, number>> = Object.freeze({
  dealerStumbles: 1.7,
  insurance4x: 1.7,
  hotTrips: 1.8,
  peek: 0.5,
  whisper: 0.003,
});

/** Comps for a power-up worth `antes` a floor, at S7's rate, never under MIN_PRICE. */
export function priceFor(antes: number): number {
  return Math.max(MIN_PRICE, Math.round(antes * COMPS_PER_ANTE));
}

/**
 * Hot Trips is the one exception to priceFor (8): S7 set it at 6, because it only pays with Trips on and
 * Trips' swing lowers the chance of making the quota.
 */
export const PRICES: Readonly<Record<ModifierId, number>> = Object.freeze({
  dealerStumbles: priceFor(MEASURED_VALUE.dealerStumbles),
  insurance4x: priceFor(MEASURED_VALUE.insurance4x),
  hotTrips: 6,
  peek: priceFor(MEASURED_VALUE.peek),
  whisper: priceFor(MEASURED_VALUE.whisper),
});
