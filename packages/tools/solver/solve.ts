/**
 * The exact whole-game solver (PLAN §6). Offline only: not part of `pnpm test`.
 *
 *   pnpm --filter @railbird/tools solve                     full solve → committed outputs
 *   pnpm --filter @railbird/tools solve --prefixes 30 --out /tmp/x   smoke run on a slice
 *
 * Outputs:
 *   packages/core/src/data/preflop.json        EV(4x), EV(3x), EV(check) for the 169 classes
 *   packages/tools/solver/out/close-calls.json basic strategy vs exact EV
 *   packages/tools/solver/out/summary.json     house edges, runtime, cross-checks, checksums
 */

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { outputPaths } from './paths';
import { awaitWorker } from './workerPool';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { canonicalKey, flopEv, mulberry32, riverAdvice, riverEv } from './core';
import { TOP_EXAMPLES, compareExamples, type Accumulators, type RiverStats } from './boardPass';
import { cardsText, solveTree } from './solveTree';
import { N_FLOPS, REPS, flopIndex } from './tables';
import type { FromWorker, ToWorker } from './worker';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../..');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
}

const choose3 = (n: number): number => (n * (n - 1) * (n - 2)) / 6;

async function main(): Promise<void> {
  const started = performance.now();
  const workerCount = Number(arg('workers') ?? availableParallelism());
  const prefixLimit = arg('prefixes') === undefined ? Infinity : Number(arg('prefixes'));
  const outDir = arg('out');
  const smoke = prefixLimit !== Infinity;
  if (smoke && !(prefixLimit > 0)) throw new Error(`--prefixes needs a positive number, got ${arg('prefixes')}`);
  const paths = outputPaths({ smoke, outDir, repo: REPO, here: HERE });

  // Tasks: every (c0, c1) prefix of a sorted board, biggest first.
  let tasks: { c0: number; c1: number; boards: number }[] = [];
  for (let c0 = 0; c0 < 48; c0++)
    for (let c1 = c0 + 1; c1 < 49; c1++) tasks.push({ c0, c1, boards: choose3(51 - c1) });
  tasks.sort((a, b) => b.boards - a.boards);
  if (smoke) tasks = tasks.slice(0, prefixLimit);
  const totalBoards = tasks.reduce((n, t) => n + t.boards, 0);
  console.log(`solver: ${totalBoards.toLocaleString()} boards, ${tasks.length} tasks, ${workerCount} workers, ${cpus().length} CPUs`);

  let doneBoards = 0;
  let lastLog = performance.now();
  let next = 0;
  let total: { acc: Accumulators; stats: RiverStats } | null = null;

  await Promise.all(
    Array.from({ length: workerCount }, () => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url));
      const send = (m: ToWorker): void => worker.postMessage(m);
      const dispatch = (): void => {
        const t = tasks[next++];
        send(t ? { type: 'task', c0: t.c0, c1: t.c1 } : { type: 'finish' });
      };
      const finished = awaitWorker<FromWorker>(worker, (m) => {
        if (m.type === 'done') {
          doneBoards += m.boards;
          const now = performance.now();
          if (now - lastLog > 15000) {
            lastLog = now;
            const secs = (now - started) / 1000;
            const eta = (secs / doneBoards) * (totalBoards - doneBoards);
            console.log(`  ${((100 * doneBoards) / totalBoards).toFixed(1)}%  ${secs.toFixed(0)}s elapsed, ETA ${eta.toFixed(0)}s`);
          }
          dispatch();
          return false;
        }
        total = total === null ? { acc: m.acc, stats: m.stats } : merge(total, m);
        return true;
      });
      dispatch();
      return finished;
    }),
  );
  if (doneBoards !== totalBoards) throw new Error(`ran ${doneBoards} of ${totalBoards} boards`);
  const { acc, stats } = total!;
  const enumSeconds = (performance.now() - started) / 1000;
  console.log(`enumeration done in ${enumSeconds.toFixed(1)}s; solving the tree…`);

  const res = solveTree(acc, stats);
  const crossChecks = smoke ? [] : crossCheck(acc);
  const riverExamples = topRiverExamples(stats);
  const wallSeconds = (performance.now() - started) / 1000;

  const preflopJson = json({
    schema: 1,
    unit: 'ante',
    note: 'Whole-hand EV in Antes (Blind = Ante, Trips excluded) for each starting-hand class, from the exact solver. check = check now, then play the rest of the hand perfectly.',
    classes: res.preflop.map(({ hand, combos, bet4x, bet3x, check }) => ({ hand, combos, bet4x, bet3x, check })),
  });
  const closeCallsJson = jsonWithRows({
    schema: 1,
    unit: 'ante',
    note: 'States where the basic strategy and the exact EV disagree. cost = best EV - EV of the basic play, with perfect play afterwards.',
    preflop: res.preflopCloseCalls,
    flop: {
      columns: ['key', 'basicRule', 'best', 'cost', 'weight'],
      note: 'key = canonicalKey(hole, flop); weight = holdings × flops it stands for (of 1326 × 19600).',
      rows: res.flopCloseCalls,
    },
    river: {
      note: 'Too many river states to list (≈2.8B); exact at runtime via riverEv. Shares are of all river decisions.',
      disagreeShare: res.river.disagreeShare,
      meanCost: res.river.meanCost,
      cells: res.river.cells,
      examples: riverExamples,
    },
  });
  const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
  const summary = {
    schema: 1,
    smoke,
    boards: totalBoards,
    edgeOptimal: res.edgeOptimal,
    edgeBasic: res.edgeBasic,
    gap: res.edgeBasic - res.edgeOptimal,
    gapByStreet: res.gapByStreet,
    closeCalls: {
      preflop: res.preflopCloseCalls.length,
      flop: res.flopCloseCalls.length,
      flopDisagreeShare: res.flopStats.disagreeShare,
      flopReachedDisagreeShare: res.flopStats.reachedDisagreeShare,
      riverDisagreeShare: res.river.disagreeShare,
    },
    runtime: {
      wallSeconds: Math.round(wallSeconds),
      enumerationSeconds: Math.round(enumSeconds),
      workers: workerCount,
      cpus: cpus().length,
      cpuModel: cpus()[0]?.model ?? 'unknown',
      node: process.version,
    },
    crossChecks,
    checksums: { 'preflop.json': sha(preflopJson), 'close-calls.json': sha(closeCallsJson) },
  };

  mkdirSync(dirname(paths.preflop), { recursive: true });
  mkdirSync(paths.dir, { recursive: true });
  writeFileSync(paths.preflop, preflopJson);
  writeFileSync(join(paths.dir, 'close-calls.json'), closeCallsJson);
  writeFileSync(join(paths.dir, 'summary.json'), json(summary));

  const pct = (x: number): string => `${(100 * x).toFixed(4)}%`;
  console.log(`optimal edge ${pct(res.edgeOptimal)}, basic edge ${pct(res.edgeBasic)}, gap ${pct(summary.gap)}`);
  console.log(`close calls: preflop ${res.preflopCloseCalls.length}, flop ${res.flopCloseCalls.length}`);
  console.log(`cross-checks: ${crossChecks.filter((c) => !c.ok).length} mismatches of ${crossChecks.length}`);
  console.log(`wall ${wallSeconds.toFixed(1)}s on ${workerCount} workers / ${cpus().length} CPUs`);
}

