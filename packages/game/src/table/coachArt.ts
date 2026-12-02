// Coach Table placeholders drawn in code (PLAN §4 rule 1): felt print, character busts with name
// tags, Artie's speech bubble, chip stacks, the streak heat bar and label panels. Pure PixelImages.
import { BLIND_PAY_TABLE, CATEGORY_NAMES, HandCategory, TRIPS_PAY_TABLE, type PayTable } from '@railbird/core';
import { drawText, textWidth } from '../cards/glyphs';
import { blit, createImage, fillRect, getPixel, PALETTE, setPixel, type Colour, type PixelImage } from '../cards/pixels';
import { BUBBLE_PAD_X, BUBBLE_W, LINE_H } from '../coach/bubble';
import type { Spots } from '../view/spots';

// ---------------------------------------------------------------- felt print

/** "3:2" for 1.5, "500:1" for 500. */
export function payLabel(odds: number): string {
  if (Number.isInteger(odds)) return `${odds}:1`;
  for (let d = 2; d <= 10; d++) {
    const n = odds * d;
    if (Math.abs(n - Math.round(n)) < 1e-9) return `${Math.round(n)}:${d}`;
  }
  return `${odds}:1`;
}

/** Pay-table rows, best hand first, straight from core's table. */
export function payRows(table: PayTable): [string, string][] {
  return (Object.entries(table) as [string, number][])
    .map(([cat, odds]) => [Number(cat), odds] as const)
    .sort((a, b) => b[0] - a[0])
    .map(([cat, odds]) => [CATEGORY_NAMES[cat]!.toUpperCase(), payLabel(odds)]);
}

export function tripsRange(table: PayTable): string {
  const odds = Object.values(table) as number[];
  return `TRIPS PAYS ${payLabel(Math.min(...odds))} TO ${payLabel(Math.max(...odds))}`;
}

export const FELT_TEXT_X = 178;
const FELT_COL_RIGHT = 302;

/** What the felt says about the rules. Defaults are the pure rules; only Climb power-ups change them. */
export interface FeltRules {
  /** Second line of "DEALER QUALIFIES WITH ...". */
  readonly qualifier?: string;
  readonly trips?: PayTable;
}

/** Prints RAILBIRD, the dealer rule, the Blind pay table, the Trips range and spot labels onto the felt. */
export function drawFeltPrint(img: PixelImage, s: Spots, rules: FeltRules = {}): void {
  const x = FELT_TEXT_X;
  drawText(img, 'RAILBIRD', x, 110, PALETTE.goldPale, 2);
  drawText(img, 'DEALER QUALIFIES WITH', x, 132, PALETTE.goldDark);
  drawText(img, rules.qualifier ?? `${CATEGORY_NAMES[HandCategory.Pair]!.toUpperCase()} OR BETTER`, x, 141, rules.qualifier ? PALETTE.warm : PALETTE.goldDark);
  drawText(img, 'BLIND PAYS', x, 158, PALETTE.gold);
  payRows(BLIND_PAY_TABLE).forEach(([name, pay], i) => {
    const y = 169 + i * 9;
    drawText(img, name, x, y, PALETTE.goldDark);
    drawText(img, pay, FELT_COL_RIGHT - textWidth(pay), y, PALETTE.goldDark);
  });
  drawText(img, tripsRange(rules.trips ?? TRIPS_PAY_TABLE), x, 230, rules.trips ? PALETTE.warm : PALETTE.goldDark);
  drawSpotLabels(img, s);
}

function drawSpotLabels(img: PixelImage, s: Spots): void {
  for (const [name, e] of Object.entries(s.spots)) {
    const label = name.toUpperCase();
    if (textWidth(label) > 2 * e.rx - 6) continue; // TRIPS is too wide for its ring; the felt line names it
    drawText(img, label, Math.round(e.cx - textWidth(label) / 2), Math.round(e.cy - 3), PALETTE.goldDark);
  }
}

