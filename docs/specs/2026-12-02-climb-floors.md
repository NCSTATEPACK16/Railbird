# Spec: High-Limit Climb floors 2–4, the rest of the Comp Shop, meta progress

**Goal.** The whole Climb from the brief (§6): Tunica → Atlantic City → Vegas → Monaco, each with N hands and a
chip quota, the Comp Shop between floors, and the run's best results kept between runs. This builds on S7
(`docs/specs/2026-12-01-s7-full-loop.md`). Calls the brief leaves open are marked *(my call)*. Every balance
number lives in one constant in `@railbird/core` and is provisional.

## 1. Floors (core: `packages/core/src/climb.ts`)
- `FLOORS` moves from the game into core, all four playable. The game's `climb/climb.ts` keeps the run state
  machine (it drives the Coach Table session) and asks core for the rules: `floorStatus()` says whether a floor
  is still going, cleared or failed, and `nextFloorIndex()` says what comes after a clear.
- A run starts with **500 chips** and **12 welcome comps** (as S7). Chips and comps carry from floor to floor.
  The Ante stays 10 on every floor *(my call: the quota and the hand count set the difficulty; a rising Ante
  would need the session to take a stake size, which is a later change)*.
- A floor ends after its hands, or early when the bank can't cover a full hand (60 chips). Under the quota at
  the end → **the run ends**. Clearing a floor gives +5 comps and opens the Comp Shop for the next floor;
  clearing Monaco clears the run.
- **Quotas are picked with the sim** (`pnpm --filter @railbird/tools climb:sim`, §5): a basic-strategy
  player with nothing bought, no Trips, clears each floor (given they reached it) at the target rate below.

| Floor | Hands | Quota | Target clear rate | Measured |
|---|---|---|---|---|
| Tunica | 12 | 450 | 64% (S7) | 63.4% |
| Atlantic City | 14 | 550 | 55% | 54.2% |
| Vegas | 16 | 710 | 45% | 45.7% |
| Monaco | 18 | 940 | 35% | 35.4% |

Measured on 200,000 fresh runs (§5). About **5.6%** of by-the-book runs with nothing bought clear all four
floors; the power-ups are what move that.

## 2. Comp Shop: the missing items (core: `modifiers.ts`, `ev/peek.ts`)
All five are `ModifierId`s, so the S7 test that the same seed deals the same cards under every subset of
modifiers, and that no modifier asks for randomness, now covers 32 subsets.

- **4x Insurance** was built in S7 (half of the first lost 4x Play bet back, once a floor). Unchanged; its
  measured value is re-checked by the sim.
- **Peek** *(my call on the timing)*: on **3 hands** a floor, Dolly shows you her first hole card **at the
  flop**. A peek is spent when you check preflop with peeks left; a 4x preflop bet never sees the flop
  decision, so it spends nothing. Information only: the card shown is the card already dealt.
  - Why the flop and not the deal: the flop and river EVs with one dealer card known are exact and fast
    (`flopEvPeek`: 1,035 runouts × 44 dealer cards; `riverEvPeek`: 44), so on a peek hand the call is graded
    with them. A known card at the deal would need a preflop solve (tens of millions of hands each) that a
    phone can't do per decision.
  - Grading stays as at the Coach Table: the book's call is right; on a close call the solver's call is right
    too. With a peek, the "solver" is the peek-aware EV, so using the peek well is never marked wrong.
- **Coach's Whisper**: for your **next 5 decisions** Artie gives the exact EV of both choices, in Antes, before
  you choose. One is spent on each decision made while it's active.
- **Prices** come from the measured value per floor, at S7's rate (8 comps ≈ 1.7 Antes, so 4.7 comps per Ante
  of value), with a floor of 2 comps. Values and prices are in §5.

## 3. Meta progress (core: `climbMeta.ts`; storage: the game's `climb/meta.ts`)
- Saved: `bestFloor` (most floors cleared in a run), `bestReached` (highest floor number reached, 1–4),
  `runs`, `clears` (runs that cleared Monaco), `unlocks` (floors whose previous floor was cleared).
- The same `KeyValueStore` and key as S7 (`railbird.climb.v1`); an old save without `bestReached` reads as
  `max(1, bestFloor + 1)` when runs > 0.
