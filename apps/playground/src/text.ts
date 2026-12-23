/** Shortens text to at most `most` code points, dropping whole characters from the end: an emoji can be several. */
export function fitText(text: string, most: number): string {
  let fitted = '';
  let length = 0;
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    length += [...segment].length;
    if (length > most) break;
    fitted += segment;
  }
  return fitted;
}
