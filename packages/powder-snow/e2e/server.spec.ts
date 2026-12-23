import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

// The built files are imported by plain Node, which has no window or document. One browser project is enough.
test('can be imported and called on a server', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser is involved');
  const program = `
    const { createSnow } = await import('./dist/index.js');
    const { SETTINGS } = await import('./dist/settings.js');
    const snow = createSnow({ surfaces: '.card' });
    snow.addBall();
    snow.destroy();
    console.log(JSON.stringify([snow.running, typeof window, Object.keys(SETTINGS).length > 0]));
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '--eval', program], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
  });
  expect(JSON.parse(output)).toEqual([false, 'undefined', true]);
});
