/** What the mouse, touch and key listeners share. */
import type { PointerKind, PointerSample } from '../model';
import type { Hand } from './hand';

// Presses on these belong to the page, unless they are on a ball.
const PAGE_CONTROLS =
  'a[href], button, input, textarea, select, label, summary, [contenteditable], [role=button], [draggable=true], ' +
  '[data-snow-ignore]';

export type ToWorld = (clientX: number, clientY: number) => { x: number; y: number };

export interface Position {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

/** What the mouse, touch and key listeners share. */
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
  const element = (event.composedPath?.()[0] ?? event.target) as Partial<Element> | null;
  return Boolean(element?.closest?.(PAGE_CONTROLS));
}
