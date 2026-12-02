// Shared e2e helpers for the S7 suites: read the hooks and tap buttons through the real canvas hit-test.
import { expect, type Page } from '@playwright/test';
import '../src/testHooks';

export type Hook = '__coach' | '__shop' | '__menu';

export async function idle(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__coach!.busy()), { timeout: 15000 }).toBe(false);
}

export const coachState = (page: Page) => page.evaluate(() => window.__coach!.state());
export const shopState = (page: Page) => page.evaluate(() => window.__shop!.state());
export const labels = (page: Page, hook: Hook = '__coach') =>
  page.evaluate((h) => window[h]!.buttons().map((b) => b.label), hook);

/**
 * Taps the middle of an on-screen button. It waits two frames first: a button built this frame (a column
 * that grew or shrank) is hit-tested by Phaser only from the next update.
 */
export async function tap(page: Page, label: string, hook: Hook = '__coach', touch = true) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const p = await page.evaluate(
    ([label, h]) => {
      const c = window[h as Hook]!;
      const v = c.view();
      const b = c.buttons().find((s) => s.label === label);
      if (!b) throw new Error(`no ${label} button`);
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      return { x: r.left + (b.hit.x + b.hit.w / 2 - v.offX) * s, y: r.top + (b.hit.y + b.hit.h / 2) * s };
    },
    [label, hook],
  );
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** Every visible button: a hit area of at least 44×44 art px, inside the 640 core. */
export async function expectTouchTargets(page: Page, hook: Hook = '__coach') {
  const slots = await page.evaluate((h) => window[h]!.buttons(), hook);
  expect(slots.length).toBeGreaterThan(0);
  for (const b of slots) {
    expect(b.hit.w, b.label).toBeGreaterThanOrEqual(44);
    expect(b.hit.h, b.label).toBeGreaterThanOrEqual(44);
    expect(b.hit.x, b.label).toBeGreaterThanOrEqual(160);
    expect(b.hit.x + b.hit.w, b.label).toBeLessThanOrEqual(800);
    expect(b.hit.y, b.label).toBeGreaterThanOrEqual(0);
    expect(b.hit.y + b.hit.h, b.label).toBeLessThanOrEqual(360);
  }
}

export const CHOICE = { bet4x: 'BET 4X', bet2x: 'BET 2X', bet1x: 'BET 1X', check: 'CHECK', fold: 'FOLD' } as const;

/** Plays the current hand to settlement, following the strategy's advice. Returns the calls made. */
export async function playByTheBook(page: Page): Promise<number> {
  let calls = 0;
  for (let guard = 0; guard < 10; guard++) {
    await idle(page);
    const s = await coachState(page);
    if (s.phase === 'SETTLE') return calls;
    if (!s.decision) throw new Error(`stuck in ${s.phase}`);
    await tap(page, CHOICE[s.decision.action as keyof typeof CHOICE]);
    calls++;
  }
  throw new Error('the hand never settled');
}
