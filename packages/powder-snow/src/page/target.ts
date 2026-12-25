/** Finds the element that the snow is to live in, and says what is wrong with one that cannot show any. */
import { SnowError } from '../errors';

// Elements that never show a child, so a canvas inside one would stay unseen.
const CHILDLESS = 'audio, br, canvas, embed, hr, iframe, img, input, object, select, svg, textarea, video';

/** A canvas can only be seen inside an element that shows its children, on the page. */
function checkTarget(target: HTMLElement): HTMLElement {
  if (target.matches(CHILDLESS)) {
    const name = target.tagName.toLowerCase();
    throw new SnowError('invalid-value', `the target <${name}> cannot show snow; wrap it and use the wrapper instead.`);
  }
  if (!target.isConnected) console.warn('powder-snow: the target is not on the page; add it before createSnow.');
  return target;
}

/** The element the snow lives in, or null for the whole page. */
export function findTarget(target: string | HTMLElement | undefined): HTMLElement | null {
  if (typeof target !== 'string') {
    if (!target || target === document.body || target === document.documentElement) return null;
    return checkTarget(target);
  }
  let found: Element | null;
  try {
    found = document.querySelector(target);
  } catch {
    throw new SnowError('invalid-selector', `"${target}" is not a CSS selector; pass one such as ".card".`);
  }
  if (!found)
    throw new SnowError(
      'target-not-found',
      `nothing matches the target "${target}"; create the snow once that element exists.`,
    );
  if (found === document.body || found === document.documentElement) return null;
  return checkTarget(found as HTMLElement);
}
