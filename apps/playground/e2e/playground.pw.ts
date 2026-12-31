import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, hash = '') => {
  await page.goto(`/${hash}`);
  await page.locator('#box-pill').waitFor();
};

const focused = (page: Page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

const boxes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.box')].map((box) =>
      [box.id, box.offsetLeft, box.offsetTop, box.dataset.role].join(' '),
    ),
  );

test('all settings scroll inside the panel, not the page', async ({ page }) => {
  await open(page);
  await page.click('#all-settings');
  const height = await page.evaluate(() => [document.documentElement.scrollHeight, document.body.scrollHeight]);
  expect(height[0]).toBe(height[1]);
});

for (const [width, height] of [
  [1280, 720],
  [1366, 657],
] as const) {
  test(`the action buttons are on screen at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const id of ['add-ball', 'clear', 'copy-code', 'share'])
      await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 1 });
  });
}

test('the invitation stands clear of the Pill and its snowman', async ({ page }) => {
  await open(page);
  const text = await page.locator('.invitation').boundingBox();
  const pill = await page.locator('#box-pill').boundingBox();
  expect(text!.x + text!.width).toBeLessThanOrEqual(pill!.x);
});

test('on a phone the headline makes way for a new snowman', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator('.invitation')).toHaveCSS('opacity', '1');
  await expect(page.locator('#preset-about')).toBeVisible();
  await page.click('#add-snowman');
  await expect(page.locator('.invitation')).toHaveCSS('opacity', '0');
});

test('Start over brings back the preset, the boxes and their roles', async ({ page }) => {
  await open(page);
  const start = await boxes(page);
  await page.locator('#box-card input[value=ignored]').check();
  await page.locator('#box-slab .move-handle').press('ArrowLeft');
  await page.getByRole('button', { name: /Blizzard/ }).click();
  await Promise.all([page.waitForEvent('load'), page.click('#reset')]);
  await page.locator('#box-pill').waitFor();
  expect(await boxes(page)).toEqual(start);
  await expect(page.getByRole('button', { name: /Claude-style/ })).toHaveAttribute('aria-pressed', 'true');
});

test('Reset puts the settings back to the chosen preset and leaves the boxes', async ({ page }) => {
  await open(page, '#preset=blizzard');
  const reset = page.getByRole('button', { name: 'Reset settings' });
  const value = page.locator('.control:has(#setting-amount) output');
  const start = await value.textContent();
  await expect(reset).toBeDisabled();

  await page.locator('#box-card .move-handle').press('ArrowLeft');
  const moved = await boxes(page);
  await page.locator('#setting-amount').fill('0');
  await expect(value).not.toHaveText(start!);
  await reset.press('Enter');

  await expect(value).toHaveText(start!);
  await expect(reset).toBeDisabled();
  await expect(page.locator('.control.changed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Blizzard/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await boxes(page)).toEqual(moved);
  expect(await focused(page)).toBe('panel-toggle');
});

test('a share link leaves the address once the snow is changed', async ({ page }) => {
  await open(page, '#preset=moon');
  expect(new URL(page.url()).hash).toBe('#preset=moon');
  await page.getByRole('button', { name: /Blizzard/ }).click();
  await expect.poll(() => new URL(page.url()).hash).toBe('');
});

test('Copied is said inside the open dialog', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.click('#share');
  await expect(page.locator('#output [role=status]')).toHaveText('Copied.');
});

test('focus stays on a control when a button disappears', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.locator('#motion-allow').press('Enter');
  expect(await focused(page)).toBe('add-ball');

  await page.click('#all-settings');
  await page.locator('#setting-snowColor').fill('#ff0000');
  await page.getByRole('button', { name: /Lying snow: Color: use the theme color/ }).press('Enter');
  expect(await focused(page)).toBe('setting-snowColor');

  await page.getByRole('button', { name: /About .*Amount/ }).click();
  await page.getByRole('button', { name: 'More info' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Show on page' })).toBeFocused();
});

test('on a phone an open panel comes before the actions for the Tab key too', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await open(page);
  await page.click('#panel-toggle');
  await page.locator('#box-pill .resize-handle').focus();
  await page.keyboard.press('Tab');
  expect(await focused(page)).toBe('panel-toggle');
});

test('the resize handle leaves the choices free', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  for (const id of ['box-card', 'box-pill']) {
    const covered = await page.locator(`#${id}`).evaluate((box) => {
      const [label, handle] = [box.querySelectorAll('.roles label')[2]!, box.querySelector('.resize-handle')!];
      const a = label.getBoundingClientRect();
      const b = handle.getBoundingClientRect();
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    });
    expect(covered, id).toBe(false);
  }
});

