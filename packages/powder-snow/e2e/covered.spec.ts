/** Things over, round and behind the snow: dialogs, layers, faded boxes, shadow roots and paper. */
import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

/** Snow on the box with a ball in it, and the middle of that ball on the screen. */
async function ballOnBox(page: Page): Promise<{ x: number; y: number }> {
  await openFixture(page);
  await startSnow(page);
  await page.evaluate(() => window.snow.addBall({ on: '#box', radius: 25 }));
  await frames(page, 60);
  const box = (await page.locator('#box').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y - 25 };
}

test('a dialog over the snow gets its own presses, even where a ball lies under it', async ({ page }) => {
  const ball = await ballOnBox(page);
  await page.evaluate(() => {
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.style.cssText = 'width:80vw;height:80vh;padding:0';
    dialog.innerHTML = '<button style="width:100%;height:100%">Press me</button>';
    dialog.firstElementChild!.addEventListener('click', () => (document.title = 'pressed'));
    dialog.showModal();
  });
  const lying = await snowIn(page, await above(page, '#box'));
  await page.mouse.move(ball.x - 150, ball.y);
  await page.mouse.down();
  await page.mouse.move(ball.x, ball.y, { steps: 10 });
  await page.mouse.up();
  await expect(page).toHaveTitle('pressed');
  await frames(page, 10);
  expect(await snowIn(page, await above(page, '#box'))).toBeCloseTo(lying, -2);
});

test('data-snow-ignore keeps a ball from being taken', async ({ page }) => {
  const ball = await ballOnBox(page);
  const cursor = () => page.evaluate(() => document.documentElement.style.cursor);
  await page.mouse.move(ball.x, ball.y);
  await page.mouse.down();
  expect(await cursor()).toBe('grabbing');
  await page.mouse.up();
  await page.evaluate(() => document.documentElement.setAttribute('data-snow-ignore', ''));
  await page.mouse.down();
  expect(await cursor()).not.toBe('grabbing');
});

test('a header drawn over the snow keeps the pointer to itself', async ({ page }) => {
  await openFixture(page);
  await startSnow(page, { ...STILL, zIndex: 9 });
  await page.evaluate(() => window.snow.addBall({ on: '#box', radius: 25 }));
  await frames(page, 60);
  const box = (await page.locator('#box').boundingBox())!;
  const ball = { x: box.x + box.width / 2, y: box.y - 25 };
  const coverWith = (zIndex: number, around = '') =>
    page.evaluate(
      ([own, style]) => {
        document.querySelector('#cover')?.remove();
        const wrapper = document.body.appendChild(document.createElement('div'));
        wrapper.id = 'cover';
        wrapper.style.cssText = String(style);
        wrapper.innerHTML = `<p style="position:fixed;inset:0;margin:0;z-index:${own}">Text</p>`;
      },
      [zIndex, around],
    );
  const takesBall = async () => {
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    const cursor = await page.evaluate(() => document.documentElement.style.cursor);
    await page.mouse.up();
    return cursor === 'grabbing';
  };
  await coverWith(10);
  expect(await takesBall()).toBe(false);
  // Inside a layer that lies under the snow, it lies under it too, whatever number it has.
  await coverWith(10, 'position:relative;z-index:0');
  expect(await takesBall()).toBe(true);
  await coverWith(8);
  expect(await takesBall()).toBe(true);
});

test('a pointer that passes over something marked data-snow-ignore leaves the snow there alone', async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
  const snow = await above(page, '#box');
  const lying = await snowIn(page, snow);
  const sweep = async () => {
    const box = (await page.locator('#box').boundingBox())!;
    await page.mouse.move(box.x + 60, box.y - 5);
    await page.mouse.move(box.x + box.width - 60, box.y - 5, { steps: 20 });
    await frames(page, 10);
  };
  await page.evaluate(() => document.body.setAttribute('data-snow-ignore', ''));
  await sweep();
  expect(await snowIn(page, snow)).toBeCloseTo(lying, -2);
});

test('below 0 the snow lies over the background of its target, and destroy takes that back', async ({ page }) => {
  await openFixture(page);
  const isolation = () => page.evaluate(() => document.querySelector<HTMLElement>('#panel')!.style.isolation);
  await startSnow(page, { target: '#panel', zIndex: -1 });
  expect(await isolation()).toBe('isolate');
  await page.evaluate(() => window.snow.destroy());
  expect(await page.evaluate(() => document.querySelector('#panel')!.getAttribute('style'))).toBeNull();
});

test('snow goes with a box that fades out, and comes back with it', async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
  const shown = await snowIn(page, await above(page, '#box'));
  const fade = (opacity: string) =>
    page.evaluate((value) => (document.querySelector<HTMLElement>('#box')!.style.opacity = value), opacity);
  await fade('0');
  await expect.poll(async () => snowIn(page, await above(page, '#box'))).toBe(0);
  await fade('1');
  await expect.poll(async () => snowIn(page, await above(page, '#box'))).toBeGreaterThan(shown * 0.9);
});

test('inside a shadow root the snow sees the dark page behind it', async ({ page }) => {
  await openFixture(page);
  const [red] = await page.evaluate(async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const target = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    target.style.cssText = 'position:absolute;left:0;top:0;width:300px;height:300px';
    window.createSnow({ target, seed: 1, settings: { amount: 0, startDepth: 20 } });
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    const canvas = target.querySelector('canvas')!;
    const at = [canvas.width / 2, canvas.height - 3] as const;
    return [...canvas.getContext('2d')!.getImageData(...at, 1, 1).data];
  });
  // On a light page the snow would be drawn with its white and a rim.
  expect(red).toBeLessThan(240);
});

test('snow is not printed', async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
  const canvas = page.locator('canvas[data-powder-snow]');
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect(canvas).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(canvas).toBeVisible();
});

test('the surfaces can be what querySelectorAll returns', async ({ page }) => {
  await openFixture(page);
  await page.evaluate((still) => {
    window.snow = window.createSnow({ ...still, surfaces: document.querySelectorAll('.box') });
  }, STILL);
  await frames(page);
  expect(await snowIn(page, await above(page, '#box'))).toBeGreaterThan(1000);
});
