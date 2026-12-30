import { expect, type Page } from '@playwright/test';
import { above, frames, openFixture, snowIn, startSnow, STILL, test } from './helpers';

const scrollSize = (page: Page, selector = 'html') =>
  page.locator(selector).evaluate((element) => [element.scrollWidth, element.scrollHeight]);

test.beforeEach(async ({ page }) => openFixture(page));

test('adds no scroll length, however far the page is scrolled', async ({ page }) => {
  const before = await scrollSize(page);
  await startSnow(page, { ...STILL, ground: true });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await frames(page, 10);
  expect(await scrollSize(page)).toEqual(before);
});

test('snow stays on its element while the page scrolls', async ({ page }) => {
  await startSnow(page);
  const before = await snowIn(page, await above(page, '#box'));
  await page.evaluate(() => window.scrollTo(0, 150));
  await frames(page, 10);
  const after = await snowIn(page, await above(page, '#box'));
  expect(after).toBeGreaterThan(before * 0.9);
  expect(after).toBeLessThan(before * 1.1);
});

test('scrolling does not count as a shift of the layout', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chrome measures it');
  await startSnow(page);
  await page.evaluate(() => {
    const shifts: number[] = (Object.assign(window, { shifts: [] as number[] }) as { shifts: number[] }).shifts;
    const add = (list: PerformanceObserverEntryList) => {
      for (const entry of list.getEntries()) shifts.push((entry as unknown as { value: number }).value);
    };
    new PerformanceObserver(add).observe({ type: 'layout-shift' });
  });
  await page.mouse.move(500, 350);
  for (let notch = 0; notch < 5; notch++) {
    await page.mouse.wheel(0, 60);
    await frames(page, 8);
  }
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts)).toEqual([]);
});

test('a page that changes elsewhere does not keep still snow drawing', async ({ page }) => {
  await startSnow(page);
  const drawn = await page.evaluate(async () => {
    const ticker = document.body.appendChild(document.createElement('div'));
    ticker.style.cssText = 'position:fixed;bottom:0;right:0;width:10px;height:10px';
    await new Promise((done) => setTimeout(done, 1500));
    let count = 0;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...area) {
      if (this.canvas.isConnected) count++;
      clear.apply(this, area);
    };
    const turning = setInterval(() => (ticker.style.transform = `rotate(${performance.now()}deg)`), 10);
    await new Promise((done) => setTimeout(done, 1500));
    clearInterval(turning);
    CanvasRenderingContext2D.prototype.clearRect = clear;
    return count;
  });
  expect(drawn).toBeLessThan(20); // of some 90 frames
});

test('snow of a removed element falls, also while the page changes', async ({ page }) => {
  await startSnow(page);
  const strip = await above(page, '#box');
  await page.evaluate(async () => {
    document.body.classList.add('busy');
    await new Promise((done) => setTimeout(done, 30));
    document.querySelector('#box')!.remove();
  });
  await page.waitForTimeout(250);
  expect(await snowIn(page, { ...strip, height: strip.height + 400 })).toBeGreaterThan(1000);
});

test('snow stays on a sticky header', async ({ page }) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: 'header { margin-top: 60px; top: 60px }' });
  await startSnow(page, { ...STILL, surfaces: 'header' });
  await page.evaluate(() => window.scrollTo(0, 500));
  await frames(page, 10);
  expect(await snowIn(page, await above(page, 'header'))).toBeGreaterThan(3000);
});

test('snow follows an element when the window changes size', async ({ page }) => {
  await startSnow(page);
  await page.setViewportSize({ width: 640, height: 700 });
  const strip = await above(page, '#box');
  await expect.poll(() => snowIn(page, strip)).toBeGreaterThan(strip.width * 10);
  // Nothing may be left where the wider box was.
  const beyond = { x: strip.x + strip.width + 50, y: strip.y, width: 80, height: strip.height };
  expect(await snowIn(page, beyond)).toBe(0);
});

