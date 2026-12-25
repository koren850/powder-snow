/** What a page's own CSS and markup can do to the snow. */
import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

const canvasBox = (page: Page) => page.locator('canvas[data-powder-snow]').boundingBox();

test('page rules for every canvas do not move, paint or animate the overlay', async ({ page }) => {
  await openFixture(page);
  await page.addStyleTag({
    content: '* { transition: all 9s } canvas { background: #fff !important; transform: translateX(40px) }',
  });
  await startSnow(page);
  expect(await canvasBox(page)).toMatchObject({ x: 0, y: 0 });
  const background = await page.locator('canvas').evaluate((canvas) => getComputedStyle(canvas).backgroundColor);
  expect(background).toBe('rgba(0, 0, 0, 0)');
});

for (const css of ['body { zoom: 1.5 }', 'body { transform: scale(0.6); transform-origin: 0 0 }']) {
  test(`snow lies on its box with ${css}`, async ({ page }) => {
    await openFixture(page);
    await page.addStyleTag({ content: css });
    await startSnow(page);
    expect(await snowIn(page, await above(page, '#box', 12))).toBeGreaterThan(500);
    expect((await canvasBox(page))!.x).toBeCloseTo(0, 0);
  });
}

test('a box scrolled out of its panel takes its snow with it, and brings it back', async ({ page }) => {
  await openFixture(page);
  await startSnow(page, { ...STILL, surfaces: '#inner' });
  const scrollPanel = async (top: number) => {
    await page.locator('#panel').evaluate((panel, value) => (panel.scrollTop = value), top);
    await frames(page, 10);
  };
  const shown = await snowIn(page, await above(page, '#inner'));
  expect(shown).toBeGreaterThan(500);
  await scrollPanel(250);
  expect(await snowIn(page, await above(page, '#inner'))).toBeLessThan(50);
  await scrollPanel(0);
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(shown * 0.9);
});

test('without a doctype the canvas is still the size of the window, not of the document', async ({ page }) => {
  await page.goto('/e2e/fixtures/quirks.html');
  await page.waitForFunction(() => typeof window.createSnow === 'function');
  await startSnow(page, { ground: true });
  expect((await canvasBox(page))!.height).toBeLessThan(1500);
});

test('destroy leaves no style attribute behind', async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
  const box = (await page.locator('#box').boundingBox())!;
  await page.mouse.move(box.x + 400, box.y - 8);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.cursor)).toBe('grab');
  await page.evaluate(() => window.snow.destroy());
  expect(await page.evaluate(() => document.documentElement.getAttribute('style'))).toBeNull();
});

test('a ball can be dropped on an element added just before, and a bad selector says so', async ({ page }) => {
  await openFixture(page);
  await startSnow(page, { ...STILL, surfaces: '.box' });
  const result = await page.evaluate(() => {
    const added = document.body.appendChild(document.createElement('div'));
    added.className = 'box';
    added.style.cssText = 'left:600px;top:500px;width:200px;height:40px';
    let code = '';
    try {
      window.snow.addBall({ on: 'a[' });
    } catch (error) {
      code = (error as { code: string }).code;
    }
    return { added: window.snow.addBall({ on: added }), code };
  });
  expect(result).toEqual({ added: true, code: 'invalid-selector' });
});

test('a target that cannot show anything inside it is refused', async ({ page }) => {
  await openFixture(page);
  const code = await page.evaluate(() => {
    document.body.append(document.createElement('img'));
    try {
      window.createSnow({ target: 'img' });
    } catch (error) {
      return (error as { code: string }).code;
    }
    return 'accepted';
  });
  expect(code).toBe('invalid-value');
});

test('a target that is hidden at first has snow at its bottom once it shows', async ({ page }) => {
  await openFixture(page);
  await page.evaluate(() => {
    const target = document.body.appendChild(document.createElement('div'));
    target.id = 'late';
    target.style.cssText = 'display:none;position:absolute;left:0;top:0;width:400px;height:300px';
  });
  await startSnow(page, { ...STILL, target: '#late', surfaces: '#late p', ground: true });
  await page.evaluate(() => (document.querySelector<HTMLElement>('#late')!.style.display = 'block'));
  const bottom = { x: 0, y: 250, width: 400, height: 50 };
  await expect.poll(() => snowIn(page, bottom)).toBeGreaterThan(3000);
});

test('a snowman without an x stands in the middle of the element it is put on', async ({ page }) => {
  await openFixture(page);
  await startSnow(page);
  expect(await page.evaluate(() => window.snow.addSnowman({ on: '#box' }))).toBe(true);
  await frames(page, 10);
  const box = (await page.locator('#box').boundingBox())!;
  const high = { x: box.x + box.width / 2 - 10, y: box.y - 80, width: 20, height: 40 };
  expect(await snowIn(page, high)).toBeGreaterThan(300);
});
