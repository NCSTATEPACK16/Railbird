# S5 spec: Coach Table (P4)

**Goal.** The first playable mode: a full dealer-vs-player hand at the Coach Table, with Artie coaching each decision.
It builds on S4's CardLab code (scaling, `spots.json` layout, `CardView`, `PixelButton`, the table art) and on
`@railbird/core` for every rule. The game reimplements no rules: the hand machine, `settle()`, the strategy rules
and the exact EVs all come from core.

## In scope
1. **A full hand** driven by core's `createHand` / `step`:
   - BET: Ante + Blind (equal; 10 chips each), with an optional Trips side bet (a toggle).
   - PREFLOP: BET 4X or CHECK. (Core also allows 3x; the table offers 4x only, as the brief's strategy does.)
   - FLOP: BET 2X or CHECK (only if the player checked preflop).
   - RIVER: BET 1X or FOLD (only if the player checked twice).
   - SHOWDOWN → SETTLE: core's `Settlement` pays each bet; the dealer's hand and the outcome are labelled.
   - After a Play bet the remaining board cards come out with no more decisions.
2. **Coaching** (pure module `src/coach/`, no Phaser):
   - The advice for each decision comes from core's `preflopAdvice`, `flopAdvice` and `riverAdvice`.
   - **Ask Artie** shows the hint for the current decision: the rule's hint from core, plus the dealer-outs count
     from `riverFeatures` on the river.
   - **Verdict.** A call is *right* when it matches the rule's action. In a **close call** (below) the solver's best
     action also counts as right, because the rule and the math disagree by a hair there and we don't punish the
     better play.
   - **Close call** = `ev.mistakeCost[advice.action] > 0` from core's `preflopEv` / `flopEv` / `riverEv`
     (S2's runtime definition; equivalent to the solver's close-call list, which is 5.9 MB and not shipped).
     Preflop has none. The flop EV (~40 ms) runs in a Web Worker; preflop and river run inline.
     If the worker has not answered when the player decides, the call is graded as not close.
   - **Streak.** A right call made without asking increments the right-call streak. A right call after asking
     leaves it unchanged. A wrong call resets it to 0. The HUD shows the streak and the best streak, never wins.
   - **Lines.** Artie's lines are keyed by rule ID: a *right* line, a *wrong* line and a *close* line for each of the
     13 rules, plus end-of-hand lines by outcome. The close line replaces the right/wrong line in a close call.
     No line mentions real casinos or real money (a test scans every line).
3. **Placeholders drawn in code:** Dolly (dealer) bust at the top centre, Artie at the right rail (96×96 silhouette
   busts with name tags, PLAN §4 rule 1), a speech bubble pointing at Artie, three pill buttons down the right
   (visible 96×32, hit areas ≥ 44×44 art px), chip stacks on the betting spots.
4. **Felt text drawn in code:** "RAILBIRD", "DEALER QUALIFIES WITH PAIR OR BETTER", the Blind pay table (from core's
   `BLIND_PAY_TABLE`, so it can't drift from the rules) and the Trips range, plus spot labels.
5. **HUD:** right-call streak (a 10-segment heat bar, the number and BEST) at the top left; chips, hand number and
   COACH TABLE at the top right, anchored to the safe area.
6. **Chips** are practice chips: 1,000 to start; if the player can't cover a hand, Artie hands over another 1,000.
7. **Routing:** the Coach Table is the default scene; `?scene=lab` opens CardLab. `?seed=N` fixes the shoe.
8. **Screenshots:** Playwright WebKit drives a hand (bet, ask, decide, showdown) and saves PNGs to
   `docs/screenshots/coach/`, plus touch-target checks for the three button slots.

## Out of scope (follow-ups)
X-Ray Felt, the mistake receipt, drills, the hint-before-each-decision toggle, SFX, final art, Artie's animated
reactions (the placeholder only swaps a pose tint), Daily Heat Check (S6).

## Layout (world px, from `spots.json` and the approved prototype)
| Element | Position |
|---|---|
| Felt text | left column at x 178, y 110–238 |
| Dealer cards / board / player cards | `spots.json` anchors |
| Dolly | bust centre (480, 48) |
| Artie | bust centre (728, 304) |
| Buttons | visible x 696, 96×32 at y 128 / 172 / 216; hit 96×44 centred on each |
| Bubble | 152 wide, x 528, bottom y 310, tail toward Artie |
| HUD | 8 px inside the core; pushed in when a safe-area inset reaches the core |
| Result labels | dealer: right of the dealer's cards (541, 148), below the shoe; player: left of the player's cards, right edge 306 |

The prototype put the dealer label left of the dealer's cards and a net-chips float over the board. Here both would
cover the felt print or the cards, so the dealer label sits right of the dealer's cards and the net goes in the
player label.
