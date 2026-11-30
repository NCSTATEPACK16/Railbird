# S1 — M1 Core Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the pure TypeScript dealer hold'em engine in `packages/core`: cards, seeded RNG, an evaluator behind our own interface, data-driven pay tables with `settle()`, and a typed hand state machine. Every `settle()` branch is tested and coverage is above 90%.

**Architecture:**
- A card is a plain integer `0..51` equal to `rank * 4 + suit`. This is the same encoding `phe` uses, so the evaluator needs no conversion on the hot path.
- `evaluator.ts` deep-imports `phe`'s 5/6/7-card functions and returns our own `HandScore`, where **higher is better** (1..7462). Nothing outside `evaluator.ts` imports `phe`.
- `settle()` takes bets plus the two `HandScore`s, not cards. The solver (S2) can then call it from rank counts, and the tables are injectable for Climb payout modifiers later.
- `handMachine.ts` is a pure reducer, `step(state, event) → state`, over a discriminated union of phases. It deals from a seeded deck and calls `settle()` at the end.

**Tech Stack:** TypeScript 7 (strict, `lib: ["ES2022"]`, no DOM, no `@types/node`), Vitest 5 with `@vitest/coverage-v8` 5.1.x, `fast-check` 4 (MIT), `phe` 0.6.0 (MIT, CommonJS, no Node built-ins).

**Spec:** `PROJECT_BRIEF.md` §0, §2–§4, §10; `docs/PLAN.md` §6 (what S2 needs) and §9 S1.

## Global Constraints

- Never write the trademarked game's name (or its abbreviation) anywhere under `packages/core/src`, including comments. Call the rules "dealer hold'em". `pnpm guardrails` enforces it.
- `packages/core/src` imports only relative modules and `phe`. No Phaser, DOM, Capacitor or Node built-ins. The tsconfig stays `lib: ["ES2022"]`, `types: []`.
- Dependencies are MIT/BSD/Apache-2.0/ISC/Zlib/0BSD only. New ones: `phe` (prod), `fast-check` and `@vitest/coverage-v8` (dev). All three are MIT.
- Rules, verbatim from brief §4:
  - Ante = Blind (required); Trips optional.
  - Preflop: check, or Play = 3x or 4x Ante. Flop: if no Play yet, check or Play = 2x. River: if no Play yet, Play = 1x or fold (lose Ante and Blind; Trips still resolves).
  - Dealer qualifies with a pair or better. Dealer doesn't qualify → Ante pushes; Play and Blind resolve normally.
  - Player wins → Play 1:1; Ante 1:1 if dealer qualified; Blind per table (push if below a straight). Dealer wins → Ante, Blind, Play lose. Tie → Ante, Blind, Play push.
  - Trips pays on the player's final hand regardless of the dealer.
- Blind table (odds to 1): Royal 500 · Straight Flush 50 · Quads 10 · Full House 3 · Flush 1.5 · Straight 1 · else push.
- Trips table (odds to 1): Royal 50 · Straight Flush 40 · Quads 30 · Full House 9 · Flush 7 · Straight 4 · Three of a Kind 3 · else lose.
- Core coverage ≥ 90% (lines, branches, functions, statements). `pnpm typecheck`, `pnpm test`, `pnpm guardrails` all green.

## Review Focus

1. **Royal flush vs straight flush.** The Blind pays 500 vs 50 and Trips 50 vs 40, so the evaluator must tell the royal apart from the other straight flushes. A wheel straight flush (A-2-3-4-5 suited) must not count as a royal. Tested in Task 3.
2. **The wheel straight (A-2-3-4-5)** ranks as the lowest straight, below 2-3-4-5-6. Tested in Task 3.
3. **Dealer doesn't qualify and still beats the player** (e.g. dealer ace-high over player king-high). Ante pushes, but Play and Blind *lose*. A common implementation bug is to push everything. Tested in Task 4.
4. **The player wins with a straight or better against a non-qualifying dealer.** The Blind still pays its table. Tested in Task 4.
5. **Illegal events** (a 2x bet preflop, folding preflop, a second Play bet after 4x, any event after SETTLE) must throw, not silently change state. Tested in Task 5.

---

### Task 1: Dependencies, test harness, cards and RNG

**Files:**
- Modify: `packages/core/package.json`, `packages/core/vitest.config.ts`, `CREDITS.md`
- Create: `packages/core/src/cards.ts`, `packages/core/src/rng.ts`
- Test: `packages/core/test/cards.test.ts`, `packages/core/test/rng.test.ts`

