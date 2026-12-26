/** Keeps up with the page: its size, its colour, the elements on it and the part of it that is on screen. */
import type { Rect } from '../model';
import type { ElementWatcher } from './elements';
import type { Stage } from './stage';

const SLOW_CHECK = 500; // ms between checks of the content size and the page colour, which force a layout

export function createPageFollower(
  stage: Stage,
  watcher: ElementWatcher,
  onResize: (width: number, height: number) => void,
  onColor: (dark: boolean) => void,
): {
  update(now: number): Rect; // `now` in ms; moves the canvas and returns the view
  recheck(): void; // check size and colour at the next update
} {
  let size = { width: -1, height: -1 };
  let dark: boolean | null = null;
  let checkedAt = -Infinity;

  return {
    update(now) {
      if (now - checkedAt >= SLOW_CHECK) {
        checkedAt = now;
        const next = stage.contentSize();
        if (next.width !== size.width || next.height !== size.height) {
          size = next;
          onResize(size.width, size.height);
        }
        const nowDark = stage.isDark();
        if (nowDark !== dark) onColor((dark = nowDark));
      } else {
        stage.follow(); // a dialog that grows open, or a body that scrolls, changes something in every frame
      }
      watcher.measure(now);
      return stage.placeCanvas();
    },
    recheck() {
      checkedAt = -Infinity;
    },
  };
}
