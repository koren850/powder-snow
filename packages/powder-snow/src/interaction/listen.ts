/** Browser pointer, touch and key events, passed on to the hand. */
import type { PointerKind, PointerSample } from '../model';
import type { Hand } from './hand';

// Presses on these belong to the page, unless they are on a ball.
const PAGE_CONTROLS =
  'a[href], button, input, textarea, select, label, summary, [contenteditable], [role=button], [draggable=true], ' +
  '[data-snow-ignore]';
const DRAG_DISTANCE = 4; // px: a press that moved further is not meant as a click
const TOUCH_SLOP = 8; // px: a finger that has moved less than this is still
const TOUCH_HOLD_MS = 200; // ms a finger rests on snow before it gathers, so that scrolling stays easy

type ToWorld = (clientX: number, clientY: number) => { x: number; y: number };

interface Position {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

/** What the mouse, touch and key listeners share. */
interface Session {
  readonly root: HTMLElement | Window;
  readonly hand: Hand;
  sample(position: Position, kind: PointerKind): PointerSample;
  wake(): void;
  showCursor(event?: MouseEvent): void;
  on<E extends Event>(target: EventTarget, type: string, handler: (event: E) => void, options?: object): void;
}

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

/** Mouse and pen. Returns a function that forgets a press in progress. */
function listenToMouse(session: Session): () => void {
  const { root, hand, on } = session;
  const view = 'document' in root ? root : root.ownerDocument.defaultView!;
  let pressed: { id: number; kind: PointerKind; start: Position; last: Position; dragged: boolean } | null = null;
  let hovering = false;
  let swallowTimer: ReturnType<typeof setTimeout> | undefined;

  on<PointerEvent>(root, 'pointerdown', (event) => {
    const isPlainPress = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (event.pointerType === 'touch' || pressed || !isPlainPress || event.defaultPrevented) return;
    const kind = event.pointerType as PointerKind;
    if (!take(session, event, event, kind)) return;
    event.preventDefault();
    hovering = true;
    pressed = { id: event.pointerId, kind, start: event, last: event, dragged: false };
    session.showCursor();
  });

  on<PointerEvent>(view, 'pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    if (pressed) {
      if (event.pointerId !== pressed.id) return;
      const travelled = Math.hypot(event.clientX - pressed.start.clientX, event.clientY - pressed.start.clientY);
      pressed.dragged ||= travelled > DRAG_DISTANCE;
      pressed.last = event;
    } else if (!('document' in root) && !root.contains(event.target as Node)) {
      return leave();
    }
    hovering = true;
    hand.move(session.sample(event, event.pointerType as PointerKind));
    session.showCursor(pressed ? undefined : event);
    session.wake();
  });

  on<PointerEvent>(view, 'pointerup', (event) => {
    if (!pressed || event.pointerId !== pressed.id) return;
    if (pressed.dragged) swallowNextClick();
    hand.up(session.sample(event, pressed.kind));
    pressed = null;
    session.showCursor(event);
    session.wake();
  });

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
    // The click, if there is one, comes before any timer; a later one is meant.
    swallowTimer = setTimeout(() => view.removeEventListener('click', swallow, { capture: true }));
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
    clearTimeout(swallowTimer);
    pressed = null;
    hovering = false;
  };
}

/** A press: true when the hand takes it. */
function take(session: Session, event: Event, position: Position, kind: PointerKind): boolean {
  const sample = session.sample(position, kind);
  const found = session.hand.hit(sample.x, sample.y);
  if (!found || (found === 'snow' && isOnControl(event))) return false;
  if (!session.hand.down(sample)) return false;
  session.wake();
  return true;
}

function isOnControl(event: Event): boolean {
  const element = (event.composedPath?.()[0] ?? event.target) as Partial<Element> | null;
  return Boolean(element?.closest?.(PAGE_CONTROLS));
}

/**
 * Fingers. A finger on snow may mean scrolling, so it is `waiting` until it moves (sideways ploughs, up and down
 * scrolls) or rests long enough to gather. Returns a function that forgets the finger.
 */
