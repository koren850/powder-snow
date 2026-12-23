/** The small popup by a "?", and the larger one behind "More info". */
import type { Snow } from 'powder-snow';
import { SETTING_HELP, type Settings } from 'powder-snow/settings';
import { button, element, isPageDark } from './dom';
import { formatValue } from './format';
import { demoFor, demoSettings, type Demo } from './scenes';
import { showOnPage } from './show-on-page';
import { createStage, type Stage } from './stage';
import { addStyles } from './styles';

export interface HelpContext {
  snow: Snow;
  settings: Readonly<Settings>;
}

const SHEET_BELOW = 600; // px of window width: narrower ones get the popup as a sheet at the bottom
const EDGE = 12; // px kept free around the popup
const SCENE_HEIGHT = 180; // px

let open: { anchor: HTMLElement; close(restoreFocus: boolean): void } | null = null;

export const closeHelp = () => open?.close(false);

/** Two scenes side by side with their values under them. Nothing runs until `play`. */
function createComparison(name: keyof Settings, demo: Demo, context: HelpContext) {
  const stages: Stage[] = [];
  const figures = (['low', 'high'] as const).map((side) => {
    const value = demo[side];
    const caption = element('figcaption', {}, formatValue(name, value));
    if (typeof value === 'string' && value.startsWith('#')) {
      const swatch = element('span', { class: 'snow-help-swatch' });
      swatch.style.background = value;
      caption.prepend(swatch);
    }
    const holder = element('div', { class: 'snow-help-scene' });
    return { value, holder, figure: element('figure', {}, holder, caption) };
  });
  const row = element('div', { class: 'snow-help-scenes' }, ...figures.map(({ figure }) => figure));
  const description = `Two demos side by side: ${figures.map(({ value }) => formatValue(name, value)).join(' and ')}.`;
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', description);

  function destroy(): void {
    for (const stage of stages.splice(0)) stage.destroy();
  }

  function play(once: boolean, ended: () => void): void {
    destroy();
    for (const { value, holder } of figures) {
      const width = holder.clientWidth;
      // The theme demo compares a dark page with a light one.
      const dark = name === 'theme' ? value === 'dark' : isPageDark();
      const settings = demoSettings(name, value, demo.scene, context.settings, dark);
      const size = { width, height: SCENE_HEIGHT, dark };
      stages.push(createStage(holder, demo.scene, size, settings, { once, ended }));
    }
  }
  return { row, play, destroy };
}

/** With reduced motion nothing moves until it is asked for, and then only once. */
function startDemos(comparison: ReturnType<typeof createComparison>): HTMLElement | null {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    comparison.play(false, () => {});
    return null;
  }
  const play = button('Play', 'snow-help-play', () => {
    play.hidden = true;
    comparison.play(true, () => {
      play.textContent = 'Play again';
      play.hidden = false;
    });
  });
  return play;
}

function place(box: HTMLElement, anchor: HTMLElement): void {
  const sheet = innerWidth < SHEET_BELOW;
  box.classList.toggle('snow-help-sheet', sheet);
  if (sheet) {
    box.style.left = box.style.top = '';
    return;
  }
  const spot = anchor.getBoundingClientRect();
  const left = Math.min(spot.left - 16, innerWidth - box.offsetWidth - EDGE);
  const below = spot.bottom + 8;
  const above = spot.top - 8 - box.offsetHeight;
  const fitsBelow = below + box.offsetHeight <= innerHeight - EDGE;
  const top = fitsBelow ? below : above >= EDGE ? above : innerHeight - box.offsetHeight - EDGE;
  box.style.left = `${Math.max(EDGE, left)}px`;
  box.style.top = `${Math.max(EDGE, top)}px`;
}

/** Keeps touches and hovering on the popup from digging in the page's own snow underneath it. */
function shieldFromSnow(box: HTMLElement): void {
  for (const type of ['pointerdown', 'touchstart', 'touchmove']) {
    box.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }
  // A button held down means a drag that started on the page, which must be able to finish.
  box.addEventListener('pointermove', (event) => {
    if (!event.buttons) event.stopPropagation();
  });
}

export function openHelp(settingName: keyof Settings, anchor: HTMLElement, context: HelpContext): void {
  const again = open?.anchor === anchor;
  open?.close(again);
  if (again) return;

  addStyles();
  const help = SETTING_HELP[settingName];
  const box = element('div', { class: 'snow-help', role: 'dialog', 'aria-label': help.label });
  box.dataset.theme = isPageDark() ? 'dark' : 'light';
  const listeners = new AbortController();
  let comparison: ReturnType<typeof createComparison> | null = null;

  function close(restoreFocus: boolean): void {
    comparison?.destroy();
    listeners.abort();
    box.remove();
    anchor.setAttribute('aria-expanded', 'false');
    open = null;
    if (restoreFocus) anchor.focus();
  }

  const closeButton = button('×', 'snow-help-close', () => close(true));
  closeButton.setAttribute('aria-label', 'Close');
  const title = element('div', { class: 'snow-help-title' }, element('strong', {}, help.label), closeButton);
  const short = element('p', {}, help.short);
  const moreButton = button('More info', 'snow-help-button', expand);
  box.append(title, short, moreButton);

  function expand(): void {
    const demo = demoFor(settingName);
    comparison = createComparison(settingName, demo, context);
    const current = `Now on this page: ${formatValue(settingName, context.settings[settingName])}`;
    const show = button('Show on page', 'snow-help-button', () => {
      close(false);
      showOnPage(settingName, demo, context, anchor);
    });
    box.classList.add('snow-help-wide');
    moreButton.remove();
    box.append(element('p', { class: 'snow-help-more' }, help.more), comparison.row);
    if (demo.note) box.append(element('p', { class: 'snow-help-note' }, demo.note));
    place(box, anchor);
    const play = startDemos(comparison);
    const actions = element('div', { class: 'snow-help-actions' }, ...(play ? [play] : []), show);
    box.append(actions, element('p', { class: 'snow-help-note' }, current));
    place(box, anchor);
    (play ?? show).focus({ preventScroll: true });
  }

  const { signal } = listeners;
  addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    },
    { signal, capture: true },
  );
  addEventListener(
    'pointerdown',
    (event) => {
      const at = event.target as Node;
      if (!box.contains(at) && !anchor.contains(at)) close(false);
    },
    { signal, capture: true },
  );
  addEventListener('resize', () => place(box, anchor), { signal });
  addEventListener('scroll', () => place(box, anchor), { signal, capture: true, passive: true });
  // The popup sits at the end of the page, so tabbing out of it has to lead back to its "?".
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const stops = [...box.querySelectorAll<HTMLElement>('button:not([hidden])')];
    const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    event.preventDefault();
    close(true);
  });

  shieldFromSnow(box);
  document.body.append(box);
  anchor.setAttribute('aria-expanded', 'true');
  open = { anchor, close };
  place(box, anchor);
  moreButton.focus({ preventScroll: true });
}
