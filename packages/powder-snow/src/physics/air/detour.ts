/**
 * Wind going round elements: over the top and under, and closing again behind, so that no hole is left in the snowfall
 * there. The stream function of the wind is brought to one value on the whole outline of an element (Bridson et al.,
 * "Curl-noise for procedural fluid flow", 2007), so no air flows into it.
 */
import { clamp } from '../../math';
import type { Surface, Velocity } from '../../model';
import { Bins, isInWind } from './bins';

const NARROWEST = 24; // px of air bent round a very flat element
const WIDEST = 120; // px round a tall one; wider, and the whole page would bend

export class Detour {
  private readonly rows = new Bins<Surface>(); // by height

  update(surfaces: readonly Surface[]): void {
    this.rows.file(surfaces, (surface) =>
      isInWind(surface) ? [surface.y - reachOf(surface), surface.y + surface.height + reachOf(surface)] : null,
    );
  }

  /** Bends `out`, the air at (x, y), round the nearest element. `wind` is the steady sideways speed. */
  bend(x: number, y: number, wind: number, out: Velocity): void {
    let element: Surface | undefined;
    let share = 1; // distance in widths of the bent layer: 1 and more is free air
    for (const surface of this.rows.at(y)) {
      const reach = reachOf(surface);
      if (x <= surface.x - reach || x >= surface.x + surface.width + reach) continue;
      const own = Math.max(outside(surface, x, y), 0) / reach;
      if (own >= share) continue;
      share = own;
      element = surface;
    }
    if (element) turn(element, share, x, y, wind, out);
  }
}

/** Brings the air at `share` of the bent layer out from an element towards flowing along its outline. */
function turn(element: Surface, share: number, x: number, y: number, wind: number, out: Velocity): void {
  // No air inside: a flake caught there by a moving page falls out, where an eddy could hold it for ever.
  if (share === 0) {
    out.x = 0;
    out.y = 0;
    return;
  }
  const reach = reachOf(element);
  // Bridson's ramp: 0 on the outline, 1 and flat where free air begins.
  const squared = share * share;
  const ramp = share * (15 / 8 - squared * (10 / 8 - (squared * 3) / 8));
  const slope = ((15 / 8) * (1 - squared) ** 2) / reach;
  const fromMiddle = y - element.y - element.height / 2;
  const turned = wind * clamp(fromMiddle, -reach / 2, reach / 2) * slope;
  outside(element, x, y); // for the way out from this element: the search may have asked about another since
  out.x = out.x * ramp + turned * away.y;
  out.y = out.y * ramp - turned * away.x;
}

const away = { x: 0, y: 0 }; // the way out from the element last asked about, a unit vector

/** Distance outside a rounded rectangle, negative inside. */
function outside(surface: Surface, x: number, y: number): number {
  const radius = surface.radius;
  const dx = x - surface.x - surface.width / 2;
  const dy = y - surface.y - surface.height / 2;
  // Measured from the rectangle that its corner circles are centred on.
  const beyondX = Math.abs(dx) - surface.width / 2 + radius;
  const beyondY = Math.abs(dy) - surface.height / 2 + radius;
  const outX = Math.max(beyondX, 0);
  const outY = Math.max(beyondY, 0);
  const corner = outX > 0 && outY > 0 ? Math.hypot(outX, outY) : outX + outY;
  away.x = corner > 0 ? (Math.sign(dx) * outX) / corner : beyondX > beyondY ? Math.sign(dx) : 0;
  away.y = corner > 0 ? (Math.sign(dy) * outY) / corner : beyondX > beyondY ? 0 : Math.sign(dy);
  return corner + Math.min(Math.max(beyondX, beyondY), 0) - radius;
}

function reachOf(surface: Surface): number {
  return clamp(surface.height, NARROWEST, WIDEST);
}
