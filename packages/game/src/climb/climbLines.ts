// Artie's lines for the High-Limit Climb and the Comp Shop. This game only: floors are the brief's city
// names, comps are earned only, and nothing talks about real money or real casinos.
import { rankOf, suitOf, type Card, type ModifiedSettlement, type ModifierId, type PayoutModifierId } from '@railbird/core';

export const CLIMB_MISC = {
  shop: (floor: string, comps: number) => `Comp Shop. ${comps} comps to spend before ${floor}. Each buy lasts one floor.`,
  floor: (floor: string, hands: number, quota: number) => `${floor}: ${hands} hands. End with ${quota} chips or the run is over.`,
  floorCleared: (floor: string, next: string) => `${floor} cleared! Plus 5 comps. Shop, then on to ${next}.`,
  runCleared: 'Monaco cleared! That is the whole climb. Your record is saved.',
  failed: 'Short of the quota. The run ends here, but your best floor is saved.',
  short: (need: number) => `You need ${need} more comps for that one.`,
  owned: 'You already have that one for this floor.',
  comps: 'Comps come from right calls, not from wins.',
} as const;

/**
 * The honest value of each power-up in this game, measured with basic strategy over a 12-hand floor (S7
 * spec, and docs/specs/2026-12-02-climb-floors.md §5 for Peek and the Whisper).
 */
export const VALUE_LINES: Readonly<Record<ModifierId, string>> = {
  dealerStumbles: "When the dealer doesn't qualify, your Ante pays instead of pushing. Worth about 1.7 Antes a floor.",
  insurance4x: 'Half back on your first lost 4X bet. Worth about 1.7 Antes a floor.',
  hotTrips: 'Every Trips line pays one more, but only with Trips on. Then it is worth about 1.8 Antes a floor.',
  peek: "Check before the flop and you'll see one of Dolly's cards, 3 times. Used well, about 0.5 Antes a floor.",
  whisper: 'The exact EVs, 5 times. By the book it adds almost nothing in chips. It shows you why each call is right.',
};

const CHANGED: Readonly<Record<PayoutModifierId, (st: ModifiedSettlement) => string>> = {
  dealerStumbles: () => "Stumbles! The dealer didn't qualify, so your Ante paid 1:1.",
  insurance4x: (st) => `4X Insurance: ${st.refund} chips back.`,
  hotTrips: (st) => `Hot Trips paid ${st.trips.net} on your Trips.`,
};

/** What the floor's power-ups did this hand, or null when they changed nothing. */
export function changedLine(st: ModifiedSettlement): string | null {
  if (st.changedBy.length === 0) return null;
  return st.changedBy.map((id) => CHANGED[id](st)).join(' ');
}

const RANKS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs']; // core's suit order: s h d c

export const cardName = (c: Card): string => `${RANKS[rankOf(c)]} of ${SUITS[suitOf(c)]}`;

/** Peek, at the flop: what Dolly shows. */
export const peekLine = (c: Card, left: number): string =>
  `Peek: Dolly shows you the ${cardName(c)}. ${left === 0 ? 'That was your last peek.' : `${left} more this floor.`}`;

const signed = (x: number) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(2)}`;

export type WhisperChoice = { readonly label: string; readonly ev: number };

const whisperEvs = (choices: readonly WhisperChoice[]) => choices.map((c) => `${c.label} ${signed(c.ev)}`).join(', ');
const whispersAfter = (left: number) => (left === 1 ? 'Last one.' : `${left - 1} more after this.`);

/** Coach's Whisper: the exact EV of each choice, in Antes, before the call. */
export function whisperLine(choices: readonly WhisperChoice[], left: number): string {
  return `Whisper: ${whisperEvs(choices)} Antes. ${whispersAfter(left)}`;
}

/** The flop of a peek hand with the Whisper on: both in one bubble, so neither hides the other. */
export function peekWhisperLine(card: Card, choices: readonly WhisperChoice[], left: number): string {
  return `Dolly shows the ${cardName(card)}. Whisper: ${whisperEvs(choices)} Antes. ${whispersAfter(left)}`;
}

export function allClimbLines(): string[] {
  const sample = { refund: 20, trips: { net: 40 } } as ModifiedSettlement;
  return [
    CLIMB_MISC.shop('ATLANTIC CITY', 120),
    CLIMB_MISC.floor('ATLANTIC CITY', 18, 1450),
    CLIMB_MISC.floorCleared('ATLANTIC CITY', 'MONACO'),
    CLIMB_MISC.runCleared,
    CLIMB_MISC.failed,
    CLIMB_MISC.short(12),
    CLIMB_MISC.owned,
    CLIMB_MISC.comps,
    ...Object.values(VALUE_LINES),
    ...Object.values(CHANGED).map((f) => f(sample)),
    changedLine({ ...sample, changedBy: ['insurance4x', 'hotTrips'] })!,
    peekLine(35, 2),
    peekLine(12, 0),
    whisperLine([{ label: 'BET 2X', ev: -1.234 }, { label: 'CHECK', ev: -0.987 }], 5),
    whisperLine([{ label: 'BET 4X', ev: 0.5 }, { label: 'CHECK', ev: 0.25 }], 1),
    // The longest card name (queen of diamonds) with the longest flop choices.
    peekWhisperLine(42, [{ label: 'BET 2X', ev: -1.234 }, { label: 'CHECK', ev: -10.987 }], 5),
  ];
}
