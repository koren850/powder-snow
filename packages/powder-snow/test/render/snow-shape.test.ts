import { describe, expect, it } from 'vitest';
import { boundsOf, snowRuns } from '../../src/render/snow-shape';
import { createField } from '../../src/snow/field';

const WIDTH = 656;
const RADIUS = 20;

function field(depth: (x: number) => number) {
  const made = createField(WIDTH, RADIUS);
  for (let column = 0; column < made.columns; column++) made.depth[column] = depth(made.start + column * 3 + 1.5);
  return made;
}

describe('the outline of lying snow', () => {
  it('is nothing when there is no snow', () => {
    expect(
      snowRuns(
        field(() => 0),
        1,
        'surface',
      ),
    ).toEqual([]);
    expect(boundsOf([])).toBeNull();
  });

  it('follows the rounded corners and hangs a little past both ends', () => {
    const [run] = snowRuns(
      field(() => 12),
      1,
      'surface',
    );
    const first = run![0]!;
    const last = run![run!.length - 1]!;
    expect(first.x).toBeLessThan(0);
    expect(first.x).toBeGreaterThanOrEqual(-6);
    expect(last.x).toBeGreaterThan(WIDTH);
    expect(last.x).toBeLessThanOrEqual(WIDTH + 6);
    // The lower edge follows the corner some way down at the ends, and is on the top of the box in the middle.
    expect(first.bottom).toBeGreaterThan(RADIUS / 3);
    expect(first.bottom).toBeLessThan(RADIUS);
    const middle = run![Math.floor(run!.length / 2)]!;
    expect(Math.abs(middle.bottom - 1)).toBeLessThanOrEqual(2.5);
  });

  it('covers the corners like a cap where it is deep', () => {
    const [run] = snowRuns(
      field(() => 40),
      1,
      'surface',
    );
    expect(run![0]!.bottom).toBeLessThan(RADIUS / 2);
    expect(run!.at(-1)!.bottom).toBeLessThan(RADIUS / 2);
  });

  it.each([20, 32, 50])('lies on a corner of radius %i where it is only a patch or the edge of a heap', (radius) => {
    for (const beside of [0, 12]) {
      const made = createField(WIDTH, radius);
      const from = WIDTH - 1.2 * radius;
      for (let column = 0; column < made.columns; column++) {
        const x = made.start + column * 3 + 1.5;
        made.depth[column] = x > from ? 16 : beside;
      }
      const run = snowRuns(made, 1, 'surface').at(-1)!;
      for (const point of run) {
        // As far as the curve is gentle enough to hold it, no air shows under the snow.
        const out = point.x - (WIDTH - radius);
        if (out <= 0 || out > 0.75 * radius) continue;
        const curve = radius - Math.sqrt(radius ** 2 - out ** 2);
        expect(point.bottom, `radius ${radius}, ${out} px out`).toBeGreaterThan(curve - 4);
      }
    }
  });

  it('has a lower edge that waves a little, and a flat one on the ground', () => {
    const edge = (kind: 'surface' | 'ground') =>
      snowRuns(
        field(() => 20),
        1,
        kind,
      )[0]!
        .filter((point) => point.x > 40 && point.x < 600)
        .map((point) => point.bottom);
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(spread(edge('surface'))).toBeGreaterThan(0.5);
    expect(spread(edge('surface'))).toBeLessThan(6);
    expect(spread(edge('ground'))).toBe(0);
  });

  it('splits where the snow has been wiped away', () => {
    const runs = snowRuns(
      field((x) => (x > 300 && x < 360 ? 0 : 20)),
      1,
      'surface',
    );
    expect(runs).toHaveLength(2);
    expect(runs[0]!.at(-1)!.x).toBeLessThan(302); // it thins out over half a column
    expect(runs[1]![0]!.x).toBeGreaterThan(358);
  });

  it('reaches as high as the deepest snow', () => {
    const bounds = boundsOf(
      snowRuns(
        field(() => 50),
        1,
        'surface',
      ),
    )!;
    expect(bounds.top).toBeCloseTo(-50, 0);
  });
});

describe('the ends of lying snow', () => {
  it('drop the thin drips that trail down a corner', () => {
    const [run] = snowRuns(
      field(() => 4),
      1,
      'surface',
    );
    expect(Math.max(...run!.map((point) => point.bottom))).toBeLessThan(6);
  });

  it('are filled out into a cushion where the pile thins towards them', () => {
    const [run] = snowRuns(
      field((x) => Math.max(0.5, Math.min(30, x / 3))),
      1,
      'surface',
    );
    const at = run![3]!;
    expect(at.bottom - at.top).toBeGreaterThan(5);
  });
});

it('leaves out snow on the outermost column alone, of which nothing shows', () => {
  for (const at of ['first', 'last']) {
    const made = field(() => 0);
    made.depth[at === 'first' ? 0 : made.columns - 1] = 30;
    const runs = snowRuns(made, 1, 'surface');
    expect(runs.every((run) => run.length > 0)).toBe(true);
    const bounds = boundsOf(runs);
    if (bounds) expect(Object.values(bounds).every(Number.isFinite)).toBe(true);
  }
});

it('rounds over to its ends without a ledge where the snow holds together', () => {
  const made = field(() => 40);
  made.hold = 40;
  const run = snowRuns(made, 1, 'surface')[0]!;
  const steps = run.slice(1, 20).map((point, i) => run[i]!.top - point.top);
  // Past the corner, the top rises less and less until it runs into the pile.
  for (let i = 3; i < steps.length; i++) expect(steps[i]!).toBeLessThan(steps[i - 1]! + 0.1);
});
