# S6 spec: Daily Heat Check + launch notes (P4)

**Goal.** The arcade mode of the web build: a 20-hand shoe dealt from today's seed, where heat builds on correct
decisions (never on wins), and a shareable result card at the end. "Launch" here means a short note of John's Netlify
steps. No site, account or deploy (PLAN §9 S6, brief §6 and §8).

## Rules
1. **Daily shoe.** The seed comes from the **local calendar date** (`YYYY-MM-DD`): FNV-1a over `railbird-heat:<date>`,
   as a uint32. Hand *i* (1..20) is core's `createHand({ seed: (daySeed + i − 1) >>> 0 })`, which uses core's RNG and
   shuffle, untouched. The same date gives the same 20 hands on every device. The web build plays only today's
   seed; `?day=YYYY-MM-DD` exists for tests and screenshots. The date is read each time Heat Check starts, so an
   app left open past midnight deals the new day's shoe on its next visit.
2. **Pure rules.** Ante = Blind = 10 practice chips, no Trips, no power-ups, no top-up. Start with 1,000 chips.
   Settlement is core's `settle()` through the hand machine. Without a top-up the bank can in theory go below zero
   (about 17 straight full losses); hands still deal, the HUD shows the negative chips, and the score floors at 0.
3. **Correct decisions.** These are graded exactly as at the Coach Table (`decide()` in `src/coach/session.ts`):
   the strategy rule's action is right, and in a close call (`mistakeCost[rule action] > 0` from core's exact EV)
   the solver's best action is right too. There is no Ask Artie in Heat Check. The choice buttons appear only once
   the decision's EV has answered, so a fast tap is graded the same as a slow one.
4. **Heat.** Tiers 1x → 2x → 3x → 5x. Every **3 correct decisions in a row** at a tier move heat up one tier
   (it stays at 5x after that). A **mistake drops one tier** (never below 1x) and resets the progress and the streak.
5. **HUD.** It shows the correct-decision streak and the best streak, the heat tier with its progress pips, the
   score, chips and hand `n/20`. Never a win streak.
6. **Score = chips × heat,** live: `max(0, chips) × current multiplier`. The final score uses the chips and heat
   after hand 20.
7. **End screen.** After hand 20: a result card. It shows the date, score, chips, final heat, correct decisions out
   of the total, best streak, the top tier reached, and a 20-square strip (one square per hand: every call right, or
   a mistake). Buttons: SHARE, then COACH TABLE.
8. **Share card.** A 1200×630 PNG: pixel art drawn at 400×210 and scaled ×3 with nearest neighbour (procedural
   placeholder until the G16 frame exists). SHARE uses the Web Share API with the PNG when the browser supports
   it, and otherwise downloads `railbird-heat-<date>.png`. The PNG is encoded when the shoe ends, so Web Share is
   called inside the tap (WebKit requires the user gesture). The text on the card names this game only: no real
   casinos, no banned names, no real-money language (a test scans it).
9. **Navigation.** The Coach Table's betting phase gets a third button, HEAT CHECK. `?mode=heat` opens Heat Check
   directly; COACH TABLE goes back.

## Out of scope
Unlimited seeds (iOS), saving today's result across reloads, the G16 frame art, leaderboards, and the
"Get the full game on iOS" call to action (there's no app yet).

## Launch note
`docs/launch/netlify.md`: John's steps to create the Netlify site from the repo using the existing `netlify.toml`.
