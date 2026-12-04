/**
 * High-Limit Climb power-ups (brief §6 Comp Shop, guardrail 4). Climb only.
 *
 * A modifier changes PAYOUTS or INFORMATION, never the cards: this module maps
 * stakes and hand scores to payouts, and counts the information power-ups (Peek,
 * Coach's Whisper) down, and nothing else. It never sees a deck, a
 * seed or an RNG, so a floor deals the same cards whatever the player bought
 * (tested in modifiers.test.ts). Coach Table, Heat Check and Regulars' Pit never
 * call it; they settle with the pure rules.
 */

import type { HandCategory } from './evaluator';
import { DEFAULT_PAY_TABLES, TRIPS_PAY_TABLE, settle, type BetResult, type PayTable, type SettleInput, type Settlement } from './rules';

export const MODIFIER_IDS = ['dealerStumbles', 'insurance4x', 'hotTrips', 'peek', 'whisper'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];
/** The power-ups that change payouts (settleModified); the rest change only what the player sees. */
export const PAYOUT_MODIFIERS = ['dealerStumbles', 'insurance4x', 'hotTrips'] as const satisfies readonly ModifierId[];
export type PayoutModifierId = (typeof PAYOUT_MODIFIERS)[number];
export const INFO_MODIFIERS = ['peek', 'whisper'] as const satisfies readonly ModifierId[];

/** Peek: hands a floor on which the dealer shows a hole card at the flop. */
export const PEEK_HANDS = 3;
/** Coach's Whisper: decisions a floor that come with the exact EV of each choice. */
export const WHISPER_DECISIONS = 5;

export interface ModifierInfo {
  readonly name: string;
  /** One plain sentence about what it does, for the shop card. */
  readonly effect: string;
}

export const MODIFIERS: Readonly<Record<ModifierId, ModifierInfo>> = Object.freeze({
  dealerStumbles: { name: 'DEALER STUMBLES', effect: "When the dealer doesn't qualify, your Ante pays 1:1 instead of pushing." },
  insurance4x: { name: '4X INSURANCE', effect: 'Your first lost 4x Play bet comes back at half.' },
  hotTrips: { name: 'HOT TRIPS', effect: 'Every Trips line pays one more: three of a kind pays 4:1.' },
  peek: { name: 'PEEK', effect: 'On 3 hands you check, Dolly shows you one of her cards at the flop.' },
  whisper: { name: "COACH'S WHISPER", effect: 'Artie tells you the exact EV of both choices for your next 5 decisions.' },
});

/** 4x Insurance gives back this share of the lost Play bet. */
export const INSURANCE_REFUND = 0.5;

/** Hot Trips: +1 on every line of the Trips table (3:1 becomes 4:1 ... 50:1 becomes 51:1). Nothing new pays. */
export const HOT_TRIPS_PAY_TABLE: PayTable = Object.freeze(
  Object.fromEntries(
    Object.entries(TRIPS_PAY_TABLE).map(([cat, odds]) => [Number(cat) as HandCategory, odds + 1]),
  ) as PayTable,
);

/** What the player bought for this floor, and what of it is left. */
export interface FloorEffects {
  readonly active: readonly ModifierId[];
  readonly insuranceUsed: boolean;
  /** Peeks left this floor (0 without Peek). */
  readonly peeksLeft: number;
  /** Whispered decisions left this floor (0 without Coach's Whisper). */
  readonly whispersLeft: number;
}

export const NO_EFFECTS: FloorEffects = Object.freeze({ active: Object.freeze([]), insuranceUsed: false, peeksLeft: 0, whispersLeft: 0 });

/** One of each modifier, in shop order, with nothing used yet: the start of a floor. */
export function floorEffects(bought: readonly ModifierId[]): FloorEffects {
  return {
    active: MODIFIER_IDS.filter((id) => bought.includes(id)),
    insuranceUsed: false,
    peeksLeft: bought.includes('peek') ? PEEK_HANDS : 0,
    whispersLeft: bought.includes('whisper') ? WHISPER_DECISIONS : 0,
  };
}

/**
 * Peek is spent when the player checks before the flop: one if any are left. Information only: the caller
 * shows the dealer's first hole card, the card already dealt, from the flop on.
 */
export function takePeek(effects: FloorEffects): { effects: FloorEffects; peek: boolean } {
  if (effects.peeksLeft <= 0) return { effects, peek: false };
  return { effects: { ...effects, peeksLeft: effects.peeksLeft - 1 }, peek: true };
}

/** A decision was made with Coach's Whisper on: spends one if any are left. */
export function takeWhisper(effects: FloorEffects): { effects: FloorEffects; whisper: boolean } {
  if (effects.whispersLeft <= 0) return { effects, whisper: false };
  return { effects: { ...effects, whispersLeft: effects.whispersLeft - 1 }, whisper: true };
}

export type ModifiedInput = Omit<SettleInput, 'tables' | 'qualifier'>;

export interface ModifiedSettlement extends Settlement {
  /** Chips 4x Insurance gave back this hand (already in play.net and net). */
  readonly refund: number;
  /** The modifiers that changed this hand's result, in shop order. */
  readonly changedBy: readonly PayoutModifierId[];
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

  const changed: Record<PayoutModifierId, boolean> = {
    dealerStumbles: stumbleGain > 0,
    insurance4x: refund > 0,
    hotTrips: base.trips.net !== pure.trips.net,
  };
  const changedBy = PAYOUT_MODIFIERS.filter((id) => changed[id]);
  return { settlement: { ...base, ante, play, net: base.net + stumbleGain + refund, refund, changedBy }, effects: next };
}
