/**
 * What the page notices: which presses are taken and which are left alone. The browser is played by plain event
 * targets, and the hand by a recorder with a ball at x < 100, snow at 100..200 and nothing further right.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hand } from '../../src/interaction/hand';
import { listen } from '../../src/interaction/listen';
import type { CursorHint, PointerSample } from '../../src/model';

function fakeHand() {
  const calls: string[] = [];
  let holding = false;
  let over: number | null = null;
  const hit = (x: number) => (x < 100 ? 'ball' : x < 200 ? 'snow' : null);
  const hand = {
    get cursor(): CursorHint {
      if (holding) return 'grabbing';
      return over !== null && hit(over) ? 'grab' : 'none';
    },
    hit,
    down(sample: PointerSample) {
      calls.push(`down ${sample.x}`);
      holding = true;
      return true;
    },
    move(sample: PointerSample) {
      calls.push(`move ${sample.x}`);
      over = sample.x;
    },
    up(sample: PointerSample) {
      calls.push(`up ${sample.x}`);
      holding = false;
    },
    cancel() {
      calls.push('cancel');
      holding = false;
      over = null;
    },
  };
  return { hand: hand as unknown as Hand, calls };
}

function fakeWindow() {
  const style = { cursor: 'crosshair' };
  return Object.assign(new EventTarget(), { document: { documentElement: { style } } });
}

type Part = 'control' | 'dialog' | 'ignored'; // what the event is on, if it is on anything of the page

/** Sends an event and returns it, so that a test can see whether it was cancelled. */
function send(
  target: EventTarget,
  type: string,
  details: object = {},
  on: false | true | Part = false,
  options: EventInit = {},
): Event {
  const event = new Event(type, { cancelable: true, ...options });
  const marks: Record<Part, string> = { control: 'a[href]', dialog: ':modal', ignored: '[data-snow-ignore]' };
  const part = on === true ? 'control' : on;
  // By the start of the selector, as the list of controls has the mark in it too.
  const element = {
    matches: (selector: string) =>
      part && (selector.startsWith(marks[part]) || (part === 'dialog' && selector.includes(marks.dialog))),
  };
  for (const [name, value] of Object.entries({ composedPath: () => [element], ...details })) {
    Object.defineProperty(event, name, { value });
  }
  target.dispatchEvent(event);
  return event;
}

const mouse = (x: number, y = 0) => ({
  pointerType: 'mouse',
  pointerId: 1,
  button: 0,
  buttons: 1,
  clientX: x,
  clientY: y,
});

function finger(x: number, y = 0, touches = 1) {
  const touch = { identifier: 7, clientX: x, clientY: y };
  return { changedTouches: [touch], touches: Array.from({ length: touches }, () => touch) };
}

let page: ReturnType<typeof fakeWindow>;
let calls: string[];
let remove: () => void;
let wake: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  page = fakeWindow();
  const fake = fakeHand();
  calls = fake.calls;
  wake = vi.fn();
  remove = listen(page as unknown as Window, fake.hand, (x, y) => ({ x, y }), wake);
});

afterEach(() => {
  remove();
  vi.useRealTimers();
});

