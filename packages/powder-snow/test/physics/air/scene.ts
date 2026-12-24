/** Small pieces the air tests share. */
import { areaForRadius } from '../../../src/geometry';
import type { Ball, Rect, Settings, Surface } from '../../../src/model';
import { Wind } from '../../../src/physics/air/wind';
import { resolveSettings } from '../../../src/settings/resolve';
import { createField } from '../../../src/snow/field';

export const VIEW: Rect = { x: 0, y: 0, width: 1300, height: 900 };

export function settings(changes: Partial<Settings> = {}): Settings {
  return resolveSettings('claude-style', changes);
}

/** A wind that has blown for one step with these settings. */
export function windWith(changes: Partial<Settings>, surfaces: Surface[] = [], balls: Ball[] = []): Wind {
  const wind = new Wind(1);
  wind.step(1 / 60, settings(changes), surfaces, balls);
  return wind;
}

export function solid(x: number, y: number, width: number, height: number): Surface {
  return { id: 1, x, y, width, height, radius: 0, kind: 'solid', active: true, field: null };
}

/** The measured message box, holding snow. */
export function box(): Surface {
  const field = createField(656, 20);
  return { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true, field };
}

export function ground(): Surface {
  const field = createField(VIEW.width, 0);
  const size = { x: 0, y: VIEW.height, width: VIEW.width, height: 100 };
  return { ...size, id: 0, radius: 0, kind: 'ground', active: true, field };
}

export function ball(x: number, y: number, radius: number, vx = 0): Ball {
  const still = { angle: 0, vy: 0, spin: 0, previousX: x, previousY: y, previousAngle: 0 };
  const state = { support: 0, level: 1, held: false, asleep: false, calmFor: 0, seed: 0, flat: 0, flatTurn: 0 };
  return { id: 1, x, y, vx, radius, area: areaForRadius(radius), mass: radius ** 3, inertia: 1, ...still, ...state };
}