**Interfaces:**
- Produces (`cards.ts`):
  - `type Card = number` (0..51), `type Rank = number` (0=2 … 12=A), `type Suit = 0 | 1 | 2 | 3` (s, h, d, c).
  - `RANK_CHARS = '23456789TJQKA'`, `SUIT_CHARS = 'shdc'`.
  - `makeCard(rank: Rank, suit: Suit): Card`, `rankOf(c): Rank`, `suitOf(c): Suit`.
  - `parseCard(s: string): Card` (e.g. `'Ah'`, throws on bad input), `parseCards(s: string): Card[]` (space-separated), `cardToString(c): string`.
  - `FULL_DECK: readonly Card[]` (0..51 ascending), `deckWithout(dead: readonly Card[]): Card[]` (ascending, throws on an invalid card).
- Produces (`rng.ts`):
  - `type Rng = () => number` in [0, 1).
  - `mulberry32(seed: number): Rng` (seed coerced with `>>> 0`).
  - `shuffleWith<T>(items: readonly T[], rng: Rng): T[]`: Fisher–Yates on a copy, `j = Math.floor(rng() * (i + 1))`, i from the end down to 1.
  - `shuffle<T>(items: readonly T[], seed: number): T[]` = `shuffleWith(items, mulberry32(seed))`.
  - `shuffledDeck(seed: number): Card[]` = `shuffle(FULL_DECK, seed)`.

- [ ] **Step 1: Add deps.** `pnpm --filter @railbird/core add phe@0.6.0` and `pnpm --filter @railbird/core add -D fast-check@^4.11.0 @vitest/coverage-v8@5.1.2`. In `vitest.config.ts` turn on v8 coverage over `src/**/*.ts` (excluding `*.d.ts` and `index.ts`) with all four thresholds at 90. Change the `test` script to `vitest run --coverage`. Add `phe` and `fast-check` rows to `CREDITS.md`.
- [ ] **Step 2: Write failing tests.**
  - `cards.test.ts`: `parseCard('2s') === 0`, `parseCard('Ac') === 51`, `parseCard('Th') === 33`; `cardToString(parseCard(x)) === x` for all 52; `parseCard('1x')`, `'A'` and `'Ahh'` throw; `FULL_DECK.length === 52`; `deckWithout(parseCards('Ah Kd')).length === 50` and excludes both; `deckWithout([52])` throws.
  - `rng.test.ts`: `mulberry32(42)` produces the same first 5 values on two instances; the values are in [0, 1); a golden check pins the first 3 outputs of `mulberry32(1)`; `shuffledDeck(s)` is a permutation of `FULL_DECK`; property (fast-check, `fc.integer()` seeds): `shuffledDeck(s)` deep-equals `shuffledDeck(s)`; the input array is not mutated; seeds 1 and 2 give different decks.
- [ ] **Step 3: Run** `pnpm --filter @railbird/core exec vitest run test/cards.test.ts test/rng.test.ts` → FAIL (modules missing).
- [ ] **Step 4: Implement** `cards.ts` and `rng.ts` per the interfaces. Use the standard mulberry32 step (`a += 0x6D2B79F5`, two `Math.imul` mixes, `>>> 0` / 2^32).
- [ ] **Step 5: Run** the same command → PASS. Pin the golden values from the first run only after checking them against an independent mulberry32 reference computed in the REPL.
- [ ] **Step 6: Commit** `feat(core): cards encoding and seeded mulberry32 shuffle`.

### Task 2: Import ban test (core stays pure)

**Files:**
- Create: `packages/core/test/purity.test.ts`, `packages/core/test/env.d.ts`

**Interfaces:**
- Consumes: Vite's `import.meta.glob` (Vitest supports it). `env.d.ts` declares only the `glob` signature on `ImportMeta`, so core needs neither `@types/node` nor `vite/client`.

- [ ] **Step 1: Write the test.** Load every `../src/**/*.ts` and `../tsconfig.json` as raw strings with `import.meta.glob(..., { query: '?raw', import: 'default', eager: true })`. Assert:
  - at least 3 source files were found, so an empty glob can't pass;
  - every import specifier (`from '…'`, `import('…')`, `require('…')`, `export … from '…'`) is relative or exactly `phe` / starts with `phe/`;
  - no specifier matches `/phaser|capacitor|^node:|^(fs|path|os|crypto)$/i`;
  - no source matches `/\b(window|document|navigator|localStorage)\s*\./`;
  - the tsconfig `lib` contains no entry matching `/dom/i`.
  A second test feeds the checker a fake source `import Phaser from 'phaser'` and expects a violation, so the checker can't silently pass everything.
