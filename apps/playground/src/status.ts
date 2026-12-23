/** A short message at the top of the screen, or in the open dialog, also read out by screen readers. */
import { byId } from './dom';

const SHOWN_FOR = 2600; // ms, long enough to read one short sentence

let timer: number | undefined;

export function announce(message: string): void {
  // An open dialog makes the rest of the page silent to screen readers, so it has a line of its own.
  const status = byId(byId<HTMLDialogElement>('output').open ? 'dialog-status' : 'status');
  status.textContent = message;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (status.textContent = ''), SHOWN_FOR);
}
