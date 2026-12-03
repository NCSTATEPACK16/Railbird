import { describe, expect, it } from 'vitest';
import { FULL_DECK, makeCard, parseCard } from '@railbird/core/src/cards';
import { CARD_H, CARD_W, drawBack, drawFace, drawFoldedBack, drawFoldedFace, drawWinOutline, WIN_PAD } from '../src/cards/cardArt';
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

describe('G3 card states', () => {
  it('the face has a faint inner line 3 px in, broken around the indexes', () => {
    const img = drawFace(parseCard('7s'));
    expect(hex(getPixel(img, 3, 40))).toBe(PALETTE.creamShade);
    expect(hex(getPixel(img, 26, 3))).toBe(PALETTE.creamShade);
    expect(hex(getPixel(img, 3, 10))).toBe(PALETTE.cream); // beside the top-left index
  });

  it('the winning outline is gold outside, ink, then magenta just inside the card edge', () => {
    const w = drawWinOutline();
    expect([w.w, w.h]).toEqual([CARD_W + 2 * WIN_PAD, CARD_H + 2 * WIN_PAD]);
    expect(hex(getPixel(w, 0, 30))).toBe(PALETTE.warm);
    expect(hex(getPixel(w, 1, 30))).toBe(PALETTE.ink);
    expect(hex(getPixel(w, 2, 30))).toBe('transparent'); // the card's own ink edge shows through
    expect(hex(getPixel(w, 3, 30))).toBe(PALETTE.accent);
    expect(hex(getPixel(w, 28, 38))).toBe('transparent');
    expect(hex(getPixel(w, 0, 0))).toBe('transparent'); // clipped corner
  });

  it('a folded card keeps its shape and ink but every lit colour goes darker and cooler', () => {
    const card = parseCard('Qh');
    const face = drawFace(card);
    const folded = drawFoldedFace(card);
    const lum = (p: readonly number[]) => 0.2126 * p[0]! + 0.7152 * p[1]! + 0.0722 * p[2]!;
    let darker = 0;
    for (let y = 0; y < CARD_H; y++) {
      for (let x = 0; x < CARD_W; x++) {
        const a = getPixel(face, x, y), b = getPixel(folded, x, y);
        expect(b[3]).toBe(a[3]);
        if (a[3] === 0) continue;
        if (hex(a) === PALETTE.ink) expect(hex(b)).toBe(PALETTE.ink);
        else if (lum(b) < lum(a)) darker++;
      }
    }
    expect(darker).toBeGreaterThan(CARD_W * CARD_H * 0.8);
    expect(hex(getPixel(drawFoldedBack(), 26, 10))).not.toBe(hex(getPixel(drawBack(), 26, 10)));
  });
});
