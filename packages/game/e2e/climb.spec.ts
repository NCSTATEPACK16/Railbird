import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { CHOICE, coachState, expectTouchTargets, idle, labels, playByTheBook, shopState, tap } from './helpers';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/climb/', import.meta.url));
const CLIMB = '/?mode=climb&seed=11&still';
const META_KEY = 'railbird.climb.v1';

async function shopReady(page: Page) {
  await page.waitForFunction(() => window.__shop?.ready === true);
}

async function floorReady(page: Page) {
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'climb');
}

/** Plays the current hand by the book through the press hook (fast; the taps are covered above). */
async function pressByTheBook(page: Page): Promise<number> {
  let calls = 0;
  for (let guard = 0; guard < 10; guard++) {
    await idle(page);
    const s = await coachState(page);
    if (s.phase === 'SETTLE') return calls;
    if (!s.decision) throw new Error(`stuck in ${s.phase}`);
    expect(await page.evaluate((l) => window.__coach!.press(l), CHOICE[s.decision.action as keyof typeof CHOICE])).toBe(true);
    calls++;
  }
  throw new Error('the hand never settled');
}

const ITEMS = [
  ['dealerStumbles', 8],
  ['insurance4x', 8],
  ['hotTrips', 6],
  ['peek', 2],
  ['whisper', 2],
] as const;
const SHOP_LABELS = ['BUY STUMBLES', 'BUY INSURANCE', 'BUY HOT TRIPS', 'BUY PEEK', 'BUY WHISPER', 'TO THE FLOOR', 'MODES'];

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

test('a Climb run: Comp Shop, Tunica with Hot Trips, the floor result', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(CLIMB);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await shopReady(page);

  let shop = await shopState(page);
  expect(shop).toMatchObject({ comps: 12, chips: 500, floor: 'TUNICA' });
  expect(shop.items.map((i) => [i.id, i.price, i.state])).toEqual(ITEMS.map(([id, price]) => [id, price, 'buy']));
  expect(shop.meta).toMatchObject({ runs: 0, bestReached: 0 });
  expect(await labels(page, '__shop')).toEqual(SHOP_LABELS);
  await expectTouchTargets(page, '__shop');
  await page.screenshot({ path: `${SHOTS}01-shop.png` });

  await tap(page, 'BUY HOT TRIPS', '__shop');
  await expect.poll(() => shopState(page).then((x) => x.comps)).toBe(6);
  shop = await shopState(page);
  expect(shop.items.map((i) => i.state)).toEqual(['short', 'short', 'owned', 'buy', 'buy']);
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
  // Clearing Tunica opens the shop for Atlantic City; falling short ends the run.
  const cleared = s.climb!.phase === 'shop';
  expect(['shop', 'failed']).toContain(s.climb!.phase);
  expect(s.climb!.comps).toBe(12 - 6 + calls + (cleared ? 5 : 0)); // welcome comps less Hot Trips, then earned
  expect(cleared).toBe(s.chips >= 450);
  expect(await labels(page)).toEqual(cleared ? ['COMP SHOP', 'MODES'] : ['NEW RUN', 'MODES']);
  expect(s.climb!.endPanel[0]).toBe(cleared ? 'TUNICA CLEARED' : 'RUN OVER ON TUNICA');
  await page.screenshot({ path: `${SHOTS}05-floor-end.png` });
});

