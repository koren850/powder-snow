/** The settings panel: the basic settings at first, every setting on request, and it can be put away. */
import { SETTINGS, type Group, type Settings } from 'powder-snow/settings';
import { createControl } from './control';
import { byId, create } from './dom';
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

export function setUpPanel(store: Store): void {
  const settings = byId('settings');
  settings.append(...buildGroups(store));

  const all = byId<HTMLButtonElement>('all-settings');
  const showAll = (open: boolean) => {
    settings.classList.toggle('show-all', open);
    all.setAttribute('aria-expanded', String(open));
    all.textContent = open ? 'Fewer settings' : 'All settings';
  };
  all.addEventListener('click', () => showAll(all.getAttribute('aria-expanded') !== 'true'));

  const toggle = byId<HTMLButtonElement>('panel-toggle');
  const showPanel = (open: boolean) => {
    document.body.classList.toggle('panel-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', `${toggle.textContent} settings`);
  };
  toggle.addEventListener('click', () => showPanel(toggle.getAttribute('aria-expanded') !== 'true'));
  // On a phone the panel would take room from the snow, so it starts closed.
  showPanel(!matchMedia(NARROW_SCREEN).matches);
}
