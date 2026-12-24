/** What the mouse, touch and key listeners share. */
import type { PointerKind, PointerSample } from '../model';
import type { Hand } from './hand';

// Presses on these belong to the page, unless they are on a ball.
const ROLES =
  'button link checkbox radio switch tab menuitem menuitemcheckbox menuitemradio option slider combobox textbox';
const PAGE_CONTROLS = [
  'a[href], button, input, textarea, select, label, summary, audio[controls], video[controls]',
  '[contenteditable], [draggable=true], [data-snow-ignore]',
  ...ROLES.split(' ').map((role) => `[role=${role}]`),
].join(', ');

export type ToWorld = (clientX: number, clientY: number) => { x: number; y: number };

export interface Position {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

/** One listened-to page or element, with its hand. */
export interface Session {
  readonly root: HTMLElement | Window;
  readonly hand: Hand;
  sample(position: Position, kind: PointerKind): PointerSample;
  wake(): void;
  showCursor(event?: MouseEvent): void;
  on<E extends Event>(target: EventTarget, type: string, handler: (event: E) => void, options?: object): void;
}

/** A press: true when the hand takes it. */
export function take(session: Session, event: Event, position: Position, kind: PointerKind): boolean {
  const sample = session.sample(position, kind);
  const found = session.hand.hit(sample.x, sample.y);
  if (!found || (found === 'snow' && isOnControl(event))) return false;
  if (!session.hand.down(sample)) return false;
  session.wake();
  return true;
}

export function isOnControl(event: Event): boolean {
  // Every node on the way up, because `closest` stops at the edge of a shadow root.
  const path = event.composedPath?.() ?? [];
  return path.some((node) => (node as Partial<Element>).matches?.(PAGE_CONTROLS));
}
