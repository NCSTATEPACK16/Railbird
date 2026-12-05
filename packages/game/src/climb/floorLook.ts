// Each Climb floor's placeholder look (docs/specs/2026-12-02-climb-floors.md §4), until the G11 floor art
// lands: the table's felt and back wall recoloured with other lines of the palette, and a name sign on the
// wall right of Dolly. Pure PixelImage work; the G11 art replaces this file.
import type { FloorDef, FloorId } from '@railbird/core';
import { drawText, textWidth } from '../cards/glyphs';
import { pal } from '../art/palette';
import { fillRect, getPixel, hex, PALETTE, setPixel, type Colour, type PixelImage } from '../cards/pixels';

/** Clay: the palette's lit brick red, the lamp-lit tone of Vegas' red felt. */
const CLAY = pal('#a25e4d');

export interface FloorLook {
  /** Lamp-lit, light, base and dark felt: the four felt tones drawTable uses, in that order. */
  readonly felt: readonly [Colour, Colour, Colour, Colour];
  /** The back wall's two stripe colours (drawTable: burgundy, burgundyDark). */
  readonly wall: readonly [Colour, Colour];
  readonly sign: { readonly fill: Colour; readonly edge: Colour; readonly text: Colour; readonly small: Colour };
}

const TABLE_FELT = [PALETTE.feltLit, PALETTE.feltLight, PALETTE.felt, PALETTE.feltDark] as const;
const TABLE_WALL = [PALETTE.burgundy, PALETTE.burgundyDark] as const;
/** drawTable's wall ends here; the felt starts below the wooden panel. */
const WALL_BOTTOM = 58;
const FELT_TOP = 86;

export const FLOOR_LOOKS: Readonly<Record<FloorId, FloorLook>> = {
  tunica: {
    felt: TABLE_FELT,
    wall: TABLE_WALL,
    sign: { fill: PALETTE.burgundyDark, edge: PALETTE.gold, text: PALETTE.warm, small: PALETTE.goldDark },
  },
  atlanticCity: {
    felt: [PALETTE.teal, PALETTE.blue, PALETTE.slate, PALETTE.navy],
    wall: [PALETTE.woodLight, PALETTE.wood],
    sign: { fill: PALETTE.navy, edge: PALETTE.cream, text: PALETTE.cream, small: PALETTE.mute },
  },
  vegas: {
    felt: [CLAY, PALETTE.red, PALETTE.burgundy, PALETTE.burgundyDark],
    wall: [PALETTE.panel, PALETTE.ink],
    sign: { fill: PALETTE.accent, edge: PALETTE.warm, text: PALETTE.warm, small: PALETTE.cream },
  },
  monaco: {
    felt: [PALETTE.slate, PALETTE.navy, PALETTE.panel, PALETTE.ink],
    wall: [PALETTE.gold, PALETTE.goldDark],
    sign: { fill: PALETTE.ink, edge: PALETTE.gold, text: PALETTE.gold, small: PALETTE.goldDark },
  },
};

/** Every colour a look uses (the palette test checks each is a line of railbird.hex). */
export function lookColours(look: FloorLook): Colour[] {
  return [...look.felt, ...look.wall, ...Object.values(look.sign)];
}

/** Recolours drawTable's felt (below the panel) and back wall (above it) for this floor, in place. */
export function applyFloorLook(img: PixelImage, id: FloorId): void {
  const look = FLOOR_LOOKS[id];
  const felt = new Map<string, Colour>(TABLE_FELT.map((c, i) => [c, look.felt[i]!]));
  const wall = new Map<string, Colour>(TABLE_WALL.map((c, i) => [c, look.wall[i]!]));
  for (let y = 0; y < img.h; y++) {
    const map = y < WALL_BOTTOM ? wall : y >= FELT_TOP ? felt : null;
    if (!map) continue;
    for (let x = 0; x < img.w; x++) {
      const to = map.get(hex(getPixel(img, x, y)));
      if (to) setPixel(img, x, y, to);
    }
  }
}

/** The sign's box on the wall, right of Dolly and clear of the right-hand HUD. */
export const SIGN = { x: 548, y: 6, w: 132, h: 32 } as const;

/** Hangs the floor's name sign on the wall: FLOOR n small, the city's name below. */
export function drawFloorSign(img: PixelImage, floor: FloorDef, index: number): void {
  const { sign } = FLOOR_LOOKS[floor.id];
  const { x, y, w, h } = SIGN;
  // Two hanging wires, then the board with a 1-px edge.
  fillRect(img, x + 16, 0, 1, y, PALETTE.ink);
  fillRect(img, x + w - 17, 0, 1, y, PALETTE.ink);
  fillRect(img, x, y, w, h, PALETTE.ink);
  fillRect(img, x + 1, y + 1, w - 2, h - 2, sign.edge);
  fillRect(img, x + 2, y + 2, w - 4, h - 4, sign.fill);
  const top = `FLOOR ${index + 1}`;
  drawText(img, top, x + Math.floor((w - textWidth(top)) / 2), y + 5, sign.small);
  drawText(img, floor.name, x + Math.floor((w - textWidth(floor.name)) / 2), y + 17, sign.text);
}

/** The felt's base colour on this floor (tests and the floor-end panel). */
export const feltOf = (id: FloorId): Colour => FLOOR_LOOKS[id].felt[2];

