// Times one exact flop EV call (no cache). Run: pnpm --filter @railbird/tools bench:flop
import { flopEv, shuffledDeck } from './core';

const N = Number(process.argv[2] ?? 20);
const times: number[] = [];
for (let seed = 1; seed <= N + 1; seed++) {
  const d = shuffledDeck(seed);
  const t = performance.now();
  flopEv(d.slice(0, 2), d.slice(2, 5), new Map());
  if (seed > 1) times.push(performance.now() - t); // first call warms the JIT
}
times.sort((a, b) => a - b);
const mean = times.reduce((a, b) => a + b, 0) / times.length;
console.log(`flopEv: ${times.length} calls, mean ${mean.toFixed(1)} ms, p95 ${times[Math.floor(times.length * 0.95)]!.toFixed(1)} ms (node ${process.version})`);
