/** Kinds of page that are built in their own way: written from right to left, or scrolled and moved by the body. */
import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

const snowOnBox = async (page: Page) => snowIn(page, await above(page, '#box', 12));

test('snow lies on a box that a page written from right to left has scrolled to', async ({ page }) => {
  await openFixture(page);
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
    document.querySelector<HTMLElement>('#box')!.style.cssText = 'left: -1500px; width: 600px';
    window.scrollTo(-1700, 0);
  });
  await startSnow(page);
  expect(await snowOnBox(page)).toBeGreaterThan(5000);
  await page.evaluate(() => window.scrollTo(-1600, 100));
  await frames(page, 10);
  expect(await snowOnBox(page)).toBeGreaterThan(5000);
});
