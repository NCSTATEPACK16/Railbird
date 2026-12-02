import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { coachState, expectTouchTargets, idle, labels, playByTheBook, shopState, tap } from './helpers';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/climb/', import.meta.url));
const CLIMB = '/?mode=climb&seed=11&still';
const META_KEY = 'railbird.climb.v1';

async function shopReady(page: Page) {
  await page.waitForFunction(() => window.__shop?.ready === true);
}

async function floorReady(page: Page) {
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'climb');
}

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

test('a Climb run: Comp Shop, Tunica with Hot Trips, the floor result, meta saved across a reload', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(CLIMB);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await shopReady(page);

  let shop = await shopState(page);
  expect(shop).toMatchObject({ comps: 12, chips: 500, floor: 'TUNICA' });
  expect(shop.items.map((i) => [i.id, i.price, i.state])).toEqual([
    ['dealerStumbles', 8, 'buy'],
    ['insurance4x', 8, 'buy'],
    ['hotTrips', 6, 'buy'],
  ]);
  expect(await labels(page, '__shop')).toEqual(['BUY STUMBLES', 'BUY INSURANCE', 'BUY HOT TRIPS', 'TO THE FLOOR', 'MODES']);
  await expectTouchTargets(page, '__shop');
  await page.screenshot({ path: `${SHOTS}01-shop.png` });

  await tap(page, 'BUY HOT TRIPS', '__shop');
  await expect.poll(() => shopState(page).then((x) => x.comps)).toBe(6);
  shop = await shopState(page);
  expect(shop.items.map((i) => i.state)).toEqual(['short', 'short', 'owned']);
  expect(shop.bubble.join(' ')).toContain('TRIPS ON');
  await tap(page, 'BUY STUMBLES', '__shop'); // can't afford: Artie says so, nothing changes
  await expect.poll(() => shopState(page).then((x) => x.bubble.join(' '))).toContain('MORE COMPS');
  expect((await shopState(page)).items[0]!.state).toBe('short');
  await page.screenshot({ path: `${SHOTS}02-shop-bought.png` });

  await tap(page, 'TO THE FLOOR', '__shop');
  await floorReady(page);
  let s = await coachState(page);
  expect(s.climb).toMatchObject({ phase: 'floor', floor: 'TUNICA', hands: 12, quota: 450, active: ['hotTrips'], handsPlayed: 0 });
  expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'MODES']);
  await tap(page, 'TRIPS: OFF');
  await expect.poll(() => coachState(page).then((x) => x.climb!.trips)).toBe(true);
  await expectTouchTargets(page);
  await page.screenshot({ path: `${SHOTS}03-floor.png` });

  // Play the floor by the book: every call is right, so comps = calls (+ the clear bonus).
  let calls = 0;
  let shotHand = false;
  for (let hand = 1; hand <= 12; hand++) {
    await tap(page, hand === 1 ? 'DEAL' : 'NEXT HAND');
    calls += await playByTheBook(page);
    await idle(page);
    s = await coachState(page);
    expect(s.climb!.handsPlayed).toBe(hand);
    if (!shotHand && s.climb!.lastChange.includes('hotTrips')) {
      shotHand = true;
      await page.screenshot({ path: `${SHOTS}04-hot-trips-paid.png` });
    }
    if (s.climb!.phase !== 'floor') break;
  }
  s = await coachState(page);
  const cleared = s.climb!.phase === 'cleared';
  expect(['cleared', 'failed']).toContain(s.climb!.phase);
  expect(s.climb!.comps).toBe(12 - 6 + calls + (cleared ? 5 : 0)); // welcome comps less Hot Trips, then earned
  expect(cleared).toBe(s.chips >= 450);
  expect(await labels(page)).toEqual(['NEW RUN', 'MODES']);
  expect(s.climb!.meta).toMatchObject({ runs: 1, bestFloor: cleared ? 1 : 0, clears: cleared ? 1 : 0 });
  await page.screenshot({ path: `${SHOTS}05-floor-end.png` });

  // The meta survives a reload (localStorage) and the next run reads it.
  const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), META_KEY))!);
  expect(saved.runs).toBe(1);
  await page.reload();
  await shopReady(page);
  expect((await shopState(page)).comps).toBe(12); // a fresh run
  await tap(page, 'TO THE FLOOR', '__shop');
  await floorReady(page);
  expect((await coachState(page)).climb!.meta.runs).toBe(1);
});

test('power-ups never change the cards: the same seed deals the same hands with and without Hot Trips', async ({ page }) => {
  test.setTimeout(120_000);
  const firstHands = async (buyFirst: boolean) => {
    await page.goto(CLIMB);
    await shopReady(page);
    if (buyFirst) await page.evaluate(() => window.__shop!.press('BUY HOT TRIPS'));
    await page.evaluate(() => window.__shop!.press('TO THE FLOOR'));
    await floorReady(page);
    const seen: number[][] = [];
    for (let hand = 1; hand <= 3; hand++) {
      await page.evaluate((l) => window.__coach!.press(l), hand === 1 ? 'DEAL' : 'NEXT HAND');
      await playByTheBook(page);
      seen.push(await page.evaluate(() => window.__coach!.cards().map((c) => c.card)));
    }
    return seen;
  };
  const plain = await firstHands(false);
  expect(await firstHands(true)).toEqual(plain);
});
