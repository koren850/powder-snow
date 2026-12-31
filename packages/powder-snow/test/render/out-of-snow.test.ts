/** What the snow hides where balls lie side by side (architecture, section 6.2). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CELL, type Surface } from '../../src/model';
import { createBall } from '../../src/physics/ball';
import { areaForRadius } from '../../src/geometry';
import { outOfSnow } from '../../src/render/out-of-snow';
import { frontsOf } from '../../src/render/snow-front';
import { createField } from '../../src/snow/field';

let outline: [number, number][] = [];
let shapes: [number, number][][] = [];

beforeEach(() => {
  outline = [];
  shapes = [];
  vi.stubGlobal(
    'Path2D',
    class {
      moveTo = (x: number, y: number) => {
        shapes.push([]);
        this.lineTo(x, y);
      };
      lineTo = (x: number, y: number) => {
        outline.push([x, y]);
        shapes.at(-1)!.push([x, y]);
      };
      rect = (x: number, y: number, width: number, height: number) => {
        shapes.push([
          [x, y],
          [x + width, y],
          [x + width, y + height],
          [x, y + height],
        ]);
      };
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

const GROUND = 900;
const [BIG, SMALL] = [ballAt(250, 40), ballAt(304, 12)];

/** A ball that stands on 2 px of snow. */
function ballAt(x: number, radius: number) {
  return createBall(1, x, GROUND - 2 - radius, areaForRadius(radius), 0, 0, 0.5);
}

/** Thin snow to the left, and a bank from the big ball on that buries the small one beside it, 50 px deep. */
function bankOverSmall(): Surface {
  const field = createField(600, 0, 0);
  for (let column = 0; column < field.columns; column++) {
    const x = (column + 0.5) * CELL;
    const isBank = x > BIG.x + BIG.radius;
    field.depth[column] = isBank ? 50 : 2;
    for (const { x: middle, y, radius } of [BIG, SMALL]) {
      if (Math.abs(x - middle) >= radius) continue;
      const half = Math.sqrt(radius ** 2 - (x - middle) ** 2);
      field.ceiling[column] = GROUND - y - half;
      field.roof[column] = GROUND - y + half;
      if (isBank) field.depth[column] = 50 - 2 * half;
    }
  }
  return { id: 0, x: 0, y: GROUND, width: 600, height: 1000, radius: 0, kind: 'ground', active: true, field };
}

/** Whether the clip lets a point through, by the rule of canvases: it is wound round. */
function isDrawn(x: number, y: number): boolean {
  let winding = 0;
  for (const shape of shapes) {
    shape.forEach(([fromX, fromY], index) => {
      const [toX, toY] = shape[(index + 1) % shape.length]!;
      if (fromY <= y === toY <= y) return;
      if (fromX + ((y - fromY) / (toY - fromY)) * (toX - fromX) > x) winding += toY > fromY ? 1 : -1;
    });
  }
  return winding !== 0;
}

/** World y down to which a ball is drawn in its middle; Infinity if snow hides nothing of it. */
function drawnTo(ball: typeof BIG): number {
  if (!outOfSnow(ball, frontsOf([bankOverSmall()]))) return Infinity;
  const inTheMiddle = outline.filter(([x]) => Math.abs(x - ball.x) <= CELL / 2);
  return Math.min(...inTheMiddle.map(([, y]) => y));
}

it('hides a small ball that lies buried beside a big one', () => {
  expect(drawnTo(SMALL)).toBeLessThan(SMALL.y - SMALL.radius);
});

it('leaves the big one beside it in view', () => {
  expect(drawnTo(BIG)).toBeGreaterThan(BIG.y);
});

it('cuts no steep slit into a ball beside a cliff of snow', () => {
  drawnTo(SMALL);
  const cut = outline.filter(([x]) => Math.abs(x - SMALL.x) < 2.5 * SMALL.radius).slice(2, -2);
  for (let i = 1; i < cut.length; i++) expect(Math.abs(cut[i]![1] - cut[i - 1]![1])).toBeLessThanOrEqual(8.01);
});

it('cuts nothing off a ball beside the end of an element, where there is no snow before it', () => {
  const ball = createBall(1, 306, 500, areaForRadius(14), 0, 0, 0.5);
  const field = createField(300, 40);
  field.depth.fill(4);
  field.ceiling.fill(0, -6);
  const element = { x: 0, y: 470, width: 300, height: 80, radius: 40 };
  const surface: Surface = { ...element, id: 1, kind: 'surface', active: true, field };
  outOfSnow(ball, frontsOf([surface]));
  const beside = outline.filter(([x]) => x > 300 + 6 && x < ball.x + ball.radius);
  const under = outline.filter(([x, y]) => x >= ball.x + ball.radius && y > ball.y);
  expect(beside.every(([, y]) => y > ball.y + ball.radius)).toBe(true);
  expect(under.every(([, y]) => y > ball.y + ball.radius)).toBe(true);
});

it('cuts no bite out of a ball below the lip of snow on the end of an element', () => {
  const ball = createBall(1, 324, 500, areaForRadius(28), 0, 0, 0.5);
  const field = createField(300, 20);
  field.depth.fill(20);
  field.ceiling.fill(0, -8);
  const element = { x: 0, y: 490, width: 300, height: 80, radius: 20 };
  const surface: Surface = { ...element, id: 1, kind: 'surface', active: true, field };
  expect(outOfSnow(ball, frontsOf([surface]))).not.toBeNull();
  // Below the lip, beside the element, nothing is in front of the ball.
  expect(isDrawn(303, 520)).toBe(true);
  expect(isDrawn(324, 520)).toBe(true);
});
