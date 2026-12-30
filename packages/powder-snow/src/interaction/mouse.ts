/** Mouse and pen events, passed on to the hand. */
import type { PointerKind } from '../model';
import { isOutOfReach, isWithin, take, type Position, type Session } from './session';

const DRAG_DISTANCE = 4; // px: a press that moved further is not meant as a click

/** Mouse and pen. Returns a function that forgets a press in progress. */
export function listenToMouse(session: Session): () => void {
  const { root, hand, on } = session;
  const view = 'document' in root ? root : root.ownerDocument.defaultView!;
  let pressed: { id: number; kind: PointerKind; start: Position; last: Position; dragged: boolean } | null = null;
  let hovering = false;
  let stopSwallowing = (): void => {};

  on<PointerEvent>(root, 'pointerdown', (event) => {
    const isPlainPress = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (event.pointerType === 'touch' || pressed || !isPlainPress || event.defaultPrevented) return;
    const kind = event.pointerType as PointerKind;
    if (!take(session, event, event, kind)) return;
    event.preventDefault();
    // Which also keeps the browser from taking the focus out of a field, as a press beside it does.
    (view.document.activeElement as HTMLElement | null)?.blur?.();
    // Or a release over an iframe would never be heard. An event made by a script has no pointer to capture.
    if (event.isTrusted) (event.target as Element).setPointerCapture(event.pointerId);
    hovering = true;
    pressed = { id: event.pointerId, kind, start: event, last: event, dragged: false };
    session.showCursor();
  });

  on<PointerEvent>(view, 'pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    if (pressed) {
      if (event.pointerId !== pressed.id) return;
      // While another button is down, a pointermove is all that tells of the release of this one.
      if (!(event.buttons & 1)) return release(event);
      const travelled = Math.hypot(event.clientX - pressed.start.clientX, event.clientY - pressed.start.clientY);
      pressed.dragged ||= travelled > DRAG_DISTANCE;
      pressed.last = event;
    } else if (isOutOfReach(event, session) || !isWithin(event, root)) {
      return leave();
    }
    hovering = true;
    hand.move(session.sample(event, event.pointerType as PointerKind));
    session.showCursor(pressed ? undefined : event);
    session.wake();
  });

  const release = (event: PointerEvent): void => {
    if (!pressed || event.pointerId !== pressed.id) return;
    if (pressed.dragged) swallowNextClick();
    hand.up(session.sample(event, pressed.kind));
    pressed = null;
    session.showCursor(event);
    session.wake();
  };
  on(view, 'pointerup', release);

  on<PointerEvent>(view, 'pointercancel', (event) => {
    if (event.pointerType === 'touch' || (pressed && event.pointerId !== pressed.id)) return;
    pressed = null;
    leave();
  });
  // No related target: the pointer has left the window.
  on<PointerEvent>(view, 'pointerout', (event) => {
    if (event.pointerType !== 'touch' && !event.relatedTarget) leave();
  });

  // The wheel moves the page under a held ball without any pointer event.
  on<Event>(
    view,
    'scroll',
    (event) => {
      if (!pressed) return;
      const { clientX, clientY } = pressed.last;
      hand.move(session.sample({ clientX, clientY, timeStamp: event.timeStamp }, pressed.kind));
      session.wake();
    },
    { capture: true, passive: true },
  );

  for (const type of ['selectstart', 'dragstart', 'contextmenu']) {
    on<Event>(view, type, (event) => {
      if (session.hand.cursor === 'grabbing') event.preventDefault();
    });
  }

  function swallowNextClick(): void {
    const swallow = (event: Event): void => {
      event.preventDefault();
      event.stopPropagation();
    };
    view.addEventListener('click', swallow, { capture: true, once: true });
    stopSwallowing = () => view.removeEventListener('click', swallow, { capture: true });
    // The click, if there is one, comes before any timer; a later one is meant.
    setTimeout(stopSwallowing);
  }

  /** The pointer is gone. A held ball stays held while the button is down. */
  function leave(): void {
    if (pressed || !hovering) return;
    hovering = false;
    hand.cancel();
    session.showCursor();
    session.wake();
  }

  return () => {
    stopSwallowing();
    pressed = null;
    hovering = false;
  };
}