- **Cosmetic hook:** `COSMETIC_UNLOCKS` (empty for now) is a list of `{ id, kind, earned(meta) }`;
  `earnedCosmetics(meta)` returns the ids earned. Felts, card backs and the rest slot in there later without
  touching the save format.

## 4. Floor looks (game: `climb/floorLook.ts`)
Palette-only placeholders until G11. Each floor maps the table's felt and wall colours to other lines of
`art/palette/railbird.hex` and hangs a name sign on the wall, right of Dolly:

| Floor | Felt (lit / light / base / dark) | Wall | Sign |
|---|---|---|---|
| Tunica | green (unchanged) | burgundy stripes | gold on burgundy |
| Atlantic City | teal / blue / slate / navy | wood planks | cream on navy |
| Vegas | clay / red / burgundy / deep burgundy | ink and panel | warm on magenta |
| Monaco | slate / navy / panel / ink | gold stripes | ink on gold |

A test checks every colour of every look is a palette line. G11 art replaces `floorLook.ts` wholesale.

## 5. Measurements
From `pnpm --filter @railbird/tools climb:sim` (full run; output in `packages/tools/climb/out/climb-sim.json`).
A basic-strategy player, no Trips, nothing bought.

**Quotas.** 200,000 runs: Tunica keeps S7's 450; each later floor's quota is the 10-chip step whose clear rate,
over the banks of the players who cleared the floor before, is closest to the target. A bank that went broke
before the floor's last hand counts as failed.

Checked with a fresh seed (200,000 runs) under the quotas core ships:

| Floor | Hands | Quota | Target | Measured | Players who reached it |
|---|---|---|---|---|---|
| Tunica | 12 | 450 | 0.64 | 0.634 | 200,000 |
| Atlantic City | 14 | 550 | 0.55 | 0.542 | 126,835 |
| Vegas | 16 | 710 | 0.45 | 0.457 | 68,711 |
| Monaco | 18 | 940 | 0.35 | 0.354 | 31,418 |

Whole run cleared: 5.56%.

**Item values** (Antes over a 12-hand floor, mean ± standard error) and the prices they give
(`priceFor`: 8/1.7 comps per Ante, rounded, never under 2):

| Item | Value | n | Price |
|---|---|---|---|
| Dealer Stumbles | 1.715 ± 0.005 | 60,000 floors | 8 |
| 4x Insurance | 1.693 ± 0.003 | 60,000 floors | 8 |
| Hot Trips (Trips on) | 1.834 ± 0.005 | 60,000 floors | 6 (S7's exception: Trips' swing hurts the quota) |
| Peek | 0.504 ± 0.006 | 5,000 floors | 2 |
| Coach's Whisper | 0.003 ± 0.0004 | 2,500 floors | 2 (the floor price) |

- **Peek** is worth 0.168 Antes a peek (14,994 peeks); 99.9% of floors use all three. Its value is the
  peek-optimal EV minus the EV of playing the book with the card known, over the flop and river decisions.
- **Coach's Whisper** is worth almost nothing in chips to a player who already plays the book: 0.0006 Antes a
  decision, since the book's call is within a hair of the best one nearly everywhere. Its value is teaching,
  so it sits at the 2-comp floor. *(My call: it stays in the shop as a learning aid, not a power-up.)*
- **Welcome comps.** Peek and Whisper at 2 each mean the 12 welcome comps buy one payout item plus one
  information item, or both information items. The S7 rule "any one, never two" still holds for the payout
  items (the cheapest two cost 14).

## 6. Game changes
- Comp Shop: two rows of three cards (160×84). Row 1: Stumbles, Insurance, Hot Trips. Row 2: Peek, Whisper and
  a **YOUR CLIMB** card (best floor, best reached, runs, clears). A BUY button under each item card.
- Climb floor: the floor look; the HUD lists up to five power-ups (PEEK: n LEFT, WHISPER: n LEFT); the peeked
  card turns face up over Dolly's first card at the flop; Artie whispers the EVs.
- The floor-end panel: FLOOR CLEARED → the shop for the next floor; RUN OVER or RUN CLEARED with the meta.
- Fix found on the way: the Climb graded calls without the EV the worker had answered (the scene kept it on
  its own session copy), so a close call played the solver's way was marked wrong. It now grades with it.

## Out of scope
Floor art (G11), cosmetic rewards themselves, a rising Ante, the iOS gate for the Climb.