/** The Regulars' Pit felt: the busts take the top band, so the print starts lower and skips the Blind table. */
export function drawPitFeltPrint(img: PixelImage, s: Spots): void {
  const x = FELT_TEXT_X;
  drawText(img, "REGULARS' PIT", x, 160, PALETTE.goldPale, 2);
  drawText(img, 'ONE DEALER HAND', x, 182, PALETTE.goldDark);
  drawText(img, 'FOR EVERY SEAT', x, 191, PALETTE.goldDark);
  drawText(img, 'DEALER QUALIFIES WITH', x, 206, PALETTE.goldDark);
  drawText(img, `${CATEGORY_NAMES[HandCategory.Pair]!.toUpperCase()} OR BETTER`, x, 215, PALETTE.goldDark);
  drawText(img, tripsRange(TRIPS_PAY_TABLE), x, 230, PALETTE.goldDark);
  drawSpotLabels(img, s);
}

// ---------------------------------------------------------------- busts

export type Pose = 'idle' | 'nod' | 'wince' | 'advise';
export type Character = 'artie' | 'dolly' | 'frank' | 'nora' | 'trixie';

interface Look {
  name: string;
  body: Colour;
  trim: Colour;
  hair: Colour;
  skin: Colour;
  /** Hair drawn behind the head (a bob, big curls): radii around the head centre. */
  hairBack?: { rx: number; ry: number; dy: number };
  /** Details on top: pattern, glasses, earrings. */
  extra?: (img: PixelImage) => void;
}

const dots = (img: PixelImage, colours: readonly Colour[], step: number) => {
  for (let y = 72; y < 96; y += step) {
    for (let x = 12 + ((y / step) % 2) * (step / 2); x < 86; x += step) {
      if (getPixel(img, x, y)[3] === 0) continue;
      fillRect(img, x, y, 2, 2, colours[(x + y) % colours.length]!);
    }
  }
};

// Placeholder colours follow the G9 prompts (PLAN §7): Frank's blue hibiscus shirt over a white tee,
// Nora's silver bob and pearls, Trixie's auburn curls, gold hoops and leopard jacket.
const LOOKS: Record<Character, Look> = {
  artie: { name: 'ARTIE', body: PALETTE.burgundy, trim: PALETTE.gold, hair: PALETTE.mute, skin: PALETTE.skin },
  dolly: { name: 'DOLLY', body: PALETTE.navy, trim: PALETTE.accent, hair: PALETTE.woodDark, skin: PALETTE.skin },
  frank: {
    name: 'FRANK',
    body: PALETTE.blue,
    trim: PALETTE.cream,
    hair: PALETTE.woodDark,
    skin: PALETTE.skinShade,
    extra: (img) => {
      dots(img, [PALETTE.accentLight, PALETTE.accent], 8);
      fillRect(img, 36, 24, 24, 3, PALETTE.ink); // sunglasses pushed up
      fillRect(img, 42, 50, 12, 2, PALETTE.woodDark); // mustache
    },
  },
  nora: {
    name: 'NORA',
    body: PALETTE.teal,
    trim: PALETTE.cream,
    hair: PALETTE.silver,
    skin: PALETTE.skin,
    hairBack: { rx: 22, ry: 20, dy: -2 },
    extra: (img) => {
      fillRect(img, 28, 48, 3, 3, PALETTE.cream); // pearls
      fillRect(img, 65, 48, 3, 3, PALETTE.cream);
    },
  },
  trixie: {
    name: 'TRIXIE',
    body: PALETTE.gold,
    trim: PALETTE.burgundy,
    hair: PALETTE.red,
    skin: PALETTE.skin,
    hairBack: { rx: 28, ry: 26, dy: 2 },
    extra: (img) => {
      dots(img, [PALETTE.woodDark], 6);
      for (const ex of [27, 66]) {
        fillRect(img, ex, 48, 4, 1, PALETTE.gold); // gold hoops
        fillRect(img, ex, 53, 4, 1, PALETTE.gold);
        fillRect(img, ex - 1, 49, 1, 4, PALETTE.gold);
        fillRect(img, ex + 4, 49, 1, 4, PALETTE.gold);
      }
    },
  },
};

