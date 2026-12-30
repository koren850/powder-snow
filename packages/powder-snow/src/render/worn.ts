/**
 * Who has a face and arms on. They belong to the ball they appeared on: they turn with it, and fade out there once it
 * no longer is a snowman's head or body. Nothing ever jumps from one ball to another.
 */
import type { Ball, Bond } from '../model';
import { sitsOn, type Snowman } from './snowman-layout';

const APPEAR = 0.15; // s; quick enough to read as at once
const LINGER = { face: 1.2, arms: 0.3 }; // s; a head keeps its face for a while, sticks drop out at once
const SETTLED = 30; // px/s; nothing new is put on a ball that is tumbling
const FADE = 0.5; // s
const OLD = 1; // s; a joint this old was there before its looks were: the snowman was set up as one

export interface Worn {
  ball: Ball;
  part: 'face' | 'arms';
  /** The upright of the wearer, rad clockwise. */
  tilt: number;
  opacity: number;
  turned: number; // the ball's angle when the tilt was taken
  scarf: boolean;
  appeared: number; // s of world time, for the wave
}

interface Entry extends Worn {
  other: Ball; // the ball under a head, or on a body
  lostFor: number; // s since it stopped being part of a snowman
  replaced: boolean; // another ball took over, so this one does not linger
}

export class Wardrobe {
  private readonly entries = new Map<string, Entry>();
  // When each head's face first appeared. It outlasts a snowman waiting out of sight, or it would wave at every return.
  private readonly firstSeen = new WeakMap<Ball, number>();
  private last = 0;
  /** True while something is still fading in or out. */
  changing = false;

  /** `time` is the world's age in seconds; without it nothing fades. */
  dress(snowmen: readonly Snowman[], balls: readonly Ball[], bonds: readonly Bond[], time?: number): readonly Worn[] {
    const passed = time === undefined ? Infinity : Math.max(0, time - this.last);
    if (time !== undefined) this.last = time;
    const worn = new Set<Entry>();
    for (const { head, body, balls: height } of snowmen) {
      const tilt = Math.atan2(head.x - body.x, body.y - head.y);
      // While the snow stands still there is no time for them to appear in, so one set up then has them at once.
      const isNew = head.calmFor === 0 && bonds.some(({ a, age }) => a === head && age >= OLD);
      for (const entry of [
        this.put('face', head, body, tilt, height >= 3, time),
        this.put('arms', body, head, tilt, false, time),
      ]) {
        if (!entry) continue;
        if (isNew) entry.opacity = 1;
        worn.add(entry);
      }
    }
    this.changing = false;
    const present = new Set(balls);
    for (const [key, entry] of this.entries) {
      if (!present.has(entry.ball)) this.entries.delete(key);
      else if (worn.has(entry) || this.stillJoined(entry, bonds)) this.keep(entry, passed);
      else if (!this.fade(entry, snowmen, passed)) this.entries.delete(key);
    }
    return [...this.entries.values()];
  }

  private put(part: Worn['part'], ball: Ball, other: Ball, tilt: number, scarf: boolean, time?: number) {
    const key = `${part} ${ball.id}`;
    let entry = this.entries.get(key);
    if (!entry || entry.ball !== ball) {
      // Both: a ball lying still gets no arms from one that is just rolling off it.
      if (isTumbling(ball) || isTumbling(other)) return null;
      if (time !== undefined && !this.firstSeen.has(ball)) this.firstSeen.set(ball, time);
      const appeared = this.firstSeen.get(ball) ?? -Infinity;
      const opacity = time === undefined ? 1 : 0;
      entry = { ball, other, part, tilt, turned: ball.angle, opacity, scarf, appeared, lostFor: 0, replaced: false };
      this.entries.set(key, entry);
    }
    // Once on, a scarf stays as long as the face: the stack may be coming apart from below.
    Object.assign(entry, { other, tilt, scarf: scarf || entry.scarf, turned: ball.angle });
    return entry;
  }

  /**
   * A stack going over keeps its looks as long as its joint holds, however far it leans. One that has grown does not:
   * with another ball on top, what was its head is a body now.
   */
  private stillJoined(entry: Entry, bonds: readonly Bond[]): boolean {
    const { ball, other } = entry;
    const [head, body] = entry.part === 'face' ? [ball, other] : [other, ball];
    const onHead = bonds.map(({ a, b }) => (a === head ? b : b === head ? a : null));
    const hasGrown = onHead.some((one) => one && one !== body && sitsOn(one, head));
    if (!onHead.includes(body) || hasGrown || entry.replaced) return false;
    entry.tilt = Math.atan2(head.x - body.x, body.y - head.y);
    entry.turned = ball.angle;
    return true;
  }

  private keep(entry: Entry, passed: number): void {
    entry.lostFor = 0;
    entry.replaced = false;
    entry.opacity = Math.min(1, entry.opacity + passed / APPEAR);
    this.changing ||= entry.opacity < 1;
  }

  /** Returns false once it is gone. */
  private fade(entry: Entry, snowmen: readonly Snowman[], passed: number): boolean {
    const { ball, other } = entry;
    entry.replaced ||= snowmen.some(({ head, body }) => [head, body].some((one) => one === ball || one === other));
    entry.lostFor += passed;
    this.changing = true;
    if (!entry.replaced && entry.lostFor <= LINGER[entry.part]) return true;
    entry.opacity -= passed / FADE;
    return entry.opacity > 0;
  }
}

function isTumbling(ball: Ball): boolean {
  return !ball.held && Math.hypot(ball.vx, ball.vy) > SETTLED;
}

/** Which way up it is drawn now: as it was, turned as far as its ball has since. */
export function uprightOf(worn: Worn): number {
  return worn.tilt + worn.ball.angle - worn.turned;
}
