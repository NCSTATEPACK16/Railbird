# S2 — M2 Strategy, Exact EV and Whole-Game Solver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the coach's rule-based basic strategy, exact river and flop EV for the game, and an offline exact whole-game solver that proves the 2.19% optimal-play house edge and emits `preflop.json` plus the close-call list.

**Architecture:**
- `packages/core/src/strategy.ts` is pure rules over cards. The river rule is split into a feature extractor and `riverRule(features)`, so the solver's hot loop can feed precomputed features and still run the *same* decision code.
- `packages/core/src/ev/` holds the runtime EV. River enumerates 990 dealer holdings. Flop enumerates 1,081 runouts × 990 holdings, caches by suit-canonical key, and has no DOM or Node imports, so it can run in a Web Worker.
- `packages/tools/solver/` is the offline board-major solver (PLAN §6). Workers each take a share of the 2,598,960 boards. For each board they score all 1,081 holdings, sort them, and get every holding's win/tie/loss and qualify splits by inclusion–exclusion in one linear walk. They then accumulate, for each of 169 representative holdings, into its 10 flop states. The main thread sums the worker accumulators, solves the flops and the preflop, and writes the outputs.

**Tech Stack:** TypeScript 7 (strict), Vitest 5, Node 26 `worker_threads`. The solver runs core's `.ts` directly through Node type stripping plus a ~10-line `module.registerHooks` resolve hook (`solver/ts-resolve.mjs`) that adds `.ts` to extensionless relative imports. No new dependencies.

**Spec:** `PROJECT_BRIEF.md` §4 and §5; `docs/PLAN.md` §6 and §9 S2; S1's API hand-over (cards are `rank*4+suit`, `HandScore` 1..7462 with higher better, the dealer qualifies at score ≥ 1278).

## Global Constraints

- No trademarked game name under `packages/*/src` or `packages/core/src/data`. Call the game "dealer hold'em".
- Hint text is about this game only: no real casinos, no real money, no "win money".
- `packages/core` imports only relative modules and `phe`: no DOM, Node or Phaser. Keep `lib: ["ES2022"], types: []`.
- No new prod dependencies. Don't touch `packages/tools/art` or hand-edit `pnpm-lock.yaml`.
- Money is in Antes, with the Blind equal to the Ante. Every EV is the **whole-hand net** (folding at the river = −2).
- Sums are kept in half-Ante integers (the Flush Blind pays 3:2), so they're exact in `Float64` and independent of worker order.
- Gate: the optimal-play edge, Trips excluded, is in [2.18%, 2.20%] of the Ante.
- The full solve isn't part of `pnpm test`. Its committed outputs are checked by a checksum and consistency test.

## Key formulas (the plan's one algorithm the signatures don't pin)

For a player score `s` on a river board, with dealer holdings disjoint from the player's two cards (990):

- `W` = dealer < s, `L` = dealer > s, `NQ` = dealer < 1278 (non-qualifying).
- If `s ≥ 1278`: `Wq = W − NQ` and `Lq = L`. Otherwise: `Wq = 0` and `Lq = 990 − NQ`.
- `bp` = the Blind odds for the player's category (0 below a straight).
- `D = W − L` and `C = bp·W + Wq − Lq − L`.
- The **sum over dealers of the net for Play m is `m·D + C`**. Fold = −2 per dealer.

Disjoint counts come from the sorted walk. With all-holding counts `X_all` and per-card counts `X[c]` under a predicate P:

`disjoint_P(a,b) = X_all − X[a] − X[b] + [P(holding ab)]`

## Decisions (flag to John in the final report)

1. **"Dealer outs"** means the number of unseen single cards `c` for which `board + c` alone (6 cards) beats the player's 7-card hand. The brief's parenthetical says "holdings", but "fewer than 21" only makes sense counted in cards, the standard single-card count.
2. **"Hidden" means a hole card is used.**
   - Flop two pair+: the category of hole+flop is ≥ two pair **and** higher than the flop's own category (none / pair / trips).
   - River hidden pair+: a hole card is part of the made hand, not just a kicker (`holeCardPlays`). That means a higher category than the board, a two pair above the board's two pair, or a higher straight, flush or full house than the board's. A counterfeited card, such as 2-3 on K-K-7-7-2, doesn't count. (Changed 2026-12-01 after code review; the first version counted any pocket pair or hole card matching a board rank.)
   - Flop hidden pair excludes **pocket** 2s only. A 2 that pairs the flop counts.
   - Flop `FL_UNDERPAIR` (added 2026-12-01; John: "Follow the solver"): pocket 2s, 3s or 4s on a paired flop where every flop card is higher than the pair check instead of betting 2x as two pair. The exact EV gain of checking, averaged over those flops with the basic river line after, is 22 +0.12, 33 +0.069, 44 +0.015 Antes; 55 is −0.044, so 55 and up still bet. With a lower board pair or a lower third card, betting stays better for every pocket pair.
