import { describe, expect, it } from 'vitest';
import { ball, settings, solid, VIEW, windWith } from './scene';

const places = Array.from({ length: 200 }, (_, i) => i * 37);

describe('wind', () => {
  it('leaves the air still with no wind and no storm', () => {
    const wind = windWith({});
    for (const x of places) expect(wind.speedAt(x, 100)).toBe(0);
  });

  it('blows at the set speed when it does not gust', () => {
    expect(windWith({ wind: 220, gustiness: 0 }).speedAt(500, 100)).toBe(220);
    expect(windWith({ wind: -220, gustiness: 0 }).speedAt(500, 100)).toBe(-220);
  });

  it('adds 250 px/s in a full storm, in the direction of the wind', () => {
    expect(windWith({ storm: 1, gustiness: 0 }).speedAt(500, 100)).toBe(250);
    expect(windWith({ wind: -40, storm: 1, gustiness: 0 }).speedAt(500, 100)).toBe(-290);
    expect(windWith({ wind: 40, storm: 0.4, gustiness: 0 }).speedAt(500, 100)).toBe(140);
  });

  it('gusts by up to 55 % either way and never turns around', () => {
    const speeds = places.map((x) => windWith({ wind: 100 }).speedAt(x, 100));
    expect(Math.min(...speeds)).toBeGreaterThanOrEqual(45);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(155);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(30);
    const gusty = windWith({ wind: 100, gustiness: 2 });
    for (const x of places) expect(gusty.speedAt(x, 100)).toBeGreaterThanOrEqual(0);
  });

  it('carries each gust across the page at the wind speed', () => {
    const wind = windWith({ wind: 120 });
    const before = places.map((x) => wind.speedAt(x, 100));
    for (let step = 0; step < 120; step++) wind.step(1 / 60, settings({ wind: 120 }), VIEW, [], []);
    places.forEach((x, i) => expect(wind.speedAt(x + 240, 100)).toBeCloseTo(before[i]!, 6));
  });

  it('gives the same gusts for the same seed', () => {
    const speeds = () => places.map((x) => windWith({ wind: 120 }).speedAt(x, 100));
    expect(speeds()).toEqual(speeds());
  });
});

describe('shelter', () => {
  const calm = { wind: 200, gustiness: 0 };
  const wall = solid(400, 300, 100, 100);

  it('is strongest just behind an element and fades with distance', () => {
    const wind = windWith(calm, [wall]);
    expect(wind.speedAt(501, 350)).toBeCloseTo(200 * 0.25, 0);
    expect(wind.speedAt(1000, 350)).toBeCloseTo(200 * (1 - 0.75 * Math.exp(-1)), 5);
    expect(wind.speedAt(2100, 350)).toBe(200);
  });

  it('is on the downwind side only, and level with the element', () => {
    const wind = windWith(calm, [wall]);
    expect(wind.speedAt(380, 350)).toBe(200);
    expect(wind.speedAt(520, 290)).toBe(200);
    expect(wind.speedAt(520, 410)).toBe(200);
    const leftward = windWith({ ...calm, wind: -200 }, [wall]);
    expect(leftward.speedAt(380, 350)).toBeGreaterThan(-100);
    expect(leftward.speedAt(520, 350)).toBe(-200);
  });

  it('does not reach the snow lying on the element itself', () => {
    const rounded = { ...wall, radius: 20 };
    expect(windWith(calm, [rounded]).speedAt(503, 315)).toBe(200);
  });

  it('forms behind a resting ball, but a ball is never in its own', () => {
    const resting = ball(600, 800, 20);
    const wind = windWith(calm, [], [resting]);
    expect(wind.speedAt(600, 800)).toBe(200);
    expect(wind.speedAt(640, 800)).toBeLessThan(100);
    expect(wind.speedAt(640, 750)).toBe(200);
  });

  it('is not left by a flying ball', () => {
    expect(windWith(calm, [], [ball(600, 800, 20, 300)]).speedAt(640, 800)).toBe(200);
  });

  it('never stops more than three quarters, however many obstacles line up', () => {
    const row = [ball(500, 800, 20), ball(541, 800, 20), ball(582, 800, 20)];
    expect(windWith(calm, [], row).speedAt(603, 800)).toBeGreaterThanOrEqual(50);
  });

  it('ignores hidden elements and the ground', () => {
    const surfaces = [
      { ...wall, active: false },
      { ...wall, kind: 'ground' as const },
    ];
    expect(windWith(calm, surfaces).speedAt(520, 350)).toBe(200);
  });
});

describe('puffs from the pointer', () => {
  const stirred = (vx: number, changes = {}) => {
    const wind = windWith(changes);
    wind.stir(500, 500, vx);
    return wind;
  };
  const later = (wind: ReturnType<typeof windWith>, seconds: number) => {
    for (let step = 0; step < Math.round(seconds * 60); step++) wind.step(1 / 60, settings(), VIEW, [], []);
    return wind.speedAt(500, 500);
  };

  it('follows a fast pointer, nearby only', () => {
    const wind = stirred(800);
    expect(wind.speedAt(500, 500)).toBe(300);
    expect(wind.speedAt(530, 500)).toBeGreaterThan(100);
    expect(wind.speedAt(600, 500)).toBe(0);
    expect(stirred(-800).speedAt(500, 500)).toBe(-300);
  });

  it('is not raised by a slow pointer', () => {
    expect(stirred(90).speedAt(500, 500)).toBe(0);
  });

  it('scales with mouseWind', () => {
    expect(stirred(800, { mouseWind: 0 }).speedAt(500, 500)).toBe(0);
    expect(stirred(800, { mouseWind: 2 }).speedAt(500, 500)).toBe(600);
  });

  it('has faded away after 0.4 s', () => {
    expect(later(stirred(800), 0.1)).toBeGreaterThan(100);
    expect(Math.abs(later(stirred(800), 0.4))).toBeLessThan(20);
    expect(later(stirred(800), 1)).toBe(0);
  });

  it('does not pile up into a hurricane when stirred again and again', () => {
    const wind = stirred(800);
    for (let i = 0; i < 100; i++) wind.stir(500 + i, 500, 800);
    expect(wind.speedAt(550, 500)).toBeLessThanOrEqual(300);
  });
});
