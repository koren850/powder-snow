/** Looks up the elements that take part (architecture, section 2.4). */
import { SnowError } from '../errors';

/**
 * A CSS selector, an element, or a list of both, such as what `querySelectorAll` returns. A selector takes every element
 * it matches, now or later; an element is used as given.
 */
export type ElementList = string | Element | Iterable<string | Element>;

export type ElementKind = 'surface' | 'solid';

export function asList(list: ElementList): ReadonlyArray<string | Element> {
  // A form is an element that can be looped over: its fields.
  return typeof list === 'string' || list instanceof Element ? [list] : [...list];
}

/** Throws for a selector the browser cannot read, even when nothing on the page would match it anyway. */
export function checkSelector(selector: string): void {
  try {
    document.createDocumentFragment().querySelector(selector);
  } catch {
    throw new SnowError('invalid-selector', `"${selector}" is not a CSS selector; pass one such as ".card".`);
  }
}

/**
 * Every participating element and what it is. An element in both lists is a surface. The target and its ancestors are
 * left out, because a ball cannot bounce off the box it lives in.
 */
export function findElements(
  target: HTMLElement | null,
  surfaces: ElementList,
  solids: ElementList,
): Map<Element, ElementKind> {
  const scope = target ?? document;
  const found = new Map<Element, ElementKind>();
  const add = (list: ElementList, kind: ElementKind) => {
    for (const item of asList(list)) {
      const elements = typeof item === 'string' ? scope.querySelectorAll(item) : [item];
      for (const element of elements) {
        const holdsTarget = element.contains(target ?? document.body);
        if (element.isConnected && !holdsTarget && !element.hasAttribute('data-powder-snow')) found.set(element, kind);
      }
    }
  };
  add(solids, 'solid');
  add(surfaces, 'surface');
  return found;
}