3. **3x is evaluated** (as `bet3x`) and is never optimal. The strategy never recommends it.
4. **River close calls are a summary, not a list.** There are about 2.8B river states, so the summary has counts, weighted frequency and cost by rule × outs, plus the 100 costliest examples. Preflop (169) and flop (deduplicated by suit symmetry) are full lists. At runtime the game detects river close calls exactly through `ev/river.ts`.

## Review Focus

1. **Card collisions in inclusion–exclusion.** A dealer holding that shares a card with the player must never be counted; the per-card corrections must use the counts from before or after the group consistently for ties. Test: the board pass vs brute-force `settle()` on random boards, including boards with many tied scores (board straights or flushes that play).
2. **The qualify boundary.** A player below a pair (score < 1278) who loses to a non-qualifying dealer. Ante pushes; Blind and Play lose. Test: a hand-checked river case, plus the random brute-force comparison.
3. **The board plays** (a royal or straight on board): every holding ties, so `D = C = 0` and EV(1x) = 0 > fold. Test: hand-checked river case.
4. **The flush Blind half-Ante** (3:2) stays exact in half units. Test: a river case with a player flush that wins.
5. **Suit-canonical cache key collisions.** Isomorphic (hole, flop) pairs must share a cache entry; non-isomorphic ones must not. Test: canonicalization tests in Task 3.

---

### Task 1: River EV (`ev/river.ts`) and fast eval exports

**Files:**
- Modify: `packages/core/src/evaluator.ts` (add `evaluate5Fast`, `evaluate6Fast`, unvalidated); `packages/core/src/index.ts`
- Create: `packages/core/src/ev/types.ts`, `packages/core/src/ev/river.ts`
- Test: `packages/core/test/ev/river.test.ts`

**Interfaces (produces):**
- `type Action = 'bet4x' | 'bet3x' | 'check' | 'bet2x' | 'bet1x' | 'fold'`
- `interface EvResult<A extends Action> { action: A; evByAction: Record<A, number>; mistakeCost: Record<A, number> }`: the action is the argmax (ties go to the first action listed); `mistakeCost[a] = best − ev[a] ≥ 0`.
- `type RiverAction = 'bet1x' | 'fold'`
- `riverSums(hole: readonly Card[], board: readonly Card[]): { d: number; c: number }`: D and C summed over 990 dealers, in Antes (C may be a half-integer).
- `riverEv(hole, board): EvResult<RiverAction>`: `bet1x = (d + c)/990`, `fold = −2`.
- `evResult(evByAction)`: a shared helper that builds the `EvResult`.

Steps:
- [ ] Write `river.test.ts`:
  - (a) `riverSums` equals a brute-force sum of `settle({ante:1,trips:0,play:m,...}).net` over all 990 dealers, for m = 1, 2, 4, on 30 seeded random deals (`shuffle(FULL_DECK, seed)`);
  - (b) `As Ks` on `Qs Js Ts 2h 3d` → `riverEv.action === 'bet1x'`, `evByAction.bet1x ≈ 503 · 990/990 = 503`, minus ties (compute the expected value by brute force in the test);
  - (c) the board plays a royal (`2h 3d` on `As Ks Qs Js Ts`): `bet1x === 0`, `fold === −2`, `action 'bet1x'`;
  - (d) `7c 2d` on `Ah Kd 9s 5c 3h`: action `fold`, `mistakeCost.bet1x > 0`;
  - (e) it throws on duplicate cards or wrong counts.
- [ ] Run `pnpm --filter @railbird/core test`; expect it to fail on the missing module.
- [ ] Implement it: one loop over the 45 live cards (i < j), with `evaluate7` for the dealer and one `evaluate7` for the player. Accumulate W, L, NQ, then apply the key formulas. Validate the input with the `evaluateHand`-style checks.
- [ ] Run the tests (pass) and commit: `feat(core): exact river EV`.

