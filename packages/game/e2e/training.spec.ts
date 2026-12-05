// Training extras: X-Ray Felt, the auto hint, the mistake receipt and the drills. WebKit at iPhone 13/14 size.
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { CHOICE, coachState, expectTouchTargets, idle, labels, tap } from './helpers';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/training/', import.meta.url));

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const onScene = async (page: Page, scene: string) => {
  await page.waitForFunction((s) => window.__menu?.ready === true && window.__menu.scene === s, scene);
  await frames(page);
};
const onCoach = async (page: Page) => {
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'coach');
  await frames(page);
};
const menuState = (page: Page) => page.evaluate(() => window.__menu!.state());
const drill = async (page: Page) => (await menuState(page)).drill!;

/** Taps a point given in world px (the receipt has no button slot). */
async function tapWorld(page: Page, x: number, y: number) {
  await frames(page);
  const p = await page.evaluate(
    ([x, y]) => {
      const v = window.__coach!.view();
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      return { x: r.left + (x! - v.offX) * s, y: r.top + y! * s };
    },
    [x, y],
  );
  await page.touchscreen.tap(p.x, p.y);
}

/** The other choice than the book's at the current decision. */
async function wrongChoice(page: Page): Promise<string> {
  const d = (await coachState(page)).decision!;
  return CHOICE[d.choices.find((c) => c !== d.action) as keyof typeof CHOICE];
}

async function bookChoice(page: Page): Promise<string> {
  return CHOICE[(await coachState(page)).decision!.action as keyof typeof CHOICE];
}

/** Plays to settlement by the book from here. */
async function finishByTheBook(page: Page) {
  for (let guard = 0; guard < 6; guard++) {
    await idle(page);
    const s = await coachState(page);
    if (s.phase === 'SETTLE') return;
    await tap(page, await bookChoice(page));
  }
  throw new Error('the hand never settled');
}

test('X-Ray Felt and the auto hint: off by default, saved in Settings, on every street at the Coach Table only', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?still');
  await onScene(page, 'Title');
  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  expect((await menuState(page)).settings).toMatchObject({ xray: false, autoHint: false });
  await tap(page, 'X-RAY: OFF', '__menu');
  await tap(page, 'HINT: OFF', '__menu');
  expect((await menuState(page)).settings).toMatchObject({ xray: true, autoHint: true });
  await expectTouchTargets(page, '__menu');
  await page.screenshot({ path: `${SHOTS}01-settings.png` });
  await page.reload();
  await onScene(page, 'Title');
  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  expect(await labels(page, '__menu')).toEqual(expect.arrayContaining(['X-RAY: ON', 'HINT: ON']));

  // Seed 4, hand 1: an ace preflop (4X), nothing on the flop (check), then the river.
  await page.goto('/?mode=coach&still&seed=4');
  await onCoach(page);
  expect((await coachState(page)).xray).toBeNull(); // no decision yet
  await tap(page, 'DEAL');
  await idle(page);
  let s = await coachState(page);
  expect(s.decision!.street).toBe('preflop');
  expect(s.xray).toMatchObject({ state: 'ready', tones: ['best', 'worse'] });
  expect(s.xray!.lines).toEqual(['X-RAY  EV IN ANTES', expect.stringMatching(/^BET 4X {2}\+\d\.\d\d {2}BEST$/), expect.stringMatching(/^CHECK {2}[+-]\d\.\d\d$/)]);
  // The auto hint: Artie says the rule's hint, and the call counts as asked.
  expect(s.bubble.join(' ')).toBe('ANY ACE IS WORTH A 4X BET.');
  expect(s.asked).toBe(true);
  await page.screenshot({ path: `${SHOTS}02-xray-preflop.png` });

  await tap(page, 'CHECK'); // the wrong call, for the receipt
  await idle(page);
  // The flop EV comes from the Web Worker.
  await expect.poll(async () => (await coachState(page)).xray?.state, { timeout: 10_000 }).toBe('ready');
  s = await coachState(page);
  expect(s.decision!.street).toBe('flop');
  expect(s.xray!.lines[1]).toMatch(/^BET 2X {2}[+-]\d\.\d\d/);
  expect(s.xray!.lines.filter((l) => l.endsWith('BEST'))).toHaveLength(1);
  await page.screenshot({ path: `${SHOTS}03-xray-flop.png` });

  await tap(page, 'CHECK');
  await idle(page);
  await expect.poll(async () => (await coachState(page)).xray?.state).toBe('ready');
  s = await coachState(page);
  expect(s.decision!.street).toBe('river');
  expect(s.xray!.lines[2]).toMatch(/^FOLD {2}-2\.00/);
  expect(s.bubble.join(' ')).toMatch(/DEALER CARDS? BEATS? YOU/);
  await page.screenshot({ path: `${SHOTS}04-xray-river.png` });
  await tap(page, await bookChoice(page));
  await idle(page);
  s = await coachState(page);
  expect(s.phase).toBe('SETTLE');
  expect(s.xray).toBeNull();
  expect(s.streak).toBe(0); // the X-Ray and the hint count as asking: right calls keep the streak where it was
  expect(s.receipt!.lines).toEqual(expect.arrayContaining(['PREFLOP: CHECK, BOOK SAYS BET 4X']));

  // Heat Check inherits the table but not the training aids.
  await page.goto('/?mode=heat&still&day=2026-12-01');
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'heat');
  await frames(page);
  await tap(page, 'DEAL');
  await idle(page);
  s = await coachState(page);
  expect(s.decision).not.toBeNull();
  expect(s.xray).toBeNull();
  expect(s.asked).toBe(false);
});