function listenToTouch(session: Session): () => void {
  const { root, hand, on } = session;
  let finger: { id: number; start: Position; doing: 'waiting' | 'holding' | 'ploughing' } | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let penIsDown = false;

  const forget = (): void => {
    clearTimeout(holdTimer);
    finger = null;
  };
  const cancel = (): void => {
    if (!finger) return;
    forget();
    hand.cancel();
    session.wake();
  };
  const tracked = (event: TouchEvent): Touch | undefined =>
    Array.from(event.changedTouches).find((touch) => touch.identifier === finger?.id);

  // A pen also sends touch events. It is handled as a pointer, and only has to be kept from scrolling.
  on<PointerEvent>(root, 'pointerdown', (event) => (penIsDown = event.pointerType === 'pen'), { capture: true });

  on<TouchEvent>(
    root,
    'touchstart',
    (event) => {
      if (penIsDown) {
        if (hand.cursor === 'grabbing') event.preventDefault();
        return;
      }
      if (event.touches.length > 1) return cancel();
      const touch = event.changedTouches[0];
      const claim = event as TouchEvent & { snowClaimed?: boolean };
      if (!touch || event.defaultPrevented || claim.snowClaimed) return;
      const start = { clientX: touch.clientX, clientY: touch.clientY, timeStamp: event.timeStamp };
      const sample = session.sample(start, 'touch');
      const found = hand.hit(sample.x, sample.y);

      if (found === 'ball') {
        if (!take(session, event, start, 'touch')) return;
        event.preventDefault();
        finger = { id: touch.identifier, start, doing: 'holding' };
      } else if (found === 'snow' && !isOnControl(event)) {
        // It may still become a scroll, so the event cannot be cancelled; the mark keeps other instances off it.
        claim.snowClaimed = true;
        finger = { id: touch.identifier, start, doing: 'waiting' };
        holdTimer = setTimeout(() => {
          const later = { ...start, timeStamp: start.timeStamp + TOUCH_HOLD_MS };
          if (finger && take(session, event, later, 'touch')) finger.doing = 'holding';
          else forget();
        }, TOUCH_HOLD_MS);
      }
    },
    { passive: false },
  );

  on<TouchEvent>(
    root,
    'touchmove',
    (event) => {
      if (penIsDown) {
        if (hand.cursor === 'grabbing') event.preventDefault();
        return;
      }
      const touch = tracked(event);
      if (!finger || !touch) return;
      const position = { clientX: touch.clientX, clientY: touch.clientY, timeStamp: event.timeStamp };

      if (finger.doing === 'waiting') {
        const across = Math.abs(position.clientX - finger.start.clientX);
        const along = Math.abs(position.clientY - finger.start.clientY);
        // Not cancelable means the page is already scrolling.
        if (!event.cancelable) return forget();
        // The browser decides about scrolling on the first move, so a sideways one is stopped even while small.
        if (across > along) event.preventDefault();
        if (Math.hypot(across, along) <= TOUCH_SLOP) return;
        if (across <= along) return forget();
        clearTimeout(holdTimer);
        finger.doing = 'ploughing';
        hand.move(session.sample(finger.start, 'touch'));
      }
      event.preventDefault();
      hand.move(session.sample(position, 'touch'));
      session.wake();
    },
    { passive: false },
  );

  on<TouchEvent>(
    root,
    'touchend',
    (event) => {
      penIsDown = false;
      const touch = tracked(event);
      if (!finger || !touch) return;
      if (finger.doing !== 'waiting') {
        // No click must follow a throw.
        if (event.cancelable) event.preventDefault();
        const position = { clientX: touch.clientX, clientY: touch.clientY, timeStamp: event.timeStamp };
        hand.up(session.sample(position, 'touch'));
        session.wake();
      }
      forget();
    },
    { passive: false },
  );

  on<TouchEvent>(root, 'touchcancel', () => {
    penIsDown = false;
    cancel();
  });

  return forget;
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