### Task 2: Basic strategy (`strategy.ts`)

**Files:**
- Create: `packages/core/src/strategy.ts`
- Test: `packages/core/test/strategy.test.ts`

**Interfaces (produces):**
- `type RuleId = 'PF_PAIR'|'PF_ACE'|'PF_KING'|'PF_QUEEN'|'PF_JACK'|'PF_CHECK'|'FL_TWO_PAIR'|'FL_HIDDEN_PAIR'|'FL_FLUSH_DRAW'|'FL_CHECK'|'RV_HIDDEN_PAIR'|'RV_21_OUTS'|'RV_FOLD'`
- `RULES: Readonly<Record<RuleId, { street: 'preflop'|'flop'|'river'; action: Action; hint: string }>>`. Actions: `PF_*` → `bet4x` except `PF_CHECK`, `FL_*` → `bet2x` except `FL_CHECK`, `RV_HIDDEN_PAIR` and `RV_21_OUTS` → `bet1x`, `RV_FOLD` → `fold`.
- `interface Advice { ruleId: RuleId; action: Action; hint: string }`
- `preflopAdvice(hole)`, `flopAdvice(hole, flop)`, `riverAdvice(hole, board)`
- `interface RiverFeatures { playerCategory: HandCategory; boardCategory: HandCategory; holePair: boolean; holeOnBoard: boolean; dealerOuts: number }`
- `riverFeatures(hole, board): RiverFeatures` and `riverRule(f: RiverFeatures): RuleId`
- `RIVER_OUTS_LIMIT = 21`
- `preflopClass(hole): string`: e.g. `'AA'`, `'AKs'`, `'T9o'`, high rank first.