test('in forced colors a switch and the chosen preset can still be seen', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await page.click('#all-settings');
  const toggle = page.locator('.switch').first();
  const on = await toggle.screenshot();
  await toggle.click();
  await page.mouse.move(0, 0);
  await toggle.blur();
  expect((await toggle.screenshot()).equals(on)).toBe(false);
  const background = (pressed: string) =>
    page
      .locator(`.preset[aria-pressed=${pressed}]`)
      .first()
      .evaluate((card) => getComputedStyle(card).backgroundColor);
  expect(await background('true')).not.toBe(await background('false'));
});

test('the box controls can be read and their focus seen in the light theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await page.locator('#box-card .move-handle').press('ArrowRight');
  await expect(page.locator('#box-card .move-handle')).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
  const contrast = await page.locator('#box-card .move-handle span').evaluate((text) => {
    const channel = (value: number) => (value <= 10 ? value / 3294 : ((value / 255 + 0.055) / 1.055) ** 2.4);
    const light = (color: string) => {
      const [r = 0, g = 0, b = 0] = color.match(/\d+/g)!.map(Number);
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ink = light(getComputedStyle(text).color);
    const paper = light(getComputedStyle(text.closest('.box')!).backgroundColor);
    const opacity = Number(getComputedStyle(text).opacity);
    return (paper + opacity * (ink - paper) + 0.05) / (paper + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});

test('slider values are not read out one by one', async ({ page }) => {
  await open(page);
  await expect(page.locator('.control output:not([aria-live=off])')).toHaveCount(0);
});

test('the help popup does not cover the slider it explains, and writes values as the panel does', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.getByRole('button', { name: /About .*Amount/ }).click();
  const popup = page.getByRole('dialog', { name: 'Amount' });
  const clear = async () => {
    const a = (await popup.boundingBox())!;
    const b = (await page.locator('#setting-amount').boundingBox())!;
    return a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y;
  };
  expect(await clear()).toBe(true);
  await page.getByRole('button', { name: 'More info' }).click();
  expect(await clear()).toBe(true);
  await expect(popup).toContainText('Now on this page: 1.0×');
});

/** How many pixels of lying snow are drawn over the headline. Open the page without flakes, or they count too. */
const snowOnWords = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-powder-snow]')!;
    const frame = canvas.getBoundingClientRect();
    const scale = canvas.width / frame.width;
    let count = 0;
    for (const line of document.querySelectorAll<HTMLElement>('.invitation h1, .invitation p')) {
      if (!line.offsetHeight) continue;
      const range = document.createRange();
      range.selectNodeContents(line);
      const text = range.getBoundingClientRect();
      const { data } = canvas
        .getContext('2d')!
        .getImageData(
          (text.left - frame.left) * scale,
          (text.top - frame.top) * scale,
          text.width * scale,
          text.height * scale,
        );
      for (let index = 3; index < data.length; index += 4) if (data[index]! > 40) count++;
    }
    return count;
  });

