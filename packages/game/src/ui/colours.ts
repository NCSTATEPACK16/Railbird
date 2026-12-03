// Every colour the menu screens use, in one file, read from the game palette (src/cards/pixels.ts).
// When the art lane repoints the palette, these follow; to restyle the menus, change only this file.
import { PALETTE } from '../cards/pixels';

export const UI = {
  backdrop: PALETTE.ink,
  felt: PALETTE.feltDark,
  feltLit: PALETTE.felt,
  feltGlow: PALETTE.feltLight,
  rail: PALETTE.wood,
  railDark: PALETTE.woodDark,
  railLight: PALETTE.woodLight,
  title: PALETTE.warm,
  titleShade: PALETTE.goldDark,
  shadow: PALETTE.ink,
  text: PALETTE.cream,
  label: PALETTE.goldPale,
  muted: PALETTE.mute,
  up: PALETTE.warm,
  down: PALETTE.accentLight,
  panel: PALETTE.panel,
  highlight: PALETTE.warm,
} as const;
