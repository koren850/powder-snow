import { describe, expect, it } from 'vitest';
import type { Grains, Ledger, Scene, Settings, Surface } from '../../../src/model';
import { createRandom } from '../../../src/math';
import { GRAIN } from '../../../src/model';
import { createGrains, emitGrain, sprayGrains, stepGrains } from '../../../src/physics/air/grains';
import { createField, topAt, totalArea } from '../../../src/snow/field';
import { ball, box, ground, settings, solid, VIEW, windWith } from './scene';

const STEP = 1 / 60;

function fall(grains: Grains, seconds: number, surfaces: Surface[] = [], changes: Partial<Settings> = {}): Ledger {
  const wind = windWith(changes);
  const scene: Scene = { surfaces, width: VIEW.width, height: VIEW.height };
  const ledger: Ledger = { created: 0, lost: 0 };
  for (let step = 0; step < Math.round(seconds / STEP); step++) {
    wind.step(STEP, settings(changes), surfaces, []);
    stepGrains(grains, STEP, wind, scene, settings(changes), ledger);
  }
  return ledger;
}

/** Steps until no crumb is left, at most 1000. */
function stepsToFall(grains: Grains, surfaces: Surface[], changes: Partial<Settings> = {}, width = VIEW.width): number {
  const wind = windWith(changes);
  const ledger: Ledger = { created: 0, lost: 0 };
  let steps = 0;
  for (; grains.count > 0 && steps < 1000; steps++) {
    stepGrains(grains, STEP, wind, { surfaces, width, height: VIEW.height }, settings(changes), ledger);
  }
  return steps;
}

function inTheAir(grains: Grains): number {
  return grains.area.subarray(0, grains.count).reduce((sum, area) => sum + area, 0);
}

function crumbs(count: number, x: number, y: number, vx = 0, vy = 0): Grains {
  const grains = createGrains(600);
  for (let i = 0; i < count; i++) emitGrain(grains, x + i, y, vx, vy, 4);
  return grains;
}

describe('crumbs', () => {
  it('keep all their snow when the store is full', () => {
    const grains = crumbs(700, 100, 100);
    expect(grains.count).toBe(600);
    expect(inTheAir(grains)).toBe(2800);
  });

  it('of one burst are all different, and together carry what burst', () => {
    const random = createRandom(1);
    for (let burst = 1; burst <= 100; burst++) {
      const grains = createGrains(600);
      const spray = { piece: 8, most: 6, lift: 20, slowest: 0.5, fastest: 1 };
      sprayGrains(grains, random, 0, 0, burst, 0, spray);
      const areas = grains.area.subarray(0, grains.count);
      expect(new Set(areas).size).toBe(Math.min(6, Math.ceil(burst / 8)));
      expect(Math.min(...areas)).toBeGreaterThan(0);
      expect(inTheAir(grains)).toBeCloseTo(burst, 4);
    }
  });

  it('land on a box with exactly their area', () => {
    const lying = box();
    const grains = crumbs(50, 500, 250, 30);
    fall(grains, 2, [lying]);
    expect(grains.count).toBe(0);
    expect(totalArea(lying.field!)).toBeCloseTo(200, 6);
  });

  it('that miss the box land on the ground', () => {
    const [lying, floor] = [box(), ground()];
    const grains = crumbs(20, 100, 250);
    const ledger = fall(grains, 3, [floor, lying]);
    expect(grains.count).toBe(0);
    expect(totalArea(floor.field!)).toBeCloseTo(80, 6);
    expect(totalArea(lying.field!)).toBe(0);
    expect(ledger.lost).toBe(0);
  });

  it('are counted as lost when they leave a world without ground', () => {
    const grains = crumbs(20, 100, 250);
    const ledger = fall(grains, 3);
    expect(grains.count).toBe(0);
    expect(ledger.lost).toBe(80);
  });

  it('rest on top of a full snow surface and not inside it', () => {
    const lying = box();
    const grains = crumbs(200, 500, 100);
    fall(grains, 3, [lying]);
    expect(totalArea(lying.field!)).toBeCloseTo(800, 6);
    expect(topAt(lying, 600)).toBeLessThan(400);
  });

  it('are carried by the wind, and fly freely where there is no air', () => {
    const driven = (changes: Partial<Settings>) => {
      const grains = crumbs(1, 100, 100);
      fall(grains, 0.5, [], changes);
      return grains.x[0]!;
    };
    expect(driven({ wind: 200, gustiness: 0 })).toBeGreaterThan(130);
    expect(driven({})).toBe(100);
    expect(driven({ wind: 200, airDrag: 0 })).toBe(100);
  });

  it('fall under gravity, slower on the moon', () => {
    const drop = (gravity: number) => {
      const grains = crumbs(1, 100, 100);
      fall(grains, 0.3, [], { gravity });
      return grains.y[0]! - 100;
    };
    expect(drop(1)).toBeGreaterThan(50);
    expect(drop(0.17)).toBeLessThan(drop(1) / 4);
  });

  it('slide off an element that holds no snow', () => {
    const [shelf, floor] = [solid(400, 500, 100, 20), ground()];
    const grains = crumbs(5, 420, 450);
    fall(grains, 0.4, [floor, shelf]);
    for (let i = 0; i < grains.count; i++) expect(grains.y[i]!).toBeLessThanOrEqual(500);
    fall(grains, 4, [floor, shelf]);
    expect(totalArea(floor.field!)).toBeCloseTo(20, 6);
  });

  it('leave the world where a solid goes on past the side of the page, and do not heap up there', () => {
    const bar = solid(-60, 500, 420, 60);
    const grains = crumbs(20, 40, 450);
    const ledger = fall(grains, 6, [ground(), bar]);
    expect(grains.count).toBe(0);
    expect(ledger.lost).toBeCloseTo(80, 6);
  });

  it('glance off a fast ball each in its own way, not as an arc before it', () => {
    const grains = createGrains(600);
    for (let i = 0; i < 40; i++) emitGrain(grains, 215, 95, 0, 0, 4 + i * 0.37);
    const wind = windWith({});
    const striking = { ...ball(200, 100, 30, 900), previousX: 180 };
    const scene: Scene = { surfaces: [], width: VIEW.width, height: VIEW.height };
    stepGrains(grains, STEP, wind, scene, settings(), { created: 0, lost: 0 }, [striking]);
    const speeds = grains.vx.subarray(0, grains.count);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(200);
  });

  it('come down a wall one by one, not in step as a straight line', () => {
    const grains = createGrains(600);
    for (let i = 0; i < 20; i++) emitGrain(grains, 5, 100, -900, 0, 4 + i * 0.37);
    fall(grains, 0.3);
    const heights = grains.y.subarray(0, grains.count);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(30);
  });

  it('stop at the side of an element and at the walls', () => {
    const block = solid(400, 0, 100, 800);
    const grains = crumbs(1, 380, 100, 900);
    emitGrain(grains, 10, 100, -900, 0, 4);
    fall(grains, 0.2, [block]);
    expect(grains.x[0]!).toBeLessThanOrEqual(400);
    expect(grains.x[1]!).toBeGreaterThanOrEqual(0);
    expect(grains.vx[1]!).toBe(0); // snow does not bounce
  });
});