function fillEllipse(img: PixelImage, cx: number, cy: number, rx: number, ry: number, c: Colour, maxY = Infinity): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    if (y > maxY) break;
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPixel(img, x, y, c);
    }
  }
}

/** A 96×96 silhouette bust with a name tag; the pose changes the face and adds a gesture mark. */
export function drawBust(who: Character, pose: Pose = 'idle'): PixelImage {
  const img = createImage(96, 96);
  const look = LOOKS[who];
  // shoulders and collar
  fillEllipse(img, 48, 98, 42, 34, PALETTE.ink);
  fillEllipse(img, 48, 98, 40, 32, look.body);
  fillRect(img, 44, 66, 8, 12, look.trim);
  if (look.hairBack) {
    const { rx, ry, dy } = look.hairBack;
    fillEllipse(img, 48, 44 + dy, rx + 1, ry + 1, PALETTE.ink, 66);
    fillEllipse(img, 48, 44 + dy, rx, ry, look.hair, 66);
  }
  // head
  fillEllipse(img, 48, 44, 19, 23, PALETTE.ink);
  fillEllipse(img, 48, 44, 17, 21, look.skin);
  fillEllipse(img, 48, 34, 18, 13, look.hair, 34);
  // eyes
  const eyeY = pose === 'wince' ? 44 : 43;
  for (const ex of [41, 54]) {
    if (pose === 'wince') fillRect(img, ex - 1, eyeY, 4, 1, PALETTE.ink);
    else fillRect(img, ex, eyeY - 1, 2, 3, PALETTE.ink);
  }
  // mouth
  if (pose === 'nod') {
    fillRect(img, 43, 54, 10, 1, PALETTE.ink);
    setPixel(img, 42, 53, PALETTE.ink);
    setPixel(img, 53, 53, PALETTE.ink);
  } else if (pose === 'wince') {
    fillRect(img, 43, 55, 10, 1, PALETTE.ink);
    setPixel(img, 42, 56, PALETTE.ink);
    setPixel(img, 53, 56, PALETTE.ink);
  } else if (pose === 'advise') {
    fillRect(img, 46, 53, 4, 4, PALETTE.ink);
  } else {
    fillRect(img, 44, 55, 8, 1, PALETTE.ink);
  }
  look.extra?.(img);
  // gesture mark beside the head
  const mark = pose === 'nod' ? '!' : pose === 'wince' ? '?' : pose === 'advise' ? ':' : '';
  if (mark) drawText(img, mark, 74, 18, PALETTE.warm, 2);
  blit(img, drawNameTag(look.name, look.trim), Math.floor((96 - textWidth(look.name) - 8) / 2), 84);
  return img;
}

/** An 11-px name tag: ink rim, a fill, the name in ink. Busts from sprite sheets wear it under the rail. */
export function drawNameTag(name: string, fill: Colour = PALETTE.cream): PixelImage {
  const tw = textWidth(name) + 8;
  const img = createImage(tw, 11);
  fillRect(img, 0, 0, tw, 11, PALETTE.ink);
  fillRect(img, 1, 1, tw - 2, 9, fill);
  drawText(img, name, 4, 2, PALETTE.ink);
  return img;
}

// ---------------------------------------------------------------- speech bubble

export const BUBBLE_TAIL = 6;

