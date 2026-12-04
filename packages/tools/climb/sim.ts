/**
 * High-Limit Climb balance sim (docs/specs/2026-12-02-climb-floors.md §5).
 *   pnpm --filter @railbird/tools climb:sim [--quick]
 * 1. Calibrates floors 2-4's quotas to their target clear rates (Tunica keeps S7's 450).
 * 2. Measures the clear rate of each floor, under the quotas in core, with a fresh seed.
 * 3. Measures each Comp Shop item's value to a basic-strategy player over a 12-hand floor.
 * Writes climb/out/climb-sim.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLOORS, PEEK_HANDS, WHISPER_DECISIONS, floorEffects, mulberry32, preflopAdvice, settleModified } from '../solver/core';
import { calibrateQuotas, deal9, peekGain, playBasic, settle, simulateRuns, tripsInput, whisperGain } from './lib';

const quick = process.argv.includes('--quick');
const N = quick ? { calibrate: 20_000, verify: 20_000, floors: 4_000, peek: 400, whisper: 200 } : { calibrate: 200_000, verify: 200_000, floors: 60_000, peek: 5_000, whisper: 2_500 };
const started = performance.now();
const stat = (xs: number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  return { mean, se: sd / Math.sqrt(xs.length), n: xs.length };
};
const r3 = (x: number) => Math.round(x * 1000) / 1000;

// 1. Quotas.
const calibrated = calibrateQuotas(mulberry32(20261202), N.calibrate);
console.log('calibrated quotas:', calibrated.map((f) => `${f.name} ${f.hands}h ${f.quota}`).join(', '));

// 2. Clear rates under the quotas core ships (rerun after copying the calibrated quotas into core).
const verify = simulateRuns(mulberry32(777), N.verify, FLOORS);
const rates = FLOORS.map((f, i) => ({
  floor: f.name,
  hands: f.hands,
  quota: f.quota,
  target: f.targetClearRate,
  measured: r3(verify.cleared[i]! / verify.reached[i]!),
  reached: verify.reached[i]!,
}));
console.table(rates);
const runClear = verify.cleared[FLOORS.length - 1]! / verify.runs;
console.log(`whole run cleared: ${(100 * runClear).toFixed(2)}%`);

// 3. Item values over a 12-hand floor (Tunica's length), basic strategy.
const HANDS = 12;
const rng = mulberry32(4242);
const stumbles: number[] = [];
const insurance: number[] = [];
const hotTrips: number[] = [];
let decisions = 0;
let handsPlayed = 0;
for (let f = 0; f < N.floors; f++) {
  let fx = floorEffects(['insurance4x']);
  let st = 0, ins = 0, ht = 0;
  for (let h = 0; h < HANDS; h++) {
    const hand = playBasic(deal9(rng));
    decisions += hand.decisions;
    handsPlayed++;
    const inp = { ante: 10, trips: 0, play: hand.play, player: hand.player, dealer: hand.dealer };
    const pure = settle(inp).net;
    st += settleModified(inp, floorEffects(['dealerStumbles'])).settlement.net - pure;
    const r = settleModified(inp, fx);
    ins += r.settlement.net - pure;
    fx = r.effects;
    ht += settleModified(tripsInput(hand), floorEffects(['hotTrips'])).settlement.net - settle(tripsInput(hand)).net;
  }
  stumbles.push(st / 10);
  insurance.push(ins / 10);
  hotTrips.push(ht / 10);
}

// Peek: the first PEEK_HANDS hands the book checks preflop get the dealer's first card at the flop.
const peekRng = mulberry32(99);
const perPeek: number[] = [];
const perPeekFloor: number[] = [];
let floorsAllUsed = 0;
for (let f = 0; f < N.peek; f++) {
  let left = PEEK_HANDS;
  let gain = 0;
  for (let h = 0; h < HANDS && left > 0; h++) {
    const c = deal9(peekRng);
    if (preflopAdvice(c.slice(0, 2)).action === 'bet4x') continue;
    const g = peekGain(c.slice(0, 2), c.slice(4, 7), c[2]!);
    perPeek.push(g);
    gain += g;
    left--;
  }
  if (left === 0) floorsAllUsed++;
  perPeekFloor.push(gain);
}

// Whisper: the exact EV on the next WHISPER_DECISIONS decisions, against the book's call.
const wRng = mulberry32(5150);
const perWhisperFloor: number[] = [];
const perDecision: number[] = [];
for (let f = 0; f < N.whisper; f++) {
  let left = WHISPER_DECISIONS;
  let gain = 0;
  while (left > 0) {
    const c = deal9(wRng);
    const hole = c.slice(0, 2);
    const board = c.slice(4, 9);
    const hand = playBasic(c);
    const streets = (['preflop', 'flop', 'river'] as const).slice(0, hand.decisions);
    for (const s of streets) {
      if (left === 0) break;
      const g = whisperGain(s, hole, board);
      perDecision.push(g);
      gain += g;
      left--;
    }
  }
  perWhisperFloor.push(gain);
}

const out = {
  schema: 1,
  quick,
  calibrated: calibrated.map((f) => ({ floor: f.name, hands: f.hands, quota: f.quota, target: f.targetClearRate })),
  rates,
  wholeRunCleared: r3(runClear),
  decisionsPerHand: r3(decisions / handsPlayed),
  valuesPer12HandFloor: {
    dealerStumbles: stat(stumbles),
    insurance4x: stat(insurance),
    hotTrips: stat(hotTrips),
    peek: { ...stat(perPeekFloor), perPeek: stat(perPeek), floorsUsingAllPeeks: r3(floorsAllUsed / N.peek) },
    whisper: { ...stat(perWhisperFloor), perDecision: stat(perDecision) },
  },
  seconds: Math.round((performance.now() - started) / 1000),
};
console.log(JSON.stringify(out.valuesPer12HandFloor, null, 1));
const file = join(dirname(fileURLToPath(import.meta.url)), 'out', quick ? 'climb-sim.quick.json' : 'climb-sim.json');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${file} in ${out.seconds}s`);