const overlappingBoxes = (page: Page) =>
  page.evaluate(() => {
    const rects = [...document.querySelectorAll('.box:not([hidden])')].map((box) => box.getBoundingClientRect());
    return rects.filter((a, index) =>
      rects.some(
        (b, other) => other > index && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
      ),
    ).length;
  });

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1366, 657],
  [1024, 768],
  [1000, 700],
  [844, 390],
  [768, 1024],
  [390, 844],
  [320, 568],
] as const) {
  test(`at ${width} x ${height} the snow leaves the headline free, whatever the panel does`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '#amount=0');
    for (let press = 0; press < 3; press++) {
      if (press > 0) await page.click('#panel-toggle');
      await page.waitForTimeout(400); // the boxes and then the snow follow the new size
      expect(await snowOnWords(page)).toBe(0);
      expect(await overlappingBoxes(page)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
}

test('a box the visitor has moved stays there when the panel closes', async ({ page }) => {
  await open(page);
  await page.locator('#box-card .move-handle').press('ArrowLeft');
  const before = (await boxes(page))[0];
  await page.click('#panel-toggle');
  await page.waitForTimeout(200);
  expect((await boxes(page))[0]).toBe(before);
});

test('a message goes away although another one is shown in the dialog', async ({ page }) => {
  await open(page);
  await page.click('#add-ball');
  await page.click('#share');
  await page.click('#output button[type=submit]');
  await expect(page.locator('#status')).not.toHaveText('');
  await expect(page.locator('#status')).toHaveText('');
});

test('"Let it fall" is not passed on in code or links, but the same choice in the settings is', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.click('#motion-allow');
  await expect(page.locator('#motion-note')).toBeHidden();
  await page.getByRole('button', { name: /Moon/ }).click();
  await expect(page.locator('#motion-note')).toBeHidden();
  await page.click('#share');
  expect(new URL(page.url()).hash).toBe('#preset=moon');
  await page.click('#output button[type=submit]');
  await page.click('#copy-code');
  await expect(page.locator('#output-text')).not.toContainText('reducedMotion');
  await page.click('#output button[type=submit]');

  await page.click('#all-settings');
  await page.selectOption('#setting-reducedMotion', 'respect');
  await page.selectOption('#setting-reducedMotion', 'ignore');
  await page.click('#copy-code');
  await expect(page.locator('#output-text')).toContainText("reducedMotion: 'ignore'");
});

test('the page works where the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
  });
  await open(page);
  await expect(page.locator('#setting-amount')).toBeVisible();
  const before = await page.locator('html').getAttribute('data-theme');
  await page.click('#theme');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', before!);
});

test('an open help popup follows the settings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const popup = page.getByRole('dialog', { name: 'Amount' });
  await page.getByRole('button', { name: /About .*Amount/ }).click();
  await page.locator('#setting-amount').fill('0');
  await page.getByRole('button', { name: 'More info' }).click();
  await expect(popup).toContainText('Now on this page: 0.0×');
  await page.locator('#setting-amount').press('End');
  const shown = await page.locator('.control:has(#setting-amount) output').textContent();
  await expect(popup).toContainText(`Now on this page: ${shown}`);

  // The demos start over when the look of the page's snow changes.
  const demo = await popup.locator('iframe').first().elementHandle();
  await page.evaluate(() => (location.hash = '#snowColor=%23ff0000'));
  await expect.poll(() => demo!.evaluate((frame) => frame.isConnected)).toBe(false);
  await expect(popup.locator('iframe')).toHaveCount(2);
});

for (const [width, height] of [
  [390, 844],
  [320, 568],
  [667, 375],
] as const) {
  test(`help leaves its setting in view on a ${width} x ${height} phone`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await page.click('#panel-toggle');
    await page.click('#all-settings');
    for (const name of ['Falling snow: Amount', 'World: Gravity']) {
      const help = page.getByRole('button', { name: `About ${name}` });
      const row = page.locator('.control').filter({ has: help });
      await help.click();
      for (const expanded of [false, true]) {
        if (expanded) await page.getByRole('button', { name: 'More info' }).click();
        const setting = (await row.boundingBox())!;
        const popup = (await page.locator('.snow-help').boundingBox())!;
        expect(setting.y).toBeGreaterThanOrEqual(0);
        expect(setting.y + setting.height).toBeLessThanOrEqual(popup.y);
        expect(popup.y + popup.height).toBeLessThanOrEqual(height + 1);
      }
      await page.getByRole('button', { name: 'Close', exact: true }).last().click();
    }
  });
}

