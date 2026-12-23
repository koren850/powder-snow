import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

const scrollSize = (page: Page, selector = 'html') =>
  page.locator(selector).evaluate((element) => [element.scrollWidth, element.scrollHeight]);

test.beforeEach(async ({ page }) => openFixture(page));

test('adds no scroll length, however far the page is scrolled', async ({ page }) => {
  const before = await scrollSize(page);
  await startSnow(page, { ...STILL, ground: true });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await frames(page, 10);
  expect(await scrollSize(page)).toEqual(before);
});

test('snow stays on its element while the page scrolls', async ({ page }) => {
  await startSnow(page);
  const before = await snowIn(page, await above(page, '#box'));
  await page.evaluate(() => window.scrollTo(0, 150));
  await frames(page, 10);
  const after = await snowIn(page, await above(page, '#box'));
  expect(after).toBeGreaterThan(before * 0.9);
  expect(after).toBeLessThan(before * 1.1);
});

test('snow stays on a sticky header', async ({ page }) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: 'header { margin-top: 60px; top: 60px }' });
  await startSnow(page, { ...STILL, surfaces: 'header' });
  await page.evaluate(() => window.scrollTo(0, 500));
  await frames(page, 10);
  expect(await snowIn(page, await above(page, 'header'))).toBeGreaterThan(3000);
});

test('snow follows an element when the window changes size', async ({ page }) => {
  await startSnow(page);
  await page.setViewportSize({ width: 640, height: 700 });
  const strip = await above(page, '#box');
  await expect.poll(() => snowIn(page, strip)).toBeGreaterThan(strip.width * 10);
  // Nothing may be left where the wider box was.
  const beyond = { x: strip.x + strip.width + 50, y: strip.y, width: 80, height: strip.height };
  expect(await snowIn(page, beyond)).toBe(0);
});

test('works inside a scrolling element and leaves it as it was', async ({ page }) => {
  const panel = page.locator('#panel');
  await panel.scrollIntoViewIfNeeded();
  const before = await scrollSize(page, '#panel');
  await startSnow(page, { ...STILL, target: '#panel', surfaces: '#inner' });
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(2000);

  await panel.evaluate((element) => element.scrollTo(0, 80));
  await frames(page, 10);
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(2000);
  expect(await scrollSize(page, '#panel')).toEqual(before);

  await page.evaluate(() => window.snow.destroy());
  await expect(panel).toHaveCSS('position', 'absolute');
  expect(await panel.locator('canvas').count()).toBe(0);
});

test('takes in an element added later and lets go of a removed one', async ({ page }) => {
  await startSnow(page, { ...STILL, surfaces: '.late' });
  await page.evaluate(() => {
    const late = document.createElement('div');
    late.className = 'box late';
    late.style.cssText = 'left: 100px; top: 500px; width: 300px; height: 60px';
    document.body.append(late);
  });
  await frames(page, 12);
  await page.evaluate(() => window.snow.pile(30));
  const strip = await above(page, '.late', 60);
  await expect.poll(() => snowIn(page, strip)).toBeGreaterThan(2000);

  await page.evaluate(() => document.querySelector('.late')!.remove());
  // Its snow falls away as crumbs; with no ground they leave the page.
  await expect.poll(() => snowIn(page, strip), { timeout: 15_000 }).toBe(0);
});
