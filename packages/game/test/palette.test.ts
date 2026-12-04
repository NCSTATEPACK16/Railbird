// Part 1 of the art pass: art/palette/railbird.hex is the only source of colour. Every role, every colour
// literal in src/, and every pixel of every texture the game draws in code must be a line of that file.
import HEX from '../../../art/palette/railbird.hex?raw';
import INDEX_HTML from '../index.html?raw';
import { describe, expect, it } from 'vitest';
import { EMPTY_META, FLOORS as CLIMB_FLOORS, MODIFIER_IDS, parseCards } from '@railbird/core';
import { foldColour, GAME_PALETTE, inPalette, PALETTE, parseHexPalette, pal } from '../src/art/palette';
import { PALETTE as PIXELS_PALETTE, type PixelImage } from '../src/cards/pixels';
import { drawBack, drawFace, drawFoldedBack, drawFoldedFace, drawWinOutline } from '../src/cards/cardArt';
import { drawShadow } from '../src/cards/textures';
import { drawMetaCard, drawShopBackdrop, drawShopCard } from '../src/climb/climbArt';
import { applyFloorLook, drawFloorSign } from '../src/climb/floorLook';
import { drawShareCard } from '../src/heat/shareCard';
import { drawMiniCard, drawSeatPanel, drawSparkline } from '../src/pit/pitArt';
import { drawBubble, drawBust, drawChipStack, drawFeltPrint, drawHeatBar, drawNameTag, drawPanel, drawPitFeltPrint } from '../src/table/coachArt';
import { drawTable } from '../src/table/tableArt';
import { drawButton } from '../src/ui/buttonArt';
import { SPOTS } from '../src/view/spots';
import { INK } from '../src/view/scaling';

/** Every source file's text, keyed by path (Vite inlines them; the game tsconfig has no Node types). */
const SOURCES = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

/** Every opaque pixel's colour that isn't in the palette, and any partial alpha. */
function offPalette(img: PixelImage): string[] {
  const bad = new Set<string>();
  for (let i = 0; i < img.data.length; i += 4) {
    const a = img.data[i + 3]!;
    if (a === 0) continue;
    if (a !== 255) bad.add(`alpha ${a}`);
    const c = '#' + [0, 1, 2].map((k) => img.data[i + k]!.toString(16).padStart(2, '0')).join('');
    if (!inPalette(c)) bad.add(c);
  }
  return [...bad];
}

describe('game palette', () => {
  it('is exactly the lines of art/palette/railbird.hex', () => {
    const lines = HEX.split('\n').map((l: string) => l.trim()).filter((l: string) => /^[0-9a-f]{6}$/i.test(l)).map((l: string) => `#${l.toLowerCase()}`);
    expect(GAME_PALETTE).toEqual(lines);
    expect(GAME_PALETTE.length).toBeGreaterThan(8);
    expect(GAME_PALETTE.length).toBeLessThanOrEqual(32);
  });

  it('parses comments and rejects junk', () => {
    expect(parseHexPalette('; c\nABCDEF\n\n#123456 ; x\n')).toEqual(['#abcdef', '#123456']);
    expect(() => parseHexPalette('zzzzzz')).toThrow(/bad line/);
    expect(() => pal('#123457')).toThrow(/not in/);
  });

  it('every named role is a palette colour, and pixels.ts re-exports the same roles', () => {
    for (const [role, c] of Object.entries(PALETTE)) expect(inPalette(c), role).toBe(true);
    expect(PIXELS_PALETTE).toBe(PALETTE);
  });

  it('the letterbox ink is the palette ink', () => {
    expect(INK).toBe(PALETTE.ink);
    for (const m of INDEX_HTML.matchAll(/#[0-9a-fA-F]{6}\b/g)) expect(inPalette(m[0]), m[0]).toBe(true);
  });

  it('no colour literal in src/ is outside the palette', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    const found: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const m of text.matchAll(/(?:#|0x)([0-9a-fA-F]{6})\b/g)) {
        if (!inPalette(`#${m[1]}`)) found.push(`${file}: ${m[0]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('folding maps every card colour into the palette, darker', () => {
    for (const c of GAME_PALETTE) expect(inPalette(foldColour(c))).toBe(true);
    expect(foldColour(PALETTE.cream)).not.toBe(PALETTE.cream);
    expect(foldColour(PALETTE.ink)).toBe(PALETTE.ink);
  });
});

describe('every texture drawn in code is palette-only with binary alpha', () => {
  const cards = parseCards('As Kh Qd Jc Th 9s 8d 7c 6h 5s 4d 3c 2h');
  const table = drawTable(SPOTS);
  const textures: [string, () => PixelImage][] = [
    ['table', () => table],
    ['felt print', () => (drawFeltPrint(table, SPOTS), table)],
    ['pit felt print', () => (drawPitFeltPrint(table, SPOTS), table)],
    ['card back', drawBack],
    ['folded back', drawFoldedBack],
    ['win outline', drawWinOutline],
    ['card shadow', drawShadow],
    ...cards.map((c): [string, () => PixelImage] => [`face ${c}`, () => drawFace(c)]),
    ...cards.map((c): [string, () => PixelImage] => [`folded face ${c}`, () => drawFoldedFace(c)]),
    ['artie busts', () => drawBust('artie', 'wince')],
    ['nora bust', () => drawBust('nora')],
    ['name tag', () => drawNameTag('DOLLY')],
    ['bubble', () => drawBubble(['HELLO THERE', 'FRIEND'])],
    ['chips', () => drawChipStack(5, PALETTE.red)],
    ['heat bar', () => drawHeatBar(10)],
    ['panel', () => drawPanel(['CHIPS 1,000', 'HAND 2'], [PALETTE.warm, PALETTE.mute])],
    ['mini card', () => drawMiniCard(cards[1]!)],
    ['mini back', () => drawMiniCard(null)],
    ['sparkline', () => drawSparkline([1000, 900, 1200, 800], 1000)],
    ['seat panel', () => drawSeatPanel({ hole: cards.slice(0, 2), faceUp: true, trips: true, tag: '-40', bank: 960, history: [1000, 960], start: 1000 })],
    ['shop backdrop', () => drawShopBackdrop()],
    ...MODIFIER_IDS.map((id): [string, () => PixelImage] => [`shop card ${id}`, () => drawShopCard(id, 40, 'short')]),
    ['meta card', () => drawMetaCard(EMPTY_META)],
    ...CLIMB_FLOORS.map((f, i): [string, () => PixelImage] => [
      `floor look ${f.id}`,
      () => {
        const img = drawTable(SPOTS);
        applyFloorLook(img, f.id);
        drawFloorSign(img, f, i);
        return img;
      },
    ]),
    ['share card', () => drawShareCard({ day: '2026-12-01', score: 6200, chips: 1240, multiplier: 5, topMultiplier: 5, correct: 22, decisions: 24, bestStreak: 14, hands: Array(20).fill('clean') })],
    ...(['up', 'hover', 'down'] as const).flatMap((s): [string, () => PixelImage][] => [
      [`primary button ${s}`, () => drawButton(96, 32, 'BET 4X', true, s)],
      [`button ${s}`, () => drawButton(96, 32, 'CHECK', false, s)],
    ]),
  ];
  it.each(textures)('%s', (_name, draw) => {
    expect(offPalette(draw())).toEqual([]);
  });
});
