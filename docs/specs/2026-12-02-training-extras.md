# Training extras spec: X-Ray Felt, mistake receipt, auto hint, drills

Branch `claude/training-extras-99bc66`, cut from the polish branch (`claude/title-sound-polish-8d101a`, PR #15).
Brief §5b and §6 (the Coach Table row); the S5 spec listed these as deferred.
Everything lives in `packages/game`. Core is only read: `preflopEv`, `flopEv`, `riverEv`, `PREFLOP_TABLE`, the
strategy rules and `riverFeatures`. Calls marked **(my call)** are mine to make within the brief; John can
overrule any of them. This spec doubles as the plan: the build order is its section order, and each pure module
is written test-first.

## Scope
X-Ray Felt, the hint toggle and the mistake receipt run on the Coach Table only. Heat Check, the Pit and the
Climb inherit `CoachTableScene` but switch these aids off through one hook, `trainingAids()`. Drills are free
Coach Table training features, not power-ups. Nothing here touches Climb floors, the Comp Shop or `climb/`,
which belong to the other lane.

## 1. Settings
- `Settings` gains `xray: boolean` and `autoHint: boolean`. Both are off by default.
  - A corrupt or missing field falls back to its default, field by field, as the other fields do.
  - An old save without these fields loads with both off.
- The Settings screen gets two new rows, X-RAY FELT (`X-RAY: ON/OFF`) and AUTO HINT (`HINT: ON/OFF`).
  - Eight rows and BACK no longer fit in one 44-px column, so the screen has two columns of four rows.
  - Left column: SOUND, VOLUME, DEAL SPEED, MOTION. Right column: X-RAY FELT, AUTO HINT, TUTORIAL, PROGRESS.
  - BACK sits centred under both columns.
  - Every hit area stays at least 44×44 and inside the core.

## 2. X-Ray Felt (brief §5b)
- **EV source.** The existing `EvClient` is used unchanged:
  - preflop is a lookup in the shipped JSON;
  - the river is 990 dealer holdings, enumerated on the main thread (on a microtask);
  - the flop goes to the existing Web Worker.
  The Coach Table already asks for every decision's EV, so X-Ray only reads `session.ev`.
- **Pure module `src/coach/xray.ts`.** `xray(decision, ev)` returns one of:
  - `pending`, while the flop worker is still working;
  - for each of the two offered choices: its EV (whole hand, in Antes), which one is best, the gap, and a tone.
  Preflop compares 4X with CHECK only; 3X is never offered.
- **Tones.**
  - `best` (lamp gold `#ffcf7a`) and `worse` (magenta `#c62570`).
  - When the gap is under 0.05 Antes, both choices are `even` (teal `#6e9195`).
  - Every tone is a palette role.
- **What it draws.** The tones colour the felt tint only. The panel's text stays high contrast: gold for the best line, cream for the other.
  - The Play spot is tinted with the bet's tone.
  - The Ante and Blind spots are tinted with the other choice's tone. A check rides on them, and a fold gives them up.
  - The tint is a 2-px ring on the spot's ellipse plus a checker-dithered fill. It sits on the felt, under the
    chip stacks and the cards.
- **The non-colour cue.** A small panel right of the Play spot (x 514, bottom y 352) shows:
  ```
  X-RAY  EV IN ANTES
  BET 4X  +1.66  BEST
  CHECK   +0.99
  ```
  The words carry the answer, so the colours are only a second channel. While the flop worker works, the panel reads `X-RAY  WORKING`.
- **X-Ray counts as asking (my call).**
  - With X-Ray on, every decision counts as asked. A right call keeps the streak where it is, as it does after ASK ARTIE.
  - The streak keeps meaning "right calls made on your own". The HUD never shows wins.
- The overlay hides when the decision ends, while cards are moving, on the run-out and showdown, and when the MODES menu or the tour is open.

## 3. Auto hint (brief §6: "Artie gives a hint before each decision (toggleable)")
- Nothing like it existed; ASK ARTIE was the only way to see a hint.
- With AUTO HINT on, Artie says the hint when each decision comes up. It is the same line ASK ARTIE gives, with the dealer-out count on the river.
  It replaces the prompt, and also the reaction to the previous call. The mistake receipt keeps the reaction's content.
  On a topped-up hand the preflop hint is led by `+1,000 practice chips.`, so the top-up notice isn't lost.
- **Counts as asking (my call),** for the same reason as X-Ray. ASK ARTIE stays on the column, and pressing it repeats the hint.

## 4. Mistake receipt (brief §5b output, §6)
- **Pure.** `handReceipt(log, handNo)` in `src/coach/summary.ts` returns the hand's wrong calls in street order,
  as the same `Mistake` records the Results screen ranks. Each record has a street, what you did, what the rule
  says, the cost in Antes, and Artie's line for the rule (`RULE_LINES[rule].wrong`).
- **Formatting reuses `mistakeLines()` from the Results screen.** That function now writes the cost the way the
  brief does: `THAT CHECK COST 0.34 ANTES` (Results shows the same line). A cost that hasn't arrived reads `COST N/A`.
  The receipt adds a total line when the hand has two or more mistakes.
- **When it shows.**
  - It appears at settlement after any hand with a wrong call, top left over the felt print: x 168, y 46, at most 252 wide.
    That area is clear of the cards, the streak HUD (which ends at y 43) and the result labels.
    The worst case, three wrong calls with the longest rule lines, still ends above the board (y 182); a test checks every mix of rules.
  - The title line reads `MISTAKE RECEIPT. TAP TO CLOSE.`
  - A flop cost that arrives late from the worker fills in and the receipt redraws.
  - One tap on the receipt dismisses it. Its hit area is the panel, at least 44 tall.
  - It never blocks a button. NEXT HAND, END, MODES and TRIPS all work while it shows, and NEXT HAND, END and MODES also clear it.
- A clean hand shows no receipt.

## 5. Drills (brief §6)
Two drills are reachable from the Title (the DRILLS button) and from the Coach Table's MODES menu. A hub
screen, `Drills`, lists them with their saved bests.

### Navigation
- **The Title** now holds six buttons. Six rows of 44 px no longer fit above the footer, so the buttons sit in
  a 2×3 grid of 160-wide pills (my call): `COACH TABLE | DRILLS`, `DAILY HEAT CHECK | REGULARS' PIT`,
  `HIGH-LIMIT CLIMB | SETTINGS`.
- **The Coach Table's MODES menu** (four buttons at most) becomes `DRILLS | HEAT CHECK | REGULARS' PIT | BACK`.
  - **(my call)** CLIMB left this menu. It stays one tap from the Title.
  - On the web the Climb is a teaser and the Drills are the free trainer, so the Drills belong on the trainer's menu.
- **MODES on the other tables** is unchanged (`TITLE | … | BACK`), and the Drills are one tap from the Title.
- **BACK** on the Drills hub returns to wherever the player came from, the Title or the Coach Table.
- **Deep link:** `?mode=drills` opens the hub. As with every other deep link, `?seed=N` fixes the draws.

### Preflop Flashcards (`src/drills/flashcards.ts`, pure)
- **The deck** is all 169 starting-hand classes from `PREFLOP_TABLE`, each with the rule (`preflopAdvice`) and the EV gap |EV(4X) − EV(CHECK)|.
- **Weighting, toward close and commonly missed hands.** A class's weight is the sum of:
  - 1, the base;
  - a closeness term, `4·e^(−gap/0.25)`;
  - a rule-boundary term of +3, for a class where moving the low card one rank flips the rule (K4o/K5o, Q7o/Q8o, Q5s/Q6s, J9o/JTo, J7s/J8s, 22/33, …).
  These are the hands players miss most, and they are derived from the rules rather than hand-listed. A class
  the player missed earlier this run counts triple.
- **A draw** picks a class by weight, then concrete suits for it from the seeded RNG.
- **Grading.** The player picks BET 4X or CHECK. The answer is graded against the rule; the preflop rule and the exact EV agree on all 169 classes, and a test checks that.
  The feedback appears at once. It shows RIGHT or NOT QUITE, Artie's rule line (`RULE_LINES[rule].right` or `.wrong`), and the EV gap: `4X BEATS CHECK BY 0.67 ANTES`.
- **The run** counts right / seen and the current run of right answers.
  - Saved: the lifetime right and seen counts, and the best run.
  - NEXT CARD deals another card. DONE returns to the hub.

### River Outs Speed Round (`src/drills/riverRound.ts`, pure)
- **A round** is 10 river boards, each on an 8-second clock.
- **Boards.** Most draws are the boards where the count matters: no hidden pair, and 12–30 dealer outs. One draw in five is a free draw, so hidden pairs still come up.
- **The answer.** The player picks BET 1X or FOLD. Before that they may also pick a dealer-outs bracket, `0-10 | 11-20 | 21-30 | 31+`; this is optional.
- **Grading** is the Coach Table's verdict: the rule's action is right, and in a close call by `riverEv` the solver's action is right too (`isCloseCall` from the session).
- **Score.**
  - A right answer scores 100, plus a speed bonus of up to 100 for the time left on the clock.
  - The right bracket adds 50.
  - A wrong answer or a timeout scores 0.
  - The best round score is saved.
- **The clock** is a wall clock (`performance.now()`) started when the board is drawn; the scene clock is stale until the scene's first update. It keeps running while the page is hidden.
- **Feedback** after each board: RIGHT or NOT QUITE, the real dealer-out count, and Artie's rule line. Then NEXT. The clock stops while the feedback shows.
- **The end screen** shows the score, the best score and right / 10. PLAY AGAIN, or DRILLS for the hub.

### Saving
- `src/save/drills.ts` is pure: `DrillStats { flashSeen, flashRight, flashBestRun, riverBest, riverRounds }`, saved in `railbird.drills.v1`.
  It uses the same field-by-field recovery as the profile.
- RESET PROGRESS also clears the drill stats. The confirm line says so.

## Copy
- Every new line is short and plain, about this game only, and uses practice chips only.
- A unit test scans every new line for casino names and real-money words. It also checks that every line fits its panel or bubble.

## Tests
- **Unit tests**, test-first, in `packages/game/test/training.test.ts`:
  - settings parse and defaults;
  - X-Ray: tones, pending, the even threshold, 3X ignored, the lines;
  - the receipt: one hand only, street order, a late cost fill, the total, `mistakeLines` wording;
  - flashcards: deck size, weights (close and boundary hands are heavier, misses count triple), seeded draws match their class, grading, the EV-gap line, rule and EV agreement on all 169 classes;
  - the river round: board mix, grading with close calls, scoring (speed, bracket, timeout), brackets, round end;
  - drill-stats parse and reset;
  - layouts: the Title grid, two-column Settings, drill screens with 44×44 targets inside the core and no overlaps;
  - the MODES labels.
- **WebKit e2e**, `e2e/training.spec.ts`: X-Ray on all three streets (flop through the worker), the receipt shown, dismissed and
  not blocking, auto hint, both drills with a saved best across a reload, and DRILLS from the Title and from MODES.
- Screenshots go to `docs/screenshots/training/`.

## Out of scope
- Mastery tracking per rule across sessions.
- Drill leaderboards.
- Haptics.
- An X-Ray view for Heat Check or the Climb. Coach's Whisper is the Climb's own power-up, and it belongs to the other lane.
