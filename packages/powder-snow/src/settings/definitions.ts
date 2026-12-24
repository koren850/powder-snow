/** Every setting, described once. Words for people are in help.ts. See docs/architecture.md, section 8. */

export type Group = 'Falling snow' | 'Lying snow' | 'Snowballs' | 'Snowmen' | 'Pointer' | 'World';

export type SettingSpec = {
  group: Group;
  basic?: true; // shown in the playground's basic view
} & (
  | { type: 'number'; min: number; max: number; step: number; default: number; unit?: '×' | 'px' | 'px/s' }
  | { type: 'boolean'; default: boolean }
  | { type: 'color'; default: string } // '' follows the theme
  | { type: 'text'; maxLength: number; default: string }
  | { type: 'choice'; choices: readonly string[]; default: string }
);

// For every number with the unit '×', 1 is the behaviour described in docs/claude-style-behaviour.md.
export const SETTINGS = {
  amount: { group: 'Falling snow', basic: true, type: 'number', min: 0, max: 10, step: 0.1, default: 1, unit: '×' },
  flakeSize: { group: 'Falling snow', type: 'number', min: 0.5, max: 12, step: 0.1, default: 1, unit: '×' },
  fallSpeed: { group: 'Falling snow', type: 'number', min: 0, max: 10, step: 0.1, default: 1, unit: '×' },
  flutter: { group: 'Falling snow', type: 'number', min: 0, max: 12, step: 0.5, default: 1, unit: '×' },
  flakeOpacity: { group: 'Falling snow', type: 'number', min: 0.2, max: 1.5, step: 0.05, default: 1, unit: '×' },
  flakeColor: { group: 'Falling snow', type: 'color', default: '' },
  emoji: { group: 'Falling snow', type: 'text', maxLength: 8, default: '' },

  growth: { group: 'Lying snow', basic: true, type: 'number', min: 0, max: 100, step: 0.5, default: 1, unit: '×' },
  surfaceDepth: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: '×' },
  groundDepth: { group: 'Lying snow', type: 'number', min: 0, max: 2.5, step: 0.1, default: 1, unit: '×' },
  startDepth: { group: 'Lying snow', type: 'number', min: 0, max: 60, step: 1, default: 0, unit: 'px' },
  steepness: { group: 'Lying snow', type: 'number', min: 0.2, max: 4, step: 0.1, default: 1, unit: '×' },
  snowColor: { group: 'Lying snow', type: 'color', default: '' },
  cling: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 0, unit: '×' },
  compaction: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 0 },
  shading: { group: 'Lying snow', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },

  pickup: { group: 'Snowballs', type: 'number', min: 0, max: 1, step: 0.05, default: 0.75 },
  rollingDrag: { group: 'Snowballs', type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  friction: { group: 'Snowballs', type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: '×' },
  bounce: { group: 'Snowballs', type: 'number', min: 0, max: 0.9, step: 0.05, default: 0 },
  toughness: { group: 'Snowballs', type: 'number', min: 0.2, max: 5, step: 0.1, default: 1, unit: '×' },
  maxRadius: { group: 'Snowballs', type: 'number', min: 10, max: 60, step: 1, default: 32, unit: 'px' },
  maxBalls: { group: 'Snowballs', type: 'number', min: 1, max: 100, step: 1, default: 12 },

  stickiness: { group: 'Snowmen', basic: true, type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  maxStack: { group: 'Snowmen', type: 'number', min: 1, max: 12, step: 1, default: 3 },
  snowmanFace: { group: 'Snowmen', type: 'boolean', default: true },
  scarfColor: { group: 'Snowmen', type: 'color', default: '#c8493b' },
  noseColor: { group: 'Snowmen', type: 'color', default: '#dd7a50' },

  interactive: { group: 'Pointer', type: 'boolean', default: true },
  ploughSize: { group: 'Pointer', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  gripStrength: { group: 'Pointer', type: 'number', min: 0.1, max: 4, step: 0.1, default: 1, unit: '×' },
  spray: { group: 'Pointer', type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  mouseWind: { group: 'Pointer', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },

  gravity: { group: 'World', basic: true, type: 'number', min: 0.05, max: 3, step: 0.01, default: 1, unit: '×' },
  wind: { group: 'World', basic: true, type: 'number', min: -300, max: 300, step: 10, default: 0, unit: 'px/s' },
  gustiness: { group: 'World', type: 'number', min: 0, max: 2, step: 0.1, default: 1, unit: '×' },
  storm: { group: 'World', basic: true, type: 'number', min: 0, max: 1, step: 0.05, default: 0 },
  drift: { group: 'World', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  airDrag: { group: 'World', type: 'number', min: 0, max: 20, step: 0.5, default: 1, unit: '×' },
  timeScale: { group: 'World', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  theme: { group: 'World', type: 'choice', choices: ['auto', 'dark', 'light'], default: 'auto' },
  reducedMotion: { group: 'World', type: 'choice', choices: ['respect', 'ignore'], default: 'respect' },
} as const satisfies Record<string, SettingSpec>;

type ValueOf<Spec> = Spec extends { type: 'number' }
  ? number
  : Spec extends { type: 'boolean' }
    ? boolean
    : Spec extends { type: 'choice'; choices: readonly (infer Choice)[] }
      ? Choice
      : string;

export type Settings = { -readonly [Key in keyof typeof SETTINGS]: ValueOf<(typeof SETTINGS)[Key]> };
