import { describe, expect, it } from 'vitest';
import type { Ball, Bond } from '../../src/model';
import { findSnowmen } from '../../src/render/snowman-layout';
import { Wardrobe } from '../../src/render/worn';

const ball = (id: number, y: number, level: number) =>
  ({ id, x: 100, y, vx: 0, vy: 0, angle: 0, radius: 16, level, held: false }) as Ball;

describe('faces and arms', () => {
  const [bottom, middle, head] = [ball(1, 100, 1), ball(2, 72, 2), ball(3, 48, 3)];
  const faces = (worn: ReturnType<Wardrobe['dress']>) => worn.filter((one) => one.part === 'face');

  it('are never handed from one ball to another at once: one fades as the other comes', () => {
    const wardrobe = new Wardrobe();
    const two = [bottom, middle];
    wardrobe.dress(findSnowmen(two), two, [], 0);
    wardrobe.dress(findSnowmen(two), two, [], 1);
    const three = [bottom, middle, head];
    const after = faces(wardrobe.dress(findSnowmen(three), three, [], 1.05));
    expect(after.map((one) => one.ball.id).sort()).toEqual([2, 3]);
    expect(after.find((one) => one.ball === middle)!.opacity).toBeGreaterThan(0.5);
    expect(faces(wardrobe.dress(findSnowmen(three), three, [], 2)).map((one) => one.ball.id)).toEqual([3]);
  });

  it('move up to a third ball that freezes onto two', () => {
    const wardrobe = new Wardrobe();
    const joint = (a: Ball, b: Ball) => ({ a, b }) as Bond;
    const [two, three] = [
      [bottom, middle],
      [bottom, middle, head],
    ];
    const bonds = [joint(middle, bottom)];
    for (const time of [0, 1]) wardrobe.dress(findSnowmen(two, bonds), two, bonds, time);
    bonds.push(joint(head, middle));
    let worn: ReturnType<Wardrobe['dress']> = [];
    for (const time of [1.1, 1.4, 1.7, 2]) worn = wardrobe.dress(findSnowmen(three, bonds), three, bonds, time);
    expect(worn.map((one) => `${one.part} ${one.ball.id}`).sort()).toEqual(['arms 2', 'face 3']);
  });

  it('stay on a head that has come off, turning with it, until they fade', () => {
    const wardrobe = new Wardrobe();
    const stack = [bottom, middle];
    wardrobe.dress(findSnowmen(stack), stack, [], 0);
    const apart = [bottom, { ...middle, x: 200, y: 100, level: 1 }];
    Object.assign(middle, apart[1]);
    const [face] = faces(wardrobe.dress(findSnowmen([bottom, middle]), [bottom, middle], [], 0.5));
    expect(face!.ball).toBe(middle);
    expect(faces(wardrobe.dress([], [bottom, middle], [], 3))).toHaveLength(0);
    expect(wardrobe.changing).toBe(true);
    wardrobe.dress([], [bottom, middle], [], 4);
    expect(wardrobe.changing).toBe(false);
  });

  it('are there at once on a snowman that is set up while the snow stands still', () => {
    const stack = [ball(1, 100, 1), { ...ball(2, 72, 2), calmFor: 0 }];
    const bonds = [{ a: stack[1], b: stack[0], age: 1 }] as Bond[];
    const [face] = faces(new Wardrobe().dress(findSnowmen(stack, bonds), stack, bonds, 0));
    expect(face!.opacity).toBe(1);
  });

  it('are not put on a ball that is tumbling', () => {
    const wardrobe = new Wardrobe();
    const flying = [ball(4, 100, 1), { ...ball(5, 72, 2), vx: 100 }];
    expect(faces(wardrobe.dress(findSnowmen(flying, [] as Bond[]), flying, [], 0))).toHaveLength(0);
  });
});

describe('a snowman that comes apart', () => {
  it('keeps the scarf on the head', () => {
    const three = [ball(1, 100, 1), ball(2, 72, 2), ball(3, 48, 3)];
    const [, middle, head] = three as [Ball, Ball, Ball];
    const wardrobe = new Wardrobe();
    const scarfOn = (time: number, balls: Ball[]) =>
      wardrobe.dress(findSnowmen(balls), balls, [], time).find((one) => one.ball === head && one.part === 'face')!
        .scarf;
    const before = scarfOn(0, three);
    expect(before).toBeTruthy();
    Object.assign(middle, { level: 1 });
    Object.assign(head, { level: 2 });
    expect(scarfOn(0.1, [middle, head])).toBe(before);
  });

  it('puts no face or arms on a ball at rest because another rolls off it', () => {
    const under = ball(6, 100, 1);
    const rolling = { ...ball(7, 72, 2), vx: 100 };
    const wardrobe = new Wardrobe();
    expect(wardrobe.dress(findSnowmen([under, rolling]), [under, rolling], [], 0)).toHaveLength(0);
  });
});
