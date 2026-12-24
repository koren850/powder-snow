/** Which scene shows each setting, and with which two values. */
import { SETTING_HELP, type Settings } from 'powder-snow/settings';
import type { SceneDefinition } from './stage';

export interface Demo {
  scene: SceneDefinition;
  low: Settings[keyof Settings];
  high: Settings[keyof Settings];
  note?: string; // what the viewer should look for, or what is being pretended
}

const FULL_TURN = 2 * Math.PI;
/** Goes from 0 to 1 and back once every `period` seconds. */
const swing = (seconds: number, period: number) => 0.5 - 0.5 * Math.cos((seconds / period) * FULL_TURN);
/** 0 before `from`, 1 after `to`, smooth between. */
function ramp(from: number, to: number, seconds: number): number {
  const share = Math.min(1, Math.max(0, (seconds - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

/** Seconds of piling that lay nothing yet: the first snow settles on an element after this long. */
const FIRST_SNOW_AFTER = 14;

const flakes: SceneDefinition = {
  seconds: 12,
  fillsPage: true,
  settings: { amount: 6, flakeSize: 1.7, growth: 0, startDepth: 8 },
};
const bigFlakes: SceneDefinition = { ...flakes, settings: { ...flakes.settings, flakeSize: 3 } };
const flakeTrails: SceneDefinition = {
  seconds: 9,
  fillsPage: true,
  ledge: false,
  trail: 'smear',
  settings: { amount: 4, flakeSize: 2.2 },
};

const growing: SceneDefinition = {
  seconds: 5,
  settings: { amount: 3 },
  start: ({ snow }) => snow.pile(FIRST_SNOW_AFTER / 60),
};

const deepOnLedge: SceneDefinition = { seconds: 8, settings: { growth: 0 }, start: ({ snow }) => snow.pile(0) };
const fullLedge: SceneDefinition = { ...deepOnLedge, settings: {}, start: ({ snow }) => snow.pile(40) };
const fullGround: SceneDefinition = { seconds: 8, ledge: false, ground: true, start: ({ snow }) => snow.pile(60) };

const startingSnow: SceneDefinition = { seconds: 8, settings: { growth: 0, amount: 2 } };

/** Snow is poured onto one spot; the heap it makes is as steep as the snow allows. */
const pouring: SceneDefinition = {
  seconds: 7,
  settings: { growth: 0, amount: 0, toughness: 0.2, spray: 0 },
  frame(actor, seconds) {
    for (let index = 0; index < 30; index++) {
      actor.once(`ball ${index}`, 0.1 + index * 0.13, seconds, () =>
        actor.snow.addBall({ x: actor.width / 2, radius: 6, velocity: { x: 0, y: 900 } }),
      );
    }
  },
};

const winterScene: SceneDefinition = {
  seconds: 30,
  settings: { startDepth: 30, amount: 3, growth: 0 },
  start({ snow, width }) {
    snow.addSnowman({ x: width * 0.32, size: 1.1 });
    snow.addBall({ x: width * 0.72, radius: 19 });
  },
};

const snowman: SceneDefinition = {
  seconds: 30,
  settings: { startDepth: 8, growth: 0, maxRadius: 60, amount: 2 },
  start: ({ snow, width }) => void snow.addSnowman({ x: width / 2, size: 1.5 }),
};
const scarfCloseUp: SceneDefinition = { ...snowman, closeUp: { zoom: 1.9, x: 0.5, y: 0.34 } };
const noseCloseUp: SceneDefinition = { ...snowman, closeUp: { zoom: 3, x: 0.52, y: 0.26 } };

/** A press in deep snow, then the ball is rolled from side to side along the ledge. */
const rollThroughSnow: SceneDefinition = {
  seconds: 6,
  settings: { startDepth: 32, growth: 0 },
  frame(actor, seconds) {
    const at = actor.width * (0.18 + 0.64 * swing(Math.max(0, seconds - 0.4), 3));
    actor.once('press', 0.2, seconds, () => actor.press(actor.width * 0.18, actor.floor - 14));
    if (seconds > 0.4) actor.point(at, actor.floor - 12);
  },
};

const slidingBall: SceneDefinition = {
  seconds: 4,
  trail: 'strobe',
  settings: { startDepth: 6, growth: 0, rollingDrag: 3.5, amount: 0 },
  start: ({ snow }) => void snow.addBall({ x: 24, radius: 12, velocity: { x: 150, y: 0 } }),
};

const rollingBall: SceneDefinition = {
  ...slidingBall,
  settings: { growth: 0, amount: 0 },
  start: ({ snow, ledge }) => void snow.addBall({ x: 26, on: ledge, radius: 13, velocity: { x: 135, y: 0 } }),
};

/** Balls let go from a height at the same moment. */
function dropping(settings: Partial<Settings>, height: number): SceneDefinition {
  return {
    seconds: 4,
    trail: 'strobe',
    settings: { growth: 0, amount: 0, ...settings },
    start(actor) {
      const fall = Math.min(height, actor.floor - 20);
      actor.perch(actor.width * 0.33, fall, 13);
      actor.perch(actor.width * 0.67, fall, 9);
    },
    frame: (actor, seconds) => actor.once('drop', 0.5, seconds, () => actor.dropPerched()),
  };
}

const bouncing: SceneDefinition = {
  seconds: 4,
  trail: 'strobe',
  settings: { growth: 0, amount: 0, toughness: 5 },
  start: ({ snow, width }) =>
    void snow.addBall({ x: width * 0.14, radius: 12, velocity: { x: width * 0.28, y: -600 } }),
};

/** Thrown down hard: a weak ball bursts into crumbs, a tough one stays whole. */
const smashing: SceneDefinition = {
  seconds: 3.5,
  settings: { growth: 0, amount: 0, startDepth: 0 },
  frame(actor, seconds) {
    for (const [index, share] of [0.22, 0.5, 0.78].entries()) {
      actor.once(`throw ${index}`, 0.4 + index * 0.35, seconds, () =>
        actor.snow.addBall({ x: actor.width * share, radius: 16, velocity: { x: 0, y: 800 } }),
      );
    }
  },
};

const tossed: SceneDefinition = {
  seconds: 3.5,
  trail: 'strobe',
  settings: { growth: 0, amount: 0, toughness: 5 },
  frame(actor, seconds) {
    actor.once('toss', 0.3, seconds, () =>
      actor.snow.addBall({ x: 14, radius: 10, velocity: { x: actor.width * 1.05, y: -640 } }),
    );
  },
};

const manyBalls: SceneDefinition = {
  seconds: 7,
  settings: { growth: 0, amount: 0, toughness: 5, stickiness: 0, snowmanFace: false },
  frame(actor, seconds) {
    for (let index = 0; index < 30; index++) {
      actor.once(`ball ${index}`, 0.1 + index * 0.08, seconds, () => {
        const x = 16 + ((index * 0.382) % 1) * (actor.width - 32);
        actor.perch(x, actor.floor - 24, 7)();
      });
    }
  },
};

const HIT_AFTER = 0.244; // s of flight; with the upward speed below, the ball arrives at the snowman's chest

/** A ball is thrown at a standing snowman, from the same distance however wide the scene is. */
const knockOver: SceneDefinition = {
  seconds: 4.5,
  settings: { startDepth: 4, growth: 0, amount: 0, toughness: 4, maxStack: 4 },
  start: ({ snow, width }) => void snow.addSnowman({ x: width * 0.66, size: 1.2 }),
  frame(actor, seconds) {
    actor.once('throw', 1, seconds, () => {
      const target = actor.width * 0.66;
      const x = Math.max(14, target - 134);
      actor.snow.addBall({ x, radius: 11, velocity: { x: (target - x) / HIT_AFTER, y: -520 } });
    });
  },
};

/** One ball after another is dropped onto the last. */
const stacking: SceneDefinition = {
  seconds: 7,
  settings: { growth: 0, amount: 0, toughness: 5, stickiness: 2.5 },
  frame(actor, seconds) {
    let below = 0; // px of stack already there
    for (let index = 0; index < 7; index++) {
      const radius = 14 - index;
      const height = below + radius + 6;
      actor.once(`ball ${index}`, 0.2 + index * 0.45, seconds, () => actor.perch(actor.width / 2, height, radius)());
      below += 1.7 * radius;
    }
  },
};

/** The pointer passes through deep snow without pressing. */
const digging: SceneDefinition = {
  seconds: 3.5,
  settings: { startDepth: 42, growth: 0, amount: 0 },
  frame(actor, seconds) {
    if (seconds < 0.2) return;
    const x = actor.width * (0.04 + 0.92 * ramp(0.4, 2.2, seconds));
    actor.point(x, actor.floor - 22);
  },
};

const spraying: SceneDefinition = {
  ...digging,
  settings: { startDepth: 42, growth: 0, amount: 0, wind: 150, gustiness: 0, drift: 0 },
};
const digThroughFlakes: SceneDefinition = { ...digging, settings: { startDepth: 42, growth: 0, amount: 5 } };

const waving: SceneDefinition = {
  seconds: 12,
  ledge: false,
  trail: 'smear',
  settings: { amount: 8, flakeSize: 2, gustiness: 0 },
  frame(actor, seconds) {
    actor.point(actor.width * (0.12 + 0.76 * swing(seconds, 1.1)), actor.height * 0.5);
  },
};

/** A ball is picked from the snow, lifted and swung from side to side faster than a weak hand can follow. */
const swinging: SceneDefinition = {
  seconds: 7,
  settings: { startDepth: 34, growth: 0, amount: 0, toughness: 5 },
  frame(actor, seconds) {
    const start = actor.width / 2;
    actor.once('press', 0.1, seconds, () => actor.press(start, actor.floor - 16));
    if (seconds < 1) return;
    const lifted = ramp(1, 1.5, seconds);
    const sideways = Math.sin(Math.max(0, seconds - 1.5) * FULL_TURN * 0.9) * actor.width * 0.36;
    actor.point(start + sideways, actor.floor - 16 - lifted * actor.height * 0.45);
  },
};

const windy: SceneDefinition = {
  seconds: 8,
  fillsPage: true,
  trail: 'smear',
  settings: { amount: 6, flakeSize: 1.8, growth: 0, startDepth: 26, gustiness: 0, drift: 2 },
};
/** Flakes fall fast enough for the slant of their paths to show how strong the wind is at each moment. */
const gusty: SceneDefinition = {
  ...windy,
  ledge: false,
  settings: { amount: 4, flakeSize: 2.2, wind: 150, fallSpeed: 6, flutter: 0 },
};
const drifting: SceneDefinition = {
  seconds: 7,
  settings: { wind: 300, growth: 0, startDepth: 34, gustiness: 0, amount: 1 },
};

const SCENES: Record<keyof Settings, SceneDefinition> = {
  amount: flakes,
  flakeSize: flakes,
  fallSpeed: flakeTrails,
  flutter: flakeTrails,
  flakeOpacity: bigFlakes,
  flakeColor: bigFlakes,
  emoji: { ...flakes, settings: { ...flakes.settings, flakeSize: 3.5 } },
  growth: growing,
  surfaceDepth: fullLedge,
  groundDepth: fullGround,
  startDepth: startingSnow,
  steepness: pouring,
  cling: fullLedge,
  compaction: dropping({ startDepth: 40 }, 130),
  snowColor: winterScene,
  shading: winterScene,
  pickup: rollThroughSnow,
  rollingDrag: rollingBall,
  friction: slidingBall,
  bounce: dropping({ toughness: 5 }, 130),
  toughness: smashing,
  maxRadius: { ...rollThroughSnow, settings: { startDepth: 40, growth: 0, pickup: 1 } },
  maxBalls: manyBalls,
  stickiness: knockOver,
  maxStack: stacking,
  snowmanFace: snowman,
  scarfColor: scarfCloseUp,
  noseColor: noseCloseUp,
  interactive: digging,
  ploughSize: digging,
  gripStrength: swinging,
  spray: spraying,
  mouseWind: waving,
  gravity: dropping({}, 105),
  wind: windy,
  gustiness: gusty,
  storm: flakeTrails,
  drift: drifting,
  airDrag: tossed,
  timeScale: bouncing,
  theme: winterScene,
  reducedMotion: digThroughFlakes,
};

/** Values that show the difference better in a small scene than the ones in the help texts. */
const VALUES: Partial<Record<keyof Settings, Pick<Demo, 'low' | 'high'>>> = {
  amount: { low: 0.5, high: 10 },
  surfaceDepth: { low: 0.3, high: 1.6 },
  groundDepth: { low: 0.1, high: 2.5 },
  startDepth: { low: 0, high: 40 },
  friction: { low: 0, high: 1.5 },
  maxRadius: { low: 14, high: 60 },
  interactive: { low: false, high: true },
  reducedMotion: { low: 'respect', high: 'ignore' },
};

const NOTES: Partial<Record<keyof Settings, string>> = {
  friction: 'Both balls get the same push.',
  interactive: 'The orange dot is the pointer.',
  ploughSize: 'The orange dot is the pointer.',
  gripStrength: 'Watch how far the ball trails the orange dot.',
  mouseWind: 'The orange dot is a fast pointer.',
  timeScale: 'The same throw in both.',
  reducedMotion: 'As seen by a visitor who asks for less motion.',
};

export function demoFor(name: keyof Settings): Demo {
  const help = SETTING_HELP[name];
  const values = VALUES[name] ?? { low: help.low as Demo['low'], high: help.high as Demo['high'] };
  return { scene: SCENES[name], ...values, note: NOTES[name] };
}

/**
 * The settings one side of a demo runs with. Looks chosen on the page are kept; everything else starts from the
 * defaults, so that the one setting is all that differs.
 */
export function demoSettings(
  name: keyof Settings,
  value: Demo['low'],
  scene: SceneDefinition,
  page: Readonly<Settings>,
  dark: boolean,
): Partial<Settings> {
  const { snowColor, flakeColor, scarfColor, noseColor, shading, theme } = page;
  const look = { snowColor, flakeColor, scarfColor, noseColor, shading, theme };
  if (theme === 'auto') look.theme = dark ? 'dark' : 'light';
  // A visitor who presses Play has asked to see the motion.
  const settings = { ...look, reducedMotion: 'ignore' as const, ...scene.settings, [name]: value };
  // What "respect" takes away, done here because the visitor looking at the demo may not ask for less motion.
  if (name === 'reducedMotion' && value === 'respect') Object.assign(settings, { amount: 0, spray: 0, gustiness: 0 });
  return settings;
}
