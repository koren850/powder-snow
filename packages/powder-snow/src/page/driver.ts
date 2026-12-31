/**
 * Decides when frames happen: every animation frame while something moves, once a second while all is still or paused, and never
 * while the snow cannot be seen (architecture, section 7).
 */
import { createLoop } from './loop';
import { watchReducedMotion, watchVisibility } from './visibility';

const IDLE_TICK = 1; // seconds between wake-ups while nothing moves, so that snow still grows
const MAX_MISSED = 3600; // seconds of growth made up after being hidden

export interface Driven {
  frame(seconds: number): boolean; // simulate that long and draw; true while more frames are needed, paused or not
  idle(seconds: number): void; // simulate without drawing, while asleep
  missed(seconds: number): void; // time that passed while hidden
  resized(): void; // sizes must be read again
  reducedMotion(reduced: boolean): void;
}

export interface Driver {
  wake(): void; // something changed: draw again
  pause(): void;
  resume(): void;
  destroy(): void;
  readonly paused: boolean;
}

/** `element` is what has to be on screen. Nothing is drawn before the first `wake`. */
export function createDriver(element: HTMLElement, driven: Driven): Driver {
  let paused = false; // by the user
  let visible = true;
  let sleeping = false;
  let destroyed = false;
  let hiddenSince: number | null = null;
  let still = 0; // the animation frame asked for while paused, 0 for none

  const loop = createLoop((seconds) => {
    const moving = driven.frame(seconds);
    sleeping = !moving;
    return moving;
  });

  function drawStill(): void {
    still = 0;
    if (paused && visible && !destroyed && driven.frame(0)) wake();
  }

  /** While paused a change is still shown: frames in which no time passes. Out of sight it waits for the return. */
  function wake(): void {
    if (destroyed) return;
    sleeping = false;
    if (!visible) return;
    if (paused) still ||= requestAnimationFrame(drawStill);
    else loop.wake();
  }

  const stopVisibility = watchVisibility(element, (nowVisible) => {
    visible = nowVisible;
    if (!visible) {
      hiddenSince = performance.now();
      loop.pause();
      return;
    }
    if (paused) return wake();
    if (hiddenSince !== null) driven.missed(Math.min(MAX_MISSED, (performance.now() - hiddenSince) / 1000));
    hiddenSince = null;
    loop.resume();
  });
  // This also reports at once, before the caller has the driver in hand, so the redraw happens here.
  const stopReducedMotion = watchReducedMotion((reduced) => {
    driven.reducedMotion(reduced);
    wake();
  });
  const idle = setInterval(() => {
    if (!(sleeping || paused) || !visible) return;
    if (!paused) driven.idle(IDLE_TICK);
    wake();
  }, IDLE_TICK * 1000);
  const onResize = () => {
    driven.resized();
    wake();
  };
  const resizes = new ResizeObserver(onResize);
  resizes.observe(element);
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', wake, { capture: true, passive: true });

  return {
    wake,
    pause() {
      paused = true;
      loop.pause();
    },
    resume() {
      paused = false;
      // Time spent paused is not made up, only what passes from now on.
      hiddenSince = visible ? null : performance.now();
      if (visible) loop.resume();
    },
    destroy() {
      destroyed = true;
      loop.destroy();
      stopVisibility();
      stopReducedMotion();
      clearInterval(idle);
      resizes.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', wake, true);
    },
    get paused() {
      return paused;
    },
  };
}
