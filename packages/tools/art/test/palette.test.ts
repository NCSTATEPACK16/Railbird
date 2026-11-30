import { describe, expect, it } from 'vitest';
import { parsePalette, loadPalette, nearestIndex, PaletteError } from '../lib/palette.ts';
import { FIXTURE_PALETTE } from './helpers.ts';

describe('palette', () => {
  it('parses hex lines with or without #, skipping blanks and ; comments', () => {
    expect(parsePalette('; comment\n#1a1626\n\n  1F6B45  \n')).toEqual([
      [0x1a, 0x16, 0x26],
      [0x1f, 0x6b, 0x45],
    ]);
  });

  it('reports the line number of a bad colour', () => {
    expect(() => parsePalette('1a1626\nzzzzzz\n')).toThrow(PaletteError);
    expect(() => parsePalette('1a1626\nzzzzzz\n')).toThrow(/line 2/);
  });

  it('rejects more than 32 colours and an empty palette', () => {
    const lines = Array.from({ length: 33 }, (_, i) => i.toString(16).padStart(6, '0')).join('\n');
    expect(() => parsePalette(lines)).toThrow(/33 colours.*32/);
    expect(() => parsePalette('; nothing\n')).toThrow(/no colours/);
  });

  it('rejects duplicate colours', () => {
    expect(() => parsePalette('1a1626\n#1A1626\n')).toThrow(/line 2.*duplicate/);
  });

  it('fails clearly when the real palette is missing', () => {
    expect(() => loadPalette('/nope/railbird.hex')).toThrow(/art\/palette\/railbird\.hex/);
    expect(() => loadPalette('/nope/railbird.hex')).toThrow(/--palette/);
  });

  it('loads the test fixture palette', () => {
    expect(loadPalette(FIXTURE_PALETTE).length).toBe(32);
  });

  it('nearestIndex finds exact and nearby colours', () => {
    const pal = parsePalette('000000\nffffff\n1f6b45');
    expect(nearestIndex(pal, 0x1f, 0x6b, 0x45)).toBe(2);
    expect(nearestIndex(pal, 250, 250, 240)).toBe(1);
    expect(nearestIndex(pal, 10, 5, 8)).toBe(0);
  });
});
