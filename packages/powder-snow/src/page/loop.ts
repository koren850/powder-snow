/** The animation frame loop, which stops while there is nothing to do (architecture, section 7). */

const FIRST_FRAME = 1 / 60; // seconds to assume for the first frame after a sleep

/** `frame` returns false to put the loop to sleep. */
export function createLoop(frame: (seconds: number) => boolean): {
  wake(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
} {
  let request = 0; // the pending animation frame, 0 for none
  let last = 0; // ms timestamp of the previous frame, 0 after a sleep
  let paused = false;
  let destroyed = false;

  function schedule(): void {
    if (!request && !paused && !destroyed) request = requestAnimationFrame(tick);
  }

  function tick(time: number): void {
    request = 0;
    const seconds = last ? (time - last) / 1000 : FIRST_FRAME;
    last = time;
    if (frame(seconds)) schedule();
    else if (!request) last = 0;
  }

  function stop(): void {
    if (request) cancelAnimationFrame(request);
    request = 0;
    last = 0;
  }

  return {
    wake: schedule,
    pause() {
      paused = true;
      stop();
    },
    resume() {
      paused = false;
      schedule();
    },
    destroy() {
      destroyed = true;
      stop();
    },
  };
}
