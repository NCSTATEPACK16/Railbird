import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../src/testHooks';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/heat/', import.meta.url));
const DAY = '2026-12-01';
const URL_DAY = (day: string) => `/?mode=heat&day=${day}&still`;
const TIERS = [1, 2, 3, 5];

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

async function ready(page: Page) {
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'heat');
}

async function idle(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__coach!.busy()), { timeout: 10000 }).toBe(false);
}

const state = (page: Page) => page.evaluate(() => window.__coach!.state());
const labels = (page: Page) => page.evaluate(() => window.__coach!.buttons().map((b) => b.label));
const press = (page: Page, label: string) => page.evaluate((l) => window.__coach!.press(l), label);

/** Taps the middle of an on-screen button through the real canvas hit-test. */
async function tap(page: Page, label: string) {
  const p = await page.evaluate((label) => {
    const c = window.__coach!;
    const v = c.view();
    const b = c.buttons().find((s) => s.label === label)!;
    const r = document.querySelector('#app canvas')!.getBoundingClientRect();
    const s = r.width / v.gameW;
    return { x: r.left + (b.hit.x + b.hit.w / 2 - v.offX) * s, y: r.top + (b.hit.y + b.hit.h / 2) * s };
  }, label);
  await page.touchscreen.tap(p.x, p.y);
}

/** PNG width and height from the IHDR chunk. */
function pngSize(buf: Buffer): [number, number] {
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test('a full daily shoe: heat follows correct calls, score = chips × heat, share card at the end', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    // Force the download path for SHARE (the Web Share sheet can't be driven from a test).
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await page.goto(URL_DAY(DAY));
  await ready(page);
  expect(await labels(page)).toEqual(['DEAL', 'COACH TABLE', 'TITLE']);
  let s = await state(page);
  expect(s.heat).toMatchObject({ day: DAY, multiplier: 1, score: 1000, handsPlayed: 0, over: false });
  await page.screenshot({ path: `${SHOTS}01-welcome.png` });

  // Our own model of the tier rule from the spec, driven by the verdicts the game reports.
  let tier = 0;
  let progress = 0;
  let decisions = 0;
  let shotUp = false;
  let shotDown = false;

  await tap(page, 'DEAL');
  for (let guard = 0; guard < 200; guard++) {
    await idle(page);
    s = await state(page);
    if (s.heat!.over) break;
    if (!s.decision) {
      expect(await labels(page)).toEqual(['NEXT HAND', 'COACH TABLE', 'TITLE']);
      await press(page, 'NEXT HAND');
      continue;
    }
    expect(await labels(page)).toHaveLength(2); // no Ask Artie in Heat Check
    // Buttons only show once the EV is in, so every call (close calls too) is graded the same way.
    expect(s.evReady, `decision ${decisions + 1}`).toBe(true);
    // Follow the advice, except a deliberate wrong call on the first decision of every fifth hand.
    const handsDone = s.heat!.handsPlayed;
    const wrongOnPurpose = handsDone % 5 === 4 && s.decision.street === 'preflop';
    const advised = { bet4x: 'BET 4X', bet2x: 'BET 2X', bet1x: 'BET 1X', check: 'CHECK', fold: 'FOLD' }[s.decision.action]!;
    const choice = wrongOnPurpose ? (await labels(page)).find((l) => l !== advised)! : advised;
    await press(page, choice);
    await idle(page);
    const after = await state(page);
    decisions++;
    const before = tier;
    if (after.lastCall!.verdict === 'right') {
      if (tier < 3 && progress + 1 >= 3) {
        tier++;
        progress = 0;
      } else progress = tier < 3 ? progress + 1 : 0;
    } else {
      tier = Math.max(0, tier - 1);
      progress = 0;
      expect(after.streak).toBe(0);
    }
    expect(after.heat!.multiplier, `decision ${decisions}`).toBe(TIERS[tier]);
    expect(after.heat!.progress).toBe(progress);
    expect(after.heat!.decisions).toBe(decisions);
    if (after.phase !== 'SETTLE' || !after.heat!.over) {
      expect(after.heat!.score).toBe(Math.max(0, after.chips) * TIERS[tier]!);
    }
    if (!shotUp && tier > before && tier >= 2) {
      shotUp = true;
      await page.screenshot({ path: `${SHOTS}02-heat-up.png` });
    }
    if (!shotDown && tier < before) {
      shotDown = true;
      await page.screenshot({ path: `${SHOTS}03-heat-drop.png` });
    }
  }

  s = await state(page);
  expect(s.heat!.over).toBe(true);
  expect(s.heat!.handsPlayed).toBe(20);
  expect(s.heat!.hands).toHaveLength(20);
  expect(s.heat!.hands.filter((h) => h === 'miss').length).toBeGreaterThanOrEqual(4);
  expect(s.heat!.score).toBe(Math.max(0, s.chips) * s.heat!.multiplier);
  expect(shotUp && shotDown).toBe(true);
  expect(await labels(page)).toEqual(['SHARE', 'COACH TABLE', 'TITLE']);
  await page.screenshot({ path: `${SHOTS}04-result.png` });

  // The 1200×630 PNG.
  const dataUrl = await page.evaluate(() => window.__coach!.shareCard!());
  expect(dataUrl).toMatch(/^data:image\/png;base64,/);
  const png = Buffer.from(dataUrl!.split(',')[1]!, 'base64');
  expect(pngSize(png)).toEqual([1200, 630]);
  writeFileSync(`${SHOTS}share-card.png`, png);

  // SHARE falls back to a download when the Web Share API can't take the file.
  await expect.poll(() => state(page).then((x) => x.heat!.shareReady)).toBe(true);
  const download = page.waitForEvent('download');
  await tap(page, 'SHARE');
  expect((await download).suggestedFilename()).toBe(`railbird-heat-${DAY}.png`);
});

test('the same day deals the same shoe on every load; another day deals a different one', async ({ page }) => {
  const firstDeal = async (day: string) => {
    await page.goto(URL_DAY(day));
    await ready(page);
    await press(page, 'DEAL');
    await idle(page);
    return page.evaluate(() => window.__coach!.cards().map((c) => c.card));
  };
  const a = await firstDeal(DAY);
  expect(await firstDeal(DAY)).toEqual(a);
  expect(await firstDeal('2026-12-02')).not.toEqual(a);
});

test('Coach Table and Heat Check link to each other', async ({ page }) => {
  await page.goto('/?mode=coach&still&seed=4');
  await page.waitForFunction(() => window.__coach?.ready === true);
  expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'TITLE', 'MODES']);
  // Heat Check moved from the Coach Table's column into MODES (the column's third slot is now END).
  await tap(page, 'MODES');
  await tap(page, 'HEAT CHECK');
  await ready(page);
  expect((await state(page)).heat!.handsPlayed).toBe(0);
  await tap(page, 'COACH TABLE');
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'coach');
});

test('without ?day the shoe follows the local date each time Heat Check starts', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 1, 23, 58));
  await page.goto('/?mode=heat&still');
  await ready(page);
  expect((await state(page)).heat!.day).toBe('2026-12-01');
  // The app stays open past midnight; the next visit to Heat Check deals the new day's shoe.
  await page.clock.setFixedTime(new Date(2026, 11, 2, 0, 3));
  await tap(page, 'COACH TABLE');
  await page.waitForFunction(() => window.__coach?.ready === true && window.__coach.state().mode === 'coach');
  await tap(page, 'MODES');
  await tap(page, 'HEAT CHECK');
  await ready(page);
  expect((await state(page)).heat!.day).toBe('2026-12-02');
});