describe('mouse', () => {
  it.each(['dialog', 'ignored'] as const)('leaves even a ball alone under a press on a part that is %s', (part) => {
    expect(send(page, 'pointerdown', mouse(50), part).defaultPrevented).toBe(false);
    expect(send(page, 'touchstart', finger(50), part).defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
  });

  it('ploughs nothing under a dialog', () => {
    send(page, 'pointermove', mouse(150));
    send(page, 'pointermove', mouse(160), 'dialog');
    send(page, 'pointermove', mouse(170), 'dialog');
    expect(calls).toEqual(['move 150', 'cancel']);
  });

  it('lets a click through that comes after everything was removed', () => {
    send(page, 'pointerdown', mouse(150));
    send(page, 'pointermove', mouse(190));
    send(page, 'pointerup', mouse(190));
    remove();
    expect(send(page, 'click').defaultPrevented).toBe(false);
  });

  it('takes a press on snow', () => {
    expect(send(page, 'pointerdown', mouse(150)).defaultPrevented).toBe(true);
    expect(calls).toEqual(['down 150']);
    expect(wake).toHaveBeenCalled();
  });

  it('leaves a press on bare page to the page, so text can be selected', () => {
    expect(send(page, 'pointerdown', mouse(300)).defaultPrevented).toBe(false);
    expect(send(page, 'selectstart').defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
  });

  it('leaves a link under snow clickable, but takes a ball lying on a link', () => {
    expect(send(page, 'pointerdown', mouse(150), true).defaultPrevented).toBe(false);
    expect(send(page, 'pointerdown', mouse(50), true).defaultPrevented).toBe(true);
    expect(calls).toEqual(['down 50']);
  });

  it('leaves a press to a link that surrounds the pressed node from outside its shadow root', () => {
    const path = [{ matches: () => false }, {}, { matches: (selector: string) => selector.includes('a[href]') }];
    const event = send(page, 'pointerdown', { ...mouse(150), composedPath: () => path });
    expect(event.defaultPrevented).toBe(false);
  });

  it.each(['link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option', 'slider'])(
    'leaves a press on an element with role %s to the page',
    (role) => {
      const path = [{ matches: (selector: string) => selector.split(', ').includes(`[role=${role}]`) }];
      expect(send(page, 'pointerdown', { ...mouse(150), composedPath: () => path }).defaultPrevented).toBe(false);
    },
  );

  it('leaves right clicks, modified clicks and already handled presses alone', () => {
    send(page, 'pointerdown', { ...mouse(150), button: 2 });
    send(page, 'pointerdown', { ...mouse(150), ctrlKey: true });
    send(page, 'pointerdown', { ...mouse(150), defaultPrevented: true });
    expect(calls).toEqual([]);
  });

  it('passes hovering on without cancelling anything', () => {
    expect(send(page, 'pointermove', mouse(120)).defaultPrevented).toBe(false);
    expect(calls).toEqual(['move 120']);
  });

  it('shows an open hand over snow, a closed hand while holding, and puts the old cursor back', () => {
    const { style } = page.document.documentElement;
    send(page, 'pointermove', mouse(150));
    expect(style.cursor).toBe('grab');
    send(page, 'pointerdown', mouse(150));
    expect(style.cursor).toBe('grabbing');
    send(page, 'pointerup', mouse(150));
    send(page, 'pointermove', mouse(300));
    expect(style.cursor).toBe('crosshair');
  });

  it('does not promise a grab over a link with snow on it', () => {
    send(page, 'pointermove', mouse(150), true);
    expect(page.document.documentElement.style.cursor).toBe('crosshair');
  });

  it('cancels selecting, dragging and the context menu only while holding', () => {
    send(page, 'pointerdown', mouse(50));
    for (const type of ['selectstart', 'dragstart', 'contextmenu']) {
      expect(send(page, type).defaultPrevented).toBe(true);
    }
    send(page, 'pointerup', mouse(50));
    expect(send(page, 'contextmenu').defaultPrevented).toBe(false);
  });

  it('swallows the click that follows a throw, and only that one', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'pointermove', mouse(70));
    send(page, 'pointerup', mouse(70));
    expect(send(page, 'click').defaultPrevented).toBe(true);
    expect(send(page, 'click').defaultPrevented).toBe(false);
  });

  it('swallows the click that ends a drag given up with Escape', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'pointermove', mouse(70));
    send(page, 'keydown', { key: 'Escape' });
    expect(calls).toEqual(['down 50', 'move 70', 'cancel']);
    send(page, 'pointerup', mouse(70));
    expect(send(page, 'click').defaultPrevented).toBe(true);
    expect(send(page, 'click').defaultPrevented).toBe(false);
  });

  it('lets a click through when the pointer barely moved', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'pointermove', mouse(53));
    send(page, 'pointerup', mouse(53));
    expect(send(page, 'click').defaultPrevented).toBe(false);
  });

  it('keeps a held ball under the pointer while the wheel scrolls the page', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'scroll');
    expect(calls).toEqual(['down 50', 'move 50']);
  });

  it('lets go when the left button comes up while the right one is still down', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'pointermove', { ...mouse(60), buttons: 3 });
    send(page, 'pointermove', { ...mouse(60), buttons: 2 });
    expect(calls).toEqual(['down 50', 'move 60', 'up 60']);
  });

  it.each([
    ['Escape', 'keydown', { key: 'Escape' }],
    ['leaving the window', 'blur', {}],
    ['a cancelled pointer', 'pointercancel', mouse(50)],
  ])('puts the ball down on %s', (_name, type, details) => {
    send(page, 'pointerdown', mouse(50));
    send(page, type, details);
    expect(calls).toContain('cancel');
  });

  it('keeps holding when the pointer leaves the window with the button down', () => {
    send(page, 'pointerdown', mouse(50));
    send(page, 'pointerout', { ...mouse(50), relatedTarget: null });
    expect(calls).not.toContain('cancel');
  });
});