Steps:
- [ ] Write `strategy.test.ts`:
  - **Preflop.** The brief's boundaries exactly, using `parseCards`:
    - `3c3d` → PF_PAIR; `2c2d` → PF_CHECK; `As2d` → PF_ACE;
    - `Ks2s` → PF_KING; `Kc4d` → PF_CHECK; `Kc5d` → PF_KING;
    - `Qs6s` → PF_QUEEN; `Qs5s` → PF_CHECK; `Qc8d` → PF_QUEEN; `Qc7d` → PF_CHECK;
    - `Js8s` → PF_JACK; `Js7s` → PF_CHECK; `JcTd` → PF_JACK; `Jc9d` → PF_CHECK; `Ts9s` → PF_CHECK.
    - Also check the counts over all 1,326 holdings (computed from the rules in the test).
  - **Flop.**
    - `2c2d | 2h 9s Kd` → FL_TWO_PAIR (a set); `2c2d | 5h 9s Kd` → FL_CHECK; `3c3d | 5h 9s Kd` → FL_HIDDEN_PAIR.
    - `Ac7d | 7h 9s Kd` → FL_HIDDEN_PAIR; `Ac4d | 9h 9s Kd` → FL_CHECK (a board pair isn't hidden).
    - `AhQd | 9h 9s 9d` → FL_CHECK (board trips); `As3s | Ks 8s 2d` → FL_FLUSH_DRAW; `9s3s | Ks 8s 2s`... has a made flush → FL_TWO_PAIR.
    - `9s3s | Ks 8s 2d` → FL_CHECK (no 10+ hidden); `Ts3c | Ks 8s 2s` → FL_FLUSH_DRAW; `Ac9c | 9h Ad 2s` → FL_TWO_PAIR.
  - **River.**
    - `Ac4d | 2h 2s 5d 9c Qh` → features `{Pair, Pair, false, false, 15}`: 5s(3) + 9s(3) + Qs(3) + 2s(2) + 4s?… The test computes outs by brute force with `evaluateHand`, and asserts `riverRule` from it.
    - `riverRule({ ..., dealerOuts: 20 })` → RV_21_OUTS; `21` → RV_FOLD.
    - A pocket pair → RV_HIDDEN_PAIR; the board plays a straight with no improvement → features `holePair=false`, and the rule depends on outs.
  - **Hints.** Every hint is non-empty, ≤ 80 characters, and matches none of `/casino|money|cash|\$|real/i`.
- [ ] Run the tests (they fail), implement, run them (pass), and commit: `feat(core): rule-based basic strategy with rule IDs`.

### Task 3: Flop EV (`ev/flop.ts`) with canonical cache

**Files:**
- Create: `packages/core/src/ev/canonical.ts`, `packages/core/src/ev/flop.ts`
- Test: `packages/core/test/ev/canonical.test.ts`, `packages/core/test/ev/flop.test.ts`
- Create: `packages/tools/solver/bench-flop.ts` (prints the ms per call)

**Interfaces (produces):**
- `canonicalKey(hole, board): string`: the lexicographically smallest of the 24 suit relabelings of `(sorted hole) | (sorted board)`, as card-strings.
- `type FlopAction = 'bet2x' | 'check'`
- `flopSums(hole, flop): { d: number; c: number; checkOpt: number; runouts: number }`: summed over 1,081 runouts. `checkOpt = Σ max(d_r + c_r, −1980)` per runout.
- `flopEv(hole, flop, cache?: Map<string, EvResult<FlopAction>>): EvResult<FlopAction>`:
  - `bet2x = (2d + c)/(1081·990)`;
  - `check = checkOpt/(1081·990)`.
  - The default module-level cache is keyed by `canonicalKey`.

Steps:
- [ ] Tests:
  - **Canonical.** `canonicalKey` is equal across all 24 suit permutations of 20 random deals, and differs for `AsKs|2s3s4h` vs `AsKs|2h3h4s`.
  - **Flop.**
    - (a) `flopSums` equals the sum over runouts of `riverSums` (from Task 1) for 2 seeded deals. This is a direct cross-module check.
    - (b) `AsAh | Ad Ac Kd` (quads) → `bet2x`.
    - (c) `7c2d | Ah Kd 9s` → `check`, `mistakeCost.bet2x > 0`.
    - (d) A second call with a suit-permuted input hits the cache: pass a cache Map and assert `size === 1`.
  - Each flop call is ~1M evals, so keep the flop tests at ≤ 6 calls.
- [ ] Implement it: per runout, evaluate the player, then loop over the 990 dealers. Reuse one `Int32Array` scratch. No allocation in the inner loops.
- [ ] Add `bench-flop.ts`: run 20 random flops and print the mean and p95 ms. Record the result in the final report.
- [ ] Commit: `feat(core): exact flop EV with canonical cache`.

### Task 4: Solver board pass (pure, testable)

**Files:**
- Create: `packages/tools/solver/core.ts` (re-exports `../../core/src/index`), `packages/tools/solver/tables.ts`, `packages/tools/solver/boardPass.ts`
- Modify: `packages/tools/tsconfig.json` (include `solver` and `../core/src/phe.d.ts`)
- Test: `packages/tools/test/solver/boardPass.test.ts`

**Interfaces (produces):**
- `tables.ts`:
  - `REPS: readonly { cls: string; a: Card; b: Card; combos: 6|4|12 }[]`: 169 representatives.
    - Pairs use suits s,h; suited hands use s,s; offsuit hands use s (high) and h (low).
  - `flopIndex(c0<c1<c2): number`: colex, 0..22099. `N_FLOPS = 22100`.
  - `CATEGORY_BY_SCORE: Int8Array(7463)`, `BLIND2_BY_SCORE: Float64Array(7463)` (2·bp), `QUALIFY = 1278`.
- `boardPass.ts`:
  - `interface Accumulators { d2: Float64Array; c2: Float64Array; checkOpt2: Float64Array; checkBasic2: Float64Array }`. Each is 169 × 22100, indexed `rep * N_FLOPS + flop`, in half-Antes.
  - `interface RiverStats { states: Float64Array; disagree: Float64Array; cost2: Float64Array /* by rule(3) × outs(0..45) */; top: RiverExample[] }`
  - `createAccumulators()`, `createRiverStats()`
  - `runBoard(board: Int32Array /*5 sorted*/, acc, stats, scratch): void`
  - `createScratch()`
- What `runBoard` does:
  1. scores all 1,081 holdings and the 47 six-card scores;
  2. sorts the keys `score*2048 + idx` in an `Int32Array`;
  3. walks the score groups, keeping per-card counts and snapshotting the NQ counts at 1278;
  4. for each rep disjoint from the board:
     - computes D2, C2, the optimal river value `max(2(D+C), −3960)` and the basic river value through `riverRule` (the same function as core, fed from precomputed features);
     - adds to its 10 flop rows;
     - updates the river stats when the two disagree.

Steps:
- [ ] Tests:
  - (a) **Brute force.** On 25 seeded random boards plus 3 crafted boards (a royal on board, four of a kind on board, a five-card straight flush on board), `runBoard` on a fresh accumulator gives, for each rep disjoint from the board, `d2/c2` row deltas equal to 2× `riverSums` × 1 (the board appears in all 10 of its flops, so check one flop row).
  - (b) **The whole accumulate path vs `flopEv`.** Run `runBoard` over all 1,176 boards containing flop `Kd 9s 4c`. For rep `AKo` (`As Kh`), the row for that flop gives `bet2x` and `check` equal to `flopEv(AsKh, Kd9s4c)` within 1e-12.
  - (c) The basic-check row equals the sum of `riverAdvice`-driven values computed by hand in the test.
  - (d) `REPS.length === 169`, the combos sum to 1,326, and `flopIndex` is a bijection over all 22,100 flops.
- [ ] Implement it, run the tests (pass), and commit: `feat(solver): board-major pass with inclusion–exclusion counts`.

### Task 5: Solve, outputs, worker run

**Files:**
- Create:
  - `packages/tools/solver/solveTree.ts` (pure flop and preflop solve from accumulators);
  - `packages/tools/solver/worker.ts`, `packages/tools/solver/solve.ts` (CLI);
  - `packages/tools/solver/ts-resolve.mjs`.
- Modify: `packages/tools/package.json` (script `"solve": "node --import ./solver/ts-resolve.mjs solver/solve.ts"`)
- Outputs (committed):
  - `packages/core/src/data/preflop.json`;
  - `packages/tools/solver/out/summary.json`;
  - `packages/tools/solver/out/close-calls.json`.
- Test: `packages/tools/test/solver/solveTree.test.ts`

**Interfaces (produces):**
- `solveTree(acc: Accumulators, stats: RiverStats): SolveResult`, which holds:
  - the `preflop` rows `{ hand, combos, bet4x, bet3x, check, best, basic }`;
  - `edgeOptimal`, `edgeBasic` (as fractions of the Ante, positive = house);
  - `flopCloseCalls: { hand, flop, basic: RuleId, optimal: FlopAction, cost }[]`, deduplicated by `canonicalKey` and sorted by hand then flop;
  - `preflopCloseCalls`;
  - the `river` summary.
- The math:
  - `ΣD_rep = Σ_flops d2/2 / 10`; then `bet4x = (4ΣD + ΣC)/(2118760·990)`, where 2,118,760 = C(50,5).
  - `check = mean over the 19,600 disjoint flops of max(bet2x_f, checkOpt_f)`.
  - The basic line uses `flopAdvice` and `preflopAdvice`.
- `preflop.json` = `{ schema: 1, unit: 'ante', classes: [{ hand, combos, bet4x, bet3x, check }] }`.

Steps:
- [ ] `solveTree.test.ts`: feed synthetic accumulators where every flop row is constant. Assert the closed-form preflop EVs, the edge weighting by combos (6/4/12 over 1,326) and the close-call detection.
- [ ] Implement `worker.ts`:
  - it pulls `(c0,c1)` prefix tasks from the main thread;
  - enumerates the boards with that prefix;
  - posts back its accumulators and stats, transferring the buffers.
- [ ] Implement `solve.ts`:
  - spawn `os.availableParallelism()` workers, sum the results, run `solveTree`;
  - cross-check 12 sampled (rep, flop) states against `flopEv`;
  - write the three outputs plus SHA-256s, the wall time and the core count into `summary.json`.
  - Flags: `--boards N`, a smoke subset (wrong edge, but exercises the path).
- [ ] Smoke run: `pnpm --filter @railbird/tools solve -- --boards 20000`. Expect it to finish and the cross-checks to show 0 mismatches on the covered flops.
- [ ] Full run in the background: `pnpm --filter @railbird/tools solve`. Record the wall time. **If the ETA is > 1 h, stop and propose a Rust port.**
- [ ] Commit the code + outputs: `feat(solver): exact whole-game solve, preflop table, close calls`.

### Task 6: Gate, golden tests, Monte Carlo

**Files:**
- Create:
  - `packages/tools/test/solver/outputs.test.ts`;
  - `packages/core/test/golden.test.ts`;
  - `packages/core/src/ev/preflop.ts`;
  - `packages/tools/solver/montecarlo.ts`.
- Test: `packages/core/test/ev/preflop.test.ts`

**Interfaces (produces):**
- `preflopEv(hole): EvResult<'bet4x'|'bet3x'|'check'>`, read from `data/preflop.json`.

Steps:
- [ ] `outputs.test.ts`:
  - the SHA-256 of each output equals `summary.json.checksums`;
  - `|edgeOptimal − 0.0219| ≤ 0.0001` (**the gate**);
  - `edgeBasic > edgeOptimal`;
  - the edge recomputed from `preflop.json` (combo-weighted max) equals `edgeOptimal` to 1e-12;
  - there are 169 classes.
- [ ] `golden.test.ts` (core):
  - **Preflop:** for all 169 classes, `preflopAdvice` agrees with `preflopEv` iff the class isn't in the preflop close calls.
  - **Flop:** 12 seeded random flop states plus the first 3 flop close calls. Agreement iff listed (after `canonicalKey`).
  - **River:** 300 seeded random states. Every disagreement has a (rule, outs) bucket with a non-zero `disagree` count in the river summary.
- [ ] `montecarlo.ts`: 1,000,000 hands, seeded. Basic strategy through `strategy.ts`, settled by `settle()`. Print the mean ± 1.96·sd/√n. Record it in `summary.json.monteCarlo` and check that it covers `edgeBasic`.
- [ ] Run `pnpm typecheck && pnpm test && pnpm guardrails`; all green. Commit: `test: solver gate, golden strategy-vs-EV, Monte Carlo sanity`.

---

## Results (2026-11-30)

**Gate: PASS.** The exact optimal-play house edge is **2.18497%** of the Ante (Trips excluded), inside [2.18%, 2.20%]. It's checked by `packages/tools/test/solver/outputs.test.ts`.

| | |
|---|---|
| Optimal-play edge | 2.184971% |
| Basic-strategy edge | 2.372624%. History: 2.402735% at first; 2.381400% after the 2026-12-01 fix to the river "hidden" rule (counterfeited hole cards no longer count); 2.372624% after adding `FL_UNDERPAIR` the same day |
| Gap | 0.187653% = preflop 0 + flop 0.077508% + river 0.110145% |
| Preflop close calls | **0**. The brief's 4x chart matches the exact EV on all 169 classes, including every boundary (33/22, K5o/K4o, Q6s/Q5s, Q8o/Q7o, J8s/J7s, JTo/J9o) |
| Flop close calls | 118,429 suit-canonical states (120,604 before `FL_UNDERPAIR`), 8.8% of all (holding, flop) states. Of the states the basic line actually reaches (a preflop check), 2.0% are close calls. By rule: `FL_CHECK` 101,707, `FL_HIDDEN_PAIR` 13,470, `FL_FLUSH_DRAW` 2,965, `FL_UNDERPAIR` 240 (mostly 44 on boards where betting still wins), `FL_TWO_PAIR` 47. The largest cost is 0.476 Antes |
| River | Basic ≠ exact on 1.73% of river decisions, with a mean cost of 0.085 Antes (1.85% and 0.118 before the fix). Most of it is `RV_21_OUTS` at exactly 19 outs, a common bucket just under the cutoff |
| Solver runtime | 123–150 s wall (2.6M boards, 6 workers) on a 6-core Apple A18 Pro (2P + 4E), Node 26.4, peak RSS 0.9 GB. No Rust port needed |
| Determinism | `preflop.json` is byte-identical across full runs; all outputs are identical with 2 vs 6 workers |
| Flop EV runtime | `flopEv` takes 38 ms mean and 40 ms p95 per uncached call (Node 26, one core) |
| Monte Carlo (sanity) | 40M hands, seed 2026: 2.460% (95% CI 2.306–2.614%) brackets 2.3726%. Earlier versions of the strategy: 2.469% (CI 2.315–2.623%) bracketed 2.3814%; 2.490% (CI 2.336–2.644%) bracketed 2.4027%. The 1M-hand runs vary by seed: 3.415% (CI 2.455–4.375%, seed 2026, about a 2σ miss), 1.964%, 2.025%, 2.865%. sd = 4.9 Antes per hand |

Outputs:
- `packages/core/src/data/preflop.json`: the game imports it through `@railbird/core` → `preflopEv` / `PREFLOP_TABLE`.
- `packages/tools/solver/out/{summary,close-calls,montecarlo}.json`.
