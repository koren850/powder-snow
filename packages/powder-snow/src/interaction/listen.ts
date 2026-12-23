/** Browser pointer, touch and key events, passed on to the hand. */
import type { Hand } from './hand';
import { listenToMouse } from './mouse';
import { isOnControl, type Session, type ToWorld } from './session';
import { listenToTouch } from './touch';

/** Returns a function that removes every listener and style change. */
export function listen(root: HTMLElement | Window, hand: Hand, toWorld: ToWorld, wake: () => void): () => void {
  const removers: Array<() => void> = [];
  const cursor = createCursor(root);
  const session: Session = {
    root,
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
        if (hand.hit(x, y) !== 'ball') hint = 'none';
      }
      cursor.show(hint === 'none' ? '' : hint);
    },
    on(target, type, handler, options) {
      target.addEventListener(type, handler as EventListener, options);
      removers.push(() => target.removeEventListener(type, handler as EventListener, options));
    },
  };

  const stopMouse = listenToMouse(session);
  const stopTouch = listenToTouch(session);
  const view = 'document' in root ? root : root.ownerDocument.defaultView!;
  const interrupt = (): void => {
    stopMouse();
    stopTouch();
    hand.cancel();
    session.showCursor();
    wake();
  };
  session.on<Event>(view, 'blur', interrupt);
  session.on<KeyboardEvent>(view, 'keydown', (event) => {
    if (event.key === 'Escape') interrupt();
  });

  return () => {
    interrupt();
    for (const remove of removers) remove();
  };
}

/** The cursor of the target (of the whole page for a window), put back as it was afterwards. */
function createCursor(root: HTMLElement | Window): { show(cursor: string): void } {
  const { style } = 'document' in root ? root.document.documentElement : root;
  let before: string | null = null; // the page's own value while ours is shown
  return {
    show(cursor) {
      if (cursor) {
        before ??= style.cursor;
        style.cursor = cursor;
      } else if (before !== null) {
        style.cursor = before;
        before = null;
      }
    },
  };
}
