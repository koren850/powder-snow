/** Ready-made moods. Each lists only what differs from the defaults (docs/architecture.md, section 9). */
import type { Settings } from './definitions';

export type PresetName =
  'claude-style' | 'realistic' | 'blizzard' | 'dry-powder' | 'wet-snow' | 'moon' | 'bouncy' | 'quiet';

export const PRESETS: Record<PresetName, Partial<Settings>> = {
  'claude-style': {},
  realistic: {
    amount: 1.6,
    wind: 60,
    gustiness: 1.3,
    growth: 2,
    startDepth: 6,
    toughness: 0.8,
    bounce: 0.05,
    stickiness: 1.3,
    maxStack: 5,
    maxBalls: 30,
  },
  blizzard: {
    amount: 6,
    fallSpeed: 1.6,
    flutter: 1.5,
    wind: 120,
    storm: 0.8,
    gustiness: 1.5,
    growth: 4,
    drift: 1.5,
    startDepth: 14,
  },
  'dry-powder': {
    steepness: 0.4,
    pickup: 0.5,
    stickiness: 0.2,
    toughness: 0.5,
    drift: 2.5,
    wind: 50,
    spray: 3,
    ploughSize: 1.3,
    flakeSize: 0.8,
    fallSpeed: 0.7,
    startDepth: 12,
  },
  'wet-snow': {
    steepness: 2.2,
    stickiness: 3,
    toughness: 1.8,
    rollingDrag: 1.5,
    drift: 0.2,
    spray: 0.4,
    fallSpeed: 1.5,
    flakeSize: 1.4,
    maxStack: 5,
    startDepth: 18,
  },
  moon: {
    gravity: 0.17,
    airDrag: 0,
    gustiness: 0,
    drift: 0,
    flutter: 0,
    fallSpeed: 0.35,
    mouseWind: 0,
    spray: 2,
    startDepth: 14,
  },
  bouncy: {
    bounce: 0.8,
    toughness: 5,
    friction: 1.4,
    rollingDrag: 0.3,
    stickiness: 0,
    maxBalls: 30,
    startDepth: 10,
  },
  quiet: {
    interactive: false,
    amount: 0.6,
    growth: 0.5,
    gustiness: 0.4,
    drift: 0,
    mouseWind: 0,
    groundDepth: 0,
  },
};

/** In the order a preset picker should show them; the first is the recommended one. */
export const PRESET_NAMES: readonly PresetName[] = Object.freeze(Object.keys(PRESETS) as PresetName[]);
