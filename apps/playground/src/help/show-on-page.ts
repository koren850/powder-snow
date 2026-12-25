/**
 * Plays a demo large, over the page: first the low value, then the high one. The page's own snow is paused and hidden
 * meanwhile and is not otherwise touched, so it comes back exactly as it was.
 */
import { SETTING_HELP, type Settings } from 'powder-snow/settings';
import { create } from '../dom';
import { button, isPageDark } from './dom';
import { formatValue } from './format';
import type { HelpContext } from './popup';
import { demoSettings, type Demo } from './scenes';
import { createStage, type Stage } from './stage';

const LARGEST = { width: 560, height: 360 };
const BAR_HEIGHT = 110; // px kept for the heading and the buttons
const SECONDS_PER_VALUE = { shortest: 4, longest: 8 };

/** Hides the page's snow and returns a function that brings it back. */
function setAside(context: HelpContext): () => void {
  const wasRunning = context.snow.running;
  context.snow.pause();
  const canvases = [...document.querySelectorAll<HTMLElement>('canvas[data-powder-snow]')];
  const before = canvases.map((canvas) => canvas.style.visibility);
  for (const canvas of canvases) canvas.style.visibility = 'hidden';
  return () => {
    canvases.forEach((canvas, index) => (canvas.style.visibility = before[index]!));
    if (wasRunning) context.snow.resume();
  };
}

export function showOnPage(name: keyof Settings, demo: Demo, context: HelpContext, anchor: HTMLElement): void {
  const dark = isPageDark();
  const heading = create('p', { className: 'snow-help-heading', role: 'status' });
  const stop = button('Stop', 'snow-help-button', () => finish());
  const holder = create('div', { className: 'snow-help-theatre' });
  const overlay = create(
    'div',
    { className: 'snow-help-overlay', role: 'dialog', ariaModal: 'true', ariaLabel: SETTING_HELP[name].label },
    create('div', { className: 'snow-help-bar' }, heading, stop),
    holder,
  );
  overlay.dataset.theme = dark ? 'dark' : 'light';
  for (const type of ['pointerdown', 'pointermove', 'touchstart', 'touchmove']) {
    overlay.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }

  const restore = setAside(context);
  document.body.append(overlay);
  stop.focus();

  const listeners = new AbortController();
  let stage: Stage | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let playing: 'low' | 'high' = 'low';

  function play(side: 'low' | 'high'): void {
    playing = side;
    clearTimeout(timer);
    const value = demo[side];
    const stageDark = name === 'theme' ? value === 'dark' : dark;
    const full = demo.scene.fillsPage;
    const size = {
      width: full ? innerWidth : Math.min(LARGEST.width, innerWidth - 16),
      height: full ? innerHeight - BAR_HEIGHT : Math.min(LARGEST.height, innerHeight - BAR_HEIGHT),
      dark: stageDark,
    };
    const step = side === 'low' ? '1 of 2' : '2 of 2';
    heading.textContent = `${SETTING_HELP[name].label}: ${formatValue(name, value)} (${step})`;
    stage?.destroy();
    holder.replaceChildren();
    const settings = demoSettings(name, value, demo.scene, context.snow.settings, stageDark);
    // At full size the motion itself shows; only the pictures of where balls have been still help.
    stage = createStage(holder, demo.scene, size, settings, { trails: demo.scene.trail === 'strobe' });
    const { shortest, longest } = SECONDS_PER_VALUE;
    const seconds = Math.min(longest, Math.max(shortest, demo.scene.seconds));
    timer = setTimeout(() => (side === 'low' ? play('high') : finish()), seconds * 1000);
  }

  function finish(): void {
    clearTimeout(timer);
    listeners.abort();
    stage?.destroy();
    overlay.remove();
    restore();
    anchor.focus();
  }

  addEventListener(
    'keydown',
    (event) => {
      // Stop is the only control, so focus stays on it.
      if (event.key === 'Tab') event.preventDefault();
      if (event.key === 'Escape') finish();
    },
    { signal: listeners.signal, capture: true },
  );
  // A turned phone or a resized window has another size to fill.
  addEventListener('resize', () => play(playing), { signal: listeners.signal });
  play('low');
}
