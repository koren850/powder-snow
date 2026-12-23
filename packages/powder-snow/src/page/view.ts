/** Where the canvas goes: the visible part of the content plus a margin, never past the content. */
import { clamp } from '../math';
import type { Rect } from '../model';

export const VIEW_MARGIN = 200; // px of snow kept ready beyond each edge, so that fast scrolling shows no gap

export function canvasView(visible: Rect, content: { width: number; height: number }): Rect {
  // The size does not depend on the scroll position, so scrolling never reallocates the canvas.
  const width = Math.min(content.width, visible.width + 2 * VIEW_MARGIN);
  const height = Math.min(content.height, visible.height + 2 * VIEW_MARGIN);
  return {
    x: Math.round(clamp(visible.x - VIEW_MARGIN, 0, content.width - width)),
    y: Math.round(clamp(visible.y - VIEW_MARGIN, 0, content.height - height)),
    width,
    height,
  };
}
