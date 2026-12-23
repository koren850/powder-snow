import { expect, test as base, type Page } from '@playwright/test';
import type { createSnow, Snow, SnowOptions } from '../src/index';

declare global {
  interface Window {
    createSnow: typeof createSnow;
    snow: Snow;
  }
}

export interface Area {
  x: number; // viewport px
  y: number;
  width: number;
  height: number;
}

/** Every test also fails on an error in the page. */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** The options as they can be sent into the page: selectors only, no elements. */
export type PageOptions = Omit<SnowOptions, 'target' | 'surfaces' | 'solids'> & {
  target?: string;
  surfaces?: string;
  solids?: string;
};

/** No flakes and a fixed seed, so that every opaque pixel on the canvas is lying snow or a ball. */
export const STILL: PageOptions = {
  surfaces: '#box',
  ground: false,
  seed: 1,
  settings: { amount: 0, growth: 0, startDepth: 20, theme: 'dark', reducedMotion: 'ignore' },
};

export async function openFixture(page: Page): Promise<void> {
  await page.goto('/e2e/fixtures/page.html');
  await page.waitForFunction(() => typeof window.createSnow === 'function');
}

export async function startSnow(page: Page, options: PageOptions = STILL): Promise<void> {
  await page.evaluate((given) => void (window.snow = window.createSnow(given)), options);
  await frames(page);
}

/** Waits until the page has drawn a few frames. */
export async function frames(page: Page, count = 4): Promise<void> {
  await page.evaluate(async (wanted) => {
    for (let frame = 0; frame < wanted; frame++) await new Promise(requestAnimationFrame);
  }, count);
}

/** How many CSS px of the area are covered by something drawn on any snow canvas. */
export function snowIn(page: Page, area: Area): Promise<number> {
  return page.evaluate((wanted) => {
    let covered = 0;
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-powder-snow]')) {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !canvas.width) continue;
      const ratio = canvas.width / box.width;
      const pixels = canvas
        .getContext('2d')!
        .getImageData(
          Math.round((wanted.x - box.left) * ratio),
          Math.round((wanted.y - box.top) * ratio),
          Math.round(wanted.width * ratio),
          Math.round(wanted.height * ratio),
        ).data;
      for (let alpha = 3; alpha < pixels.length; alpha += 4) if (pixels[alpha]! > 128) covered += 1 / ratio ** 2;
    }
    return Math.round(covered);
  }, area);
}

/** The strip just above an element's top edge, away from its rounded corners. */
export async function above(page: Page, selector: string, height = 30): Promise<Area> {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + 20, y: box.y - height, width: box.width - 40, height };
}
