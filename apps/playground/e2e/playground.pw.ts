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
