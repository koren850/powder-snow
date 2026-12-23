/** A short message at the top of the screen, or in the open dialog, also read out by screen readers. */
import { byId } from './dom';

const SHOWN_FOR = 2600; // ms, long enough to read one short sentence

const timers = new Map<HTMLElement, number>(); // one each, so that a message in one place cannot keep another on screen

export function announce(message: string): void {
  // An open dialog makes the rest of the page silent to screen readers, so it has a line of its own.
  const status = byId(byId<HTMLDialogElement>('output').open ? 'dialog-status' : 'status');
  status.textContent = message;
  window.clearTimeout(timers.get(status));
  timers.set(
    status,
    window.setTimeout(() => (status.textContent = ''), SHOWN_FOR),
  );
}
