/**
 * The swirls a fast hand or ball leaves in the air: air dragged along the way it went, flowing back round both sides.
 * Each is a pair of eddies turning against each other, which drifts on for a moment and dies. Only flakes are light
 * enough to show them.
 */
import { clamp, smoothstep } from '../../math';
import type { Velocity } from '../../model';

const SLOW = 100; // px/s; below this the air is not disturbed
const FAST = 400; // px/s; from here on the whole speed counts
const DRAGGED = 0.15; // share of the speed given to the air; swirls laid along a path overlap to more than this
const MOST = 70; // px/s, two or three times what a flake falls: a hand stirs the snowfall, it does not blow it away
const FADE = 0.22; // s time constant, so that the air is calm again half a second after the hand has gone
const ADVANCE = 0.3; // share of its core speed at which a pair of eddies carries itself forward
const SPREAD = 30; // px/s by which it widens as it dies
const MERGE = 0.5; // of the radius; samples closer than this feed the same swirl
const WEAKEST = 3; // px/s; slower than a flake falls, it is gone
const LIMIT = 48; // a kilometre-a-second swipe still leaves no gaps

interface Swirl {
  x: number;
  y: number;
  alongX: number; // unit vector the air at the core flows along
  alongY: number;
  speed: number; // px/s at the core
  radius: number;
}

export class Swirls {
  // A fixed ring, so that stirring and stepping allocate nothing.
  private readonly ring: Swirl[] = Array.from({ length: LIMIT }, () => ({
    x: 0,
    y: 0,
    alongX: 0,
    alongY: 0,
    speed: 0,
    radius: 0,
  }));
  private readonly live: Swirl[] = []; // those of the ring that still turn, so that each flake asks no others
  private newest = 0;
  // The box round all live swirls, so that most flakes can skip them all.
  private left = Infinity;
  private right = -Infinity;
  private top = Infinity;
  private bottom = -Infinity;

  /** Something `radius` px wide passing through at (vx, vy) px/s. */
  add(x: number, y: number, vx: number, vy: number, radius: number, strength: number): void {
    const passing = Math.hypot(vx, vy);
    const speed = Math.min(MOST, passing * DRAGGED * smoothstep(SLOW, FAST, passing)) * strength;
    if (speed <= WEAKEST) return;
    let swirl = this.ring[this.newest]!;
    if (swirl.speed === 0 || Math.hypot(x - swirl.x, y - swirl.y) > MERGE * swirl.radius) {
      this.newest = (this.newest + 1) % LIMIT;
      swirl = this.ring[this.newest]!;
      swirl.x = x;
      swirl.y = y;
      swirl.radius = radius;
    }
    swirl.alongX = vx / passing;
    swirl.alongY = vy / passing;
    if (swirl.speed === 0) this.live.push(swirl);
    swirl.speed = speed;
    this.cover(swirl);
  }

  /** Lets them drift with the wind and die. */
  step(dt: number, wind: number): void {
    if (this.left > this.right) return;
    const slowed = Math.exp(-dt / FADE);
    this.left = this.top = Infinity;
    this.right = this.bottom = -Infinity;
    let kept = 0;
    for (const swirl of this.live) {
      swirl.speed *= slowed;
      if (swirl.speed < WEAKEST) {
        swirl.speed = 0;
        continue;
      }
      swirl.x += (wind + ADVANCE * swirl.speed * swirl.alongX) * dt;
      swirl.y += ADVANCE * swirl.speed * swirl.alongY * dt;
      swirl.radius += SPREAD * dt;
      this.cover(swirl);
      this.live[kept++] = swirl;
    }
    this.live.length = kept;
  }

  /** Adds the swirling air at (x, y) to `out`. */
  addTo(x: number, y: number, out: Velocity): void {
    if (x < this.left || x > this.right || y < this.top || y > this.bottom) return;
    let sumX = 0;
    let sumY = 0;
    for (const swirl of this.live) {
      const dx = x - swirl.x;
      const dy = y - swirl.y;
      const squared = swirl.radius * swirl.radius;
      const distance = dx * dx + dy * dy; // squared too
      if (distance >= squared) continue;
      const rest = 1 - distance / squared;
      // The curl of the stream function `speed · aside · rest²`, so that the swirl squeezes nothing.
      const ahead = dx * swirl.alongX + dy * swirl.alongY;
      const aside = dy * swirl.alongX - dx * swirl.alongY;
      const along = swirl.speed * rest * (rest - (4 * aside * aside) / squared);
      const across = (swirl.speed * rest * 4 * ahead * aside) / squared;
      sumX += along * swirl.alongX - across * swirl.alongY;
      sumY += along * swirl.alongY + across * swirl.alongX;
    }
    // Stirring round and round must not wind up a hurricane.
    const capped = clamp(MOST / Math.hypot(sumX, sumY), 0, 1);
    out.x += sumX * capped;
    out.y += sumY * capped;
  }

  private cover(swirl: Swirl): void {
    this.left = Math.min(this.left, swirl.x - swirl.radius);
    this.right = Math.max(this.right, swirl.x + swirl.radius);
    this.top = Math.min(this.top, swirl.y - swirl.radius);
    this.bottom = Math.max(this.bottom, swirl.y + swirl.radius);
  }
}
