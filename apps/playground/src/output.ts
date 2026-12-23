/** "Copy code" and "Share": copy the text, and show it so that it can also be copied by hand. */
import { SOLID_CLASS, SURFACE_CLASS, writeCode } from './code';
import { byId } from './dom';
import { readLink, writeLink } from './link';
import { announce } from './status';
import type { Store } from './store';

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    announce('Copied.');
  } catch {
    announce('Could not copy. Select the text and copy it yourself.');
  }
}

function show(title: string, note: string, text: string): void {
  byId('output-title').textContent = title;
  byId('output-note').textContent = note;
  byId('output-text').textContent = text;
  byId('dialog-status').textContent = '';
  byId<HTMLDialogElement>('output').showModal();
  void copy(text);
}

/** A share link left in the address bar would bring back a snow that is no longer on screen. */
function forgetStaleLink(store: Store): void {
  store.subscribe(() => {
    // Looked at afterwards: opening a link changes the preset first and then the settings.
    queueMicrotask(() => {
      if (!location.hash) return;
      const shown = writeLink({ preset: store.snow.preset, settings: store.changes() });
      if (writeLink(readLink(location.hash)) !== shown) {
        history.replaceState(null, '', location.pathname + location.search);
      }
    });
  });
}

export function setUpOutput(store: Store, scene: HTMLElement): void {
  const has = (className: string) => scene.querySelector(`.${className}:not([hidden])`) !== null;
  byId('copy-code').addEventListener('click', () => {
    const code = writeCode({
      preset: store.snow.preset,
      settings: store.changes(),
      hasSurfaces: has(SURFACE_CLASS),
      hasSolids: has(SOLID_CLASS),
    });
    const classes = has(SURFACE_CLASS) || has(SOLID_CLASS);
    const build = 'The import needs a build tool such as Vite.';
    show('Your code', classes ? `${build} Give your own elements these class names.` : build, code);
  });
  byId('share').addEventListener('click', () => {
    const hash = writeLink({ preset: store.snow.preset, settings: store.changes() });
    history.replaceState(null, '', `${location.pathname}${location.search}${hash && `#${hash}`}`);
    show('Share this snow', 'The link holds the preset and the settings you changed.', location.href);
  });
  forgetStaleLink(store);
  byId('output-copy').addEventListener('click', () => void copy(byId('output-text').textContent ?? ''));
}
