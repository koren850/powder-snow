/** The playful presets in a real browser: what cannot be seen without a canvas. */
import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, test, type PageOptions } from './helpers';

const MODES = ['ice', 'heavy', 'slow-motion', 'sand', 'blossom', 'embers'] as const;

/** Lying snow only, so that every pixel over the box is of the snow's own colour. */
const settled = (preset: PageOptions['preset']): PageOptions => ({
  surfaces: '#box',
  ground: false,
  seed: 1,
  preset,
  settings: { amount: 0, growth: 0, wind: 0, startDepth: 20, theme: 'dark', reducedMotion: 'ignore' },
});

/** The average red, green and blue of the solid pixels just above the box. */
async function colorAbove(page: Page): Promise<number[]> {
  const area = await above(page, '#box', 12);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-powder-snow]')!;
    const box = canvas.getBoundingClientRect();
    const ratio = canvas.width / box.width;
    const [left, top] = [(x - box.left) * ratio, (y - box.top) * ratio];
    const { data } = canvas.getContext('2d')!.getImageData(left, top, width * ratio, height * ratio);
    const sums = [0, 0, 0];
    let solid = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      if (data[pixel + 3]! < 250) continue;
      solid++;
      for (let channel = 0; channel < 3; channel++) sums[channel]! += data[pixel + channel]!;
    }
    return sums.map((sum) => sum / solid);
  }, area);
}

for (const preset of MODES) {
  test(`${preset} shows its snow, and gives the page back to the default`, async ({ page }) => {
    await openFixture(page);
    await startSnow(page, settled(preset));
    expect(await snowIn(page, await above(page, '#box'))).toBeGreaterThan(500);
    await page.evaluate(() => {
      window.snow.addSnowman({ on: '#box' });
      window.snow.usePreset('claude-style');
    });
    await frames(page);
    expect(await page.evaluate(() => window.snow.preset)).toBe('claude-style');
    const [red, , blue] = await colorAbove(page);
    expect(Math.abs(red! - blue!)).toBeLessThan(12); // the off-white of the default
  });
}

test('sand is yellow, ice is blue and blossom lies pink', async ({ page }) => {
  await openFixture(page);
  await startSnow(page, settled('sand'));
  const colors: Record<string, number[]> = { sand: await colorAbove(page) };
  for (const preset of ['ice', 'blossom'] as const) {
    await page.evaluate((options) => {
      window.snow.destroy();
      window.snow = window.createSnow(options);
    }, settled(preset));
    await frames(page);
    colors[preset] = await colorAbove(page);
  }
  const { sand, ice, blossom } = colors as Record<'sand' | 'ice' | 'blossom', [number, number, number]>;
  expect(sand[0]).toBeGreaterThan(sand[2] + 50);
  expect(ice[2]).toBeGreaterThan(ice[0] + 20);
  expect(blossom[0]).toBeGreaterThan(blossom[1] + 15);
});
