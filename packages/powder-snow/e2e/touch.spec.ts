import { expect, type CDPSession, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, test } from './helpers';

test.use({ hasTouch: true });

test.beforeEach(async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
});

/** A finger dragged in straight steps. Only Chrome can be driven like this, so that it really scrolls. */
async function swipe(page: Page, session: CDPSession, from: [number, number], to: [number, number]): Promise<void> {
  const at = (share: number) => [{ x: from[0] + (to[0] - from[0]) * share, y: from[1] + (to[1] - from[1]) * share }];
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let step = 1; step <= 10; step++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 10) });
    await frames(page, 1);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 30);
}

test('a tap on a link under the snow follows it', async ({ page }) => {
  await page.locator('#link-in-snow').tap();
  await expect(page).toHaveURL(/#snow-link$/);
});

test('an upward swipe over snow scrolls the page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'real swipes need the Chrome protocol');
  const strip = await above(page, '#box');
  const session = await page.context().newCDPSession(page);
  await swipe(page, session, [strip.x + 200, strip.y + 24], [strip.x + 200, strip.y - 200]);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test('a finger that rests on paused snow, or on its ball, still scrolls the page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'real swipes need the Chrome protocol');
  const strip = await above(page, '#box');
  const session = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    window.snow.addBall({ on: '#box', radius: 20 });
    window.snow.pause();
  });
  const from = { x: strip.x + strip.width / 2, y: strip.y + 24 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await page.waitForTimeout(500);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await swipe(page, session, [from.x, from.y], [from.x, from.y - 200]);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test('a sideways swipe over snow ploughs it and does not scroll', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'real swipes need the Chrome protocol');
  const strip = await above(page, '#box');
  const before = await snowIn(page, strip);
  const session = await page.context().newCDPSession(page);
  await swipe(page, session, [strip.x + 40, strip.y + 24], [strip.x + 440, strip.y + 24]);
  expect(await snowIn(page, strip)).toBeLessThan(before * 0.9);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
