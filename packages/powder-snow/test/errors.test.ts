import { expect, it } from 'vitest';
import { SnowError, didYouMean } from '../src/errors';

it('carries a code and says who is speaking', () => {
  const error = new SnowError('no-canvas', 'no drawing context.');
  expect(error).toBeInstanceOf(Error);
  expect(error.code).toBe('no-canvas');
  expect(error.message).toBe('powder-snow: no drawing context.');
});

it('names the closest of the known names, ignoring case', () => {
  const names = ['surfaces', 'solids', 'seed'];
  expect(didYouMean('surface', names)).toBe('Did you mean "surfaces"?');
  expect(didYouMean('SOLID', names)).toBe('Did you mean "solids"?');
  expect(didYouMean('x', [])).toBe('');
});
