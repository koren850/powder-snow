/** Every setting, described once. Words for people are in help.ts. See docs/architecture.md, section 8. */

/** The heading a setting stands under in a panel. */
export type Group = 'Falling snow' | 'Lying snow' | 'Snowballs' | 'Snowmen' | 'Pointer' | 'World';

/** How one setting is described: what a panel needs to build its control and what a value must be. */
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

/**
 * Every setting with its group, type, range, step and default, in the order a panel shows them. The words for them are
 * `SETTING_HELP`.
 */
// For every number with the unit '×', 1 is the behaviour described in docs/claude-style-behaviour.md.
// The comment above each setting is what an editor shows for it; test/settings/definitions.test.ts holds the range and
// default it states to the ones beside it.
export const SETTINGS = {
  /** How many flakes are in the air, as a multiple of the calm default. At 0 no new ones come. 0 to 10, default 1. */
  amount: { group: 'Falling snow', basic: true, type: 'number', min: 0, max: 10, step: 0.1, default: 1, unit: '×' },
  /** How big each flake is drawn, as a multiple. Changes only the look, not how flakes move. 0.5 to 12, default 1. */
  flakeSize: { group: 'Falling snow', type: 'number', min: 0.5, max: 12, step: 0.1, default: 1, unit: '×' },
  /** How fast flakes fall, as a multiple. At 0 they hang in the air and only drift. 0 to 10, default 1. */
  fallSpeed: { group: 'Falling snow', type: 'number', min: 0, max: 10, step: 0.1, default: 1, unit: '×' },
  /** How much flakes sway from side to side, as a multiple. 0 to 12, default 1. */
  flutter: { group: 'Falling snow', type: 'number', min: 0, max: 12, step: 0.5, default: 1, unit: '×' },
  /** How solid flakes look, as a multiple. 0.2 to 1.5, default 1. */
  flakeOpacity: { group: 'Falling snow', type: 'number', min: 0.2, max: 1.5, step: 0.05, default: 1, unit: '×' },
  /** A CSS colour for the falling flakes. '' follows the theme. Default ''. */
  flakeColor: { group: 'Falling snow', type: 'color', default: '' },
  /** Drawn in place of each flake, such as '❄️'. '' draws snow. At most 8 characters, default ''. */
  emoji: { group: 'Falling snow', type: 'text', maxLength: 8, default: '' },

  /** How fast lying snow piles up, as a multiple. At 0 nothing more is added. 0 to 100, default 1. */
  growth: { group: 'Lying snow', basic: true, type: 'number', min: 0, max: 100, step: 0.5, default: 1, unit: '×' },
  /**
   * How deep the snow on elements can get, as a multiple of some 85 px. Lowering it removes no snow. 0 to 3, default
   * 1.
   */
  surfaceDepth: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: '×' },
  /** How tall the hills on the ground can get, as a multiple of some 190 px. 0 to 2.5, default 1. */
  groundDepth: { group: 'Lying snow', type: 'number', min: 0, max: 2.5, step: 0.1, default: 1, unit: '×' },
  /** Px of snow that already lies there on arrival, and on elements that appear later. 0 to 60, default 0. */
  startDepth: { group: 'Lying snow', type: 'number', min: 0, max: 60, step: 1, default: 0, unit: 'px' },
  /**
   * How steep heaps and slopes can be, as a multiple. At 1 loose snow rests at about 40 degrees. 0.2 to 4, default 1.
   */
  steepness: { group: 'Lying snow', type: 'number', min: 0.2, max: 4, step: 0.1, default: 1, unit: '×' },
  /** A CSS colour for lying snow, balls and crumbs. '' follows the theme. Default ''. */
  snowColor: { group: 'Lying snow', type: 'color', default: '' },
  /**
   * How well lying snow freezes together into upright faces and loaves, as a multiple of some 40 px of face. At 0 it
   * is loose grains. 0 to 3, default 0.
   */
  cling: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 0, unit: '×' },
  /**
   * How far snow gives way under a ball. At 0 balls rest on top; at 1 snow packs to twice as dense. 0 to 3, default
   * 0.
   */
  compaction: { group: 'Lying snow', type: 'number', min: 0, max: 3, step: 0.1, default: 0 },
  /** How strong the light and shadow on the snow are, as a multiple. 0 to 4, default 1. */
  shading: { group: 'Lying snow', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },

  /** The share of the snow it rolls over that a ball keeps. 0 to 1, default 0.75. */
  pickup: { group: 'Snowballs', type: 'number', min: 0, max: 1, step: 0.05, default: 0.75 },
  /** How fast a rolling ball comes to a stop, as a multiple. 0 to 6, default 1. */
  rollingDrag: { group: 'Snowballs', type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  /** How much balls grip what they touch, as a multiple. 0 to 3, default 1. */
  friction: { group: 'Snowballs', type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: '×' },
  /** The share of its speed that a ball gives back when it hits something hard enough. 0 to 0.9, default 0. */
  bounce: { group: 'Snowballs', type: 'number', min: 0, max: 0.9, step: 0.05, default: 0 },
  /**
   * How hard a hit a ball survives, as a multiple. At 1 a ball of 14 px radius breaks at 550 px/s. 0.2 to 5, default
   * 1.
   */
  toughness: { group: 'Snowballs', type: 'number', min: 0.2, max: 5, step: 0.1, default: 1, unit: '×' },
  /** Px of radius at which a ball stops growing. 10 to 60, default 32. */
  maxRadius: { group: 'Snowballs', type: 'number', min: 10, max: 60, step: 1, default: 32, unit: 'px' },
  /** How many balls there can be; above it the oldest loose one breaks. 1 to 100, default 12. */
  maxBalls: { group: 'Snowballs', type: 'number', min: 1, max: 100, step: 1, default: 12 },

  /** How well balls freeze to one another, as a multiple. At 0 there are no snowmen. 0 to 6, default 1. */
  stickiness: { group: 'Snowmen', basic: true, type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  /** The most balls one above another that freeze together. Below 2 there are no snowmen. 1 to 12, default 3. */
  maxStack: { group: 'Snowmen', type: 'number', min: 1, max: 12, step: 1, default: 3 },
  /** Whether a stack of balls gets a face, arms and, from three balls on, a scarf. Default true. */
  snowmanFace: { group: 'Snowmen', type: 'boolean', default: true },
  /** A CSS colour for a snowman's scarf. '' gives the default one. Default '#c8493b'. */
  scarfColor: { group: 'Snowmen', type: 'color', default: '#c8493b' },
  /** A CSS colour for a snowman's nose. '' gives the default one. Default '#dd7a50'. */
  noseColor: { group: 'Snowmen', type: 'color', default: '#dd7a50' },

  /** Whether the pointer can push snow and hold balls. When false, no listeners are added. Default true. */
  interactive: { group: 'Pointer', type: 'boolean', default: true },
  /** How wide a track the pointer cuts, as a multiple of a 9 px radius. At 0 it cuts none. 0 to 4, default 1. */
  ploughSize: { group: 'Pointer', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  /** How closely a held ball follows the pointer, as a multiple. 0.1 to 4, default 1. */
  gripStrength: { group: 'Pointer', type: 'number', min: 0.1, max: 4, step: 0.1, default: 1, unit: '×' },
  /** How much snow and powder flies when snow is pushed or a ball breaks, as a multiple. 0 to 6, default 1. */
  spray: { group: 'Pointer', type: 'number', min: 0, max: 6, step: 0.1, default: 1, unit: '×' },
  /** How much a fast pointer stirs the air, as a multiple. 0 to 4, default 1. */
  mouseWind: { group: 'Pointer', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },

  /** As a multiple of 1500 px/s². 0.05 to 3, default 1. */
  gravity: { group: 'World', basic: true, type: 'number', min: 0.05, max: 3, step: 0.01, default: 1, unit: '×' },
  /** The average wind in px/s. Positive blows to the right, negative to the left. -300 to 300, default 0. */
  wind: { group: 'World', basic: true, type: 'number', min: -300, max: 300, step: 10, default: 0, unit: 'px/s' },
  /** How much the wind varies from place to place, as a multiple. 0 to 2, default 1. */
  gustiness: { group: 'World', type: 'number', min: 0, max: 2, step: 0.1, default: 1, unit: '×' },
  /** A snowstorm, 0 to 1: more flakes, faster piling and up to 250 px/s more wind. 0 to 1, default 0. */
  storm: { group: 'World', basic: true, type: 'number', min: 0, max: 1, step: 0.05, default: 0 },
  /** How much lying snow the wind carries, as a multiple. 0 to 4, default 1. */
  drift: { group: 'World', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  /** How strongly the air acts on balls and crumbs, as a multiple. At 0 there is no air. 0 to 20, default 1. */
  airDrag: { group: 'World', type: 'number', min: 0, max: 20, step: 0.5, default: 1, unit: '×' },
  /** How fast time runs, as a multiple. At 0 all stands still. 0 to 4, default 1. */
  timeScale: { group: 'World', type: 'number', min: 0, max: 4, step: 0.1, default: 1, unit: '×' },
  /**
   * Whether to use colours for a dark or a light page. 'auto' looks at the background. One of 'auto', 'dark',
   * 'light'; default 'auto'.
   */
  theme: { group: 'World', type: 'choice', choices: ['auto', 'dark', 'light'], default: 'auto' },
  /**
   * With 'respect', a visitor who asks for less motion gets no falling flakes, gusts or spray. One of 'respect',
   * 'ignore'; default 'respect'.
   */
  reducedMotion: { group: 'World', type: 'choice', choices: ['respect', 'ignore'], default: 'respect' },
} as const satisfies Record<string, SettingSpec>;

type ValueOf<Spec> = Spec extends { type: 'number' }
  ? number
  : Spec extends { type: 'boolean' }
    ? boolean
    : Spec extends { type: 'choice'; choices: readonly (infer Choice)[] }
      ? Choice
      : string;

/** A complete set of settings. Each property is described on its entry in {@link SETTINGS}. */
export type Settings = { -readonly [Key in keyof typeof SETTINGS]: ValueOf<(typeof SETTINGS)[Key]> };
