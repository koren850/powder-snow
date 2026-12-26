/** The words for every setting and preset. Only `powder-snow/settings` ships them. */
import type { Settings } from './definitions';
import type { PresetName } from './presets';

/** The words for one setting, and two values that show what it does. */
export interface SettingHelp {
  label: string; // the control's name, shown under its group heading
  short: string; // one line
  more: string; // what the values do
  low?: unknown; // the two values a demo of the setting compares
  high?: unknown;
}

/** By setting name, in the order of `SETTINGS`. */
export const SETTING_HELP: Record<keyof Settings, SettingHelp> = {
  amount: {
    label: 'Amount',
    short: 'How many flakes are in the air.',
    more: '1× is a calm, sparse snowfall. At 0 no new ones come. Flakes are only for show: the pile grows by itself.',
    low: 0.3,
    high: 6,
  },
  flakeSize: {
    label: 'Size',
    short: 'How big each flake is drawn.',
    more: 'Changes the look, not how flakes move. Raise it to about 3× or more when you use an emoji.',
    low: 0.6,
    high: 4,
  },
  fallSpeed: {
    label: 'Fall speed',
    short: 'How fast flakes come down.',
    more: 'Big flakes always fall faster than small ones, which gives depth. At 0 they hang in the air and only drift.',
    low: 0.4,
    high: 6,
  },
  flutter: {
    label: 'Flutter',
    short: 'How much flakes sway from side to side.',
    more: 'At 0 they fall without swaying. High values look like big, light flakes on a still day.',
    low: 0,
    high: 10,
  },
  flakeOpacity: {
    label: 'Opacity',
    short: 'How solid or see-through flakes look.',
    more: 'Low values fade the flakes into the background.',
    low: 0.2,
    high: 1.4,
  },
  flakeColor: {
    label: 'Color',
    short: 'Color of the falling flakes.',
    more: 'Leave empty to follow the theme. Does not change lying snow, or emoji that have colors of their own.',
    low: '#7ec8ff',
    high: '#ff6fa8',
  },
  emoji: {
    label: 'Emoji',
    short: 'Draw an emoji instead of flakes.',
    more: 'Type or paste one; empty means snow. Letters and plain symbols take the flake color.',
    low: '🍕',
    high: '❤️',
  },

  growth: {
    label: 'Piling speed',
    short: 'How fast snow piles up.',
    more: 'At 1× the first snow settles after some 17 seconds and big piles take many minutes. At 0 nothing more is added.',
    low: 5,
    high: 100,
  },
  surfaceDepth: {
    label: 'Depth on elements',
    short: 'How tall the snow on your elements can get.',
    more: '1× is up to about 85 px, less near the ends. At 0 nothing more gathers. Lowering it removes no snow.',
    low: 0.4,
    high: 1.6,
  },
  groundDepth: {
    label: 'Depth on the ground',
    short: 'How tall the hills at the bottom can get.',
    more: 'Hills start after about 8 minutes and never fill more than about a third of the page. At 0 none grow.',
    low: 0.5,
    high: 1.7,
  },
  startDepth: {
    label: 'Starting depth',
    short: 'Snow that is already there at the start.',
    more: 'At 0 the page starts bare. Raising it later adds snow, lowering it removes none. Never more than a pile can hold.',
    low: 0,
    high: 30,
  },
  steepness: {
    label: 'Steepness',
    short: 'How steep a heap can be before it slides.',
    more: 'Low is like dry powder: heaps spread flat and the wind lifts them. High is like wet snow: walls stay standing.',
    low: 0.2,
    high: 4,
  },
  snowColor: {
    label: 'Color',
    short: 'Color of lying snow, snowballs and crumbs.',
    more: 'Leave empty to follow the theme. Shading is added on top, so light colors look best.',
    low: '#bfe3ff',
    high: '#ffd3e2',
  },
  cling: {
    label: 'Cling',
    short: 'How well snow that has lain a while holds together.',
    more: 'At 0 it is loose grains. Higher, cut walls stand crisp until they break off as blocks, narrow things wear tall loaves of snow, and lips hang on ends until they drop.',
    low: 0,
    high: 2,
  },
  compaction: {
    label: 'Softness',
    short: 'How far snow gives way when balls press it.',
    more: 'At 0 balls rest on top. Higher, they press craters and grooves into the snow, and deep snow saves what falls into it.',
    low: 0,
    high: 2,
  },
  shading: {
    label: 'Shading',
    short: 'How strong the shadows and grain on the snow are.',
    more: 'At 0 the snow is one flat color. High values show every slope and make balls look rounder.',
    low: 0,
    high: 3.5,
  },

  pickup: {
    label: 'Snow pick-up',
    short: 'How much of the snow it rolls over a ball keeps.',
    more: 'The rest is pushed into a heap. A ball rolling by itself keeps more: all of it from 0.75 up. At 0 rolling adds nothing, but pressing and holding still packs snow on, and only that makes a ball.',
    low: 0,
    high: 1,
  },
  rollingDrag: {
    label: 'Rolling drag',
    short: 'How soon a rolling ball comes to rest.',
    more: 'At 0 a ball rolls on until something stops it. High values stop it almost at once.',
    low: 0,
    high: 5,
  },
  friction: {
    label: 'Friction',
    short: 'How well balls grip what they touch.',
    more: 'At 0 balls slide like ice without turning. At 1× they grip and roll.',
    low: 0,
    high: 2,
  },
  bounce: {
    label: 'Bounce',
    short: 'How much speed a ball keeps when it hits something.',
    more: 'Snow barely bounces, so the default is 0. Near 0.9 balls act like rubber; raise toughness too.',
    low: 0,
    high: 0.8,
  },
  toughness: {
    label: 'Toughness',
    short: 'How hard a hit it takes to break a ball.',
    more: 'Low values make balls fall apart at a touch. High values let them survive being thrown.',
    low: 0.4,
    high: 4,
  },
  maxRadius: {
    label: 'Largest ball',
    short: 'The size at which a ball stops growing.',
    more: 'Measured as the radius. Lower it under the size of a ball and that ball falls apart, unless it is held.',
    low: 16,
    high: 60,
  },
  maxBalls: {
    label: 'Most balls',
    short: 'How many balls can exist at once.',
    more: 'Snowmen count too. Over the limit, the oldest loose ball falls apart, or the head of the oldest snowman if none lies loose.',
    low: 3,
    high: 40,
  },

  stickiness: {
    label: 'Stickiness',
    short: 'How strongly snow clings to snow.',
    more: 'A ball set gently on another freezes to it, and a hard knock breaks them apart. At 0 nothing sticks and every stack falls apart. Above 1× a broken ball leaves big lumps, and some of it stays on walls.',
    low: 0.1,
    high: 5,
  },
  maxStack: {
    label: 'Tallest stack',
    short: 'How many balls can be stacked.',
    more: 'A ball put on top of a full stack rolls off. At 1 nothing can be stacked, so there are no snowmen.',
    low: 2,
    high: 8,
  },
  snowmanFace: {
    label: 'Face',
    short: 'Stacked balls get eyes, a nose, arms and a scarf.',
    more: 'Turn it off to keep stacks as plain balls.',
    low: false,
    high: true,
  },
  scarfColor: {
    label: 'Scarf color',
    short: 'Color of the scarf.',
    more: 'Seen on snowmen, when the face is on.',
    low: '#3f7fd4',
    high: '#3f9a5f',
  },
  noseColor: {
    label: 'Nose color',
    short: 'Color of the carrot nose.',
    more: 'Seen on snowmen, when the face is on.',
    low: '#dd7a50',
    high: '#d43f6b',
  },

  interactive: {
    label: 'Touchable',
    short: 'Whether visitors can push the snow and make balls.',
    more: 'Turn it off for snow that is only decoration. The page then gets no pointer listeners.',
  },
  ploughSize: {
    label: 'Plough size',
    short: 'How wide and deep the pointer digs.',
    more: 'At 0 the pointer no longer digs. You can still pick up snow and balls.',
    low: 0.4,
    high: 2.5,
  },
  gripStrength: {
    label: 'Grip strength',
    short: 'How firmly the pointer holds a ball.',
    more: 'A weak hand lags behind, more so with heavy balls. A strong one follows at once and throws harder.',
    low: 0.15,
    high: 3,
  },
  spray: {
    label: 'Spray',
    short: 'How much snow flies up when you dig.',
    more: 'At 0 all dug snow stays where it is pushed. A faster swipe throws more; at 6× a quick one throws nearly all of it.',
    low: 0,
    high: 6,
  },
  mouseWind: {
    label: 'Pointer wind',
    short: 'How hard a fast pointer blows the flakes around.',
    more: 'A quick swipe leaves a short gust that fades in under a second. At 0 flakes ignore the pointer.',
    low: 0,
    high: 3,
  },

  gravity: {
    label: 'Gravity',
    short: 'How strongly balls and crumbs are pulled down.',
    more: 'Low feels like the Moon: slow, high arcs and soft landings. High makes falls hard enough to break balls.',
    low: 0.15,
    high: 2,
  },
  wind: {
    label: 'Wind',
    short: 'Wind from one side. It moves flakes, balls and lying snow.',
    more: 'Negative blows left, positive right. A breeze only tilts flakes. From about 100 balls roll, and a gale strips snow.',
    low: -250,
    high: 250,
  },
  gustiness: {
    label: 'Gusts',
    short: 'How uneven the wind is.',
    more: 'At 0 the wind is steady. Gusts can be seen crossing the page. In still air it only lets the flakes wander a little.',
    low: 0,
    high: 2,
  },
  storm: {
    label: 'Storm',
    short: 'More flakes, faster piling and strong wind, all at once.',
    more: 'At 1 there are five times the flakes and the pile grows three times as fast, while wind scours it off. It gets up in about two seconds.',
    low: 0.1,
    high: 1,
  },
  drift: {
    label: 'Drifting',
    short: 'How much the wind moves lying snow.',
    more: 'Heaps wander downwind, snow skates along them and streams off edges, and a steady wind brings more from beyond the page. Needs a fair wind. At 0 lying snow ignores it.',
    low: 0,
    high: 3,
  },
  airDrag: {
    label: 'Air drag',
    short: 'How strongly air slows balls and wind pushes balls and crumbs.',
    more: 'Small balls feel it more than big ones. At 0 balls and crumbs fly as in empty space and ignore the wind.',
    low: 0,
    high: 20,
  },
  timeScale: {
    label: 'Time',
    short: 'Speed of the whole scene.',
    more: 'Below 1× is slow motion, good for watching a ball break. At 0 nothing moves, not even what you drag.',
    low: 0.2,
    high: 2.5,
  },
  theme: {
    label: 'Theme',
    short: 'Snow colors for a dark or a light page.',
    more: '"auto" looks at the background behind the snow. "dark" gives off-white snow, "light" a bluish one.',
    low: 'dark',
    high: 'light',
  },
  reducedMotion: {
    label: 'Reduced motion',
    short: 'What to do for visitors who ask for less motion.',
    more: '"respect" hides falling flakes, gusts and spray for them. Lying snow still shows and responds to touch, and a nudged snowman settles without swaying.',
  },
};

