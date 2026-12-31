/** Touch events, told apart from scrolling and passed on to the hand. */
import { isOnControl, isOutOfReach, take, type Position, type Session } from './session';

const TOUCH_SLOP = 8; // px: a finger that has moved less than this is still
const TOUCH_HOLD_MS = 350; // ms a finger rests on snow before it gathers, so that scrolling stays easy

/**
 * Fingers. A finger on snow may mean scrolling, so it is `waiting` until it moves (sideways ploughs, up and down
 * scrolls) or rests long enough to gather. Returns a function that forgets the finger.
 */
export function listenToTouch(session: Session): () => void {
  const { root, hand, on } = session;
  let finger: { id: number; start: Position; doing: 'waiting' | 'holding' | 'ploughing' } | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let penIsDown = false;
  let touched: EventTarget | null = null; // what the finger landed on

  const forget = (): void => {
    clearTimeout(holdTimer);
    finger = null;
    touched?.removeEventListener('touchend', lost);
    touched?.removeEventListener('touchcancel', lost);
  };
  const cancel = (): void => {
    if (!finger) return;
    forget();
    hand.cancel();
    session.wake();
  };
  // All of a finger's events go to what it landed on. If the page has taken that away, they come no further.
  const lost = (event: Event): void => {
    if (!(event.target as Node).isConnected) cancel();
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
      // One that cannot be cancelled stops a page that was still gliding, and that page follows the finger from here on.
      if (!event.cancelable) return;
      const touch = event.changedTouches[0];
      const claim = event as TouchEvent & { snowClaimed?: boolean };
      if (!touch || event.defaultPrevented || claim.snowClaimed || isOutOfReach(event, session)) return;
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
      } else return;
      touched = event.target;
      touched?.addEventListener('touchend', lost);
      touched?.addEventListener('touchcancel', lost);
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