test('works inside a scrolling element and leaves it as it was', async ({ page }) => {
  const panel = page.locator('#panel');
  await panel.scrollIntoViewIfNeeded();
  const before = await scrollSize(page, '#panel');
  await startSnow(page, { ...STILL, target: '#panel', surfaces: '#inner' });
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(2000);

  await panel.evaluate((element) => element.scrollTo(0, 80));
  await frames(page, 10);
  expect(await snowIn(page, await above(page, '#inner'))).toBeGreaterThan(2000);
  expect(await scrollSize(page, '#panel')).toEqual(before);

  await page.evaluate(() => window.snow.destroy());
  await expect(panel).toHaveCSS('position', 'absolute');
  expect(await panel.locator('canvas').count()).toBe(0);
});

test('takes in an element added later and lets go of a removed one', async ({ page }) => {
  await startSnow(page, { ...STILL, surfaces: '.late' });
  await page.evaluate(() => {
    const late = document.createElement('div');
    late.className = 'box late';
    late.style.cssText = 'left: 100px; top: 500px; width: 300px; height: 60px';
    document.body.append(late);
  });
  await frames(page, 12);
  await page.evaluate(() => window.snow.pile(30));
  const strip = await above(page, '.late', 60);
  await expect.poll(() => snowIn(page, strip)).toBeGreaterThan(2000);

  await page.evaluate(() => document.querySelector('.late')!.remove());
  // Its snow falls away as crumbs; with no ground they leave the page.
  await expect.poll(() => snowIn(page, strip), { timeout: 15_000 }).toBe(0);
});

/** A card of snow inside a wrapper 50 px high that hides what overflows it, far above the card. */
async function wrapCard(page: Page, wrapper: string, card = ''): Promise<void> {
  await page.evaluate(
    ([around, own]) => {
      const box = document.createElement('div');
      box.style.cssText = `height: 50px; overflow: hidden; ${around}`;
      box.innerHTML = '<div id="card" class="box"></div>';
      document.body.prepend(box);
      const style = 'left: 100px; top: 500px; width: 300px; height: 60px;';
      box.querySelector<HTMLElement>('#card')!.style.cssText = style + own;
    },
    [wrapper, card],
  );
  await startSnow(page, { ...STILL, surfaces: '#card' });
}

for (const [wrapper, card] of [
  ['', ''],
  ['display: contents', ''],
  ['display: contents; transform: scale(1)', ''],
  ['position: relative', 'position: fixed'],
  ['contain: size', ''],
]) {
  test(`a wrapper with "${wrapper}" does not cut off a card with "${card}" outside it`, async ({ page }) => {
    await wrapCard(page, wrapper!, card);
    expect(await snowIn(page, await above(page, '#card'))).toBeGreaterThan(3000);
  });
}

for (const [wrapper, card] of [
  ['position: relative', ''],
  ['transform: scale(1)', 'position: fixed'],
  ['filter: blur(0)', ''],
  ['contain: layout', 'position: fixed'],
  ['will-change: translate', ''],
  ['', 'position: relative'],
]) {
  test(`a wrapper with "${wrapper}" cuts off a card with "${card}" that has left it`, async ({ page }) => {
    await wrapCard(page, wrapper!, card);
    expect(await snowIn(page, await above(page, '#card'))).toBe(0);
  });
}

test('a snowman scrolled out of its scroller waits and is there again', async ({ page }) => {
  await page.evaluate(() => {
    const [panel, filler] = [document.createElement('div'), document.createElement('div')];
    panel.id = 'scroller';
    panel.style.cssText = 'position: absolute; inset: 0 0 auto 0; height: 600px; overflow-y: auto; background: #262624';
    filler.style.height = '3000px';
    panel.append(document.querySelector('#box')!, filler);
    document.body.append(panel);
  });
  await startSnow(page);
  expect(await page.evaluate(() => window.snow.addSnowman({ on: '#box' }))).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, { broken: 0 });
    window.snow.on('break', () => (window as unknown as { broken: number }).broken++);
  });
  await frames(page, 60);
  const strip = async () => {
    const area = await above(page, '#box', 90);
    return { ...area, height: 60 }; // higher than the lying snow reaches
  };
  const before = await snowIn(page, await strip());
  expect(before).toBeGreaterThan(500);

  const canvas = { x: 0, y: 0, width: 1000, height: 700 };
  await page.evaluate(() => (document.querySelector('#scroller')!.scrollTop = 330));
  await frames(page, 60);
  expect(await snowIn(page, canvas)).toBe(0);
  await page.evaluate(() => (document.querySelector('#scroller')!.scrollTop = 0));
  await frames(page, 60);
  const after = await snowIn(page, await strip());
  expect(Math.abs(after / before - 1)).toBeLessThan(0.1);
  expect(await page.evaluate(() => (window as unknown as { broken: number }).broken)).toBe(0);
});

