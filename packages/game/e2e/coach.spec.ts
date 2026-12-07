import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import '../src/testHooks';
import type { View } from '../src/view/scaling';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/coach/', import.meta.url));

// Seed 4's first hand: an ace preflop (PF_ACE, bet 4x), a flop to check (FL_CHECK), a river to bet (RV_21_OUTS).
const HAND = '/?mode=coach&still&seed=4';

async function ready(page: Page) {
  await page.waitForFunction(() => window.__coach?.ready === true);
}

async function idle(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__coach!.busy()), { timeout: 8000 }).toBe(false);
}

const state = (page: Page) => page.evaluate(() => window.__coach!.state());
const labels = (page: Page) => page.evaluate(() => window.__coach!.buttons().map((b) => b.label));

/** Taps (or clicks) the middle of an on-screen button, through the real canvas hit-test. */
async function tap(page: Page, label: string, touch = true) {
  const p = await page.evaluate((label) => {
    const c = window.__coach!;
    const v = c.view();
    const b = c.buttons().find((s) => s.label === label);
    if (!b) throw new Error(`no ${label} button`);
    const r = document.querySelector('#app canvas')!.getBoundingClientRect();
    const s = r.width / v.gameW;
    return { x: r.left + (b.hit.x + b.hit.w / 2 - v.offX) * s, y: r.top + (b.hit.y + b.hit.h / 2) * s };
  }, label);
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

test.describe('a coached hand (iPhone 13/14)', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('bet, ask, a wrong call, two right calls, showdown', async ({ page }) => {
    test.setTimeout(60_000); // a whole hand, plus a cold dev server when this runs first
    await page.goto(HAND);
    await ready(page);
    expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'TITLE', 'MODES']);
    let s = await state(page);
    expect([s.handNo, s.chips, s.streak]).toEqual([0, 1000, 0]);
    await page.screenshot({ path: `${SHOTS}01-welcome.png` });

    // Deal: Ante and Blind go out, two cards face up.
    await tap(page, 'DEAL');
    await idle(page);
    s = await state(page);
    expect(s.phase).toBe('PREFLOP');
    expect([s.handNo, s.chips]).toEqual([1, 980]);
    expect(s.decision).toMatchObject({ street: 'preflop', ruleId: 'PF_ACE', action: 'bet4x' });
    expect(await labels(page)).toEqual(['BET 4X', 'CHECK', 'ASK ARTIE']);
    const cards = await page.evaluate(() => window.__coach!.cards());
    expect(cards.map((c) => c.faceUp)).toEqual([true, false, true, false, false, false, false, false, false]);
    await page.screenshot({ path: `${SHOTS}02-preflop.png` });

    // Ask Artie: the core hint for PF_ACE.
    await tap(page, 'ASK ARTIE');
    s = await state(page);
    expect(s.asked).toBe(true);
    expect(s.pose).toBe('advise');
    expect(s.bubble.join(' ')).toBe('ANY ACE IS WORTH A 4X BET.');
    await page.screenshot({ path: `${SHOTS}03-ask-artie.png` });

    // Check anyway: a wrong call. Artie winces and the streak stays at 0.
    await tap(page, 'CHECK');
    await idle(page);
    s = await state(page);
    expect(s.lastCall).toEqual({ verdict: 'wrong', close: false, asked: true });
    expect(s.pose).toBe('wince');
    expect(s.streak).toBe(0);
    expect(s.phase).toBe('FLOP');
    expect(s.decision).toMatchObject({ street: 'flop', ruleId: 'FL_CHECK' });
    expect(await labels(page)).toEqual(['BET 2X', 'CHECK', 'ASK ARTIE']);
    await expect.poll(() => state(page).then((x) => x.evReady)).toBe(true);
    await page.screenshot({ path: `${SHOTS}04-flop-wrong-call.png` });

    // Flop: check, as the rule says, without asking. Streak 1.
    await tap(page, 'CHECK');
    await idle(page);
    s = await state(page);
    expect(s.lastCall?.verdict).toBe('right');
    expect(s.streak).toBe(1);
    expect(s.phase).toBe('RIVER');
    expect(s.decision).toMatchObject({ street: 'river', ruleId: 'RV_21_OUTS', action: 'bet1x' });
    expect(await labels(page)).toEqual(['BET 1X', 'FOLD', 'ASK ARTIE']);
    await expect.poll(() => state(page).then((x) => x.evReady)).toBe(true);
    await page.screenshot({ path: `${SHOTS}05-river.png` });

    // River: bet 1x. Streak 2, then the showdown settles through core.
    await tap(page, 'BET 1X');
    await idle(page);
    s = await state(page);
    expect(s.phase).toBe('SETTLE');
    expect(s.streak).toBe(2);
    expect(s.best).toBe(2);
    expect(s.labels.some((l) => l.startsWith('DEALER: '))).toBe(true);
    expect(s.labels.some((l) => l.startsWith('YOU: '))).toBe(true);
    expect(await labels(page)).toEqual(['NEXT HAND', 'TRIPS: OFF', 'END', 'MODES']);
    expect(await page.evaluate(() => window.__coach!.cards().every((c) => c.faceUp))).toBe(true);
    // Chips: 1000 - Ante - Blind - Play, plus everything the settlement paid back.
    const net = Number(s.labels.find((l) => l.endsWith(' CHIPS'))!.replace(' CHIPS', ''));
    expect(s.chips).toBe(1000 + net);
    // Dolly's sprite: a clap when you come out ahead, pushing the chips in when the house wins.
    expect(s.dealerPose).toBe(net > 0 ? 'clap' : net < 0 ? 'push' : 'idle');
    await page.screenshot({ path: `${SHOTS}06-showdown.png` });

    // Next hand: the hand number moves on and the labels clear; the streak carries over.
    await tap(page, 'TRIPS: OFF');
    expect(await labels(page)).toEqual(['NEXT HAND', 'TRIPS: ON', 'END', 'MODES']);
    await tap(page, 'NEXT HAND');
    await idle(page);
    s = await state(page);
    expect(s.handNo).toBe(2);
    expect(s.labels).toEqual([]);
    expect(s.streak).toBe(2);
    expect(s.chips).toBe(1000 + net - 30);
    await page.screenshot({ path: `${SHOTS}07-next-hand-trips.png` });
  });
});

