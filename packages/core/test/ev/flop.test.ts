import { describe, expect, it } from 'vitest';
import { deckWithout, makeCard, parseCards, rankOf, suitOf, type Card, type Suit } from '../../src/cards';
import { shuffledDeck } from '../../src/rng';
import { canonicalKey } from '../../src/ev/canonical';
import { flopEv, flopSums } from '../../src/ev/flop';
import { riverSums } from '../../src/ev/river';
import type { EvResult } from '../../src/ev/types';

const PERMS: Suit[][] = [];
(function permute(prefix: Suit[], rest: Suit[]) {
  if (rest.length === 0) PERMS.push(prefix);
  rest.forEach((s, i) => permute([...prefix, s], [...rest.slice(0, i), ...rest.slice(i + 1)]));
})([], [0, 1, 2, 3]);

const relabel = (cards: Card[], perm: Suit[]) => cards.map((c) => makeCard(rankOf(c), perm[suitOf(c)]!));

describe('canonicalKey', () => {
  it('is the same for all 24 suit relabelings', () => {
    expect(PERMS).toHaveLength(24);
    for (let seed = 1; seed <= 20; seed++) {
      const d = shuffledDeck(seed);
      const hole = d.slice(0, 2);
      const board = d.slice(2, 5);
      const key = canonicalKey(hole, board);
      for (const p of PERMS) expect(canonicalKey(relabel(hole, p), relabel(board, p))).toBe(key);
    }
  });

  it('ignores card order within the hole and within the board', () => {
    expect(canonicalKey(parseCards('Ks As'), parseCards('4h 2s 3s'))).toBe(
      canonicalKey(parseCards('As Ks'), parseCards('2s 3s 4h')),
    );
  });

  it('separates non-isomorphic deals', () => {
    expect(canonicalKey(parseCards('As Ks'), parseCards('2s 3s 4h'))).not.toBe(
      canonicalKey(parseCards('As Ks'), parseCards('2h 3h 4s')),
    );
    // Same cards, but which ones are hole cards matters.
    expect(canonicalKey(parseCards('As 2s'), parseCards('Ks 3s 4h'))).not.toBe(
      canonicalKey(parseCards('As Ks'), parseCards('2s 3s 4h')),
    );
  });
});

describe('flopSums', () => {
  it('is the sum of riverSums over every runout', () => {
    const d = shuffledDeck(7);
    const hole = d.slice(0, 2);
    const flop = d.slice(2, 5);
    const live = deckWithout([...hole, ...flop]);
    let sd = 0;
    let sc = 0;
    let opt = 0;
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const r = riverSums(hole, [...flop, live[i]!, live[j]!]);
        sd += r.d;
        sc += r.c;
        opt += Math.max(r.d + r.c, -1980);
      }
    }
    const s = flopSums(hole, flop);
    expect(s.runouts).toBe(1081);
    expect(s.d).toBe(sd);
    expect(s.c).toBe(sc);
    expect(s.checkOpt).toBe(opt);
  });
});

describe('flopEv', () => {
  it('bets 2x with quads and checks junk', () => {
    const quads = flopEv(parseCards('As Ah'), parseCards('Ad Ac Kd'));
    expect(quads.action).toBe('bet2x');
    expect(quads.evByAction.bet2x).toBeGreaterThan(quads.evByAction.check);

    const junk = flopEv(parseCards('7c 2d'), parseCards('Ah Kd 9s'));
    expect(junk.action).toBe('check');
    expect(junk.mistakeCost.bet2x).toBeGreaterThan(0);
    expect(junk.mistakeCost.check).toBe(0);
    expect(junk.evByAction.check).toBeGreaterThanOrEqual(-2);
  });

  it('caches by suit-canonical hand', () => {
    const cache = new Map<string, EvResult<'bet2x' | 'check'>>();
    const a = flopEv(parseCards('Qs Js'), parseCards('Ts 4h 2d'), cache);
    const b = flopEv(parseCards('Qh Jh'), parseCards('Th 4c 2s'), cache);
    expect(cache.size).toBe(1);
    expect(b).toBe(a);
  });

  it('rejects bad input', () => {
    expect(() => flopEv(parseCards('As Kd'), parseCards('As 3h 4h'))).toThrow();
    expect(() => flopEv(parseCards('As Kd'), parseCards('2s 3h'))).toThrow();
  });
});
