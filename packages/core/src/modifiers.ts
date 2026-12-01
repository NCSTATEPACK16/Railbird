/**
 * High-Limit Climb power-ups (brief §6 Comp Shop, guardrail 4). Climb only.
 *
 * A modifier changes PAYOUTS or INFORMATION, never the cards: this module maps
 * stakes and hand scores to payouts and nothing else. It never sees a deck, a
 * seed or an RNG, so a floor deals the same cards whatever the player bought
 * (tested in modifiers.test.ts). Coach Table, Heat Check and Regulars' Pit never
 * call it; they settle with the pure rules.
 */

import { makeCard } from './cards';
import { HandCategory, evaluateHand, type HandScore } from './evaluator';
import { DEFAULT_PAY_TABLES, TRIPS_PAY_TABLE, settle, type BetResult, type PayTable, type SettleInput, type Settlement } from './rules';

export const MODIFIER_IDS = ['dealerStumbles', 'insurance4x', 'hotTrips'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];

export interface ModifierInfo {
  readonly name: string;
  /** One plain sentence about what it does, for the shop card. */
  readonly effect: string;
}

export const MODIFIERS: Readonly<Record<ModifierId, ModifierInfo>> = Object.freeze({
  dealerStumbles: { name: 'DEALER STUMBLES', effect: 'The dealer needs a pair of 4s or better to qualify.' },
  insurance4x: { name: '4X INSURANCE', effect: 'Your first lost 4x Play bet comes back at half.' },
  hotTrips: { name: 'HOT TRIPS', effect: 'Trips pays one tier higher: three of a kind pays 4:1.' },
});

/** Dealer Stumbles: the lowest pair of 4s (4-4-5-3-2) is the new qualifier. */
export const STUMBLE_QUALIFIER: HandScore = evaluateHand([
  makeCard(2, 0),
  makeCard(2, 1),
  makeCard(3, 2),
  makeCard(1, 3),
  makeCard(0, 0),
]);

/** 4x Insurance gives back this share of the lost Play bet. */
export const INSURANCE_REFUND = 0.5;

/** Hot Trips: each paying hand gets the next better hand's odds; the Royal, already on top, keeps its own. */
export const HOT_TRIPS_PAY_TABLE: PayTable = Object.freeze(
  Object.fromEntries(
    (Object.keys(TRIPS_PAY_TABLE).map(Number) as HandCategory[])
      .sort((a, b) => a - b)
      .map((cat, i, cats) => [cat, TRIPS_PAY_TABLE[cats[Math.min(i + 1, cats.length - 1)]!]!]),
  ) as PayTable,
);

/** What the player bought for this floor, and whether 4x Insurance has paid out yet. */
export interface FloorEffects {
  readonly active: readonly ModifierId[];
  readonly insuranceUsed: boolean;
}

export const NO_EFFECTS: FloorEffects = Object.freeze({ active: Object.freeze([]), insuranceUsed: false });

/** One of each modifier, in shop order, with the insurance unused: the start of a floor. */
export function floorEffects(bought: readonly ModifierId[]): FloorEffects {
  return { active: MODIFIER_IDS.filter((id) => bought.includes(id)), insuranceUsed: false };
}

export type ModifiedInput = Omit<SettleInput, 'tables' | 'qualifier'>;

export interface ModifiedSettlement extends Settlement {
  /** Chips 4x Insurance gave back this hand (already in play.net and net). */
  readonly refund: number;
  /** The modifiers that changed this hand's result, in shop order. */
  readonly changedBy: readonly ModifierId[];
}

/**
 * Settles one Climb hand with the floor's modifiers. With no modifiers it is exactly
 * settle() under the pure rules. Returns the effects for the next hand.
 */
export function settleModified(
  input: ModifiedInput,
  effects: FloorEffects,
): { settlement: ModifiedSettlement; effects: FloorEffects } {
  const on = (id: ModifierId) => effects.active.includes(id);
  const pure = settle(input);
  const base = settle({
    ...input,
    qualifier: on('dealerStumbles') ? STUMBLE_QUALIFIER : undefined,
    tables: on('hotTrips') ? { ...DEFAULT_PAY_TABLES, trips: HOT_TRIPS_PAY_TABLE } : undefined,
  });

  let play: BetResult = base.play;
  let refund = 0;
  let next = effects;
  if (on('insurance4x') && !effects.insuranceUsed && input.play === 4 && base.play.outcome === 'lose') {
    refund = base.play.stake * INSURANCE_REFUND;
    play = { ...base.play, net: base.play.net + refund };
    next = { ...effects, insuranceUsed: true };
  }

  const changedBy = MODIFIER_IDS.filter((id) => {
    // Only the Ante depends on the qualifier; on a fold or a tie it comes out the same either way.
    if (id === 'dealerStumbles') return base.ante.net !== pure.ante.net;
    if (id === 'hotTrips') return base.trips.net !== pure.trips.net;
    return refund > 0;
  });
  return { settlement: { ...base, play, net: base.net + refund, refund, changedBy }, effects: next };
}
