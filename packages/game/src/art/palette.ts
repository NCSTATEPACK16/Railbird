/// <reference types="vite/client" />
// The game palette. `art/palette/railbird.hex` is the one source of truth: Vite inlines the file at build
// time, and every colour the game draws is a named role below that must be one of its lines. A role that
// isn't in the file throws when this module loads, so editing the hex file can't silently orphan a colour.
//
// Ink: the palette's ink is #191526. PLAN §3 names ink 1a1626 for the letterbox; the two are ΔE ≈ 0.9 apart,
// so the letterbox, the page background and the art all use the palette's #191526 (one ink, no seam).
import HEX_FILE from '../../../../art/palette/railbird.hex?raw';

/** Parses a .hex palette: one `rrggbb` per line; blank lines and `;` comments are ignored. */
export function parseHexPalette(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line) continue;
    if (!/^#?[0-9a-fA-F]{6}$/.test(line)) throw new Error(`palette: bad line "${raw}"`);
    out.push('#' + line.replace('#', '').toLowerCase());
  }
  return out;
}

/** Every colour the game may draw, as '#rrggbb', in the hex file's order. */
export const GAME_PALETTE: readonly string[] = Object.freeze(parseHexPalette(HEX_FILE));
const ALLOWED = new Set(GAME_PALETTE);

export const inPalette = (c: string): boolean => ALLOWED.has(c.toLowerCase());

/** Returns `c` if it is in the game palette; throws otherwise. */
export function pal(c: string): string {
  const k = c.toLowerCase();
  if (!ALLOWED.has(k)) throw new Error(`${c} is not in art/palette/railbird.hex`);
  return k;
}

/** Named roles. Several roles may share a colour; every value is a palette line. */
export const PALETTE = {
  ink: pal('#191526'),
  white: pal('#fefefe'),
  felt: pal('#1e6e49'),
  feltDark: pal('#124539'),
  feltLight: pal('#197645'),
  /** Lamp-lit felt, the pool of light in the middle of the table. */
  feltLit: pal('#5e8d59'),
  wood: pal('#563226'),
  woodDark: pal('#3a1a1d'),
  woodLight: pal('#7a5945'),
  warm: pal('#ffcf7a'),
  accent: pal('#c62570'),
  accentDark: pal('#692133'),
  /** The palette has one magenta; the hot end of a ramp (heat bar, losses) is lamp orange. */
  accentLight: pal('#fe8549'),
  cream: pal('#ede9dd'),
  creamShade: pal('#e9d1ba'),
  red: pal('#9a3926'),
  gold: pal('#e5a251'),
  goldDark: pal('#ad7e51'),
  goldPale: pal('#ffcf7a'),
  burgundy: pal('#692133'),
  burgundyDark: pal('#42162a'),
  navy: pal('#2d3949'),
  panel: pal('#322531'),
  panelHi: pal('#564142'),
  mute: pal('#adb6c1'),
  peach: pal('#f5ad7e'),
  // Placeholder bust colours (Artie and Nora until their sheets land).
  skin: pal('#f5ad7e'),
  skinShade: pal('#ca795d'),
  silver: pal('#cecdce'),
  blue: pal('#356aaa'),
  teal: pal('#6e9195'),
  slate: pal('#416672'),
  brown: pal('#7a5945'),
  taupe: pal('#564142'),
} as const;

/**
 * The folded card (G3 reference): every colour darker and cooler, about 60% brightness. Colours a card
 * never uses map to themselves.
 */
const FOLD: Record<string, string> = {
  [PALETTE.cream]: PALETTE.slate,
  [PALETTE.creamShade]: PALETTE.navy,
  [PALETTE.white]: PALETTE.teal,
  [PALETTE.red]: PALETTE.taupe,
  [PALETTE.gold]: PALETTE.teal,
  [PALETTE.goldDark]: PALETTE.taupe,
  [PALETTE.warm]: PALETTE.teal,
  [PALETTE.accent]: PALETTE.accentDark,
  [PALETTE.felt]: PALETTE.feltDark,
  [PALETTE.feltLight]: PALETTE.feltDark,
};

export const foldColour = (c: string): string => FOLD[c.toLowerCase()] ?? c.toLowerCase();
