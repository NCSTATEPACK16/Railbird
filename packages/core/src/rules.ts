/**
 * Dealer hold'em rules: pay tables, dealer qualification and settle().
 * See PROJECT_BRIEF §4. Tables are data so payout modifiers can swap them.
 */

import { HandCategory, MAX_SCORE, categoryFloor, categoryOf, type HandScore } from './evaluator';

/** Odds to 1 by hand category. A missing category is the table's "else" case. */
export type PayTable = Readonly<Partial<Record<HandCategory, number>>>;

export interface PayTables {
  readonly blind: PayTable;
  readonly trips: PayTable;
}

/** Below a straight the Blind pushes on a win. */
export const BLIND_PAY_TABLE: PayTable = Object.freeze({
  [HandCategory.RoyalFlush]: 500,
  [HandCategory.StraightFlush]: 50,
  [HandCategory.FourOfAKind]: 10,
  [HandCategory.FullHouse]: 3,
  [HandCategory.Flush]: 1.5,
  [HandCategory.Straight]: 1,
});

/** Below three of a kind the Trips bet loses. */
export const TRIPS_PAY_TABLE: PayTable = Object.freeze({
  [HandCategory.RoyalFlush]: 50,
  [HandCategory.StraightFlush]: 40,
  [HandCategory.FourOfAKind]: 30,
  [HandCategory.FullHouse]: 9,
  [HandCategory.Flush]: 7,
  [HandCategory.Straight]: 4,
  [HandCategory.ThreeOfAKind]: 3,
});

export const DEFAULT_PAY_TABLES: PayTables = Object.freeze({
  blind: BLIND_PAY_TABLE,
  trips: TRIPS_PAY_TABLE,
});

/** The dealer needs a pair or better. */
export const DEALER_QUALIFIER: HandCategory = HandCategory.Pair;

/** The lowest qualifying dealer score under the pure rules (the lowest pair). */
export const DEALER_QUALIFIER_SCORE: HandScore = categoryFloor(DEALER_QUALIFIER);

/** `qualifier` is the lowest score that qualifies; only Climb modifiers pass one (see modifiers.ts). */
export function dealerQualifies(dealer: HandScore, qualifier: HandScore = DEALER_QUALIFIER_SCORE): boolean {
  return dealer >= qualifier;
}

export type PreflopMultiple = 3 | 4;
export type PlayMultiple = 1 | 2 | 3 | 4;
export type PlayDecision = PlayMultiple | 'fold';

export interface SettleInput {
  /** Ante stake; the Blind always equals it. */
  readonly ante: number;
  /** Trips stake; 0 means no Trips bet. */
  readonly trips: number;
  readonly play: PlayDecision;
  readonly player: HandScore;
  readonly dealer: HandScore;
  readonly tables?: PayTables | undefined;
  /**
   * The lowest dealer score that qualifies. Omit it for the pure rules (a pair or better);
   * only High-Limit Climb modifiers set it.
   */
  readonly qualifier?: HandScore | undefined;
}

export type BetOutcome = 'win' | 'lose' | 'push' | 'none';

export interface BetResult {
  readonly stake: number;
  readonly outcome: BetOutcome;
  /** Profit: +stake × odds on a win, −stake on a loss, 0 on a push or no bet. */
  readonly net: number;
}

export type HandOutcome = 'win' | 'lose' | 'tie' | 'fold';

export interface Settlement {
  readonly outcome: HandOutcome;
  readonly dealerQualifies: boolean;
  readonly playerCategory: HandCategory;
  readonly dealerCategory: HandCategory;
  readonly ante: BetResult;
  readonly blind: BetResult;
  readonly play: BetResult;
  readonly trips: BetResult;
  /** Sum of the four nets. */
  readonly net: number;
}

const win = (stake: number, odds: number): BetResult => ({ stake, outcome: 'win', net: stake * odds });
const lose = (stake: number): BetResult => ({ stake, outcome: 'lose', net: -stake });
const push = (stake: number): BetResult => ({ stake, outcome: 'push', net: 0 });
const NO_BET: BetResult = Object.freeze({ stake: 0, outcome: 'none', net: 0 });

/** Throws unless the stakes are valid: Ante finite and > 0, Trips finite and >= 0. */
export function assertStakes(ante: number, trips: number): void {
  if (!Number.isFinite(ante) || ante <= 0) throw new RangeError(`Ante must be a positive number, got ${ante}`);
  if (!Number.isFinite(trips) || trips < 0) throw new RangeError(`Trips must be 0 or more, got ${trips}`);
}

function assertScore(name: string, score: HandScore): void {
  if (!Number.isInteger(score) || score < 1 || score > MAX_SCORE) {
    throw new RangeError(`${name} is not a hand score: ${score}`);
  }
}

export function settle(input: SettleInput): Settlement {
  const { ante, trips, play, player, dealer } = input;
  const tables = input.tables ?? DEFAULT_PAY_TABLES;
  assertStakes(ante, trips);
  assertScore('player', player);
  assertScore('dealer', dealer);
  const qualifier = input.qualifier ?? DEALER_QUALIFIER_SCORE;
  assertScore('qualifier', qualifier);
  if (play !== 'fold' && ![1, 2, 3, 4].includes(play)) {
    throw new RangeError(`Play must be 1-4 or 'fold', got ${String(play)}`);
  }

  const playerCategory = categoryOf(player);
  const dealerCategory = categoryOf(dealer);
  const qualifies = dealerQualifies(dealer, qualifier);

  // Trips resolves on the player's hand alone, whatever happens in the main game.
  const tripsOdds = tables.trips[playerCategory];
  const tripsResult = trips === 0 ? NO_BET : tripsOdds === undefined ? lose(trips) : win(trips, tripsOdds);

  let outcome: HandOutcome;
  let anteResult: BetResult;
  let blindResult: BetResult;
  let playResult: BetResult;

  if (play === 'fold') {
    outcome = 'fold';
    anteResult = lose(ante);
    blindResult = lose(ante);
    playResult = NO_BET;
  } else {
    const playStake = play * ante;
    if (player > dealer) {
      outcome = 'win';
      anteResult = qualifies ? win(ante, 1) : push(ante);
      const blindOdds = tables.blind[playerCategory];
      blindResult = blindOdds === undefined ? push(ante) : win(ante, blindOdds);
      playResult = win(playStake, 1);
    } else if (player < dealer) {
      outcome = 'lose';
      anteResult = qualifies ? lose(ante) : push(ante);
      blindResult = lose(ante);
      playResult = lose(playStake);
    } else {
      outcome = 'tie';
      anteResult = push(ante);
      blindResult = push(ante);
      playResult = push(playStake);
    }
  }

  return {
    outcome,
    dealerQualifies: qualifies,
    playerCategory,
    dealerCategory,
    ante: anteResult,
    blind: blindResult,
    play: playResult,
    trips: tripsResult,
    net: anteResult.net + blindResult.net + playResult.net + tripsResult.net,
  };
}
