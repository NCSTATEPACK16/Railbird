/**
 * Sanity check only (not the gate): play N hands of the basic strategy and
 * report the house edge with its 95% confidence interval.
 *   pnpm --filter @railbird/tools montecarlo [hands=1000000] [seed=2026] [--write]
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate7, flopAdvice, mulberry32, preflopAdvice, riverAdvice, settle, type PlayDecision } from './core';

const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const hands = Number(positional[0] ?? 1_000_000);
const seed = Number(positional[1] ?? 2026);
const rng = mulberry32(seed);
const deck = Int32Array.from({ length: 52 }, (_, i) => i);
const started = performance.now();

let sum = 0;
let sumSq = 0;
for (let h = 0; h < hands; h++) {
  // Partial Fisher-Yates: the first 9 cards are a uniform random deal.
  for (let i = 0; i < 9; i++) {
    const j = i + Math.floor(rng() * (52 - i));
    const t = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = t;
  }
  const hole = [deck[0]!, deck[1]!];
  const dealer = [deck[2]!, deck[3]!];
  const board = [deck[4]!, deck[5]!, deck[6]!, deck[7]!, deck[8]!];
  let play: PlayDecision;
  if (preflopAdvice(hole).action === 'bet4x') play = 4;
  else if (flopAdvice(hole, board.slice(0, 3)).action === 'bet2x') play = 2;
  else play = riverAdvice(hole, board).action === 'bet1x' ? 1 : 'fold';
  const [b0, b1, b2, b3, b4] = board as [number, number, number, number, number];
  const net = settle({
    ante: 1,
    trips: 0,
    play,
    player: evaluate7(hole[0]!, hole[1]!, b0, b1, b2, b3, b4),
    dealer: evaluate7(dealer[0]!, dealer[1]!, b0, b1, b2, b3, b4),
  }).net;
  sum += net;
  sumSq += net * net;
}

const mean = sum / hands;
const sd = Math.sqrt(sumSq / hands - mean * mean);
const half = (1.96 * sd) / Math.sqrt(hands);
const result = {
  hands,
  seed,
  edge: -mean,
  ci95: [-mean - half, -mean + half],
  sdPerHand: sd,
  seconds: Math.round((performance.now() - started) / 1000),
};
const pct = (x: number): string => `${(100 * x).toFixed(3)}%`;
console.log(`basic strategy, ${hands.toLocaleString()} hands: edge ${pct(result.edge)} (95% CI ${pct(result.ci95[0]!)} … ${pct(result.ci95[1]!)}), sd ${sd.toFixed(3)} Antes/hand`);
if (process.argv.includes('--write')) {
  writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'out/montecarlo.json'), JSON.stringify(result, null, 1) + '\n');
}
