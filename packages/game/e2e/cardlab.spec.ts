import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import '../src/testHooks';
import type { View } from '../src/view/scaling';
import type { ButtonSlot } from '../src/view/buttons';

// PLAN §3 device rows, as landscape CSS viewport × devicePixelRatio.
const DEVICES = [
  { name: 'iphone-13-14', w: 844, h: 390, dpr: 3, touch: true, k: 3, gameW: 844 },
  { name: 'iphone-15-16', w: 852, h: 393, dpr: 3, touch: true, k: 3, gameW: 852 },
  { name: 'iphone-pro-max', w: 956, h: 440, dpr: 3, touch: true, k: 3, gameW: 956 },
  { name: 'iphone-se', w: 667, h: 375, dpr: 2, touch: true, k: 2, gameW: 667 },
  { name: 'ipad', w: 1180, h: 820, dpr: 2, touch: true, k: 3, gameW: 786 },
  { name: 'browser-1080p', w: 1920, h: 950, dpr: 1, touch: false, k: 2, gameW: 960 },
] as const;

const SHOTS = fileURLToPath(new URL('../../../docs/screenshots/cardlab/', import.meta.url));
const INK = 'rgb(25, 21, 38)'; // the palette's #191526

async function ready(page: Page) {
  await page.waitForFunction(() => window.__cardlab?.ready === true);
}

async function settle(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__cardlab!.busy()), { timeout: 5000 }).toBe(false);
}

/** CSS point at the centre of a button's hit area, via the same world → device mapping the game uses. */
async function buttonCentre(page: Page, label: string) {
  return page.evaluate((label) => {
    const lab = window.__cardlab!;
    const v = lab.view();
    const b = lab.buttons().find((s: ButtonSlot) => s.label === label)!;
    const r = document.querySelector('#app canvas')!.getBoundingClientRect();
    const scale = r.width / v.gameW; // CSS px per art px
    return { x: r.left + (b.hit.x + b.hit.w / 2 - v.offX) * scale, y: r.top + (b.hit.y + b.hit.h / 2) * scale };
  }, label);
}