for (const [where, goal] of [
  ['down the page', [0, -90]],
  ['along the slider', [60, 0]],
] as const) {
  const scrolls = goal[1] !== 0;
  test(`a finger that lands on a slider and goes ${where} ${scrolls ? 'changes nothing' : 'moves it'}`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
    await open(page);
    await page.click('#panel-toggle');
    await page.click('#all-settings');
    const slider = page.locator('#setting-maxRadius');
    await slider.evaluate((input) => input.scrollIntoView({ block: 'center' }));
    const value = page.locator('.control', { has: slider }).locator('output');
    // Every value that is shown on the way is one that the snow was given.
    await value.evaluate((output) => {
      const seen: string[] = [output.textContent!];
      Object.assign(window, { seen });
      new MutationObserver(() => seen.push(output.textContent!)).observe(output, { childList: true });
    });
    const { x, y, width, height } = (await slider.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const from = { x: x + width * 0.15, y: y + height / 2 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= 8; step++) {
      const at = { x: from.x + (goal[0] * step) / 8, y: from.y + (goal[1] * step) / 8 };
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    if (scrolls) expect(new Set(seen).size).toBe(1);
    else expect(new Set(seen).size).toBeGreaterThan(1);
    await page.close();
  });
}

test('the emoji field takes a whole family and never half an emoji', async ({ page }) => {
  await open(page);
  await page.click('#all-settings');
  const field = page.locator('#setting-emoji');
  await field.focus();
  await page.keyboard.insertText('👨‍👩‍👧‍👦');
  await expect(field).toHaveValue('👨‍👩‍👧‍👦');
  await page.keyboard.insertText('👨‍👩‍👧‍👦');
  await expect(field).toHaveValue('👨‍👩‍👧‍👦');
});

test('Add snowman says which setting is in the way', async ({ page }) => {
  await open(page, '#maxStack=1');
  await page.click('#add-snowman');
  await expect(page.locator('#status')).toHaveText('For a snowman, set "Tallest stack" to 2 or more.');
});

test('a box moved with the keys while paused takes its snow along', async ({ page }) => {
  await page.goto('/');
  await page.click('#pause');
  // Read in the next frame, as paused snow is drawn once per frame.
  const snowOver = () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-powder-snow]')!;
      const [box, on] = [document.querySelector('#box-card')!.getBoundingClientRect(), canvas.getBoundingClientRect()];
      const ratio = canvas.width / on.width;
      const at = [(box.left + box.width / 2 - on.left) * ratio, (box.top - 10 - on.top) * ratio] as const;
      return canvas.getContext('2d')!.getImageData(...at, 1, 1).data[3];
    });
  expect(await snowOver()).toBeGreaterThan(200);
  await page.locator('#box-card .move-handle').focus();
  for (let press = 0; press < 8; press++) await page.keyboard.press('ArrowUp');
  expect(await snowOver()).toBeGreaterThan(200);
});

test('a moved box comes back to its place after the window was smaller for a while', async ({ page }) => {
  await page.goto('/');
  const pill = page.locator('#box-pill');
  await pill.locator('.move-handle').focus();
  for (let press = 0; press < 12; press++) await page.keyboard.press('ArrowRight');
  const before = await pill.boundingBox();
  await page.setViewportSize({ width: 900, height: 600 });
  await expect.poll(async () => (await pill.boundingBox())!.x).toBeLessThan(before!.x);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(() => pill.boundingBox()).toEqual(before);
});

test('a box grows no further than the edge of the scene, and stays where it is', async ({ page }) => {
  await page.goto('/');
  const slab = page.locator('#box-slab');
  const before = (await slab.boundingBox())!;
  await slab.locator('.resize-handle').focus();
  for (let press = 0; press < 20; press++) await page.keyboard.press('ArrowRight');
  const after = (await slab.boundingBox())!;
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.width).toBeGreaterThan(before.width);
});

test('the words over the scene do not promise what a quiet background cannot do', async ({ page }) => {
  await page.goto('/#preset=quiet');
  await expect(page.locator('.invitation h1')).toContainText('quiet background');
  await page.goto('/#preset=claude-style');
  await page.reload();
  await expect(page.locator('.invitation h1')).toContainText('Push the snow');
});
