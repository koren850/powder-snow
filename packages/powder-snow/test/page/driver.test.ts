import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDriver, type Driven } from '../../src/page/driver';

// Just enough of a browser: animation frames that are run by hand, and a tab that can be hidden.
let frames: Array<((time: number) => void) | null>;
let page: EventTarget & { hidden: boolean; documentElement: unknown; body: unknown };
let time: number;

function nextFrame(): void {
  time += 1000 / 60;
  for (const run of frames.splice(0)) run?.(time);
}

function setHidden(hidden: boolean): void {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  time = 0;
  page = Object.assign(new EventTarget(), { hidden: false, documentElement: {}, body: {} });
  vi.stubGlobal('document', page);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { matchMedia: () => Object.assign(new EventTarget(), { matches: false }) }),
  );
  vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => (frames[id - 1] = null));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(moving: { value: boolean }) {
  const driven = {
    frame: vi.fn<Driven['frame']>(() => moving.value),
    idle: vi.fn(),
    missed: vi.fn(),
    resized: vi.fn(),
    reducedMotion: vi.fn(),
  };
  const driver = createDriver(page.documentElement as HTMLElement, driven);
  driver.wake();
  return { driven, driver };
}

describe('when frames happen', () => {
  it('reports the motion preference while it is still being created', () => {
    const { driven } = setup({ value: true });
    expect(driven.reducedMotion).toHaveBeenCalledWith(false);
  });

  it('runs every frame while something moves, and stops when all is still', () => {
    const moving = { value: true };
    const { driven } = setup(moving);
    for (let step = 0; step < 5; step++) nextFrame();
    expect(driven.frame).toHaveBeenCalledTimes(5);
    moving.value = false;
    for (let step = 0; step < 5; step++) nextFrame();
    expect(driven.frame).toHaveBeenCalledTimes(6);
  });

  it('wakes once a second while still, so that snow keeps growing', () => {
    const { driven } = setup({ value: false });
    nextFrame();
    vi.advanceTimersByTime(3000);
    nextFrame();
    expect(driven.idle).toHaveBeenCalledWith(1);
    expect(driven.idle.mock.calls.length).toBeGreaterThan(0);
  });

  it('stops in a hidden tab and makes up the time on return', () => {
    const { driven } = setup({ value: true });
    nextFrame();
    setHidden(true);
    driven.frame.mockClear();
    nextFrame();
    vi.advanceTimersByTime(120_000);
    expect(driven.frame).not.toHaveBeenCalled();
    expect(driven.idle).not.toHaveBeenCalled();
    setHidden(false);
    expect(driven.missed.mock.calls[0]![0]).toBeCloseTo(120, 0);
    nextFrame();
    expect(driven.frame).toHaveBeenCalled();
  });

  it('makes up the time out of sight only from the moment it was resumed there', () => {
    const { driven, driver } = setup({ value: true });
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    driver.pause();
    setHidden(true);
    now.mockReturnValue(100_000);
    driver.resume();
    now.mockReturnValue(160_000);
    setHidden(false);
    now.mockRestore();
    expect(driven.missed.mock.calls).toEqual([[60]]);
  });

  it('draws a change while paused without letting time pass', () => {
    const { driven, driver } = setup({ value: false });
    driver.pause();
    driven.frame.mockClear();
    nextFrame();
    expect(driven.frame).not.toHaveBeenCalled();
    // A page that changes many times between two frames costs no more than one drawing.
    for (let change = 0; change < 5; change++) driver.wake();
    nextFrame();
    expect(driven.frame.mock.calls).toEqual([[0]]);
  });

  it('looks at the page once a second while paused, as snow must stay on what moved', () => {
    const { driven, driver } = setup({ value: false });
    driver.pause();
    driven.frame.mockClear();
    vi.advanceTimersByTime(1000);
    nextFrame();
    expect(driven.frame.mock.calls).toEqual([[0]]);
    expect(driven.idle).not.toHaveBeenCalled();
  });

  it('goes on drawing while paused as long as something on the page moves', () => {
    const moving = { value: true };
    const { driven, driver } = setup(moving);
    driver.pause();
    driven.frame.mockClear();
    driver.wake();
    for (let step = 0; step < 3; step++) nextFrame();
    moving.value = false;
    for (let step = 0; step < 3; step++) nextFrame();
    expect(driven.frame.mock.calls).toEqual([[0], [0], [0], [0]]);
  });

  it('draws nothing out of sight, and what changed there on return, paused or not', () => {
    const { driven, driver } = setup({ value: true });
    driver.pause();
    setHidden(true);
    driven.frame.mockClear();
    driver.wake();
    nextFrame();
    expect(driven.frame).not.toHaveBeenCalled();
    setHidden(false);
    nextFrame();
    expect(driven.frame).toHaveBeenCalledWith(0);
  });

  it('does nothing after destroy', () => {
    const { driven, driver } = setup({ value: true });
    driver.destroy();
    driven.frame.mockClear();
    driver.wake();
    nextFrame();
    vi.advanceTimersByTime(5000);
    expect(driven.frame).not.toHaveBeenCalled();
    expect(driven.idle).not.toHaveBeenCalled();
  });
});
