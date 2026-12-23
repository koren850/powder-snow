/** The row of preset cards. The first preset is the recommended one. */
import { PRESET_HELP, PRESET_NAMES, resolveSettings } from 'powder-snow/settings';
import { byId, create } from './dom';
import { drawPreview } from './preview';
import type { Store } from './store';

/** Adds the cards, and returns what connects them to the snow once there is one. */
export function buildPresetCards(): (store: Store) => void {
  const list = byId('presets');
  const cards = PRESET_NAMES.map((name, index) => {
    const card = create('button', { type: 'button', className: 'preset' });
    card.append(
      drawPreview(resolveSettings(name)),
      create('span', { className: 'preset-name' }, PRESET_HELP[name].label),
      create('span', { className: 'preset-short' }, PRESET_HELP[name].short),
    );
    if (index === 0) card.append(create('span', { className: 'badge' }, 'Recommended'));
    list.append(create('li', {}, card));
    return { name, card };
  });
  return (store) => {
    for (const { name, card } of cards) card.addEventListener('click', () => store.usePreset(name));
    store.subscribe(() => {
      for (const { name, card } of cards) card.setAttribute('aria-pressed', String(store.snow.preset === name));
      // Phones have no room for the text on the cards, so the chosen one is explained under the row.
      byId('preset-about').textContent = PRESET_HELP[store.snow.preset].short;
    });
  };
}
