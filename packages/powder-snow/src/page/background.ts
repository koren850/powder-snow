/** Tells whether the page behind the snow is dark. */
import { createColorReader } from '../color';
import { parentOf } from './ancestors';

const SEE_THROUGH = 0.5; // a background more transparent than this does not decide the colour

/** Whether a colour (0 to 255 per channel) reads as dark. */
export function isDarkColor(red: number, green: number, blue: number): boolean {
  // Perceived brightness (ITU-R BT.601 weights).
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}

/** Looks at the element and what is behind it, up to the root, for the first solid background colour. */
export function createBackgroundProbe(): (element: Element) => boolean {
  const read = createColorReader();
  return (element) => {
    for (let node: Element | null = element; node; node = parentOf(node)) {
      const { 0: red = 0, 1: green = 0, 2: blue = 0, 3: alpha = 0 } = read(getComputedStyle(node).backgroundColor);
      if (alpha >= 255 * SEE_THROUGH) return isDarkColor(red, green, blue);
    }
    // Nothing is painted, so the browser's own page colour shows.
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    return scheme.includes('dark') && (!scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
  };
}
