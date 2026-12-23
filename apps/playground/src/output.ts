/** "Copy code" and "Share": copy the text, and show it so that it can also be copied by hand. */
import { SOLID_CLASS, SURFACE_CLASS, writeCode } from './code';
import { byId } from './dom';
import { writeLink } from './link';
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
  byId<HTMLDialogElement>('output').showModal();
  void copy(text);
}

export function setUpOutput(store: Store, scene: HTMLElement): void {
  const has = (className: string) => scene.querySelector(`.${className}`) !== null;
  byId('copy-code').addEventListener('click', () => {
    const code = writeCode({
      preset: store.snow.preset,
      settings: store.changes(),
      hasSurfaces: has(SURFACE_CLASS),
      hasSolids: has(SOLID_CLASS),
    });
    const classes = has(SURFACE_CLASS) || has(SOLID_CLASS);
    show('Your code', classes ? 'Give your own elements these class names.' : 'This is all it takes.', code);
  });
  byId('share').addEventListener('click', () => {
    const hash = writeLink({ preset: store.snow.preset, settings: store.changes() });
    history.replaceState(null, '', `${location.pathname}${location.search}${hash && `#${hash}`}`);
    show('Share this snow', 'The link holds the preset and the settings you changed.', location.href);
  });
  byId('output-copy').addEventListener('click', () => void copy(byId('output-text').textContent ?? ''));
}
