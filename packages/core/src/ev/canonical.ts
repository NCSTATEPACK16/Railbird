/**
 * Suit-canonical keys: deals that differ only by relabeling suits have the
 * same EV, so the flop cache (and the solver's close-call list) key on the
 * smallest relabeling.
 */

import { cardToString, makeCard, rankOf, suitOf, type Card, type Suit } from '../cards';

/** All 24 permutations of the four suits. */
export const SUIT_PERMUTATIONS: readonly (readonly Suit[])[] = (() => {
  const out: Suit[][] = [];
  const permute = (prefix: Suit[], rest: Suit[]): void => {
    if (rest.length === 0) out.push(prefix);
    rest.forEach((s, i) => permute([...prefix, s], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  permute([], [0, 1, 2, 3]);
  return out;
})();

const ascending = (a: number, b: number): number => a - b;

/**
 * The smallest suit relabeling of (hole | board), each group sorted, as text
 * such as "2s3s|4h5s6d". Cards keep their group: hole cards never mix with
 * board cards.
 */
export function canonicalKey(hole: readonly Card[], board: readonly Card[]): string {
  let best: Card[] | null = null;
  for (const perm of SUIT_PERMUTATIONS) {
    const map = (c: Card): Card => makeCard(rankOf(c), perm[suitOf(c)]!);
    const cand = [...hole.map(map).sort(ascending), ...board.map(map).sort(ascending)];
    if (best === null || lexLess(cand, best)) best = cand;
  }
  const text = best!.map(cardToString);
  return `${text.slice(0, hole.length).join('')}|${text.slice(hole.length).join('')}`;
}

function lexLess(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i]! < b[i]!;
  }
  return false;
}