describe('touch', () => {
  it.each([50, 150])('leaves a finger that stops a gliding page to the page, at x = %i', (x) => {
    send(page, 'touchstart', finger(x), false, { cancelable: false });
    vi.advanceTimersByTime(500);
    send(page, 'touchmove', finger(x, 40), false, { cancelable: false });
    expect(calls).toEqual([]);
  });

  it('takes a ball at once and stops the page from scrolling', () => {
    expect(send(page, 'touchstart', finger(50)).defaultPrevented).toBe(true);
    expect(send(page, 'touchmove', finger(50, 30)).defaultPrevented).toBe(true);
    expect(calls).toEqual(['down 50', 'move 50']);
  });

  it('lets the page scroll when a finger on snow moves up or down', () => {
    expect(send(page, 'touchstart', finger(150)).defaultPrevented).toBe(false);
    expect(send(page, 'touchmove', finger(152, 30)).defaultPrevented).toBe(false);
    vi.advanceTimersByTime(500);
    expect(calls).toEqual([]);
  });

  it('ploughs when a finger on snow moves sideways', () => {
    send(page, 'touchstart', finger(150));
    expect(send(page, 'touchmove', finger(170, 3)).defaultPrevented).toBe(true);
    send(page, 'touchend', finger(180, 3));
    expect(calls).toEqual(['move 150', 'move 170', 'up 180']);
  });

  it('gathers when a finger rests on snow for 350 ms, and then follows it up and down', () => {
    send(page, 'touchstart', finger(150));
    vi.advanceTimersByTime(349);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual(['down 150']);
    expect(send(page, 'touchmove', finger(150, 40)).defaultPrevented).toBe(true);
  });

  it('leaves a tap on snow and a finger on a link to the page', () => {
    send(page, 'touchstart', finger(150));
    expect(send(page, 'touchend', finger(150)).defaultPrevented).toBe(false);
    send(page, 'touchstart', finger(150), true);
    vi.advanceTimersByTime(500);
    expect(calls).toEqual([]);
  });

  it('puts the ball down when a second finger lands', () => {
    send(page, 'touchstart', finger(50));
    send(page, 'touchstart', finger(300, 0, 2));
    expect(calls).toEqual(['down 50', 'cancel']);
  });

  it('keeps a pen that holds a ball from scrolling, without pressing twice', () => {
    send(page, 'pointerdown', { ...mouse(50), pointerType: 'pen' });
    expect(send(page, 'touchstart', finger(50)).defaultPrevented).toBe(true);
    expect(send(page, 'touchmove', finger(50, 30)).defaultPrevented).toBe(true);
    expect(calls).toEqual(['down 50']);
  });
});

describe('several instances and removal', () => {
  it('gives one press to one instance, also a finger still waiting on snow', () => {
    const second = fakeHand();
    const removeSecond = listen(page as unknown as Window, second.hand, (x, y) => ({ x, y }), wake);
    send(page, 'pointerdown', mouse(150));
    send(page, 'pointerup', mouse(150));
    send(page, 'touchstart', finger(150));
    vi.advanceTimersByTime(200);
    expect(second.calls.filter((call) => call.startsWith('down'))).toEqual([]);
    removeSecond();
  });

  it('puts the old cursor back when two instances showed theirs', () => {
    const removeSecond = listen(page as unknown as Window, fakeHand().hand, (x, y) => ({ x, y }), wake);
    send(page, 'pointermove', mouse(150));
    send(page, 'pointermove', mouse(300));
    expect(page.document.documentElement.style.cursor).toBe('crosshair');
    removeSecond();
  });

  it('leaves nothing behind', () => {
    send(page, 'pointermove', mouse(150));
    remove();
    calls.length = 0;
    expect(page.document.documentElement.style.cursor).toBe('crosshair');
    send(page, 'pointerdown', mouse(150));
    send(page, 'pointermove', mouse(150));
    send(page, 'touchstart', finger(50));
    expect(calls).toEqual([]);
  });
});