/** The name of each preset as a picker shows it, and one line about it. */
export const PRESET_HELP: Record<PresetName, { label: string; short: string }> = {
  'claude-style': { label: 'Claude-style', short: 'Calm snow, after the holiday snow on claude.ai.' },
  realistic: { label: 'Realistic', short: 'A breeze, big flakes and brittle snowballs.' },
  blizzard: { label: 'Blizzard', short: 'A driving storm that builds drifts while you watch.' },
  'dry-powder': { label: 'Dry powder', short: 'Fine, loose snow that sprays and hardly sticks.' },
  'wet-snow': { label: 'Wet packing snow', short: 'Fat flakes and heavy snow, made for snowmen.' },
  moon: { label: 'Moon', short: 'Grey dust, one sixth gravity and no air.' },
  bouncy: { label: 'Bouncy', short: 'Pink snowballs like rubber, and nothing sticks.' },
  quiet: { label: 'Quiet background', short: 'Just a background: not touchable, very light.' },
  ice: { label: 'Ice', short: 'Slippery: balls glide far, and still grow in snow.' },
  heavy: { label: 'Heavy world', short: 'Strong gravity: everything lands hard.' },
  'slow-motion': { label: 'Slow motion', short: 'The same physics at a third of the speed.' },
  sand: { label: 'Sand', short: 'Dry desert sand that runs, drifts and never sticks.' },
  blossom: { label: 'Blossom', short: 'Cherry blossom that sways down onto pale pink heaps.' },
  embers: { label: 'Embers', short: 'Glowing sparks over soft grey ash.' },
};
