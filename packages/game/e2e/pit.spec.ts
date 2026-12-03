import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { coachState, expectTouchTargets, idle, labels, playByTheBook, tap } from './helpers';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/pit/', import.meta.url));
const PIT = '/?mode=pit&seed=11&still';

async function ready(page: Page, mode = 'pit') {
  await page.waitForFunction((m) => window.__coach?.ready === true && window.__coach.state().mode === m, mode);
}

test.describe("Regulars' Pit (iPhone 13/14)", () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('three regulars play the same dealer hand, settle, and drift over WATCH 25', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(PIT);
    await ready(page);
    expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'WATCH 25', 'MODES']);
    let s = await coachState(page);
    expect(s.pit!.seats.map((x) => [x.id, x.bank])).toEqual([['frank', 1000], ['nora', 1000], ['trixie', 1000]]);
    await expectTouchTargets(page);
    await page.screenshot({ path: `${SHOTS}01-welcome.png` });

    await tap(page, 'DEAL');
    await idle(page);
    s = await coachState(page);
    expect(s.phase).toBe('PREFLOP');
    expect(s.pit!.seats.every((x) => x.tag === '' && !x.faceUp && x.hole.length === 2)).toBe(true);
    expect(s.pit!.seats.map((x) => x.pose)).toEqual(['idle', 'idle', 'idle']);
    expect(s.dealerPose).toBe('idle');
    await expectTouchTargets(page);
    await page.screenshot({ path: `${SHOTS}02-preflop.png` });

    await playByTheBook(page);
    await idle(page);
    s = await coachState(page);
    expect(s.phase).toBe('SETTLE');
    for (const seat of s.pit!.seats) {
      expect(seat.faceUp).toBe(true);
      expect(seat.net).not.toBeNull();
      expect(seat.bank).toBe(1000 + seat.net!);
      expect(seat.history).toBe(2);
      expect(seat.tag).toMatch(/^(4X|2X|1X|FOLD) (\+\d+|-\d+|PUSH)$/);
      // Frank and Trixie's sprites (and Nora's reported pose) follow their result.
      expect(seat.pose).toBe(seat.net! > 0 ? 'win' : seat.net! < 0 ? 'loss' : 'idle');
    }
    expect(['clap', 'push', 'idle']).toContain(s.dealerPose);
    await page.screenshot({ path: `${SHOTS}03-showdown.png` });

    const before = s;
    await tap(page, 'WATCH 25');
    await idle(page);
    s = await coachState(page);
    expect(s.handNo).toBe(before.handNo + 25);
    expect(s.streak).toBe(before.streak);
    expect(s.pit!.watched!.hands).toBe(25);
    expect(s.pit!.watched!.you).toBe(s.chips - before.chips);
    s.pit!.seats.forEach((seat, i) => {
      expect(seat.bank - before.pit!.seats[i]!.bank).toBe(s.pit!.watched!.seats[i]);
      expect(seat.history).toBe(27);
    });
    expect(s.bubble.join(' ')).toMatch(/^25 HANDS: YOU/);
    expect(await labels(page)).toEqual(['NEXT HAND', 'TRIPS: OFF', 'WATCH 25', 'MODES']);
    await page.screenshot({ path: `${SHOTS}04-after-watch.png` });
  });

  test('MODES switches between the Pit, the Title, the Coach Table and back', async ({ page }) => {
    await page.goto(PIT);
    await ready(page);
    await tap(page, 'MODES');
    expect(await labels(page)).toEqual(['TITLE', 'HEAT CHECK', 'CLIMB', 'BACK']);
    expect((await coachState(page)).menu).toBe(true);
    await expectTouchTargets(page);
    await page.screenshot({ path: `${SHOTS}05-modes.png` });
    await tap(page, 'BACK');
    expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'WATCH 25', 'MODES']);
    // Away from the Coach Table, TITLE takes its slot; the Coach Table is one tap from the Title.
    await tap(page, 'MODES');
    await tap(page, 'TITLE');
    await page.waitForFunction(() => window.__menu?.scene === 'Title');
    await tap(page, 'COACH TABLE', '__menu');
    await ready(page, 'coach');
    await tap(page, 'MODES');
    // On the Coach Table, DRILLS takes the CLIMB slot (the Climb is one tap from the Title).
    expect(await labels(page)).toEqual(['DRILLS', 'HEAT CHECK', "REGULARS' PIT", 'BACK']);
    await tap(page, "REGULARS' PIT");
    await ready(page, 'pit');
  });
});

const DEVICES = [
  { name: 'iphone-se', w: 667, h: 375, dpr: 2, touch: true, k: 2 },
  { name: 'browser-1080p', w: 1920, h: 950, dpr: 1, touch: false, k: 2 },
] as const;

for (const d of DEVICES) {
  test.describe(`Pit on ${d.name}`, () => {
    test.use({ viewport: { width: d.w, height: d.h }, deviceScaleFactor: d.dpr, hasTouch: d.touch, isMobile: d.touch });

    test(`k=${d.k}: the regulars and buttons fit; screenshot mid-hand`, async ({ page }) => {
      await page.goto(PIT);
      await ready(page);
      expect((await page.evaluate(() => window.__coach!.view())).k).toBe(d.k);
      await tap(page, 'DEAL', '__coach', d.touch);
      await idle(page);
      await tap(page, 'CHECK', '__coach', d.touch);
      await idle(page);
      await expectTouchTargets(page);
      await page.screenshot({ path: `${SHOTS}${d.name}.png` });
    });
  });
}