test('snow stays on its element while the target changes scale', async ({ page }) => {
  await page.evaluate(() => {
    const dialog = document.createElement('div');
    dialog.id = 'dialog';
    dialog.style.cssText = 'position: absolute; left: 100px; top: 50px; width: 800px; height: 600px';
    dialog.innerHTML = '<div id="card" class="box" style="left: 200px; top: 300px; width: 400px; height: 80px"></div>';
    document.body.append(dialog);
  });
  await startSnow(page, { ...STILL, target: '#dialog', surfaces: '#card', settings: { ...STILL.settings, wind: 50 } });
  // All in the page and several times, because a look at all sizes, twice a second, hides a scale that is out of date.
  const covered = await page.evaluate(async () => {
    const [dialog, card, canvas] = ['#dialog', '#card', '#dialog canvas'].map((selector) =>
      document.querySelector<HTMLElement>(selector)!,
    );
    const alphas: number[] = [];
    for (const scale of [0.5, 1, 0.6, 1, 0.7, 1, 0.8, 1]) {
      dialog!.style.transform = `scale(${scale})`;
      for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
      const [box, shown] = [card!.getBoundingClientRect(), canvas!.getBoundingClientRect()];
      const { width } = canvas as HTMLCanvasElement;
      const x = ((box.left + box.width / 2 - shown.left) * width) / shown.width;
      const y = ((box.top - 10 * scale - shown.top) * width) / shown.width;
      alphas.push((canvas as HTMLCanvasElement).getContext('2d')!.getImageData(x, y, 1, 1).data[3]!);
    }
    return alphas;
  });
  expect(Math.min(...covered)).toBeGreaterThan(128);
});

test('a sticky header that is solid passes over a snowman as the page scrolls', async ({ page }) => {
  await page.evaluate(() => {
    const header = document.body.appendChild(document.createElement('div'));
    header.id = 'header';
    header.style.cssText = 'position:fixed;top:0;left:0;right:0;height:60px';
  });
  await startSnow(page, { ...STILL, solids: '#header' });
  await page.evaluate(() => {
    const broken: string[] = [];
    Object.assign(window, { broken });
    window.snow.on('break', ({ reason }) => broken.push(reason));
    window.snow.addSnowman({ on: '#box' });
  });
  await frames(page, 30);
  const top = await page.locator('#box').evaluate((box) => box.getBoundingClientRect().top);
  for (let y = 0; y < top + 40; y += 20) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await frames(page, 2);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await frames(page, 30);
  expect(await page.evaluate(() => (window as unknown as { broken: string[] }).broken)).toEqual([]);
});

test('snow keeps up with an element that an animation moves', async ({ page }) => {
  await startSnow(page);
  const farthest = await page.evaluate(async () => {
    const box = document.querySelector<HTMLElement>('#box')!;
    const slide = [{ transform: 'none' }, { transform: 'translateY(120px)' }];
    box.animate(slide, { duration: 1500, iterations: Infinity, direction: 'alternate' });
    window.snow.refresh();
    let most = 0;
    for (let frame = 0; frame < 60; frame++) {
      await new Promise(requestAnimationFrame);
      if (frame < 5) continue;
      await new Promise((drawn) => queueMicrotask(() => drawn(null)));
      const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-powder-snow]')!;
      const area = canvas.getBoundingClientRect();
      const target = box.getBoundingClientRect();
      const ratio = canvas.width / area.width;
      const x = Math.round((target.left + target.width / 2 - area.left) * ratio);
      const { data } = canvas.getContext('2d')!.getImageData(x, 0, 1, canvas.height);
      let last = 0;
      for (let y = 0; y < canvas.height; y++) if (data[4 * y + 3]! > 200) last = y;
      most = Math.max(most, Math.abs(last / ratio + area.top - target.top));
    }
    return most;
  });
  expect(farthest).toBeLessThan(12); // it is drawn within a frame or two of where the element is
});
