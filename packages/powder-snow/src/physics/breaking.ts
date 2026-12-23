/** Which hits break a ball, and the crumbs a broken one leaves (architecture, sections 4.3 and 4.6). */
import { CELL, type Ball, type Scene, type Settings, type Spill } from '../model';
import { columnAt } from '../snow/field';
import type { Contact } from './solver';

const BREAK_SPEED = 550; // px/s; a 14 px ball breaks after a fall of about 110 px, a 20 px one survives 40 px
const REFERENCE_RADIUS = 14; // px, the size BREAK_SPEED is given for; bigger balls are a little weaker
const CUSHION = 10000; // px²/s² of hit speed squared absorbed by each px of loose snow
const CRUMB_AREA = 40; // px² per crumb
const FEWEST_CRUMBS = 4;
const MOST_CRUMBS = 30;
const SCATTER_SPEED = 140; // px/s outwards from the middle of the ball
const SCATTER_REACH = 1.6; // radii over which crumbs start, so that they land as a broad mound
const CARRIED_SPEED = 0.4; // share of the ball's sideways speed the crumbs keep

/** Calls `broken` for each ball that this contact is about to stop harder than it can stand. */
export function checkImpact(
  contact: Contact,
  h: number,
  scene: Scene,
  settings: Settings,
  broken: (ball: Ball) => void,
): void {
  const { a, b, closing } = contact;
  if (contact.gap > closing * h) return; // not reached in this substep
  if (b) {
    const total = a.mass + b.mass;
    if (takesTooMuch(a, (closing * b.mass) / total, settings)) broken(a);
    if (takesTooMuch(b, (closing * a.mass) / total, settings)) broken(b);
    return;
  }
  const speed = contact.soft ? cushioned(closing, contact, scene) : closing;
  if (takesTooMuch(a, speed, settings)) broken(a);
}

function takesTooMuch(ball: Ball, speedChange: number, settings: Settings): boolean {
  if (ball.held) return false; // the hand's own pull never breaks it
  return speedChange > BREAK_SPEED * settings.toughness * (REFERENCE_RADIUS / ball.radius) ** 0.25;
}

/** Loose snow softens a landing. */
function cushioned(speed: number, contact: Contact, scene: Scene): number {
  const surface = scene.surfaces.find((candidate) => candidate.id === contact.surfaceId);
  const column = surface ? columnAt(surface, contact.a.x) : -1;
  if (!surface?.field || column < 0) return speed;
  const loose = surface.field.depth[column]! - surface.field.firm[column]!;
  return Math.sqrt(Math.max(0, speed * speed - CUSHION * Math.min(loose, contact.a.radius / 2)));
}

/** Throws all of the ball's snow out as crumbs. `vx` is how fast it was going sideways when it broke. */
export function crumble(ball: Ball, vx: number, spill: Spill, random: () => number): void {
  const count = Math.min(MOST_CRUMBS, Math.max(FEWEST_CRUMBS, Math.round(ball.area / CRUMB_AREA)));
  const share = ball.area / count;
  for (let crumb = 0; crumb < count; crumb++) {
    // Spread evenly from side to side, with a little chance on top.
    const side = ((crumb + random()) / count) * 2 - 1;
    const x = ball.x + side * ball.radius * SCATTER_REACH;
    const y = ball.y - random() * ball.radius;
    const area = crumb === count - 1 ? ball.area - share * (count - 1) : share;
    spill(x, y - CELL, area, vx * CARRIED_SPEED + side * SCATTER_SPEED);
  }
}
