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

for (const [what, css, move] of [
  ['scrolls', 'html { height: 100%; overflow: hidden } body { height: 100%; overflow: auto; position: relative }', ''],
  ['slides aside for a menu', 'body { transition: transform 0.6s }', 'translateX(150px)'],
]) {
  test(`snow stays on its box while the body ${what}`, async ({ page }) => {
    await openFixture(page);
    await page.addStyleTag({ content: css });
    // Flakes keep it drawing, as they do for most visitors.
    await startSnow(page, { ...STILL, settings: { ...STILL.settings, amount: 0.1 } });
    const lying = await page.evaluate(async (transform) => {
      const canvas = document.querySelector('canvas')!;
      const box = document.querySelector('#box')!;
      const alphas: number[] = [];
      // At once and several times: every half second the page is measured anew, which would hide the mistake.
      for (let place = 1; place <= 6; place++) {
        if (transform) document.body.style.transform = transform;
        else document.body.scrollTop = 30 * place;
        for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
        const [at, shown] = [box.getBoundingClientRect(), canvas.getBoundingClientRect()];
        const [x, y] = [at.left + at.width / 2 - shown.left, at.top - 8 - shown.top];
        alphas.push(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data[3]!);
      }
      return alphas;
    }, move);
    expect(Math.min(...lying)).toBeGreaterThan(128);
  });
}
