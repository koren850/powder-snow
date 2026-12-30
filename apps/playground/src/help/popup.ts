/** The small popup by a "?", and the larger one behind "More info". */
import { SETTING_HELP, type Settings } from 'powder-snow/settings';
import { create } from '../dom';
import type { Store } from '../store';
import { button, isPageDark } from './dom';
import { formatValue } from './format';
import { demoFor, demoSettings, type Demo } from './scenes';
import { showOnPage } from './show-on-page';
import { createStage, type Stage } from './stage';
import { addStyles, WIDTH } from './styles';

export type HelpContext = Pick<Store, 'snow' | 'subscribe'>;

const SHEET_BELOW = 600; // px of window width, or of height without room beside the setting: the popup is a sheet below
const REPLAY_AFTER = 300; // ms after the last change of a setting, so that a moving slider does not restart the demos
const EDGE = 12; // px kept free around the popup
const SCENE_HEIGHT = 180; // px

type Close = (restoreFocus: boolean) => void;

let open: { anchor: HTMLElement; close: Close } | null = null;

/** Two scenes side by side with their values under them. Nothing runs until `play`. */
function createComparison(name: keyof Settings, demo: Demo, context: HelpContext) {
  const stages: Stage[] = [];
  let playing = ''; // the settings the repeating demos run with, as text
  let timer: number | undefined;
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

  // The theme demo compares a dark page with a light one.
  const isDark = (value: Demo['low']) => (name === 'theme' ? value === 'dark' : isPageDark());
  const settingsFor = (value: Demo['low']) =>
    demoSettings(name, value, demo.scene, context.snow.settings, isDark(value));
  const settingsAsText = () => JSON.stringify(figures.map(({ value }) => settingsFor(value)));

  function destroy(): void {
    clearTimeout(timer);
    for (const stage of stages.splice(0)) stage.destroy();
  }

  function play(once: boolean, ended: () => void): void {
    destroy();
    playing = once ? '' : settingsAsText();
    for (const { value, holder } of figures) {
      const size = { width: holder.clientWidth, height: SCENE_HEIGHT, dark: isDark(value) };
      stages.push(createStage(holder, demo.scene, size, settingsFor(value), { once, ended }));
    }
  }

  /** Starts repeating demos again if the page's settings have changed how they look. */
  function follow(): void {
    clearTimeout(timer);
    if (!playing || playing === settingsAsText()) return;
    timer = window.setTimeout(() => play(false, () => {}), REPLAY_AFTER);
  }
  return { row, play, follow, destroy };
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

/** A sheet at the bottom, low enough to leave the setting in view above it. */
function placeSheet(box: HTMLElement, row: DOMRect): void {
  box.classList.add('snow-help-sheet');
  box.style.left = box.style.top = '';
  box.style.maxHeight = `${innerHeight - row.height - 2 * EDGE}px`;
  // The page gets longer by the sheet's height, or a setting near its end could not be scrolled clear of the sheet.
  document.body.style.marginBottom = `${box.offsetHeight}px`;
}

/** Beside the setting where there is room, so that the control it explains can still be used. */
function place(box: HTMLElement, anchor: HTMLElement): void {
  const row = rowOf(anchor).getBoundingClientRect();
  const beside = row.left - WIDTH[box.classList.contains('snow-help-wide') ? 'wide' : 'small'] - EDGE;
  if (innerWidth < SHEET_BELOW || (beside < EDGE && innerHeight < SHEET_BELOW)) return placeSheet(box, row);
  box.classList.remove('snow-help-sheet');
  box.style.maxHeight = document.body.style.marginBottom = '';
  const lowest = innerHeight - box.offsetHeight - EDGE;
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
function expand(
  box: HTMLElement,
  name: keyof Settings,
  anchor: HTMLElement,
  context: HelpContext,
  close: Close,
  signal: AbortSignal,
) {
  const demo = demoFor(name);
  const comparison = createComparison(name, demo, context);
  const current = create('p', { className: 'snow-help-note' });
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
  box.append(actions, current);
  const stopFollowing = context.subscribe(() => {
    current.textContent = `Now on this page: ${formatValue(name, context.snow.settings[name])}`;
    comparison.follow();
  });
  signal.addEventListener('abort', stopFollowing);
  place(box, anchor);
  uncover(box, anchor);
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
  let width = innerWidth;
  const placeAgain = () => {
    place(box, anchor);
    // Only when a phone is turned: its height also changes while scrolling, and that must not scroll the page back.
    if (innerWidth !== width) uncover(box, anchor);
    width = innerWidth;
  };
  addEventListener('resize', placeAgain, { signal });
  // A setting that is put away, as by "Fewer settings", takes its popup with it.
  const rowSize = new ResizeObserver(() => anchor.offsetParent || close(false));
  rowSize.observe(rowOf(anchor));
  signal.addEventListener('abort', () => rowSize.disconnect());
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
  const { top, bottom } = row.getBoundingClientRect();
  if (top < 0 || bottom > box.getBoundingClientRect().top) row.scrollIntoView({ block: 'start' });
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
    document.body.style.marginBottom = '';
    anchor.setAttribute('aria-expanded', 'false');
    open = null;
    if (restoreFocus) anchor.focus();
  };

  const closeButton = button('×', 'snow-help-close', () => close(true));
  closeButton.ariaLabel = 'Close';
  const title = create('div', { className: 'snow-help-title' }, create('strong', {}, help.label), closeButton);
  const moreButton = button('More info', 'snow-help-button', () => {
    moreButton.remove();
    comparison = expand(box, name, anchor, context, close, listeners.signal);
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