/** Cream bubble with ink text and a tail on the right pointing at Artie. Width BUBBLE_W + tail. */
export function drawBubble(lines: readonly string[]): PixelImage {
  const w = BUBBLE_W;
  const h = lines.length * LINE_H + 9;
  const img = createImage(w + BUBBLE_TAIL, h);
  fillRect(img, 1, 0, w - 2, h, PALETTE.ink);
  fillRect(img, 0, 1, w, h - 2, PALETTE.ink);
  fillRect(img, 1, 1, w - 2, h - 2, PALETTE.cream);
  fillRect(img, 1, h - 2, w - 2, 1, PALETTE.creamShade);
  const ty = Math.max(5, h - 12);
  for (let i = 0; i < BUBBLE_TAIL; i++) {
    fillRect(img, w - 1 + i, ty - 3 + i, 1, Math.max(1, 8 - 2 * i), PALETTE.ink);
    if (i < BUBBLE_TAIL - 1) fillRect(img, w - 1 + i, ty - 2 + i, 1, Math.max(0, 6 - 2 * i), PALETTE.cream);
  }
  lines.forEach((line, i) => drawText(img, line, BUBBLE_PAD_X, 5 + i * LINE_H, PALETTE.ink));
  return img;
}

// ---------------------------------------------------------------- chips

export const CHIP_W = 20;
const CHIP_STEP = 3;
export const MAX_STACK = 10;

/** A stack of n chips (1..10), 20 wide, base at the bottom of the image. */
export function drawChipStack(n: number, colour: Colour): PixelImage {
  const count = Math.max(1, Math.min(MAX_STACK, n));
  const h = 6 + (count - 1) * CHIP_STEP + 1;
  const img = createImage(CHIP_W, h);
  for (let i = 0; i < count; i++) {
    const y = h - 6 - i * CHIP_STEP;
    fillRect(img, 1, y, CHIP_W - 2, 6, PALETTE.ink);
    fillRect(img, 0, y + 1, CHIP_W, 4, PALETTE.ink);
    fillRect(img, 1, y + 1, CHIP_W - 2, 4, colour);
    for (let x = 3; x < CHIP_W - 2; x += 5) fillRect(img, x, y + 2, 2, 2, PALETTE.cream);
    fillRect(img, 2, y + 1, CHIP_W - 4, 1, PALETTE.cream);
  }
  return img;
}

// ---------------------------------------------------------------- HUD

export const HEAT_SEGMENTS = 10;
export const HEAT_W = 120;
export const HEAT_H = 11;
const HEAT_RAMP = [PALETTE.goldDark, PALETTE.goldDark, PALETTE.gold, PALETTE.gold, PALETTE.warm, PALETTE.warm, PALETTE.accentLight, PALETTE.accentLight, PALETTE.accent, PALETTE.accent];

/** The right-call streak as a 10-segment heat bar; streaks past 10 keep it full. */
export function drawHeatBar(streak: number): PixelImage {
  const img = createImage(HEAT_W, HEAT_H);
  fillRect(img, 0, 0, HEAT_W, HEAT_H, PALETTE.ink);
  const seg = (HEAT_W - 2) / HEAT_SEGMENTS;
  const lit = Math.max(0, Math.min(HEAT_SEGMENTS, streak));
  for (let i = 0; i < HEAT_SEGMENTS; i++) {
    const x0 = Math.round(1 + i * seg);
    const x1 = Math.round(1 + (i + 1) * seg) - 1;
    fillRect(img, x0, 1, x1 - x0, HEAT_H - 2, i < lit ? HEAT_RAMP[i]! : PALETTE.panel);
  }
  return img;
}

/** A label panel: ink border, panel fill, one or more lines of text. */
export function drawPanel(lines: readonly string[], colours: readonly Colour[] = [PALETTE.warm]): PixelImage {
  const w = Math.max(...lines.map((l) => textWidth(l))) + 10;
  const h = lines.length * LINE_H + 7;
  const img = createImage(w, h);
  fillRect(img, 1, 0, w - 2, h, PALETTE.ink);
  fillRect(img, 0, 1, w, h - 2, PALETTE.ink);
  fillRect(img, 1, 1, w - 2, h - 2, PALETTE.gold);
  fillRect(img, 2, 2, w - 4, h - 4, PALETTE.panel);
  lines.forEach((l, i) => drawText(img, l, 5, 4 + i * LINE_H, colours[i] ?? colours[0] ?? PALETTE.warm));
  return img;
}
