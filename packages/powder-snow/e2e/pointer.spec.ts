import { expect } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, test } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
});

test('a link under the snow still works', async ({ page }) => {
  await page.locator('#link-in-snow').click();
  await expect(page).toHaveURL(/#snow-link$/);
});

test('text can still be selected', async ({ page }) => {
  const text = (await page.locator('#text').boundingBox())!;
  await page.mouse.move(text.x + 2, text.y + text.height / 2);
  await page.mouse.down();
  await page.mouse.move(text.x + text.width - 2, text.y + text.height / 2, { steps: 8 });
  await page.mouse.up();
  const selected = await page.evaluate(() => window.getSelection()!.toString());
  expect(selected).toContain('selecting this');
});

test('moving the mouse through the snow ploughs it', async ({ page }) => {
  const strip = await above(page, '#box');
  const before = await snowIn(page, strip);
  expect(before).toBeGreaterThan(5000);
  await page.mouse.move(strip.x, strip.y + strip.height - 4);
  await page.mouse.move(strip.x + strip.width, strip.y + strip.height - 4, { steps: 40 });
  await frames(page, 30);
  expect(await snowIn(page, strip)).toBeLessThan(before * 0.8);
});

test('pressing in snow makes a ball that can be carried and dropped', async ({ page }) => {
  const strip = await above(page, '#box');
  const air = { x: strip.x + 300, y: strip.y - 120, width: 60, height: 60 };
  expect(await snowIn(page, air)).toBe(0);

  await page.mouse.move(strip.x + 100, strip.y + strip.height - 8);
  await page.mouse.down();
  for (let x = 120; x <= 330; x += 10) {
    await page.mouse.move(strip.x + x, strip.y + strip.height - 8);
    await frames(page, 2);
  }
  await expect(page.locator('html')).toHaveCSS('cursor', 'grabbing');
  await page.mouse.move(air.x + 30, air.y + 30, { steps: 10 });
  await expect.poll(() => snowIn(page, air)).toBeGreaterThan(150);

  await page.mouse.up();
  await expect.poll(() => snowIn(page, air)).toBe(0);
  await expect(page.locator('html')).not.toHaveCSS('cursor', 'grabbing');
});