test('mistake receipt: shows after a wrong call, one tap closes it, it never blocks the next deal', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?mode=coach&still&seed=4');
  await onCoach(page);
  // Training aids off (the defaults): no X-Ray, no auto hint.
  await tap(page, 'DEAL');
  await idle(page);
  let s = await coachState(page);
  expect(s.xray).toBeNull();
  expect(s.asked).toBe(false);
  await tap(page, await wrongChoice(page));
  await finishByTheBook(page);
  await expect.poll(async () => (await coachState(page)).receipt !== null).toBe(true);
  s = await coachState(page);
  const r = s.receipt!;
  expect(r.lines[0]).toBe('MISTAKE RECEIPT. TAP TO CLOSE.');
  expect(r.lines).toContain('PREFLOP: CHECK, BOOK SAYS BET 4X');
  expect(r.lines.find((l) => l.startsWith('THAT CHECK COST '))).toMatch(/^THAT CHECK COST \d\.\d\d ANTES$/);
  expect(r.rect.h).toBeGreaterThanOrEqual(44);
  expect(await labels(page)).toEqual(['NEXT HAND', 'TRIPS: OFF', 'END', 'MODES']);
  await page.screenshot({ path: `${SHOTS}05-receipt.png` });

  // One tap on it closes it.
  await tapWorld(page, r.rect.x + r.rect.w / 2, r.rect.y + r.rect.h / 2);
  await expect.poll(async () => (await coachState(page)).receipt).toBeNull();

  // Hand 2 by the book: a clean hand shows no receipt.
  await tap(page, 'NEXT HAND');
  await finishByTheBook(page);
  expect((await coachState(page)).receipt).toBeNull();

  // Hand 3 with a mistake, then NEXT HAND straight away: the receipt doesn't block the deal and goes with it.
  await tap(page, 'NEXT HAND');
  await idle(page);
  await tap(page, await wrongChoice(page));
  await finishByTheBook(page);
  await expect.poll(async () => (await coachState(page)).receipt !== null).toBe(true);
  await tap(page, 'NEXT HAND');
  await idle(page);
  s = await coachState(page);
  expect(s.handNo).toBe(4);
  expect(s.receipt).toBeNull();
  expect(s.decision).not.toBeNull();

  // END: the Results screen uses the same wording.
  await tap(page, await bookChoice(page));
  await finishByTheBook(page);
  await tap(page, 'END');
  await onScene(page, 'Results');
  expect((await menuState(page)).lines.some((l) => /^THAT (CHECK|BET \dX|FOLD) COST \d\.\d\d ANTES$/.test(l))).toBe(true);
});

