/** Things filed by where they reach, so that a point of air only asks those near it: a page may have hundreds. */
import type { Surface } from '../../model';

const WIDTH = 128; // px; about the height of an element with its lee or the air bent round it

export class Bins<Thing> {
  private readonly bins = new Map<number, Thing[]>();
  private readonly none: Thing[] = [];

  /** Files each thing from one end to the other of the `span` it reaches; those without one are left out. */
  file(things: readonly Thing[], span: (thing: Thing) => readonly [number, number] | null): void {
    for (const bin of this.bins.values()) bin.length = 0;
    for (const thing of things) {
      const reach = span(thing);
      if (!reach) continue;
      const last = Math.floor(reach[1] / WIDTH);
      for (let at = Math.floor(reach[0] / WIDTH); at <= last; at++) {
        const bin = this.bins.get(at);
        if (bin) bin.push(thing);
        else this.bins.set(at, [thing]);
      }
    }
  }

  at(position: number): readonly Thing[] {
    return this.bins.get(Math.floor(position / WIDTH)) ?? this.none;
  }
}

/** The ground neither shelters nor turns the wind: it is where the snow is going. */
export function isInWind(surface: Surface): boolean {
  return surface.active && surface.kind !== 'ground';
}
