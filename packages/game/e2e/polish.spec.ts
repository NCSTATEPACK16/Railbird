// Polish: the Title as home, Settings that persist, save/resume, the first-run tour, Results, sound
// events and the web-app install. WebKit at iPhone 13/14 size.
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { CHOICE, coachState, expectTouchTargets, idle, labels, playByTheBook, tap } from './helpers';

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/polish/', import.meta.url));

/** Two frames: Phaser hit-tests a newly built button only from the next update, so a tap must not land in the same frame. */
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const onScene = async (page: Page, scene: string) => {
  await page.waitForFunction((s) => window.__menu?.ready === true && window.__menu.scene === s, scene);
  await frames(page);
};
const onMode = async (page: Page, mode: string) => {
  await page.waitForFunction((m) => window.__coach?.ready === true && window.__coach.state().mode === m, mode);
  await frames(page);
};
const menuState = (page: Page) => page.evaluate(() => window.__menu!.state());

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

test('the Title is home: into every mode and back, with the tour once on the Coach Table', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?still');
  await onScene(page, 'Title');
  expect(await labels(page, '__menu')).toEqual(['COACH TABLE', 'DRILLS', 'DAILY HEAT CHECK', "REGULARS' PIT", 'HIGH-LIMIT CLIMB', 'SETTINGS']);
  expect((await menuState(page)).lines).toEqual(expect.arrayContaining(['RAILBIRD', 'PRACTICE CHIPS 1000   BEST STREAK 0']));
  await expectTouchTargets(page, '__menu');
  expect(await page.title()).toBe('Railbird');
  await page.screenshot({ path: `${SHOTS}01-title.png` });

  // First visit to the Coach Table from the Title: Artie's tour.
  await tap(page, 'COACH TABLE', '__menu');
  await onMode(page, 'coach');
  expect((await coachState(page)).tour).toBe(0);
  expect(await labels(page)).toEqual(['NEXT', 'SKIP']);
  await page.screenshot({ path: `${SHOTS}02-tour-bets.png` });
  await tap(page, 'NEXT');
  await tap(page, 'NEXT');
  expect((await coachState(page)).tour).toBe(2);
  await page.screenshot({ path: `${SHOTS}03-tour-ask.png` });
  await tap(page, 'SKIP');
  expect((await coachState(page)).tour).toBe(null);
  expect(await labels(page)).toEqual(['DEAL', 'TRIPS: OFF', 'TITLE', 'MODES']);
  await tap(page, 'TITLE');
  await onScene(page, 'Title');

  await tap(page, 'DAILY HEAT CHECK', '__menu');
  await onMode(page, 'heat');
  await tap(page, 'TITLE');
  await onScene(page, 'Title');

  await tap(page, "REGULARS' PIT", '__menu');
  await onMode(page, 'pit');
  await tap(page, 'MODES');
  await tap(page, 'TITLE');
  await onScene(page, 'Title');

  await tap(page, 'HIGH-LIMIT CLIMB', '__menu');
  await page.waitForFunction(() => window.__shop?.ready === true);
  await frames(page);
  await tap(page, 'MODES', '__shop');
  expect(await labels(page, '__shop')).toContain('TITLE');
  await frames(page); // the shop column grew from 2 to 4 buttons: new ones take taps from the next frame
  await tap(page, 'TITLE', '__shop');
  await onScene(page, 'Title');

  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  await tap(page, 'BACK', '__menu');
  await onScene(page, 'Title');

  // The tour was seen: a reload and a new visit go straight to the table.
  await page.reload();
  await onScene(page, 'Title');
  await tap(page, 'COACH TABLE', '__menu');
  await onMode(page, 'coach');
  expect((await coachState(page)).tour).toBe(null);
});

test('settings persist across a reload; reset asks first', async ({ page }) => {
  await page.goto('/');
  await onScene(page, 'Title');
  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  expect((await menuState(page)).settings).toEqual({ sound: true, volume: 8, dealSpeed: 'normal', reduceMotion: false, xray: false, autoHint: false });
  await expectTouchTargets(page, '__menu');
  await tap(page, 'SOUND: ON', '__menu');
  await tap(page, '-', '__menu');
  await tap(page, '-', '__menu');
  await tap(page, 'DEAL: NORMAL', '__menu');
  await tap(page, 'MOTION: FULL', '__menu');
  const changed = { sound: false, volume: 6, dealSpeed: 'fast', reduceMotion: true, xray: false, autoHint: false };
  expect((await menuState(page)).settings).toEqual(changed);
  expect(await labels(page, '__menu')).toEqual(['SOUND: OFF', '-', '+', 'DEAL: FAST', 'MOTION: REDUCED', 'X-RAY: OFF', 'HINT: OFF', 'REPLAY TOUR', 'RESET', 'BACK']);
  await page.screenshot({ path: `${SHOTS}04-settings.png` });

  await page.reload();
  await onScene(page, 'Title');
  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  expect((await menuState(page)).settings).toEqual(changed);
  expect((await menuState(page)).lines).toContain('6');

  await tap(page, 'RESET', '__menu');
  expect(await labels(page, '__menu')).toEqual(['ERASE', 'KEEP']);
  await frames(page);
  await page.screenshot({ path: `${SHOTS}05-reset-confirm.png` });
  await tap(page, 'KEEP', '__menu');
  expect(await labels(page, '__menu')).toContain('RESET');
});

