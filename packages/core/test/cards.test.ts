import { describe, expect, it } from 'vitest';
import {
  FULL_DECK,
  cardToString,
  deckWithout,
  makeCard,
  parseCard,
  parseCards,
  rankOf,
  suitOf,
} from '../src/cards';

describe('card encoding (rank * 4 + suit, same as phe)', () => {
  it('encodes known cards', () => {
    expect(parseCard('2s')).toBe(0);
    expect(parseCard('2h')).toBe(1);
    expect(parseCard('Th')).toBe(33);
    expect(parseCard('Ac')).toBe(51);
    expect(makeCard(12, 1)).toBe(parseCard('Ah'));
    expect(rankOf(parseCard('Kd'))).toBe(11);
    expect(suitOf(parseCard('Kd'))).toBe(2);
  });

  it('round-trips every card through its string', () => {
    for (const c of FULL_DECK) {
      expect(parseCard(cardToString(c))).toBe(c);
    }
  });

  it('rejects malformed card strings', () => {
    for (const bad of ['1x', 'A', 'Ahh', '', 'ah', 'AH']) {
      expect(() => parseCard(bad)).toThrow();
    }
  });

  it('rejects invalid card numbers when stringifying', () => {
    expect(() => cardToString(52)).toThrow();
    expect(() => cardToString(-1)).toThrow();
    expect(() => cardToString(1.5)).toThrow();
  });

  it('parses space-separated card lists', () => {
    expect(parseCards('Ah Kd  2c')).toEqual([parseCard('Ah'), parseCard('Kd'), parseCard('2c')]);
    expect(parseCards('')).toEqual([]);
  });
});

describe('deck', () => {
  it('has 52 distinct cards in ascending order', () => {
    expect(FULL_DECK).toHaveLength(52);
    expect(FULL_DECK).toEqual([...FULL_DECK].sort((a, b) => a - b));
    expect(new Set(FULL_DECK).size).toBe(52);
  });

  it('removes dead cards for enumeration', () => {
    const dead = parseCards('Ah Kd');
    const live = deckWithout(dead);
    expect(live).toHaveLength(50);
    expect(live).not.toContain(dead[0]);
    expect(live).not.toContain(dead[1]);
    expect(live).toEqual([...live].sort((a, b) => a - b));
  });

  it('throws on an invalid dead card', () => {
    expect(() => deckWithout([52])).toThrow();
  });
});