test('drills: flashcards from the Title, the speed round from MODES, the best score survives a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?still&seed=4');
  await onScene(page, 'Title');
  await tap(page, 'DRILLS', '__menu');
  await onScene(page, 'Drills');
  expect(await labels(page, '__menu')).toEqual(['PREFLOP FLASHCARDS', 'RIVER SPEED ROUND', 'BACK']);
  await expectTouchTargets(page, '__menu');
  await page.screenshot({ path: `${SHOTS}06-drills.png` });

  // Preflop Flashcards: one right, one wrong.
  await tap(page, 'PREFLOP FLASHCARDS', '__menu');
  await onScene(page, 'Flashcards');
  expect(await labels(page, '__menu')).toEqual(['BET 4X', 'CHECK', 'DONE']);
  await expectTouchTargets(page, '__menu');
  let d = await drill(page);
  expect(d.hole).toHaveLength(2);
  await tap(page, d.advised === 'bet4x' ? 'BET 4X' : 'CHECK', '__menu');
  d = await drill(page);
  expect(d.result).toMatchObject({ right: true, gapLine: expect.stringMatching(/^(4X|CHECK) BEATS (CHECK|4X) BY \d\.\d\d ANTES$/) });
  expect(await labels(page, '__menu')).toEqual(['NEXT CARD', 'DONE']);
  await page.screenshot({ path: `${SHOTS}07-flash-right.png` });
  await tap(page, 'NEXT CARD', '__menu');
  d = await drill(page);
  expect(d.answered).toBe(false);
  await tap(page, d.advised === 'bet4x' ? 'CHECK' : 'BET 4X', '__menu');
  d = await drill(page);
  expect(d.result!.right).toBe(false);
  expect(d.run).toEqual({ seen: 2, right: 1, run: 0, bestRun: 1 });
  expect(d.stats).toMatchObject({ flashSeen: 2, flashRight: 1, flashBestRun: 1 });
  await page.screenshot({ path: `${SHOTS}08-flash-wrong.png` });
  await tap(page, 'DONE', '__menu');
  await onScene(page, 'Drills');
  expect((await menuState(page)).lines).toContain('1/2 RIGHT   BEST RUN 1');
  await tap(page, 'BACK', '__menu');
  await onScene(page, 'Title');

  // From the Coach Table's MODES menu.
  await page.goto('/?mode=coach&still&seed=4');
  await onCoach(page);
  await tap(page, 'MODES');
  expect(await labels(page)).toEqual(['DRILLS', 'HEAT CHECK', "REGULARS' PIT", 'BACK']);
  await tap(page, 'DRILLS');
  await onScene(page, 'Drills');
  await tap(page, 'RIVER SPEED ROUND', '__menu');
  await onScene(page, 'RiverDrill');
  expect(await labels(page, '__menu')).toEqual(['0-10', '11-20', '21-30', '31+', 'BET 1X', 'FOLD']);
  await expectTouchTargets(page, '__menu');

  for (let i = 0; i < 10; i++) {
    d = await drill(page);
    expect(d.answered).toBe(false);
    expect(d.board).toHaveLength(5);
    const bracket = [10, 20, 30, Infinity].findIndex((hi) => d.outs! <= hi);
    if (i === 0) {
      await tap(page, ['0-10', '11-20', '21-30', '31+'][bracket]!, '__menu');
      expect((await drill(page)).bracket).toBe(bracket);
      await page.screenshot({ path: `${SHOTS}09-river-board.png` });
    }
    await tap(page, d.advised === 'bet1x' ? 'BET 1X' : 'FOLD', '__menu');
    d = await drill(page);
    expect(d.result!.right).toBe(true);
    expect(d.result!.points).toBeGreaterThanOrEqual(100);
    if (i === 0) {
      expect(d.result!.points).toBeGreaterThanOrEqual(150); // the bracket bonus
      await page.screenshot({ path: `${SHOTS}10-river-feedback.png` });
    }
    await tap(page, i < 9 ? 'NEXT' : 'SCORE', '__menu');
  }
  d = await drill(page);
  expect(d.over).toBe(true);
  expect(d.round).toMatchObject({ boards: 10, right: 10, done: true });
  const score = d.round!.score;
  expect(score).toBeGreaterThan(1000);
  expect(d.stats).toMatchObject({ riverBest: score, riverRounds: 1 });
  expect(await labels(page, '__menu')).toEqual(['PLAY AGAIN', 'DRILLS']);
  await page.screenshot({ path: `${SHOTS}11-river-end.png` });

  // BACK from the hub returns to the Coach Table it came from.
  await tap(page, 'DRILLS', '__menu');
  await onScene(page, 'Drills');
  await tap(page, 'BACK', '__menu');
  await onCoach(page);

  await page.goto('/?mode=drills&still');
  await onScene(page, 'Drills');
  expect((await drill(page)).stats).toMatchObject({ flashSeen: 2, riverBest: score });
  expect((await menuState(page)).lines).toContain(`BEST SCORE ${score}`);
});