describe('a crumb never hangs in the air', () => {
  it.each([{ gravity: 3 }, { wind: 300, storm: 1, airDrag: 20, gustiness: 0 }])(
    'against a ball, with %o',
    (changes) => {
      const snowball = ball(400, 300, 14);
      const wind = windWith(changes);
      const scene: Scene = { surfaces: [], width: VIEW.width, height: VIEW.height };
      const grains = createGrains(30);
      for (let turn = -1.4; turn < 1.4; turn += 0.1) {
        emitGrain(grains, 400 + 15 * Math.sin(turn), 300 - 15 * Math.cos(turn), 0, 0, 5);
      }
      for (let step = 0; step < 15 / STEP; step++) {
        stepGrains(grains, STEP, wind, scene, settings(changes), { created: 0, lost: 0 }, [snowball]);
      }
      expect(grains.count).toBe(0);
    },
  );

  it('beside an element whose right side lies between two pixels', () => {
    for (const width of [200, 200.2, 206.479]) {
      const grains = createGrains(1);
      emitGrain(grains, 100.1 + width + 0.5, 150, -60, 0, 5);
      expect(stepsToFall(grains, [solid(100.1, 125, width, 340)])).toBeLessThan(100);
    }
  });

  it('on a row of bare elements, but slides over all of them to the ground', () => {
    const floor = ground();
    const row = [400, 500, 600].map((x) => solid(x, 500, 100, 20));
    const grains = crumbs(200, 450, 450);
    fall(grains, 8, [floor, ...row]);
    expect(grains.count).toBe(0);
    expect(totalArea(floor.field!)).toBeCloseTo(800, 6);
  });

  it('on a bare element beside a taller one, but turns round; and between two of them it is lost', () => {
    const [low, right, left] = [solid(400, 500, 100, 20), solid(500, 300, 100, 220), solid(300, 300, 100, 220)];
    const floor = ground();
    const grains = crumbs(20, 470, 450);
    fall(grains, 8, [floor, low, right]);
    expect(grains.count).toBe(0);
    expect(totalArea(floor.field!)).toBeCloseTo(80, 6);

    const shut = crumbs(20, 470, 450);
    expect(fall(shut, 20, [floor, low, right, left]).lost).toBeCloseTo(80, 6);
  });

  it('at the right side of a page of a fractional width', () => {
    const grains = createGrains(1);
    emitGrain(grains, 940, 300, 60, 0, 5);
    expect(stepsToFall(grains, [solid(732, 324, 227, 460)], {}, 948.62477)).toBeLessThan(100);
  });

  it('over a page that balls have filled from side to side', () => {
    const floor = ground();
    floor.field!.depth.fill(10);
    floor.field!.ceiling.fill(10);
    const grains = crumbs(5, 600, 800);
    expect(fall(grains, 10, [floor]).lost).toBeCloseTo(20, 6);
    expect(grains.count).toBe(0);
  });

  it('at the side of the page that a gale holds it against', () => {
    const shelf: Surface = { ...solid(-15, 500, 100, 20), kind: 'surface', field: createField(100, 0) };
    for (let area = 1; area < 20; area++) {
      const grains = createGrains(1);
      emitGrain(grains, 2, 400, 0, 0, area, GRAIN.fine);
      const gale = { wind: -300, storm: 1, airDrag: 20, gustiness: 0 };
      expect(stepsToFall(grains, [shelf], gale)).toBeLessThan(600);
    }
  });
});

describe('snow in the air', () => {
  it('makes no single piece larger than a clod when the store is full, and none that is a dot', () => {
    const grains = crumbs(600, 100, 100);
    for (let i = 0; i < 200; i++) emitGrain(grains, 300, 100, 0, 0, 90);
    for (let i = 0; i < grains.count; i++) {
      expect(grains.area[i]!).toBeLessThanOrEqual(260);
      if (grains.area[i]! > 20) expect(grains.kind[i]).toBe(GRAIN.fine);
    }
    expect(inTheAir(grains)).toBeCloseTo(600 * 4 + 200 * 90, 6);
  });
});
