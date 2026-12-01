// The Regulars' Pit AI seats (brief §6): fixed, readable strategies, so the player can watch what each
// style costs over time. Pure functions of the cards; the rules and payouts stay in @railbird/core.
import {
  HandCategory,
  categoryOf,
  evaluateHand,
  rankOf,
  riverFeatures,
  suitOf,
  type Card,
  type PlayDecision,
} from '@railbird/core';

export type RegularId = 'frank' | 'nora' | 'trixie';

export interface Regular {
  readonly id: RegularId;
  /** The name tag on the bust. */
  readonly name: string;
  readonly title: string;
  /** One readable line: how this regular plays. */
  readonly style: string;
  /** Bets Trips every hand (one unit, the table max). */
  readonly trips: boolean;
  /** Bet 4x preflop? */
  preflop(hole: readonly Card[]): boolean;
  /** Bet 2x on the flop (after checking preflop)? */
  flop(hole: readonly Card[], flop: readonly Card[]): boolean;
  /** Bet 1x on the river (after checking twice)? Otherwise fold. */
  river(hole: readonly Card[], board: readonly Card[]): boolean;
}

// Ranks: 0 = 2 … 7 = 9, 8 = T, 9 = J, 10 = Q, 11 = K, 12 = A.
const R9 = 7;
const RJ = 9;
const RQ = 10;
const RK = 11;
const RA = 12;

const hi = (h: readonly Card[]) => Math.max(rankOf(h[0]!), rankOf(h[1]!));
const lo = (h: readonly Card[]) => Math.min(rankOf(h[0]!), rankOf(h[1]!));
const pocketPair = (h: readonly Card[]) => rankOf(h[0]!) === rankOf(h[1]!);
const suited = (h: readonly Card[]) => suitOf(h[0]!) === suitOf(h[1]!);
const category = (cards: readonly Card[]) => categoryOf(evaluateHand(cards));
/** A pair (or better) that uses a hole card: a pocket pair, or a hole card matching the board. */
const ownPair = (h: readonly Card[], board: readonly Card[]) =>
  pocketPair(h) || h.some((x) => board.some((b) => rankOf(b) === rankOf(x)));
const fourFlush = (cards: readonly Card[]) =>
  [0, 1, 2, 3].some((s) => cards.filter((c) => suitOf(c) === s).length >= 4);
/** The best category of the board's own ranks (3 cards: high card, pair or trips). */
function boardCategory(board: readonly Card[]): HandCategory {
  const counts = new Map<number, number>();
  for (const c of board) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  const max = Math.max(...counts.values());
  return max >= 3 ? HandCategory.ThreeOfAKind : max === 2 ? HandCategory.Pair : HandCategory.HighCard;
}

const FRANK: Regular = {
  id: 'frank',
  name: 'FRANK',
  title: '4X FRANK',
  style: '4x any pair, face card, ace or suited cards. Never folds.',
  trips: false,
  preflop: (h) => pocketPair(h) || hi(h) >= RJ || suited(h),
  flop: (h, f) => ownPair(h, f) || fourFlush([...h, ...f]),
  river: () => true,
};

const NORA: Regular = {
  id: 'nora',
  name: 'NORA',
  title: 'NIT NORA',
  style: 'Plays only premium hands and folds the rest.',
  trips: false,
  preflop: (h) => {
    if (pocketPair(h)) return lo(h) >= R9;
    if (hi(h) === RA) return lo(h) >= RQ || (suited(h) && lo(h) === RJ);
    return hi(h) === RK && lo(h) === RQ && suited(h);
  },
  flop: (h, f) => {
    const cat = category([...h, ...f]);
    return cat >= HandCategory.TwoPair && cat > boardCategory(f);
  },
  river: (h, b) => riverFeatures(h, b).hidden,
};

const TRIXIE: Regular = {
  id: 'trixie',
  name: 'TRIXIE',
  title: 'TRIPS TRIXIE',
  style: 'Trips every hand. Plays any pair, any ace, any suited cards.',
  trips: true,
  preflop: (h) => pocketPair(h) || hi(h) === RA || suited(h),
  flop: (h, f) => category([...h, ...f]) >= HandCategory.Pair || fourFlush([...h, ...f]),
  river: (h, b) => category([...h, ...b]) >= HandCategory.Pair || hi(h) === RA,
};

export const REGULARS: readonly Regular[] = Object.freeze([FRANK, NORA, TRIXIE]);

export function regular(id: RegularId): Regular {
  return REGULARS.find((r) => r.id === id)!;
}

/** One regular's whole hand, decided street by street from the cards. */
export interface SeatPlay {
  readonly preflop: 'bet4x' | 'check';
  /** null when there was no flop decision (a preflop 4x). */
  readonly flop: 'bet2x' | 'check' | null;
  /** null when there was no river decision. */
  readonly river: 'bet1x' | 'fold' | null;
  readonly play: PlayDecision;
  readonly trips: boolean;
}

export function seatPlay(r: Regular, hole: readonly Card[], board: readonly Card[]): SeatPlay {
  const trips = r.trips;
  if (r.preflop(hole)) return { preflop: 'bet4x', flop: null, river: null, play: 4, trips };
  if (r.flop(hole, board.slice(0, 3))) return { preflop: 'check', flop: 'bet2x', river: null, play: 2, trips };
  const call = r.river(hole, board);
  return { preflop: 'check', flop: 'check', river: call ? 'bet1x' : 'fold', play: call ? 1 : 'fold', trips };
}