- [ ] **Step 2: Run** it → PASS with the Task 1 sources (it guards from now on). Temporarily add `import 'phaser'` to `rng.ts`, see it FAIL, then revert.
- [ ] **Step 3: Commit** `test(core): fail if core imports Phaser, DOM, Capacitor or Node built-ins`.

### Task 3: Evaluator behind our own interface

**Files:**
- Create: `packages/core/src/evaluator.ts`, `packages/core/src/phe.d.ts`
- Test: `packages/core/test/evaluator.test.ts`

**Interfaces:**
- Consumes: `Card`, `parseCards` from Task 1.
- Produces:
  - `type HandScore = number`: 1..7462, **higher is better**, equal means a tie. Internally `7463 - pheValue`.
  - `HandCategory` const object + union: `HighCard 0, Pair 1, TwoPair 2, ThreeOfAKind 3, Straight 4, Flush 5, FullHouse 6, FourOfAKind 7, StraightFlush 8, RoyalFlush 9`.
  - `MAX_SCORE = 7462` (royal flush).
  - `evaluate7(a, b, c, d, e, f, g: Card): HandScore`: the hot path, no array allocation.
  - `evaluateHand(cards: readonly Card[]): HandScore`: 5, 6 or 7 cards; throws on another count.
  - `categoryOf(score: HandScore): HandCategory`, using phe's category boundaries (pheValue > 6185 high card, > 3325 pair, > 2467 two pair, > 1609 trips, > 1599 straight, > 322 flush, > 166 full house, > 10 quads, else straight flush; pheValue 1 is the royal).
  - `CATEGORY_NAMES: readonly string[]` indexed by category (e.g. `'Royal Flush'`).
- `phe.d.ts` declares `phe/lib/evaluator5.js`, `evaluator6.js` and `evaluator7.js`, each with a default export of `(...cards: number[]) => number`.

- [ ] **Step 1: Write failing tests.**
  - Categories from 7 cards: `'Ah Kh Qh Jh Th 2c 3d'` → RoyalFlush with score 7462; `'9h Kh Qh Jh Th 2c 3d'` → StraightFlush; `'Ah 2h 3h 4h 5h 9c Kd'` → StraightFlush (not royal); quads, full house, flush, straight, trips, two pair, pair, high card one each.
  - The wheel: `'Ad 2c 3h 4s 5d 9c Kh'` is a Straight and scores below `'2d 3c 4h 5s 6d 9c Kh'`.
  - Kicker ordering: `'Ah Ad Kc 7s 5d 3c 2h'` > `'Ah Ad Qc 7s 5d 3c 2h'`.
  - `evaluateHand` on 5 and 6 cards agrees in category with known hands; 4 or 8 cards throw.
  - Property (fast-check, 7 distinct cards from `fc.shuffledSubarray(FULL_DECK, {minLength: 7, maxLength: 7})`): `evaluate7(...cards) === max over all 21 five-card subsets of evaluateHand(subset)`, and is invariant under permutation of the 7 cards.
- [ ] **Step 2: Run** `vitest run test/evaluator.test.ts` → FAIL.
- [ ] **Step 3: Implement** `evaluator.ts` with default imports from `phe/lib/evaluator{5,6,7}.js`.
- [ ] **Step 4: Run** → PASS. Then run `pnpm --filter @railbird/core typecheck` → PASS, which shows `phe` works under the no-DOM tsconfig.
- [ ] **Step 5: Browser ESM check (not committed).** From a scratch dir, run Vite's `build()` on a one-line entry that imports `evaluate7` from `packages/core/src/evaluator.ts`, with `build.target: 'es2022'`. Confirm it bundles without "externalized for browser compatibility" warnings and that the output runs and prints a royal = 7462 in Node as a plain ESM file. Record the result in the S1 hand-over note.
- [ ] **Step 6: Commit** `feat(core): evaluator interface over phe (higher score is better)`.

### Task 4: Pay tables and `settle()`

**Files:**
- Create: `packages/core/src/rules.ts`
- Test: `packages/core/test/rules.test.ts`, `packages/core/test/rules.property.test.ts`

