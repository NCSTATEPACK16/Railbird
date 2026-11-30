/**
 * Card encoding for dealer hold'em.
 *
 * A card is an integer 0..51 equal to `rank * 4 + suit`:
 * - rank 0..12 = 2, 3, 4, 5, 6, 7, 8, 9, T, J, Q, K, A
 * - suit 0..3  = spades, hearts, diamonds, clubs
 *
 * This matches the evaluator's native encoding, so hot loops never convert.
 */

export type Card = number;
export type Rank = number;
export type Suit = 0 | 1 | 2 | 3;

export const RANK_CHARS = '23456789TJQKA';
export const SUIT_CHARS = 'shdc';

export function makeCard(rank: Rank, suit: Suit): Card {
  return rank * 4 + suit;
}

export function rankOf(card: Card): Rank {
  return card >> 2;
}

export function suitOf(card: Card): Suit {
  return (card & 3) as Suit;
}

export function isCard(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < 52;
}

export function parseCard(text: string): Card {
  const rank = text.length === 2 ? RANK_CHARS.indexOf(text.charAt(0)) : -1;
  const suit = text.length === 2 ? SUIT_CHARS.indexOf(text.charAt(1)) : -1;
  if (rank < 0 || suit < 0) {
    throw new Error(`Not a card: "${text}" (expected rank 2-9TJQKA then suit shdc, e.g. "Ah")`);
  }
  return makeCard(rank, suit as Suit);
}

export function parseCards(text: string): Card[] {
  return text.split(' ').filter((t) => t !== '').map(parseCard);
}

export function cardToString(card: Card): string {
  if (!isCard(card)) throw new Error(`Not a card: ${card}`);
  return RANK_CHARS.charAt(rankOf(card)) + SUIT_CHARS.charAt(suitOf(card));
}

export const FULL_DECK: readonly Card[] = Object.freeze(Array.from({ length: 52 }, (_, i) => i));

/** The live cards in ascending order, for EV callers that enumerate unseen cards. */
export function deckWithout(dead: readonly Card[]): Card[] {
  const out = new Set<Card>();
  for (const c of dead) {
    if (!isCard(c)) throw new Error(`Not a card: ${c}`);
    out.add(c);
  }
  return FULL_DECK.filter((c) => !out.has(c));
}
