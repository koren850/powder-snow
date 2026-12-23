/** The canvas and where it sits on the page (architecture, section 3.2). */
import type { Rect } from '../model';
import { createBackgroundProbe } from './background';
import { canvasView } from './view';

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement | Window; // where to listen
  contentSize(): { width: number; height: number };
  placeCanvas(): Rect; // moves the canvas, returns the view
  toWorld(clientX: number, clientY: number): { x: number; y: number };
  isDark(): boolean; // the background behind the target
  destroy(): void;
}

function createOverlay(zIndex: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-powder-snow', '');
  canvas.style.cssText =
    'position:absolute;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;max-width:none;max-height:none;' +
    `pointer-events:none;z-index:${zIndex}`;
  return canvas;
}

/** The part of the content that is on screen, in content coordinates. */
function visiblePart(target: HTMLElement | null): Rect {
  const screen = document.documentElement;
  if (!target) return { x: window.scrollX, y: window.scrollY, width: screen.clientWidth, height: screen.clientHeight };
  const box = target.getBoundingClientRect();
  const left = box.left + target.clientLeft;
  const top = box.top + target.clientTop;
  const x = Math.max(0, -left);
  const y = Math.max(0, -top);
  return {
    x: x + target.scrollLeft,
    y: y + target.scrollTop,
    width: Math.max(0, Math.min(target.clientWidth, screen.clientWidth - left) - x),
    height: Math.max(0, Math.min(target.clientHeight, screen.clientHeight - top) - y),
  };
}

/** A null target means the whole page. */
export function createStage(target: HTMLElement | null, zIndex: number): Stage {
  const host = target ?? document.body;
  const canvas = createOverlay(zIndex);
  const probe = createBackgroundProbe();
  // The canvas is positioned against its target, so the target must be a positioned element.
  const madeRelative = target !== null && getComputedStyle(target).position === 'static';
  const previousPosition = target?.style.position ?? '';
  if (madeRelative) target.style.position = 'relative';
  host.appendChild(canvas);

  let content = { width: 0, height: 0 };
  let origin = { x: 0, y: 0 }; // what left and top must be to put the canvas on the content's corner
  let placed = '';

  function toWorld(clientX: number, clientY: number): { x: number; y: number } {
    if (!target) return { x: clientX + window.scrollX, y: clientY + window.scrollY };
    const box = target.getBoundingClientRect();
    return {
      x: clientX - box.left - target.clientLeft + target.scrollLeft,
      y: clientY - box.top - target.clientTop + target.scrollTop,
    };
  }

  return {
    canvas,
    root: target ?? window,
    toWorld,
    contentSize() {
      // Shrunk to nothing, the canvas cannot be what makes the content large.
      canvas.style.cssText += ';left:0;top:0;width:0;height:0';
      placed = '';
      const scroller = target ?? document.documentElement;
      content = { width: scroller.scrollWidth, height: scroller.scrollHeight };
      const zero = canvas.getBoundingClientRect();
      const corner = toWorld(zero.left, zero.top);
      origin = { x: -corner.x, y: -corner.y };
      return content;
    },
    placeCanvas() {
      if (!canvas.isConnected) host.appendChild(canvas);
      const view = canvasView(visiblePart(target), content);
      const next = `${view.x + origin.x}/${view.y + origin.y}/${view.width}/${view.height}`;
      if (next !== placed) {
        placed = next;
        canvas.style.left = `${view.x + origin.x}px`;
        canvas.style.top = `${view.y + origin.y}px`;
        canvas.style.width = `${view.width}px`;
        canvas.style.height = `${view.height}px`;
      }
      return view;
    },
    isDark: () => probe(host),
    destroy() {
      canvas.remove();
      if (madeRelative) target.style.position = previousPosition;
    },
  };
}
