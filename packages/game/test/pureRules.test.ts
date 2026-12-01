// Guardrail 4: power-ups live only in High-Limit Climb. Coach Table, Heat Check and Regulars' Pit settle
// with core's pure rules: the default pay tables and the pair-or-better qualifier.
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAY_TABLES, evaluate7, settle, type HandState } from '@railbird/core';
import { advance, decide, decision, newSession, startHand, type Choice, type Session } from '../src/coach/session';
import { newRun, runAdvance, runDecide, startRunHand, runOver } from '../src/heat/heat';
import { newPit, pitAdvance, pitDecide, startPitHand } from '../src/pit/pit';

const score = (hole: readonly number[], b: readonly number[]) => evaluate7(hole[0]!, hole[1]!, b[0]!, b[1]!, b[2]!, b[3]!, b[4]!);

function expectPure(hand: HandState): void {
  if (hand.phase !== 'SETTLE') throw new Error('not settled');
  expect(hand.tables).toBe(DEFAULT_PAY_TABLES);
  const pure = settle({
    ante: hand.ante,
    trips: hand.trips,
    play: hand.play,
    player: score(hand.deal.player, hand.deal.board),
    dealer: score(hand.deal.dealer, hand.deal.board),
  });
  expect(hand.settlement).toEqual(pure);
}

/** Alternates the advised and the other choice so every street and outcome gets played. */
const pick = (d: NonNullable<ReturnType<typeof decision>>, i: number): Choice =>
  i % 3 === 0 ? d.choices.find((c) => c !== d.advice.action)! : (d.advice.action as Choice);

describe('pure rules outside the Climb', () => {
  it('Coach Table: every settlement is settle() with the default tables and qualifier', () => {
    let s: Session = newSession({ seed: 777 });
    for (let i = 0; i < 60; i++) {
      s = startHand(s, { trips: i % 2 === 0 });
      while (s.hand!.phase !== 'SETTLE') {
        const d = decision(s);
        s = d ? decide(s, pick(d, i)).session : advance(s);
      }
      expectPure(s.hand!);
    }
  });

  it('Heat Check: the same', () => {
    let run = newRun('2026-12-01');
    let i = 0;
    while (!runOver(run)) {
      run = startRunHand(run);
      while (run.session.hand!.phase !== 'SETTLE') {
        const d = decision(run.session);
        run = d ? runDecide(run, pick(d, i++)).run : runAdvance(run);
      }
      expectPure(run.session.hand!);
    }
  });

  it("Regulars' Pit: the player and every regular", () => {
    let p = newPit({ seed: 4242 });
    for (let i = 0; i < 60; i++) {
      p = startPitHand(p, { trips: i % 2 === 1 });
      while (p.session.hand!.phase !== 'SETTLE') {
        const d = decision(p.session);
        p = d ? pitDecide(p, pick(d, i)).pit : pitAdvance(p);
      }
      const hand = p.session.hand!;
      expectPure(hand);
      for (const seat of p.seats) {
        expect(seat.result).toEqual(
          settle({
            ante: hand.ante,
            trips: seat.play!.trips ? hand.ante : 0,
            play: seat.play!.play,
            player: score(seat.hole!, hand.deal.board),
            dealer: score(hand.deal.dealer, hand.deal.board),
          }),
        );
      }
    }
  });

  it('no module outside src/climb imports the modifiers', () => {
    const sources = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
    const users = Object.entries(sources)
      .filter(([, text]) => /settleModified|floorEffects|HOT_TRIPS_PAY_TABLE|STUMBLE_QUALIFIER|qualifier:/.test(text))
      .map(([file]) => file);
    expect(users.every((f) => f.startsWith('../src/climb/') || f.includes('/scenes/Climb') || f.includes('/scenes/CompShop')), users.join(', ')).toBe(true);
    expect(users).toContain('../src/climb/climb.ts');
  });
});