const json = (x: unknown): string => JSON.stringify(x, null, 1) + '\n';

/** Like json(), but writes flop.rows one compact row per line (120k+ rows). */
function jsonWithRows<T extends { flop: { rows: unknown[] } }>(x: T): string {
  const marker = '"__ROWS__"';
  const text = json({ ...x, flop: { ...x.flop, rows: '__ROWS__' } });
  const rows = x.flop.rows.map((r) => JSON.stringify(r)).join(',\n');
  return text.replace(marker, `[\n${rows}\n]`);
}

function merge(a: { acc: Accumulators; stats: RiverStats }, b: { acc: Accumulators; stats: RiverStats }) {
  for (const k of ['d2', 'c2', 'checkOpt2', 'checkBasic2'] as const) addInto(a.acc[k], b.acc[k]);
  for (const k of ['states', 'disagree', 'cost2'] as const) addInto(a.stats[k], b.stats[k]);
  a.stats.top = [...a.stats.top, ...b.stats.top].sort(compareExamples).slice(0, TOP_EXAMPLES);
  return a;
}

function addInto(dst: Float64Array, src: Float64Array): void {
  for (let i = 0; i < dst.length; i++) dst[i]! += src[i]!;
}

/** Recomputes sampled flop states with the independent runtime flopEv. */
function crossCheck(acc: Accumulators): { hand: string; flop: string; bet2x: number; check: number; ok: boolean }[] {
  const rng = mulberry32(2026);
  const out = [];
  while (out.length < 12) {
    const r = Math.floor(rng() * REPS.length);
    const rep = REPS[r]!;
    const flop = new Set<number>();
    while (flop.size < 3) {
      const c = Math.floor(rng() * 52);
      if (c !== rep.a && c !== rep.b) flop.add(c);
    }
    const f = [...flop].sort((a, b) => a - b) as [number, number, number];
    const row = r * N_FLOPS + flopIndex(...f);
    const scale = 1081 * 990;
    const bet2x = (acc.d2[row]! + acc.c2[row]! / 2) / scale;
    const check = acc.checkOpt2[row]! / 2 / scale;
    const ev = flopEv([rep.a, rep.b], f, new Map());
    const ok = Math.abs(ev.evByAction.bet2x - bet2x) < 1e-9 && Math.abs(ev.evByAction.check - check) < 1e-9;
    out.push({ hand: rep.cls, flop: cardsText(f), bet2x, check, ok });
  }
  return out;
}

/** The 100 costliest river disagreements, one per suit-isomorphic state, re-verified with riverEv. */
function topRiverExamples(stats: RiverStats) {
  const seen = new Set<string>();
  const out = [];
  for (const e of [...stats.top].sort(compareExamples)) {
    const rep = REPS[e.rep]!;
    const hole = [rep.a, rep.b];
    const key = canonicalKey(hole, e.board);
    if (seen.has(key)) continue;
    seen.add(key);
    const ev = riverEv(hole, e.board);
    const basic = riverAdvice(hole, e.board);
    const cost = ev.mistakeCost[basic.action as 'bet1x' | 'fold'];
    if (Math.abs(cost - e.cost2 / 2 / 990) > 1e-9 || basic.ruleId !== e.rule) throw new Error(`river example ${key} does not re-verify`);
    out.push({ key, hand: rep.cls, basicRule: e.rule, best: ev.action, outs: e.outs, cost });
    if (out.length === 100) break;
  }
  return out;
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
