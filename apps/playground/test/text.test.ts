import { describe, expect, it } from 'vitest';
import { fitText } from '../src/text';

describe('fitText', () => {
  it('counts code points, as the library does', () => {
    expect(fitText('👨‍👩‍👧‍👦', 8)).toBe('👨‍👩‍👧‍👦');
    expect(fitText('⛄⛄⛄⛄⛄⛄⛄⛄⛄', 8)).toBe('⛄'.repeat(8));
  });

  it('leaves out an emoji that does not fit whole', () => {
    expect(fitText('❄️⛄👨‍👩‍👧‍👦', 8)).toBe('❄️⛄');
  });
});
