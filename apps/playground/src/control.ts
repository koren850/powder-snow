/** One row of the settings panel, built from the setting's description. */
import { SETTING_HELP, SETTINGS, type SettingSpec, type Settings } from 'powder-snow/settings';
import { create } from './dom';
import { openHelp } from './help';
import { formatValue, nearestStop, sliderStops, type NumberSpec } from './scale';
import type { Store } from './store';
import { fitText } from './text';

interface Field {
  elements: HTMLElement[];
  show(value: unknown): void; // display the current value
}

type Change = (value: unknown) => void;

function slider(id: string, spec: NumberSpec, change: Change): Field {
  const stops = sliderStops(spec);
  const input = create('input', {
    id,
    type: 'range',
    autocomplete: 'off',
    min: '0',
    max: String(stops.length - 1),
    step: '1',
  });
  const output = create('output');
  output.setAttribute('for', id);
  // The slider already speaks its value; a live <output> would read out every one of them after a preset click.
  output.setAttribute('aria-live', 'off');
  input.addEventListener('input', () => change(stops[Number(input.value)]));
  // A finger that turns out to scroll the page has already moved the slider to where it came down.
  let before = '';
  input.addEventListener('pointerdown', () => (before = input.value), { capture: true });
  input.addEventListener('pointercancel', () => {
    if (input.value === before) return;
    input.value = before;
    change(stops[Number(before)]);
  });
  return {
    elements: [output, input],
    show(value) {
      const text = formatValue(spec, value as number);
      input.value = String(nearestStop(stops, value as number));
      input.setAttribute('aria-valuetext', text);
      output.textContent = text;
    },
  };
}

function toggle(id: string, change: Change): Field {
  const input = create('input', { id, type: 'checkbox', autocomplete: 'off', className: 'switch' });
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => change(input.checked));
  return { elements: [input], show: (value) => (input.checked = value as boolean) };
}

/** An empty colour means "follow the theme", which a colour input cannot say, so a button says it. */
function color(id: string, label: string, change: Change): Field {
  const input = create('input', { id, type: 'color', autocomplete: 'off' });
  const follow = create('button', { type: 'button', className: 'follow-theme', textContent: 'Theme color' });
  follow.setAttribute('aria-label', `${label}: use the theme color`);
  input.addEventListener('input', () => change(input.value));
  follow.addEventListener('click', () => {
    input.focus(); // the button is about to disappear
    change('');
  });
  return {
    elements: [follow, input],
    show(value) {
      input.value = (value as string) || '#ffffff';
      input.classList.toggle('unset', value === '');
      follow.setAttribute('aria-pressed', String(value === ''));
    },
  };
}

/** No `maxlength`: it counts UTF-16 units and would cut an emoji in half, while the library counts code points. */
function textInput(id: string, maxLength: number, change: Change): Field {
  const input = create('input', { id, type: 'text', placeholder: 'none', autocomplete: 'off' });
  input.addEventListener('input', () => {
    const text = fitText(input.value, maxLength);
    if (text !== input.value) input.value = text;
    change(text);
  });
  return {
    elements: [input],
    show(value) {
      if (input.value !== value) input.value = value as string;
    },
  };
}

function choice(id: string, choices: readonly string[], change: Change): Field {
  const select = create(
    'select',
    { id, autocomplete: 'off' },
    ...choices.map((name) => create('option', { value: name }, name)),
  );
  select.addEventListener('change', () => change(select.value));
  return { elements: [select], show: (value) => (select.value = value as string) };
}

function field(id: string, label: string, spec: SettingSpec, change: Change): Field {
  switch (spec.type) {
    case 'number':
      return slider(id, spec, change);
    case 'boolean':
      return toggle(id, change);
    case 'color':
      return color(id, label, change);
    case 'text':
      return textInput(id, spec.maxLength, change);
    case 'choice':
      return choice(id, spec.choices, change);
  }
}

export function createControl(name: keyof Settings, store: Store): HTMLElement {
  const spec: SettingSpec = SETTINGS[name];
  const { label } = SETTING_HELP[name];
  const fullName = `${spec.group}: ${label}`;
  const id = `setting-${name}`;
  const { elements, show } = field(id, fullName, spec, (value) => store.set({ [name]: value }));

  const help = create('button', { type: 'button', className: 'help', textContent: '?' });
  help.setAttribute('aria-label', `About ${fullName}`);
  help.addEventListener('click', () => openHelp(name, help, store));

  const caption = create(
    'label',
    { htmlFor: id },
    create('span', { className: 'hidden-text' }, `${spec.group}: `),
    label,
  );
  const row = create('div', { className: `control control-${spec.type}` }, caption, help, ...elements);
  row.classList.toggle('basic', spec.basic === true);
  store.subscribe(() => {
    show(store.snow.settings[name]);
    row.classList.toggle('changed', name in store.changes());
  });
  return row;
}