**Interfaces:**
- Consumes: `HandScore`, `HandCategory`, `categoryOf`, `MAX_SCORE` from Task 3.
- Produces:
  - `type PayTable = Readonly<Partial<Record<HandCategory, number>>>`: odds to 1; a missing category means the "else" case.
  - `BLIND_PAY_TABLE`, `TRIPS_PAY_TABLE` (values in Global Constraints); `interface PayTables { blind: PayTable; trips: PayTable }`; `DEFAULT_PAY_TABLES`.
  - `DEALER_QUALIFIER = HandCategory.Pair`; `dealerQualifies(score): boolean`.
  - `type PreflopMultiple = 3 | 4`, `type PlayMultiple = 1 | 2 | 3 | 4`, `type PlayDecision = PlayMultiple | 'fold'`.
  - `interface SettleInput { ante: number; trips: number; play: PlayDecision; player: HandScore; dealer: HandScore; tables?: PayTables }`.
  - `type BetOutcome = 'win' | 'lose' | 'push' | 'none'`; `interface BetResult { stake: number; outcome: BetOutcome; net: number }`, where `net` is profit (+stake×odds on a win, −stake on a loss, 0 on a push or no bet).
  - `type HandOutcome = 'win' | 'lose' | 'tie' | 'fold'`.
  - `interface Settlement { outcome: HandOutcome; dealerQualifies: boolean; playerCategory: HandCategory; dealerCategory: HandCategory; ante: BetResult; blind: BetResult; play: BetResult; trips: BetResult; net: number }`, where `net` is the sum of the four nets.
  - `settle(input: SettleInput): Settlement`. Throws if `ante` isn't a finite number > 0 or `trips` isn't finite ≥ 0. Play stake = multiple × ante, or 0 on a fold. The Blind stake equals the Ante. The Trips outcome is `'none'` when the stake is 0.

- [ ] **Step 1: Write the `settle()` matrix (`rules.test.ts`).** Use `ante 10`, `trips 5`, `play 4` unless a case says otherwise. Build scores with `evaluateHand(parseCards(...))` so cases read as hands. Each case asserts every `BetResult` and `net`:
  - dealer qualifies × player wins, below a straight → ante +10, blind push 0, play +40.
  - dealer qualifies × player wins with a flush → blind +15.
  - dealer qualifies × player wins with a royal → blind +5000; trips +250.
  - dealer qualifies × dealer wins → ante −10, blind −10, play −40.
  - dealer qualifies × tie → all three push.
  - dealer doesn't qualify × player wins → ante push, play +40, blind per table (one case below a straight → push; one with a straight → +10).
  - dealer doesn't qualify × dealer wins (ace-high over king-high) → ante push, blind −10, play −40.
  - dealer doesn't qualify × tie → all push.
  - fold × dealer qualifies and fold × dealer doesn't qualify → ante −10, blind −10, play `{stake 0, outcome 'none', net 0}`, outcome `'fold'`.
  - Trips: every category in the table pays its odds × 5; two pair loses −5; trips 0 → `'none'`; trips resolves the same on a fold.
  - The Play stake for each of 1, 2, 3, 4 equals multiple × ante.
  - `settle` throws on ante 0, ante NaN and trips −1.
  - A custom `tables` argument (e.g. a Trips table paying 100 on a flush) is used instead of the default.
- [ ] **Step 2: Write the properties (`rules.property.test.ts`).** fast-check with arbitraries `score = fc.integer({min: 1, max: 7462})`, `ante = fc.integer({min: 1, max: 1000})`, `trips = fc.integer({min: 0, max: 1000})`, `play = fc.constantFrom(1, 2, 3, 4, 'fold')`:
  - A fold never pays Ante, Blind or Play: each of their `net` ≤ 0, and Play net === 0.
  - Trips never depends on the dealer: for any two dealer scores, `trips` is deep-equal.
  - A tie always pushes: with `player === dealer` and play ≠ fold, ante, blind and play are `'push'` with net 0.
  - Conservation: `net === ante.net + blind.net + play.net + trips.net`.
