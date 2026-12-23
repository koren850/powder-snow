/** The small popup by a "?", and the larger one behind "More info". */
import type { Snow } from 'powder-snow';
import { SETTING_HELP, type Settings } from 'powder-snow/settings';
import { create } from '../dom';
import { button, isPageDark } from './dom';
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

type Close = (restoreFocus: boolean) => void;

let open: { anchor: HTMLElement; close: Close } | null = null;

/** Two scenes side by side with their values under them. Nothing runs until `play`. */
function createComparison(name: keyof Settings, demo: Demo, context: HelpContext) {
  const stages: Stage[] = [];
  const figures = (['low', 'high'] as const).map((side) => {
    const value = demo[side];
    const caption = create('figcaption', {}, formatValue(name, value));
    if (typeof value === 'string' && value.startsWith('#')) {
      const swatch = create('span', { className: 'snow-help-swatch' });
      swatch.style.background = value;
      caption.prepend(swatch);
    }
    const holder = create('div', { className: 'snow-help-scene' });
    return { value, holder, figure: create('figure', {}, holder, caption) };
  });
  const row = create('div', { className: 'snow-help-scenes' }, ...figures.map(({ figure }) => figure));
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
    (play.nextElementSibling as HTMLElement).focus(); // "Show on page", as this button is about to disappear
    play.hidden = true;
    comparison.play(true, () => {
      play.textContent = 'Play again';
      play.hidden = false;
    });
  });
  return play;
}

/** The row of the setting that is being explained: its name, its "?" and its control. */
const rowOf = (anchor: HTMLElement) => anchor.closest<HTMLElement>('.control') ?? anchor;

/** Beside the setting where there is room, so that the control it explains can still be used. */
function place(box: HTMLElement, anchor: HTMLElement): void {
  const sheet = innerWidth < SHEET_BELOW;
  box.classList.toggle('snow-help-sheet', sheet);
  if (sheet) {
    box.style.left = box.style.top = '';
    return;
  }
  const row = rowOf(anchor).getBoundingClientRect();
  const lowest = innerHeight - box.offsetHeight - EDGE;
  const beside = row.left - box.offsetWidth - EDGE;
  const below = row.bottom + 8;
  const above = row.top - 8 - box.offsetHeight;
  const left = beside >= EDGE ? beside : Math.min(row.left, innerWidth - box.offsetWidth - EDGE);
  let top = row.top - 8;
  if (beside < EDGE) top = below <= lowest || above < EDGE ? below : above;
  box.style.left = `${Math.max(EDGE, left)}px`;
  box.style.top = `${Math.max(EDGE, Math.min(top, lowest))}px`;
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

/** Adds the longer text and the two demos under the short sentence. */
function expand(box: HTMLElement, name: keyof Settings, anchor: HTMLElement, context: HelpContext, close: Close) {
  const demo = demoFor(name);
  const comparison = createComparison(name, demo, context);
  const current = `Now on this page: ${formatValue(name, context.settings[name])}`;
  const show = button('Show on page', 'snow-help-button', () => {
    close(false);
    showOnPage(name, demo, context, anchor);
  });
  box.classList.add('snow-help-wide');
  box.append(create('p', { className: 'snow-help-more' }, SETTING_HELP[name].more), comparison.row);
  if (demo.note) box.append(create('p', { className: 'snow-help-note' }, demo.note));
  place(box, anchor);
  const play = startDemos(comparison);
  const actions = create('div', { className: 'snow-help-actions' }, ...(play ? [play] : []), show);
  box.append(actions, create('p', { className: 'snow-help-note' }, current));
  place(box, anchor);
  (play ?? show).focus({ preventScroll: true });
  return comparison;
}

/** Escape, a press elsewhere and tabbing out close the popup; it follows its "?" when the page moves. */
function listenWhileOpen(box: HTMLElement, anchor: HTMLElement, close: Close, signal: AbortSignal): void {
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
      // The control of the explained setting is left usable beside the popup.
      if (!box.contains(at) && !rowOf(anchor).contains(at)) close(false);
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
}

/** On a phone the popup is a sheet at the bottom, so the setting is scrolled to where the sheet leaves it in view. */
function uncover(box: HTMLElement, anchor: HTMLElement): void {
  if (!box.classList.contains('snow-help-sheet')) return;
  const row = rowOf(anchor);
  if (row.getBoundingClientRect().bottom > box.getBoundingClientRect().top) row.scrollIntoView({ block: 'start' });
}

export function openHelp(name: keyof Settings, anchor: HTMLElement, context: HelpContext): void {
  const again = open?.anchor === anchor;
  open?.close(again);
  if (again) return;

  addStyles();
  const help = SETTING_HELP[name];
  const box = create('div', { className: 'snow-help', role: 'dialog', ariaLabel: help.label });
  box.dataset.theme = isPageDark() ? 'dark' : 'light';
  const listeners = new AbortController();
  let comparison: ReturnType<typeof createComparison> | null = null;

  const close: Close = (restoreFocus) => {
    comparison?.destroy();
    listeners.abort();
    box.remove();
    anchor.setAttribute('aria-expanded', 'false');
    open = null;
    if (restoreFocus) anchor.focus();
  };

  const closeButton = button('×', 'snow-help-close', () => close(true));
  closeButton.ariaLabel = 'Close';
  const title = create('div', { className: 'snow-help-title' }, create('strong', {}, help.label), closeButton);
  const moreButton = button('More info', 'snow-help-button', () => {
    moreButton.remove();
    comparison = expand(box, name, anchor, context, close);
  });
  box.append(title, create('p', {}, help.short), moreButton);

  listenWhileOpen(box, anchor, close, listeners.signal);
  shieldFromSnow(box);
  document.body.append(box);
  anchor.setAttribute('aria-expanded', 'true');
  open = { anchor, close };
  place(box, anchor);
  uncover(box, anchor);
  moreButton.focus({ preventScroll: true });
}
