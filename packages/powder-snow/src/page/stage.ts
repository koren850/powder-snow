/** The canvas and where it sits on the page (architecture, section 3.2). */
import type { Rect } from '../model';
import { createBackgroundProbe } from './background';
import { canvasView } from './view';

type Size = { width: number; height: number };

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement | Window; // where to listen
  contentSize(): Size;
  placeCanvas(): Rect; // moves the canvas, returns the view
  top(): number; // of what is on screen, which the view reaches out past
  toWorld(clientX: number, clientY: number): { x: number; y: number };
  isDark(): boolean; // the background behind the target
  /** Screen px per CSS px inside the target: not 1 when it, or the page, is zoomed or scaled. */
  scale(): number;
  follow(): void; // reads the scale and the canvas's place again; cheap enough for every frame
  destroy(): void;
}

const PROBE = 100; // px; the canvas's width while it only measures
const SHIFT = 0.5; // px the canvas may be off its place; less comes from rounding
const ROUNDING = 0.04; // px a browser may round a width by, which is no change of scale

// Important, so that page rules for every `canvas` or `*` can neither paint, shift, stretch nor animate the overlay.
const OVERLAY_STYLE = [
  'position:absolute;margin:0;padding:0;border:0;border-radius:0;outline:0;box-shadow:none;background:none',
  'min-width:0;min-height:0;max-width:none;max-height:none;opacity:1;filter:none;mix-blend-mode:normal',
  'translate:none;rotate:none;scale:none;transition:none;animation:none;pointer-events:none',
]
  .join(';')
  .split(';')
  .map((declaration) => `${declaration}!important`)
  .join(';');

/**
 * Moves and sizes the canvas, as firmly as the rest of its style. Moved with `left` and `top`, it would count as a shift
 * of the page's layout in every scrolled frame, and spoil the page's CLS score. They only take what is less than a pixel
 * of the screen, which has `dots` of them per px: the browser rounds that off, where a transform would blur the snow.
 */
function placeAt(canvas: HTMLCanvasElement, { x, y, width, height }: Rect, dots = 1): void {
  const [right, down] = [Math.round(x * dots) / dots, Math.round(y * dots) / dots];
  for (const [name, value] of Object.entries({ left: x - right, top: y - down, width, height })) {
    canvas.style.setProperty(name, `${value}px`, 'important');
  }
  canvas.style.setProperty('transform', `translate(${right}px,${down}px)`, 'important');
}

function createOverlay(zIndex: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-powder-snow', '');
  canvas.style.cssText = `${OVERLAY_STYLE};z-index:${Math.round(zIndex)}!important`; // CSS takes whole numbers only
  placeAt(canvas, { x: 0, y: 0, width: 0, height: 0 });
  return canvas;
}

/** How far the content reaches to the left of where scrolling starts, as on a Hebrew or Arabic page. In its own px. */
function reachLeft(scroller: Element, host: Element): number {
  const { direction, writingMode } = getComputedStyle(host);
  const isLeftward = writingMode.startsWith('horizontal') ? direction === 'rtl' : writingMode.endsWith('rl');
  return isLeftward ? scroller.scrollWidth - scroller.clientWidth : 0;
}

/**
 * A browser rounds the size of an element that ends in the middle of a px, and so left a bare line under the ground.
 * Only where what reaches past the element is cut off, as the canvas must never make a page scroll.
 */
function toLastPixel(target: HTMLElement, { width, height }: Size, scale: number): Size {
  const box = target.getBoundingClientRect();
  const { overflowX, overflowY } = getComputedStyle(target);
  const reach = (overflow: string, size: number, exact: number) =>
    /hidden|clip/.test(overflow) && exact > size + 0.01 && exact < size + 1 ? size + 1 : size;
  return {
    width: reach(overflowX, width, box.width / scale - target.offsetWidth + target.clientWidth),
    height: reach(overflowY, height, box.height / scale - target.offsetHeight + target.clientHeight),
  };
}