- [ ] **Step 3: Run** `vitest run test/rules*.test.ts` → FAIL.
- [ ] **Step 4: Implement** `rules.ts`. The `outcome` compares `player` against `dealer` (fold short-circuits). The Ante pushes when the dealer doesn't qualify and outcome is win/tie; it loses on lose/fold regardless.
- [ ] **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(core): data-driven pay tables and settle()`.

### Task 5: Hand state machine

**Files:**
- Create: `packages/core/src/handMachine.ts`
- Modify: `packages/core/src/index.ts` (re-export the public API of all five modules)
- Test: `packages/core/test/handMachine.test.ts`, `packages/core/test/handMachine.property.test.ts`

**Interfaces:**
- Consumes: `Card`, `shuffledDeck`, `evaluate7`, `settle`, `PayTables`, `Settlement`, `PlayMultiple` from Tasks 1–4.
- Produces:
  - `type Phase = 'BET' | 'PREFLOP' | 'FLOP' | 'RIVER' | 'SHOWDOWN' | 'SETTLE'`.
  - `interface Deal { player: readonly [Card, Card]; dealer: readonly [Card, Card]; board: readonly [Card, Card, Card, Card, Card] }`. Deal order from the deck: player = deck[0..1], dealer = deck[2..3], board = deck[4..8].
  - `type HandEvent = { type: 'PLACE_BETS'; ante: number; trips: number } | { type: 'CHECK' } | { type: 'PLAY'; multiple: PlayMultiple } | { type: 'FOLD' } | { type: 'CONTINUE' }`.
  - `type HandState`: a discriminated union on `phase`. Every state carries `deal: Deal` and `tables: PayTables`. From PREFLOP on, `ante` and `trips` are set. `play: PlayMultiple | 'fold' | null` (null = no Play bet yet). SETTLE adds `settlement: Settlement`.
  - `createHand(opts: { seed: number; tables?: PayTables } | { deck: readonly Card[]; tables?: PayTables }): HandState` (phase BET). A given `deck` must hold ≥ 9 distinct valid cards, or it throws.
  - `step(state: HandState, event: HandEvent): HandState`: pure, returns a new object, throws `IllegalEventError` (exported class, with `phase` and `event` fields) on an illegal event.
  - `legalEvents(state: HandState): HandEvent['type'][]` and `legalMultiples(state): PlayMultiple[]` (PREFLOP → [4, 3]; FLOP with no play → [2]; RIVER with no play → [1]; otherwise []).
  - `visibleBoard(state): readonly Card[]` (PREFLOP 0 cards, FLOP 3, RIVER and later 5) and `dealerRevealed(state): boolean` (true from SHOWDOWN on).
- Transitions:
  - BET: PLACE_BETS → PREFLOP (validated like `settle`).
  - PREFLOP: CHECK | PLAY 3/4 → FLOP.
  - FLOP: no play → CHECK | PLAY 2 → RIVER; play made → CONTINUE → RIVER.
  - RIVER: no play → PLAY 1 | FOLD → SHOWDOWN; play made → CONTINUE → SHOWDOWN.
  - SHOWDOWN: CONTINUE → SETTLE (computes the settlement with `evaluate7` on hole + board).
  - SETTLE: terminal; every event throws.

- [ ] **Step 1: Write failing tests (`handMachine.test.ts`).** Use rigged decks via `parseCards` for each line:
  - 4x preflop → CONTINUE ×3 → SETTLE with play 4, and a settlement equal to calling `settle` directly.
  - 3x preflop; check → 2x flop; check → check → 1x river; check → check → fold (outcome `'fold'`, Trips still settled).
  - `visibleBoard` lengths per phase; `dealerRevealed` false before SHOWDOWN.
  - Illegal: PLAY 2 preflop, FOLD preflop or on the flop, CHECK on the river, PLAY after 4x, CONTINUE in PREFLOP, PLACE_BETS twice, any event in SETTLE, PLACE_BETS with ante 0 → each throws `IllegalEventError` (or the validation error for ante 0).
  - `legalEvents` / `legalMultiples` for each phase.
  - `createHand({ deck })` with 8 cards, duplicates, or a card 52 → throws.
  - `step` doesn't mutate its input state.
- [ ] **Step 2: Write the properties (`handMachine.property.test.ts`).**
  - The same seed always deals the same hand: for `fc.integer()` seeds, `createHand({seed}).deal` deep-equals itself on a second call, and the 9 dealt cards are distinct.
  - Trips is independent of the dealer's cards, end to end: for a seed and a random strategy (`fc.constantFrom` lines), swap the dealer's two cards with two of the undealt deck cards. The `settlement.trips` is unchanged.
  - A random legal walk (always choose from `legalEvents`/`legalMultiples`) reaches SETTLE in ≤ 5 events after PLACE_BETS.
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement** `handMachine.ts` and the `index.ts` re-exports.
- [ ] **Step 5: Run the full gate:** `pnpm typecheck && pnpm test && pnpm guardrails`. Expected: all green and coverage ≥ 90% on all four metrics (the v8 thresholds fail the run otherwise).
- [ ] **Step 6: Commit** `feat(core): typed hand state machine`.

### Task 6: Review and hand-over

- [ ] **Step 1:** Run `/code-review` on the branch diff against `main` and fix the confirmed findings, test-first.
- [ ] **Step 2:** Write `S1-handover.md` to the shared notes folder. Cover the API decisions for John and S2 (card encoding, deck enumeration, the `settle()` shape, score direction), the `phe` ESM/browser result and the `evaluate7` throughput measured in Node.
- [ ] **Step 3:** Stop. Ask John before pushing or opening a PR.
