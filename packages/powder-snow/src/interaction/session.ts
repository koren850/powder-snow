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
  readonly zIndex: number; // of the canvas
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
  if (!found || isOutOfReach(event, session) || (found === 'snow' && isOnControl(event))) return false;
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

/** Whether the snow leaves the pointer alone here, balls and all. */
export function isOutOfReach(event: Event, session: Session): boolean {
  return (
    isInside(event, TOP_LAYER, session.root) || isInside(event, LEFT_ALONE, session.root) || isAbove(event, session)
  );
}

/** Whether what the pointer is on, such as a sticky header, is drawn over the canvas and hides the snow there. */
function isAbove(event: Event, { root, zIndex }: Session): boolean {
  // Of layers inside layers only the outermost, a sibling of the canvas, decides. The path has it last.
  for (const element of pathInside(event, root).reverse()) {
    const view = element.ownerDocument?.defaultView;
    if (!view || element === element.ownerDocument.documentElement || element === element.ownerDocument.body) continue;
    const { position, zIndex: own, isolation, opacity, transform, filter } = view.getComputedStyle(element);
    if (position !== 'static' && own !== 'auto') return Number(own) > zIndex;
    // These make a layer too, at 0.
    if (isolation === 'isolate' || opacity !== '1' || transform !== 'none' || filter !== 'none') return 0 > zIndex;
  }
  return false;
}

/** Whether the event is on something that matches, looking up from its target as far as `end`. */
function isInside(event: Event, selector: string, end?: EventTarget): boolean {
  return pathInside(event, end).some((element) => element.matches(selector));
}

/** What the event is on and all that is around it, up to but without `end`. */
function pathInside(event: Event, end?: EventTarget): Element[] {
  // Every node on the way up, because `closest` stops at the edge of a shadow root.
  const path = event.composedPath?.() ?? [];
  const last = end ? path.indexOf(end) : -1;
  // Among them can be the document, the window or a shadow root, which are no elements.
  return path.slice(0, last < 0 ? undefined : last).filter((node): node is Element => 'matches' in node);
}
