/** The example boxes and where they start. Positions are shares of the scene, so any screen gets a fair layout. */

export type Role = 'surface' | 'solid' | 'ignored';

export interface BoxPlan {
  id: string;
  name: string;
  corners: string; // said under the name, so that visitors see that the shape matters
  role: Role;
  width: number; // px
  height: number; // px
  wide: { x: number; y: number }; // share of the free room on a wide scene
  narrow: { x: number; y: number } | null; // and on a phone, which has no room for all of them
}

export const BOX_PLANS: readonly BoxPlan[] = [
  {
    id: 'box-card',
    name: 'Card',
    corners: 'soft corners',
    role: 'surface',
    width: 300,
    height: 112,
    wide: { x: 0.12, y: 0.8 },
    narrow: { x: 0, y: 0.36 },
  },
  {
    id: 'box-pill',
    name: 'Pill',
    corners: 'fully round',
    role: 'surface',
    width: 320,
    height: 96,
    wide: { x: 0.66, y: 0.46 },
    narrow: { x: 1, y: 0.76 },
  },
  {
    id: 'box-slab',
    name: 'Slab',
    corners: 'square corners',
    role: 'solid',
    width: 270,
    height: 96,
    wide: { x: 0.9, y: 0.92 },
    narrow: null,
  },
];
