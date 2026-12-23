/** The example boxes and where they stand until the visitor moves them. */

export type Role = 'surface' | 'solid' | 'ignored';
export type BoxId = 'box-card' | 'box-pill' | 'box-slab';

export interface BoxPlan {
  id: BoxId;
  name: string;
  corners: string; // said under the name, so that visitors see that the shape matters
  role: Role;
  width: number; // px
  height: number; // px
}

export const BOX_PLANS: readonly BoxPlan[] = [
  { id: 'box-card', name: 'Card', corners: 'soft corners', role: 'surface', width: 300, height: 112 },
  { id: 'box-pill', name: 'Pill', corners: 'fully round', role: 'surface', width: 320, height: 96 },
  { id: 'box-slab', name: 'Slab', corners: 'square corners', role: 'solid', width: 270, height: 96 },
];

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What the boxes have to fit into, in px. */
export interface Room {
  width: number;
  height: number;
  wordsRight: number; // where the headline and the line under it end
  wordsBottom: number;
}

export const NARROW_SCENE = 760; // px, the same width as in style.css; below this the words stand above the boxes
export const SMALLEST = { width: 250, height: 96 }; // px, room for the three choices above the resize handle
const MARGIN = 14; // px kept between a box and the edge of the scene
const SNOW_ROOM = 78; // px kept free above a box: its snow is about 60 high on arrival and stops growing at about 70
const GROUND_ROOM = 28; // px kept free for the snow on the ground
// Shares of the height that is left over once everything has its room.
const CARD_LOWERED = 0.2;
const PILL_LOWERED = 0.6;

/** The words stand on the left; the boxes are spread to the right of them and below. */
function wideLayout({ width, height, wordsRight }: Room): Record<BoxId, Bounds> {
  const [card, pill, slab] = BOX_PLANS as [BoxPlan, BoxPlan, BoxPlan];
  const at = (plan: BoxPlan, across: number, down: number): Bounds => ({
    left: MARGIN + across * (width - plan.width - 2 * MARGIN),
    top: down * (height - plan.height - MARGIN),
    width: plan.width,
    height: plan.height,
  });
  const pillAt = at(pill, 0.66, 0.46);
  pillAt.left = Math.max(pillAt.left, wordsRight);
  const cardAt = at(card, 0.12, 0.8);
  cardAt.left = Math.max(MARGIN, Math.min(cardAt.left, pillAt.left - MARGIN - card.width));
  return { 'box-card': cardAt, 'box-pill': pillAt, 'box-slab': at(slab, 0.9, 0.92) };
}

/** The Card on the left under the words and the Pill on the right below it. There is no room for the Slab. */
function narrowLayout({ width, height, wordsBottom }: Room): Record<BoxId, Bounds | null> {
  const [card, pill] = BOX_PLANS as [BoxPlan, BoxPlan];
  const size = (plan: BoxPlan) => ({ width: Math.min(plan.width, width - 2 * MARGIN), height: SMALLEST.height });
  const highest = wordsBottom + SNOW_ROOM;
  const lowest = height - GROUND_ROOM - SMALLEST.height;
  // In a low scene the Pill comes up beside the Card.
  const step = Math.min(SMALLEST.height + SNOW_ROOM, lowest - highest);
  const spare = lowest - highest - step;
  return {
    'box-card': { left: MARGIN, top: highest + CARD_LOWERED * spare, ...size(card) },
    'box-pill': {
      left: width - MARGIN - size(pill).width,
      top: highest + step + PILL_LOWERED * spare,
      ...size(pill),
    },
    'box-slab': null,
  };
}

/** Where each box stands so that its snow stays clear of the words and of the other boxes; null for one left out. */
export function layOut(room: Room): Record<BoxId, Bounds | null> {
  return room.width < NARROW_SCENE ? narrowLayout(room) : wideLayout(room);
}
