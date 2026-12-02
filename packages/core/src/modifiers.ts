/**
 * High-Limit Climb power-ups (brief §6 Comp Shop, guardrail 4). Climb only.
 *
 * A modifier changes PAYOUTS or INFORMATION, never the cards: this module maps
 * stakes and hand scores to payouts and nothing else. It never sees a deck, a
 * seed or an RNG, so a floor deals the same cards whatever the player bought
 * (tested in modifiers.test.ts). Coach Table, Heat Check and Regulars' Pit never
 * call it; they settle with the pure rules.
 */

import type { HandCategory } from './evaluator';
import { DEFAULT_PAY_TABLES, TRIPS_PAY_TABLE, settle, type BetResult, type PayTable, type SettleInput, type Settlement } from './rules';

export const MODIFIER_IDS = ['dealerStumbles', 'insurance4x', 'hotTrips'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];

export interface ModifierInfo {
  readonly name: string;
  /** One plain sentence about what it does, for the shop card. */
  readonly effect: string;
}

export const MODIFIERS: Readonly<Record<ModifierId, ModifierInfo>> = Object.freeze({
  dealerStumbles: { name: 'DEALER STUMBLES', effect: "When the dealer doesn't qualify, your Ante pays 1:1 instead of pushing." },
  insurance4x: { name: '4X INSURANCE', effect: 'Your first lost 4x Play bet comes back at half.' },
  hotTrips: { name: 'HOT TRIPS', effect: 'Every Trips line pays one more: three of a kind pays 4:1.' },
});

/** 4x Insurance gives back this share of the lost Play bet. */
export const INSURANCE_REFUND = 0.5;

/** Hot Trips: +1 on every line of the Trips table (3:1 becomes 4:1 ... 50:1 becomes 51:1). Nothing new pays. */
export const HOT_TRIPS_PAY_TABLE: PayTable = Object.freeze(
  Object.fromEntries(
    Object.entries(TRIPS_PAY_TABLE).map(([cat, odds]) => [Number(cat) as HandCategory, odds + 1]),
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
  const base = on('hotTrips') ? settle({ ...input, tables: { ...DEFAULT_PAY_TABLES, trips: HOT_TRIPS_PAY_TABLE } }) : pure;

  // Dealer Stumbles: an Ante that pushed only because the dealer didn't qualify (a win or a loss, not a
  // fold or a tie) pays 1:1 instead.
  let ante: BetResult = base.ante;
  if (on('dealerStumbles') && !base.dealerQualifies && (base.outcome === 'win' || base.outcome === 'lose')) {
    ante = { stake: base.ante.stake, outcome: 'win', net: base.ante.stake };
  }
  const stumbleGain = ante.net - base.ante.net;

  let play: BetResult = base.play;
  let refund = 0;
  let next = effects;
  if (on('insurance4x') && !effects.insuranceUsed && input.play === 4 && base.play.outcome === 'lose') {
    refund = base.play.stake * INSURANCE_REFUND;
    play = { ...base.play, net: base.play.net + refund };
    next = { ...effects, insuranceUsed: true };
  }

  const changedBy = MODIFIER_IDS.filter((id) => {
    if (id === 'dealerStumbles') return stumbleGain > 0;
    if (id === 'hotTrips') return base.trips.net !== pure.trips.net;
    return refund > 0;
  });
  return { settlement: { ...base, ante, play, net: base.net + stumbleGain + refund, refund, changedBy }, effects: next };
}
