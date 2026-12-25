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

// A dialog or popover in the browser's top layer covers the snow, whatever `zIndex` that has. `:is` skips a name that
// an older browser does not know.
const TOP_LAYER = ':is(:modal, :popover-open)';
const LEFT_ALONE = '[data-snow-ignore]';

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
  if (!found || isOutOfReach(event, session.root) || (found === 'snow' && isOnControl(event))) return false;
  if (!session.hand.down(sample)) return false;
  session.wake();
  return true;
}

export function isOnControl(event: Event): boolean {
  return isInside(event, PAGE_CONTROLS);
}

/** Whether the event is inside the snow's target. From outside a shadow root, `event.target` would not tell. */
export function isWithin(event: Event, root: HTMLElement | Window): boolean {
  return 'document' in root || event.composedPath().includes(root);
}

/** Whether something between the pointer and the snow covers it: a dialog or popover that is not around the snow. */
export function isCovered(event: Event, root: HTMLElement | Window): boolean {
  return isInside(event, TOP_LAYER, root);
}

/** Whether not even a ball can be taken here. */
export function isOutOfReach(event: Event, root: HTMLElement | Window): boolean {
  return isCovered(event, root) || isInside(event, LEFT_ALONE, root);
}

/** Whether the event is on something that matches, looking up from its target as far as `end`. */
function isInside(event: Event, selector: string, end?: EventTarget): boolean {
  // Every node on the way up, because `closest` stops at the edge of a shadow root.
  const path = event.composedPath?.() ?? [];
  const last = end ? path.indexOf(end) : -1;
  return path.slice(0, last < 0 ? undefined : last).some((node) => (node as Partial<Element>).matches?.(selector));
}
