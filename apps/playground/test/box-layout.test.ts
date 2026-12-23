import { describe, expect, it } from 'vitest';
import { layOut, type Bounds, type Room } from '../src/box-layout';

const SNOW = 60; // px, the height of the snow on a box on arrival

const boxesIn = (room: Room) => Object.values(layOut(room)).filter((bounds) => bounds !== null);
/** Whether two boxes meet, counting the snow on both. */
const meet = (a: Bounds, b: Bounds) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top - SNOW < b.top + b.height &&
  b.top - SNOW < a.top + a.height;

describe('the starting boxes', () => {
  const rooms: Record<string, Room> = {
    'the smallest phone': { width: 294, height: 498, wordsRight: 294, wordsBottom: 68 },
    'a phone on its side': { width: 496, height: 438, wordsRight: 496, wordsBottom: 78 },
    'a small window with the panel open': { width: 652, height: 413, wordsRight: 652, wordsBottom: 98 },
    'a small window with the panel closed': { width: 782, height: 423, wordsRight: 344, wordsBottom: 138 },
    'the narrowest wide scene': { width: 760, height: 413, wordsRight: 334, wordsBottom: 138 },
    'a laptop': { width: 1092, height: 621, wordsRight: 390, wordsBottom: 166 },
  };

  for (const [name, room] of Object.entries(rooms)) {
    it(`fit ${name}, clear of the words and of each other`, () => {
      const boxes = boxesIn(room);
      for (const box of boxes) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.left + box.width).toBeLessThanOrEqual(room.width);
        expect(box.top + box.height).toBeLessThanOrEqual(room.height);
        expect(box.left >= room.wordsRight || box.top - SNOW >= room.wordsBottom).toBe(true);
      }
      // The Slab, last, has no snow at first, so the Pill may stand close above it.
      const [card, pill, slab] = boxes;
      expect(meet(card!, pill!)).toBe(false);
      if (slab) expect(slab.top).toBeGreaterThan(pill!.top + pill!.height);
      if (slab) expect(meet(card!, slab)).toBe(false);
    });
  }
});