test('chips and the best streak survive a reload; END shows the Results; reset erases progress', async ({ page }) => {
  test.setTimeout(90_000);
  // Seed 4's first hand is an ace: by the book it is one right call (bet 4x).
  await page.goto('/?mode=coach&still&seed=4');
  await onMode(page, 'coach');
  expect((await coachState(page)).tour).toBe(null); // deep links skip the tour
  await tap(page, 'DEAL');
  expect(await playByTheBook(page)).toBe(1);
  const after = await coachState(page);
  expect(after.best).toBe(1);

  await page.reload();
  await onMode(page, 'coach');
  let s = await coachState(page);
  expect([s.chips, s.best, s.streak]).toEqual([after.chips, 1, 0]);

  // One more hand with a wrong first call, then END.
  await tap(page, 'DEAL');
  await idle(page);
  s = await coachState(page);
  const wrong = s.decision!.choices.find((c) => c !== s.decision!.action)! as keyof typeof CHOICE;
  await tap(page, CHOICE[wrong]);
  await playByTheBook(page);
  const { chips, best } = await coachState(page);
  expect(await labels(page)).toEqual(['NEXT HAND', 'TRIPS: OFF', 'END', 'MODES']);
  await tap(page, 'END');
  await onScene(page, 'Results');
  const r = await menuState(page);
  expect(r.summary!.hands).toBe(1);
  expect(r.summary!.right).toBe(r.summary!.calls - 1);
  expect(r.summary!.mistakes).toHaveLength(1);
  expect(r.summary!.mistakes[0]!.take.length).toBeGreaterThan(0);
  expect(r.lines).toContain('SESSION RESULTS');
  expect(r.lines).toContain(`${chips}`);
  await expectTouchTargets(page, '__menu');
  await page.screenshot({ path: `${SHOTS}06-results.png` });

  // PLAY ON keeps the chips; the Title shows them.
  await tap(page, 'PLAY ON', '__menu');
  await onMode(page, 'coach');
  expect((await coachState(page)).chips).toBe(chips);
  await tap(page, 'TITLE');
  await onScene(page, 'Title');
  expect((await menuState(page)).lines).toContain(`PRACTICE CHIPS ${chips}   BEST STREAK ${best}`);

  // Reset progress: back to 1,000 chips and no best streak.
  await tap(page, 'SETTINGS', '__menu');
  await onScene(page, 'Settings');
  await tap(page, 'RESET', '__menu');
  await frames(page);
  await tap(page, 'ERASE', '__menu');
  await frames(page);
  await tap(page, 'BACK', '__menu');
  await onScene(page, 'Title');
  expect((await menuState(page)).lines).toContain('PRACTICE CHIPS 1000   BEST STREAK 0');
});

test('sound: locked until the first tap, then table events reach the player', async ({ page }) => {
  await page.goto('/?mode=coach&still&seed=4');
  await onMode(page, 'coach');
  expect(await page.evaluate(() => window.__audio!.state())).toBe('locked');
  await tap(page, 'DEAL');
  await playByTheBook(page);
  expect(await page.evaluate(() => window.__audio!.state())).not.toBe('locked');
  const heard = await page.evaluate(() => window.__audio!.heard());
  for (const e of ['tap', 'chips', 'deal', 'flip', 'result']) expect(heard).toContain(e);
});

test('installs as a web app: a landscape manifest and a service worker in the production build', async ({ page }) => {
  await page.goto('/');
  await onScene(page, 'Title');
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')!.getAttribute('href')!;
    return (await fetch(href)).json();
  });
  expect(manifest).toMatchObject({ short_name: 'Railbird', orientation: 'landscape', display: 'fullscreen' });
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  const scope = await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker.ready.then((r) => r.scope),
      new Promise<string>((resolve) => setTimeout(() => resolve('timeout'), 10_000)),
    ]),
  );
  expect(scope).toMatch(/^http:\/\/localhost:\d+\/$/);
});
