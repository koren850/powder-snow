import { describe, expect, it } from 'vitest';
import { areaForRadius, closestOnRounded, radiusForArea, roundedTop } from '../src/geometry';

const BOX = { x: 100, y: 200, width: 300, height: 100 };

describe('ball size', () => {
  it('turns 200 px of 25 px snow into the measured ball of about 45 px across', () => {
    expect(radiusForArea(200 * 25) * 2).toBeCloseTo(46, 0);
  });

  it('converts both ways and never goes under 3 px', () => {
    expect(radiusForArea(areaForRadius(14))).toBeCloseTo(14);
    expect(radiusForArea(0)).toBe(3);
    expect(radiusForArea(-5)).toBe(3);
  });
});

describe('roundedTop', () => {
  it('is flat in the middle and a full radius down at the ends and beyond', () => {
    expect(roundedTop(300, 20, 150)).toBe(0);
    expect(roundedTop(300, 20, 20)).toBe(0);
    expect(roundedTop(300, 20, 0)).toBe(20);
    expect(roundedTop(300, 20, 300)).toBe(20);
    expect(roundedTop(300, 20, -6)).toBe(20);
  });

  it('follows the corner circle', () => {
    expect(roundedTop(300, 20, 8)).toBeCloseTo(4); // the 12, 16, 20 triangle
    expect(roundedTop(300, 20, 292)).toBeCloseTo(4);
  });
});

describe('roundedTop with sizes that do not divide evenly', () => {
  it('never gives NaN past the end of the element', () => {
    for (let width = 200; width <= 700; width += 0.25) {
      for (const radius of [13.3333, 22.4]) {
        expect(roundedTop(width, radius, width + 4)).toBeCloseTo(radius);
      }
    }
  });
});

describe('closestOnRounded', () => {
  it.each([
    ['above', 250, 190, 0, -1, 10],
    ['below', 250, 310, 0, 1, 10],
    ['left', 90, 250, -1, 0, 10],
    ['right', 415, 250, 1, 0, 15],
    ['inside, near the top', 250, 205, 0, -1, -5],
    ['inside, near the right', 396, 250, 1, 0, -4],
    ['dead centre', 250, 250, 0, -1, -50],
  ])('from %s', (_, x, y, normalX, normalY, distance) => {
    const closest = closestOnRounded(BOX, 20, x, y);
    expect(closest.normalX).toBeCloseTo(normalX);
    expect(closest.normalY).toBeCloseTo(normalY);
    expect(closest.distance).toBeCloseTo(distance);
  });

  it('measures from the corner circle outside and inside it', () => {
    // The top-left corner circle is centred on (120, 220).
    expect(closestOnRounded(BOX, 20, 90, 180)).toEqual({ normalX: -0.6, normalY: -0.8, distance: 30 });
    expect(closestOnRounded(BOX, 20, 114, 212)).toEqual({ normalX: -0.6, normalY: -0.8, distance: -10 });
  });

  it('limits the radius to half the shorter side', () => {
    const pill = closestOnRounded(BOX, 999, 100, 200);
    expect(pill.distance).toBeCloseTo(Math.hypot(50, 50) - 50);
  });
});
