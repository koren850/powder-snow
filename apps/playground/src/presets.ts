/** The row of preset cards. The first preset is the recommended one. */
import { PRESET_HELP, PRESET_NAMES, resolveSettings } from 'powder-snow/settings';
import { byId, create } from './dom';
import { drawPreview } from './preview';
import type { Store } from './store';

export function setUpPresets(store: Store): void {
  const list = byId('presets');
  const cards = PRESET_NAMES.map((name, index) => {
    const card = create('button', { type: 'button', className: 'preset' });
    card.append(
      drawPreview(resolveSettings(name)),
      create('span', { className: 'preset-name' }, PRESET_HELP[name].label),
      create('span', { className: 'preset-short' }, PRESET_HELP[name].short),
    );
    if (index === 0) card.append(create('span', { className: 'badge' }, 'Recommended'));
    card.addEventListener('click', () => store.usePreset(name));
    list.append(create('li', {}, card));
    return { name, card };
  });
  store.subscribe(() => {
    for (const { name, card } of cards) card.setAttribute('aria-pressed', String(store.snow.preset === name));
  });
}
