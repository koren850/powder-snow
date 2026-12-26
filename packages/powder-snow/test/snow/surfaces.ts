/** Surfaces and measurements for the lying snow tests. */
import { heightOf } from '../../src/geometry';
import { CELL, type Ledger, type Settings, type Spill, type Surface, type SurfaceKind } from '../../src/model';
import { resolveSettings } from '../../src/settings/resolve';
import { setCapacity } from '../../src/snow/capacity';
import { columnAt, createField, ownHeights, totalArea } from '../../src/snow/field';

export const SEED = 1;

export function settings(changes?: Partial<Settings>): Settings {
  return resolveSettings('claude-style', changes);
}

/** The measured message box, 656 px wide with corners of radius 20. */
export function box(changes?: Partial<Surface>): Surface {
  const rect = { x: 320, y: 400, width: 656, height: 100, radius: 20, ...changes };
  return { id: 1, kind: 'surface', active: true, ...rect, field: createField(rect.width, rect.radius), ...changes };
}

export function ground(kind: SurfaceKind = 'ground'): Surface {
  return { id: 0, x: 0, y: 900, width: 1300, height: 0, radius: 0, kind, active: true, field: createField(1300, 0) };
}

export function withCapacity(surface: Surface, changes?: Partial<Settings>, others: Surface[] = []): Surface {
  setCapacity(surface, others, { width: 1300, height: 900 }, SEED, settings(changes));
  return surface;
}

/** How high the snow stands at `x`, px. */
export function depthAt(surface: Surface, x: number): number {
  return heightOf(surface.field!, columnAt(surface, x));
}

/** The same depth everywhere over the element itself, none on the lips. */
export function cover(surface: Surface, depth: number): void {
  const field = surface.field!;
  for (let column = 0; column < field.columns; column++) {
    const x = field.start + (column + 0.5) * CELL;
    field.depth[column] = x > 0 && x < surface.width ? depth : 0;
  }
  field.awake = true;
}

/** A spill that only remembers, so that tests can count what left. */
export function collector(): { spill: Spill; drops: { x: number; area: number; vx: number }[]; total(): number } {
  const drops: { x: number; area: number; vx: number }[] = [];
  return {
    drops,
    spill: (x, _y, area, vx) => drops.push({ x, area, vx }),
    total: () => drops.reduce((sum, drop) => sum + drop.area, 0),
  };
}

export function area(surface: Surface): number {
  return totalArea(surface.field!);
}

/** The largest step between neighbouring columns, px. */
export function steepestStep(surface: Surface): number {
  const depth = ownHeights(surface.field!);
  let steepest = 0;
  for (let column = 1; column < depth.length; column++) {
    steepest = Math.max(steepest, Math.abs(depth[column]! - depth[column - 1]!));
  }
  return steepest;
}

/** How far the sharpest crest stands above the columns 6 px to either side, px. */
export function sharpestCrest(surface: Surface): number {
  const depth = ownHeights(surface.field!);
  let sharpest = 0;
  for (let column = 2; column < depth.length - 2; column++) {
    const here = depth[column]!;
    if (here < depth[column - 1]! || here < depth[column + 1]!) continue;
    sharpest = Math.max(sharpest, here - depth[column - 2]!, here - depth[column + 2]!);
  }
  return sharpest;
}

export function ledger(): Ledger {
  return { created: 0, lost: 0 };
}
