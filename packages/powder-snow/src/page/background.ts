/** Tells whether the page behind the snow is dark. */
import { parentOf } from './ancestors';

const SEE_THROUGH = 0.5; // a background more transparent than this does not decide the colour

/** Whether a colour (0 to 255 per channel) reads as dark. */
export function isDarkColor(red: number, green: number, blue: number): boolean {
  // Perceived brightness (ITU-R BT.601 weights).
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}

/** Lets the canvas read any CSS colour notation for us. */
function createColorReader(): (color: string) => Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return (color) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data;
  };
}

/** Looks at the element and what is behind it, up to the root, for the first solid background colour. */
export function createBackgroundProbe(): (element: Element) => boolean {
  const read = createColorReader();
  return (element) => {
    for (let node: Element | null = element; node; node = parentOf(node)) {
      const [red = 0, green = 0, blue = 0, alpha = 0] = read(getComputedStyle(node).backgroundColor);
      if (alpha >= 255 * SEE_THROUGH) return isDarkColor(red, green, blue);
    }
    // Nothing is painted, so the browser's own page colour shows.
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    return scheme.includes('dark') && (!scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
  };
}
