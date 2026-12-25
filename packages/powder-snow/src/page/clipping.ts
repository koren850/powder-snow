/** What cuts an element off when it scrolls away (architecture, section 2.4). */
import { parentOf } from './ancestors';

const SLACK = 8; // px a top edge may stick out of a clipping box, as a card that lifts on hover does

// An element with one of these holds even the fixed elements inside it; all browsers agree.
const HOLDING = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'perspective',
  'filter',
  'backdrop-filter',
  'offset-path',
  'transform-style',
  'contain',
  'content-visibility',
];
const NOT_HOLDING = /^(none|flat|visible|(inline-)?size|style|\s)*$/; // empty where the browser lacks the property

function holdsFixed(style: CSSStyleDeclaration): boolean {
  // Announced with will-change, a property counts as set.
  return HOLDING.some((name) => style.willChange.includes(name) || !NOT_HOLDING.test(style.getPropertyValue(name)));
}

/** Whether a box that is placed as `position` says moves, and is cut off, with this ancestor. */
function holds(style: CSSStyleDeclaration, position: string): boolean {
  if (style.display === 'contents') return false; // it has no box
  if (position === 'fixed') return holdsFixed(style);
  return position !== 'absolute' || style.position !== 'static' || holdsFixed(style);
}

/** The boxes inside the target that hide what leaves them. An ancestor that does not hold the element cannot. */
export function clippersOf(element: Element, target: Element): Element[] {
  const clippers: Element[] = [];
  let { position } = getComputedStyle(element);
  for (let node = parentOf(element); node && node !== target; node = parentOf(node)) {
    const style = getComputedStyle(node);
    if (!holds(style, position)) continue;
    if (style.display !== 'inline' && (style.overflowX !== 'visible' || style.overflowY !== 'visible'))
      clippers.push(node);
    position = style.position;
  }
  return clippers;
}

/** Whether the top edge, where the snow lies, can be seen inside the box that clips it. */
export function topShows(box: DOMRect, clipper: Element): boolean {
  const clip = clipper.getBoundingClientRect();
  const within = box.top >= clip.top - SLACK && box.top < clip.bottom;
  return within && box.right > clip.left && box.left < clip.right;
}
