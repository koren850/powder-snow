/** Elements filed by height, so that a point of air only asks those level with it: a page may have hundreds. */
import type { Surface } from '../../model';

const ROW = 128; // px; about the height of an element with its lee or the air bent round it

export class Rows {
  private readonly rows = new Map<number, Surface[]>();
  private readonly none: Surface[] = [];

  /** Files the elements that show, each from the top to the bottom of the `span` it reaches. */
  file(surfaces: readonly Surface[], span: (surface: Surface) => readonly [number, number]): void {
    for (const row of this.rows.values()) row.length = 0;
    for (const surface of surfaces) {
      // The ground neither shelters nor turns the wind: it is where the snow is going.
      if (!surface.active || surface.kind === 'ground') continue;
      const [top, bottom] = span(surface);
      const last = Math.floor(bottom / ROW);
      for (let at = Math.floor(top / ROW); at <= last; at++) {
        const row = this.rows.get(at);
        if (row) row.push(surface);
        else this.rows.set(at, [surface]);
      }
    }
  }

  at(y: number): readonly Surface[] {
    return this.rows.get(Math.floor(y / ROW)) ?? this.none;
  }
}