for (const d of DEVICES) {
  test.describe(d.name, () => {
    test.use({ viewport: { width: d.w, height: d.h }, deviceScaleFactor: d.dpr, hasTouch: d.touch, isMobile: d.touch });

    test(`k=${d.k}, ${d.gameW} wide, letterboxed in ink; deal, flip, screenshot`, async ({ page }) => {
      await page.goto('/?scene=lab&still&seed=7');
      await ready(page);

      const view = (await page.evaluate(() => window.__cardlab!.view())) as View;
      expect(view.k).toBe(d.k);
      expect(view.gameW).toBe(d.gameW);
      expect(view.dpr).toBe(d.dpr);

      const canvas = await page.evaluate(() => {
        const c = document.querySelector('#app canvas') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        return { w: c.width, h: c.height, cssW: r.width, cssH: r.height, left: r.left, top: r.top };
      });
      expect(canvas.w).toBe(d.gameW * d.k);
      expect(canvas.h).toBe(360 * d.k);
      // One art pixel = exactly k device pixels.
      expect(canvas.cssW * d.dpr).toBeCloseTo(canvas.w, 0);
      expect(canvas.cssH * d.dpr).toBeCloseTo(canvas.h, 0);
      // Centred, with the remainder letterboxed in ink.
      expect(Math.abs(canvas.left - (d.w - canvas.cssW) / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(canvas.top - (d.h - canvas.cssH) / 2)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(INK);

      const deal = await buttonCentre(page, 'DEAL');
      if (d.touch) await page.touchscreen.tap(deal.x, deal.y);
      else await page.mouse.click(deal.x, deal.y);
      await expect.poll(() => page.evaluate(() => window.__cardlab!.cards().every((c) => c.visible))).toBe(true);
      await settle(page);

      const flip = await buttonCentre(page, 'FLIP');
      for (let i = 0; i < 3; i++) {
        if (d.touch) await page.touchscreen.tap(flip.x, flip.y);
        else await page.mouse.click(flip.x, flip.y);
        await settle(page);
      }

      const cards = await page.evaluate(() => window.__cardlab!.cards());
      expect(cards.every((c) => c.faceUp && c.visible)).toBe(true);
      // Cards come to rest on the spots.json anchors, on whole art pixels.
      expect(cards.map((c) => [c.x, c.y])).toEqual([
        [338, 300], [451, 142], [394, 300], [509, 142], [368, 218], [424, 218], [480, 218], [536, 218], [592, 218],
      ]);

      await page.screenshot({ path: `${SHOTS}${d.name}.png` });
    });
  });
}

test.describe('touch targets', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('the whole 44×44 hit area of a button responds, not just its middle', async ({ page }) => {
    await page.goto('/?scene=lab&still&seed=7');
    await ready(page);
    const corners = await page.evaluate(() => {
      const lab = window.__cardlab!;
      const v = lab.view();
      const b = lab.buttons().find((s) => s.label === 'DEAL')!;
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      const at = (x: number, y: number) => ({ x: r.left + (x - v.offX) * s, y: r.top + y * s });
      const { x, y, w, h } = b.hit;
      return [at(x + 1, y + 1), at(x + w - 1, y + 1), at(x + 1, y + h - 1), at(x + w - 1, y + h - 1)];
    });
    for (const p of corners) {
      await page.evaluate(() => window.__cardlab!.press('RESET'));
      await page.touchscreen.tap(p.x, p.y);
      await expect.poll(() => page.evaluate(() => window.__cardlab!.busy())).toBe(true);
      await settle(page);
    }
  });
});

test.describe('feel', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  test('a dragged card follows the finger and springs home on release', async ({ page }) => {
    await page.goto('/?scene=lab&still&seed=7');
    await ready(page);
    await page.evaluate(() => window.__cardlab!.press('DEAL'));
    await settle(page);

    const { from, to } = await page.evaluate(() => {
      const lab = window.__cardlab!;
      const v = lab.view();
      const r = document.querySelector('#app canvas')!.getBoundingClientRect();
      const s = r.width / v.gameW;
      const c = lab.cards()[4]!; // first board card
      const at = (x: number, y: number) => ({ x: r.left + (x - v.offX) * s, y: r.top + y * s });
      return { from: at(c.x, c.y), to: at(c.x + 60, c.y - 40) };
    });
    // Touch drag through CDP-free events: WebKit supports dispatching touch via the mouse on touch pages.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect.poll(() => page.evaluate(() => window.__cardlab!.cards()[4]!.x)).toBeGreaterThan(400);
    await page.screenshot({ path: `${SHOTS}drag-lift.png` });
    await page.mouse.up();
    await settle(page);
    const back = await page.evaluate(() => window.__cardlab!.cards()[4]!);
    expect([back.x, back.y]).toEqual([368, 218]);
  });

  test('slide moves the board cards between spots and they come to rest on whole pixels', async ({ page }) => {
    await page.goto('/?scene=lab&still&seed=7');
    await ready(page);
    await page.evaluate(() => window.__cardlab!.press('DEAL'));
    await settle(page);
    const before = await page.evaluate(() => window.__cardlab!.cards().slice(4).map((c) => c.x));
    await page.evaluate(() => window.__cardlab!.press('SLIDE'));
    await settle(page);
    const after = await page.evaluate(() => window.__cardlab!.cards().slice(4).map((c) => c.x));
    expect(after).not.toEqual(before);
    expect([...after].sort((a, b) => a - b)).toEqual([...before].sort((a, b) => a - b));
  });

  test('overlapping win pops still end at scale 1 and no rotation', async ({ page }) => {
    await page.goto('/?scene=lab&still&seed=7');
    await ready(page);
    await page.evaluate(() => window.__cardlab!.press('DEAL'));
    await settle(page);
    await page.evaluate(() => window.__cardlab!.press('WIN POP'));
    await page.waitForTimeout(50);
    await page.evaluate(() => window.__cardlab!.press('WIN POP'));
    await settle(page);
    const player = await page.evaluate(() => [window.__cardlab!.cards()[0]!, window.__cardlab!.cards()[2]!]);
    for (const c of player) {
      expect(c.scaleX).toBeCloseTo(1, 5);
      expect(c.rotation).toBeCloseTo(0, 5);
    }
  });

  test('FLIP before DEAL does not skip the flop', async ({ page }) => {
    await page.goto('/?scene=lab&still&seed=7');
    await ready(page);
    await page.evaluate(() => window.__cardlab!.press('FLIP'));
    await page.evaluate(() => window.__cardlab!.press('DEAL'));
    await settle(page);
    await page.evaluate(() => window.__cardlab!.press('FLIP'));
    await settle(page);
    const faceUp = await page.evaluate(() => window.__cardlab!.cards().map((c) => c.faceUp));
    expect(faceUp.slice(4)).toEqual([true, true, true, false, false]);
  });
});
