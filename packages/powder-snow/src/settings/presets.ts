/** Ready-made moods. Each lists only what differs from the defaults (docs/architecture.md, section 9). */
import type { Settings } from './definitions';

export type PresetName =
  | 'claude-style'
  | 'realistic'
  | 'blizzard'
  | 'dry-powder'
  | 'wet-snow'
  | 'moon'
  | 'bouncy'
  | 'quiet'
  | 'ice'
  | 'heavy'
  | 'slow-motion'
  | 'sand'
  | 'blossom'
  | 'embers';

export const PRESETS: Record<PresetName, Partial<Settings>> = {
  'claude-style': {},
  realistic: {
    // Bigger flakes that fall faster and a breeze that sways them, not one that drives them sideways.
    amount: 2.2,
    flakeSize: 1.4,
    fallSpeed: 1.8,
    flutter: 2,
    wind: 30,
    gustiness: 1.5,
    growth: 2,
    startDepth: 10,
    shading: 1.2,
    toughness: 0.8,
    bounce: 0.05,
    stickiness: 1.3,
    maxStack: 5,
    maxBalls: 30,
    compaction: 1,
    cling: 1,
  },
  blizzard: {
    amount: 6,
    flakeSize: 1.2,
    fallSpeed: 2,
    flutter: 2,
    wind: 120,
    storm: 0.7,
    gustiness: 1.1,
    growth: 2, // about as much as the storm can level: any more, and it buries the elements within a minute
    startDepth: 16,
    compaction: 1,
  },
  'dry-powder': {
    amount: 2.5,
    flakeSize: 0.7,
    fallSpeed: 0.6,
    flutter: 3,
    wind: 30,
    drift: 1.2,
    steepness: 0.7,
    startDepth: 22,
    pickup: 0.4,
    stickiness: 0.2,
    toughness: 0.5,
    spray: 5,
    ploughSize: 1.5,
    compaction: 2,
  },
  'wet-snow': {
    amount: 0.8,
    flakeSize: 2.4,
    fallSpeed: 2.2,
    flutter: 0.5,
    steepness: 2,
    startDepth: 26,
    shading: 1.2,
    pickup: 0.95,
    stickiness: 3,
    toughness: 1.8,
    rollingDrag: 1.5,
    drift: 0.2,
    spray: 0.3,
    maxStack: 5,
    compaction: 0.6,
    cling: 2,
  },
  moon: {
    gravity: 0.17, // one sixth
    airDrag: 0,
    gustiness: 0,
    drift: 0,
    flutter: 0,
    fallSpeed: 0.3,
    flakeSize: 1.6,
    amount: 0.5,
    mouseWind: 0,
    spray: 3,
    startDepth: 20,
    compaction: 1.5,
    snowColor: '#c3c3ca', // moon dust grey, so it does not pass for the snow of another preset
    shading: 1.4,
    maxStack: 6,
  },
  bouncy: {
    bounce: 0.8,
    toughness: 5,
    friction: 1.4,
    rollingDrag: 0.3,
    stickiness: 0,
    maxBalls: 30,
    startDepth: 10,
    snowColor: '#ffdbe7', // pink like a rubber toy, so it looks as unlike snow as it behaves
    flakeColor: '#ffb8d0',
    flakeSize: 1.8,
  },
  quiet: {
    interactive: false,
    amount: 0.5,
    flakeOpacity: 0.7,
    growth: 0.5,
    startDepth: 8,
    gustiness: 0.4,
    drift: 0,
    mouseWind: 0,
    groundDepth: 0,
  },
  // From here on, one idea each. Three change the physics and keep the look of snow ...
  ice: {
    friction: 0.1, // not 0: a ball without any grip never turns, so it skids like a sticker and never stops
    rollingDrag: 0.2,
    bounce: 0.1,
    toughness: 3,
    growth: 0.5, // the ice stays bare for longer, and balls glide furthest there
    snowColor: '#cfe6f5',
  },
  heavy: {
    gravity: 2.5,
    fallSpeed: 2.5,
    flutter: 0.5,
    toughness: 1.4, // or a ball would break when it is only set down
    startDepth: 20,
    compaction: 2, // so much weight presses deep craters
  },
  'slow-motion': {
    timeScale: 0.3,
    amount: 2,
    flakeSize: 1.8,
    startDepth: 24,
    spray: 4,
    toughness: 0.6, // a ball that bursts is what there is to watch
  },
  // ... and three change what falls, with the physics that suits it.
  sand: {
    amount: 3,
    flakeColor: '#e3c48f',
    snowColor: '#d8b47a',
    wind: 70,
    drift: 2,
    steepness: 0.8,
    startDepth: 24,
    stickiness: 0, // dry sand holds nothing together
    toughness: 0.3,
    spray: 3,
    compaction: 1,
  },
  blossom: {
    emoji: '🌸',
    flakeSize: 2,
    amount: 0.2, // blossom is far larger than flakes, so a few fill the air
    fallSpeed: 1.4,
    flutter: 8,
    wind: 20,
    startDepth: 12,
    snowColor: '#f9dbe4',
  },
  embers: {
    amount: 1.5,
    flakeSize: 1.8,
    flakeOpacity: 1.5, // sparks glow
    fallSpeed: 0.6,
    flutter: 6,
    flakeColor: '#ff9447',
    snowColor: '#a39d98', // ash
    steepness: 0.7,
    startDepth: 16,
    stickiness: 0.3,
    toughness: 0.5,
    spray: 4,
    compaction: 2,
  },
};

/** In the order a preset picker should show them; the first is the recommended one. */
export const PRESET_NAMES: readonly PresetName[] = Object.freeze(Object.keys(PRESETS) as PresetName[]);
