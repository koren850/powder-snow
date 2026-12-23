/** The one error type the library throws, and the "did you mean" hint used in its messages. */

export type SnowErrorCode =
  | 'target-not-found'
  | 'invalid-selector'
  | 'unknown-option'
  | 'unknown-setting'
  | 'unknown-preset'
  | 'invalid-value'
  | 'no-canvas';

export class SnowError extends Error {
  readonly code: SnowErrorCode;

  constructor(code: SnowErrorCode, message: string) {
    super(`powder-snow: ${message}`);
    this.name = 'SnowError';
    this.code = code;
  }
}

/** The number of single-letter edits that turn one word into the other (Levenshtein distance). */
function editDistance(from: string, to: string): number {
  let previous = Array.from({ length: to.length + 1 }, (_, column) => column);
  for (let row = 1; row <= from.length; row++) {
    const current = [row];
    for (let column = 1; column <= to.length; column++) {
      const replace = previous[column - 1]! + (from[row - 1] === to[column - 1] ? 0 : 1);
      current.push(Math.min(replace, previous[column]! + 1, current[column - 1]! + 1));
    }
    previous = current;
  }
  return previous[to.length]!;
}

/** A sentence to add to an "unknown name" message, naming the closest name that does exist. */
export function didYouMean(input: string, names: readonly string[]): string {
  const distanceTo = (name: string) => editDistance(input.toLowerCase(), name.toLowerCase());
  const [closest] = [...names].sort((a, b) => distanceTo(a) - distanceTo(b));
  return closest === undefined ? '' : `Did you mean "${closest}"?`;
}
