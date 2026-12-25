/** How much of a ball the snow round it hides (architecture, section 6.2). */
import { describe, expect, it } from 'vitest';
import { snowInFront } from '../../src/render/snow-front';
import { createField } from '../../src/snow/field';

const [FIRST, LAST] = [100, 115]; // the columns a ball of 24 px stands in
const MIDDLE = 107;
const TOP = 52;

/** Snow of `beside` px to each side of a ball that stands on 4 px, with `over` px lying on it. */
function snowRound(beside: number, over: number, right = beside) {
  const field = createField(600, 0, 0);
  field.depth.fill(beside, 0, FIRST);
  field.depth.fill(right, LAST + 1);
  for (let column = FIRST; column <= LAST; column++) {
    field.ceiling[column] = 4;
    field.roof[column] = TOP;
    field.depth[column] = 4 + over;
  }
  return snowInFront(field, 'ground')!;
}

describe('snow in front of a ball', () => {
  it('is none where no ball stands', () => {
    expect(snowInFront(createField(600, 0, 0), 'ground')).toBeNull();
  });

  it('leaves a ball in shallow snow, or in a hollow that nothing has fallen into, whole', () => {
    expect(snowRound(10, 0)[MIDDLE]).toBe(0);
    expect(snowRound(50, 0)[MIDDLE]).toBe(0);
  });

  it('rises with the snow that lies on the ball, up to the snow beside it', () => {
    const heights = [0, 2, 4, 6].map((over) => snowRound(50, over)[MIDDLE]!);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]!);
    expect(heights[3]).toBeGreaterThan(48);
  });

  it('is no higher than the lower side, until snow lies thick on the ball itself', () => {
    expect(snowRound(60, 1, 20)[MIDDLE]!).toBeLessThan(20);
    expect(snowRound(60, 20, 20)[MIDDLE]!).toBeGreaterThan(TOP);
  });

  it('does not hang down from a ball high above another, with open air between them', () => {
    const field = createField(600, 0, 0);
    field.ceiling.fill(4, FIRST, LAST + 1);
    field.roof.fill(200, FIRST, LAST + 1);
    field.gap.fill(80, FIRST, LAST + 1);
    field.depth.fill(20, FIRST, LAST + 1);
    expect(snowInFront(field, 'ground')![MIDDLE]).toBe(0);
  });

  it('has no steps that would cut the ball along a vertical line', () => {
    const front = snowRound(50, 6);
    for (let column = FIRST; column < LAST; column++) {
      expect(Math.abs(front[column + 1]! - front[column]!)).toBeLessThan(12);
    }
  });
});
