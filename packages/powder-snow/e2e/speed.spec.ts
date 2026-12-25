import { expect } from '@playwright/test';
import { frames, openFixture, startSnow, test } from './helpers';

const BUDGET_MS = 4; // main-thread time per frame (architecture, section 7)
const BALLS = 60;
const FRAMES = 180;

test('a full storm with 60 balls stays within the frame budget', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'processor time is only reported by the Chrome protocol');
  // Hosted runners have no graphics chip, and the budget is for a canvas drawn by one (architecture, section 7).
  test.skip(Boolean(process.env.CI), 'needs a graphics chip');
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFixture(page);
  await startSnow(page, {
    surfaces: '.box',
    preset: 'blizzard',
    seed: 1,
    settings: { maxBalls: 100, toughness: 5, reducedMotion: 'ignore' },
  });
  const added = await page.evaluate((wanted) => {
    let count = 0;
    Object.assign(window, { broken: 0 });
    window.snow.on('break', () => (window as unknown as { broken: number }).broken++);
    for (let index = 0; index < wanted; index++) {
      if (window.snow.addBall({ x: 30 + index * 23, radius: 10 })) count++;
    }
    return count;
  }, BALLS);
  expect(added).toBe(BALLS);
  await frames(page, 60);

  // Thread time, not wall time, so that a busy machine does not count against the library.
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable', { timeDomain: 'threadTicks' });
  const busy = async () => {
    const { metrics } = await session.send('Performance.getMetrics');
    return metrics.find((metric) => metric.name === 'TaskDuration')!.value * 1000;
  };
  const before = await busy();
  await frames(page, FRAMES);
  const perFrame = ((await busy()) - before) / FRAMES;
  test.info().annotations.push({ type: 'main thread per frame', description: `${perFrame.toFixed(2)} ms` });
  console.warn(`main thread per frame: ${perFrame.toFixed(2)} ms (budget ${BUDGET_MS} ms)`);
  expect(perFrame).toBeLessThan(BUDGET_MS);
});