test('floors: clear Tunica with Peek and Whisper, the shop again, fail Atlantic City, meta saved across a reload', async ({ page }) => {
  test.setTimeout(420_000); // about 2.5 min on a quiet machine; 26 hands
  await page.goto(CLIMB);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await shopReady(page);

  // Peek and Whisper cost 2 each: the welcome comps buy both (and no payout item on top).
  await tap(page, 'BUY PEEK', '__shop');
  await tap(page, 'BUY WHISPER', '__shop');
  await expect.poll(() => shopState(page).then((x) => x.comps)).toBe(8);
  expect((await shopState(page)).items.map((i) => i.state)).toEqual(['buy', 'buy', 'buy', 'owned', 'owned']);
  await page.screenshot({ path: `${SHOTS}06-shop-info-items.png` });

  await tap(page, 'TO THE FLOOR', '__shop');
  await floorReady(page);
  let s = await coachState(page);
  expect(s.climb).toMatchObject({ phase: 'floor', floor: 'TUNICA', floorIndex: 0, peeksLeft: 3, whispersLeft: 5 });

  // Hand 1: the Whisper speaks the exact EV of both choices.
  await page.evaluate(() => window.__coach!.press('DEAL'));
  await expect.poll(() => coachState(page).then((x) => x.bubble.join(' ')), { timeout: 15000 }).toContain('WHISPER');
  s = await coachState(page);
  expect(s.bubble.join(' ')).toMatch(/ANTES/);
  await page.screenshot({ path: `${SHOTS}07-whisper.png` });

  // Play Tunica out; the first peek hand gets a screenshot at the flop.
  let calls = 0;
  let shotPeek = false;
  let peeks = 0;
  for (let hand = 1; hand <= 12; hand++) {
    if (hand > 1) await page.evaluate(() => window.__coach!.press('NEXT HAND'));
    for (let guard = 0; guard < 10; guard++) {
      await idle(page);
      s = await coachState(page);
      if (s.phase === 'SETTLE') break;
      if (s.climb!.peekShown) {
        expect(s.climb!.peek).not.toBeNull();
        if (s.phase === 'FLOP' && !shotPeek) {
          shotPeek = true;
          expect(s.bubble.join(' ')).toMatch(/PEEK|WHISPER/); // the Whisper, while it lasts, speaks after the peek
          await page.screenshot({ path: `${SHOTS}08-peek.png` });
        }
      }
      const action = s.decision!.action as keyof typeof CHOICE;
      if (s.decision!.street === 'preflop' && action === 'check') peeks++;
      expect(await page.evaluate((l) => window.__coach!.press(l), CHOICE[action])).toBe(true);
      calls++;
    }
    await idle(page);
    s = await coachState(page);
    expect(s.climb!.handsPlayed).toBe(hand);
  }
  expect(shotPeek).toBe(true);
  expect(s.climb!.peeksLeft).toBe(Math.max(0, 3 - peeks));
  expect(s.climb!.whispersLeft).toBe(0);

  // Tunica cleared: the floor-end panel, comps with the bonus, and the way back to the shop.
  expect(s.climb).toMatchObject({ phase: 'shop', floor: 'TUNICA', floorIndex: 0, floorsCleared: 1 }); // the floor on the table
  expect(s.chips).toBeGreaterThanOrEqual(450);
  expect(s.climb!.comps).toBe(8 + calls + 5);
  expect(s.climb!.endPanel[0]).toBe('TUNICA CLEARED');
  expect(s.climb!.endPanel.join(' ')).toContain('NEXT: FLOOR 2 ATLANTIC CITY');
  expect(await labels(page)).toEqual(['COMP SHOP', 'MODES']);
  await expectTouchTargets(page);
  await page.screenshot({ path: `${SHOTS}09-floor-cleared.png` });
  const chips = s.chips;
  const comps = s.climb!.comps;

  // The shop again: chips and comps carry over, last floor's power-ups are gone.
  await tap(page, 'COMP SHOP');
  await shopReady(page);
  const shop = await shopState(page);
  expect(shop).toMatchObject({ floor: 'ATLANTIC CITY', floorIndex: 1, chips, comps });
  expect(shop.items.every((i) => i.state !== 'owned')).toBe(true);
  expect(await labels(page, '__shop')).toEqual(SHOP_LABELS);
  await page.screenshot({ path: `${SHOTS}10-shop-floor-2.png` });

  // Atlantic City: its own felt and sign, 14 hands, quota 550.
  await tap(page, 'TO THE FLOOR', '__shop');
  await floorReady(page);
  s = await coachState(page);
  expect(s.climb).toMatchObject({ phase: 'floor', floor: 'ATLANTIC CITY', floorIndex: 1, hands: 14, quota: 550, handsPlayed: 0, active: [] });
  expect(s.chips).toBe(chips);
  await page.screenshot({ path: `${SHOTS}11-atlantic-city.png` });

  for (let hand = 1; hand <= 14; hand++) {
    await page.evaluate((l) => window.__coach!.press(l), hand === 1 ? 'DEAL' : 'NEXT HAND');
    await pressByTheBook(page);
    await idle(page);
    s = await coachState(page);
    if (s.climb!.phase !== 'floor') break;
  }
  s = await coachState(page);
  expect(s.climb).toMatchObject({ phase: 'failed', floor: 'ATLANTIC CITY', floorsCleared: 1 });
  expect(s.chips).toBeLessThan(550);
  expect(s.climb!.endPanel[0]).toBe('RUN OVER ON ATLANTIC CITY');
  expect(s.climb!.meta).toMatchObject({ runs: 1, clears: 0, bestFloor: 1, bestReached: 2, unlocks: ['atlanticCity'] });
  expect(await labels(page)).toEqual(['NEW RUN', 'MODES']);
  await page.screenshot({ path: `${SHOTS}12-run-over.png` });

  // The meta survives a reload (localStorage); the next run's shop shows it.
  const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), META_KEY))!);
  expect(saved).toMatchObject({ runs: 1, bestFloor: 1, bestReached: 2 });
  await page.reload();
  await shopReady(page);
  const next = await shopState(page);
  expect(next).toMatchObject({ comps: 12, chips: 500, floor: 'TUNICA', floorIndex: 0 });
  expect(next.meta).toMatchObject({ runs: 1, bestFloor: 1, bestReached: 2 });
  await page.screenshot({ path: `${SHOTS}13-shop-your-climb.png` });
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
