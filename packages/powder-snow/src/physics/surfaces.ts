/** Keeping the world's obstacles in step with what was measured, without losing their snow (architecture, 3.4). */
import { roundedTop } from '../geometry';
import { CELL, type Ledger, type Scene, type Settings, type Spill, type Surface, type SurfaceSpec } from '../model';
import { applyStartDepth, setCapacity } from '../snow/capacity';
import { createField, layoutField } from '../snow/field';
import type { BallSet } from './balls';

const GROUND_ID = 0;
const GROUND_THICKNESS = 1000; // px below the content; thick enough that nothing gets past it
const DROPPED_COLUMNS = 4; // columns that fall together as one crumb when an element goes

export interface SurfaceWorld {
  scene: Scene;
  balls: BallSet;
  settings: Settings;
  ledger: Ledger;
  seed: number;
  spill: Spill;
}

/** Adds, resizes or removes the ground to fit the content. */
export function fitGround(world: SurfaceWorld, width: number, height: number, ground: boolean): void {
  const { scene, balls } = world;
  scene.width = width;
  scene.height = height;
  const old = surfaceById(scene, GROUND_ID);
  balls.wakeAll();

  if (!ground) {
    if (old) removeSurface(world, old);
  } else if (!old) {
    const rect = { x: 0, y: height, width, height: GROUND_THICKNESS, radius: 0 };
    const surface: Surface = { ...rect, id: GROUND_ID, kind: 'ground', active: true, field: createField(width, 0) };
    scene.surfaces.unshift(surface);
    refreshCapacity(world);
    world.ledger.created += applyStartDepth(surface, world.settings);
    return;
  } else {
    balls.carry(GROUND_ID, 0, height - old.y);
    old.y = height;
    if (old.width !== width) layoutField(old.field!, width, 0);
    old.width = width;
  }
  refreshCapacity(world);
}

/** Adds, moves and removes elements, matched by id. */
export function fitSurfaces(world: SurfaceWorld, specs: readonly SurfaceSpec[]): void {
  const { scene } = world;
  const wanted = new Set(specs.map((spec) => spec.id));
  for (const surface of [...scene.surfaces]) {
    if (surface.id !== GROUND_ID && !wanted.has(surface.id)) removeSurface(world, surface);
  }

  const added: Surface[] = [];
  for (const spec of specs) {
    const surface = surfaceById(scene, spec.id);
    if (surface) {
      // Hidden since it was added, so it has never had a size to lay the starting snow on.
      if (spec.active && !surface.active && (surface.width === 0 || surface.height === 0)) added.push(surface);
      moveSurface(world, surface, spec);
    } else {
      const field = spec.kind === 'surface' ? createField(spec.width, spec.radius) : null;
      const fresh: Surface = { ...spec, field };
      scene.surfaces.push(fresh);
      added.push(fresh);
    }
  }
  refreshCapacity(world);
  for (const surface of added) world.ledger.created += applyStartDepth(surface, world.settings);
}

export function surfaceById(scene: Scene, id: number): Surface | undefined {
  return scene.surfaces.find((surface) => surface.id === id);
}

export function refreshCapacity(world: SurfaceWorld): void {
  const { scene, seed, settings } = world;
  for (const surface of scene.surfaces) {
    if (surface.field) setCapacity(surface, scene.surfaces, scene.height, seed, settings);
  }
}

function moveSurface(world: SurfaceWorld, surface: Surface, spec: SurfaceSpec): void {
  // A hidden element keeps its last shape, and its snow, until it returns.
  if (!spec.active) {
    if (surface.active) world.balls.wakeAll();
    surface.active = false;
    return;
  }
  const moved = spec.x !== surface.x || spec.y !== surface.y;
  const resized = spec.width !== surface.width || spec.radius !== surface.radius;
  if (moved) world.balls.carry(surface.id, spec.x - surface.x, spec.y - surface.y);
  if (moved || resized || spec.height !== surface.height || !surface.active) world.balls.wakeAll();

  if (surface.field && spec.kind === 'solid') dropField(world, surface);
  const { x, y, width, height, radius, kind, active } = spec;
  Object.assign(surface, { x, y, width, height, radius, kind, active });
  if (kind === 'surface' && !surface.field) surface.field = createField(width, radius);
  else if (resized && surface.field) layoutField(surface.field, width, radius);
}

function removeSurface(world: SurfaceWorld, surface: Surface): void {
  dropField(world, surface);
  world.scene.surfaces.splice(world.scene.surfaces.indexOf(surface), 1);
  world.balls.wakeAll();
  for (const ball of world.balls.list) {
    if (ball.support === surface.id) ball.support = -1;
  }
}

/** Lets a field's snow fall as crumbs. */
function dropField(world: SurfaceWorld, surface: Surface): void {
  const field = surface.field;
  if (!field) return;
  for (let first = 0; first < field.columns; first += DROPPED_COLUMNS) {
    let area = 0;
    for (let column = first; column < Math.min(field.columns, first + DROPPED_COLUMNS); column++) {
      area += field.depth[column]! * CELL;
    }
    if (area <= 0) continue;
    const x = surface.x + field.start + (first + DROPPED_COLUMNS / 2) * CELL;
    world.spill(x, surface.y + roundedTop(surface.width, surface.radius, x - surface.x), area, 0);
  }
  if (field.flux > 0) world.spill(surface.x + surface.width / 2, surface.y, field.flux, 0);
  surface.field = null;
}
