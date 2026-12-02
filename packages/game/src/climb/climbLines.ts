// Artie's lines for the High-Limit Climb and the Comp Shop. This game only: floors are the brief's city
// names, comps are earned only, and nothing talks about real money or real casinos.
import type { ModifiedSettlement, ModifierId } from '@railbird/core';

export const CLIMB_MISC = {
  shop: (floor: string, comps: number) => `Comp Shop. ${comps} comps to spend before ${floor}. Each buy lasts one floor.`,
  floor: (floor: string, hands: number, quota: number) => `${floor}: ${hands} hands. End with ${quota} chips or the run is over.`,
  cleared: (floor: string) => `${floor} cleared! The next floor opens in a later build.`,
  failed: 'Short of the quota. The run ends here, but your best floor is saved.',
  short: (need: number) => `You need ${need} more comps for that one.`,
  owned: 'You already have that one for this floor.',
  comps: 'Comps come from right calls, not from wins.',
} as const;

/** The honest value of each power-up in this game, measured with basic strategy (see the S7 spec). */
export const VALUE_LINES: Readonly<Record<ModifierId, string>> = {
  dealerStumbles: "When the dealer doesn't qualify, your Ante pays instead of pushing. Worth about 1.7 Antes a floor.",
  insurance4x: 'Half back on your first lost 4X bet. Worth about 1.7 Antes a floor.',
  hotTrips: 'Every Trips line pays one more, but only with Trips on. Then it is worth about 1.8 Antes a floor.',
};

const CHANGED: Readonly<Record<ModifierId, (st: ModifiedSettlement) => string>> = {
  dealerStumbles: () => "Stumbles! The dealer didn't qualify, so your Ante paid 1:1.",
  insurance4x: (st) => `4X Insurance: ${st.refund} chips back.`,
  hotTrips: (st) => `Hot Trips paid ${st.trips.net} on your Trips.`,
};

/** What the floor's power-ups did this hand, or null when they changed nothing. */
export function changedLine(st: ModifiedSettlement): string | null {
  if (st.changedBy.length === 0) return null;
  return st.changedBy.map((id) => CHANGED[id](st)).join(' ');
}

export function allClimbLines(): string[] {
  const sample = { refund: 20, trips: { net: 40 } } as ModifiedSettlement;
  return [
    CLIMB_MISC.shop('ATLANTIC CITY', 120),
    CLIMB_MISC.floor('ATLANTIC CITY', 12, 450),
    CLIMB_MISC.cleared('ATLANTIC CITY'),
    CLIMB_MISC.failed,
    CLIMB_MISC.short(12),
    CLIMB_MISC.owned,
    CLIMB_MISC.comps,
    ...Object.values(VALUE_LINES),
    ...Object.values(CHANGED).map((f) => f(sample)),
    changedLine({ ...sample, changedBy: ['insurance4x', 'hotTrips'] })!,
  ];
}
