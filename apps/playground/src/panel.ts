/** The settings panel: the basic settings at first, every setting on request, and it can be put away. */
import { PRESET_HELP, SETTINGS, type Group, type Settings } from 'powder-snow/settings';
import { createControl } from './control';
import { byId, create } from './dom';
import { announce } from './status';
import type { Store } from './store';

export const NARROW_SCREEN = '(max-width: 760px)'; // the same width as in style.css

function buildGroups(store: Store): HTMLElement[] {
  const names = Object.keys(SETTINGS) as (keyof Settings)[];
  const groups = new Set<Group>(names.map((name) => SETTINGS[name].group));
  return [...groups].map((group) => {
    const rows = names.filter((name) => SETTINGS[name].group === group).map((name) => createControl(name, store));
    const section = create('section', {}, create('h3', {}, group), ...rows);
    section.classList.toggle(
      'basic',
      rows.some((row) => row.classList.contains('basic')),
    );
    return section;
  });
}

/**
 * On a phone an open panel is shown above the actions, and the Tab key has to reach them in that order too. The
 * actions are moved, not the panel: the focus is on a button of the panel when it opens.
 */
function matchTabOrder(panelFirst: boolean): void {
  const panel = byId('settings').closest('aside')!;
  const actions = byId('add-ball').parentElement!;
  const focused = document.activeElement as HTMLElement;
  const isFirst = Boolean(panel.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (isFirst === panelFirst) return;
  if (panelFirst) panel.after(actions);
  else panel.before(actions);
  if (actions.contains(focused)) focused.focus();
}

/** Puts the sliders back to the chosen preset. The boxes and the balls stay, unlike with "Start over". */
function setUpReset(store: Store): void {
  const reset = byId<HTMLButtonElement>('reset-settings');
  reset.addEventListener('click', () => {
    byId('panel-toggle').focus(); // a disabled button cannot keep the focus
    store.usePreset(store.snow.preset);
    announce(`Settings are back to ${PRESET_HELP[store.snow.preset].label}.`);
  });
  store.subscribe(() => (reset.disabled = Object.keys(store.changes()).length === 0));
}

export function setUpPanel(store: Store): void {
  const settings = byId('settings');
  settings.append(...buildGroups(store));
  setUpReset(store);

  const all = byId<HTMLButtonElement>('all-settings');
  const showAll = (open: boolean) => {
    settings.classList.toggle('show-all', open);
    all.setAttribute('aria-expanded', String(open));
    all.textContent = open ? 'Fewer settings' : 'All settings';
  };
  all.addEventListener('click', () => showAll(all.getAttribute('aria-expanded') !== 'true'));

  const toggle = byId<HTMLButtonElement>('panel-toggle');
  const narrow = matchMedia(NARROW_SCREEN);
  const showPanel = (open: boolean) => {
    document.body.classList.toggle('panel-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', `${toggle.textContent} settings`);
    matchTabOrder(narrow.matches && open);
  };
  toggle.addEventListener('click', () => showPanel(toggle.getAttribute('aria-expanded') !== 'true'));
  // On a phone the panel would take room from the snow, so it starts closed.
  showPanel(!narrow.matches);
  narrow.addEventListener('change', () => showPanel(toggle.getAttribute('aria-expanded') === 'true'));
}
