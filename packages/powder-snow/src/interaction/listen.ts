/** Browser pointer, touch and key events, passed on to the hand. */
import type { Hand } from './hand';
import { listenToMouse } from './mouse';
import { isOnControl, isOutOfReach, type Session, type ToWorld } from './session';
import { listenToTouch } from './touch';

// Heard before the page hears them: it may stop such an event half-way, and a held ball would never be let go.
const ENDS = /(move|up|end|cancel)$/;

/** `zIndex` is that of the canvas. Returns a function that removes every listener and style change. */
export function listen(
  root: HTMLElement | Window,
  hand: Hand,
  toWorld: ToWorld,
  wake: () => void,
  zIndex = Infinity,
): () => void {
  const removers: Array<() => void> = [];
  const cursor = createCursor(root);
  const session: Session = {
    root,
    zIndex,
    hand,
    wake,
    sample: (position, kind) => ({
      ...toWorld(position.clientX, position.clientY),
      time: position.timeStamp / 1000,
      kind,
    }),
    showCursor(event) {
      let hint = hand.cursor;
      // Over a link or a field only a ball can be taken, so elsewhere the page's own cursor stays.
      if (hint === 'grab' && event && isOnControl(event)) {
        const { x, y } = session.sample(event, 'mouse');
        if (isOutOfReach(event, session) || hand.hit(x, y) !== 'ball') hint = 'none';
      }
      cursor.show(hint === 'none' ? '' : hint);
    },
    on(target, type, handler, options) {
      const how = { ...options, ...(ENDS.test(type) && { capture: true }) };
      target.addEventListener(type, handler as EventListener, how);
      removers.push(() => target.removeEventListener(type, handler as EventListener, how));
    },
  };

  const stopMouse = listenToMouse(session);
  const stopTouch = listenToTouch(session);
  const view = 'document' in root ? root : root.ownerDocument.defaultView!;
  const putDown = (): void => {
    stopTouch();
    hand.cancel();
    session.showCursor();
    wake();
  };
  const interrupt = (): void => {
    stopMouse();
    putDown();
  };
  session.on<Event>(view, 'blur', interrupt);
  session.on<KeyboardEvent>(view, 'keydown', (event) => {
    // The mouse button is still down, and its release must not click what is there.
    if (event.key === 'Escape') putDown();
  });

  return () => {
    interrupt();
    for (const remove of removers) remove();
  };
}

// Kept on the element, not in this module: two instances over one page share its cursor and its own value.
const SAVED = Symbol.for('powder-snow.cursor');

interface CursorOwner {
  style: { cursor: string };
  hasAttribute?(name: string): boolean;
  getAttribute?(name: string): string | null;
  removeAttribute?(name: string): void;
  [SAVED]?: { cursor: string; hadStyle: boolean };
}

/** The cursor of the target (of the whole page for a window), put back as it was afterwards. */
function createCursor(root: HTMLElement | Window): { show(cursor: string): void } {
  const owner: CursorOwner = 'document' in root ? root.document.documentElement : root;
  let showing = false;
  return {
    show(cursor) {
      if (cursor) {
        owner[SAVED] ??= { cursor: owner.style.cursor, hadStyle: owner.hasAttribute?.('style') ?? true };
        owner.style.cursor = cursor;
        showing = true;
        return;
      }
      const saved = owner[SAVED];
      if (!showing || !saved) return;
      showing = false;
      owner.style.cursor = saved.cursor;
      if (!saved.hadStyle && !owner.getAttribute?.('style')) owner.removeAttribute?.('style');
      delete owner[SAVED];
    },
  };
}
