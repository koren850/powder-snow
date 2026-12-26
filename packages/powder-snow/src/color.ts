/** Reads the red, green, blue and opacity (0 to 255 each) of any CSS colour, with the help of the browser. */

/** The browser writes most colours out as `#rrggbb` or `rgba(…)`. Null for the others, such as `oklch(…)`. */
export function channelsIn(written: string): number[] | null {
  if (written.startsWith('#')) return [1, 3, 5, 7].map((at) => parseInt(written.slice(at, at + 2) || 'ff', 16));
  if (!written.startsWith('rgba(')) return null;
  const [red = 0, green = 0, blue = 0, opacity = 0] = written.slice(5).split(',').map(parseFloat);
  return [red, green, blue, opacity * 255];
}

export function createColorReader(): (color: string) => ArrayLike<number> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return (color) => {
    context.fillStyle = color;
    // Painted and looked at only when it must be: a browser that guards against tracking gives back random pixels.
    const channels = channelsIn(String(context.fillStyle));
    if (channels) return channels;
    context.clearRect(0, 0, 1, 1);
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data;
  };
}