const DEVICES = [
  { name: 'iphone-se', w: 667, h: 375, dpr: 2, touch: true, k: 2 },
  { name: 'iphone-pro-max', w: 956, h: 440, dpr: 3, touch: true, k: 3 },
  { name: 'ipad', w: 1180, h: 820, dpr: 2, touch: true, k: 3 },
  { name: 'browser-1080p', w: 1920, h: 950, dpr: 1, touch: false, k: 2 },
] as const;

for (const d of DEVICES) {
  test.describe(d.name, () => {
    test.use({ viewport: { width: d.w, height: d.h }, deviceScaleFactor: d.dpr, hasTouch: d.touch, isMobile: d.touch });

    test(`k=${d.k}: buttons and HUD sit inside the core; screenshot with Artie's hint`, async ({ page }) => {
      await page.goto(HAND);
      await ready(page);
      const view = (await page.evaluate(() => window.__coach!.view())) as View;
      expect(view.k).toBe(d.k);
      await tap(page, 'DEAL', d.touch);
      await idle(page);
      await tap(page, 'ASK ARTIE', d.touch);
      const slots = await page.evaluate(() => window.__coach!.buttons());
      for (const b of slots) {
        expect(b.hit.w).toBeGreaterThanOrEqual(44);
        expect(b.hit.h).toBeGreaterThanOrEqual(44);
        expect(b.hit.x).toBeGreaterThanOrEqual(160);
        expect(b.hit.x + b.hit.w).toBeLessThanOrEqual(800);
      }
      await page.screenshot({ path: `${SHOTS}${d.name}.png` });
    });
  });
}

test.describe('touch targets', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('every corner of the bottom button and the top corner of the top button respond (44-tall hit areas)', async ({ page }) => {
    await page.goto(HAND);
    await ready(page);
    await page.evaluate(() => window.__coach!.press('DEAL'));
    await idle(page);
    const corners = await page.evaluate(() => {
      const c = window.__coach!;
      const v = c.view();
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      const at = (x: number, y: number) => ({ x: r.left + (x - v.offX) * s, y: r.top + y * s });
      const b = c.buttons().find((x) => x.label === 'ASK ARTIE')!;
      const { x, y, w, h } = b.hit;
      return [at(x + 1, y + 1), at(x + w - 1, y + 1), at(x + 1, y + h - 1), at(x + w - 1, y + h - 1)];
    });
    // ASK ARTIE is the bottom slot: its corners reach into the gaps around the 32-tall pill.
    for (const p of corners) {
      await page.touchscreen.tap(p.x, p.y);
      await expect.poll(() => state(page).then((s) => s.asked)).toBe(true);
    }
    // The top slot's top-left corner: a 4x bet goes through.
    const top = await page.evaluate(() => {
      const c = window.__coach!;
      const v = c.view();
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      const b = c.buttons().find((x) => x.label === 'BET 4X')!;
      return { x: r.left + (b.hit.x + 1 - v.offX) * s, y: r.top + (b.hit.y + 1) * s };
    });
    await page.touchscreen.tap(top.x, top.y);
    await expect.poll(() => state(page).then((s) => s.lastCall !== null)).toBe(true);
  });
});

test.describe("Dolly's idle loop", () => {
  const open = async (page: Page, reduceMotion: boolean) => {
    await page.goto('/');
    await page.evaluate((r) => localStorage.setItem('railbird.settings.v1', JSON.stringify({ reduceMotion: r })), reduceMotion);
    await page.goto('/?mode=coach&seed=4');
    await ready(page);
  };

  test('breathes and blinks with full motion', async ({ page }) => {
    await open(page, false);
    expect(await state(page)).toMatchObject({ dealerPose: 'idle', dealerAnimating: true });
  });

  test('holds still under reduce motion', async ({ page }) => {
    await open(page, true);
    expect(await state(page)).toMatchObject({ dealerPose: 'idle', dealerAnimating: false });
  });
});
