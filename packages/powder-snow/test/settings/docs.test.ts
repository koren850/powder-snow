import { expect, it } from 'vitest';
import { settingsDocument } from './settings-table';

it('docs/settings.md matches the definitions (update it with `npm run docs`)', async () => {
  await expect(settingsDocument()).toMatchFileSnapshot('../../../../docs/settings.md');
});
