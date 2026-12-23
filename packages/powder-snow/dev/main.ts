/** The real library on a plain page. Run `npx vite dev` in this package. */
import { createSnow, PRESET_NAMES, type PresetName } from '../src/index';

const snow = createSnow({ surfaces: '.box' });
// Handy in the browser console.
Object.assign(window, { snow });

const actions: Record<string, () => void> = {
  ball: () => snow.addBall(),
  snowman: () => snow.addSnowman(),
  pile: () => snow.pile(10),
  clear: () => snow.clear(),
  theme: () => document.documentElement.classList.toggle('light'),
};
for (const button of document.querySelectorAll('button')) {
  button.addEventListener('click', () => actions[button.dataset.action!]!());
}

const presets = document.querySelector('select')!;
presets.append(...PRESET_NAMES.map((name) => new Option(name)));
presets.addEventListener('change', () => snow.usePreset(presets.value as PresetName));

snow.on('snowman', ({ balls }) => console.warn(`A snowman of ${balls}.`));
