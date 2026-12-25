/** What can come between a hand and the ball it holds. */
import { expect, type CDPSession, type Page } from '@playwright/test';
import { above, frames, openFixture, startSnow, test } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
});

const cursor = (page: Page) => page.evaluate(() => document.documentElement.style.cursor);

/** Adds an element to the page, `where` being its place in the page. */
const addElement = (page: Page, html: string, where: string) =>
  page.evaluate(
    ([markup, style]) => {
      document.body.insertAdjacentHTML('beforeend', markup!);
      (document.body.lastElementChild as HTMLElement).style.cssText = `position:absolute;${style}`;
    },
    [html, where],
  );

/** Takes a ball out of the snow on the box with the mouse, and returns where it was pressed. */
async function takeBall(page: Page): Promise<{ x: number; y: number }> {
  const strip = await above(page, '#box');
  const from = { x: strip.x + 300, y: strip.y + strip.height - 6 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await frames(page, 2);
  expect(await cursor(page)).toBe('grabbing');
  return from;
}

test('a ball is let go over a part of the page that keeps its pointer events to itself', async ({ page }) => {
  await addElement(page, '<div id="map"></div>', 'left:500px;top:80px;width:200px;height:120px');
  await page.evaluate(() => {
    for (const type of ['pointermove', 'pointerup']) {
      document.querySelector('#map')!.addEventListener(type, (event) => event.stopPropagation());
    }
  });
  await takeBall(page);
  await page.mouse.move(600, 140, { steps: 6 });
  await page.mouse.up();
  expect(await cursor(page)).not.toBe('grabbing');
});

test('a ball is let go over an iframe', async ({ page }) => {
  await addElement(page, '<iframe srcdoc="A video"></iframe>', 'left:500px;top:80px;width:200px;height:120px');
  await takeBall(page);
  await page.mouse.move(600, 140, { steps: 6 });
  await page.mouse.up();
  expect(await cursor(page)).not.toBe('grabbing');
});

test.describe('fingers', () => {
  test.use({ hasTouch: true });
  test.skip(({ browserName }) => browserName !== 'chromium', 'real fingers need the Chrome protocol');

  let session: CDPSession;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });

  /** A ball over an element `#note` of the page, held by a finger. */
  async function holdBall(page: Page): Promise<{ x: number; y: number }> {
    session = await page.context().newCDPSession(page);
    const strip = await above(page, '#box');
    const from = { x: strip.x + 300, y: strip.y + strip.height - 6 };
    await addElement(
      page,
      '<div id="note"></div>',
      `left:${from.x - 50}px;top:${from.y - 50}px;width:100px;height:60px`,
    );
    await touch('touchStart', from.x, from.y);
    await expect.poll(() => isHolding(page)).toBe(true);
    return from;
  }

  /** While a ball is held, and only then, the context menu stays away. */
  const isHolding = (page: Page) =>
    page.evaluate(() => !document.body.dispatchEvent(new Event('contextmenu', { bubbles: true, cancelable: true })));

  test('a ball is let go over an element that keeps its touch events to itself', async ({ page }) => {
    const from = await holdBall(page);
    await page.evaluate(() => {
      document.querySelector('#note')!.addEventListener('touchend', (event) => event.stopPropagation());
    });
    await touch('touchMove', from.x + 30, from.y - 60);
    await touch('touchEnd');
    expect(await isHolding(page)).toBe(false);
  });

  test('a ball is put down when what the finger landed on has left the page', async ({ page }) => {
    const from = await holdBall(page);
    await page.evaluate(() => document.querySelector('#note')!.remove());
    await touch('touchEnd');
    expect(await isHolding(page)).toBe(false);
    await touch('touchStart', from.x + 100, from.y);
    await expect.poll(() => isHolding(page)).toBe(true);
  });
});
