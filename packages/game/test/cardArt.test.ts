import { describe, expect, it } from 'vitest';
import { FULL_DECK, makeCard, parseCard } from '@railbird/core/src/cards';
import { CARD_H, CARD_W, drawBack, drawFace } from '../src/cards/cardArt';
import { FONT5, PIP9, PIP15, textWidth } from '../src/cards/glyphs';
import { PALETTE, getPixel, hex } from '../src/cards/pixels';

const rgba = (img: ReturnType<typeof drawBack>, x: number, y: number) => getPixel(img, x, y);

describe('glyphs', () => {
  it('draws every rank and the UI letters on a 5×7 grid (narrow glyphs allowed)', () => {
    for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const g = FONT5[ch];
      expect(g, ch).toBeDefined();
      expect(g!.rows).toHaveLength(7);
      for (const r of g!.rows) expect(r.length).toBeLessThanOrEqual(5);
    }
  });

  it('draws 9×9 corner pips and 15×15 centre pips for all four suits', () => {
    for (const s of [0, 1, 2, 3] as const) {
      expect(PIP9[s]).toHaveLength(9);
      for (const r of PIP9[s]!) expect(r).toHaveLength(9);
      expect(PIP15[s]).toHaveLength(15);
      for (const r of PIP15[s]!) expect(r).toHaveLength(15);
    }
  });

  it('measures text with one pixel of tracking', () => {
    expect(textWidth('A')).toBe(5);
    expect(textWidth('AB')).toBe(11);
    expect(textWidth('10', 2)).toBe((3 + 1 + 5) * 2);
  });
});

describe('card faces', () => {
  it('are 52×72 with a 1-px ink outline and clipped, transparent corners', () => {
    const img = drawFace(parseCard('As'));
    expect([img.w, img.h]).toEqual([CARD_W, CARD_H]);
    expect([CARD_W, CARD_H]).toEqual([52, 72]);
    for (const [x, y] of [[0, 0], [51, 0], [0, 71], [51, 71]] as const) expect(rgba(img, x, y)[3]).toBe(0);
    for (const [x, y] of [[26, 0], [26, 71], [0, 36], [51, 36], [1, 1], [50, 70]] as const)
      expect(hex(rgba(img, x, y))).toBe(PALETTE.ink);
    expect(hex(rgba(img, 26, 10))).toBe(PALETTE.cream);
  });

  it('are fully opaque inside the outline (binary alpha)', () => {
    const img = drawFace(parseCard('Td'));
    for (let i = 3; i < img.data.length; i += 4) expect([0, 255]).toContain(img.data[i]);
    for (let y = 1; y < 71; y++) for (let x = 1; x < 51; x++) expect(rgba(img, x, y)[3]).toBe(255);
  });

  it('prints hearts and diamonds red, spades and clubs ink', () => {
    const countColour = (card: number, colour: string) => {
      const img = drawFace(card);
      let n = 0;
      for (let y = 0; y < 72; y++) for (let x = 0; x < 52; x++) if (hex(rgba(img, x, y)) === colour) n++;
      return n;
    };
    expect(countColour(parseCard('7h'), PALETTE.red)).toBeGreaterThan(50);
    expect(countColour(parseCard('7d'), PALETTE.red)).toBeGreaterThan(50);
    expect(countColour(parseCard('7s'), PALETTE.red)).toBe(0);
    expect(countColour(parseCard('7c'), PALETTE.red)).toBe(0);
  });

  it('gives all 52 cards distinct art', () => {
    const seen = new Set(FULL_DECK.map((c) => drawFace(c).data.join(',')));
    expect(seen.size).toBe(52);
  });

  it('repeats the corner index upside down in the opposite corner', () => {
    const img = drawFace(makeCard(8, 3)); // ten of clubs: the widest index
    for (let y = 2; y < 28; y++)
      for (let x = 2; x < 24; x++) expect(hex(rgba(img, x, y))).toBe(hex(rgba(img, 51 - x, 71 - y)));
  });

  it('rejects a non-card', () => {
    expect(() => drawFace(52)).toThrow();
  });
});

describe('card back', () => {
  const img = drawBack();

  it('is a green-and-gold lattice inside the same outline', () => {
    expect(hex(rgba(img, 26, 0))).toBe(PALETTE.ink);
    const colours = new Set<string>();
    for (let y = 3; y < 69; y++) for (let x = 3; x < 49; x++) colours.add(hex(rgba(img, x, y)));
    expect(colours.has(PALETTE.felt)).toBe(true);
    expect(colours.has(PALETTE.gold)).toBe(true);
    expect(colours.has(PALETTE.goldDark)).toBe(true);
  });

  it('reads the same upside down', () => {
    for (let y = 0; y < 72; y++) for (let x = 0; x < 52; x++) expect(rgba(img, x, y)).toEqual(rgba(img, 51 - x, 71 - y));
  });
});
