// Speech-bubble text: upper-case pixel font, wrapped on spaces to the bubble's text width.
import { FONT5, textWidth } from '../cards/glyphs';

export const BUBBLE_W = 152;
export const BUBBLE_PAD_X = 6;
export const BUBBLE_TEXT_W = BUBBLE_W - 2 * BUBBLE_PAD_X;
export const BUBBLE_LINES = 5;
export const LINE_H = 9;

/** Upper-cases, drops characters the font lacks, and wraps. */
export function bubbleLines(text: string, maxW = BUBBLE_TEXT_W): string[] {
  const clean = [...text.toUpperCase()]
    .map((ch) => (/\s/.test(ch) ? ' ' : ch))
    .filter((ch) => ch === ' ' || FONT5[ch] !== undefined)
    .join('');
  const words = clean.split(' ').filter((w) => w !== '');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (line && textWidth(t) > maxW) {
      lines.push(line);
      line = w;
    } else {
      line = t;
    }
  }
  if (line) lines.push(line);
  return lines;
}