/** The part of the content that is on screen, in content coordinates. */
function visiblePart(target: HTMLElement | null, scale: number, leftward: number): Rect {
  // Without a doctype the root element is as tall as the document, and the scrolling element is the window's size.
  const screen = document.scrollingElement ?? document.documentElement;
  const width = screen.clientWidth / scale;
  const height = screen.clientHeight / scale;
  if (!target) return { x: (window.scrollX + leftward) / scale, y: window.scrollY / scale, width, height };
  const box = target.getBoundingClientRect();
  const left = box.left / scale + target.clientLeft;
  const top = box.top / scale + target.clientTop;
  const x = Math.max(0, -left);
  const y = Math.max(0, -top);
  return {
    x: x + target.scrollLeft + leftward,
    y: y + target.scrollTop,
    width: Math.max(0, Math.min(target.clientWidth, width - left) - x),
    height: Math.max(0, Math.min(target.clientHeight, height - top) - y),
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
  // Below 0 the canvas would go behind the target's own background too, unless the target is a layer of its own.
  const madeLayer = target !== null && zIndex < 0 && getComputedStyle(target).isolation === 'auto';
  const previousIsolation = target?.style.isolation ?? '';
  const hadStyle = target?.hasAttribute('style') ?? false;
  if (madeRelative) target.style.position = 'relative';
  if (madeLayer) target.style.isolation = 'isolate';
  host.appendChild(canvas);

  // On paper, the snow of the part on screen would lie across the text of a page.
  const hide = () => canvas.style.setProperty('display', 'none', 'important');
  const show = () => canvas.style.removeProperty('display');
  window.addEventListener('beforeprint', hide);
  window.addEventListener('afterprint', show);

  let content = { width: 0, height: 0 };
  let origin = { x: 0, y: 0 }; // where the canvas must be moved to put the canvas on the content's corner
  let placed = '';
  let shown = { x: 0, y: 0 }; // the corner of the content that the canvas was put on
  let leftward = 0;
  let top = 0;
  let width = 0; // of the canvas, in CSS px
  let scale = 1;

  /** The canvas shows how large a CSS px is on screen here. A target with no size at all tells nothing. */
  function measureScale(): DOMRect {
    const box = canvas.getBoundingClientRect();
    if (box.width > 0 && Math.abs(box.width - width * scale) > ROUNDING) scale = box.width / width;
    return box;
  }

  /** Also puts right where the canvas goes when it was taken along: by a body that scrolls, or slides for a menu. */
  function follow(): void {
    const box = measureScale();
    if (box.width === 0) return;
    const corner = toWorld(box.left, box.top);
    if (Math.hypot(corner.x - shown.x, corner.y - shown.y) < SHIFT) return;
    origin = { x: origin.x + shown.x - corner.x, y: origin.y + shown.y - corner.y };
  }

  function toWorld(clientX: number, clientY: number): { x: number; y: number } {
    if (!target) return { x: (clientX + window.scrollX + leftward) / scale, y: (clientY + window.scrollY) / scale };
    const box = target.getBoundingClientRect();
    return {
      x: (clientX - box.left) / scale - target.clientLeft + target.scrollLeft + leftward,
      y: (clientY - box.top) / scale - target.clientTop + target.scrollTop,
    };
  }

  return {
    canvas,
    root: target ?? window,
    toWorld,
    contentSize() {
      // Shrunk to nothing, the canvas cannot be what makes the content large.
      placeAt(canvas, { x: 0, y: 0, width: 0, height: 0 });
      placed = '';
      const scroller = target ?? document.documentElement;
      const { scrollWidth, scrollHeight } = scroller;
      width = PROBE;
      placeAt(canvas, { x: 0, y: 0, width, height: PROBE });
      const zero = measureScale();
      // A target measures itself in its own px; the page is measured in screen px.
      const unit = target ? 1 : scale;
      content = { width: scrollWidth / unit, height: scrollHeight / unit };
      if (target) content = toLastPixel(target, content, scale);
      leftward = reachLeft(target ?? document.scrollingElement ?? scroller, host);
      const corner = toWorld(zero.left, zero.top);
      origin = { x: -corner.x, y: -corner.y };
      return content;
    },
    placeCanvas() {
      if (!canvas.isConnected) host.appendChild(canvas);
      const visible = visiblePart(target, scale, leftward);
      top = visible.y;
      const view = canvasView(visible, content);
      const next = `${view.x + origin.x}/${view.y + origin.y}/${view.width}/${view.height}`;
      if (next !== placed) {
        placed = next;
        width = view.width;
        shown = view;
        const place = { x: view.x + origin.x, y: view.y + origin.y, width, height: view.height };
        placeAt(canvas, place, (window.devicePixelRatio || 1) * scale);
      }
      return view;
    },
    top: () => top,
    isDark: () => probe(host),
    scale: () => scale,
    follow,
    destroy() {
      canvas.remove();
      window.removeEventListener('beforeprint', hide);
      window.removeEventListener('afterprint', show);
      if (madeRelative) target.style.position = previousPosition;
      if (madeLayer) target.style.isolation = previousIsolation;
      if ((madeRelative || madeLayer) && !hadStyle && !target.getAttribute('style')) target.removeAttribute('style');
    },
  };
}
