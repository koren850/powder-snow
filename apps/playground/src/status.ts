/** A short message at the bottom of the screen, also read out by screen readers. */
import { byId } from './dom';

const SHOWN_FOR = 2600; // ms, long enough to read one short sentence

let timer: number | undefined;

export function announce(message: string): void {
  const status = byId('status');
  status.textContent = message;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (status.textContent = ''), SHOWN_FOR);
}
