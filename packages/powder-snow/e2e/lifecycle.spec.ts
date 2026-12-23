import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

/** Counts what is registered and not yet removed: listeners, timers and observers. */
function countRegistrations(): void {
  const listeners = new Set<string>();
  const timers = new Set<number>();
  let observed = 0;
  const ids = new WeakMap<object, number>();
  let nextId = 0;
  const idOf = (thing: object) => {
    if (!ids.has(thing)) ids.set(thing, nextId++);
    return ids.get(thing);
  };
  const nameOf = (target: EventTarget, type: string, listener: object, options: unknown) =>
    [
      idOf(target),
      type,
      idOf(listener),
      typeof options === 'boolean' ? options : !!(options as EventListenerOptions)?.capture,
    ].join();

  const { addEventListener, removeEventListener } = EventTarget.prototype;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const once = typeof options === 'object' && options.once;
    if (listener && !once) listeners.add(nameOf(this, type, listener, options));
    addEventListener.call(this, type, listener, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    if (listener) listeners.delete(nameOf(this, type, listener, options));
    removeEventListener.call(this, type, listener, options);
  };
  const { setInterval, clearInterval } = window;
  window.setInterval = ((handler: TimerHandler, delay?: number) => {
    const id = setInterval(handler, delay);
    timers.add(id);
    return id;
  }) as typeof window.setInterval;
  window.clearInterval = (id) => {
    timers.delete(id as number);
    clearInterval(id);
  };
  for (const Observer of [ResizeObserver, MutationObserver, IntersectionObserver]) {
    const active = new Set<object>();
    const { observe, disconnect } = Observer.prototype;
    Observer.prototype.observe = function (this: object, ...args: unknown[]) {
      if (!active.has(this)) observed++;
      active.add(this);
      (observe as (...given: unknown[]) => void).apply(this, args);
    };
    Observer.prototype.disconnect = function (this: object) {
      if (active.delete(this)) observed--;
      (disconnect as () => void).apply(this);
    };
  }
  Object.assign(window, { registrations: () => ({ listeners: listeners.size, timers: timers.size, observed }) });
}

const registrations = (page: Page) =>
  page.evaluate(() => (window as unknown as { registrations(): Record<string, number> }).registrations());
const documentState = (page: Page) =>
  page.evaluate(() => [document.documentElement.style.cssText, document.body.innerHTML.replace(/\s+/g, ' ')]);

test('destroy leaves nothing behind', async ({ page }) => {
  await page.addInitScript(countRegistrations);
  await openFixture(page);
  const stateBefore = await documentState(page);
  const registeredBefore = await registrations(page);

  await startSnow(page, { ...STILL, ground: true });
  const strip = await above(page, '#box');
  await page.mouse.move(strip.x + 100, strip.y + 20);
  await page.mouse.down();
  await frames(page, 10);
  await page.evaluate(() => window.snow.destroy());
  await page.mouse.up();
  await frames(page, 4);

  expect(await registrations(page)).toEqual(registeredBefore);
  expect(await documentState(page)).toEqual(stateBefore);
  expect(await page.evaluate(() => window.snow.running)).toBe(false);
  await page.evaluate(() => {
    window.snow.addBall();
    window.snow.destroy();
  });
});

test('two instances live side by side', async ({ page }) => {
  await openFixture(page);
  await page.locator('#panel').scrollIntoViewIfNeeded();
  await startSnow(page, { ...STILL, surfaces: '#box' });
  await page.evaluate(
    (options) => {
      const second = window.createSnow(options);
      Object.assign(window, { second });
    },
    { ...STILL, target: '#panel', surfaces: '#inner' },
  );
  await frames(page, 10);
  const strip = await above(page, '#inner');
  expect(await snowIn(page, strip)).toBeGreaterThan(2000);
  expect(await page.locator('canvas[data-powder-snow]').count()).toBe(2);

  // The inner one takes the press, so only one of them may change the cursor.
  await page.mouse.move(strip.x + 60, strip.y + strip.height - 6);
  await page.mouse.down();
  await frames(page, 6);
  await expect(page.locator('#panel')).toHaveCSS('cursor', 'grabbing');
  expect(await page.evaluate(() => document.documentElement.style.cursor)).not.toBe('grabbing');
  await page.mouse.up();

  await page.evaluate(() => window.snow.destroy());
  await frames(page, 10);
  expect(await page.locator('canvas[data-powder-snow]').count()).toBe(1);
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(1000);
});

test('the script tag build sets window.PowderSnow', async ({ page }) => {
  await page.goto('/e2e/fixtures/script-tag.html');
  await frames(page);
  expect(await page.evaluate(() => [window.snow.running, window.snow.preset])).toEqual([true, 'claude-style']);
  await expect(page.locator('canvas[data-powder-snow]')).toHaveCount(1);
});
