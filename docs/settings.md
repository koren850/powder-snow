# Settings

Generated from `packages/powder-snow/src/settings/` by `npm run docs`. Do not edit by hand.

A `×` setting is a multiplier: 1 is the normal behaviour.

## Falling snow

| Setting | Values | Default | What it does |
|---|---|---|---|
| `amount` | 0 to 10 (step 0.1) × | `1` | How many flakes are in the air. 1× is a calm, sparse snowfall. At 0 no new ones come. Flakes are only for show: the pile grows by itself. |
| `flakeSize` | 0.5 to 12 (step 0.1) × | `1` | How big each flake is drawn. Changes the look, not how flakes move. Raise it to about 3× or more when you use an emoji. |
| `fallSpeed` | 0 to 10 (step 0.1) × | `1` | How fast flakes come down. Big flakes always fall faster than small ones, which gives depth. At 0 they hang in the air and only drift. |
| `flutter` | 0 to 12 (step 0.5) × | `1` | How much flakes sway from side to side. At 0 they fall without swaying. High values look like big, light flakes on a still day. |
| `flakeOpacity` | 0.2 to 1.5 (step 0.05) × | `1` | How solid or see-through flakes look. Low values fade the flakes into the background. |
| `flakeColor` | CSS colour | `""` | Color of the falling flakes. Leave empty to follow the theme. Does not change lying snow, or emoji that have colors of their own. |
| `emoji` | up to 8 characters | `""` | Draw an emoji instead of flakes. Type or paste one; empty means snow. Letters and plain symbols take the flake color. |

## Lying snow

| Setting | Values | Default | What it does |
|---|---|---|---|
| `growth` | 0 to 100 (step 0.5) × | `1` | How fast snow piles up. At 1× the first snow settles after some 17 seconds and big piles take many minutes. At 0 nothing more is added. |
| `surfaceDepth` | 0 to 3 (step 0.1) × | `1` | How tall the snow on your elements can get. 1× is up to about 85 px, less near the ends. At 0 nothing more gathers. Lowering it removes no snow. |
| `groundDepth` | 0 to 2.5 (step 0.1) × | `1` | How tall the hills at the bottom can get. Hills start after about 8 minutes and never fill more than about a third of the page. At 0 none grow. |
| `startDepth` | 0 to 60 (step 1) px | `0` | Snow that is already there at the start. At 0 the page starts bare. Raising it later adds snow, lowering it removes none. Never more than a pile can hold. |
| `steepness` | 0.2 to 4 (step 0.1) × | `1` | How steep a heap can be before it slides. Low is like dry powder: heaps spread flat and the wind lifts them. High is like wet snow: walls stay standing. |
| `snowColor` | CSS colour | `""` | Color of lying snow, snowballs and crumbs. Leave empty to follow the theme. Shading is added on top, so light colors look best. |
| `cling` | 0 to 3 (step 0.1) × | `0` | How well snow that has lain a while holds together. At 0 it is loose grains. Higher, cut walls stand crisp until they break off as blocks, narrow things wear tall loaves of snow, and lips hang on ends until they drop. |
| `compaction` | 0 to 3 (step 0.1) | `0` | How far snow gives way when balls press it. At 0 balls rest on top. Higher, they press craters and grooves into the snow, and deep snow saves what falls into it. |
| `shading` | 0 to 4 (step 0.1) × | `1` | How strong the shadows and grain on the snow are. At 0 the snow is one flat color. High values show every slope and make balls look rounder. |

## Snowballs

| Setting | Values | Default | What it does |
|---|---|---|---|
| `pickup` | 0 to 1 (step 0.05) | `0.75` | How much of the snow it rolls over a ball keeps. The rest is pushed into a heap. A ball rolling by itself keeps more: all of it from 0.75 up. At 0 rolling adds nothing, but pressing and holding still packs snow on, and only that makes a ball. |
| `rollingDrag` | 0 to 6 (step 0.1) × | `1` | How soon a rolling ball comes to rest. At 0 a ball rolls on until something stops it. High values stop it almost at once. |
| `friction` | 0 to 3 (step 0.1) × | `1` | How well balls grip what they touch. At 0 balls slide like ice without turning. At 1× they grip and roll. |
| `bounce` | 0 to 0.9 (step 0.05) | `0` | How much speed a ball keeps when it hits something. Snow barely bounces, so the default is 0. Near 0.9 balls act like rubber; raise toughness too. |
| `toughness` | 0.2 to 5 (step 0.1) × | `1` | How hard a hit it takes to break a ball. Low values make balls fall apart at a touch. High values let them survive being thrown. |
| `maxRadius` | 10 to 60 (step 1) px | `32` | The size at which a ball stops growing. Measured as the radius. Lower it under the size of a ball and that ball falls apart, unless it is held. |
| `maxBalls` | 1 to 100 (step 1) | `12` | How many balls can exist at once. Snowmen count too. Over the limit, the oldest loose ball falls apart, or the head of the oldest snowman if none lies loose. |

## Snowmen

| Setting | Values | Default | What it does |
|---|---|---|---|
| `stickiness` | 0 to 6 (step 0.1) × | `1` | How strongly snow clings to snow. A ball set gently on another freezes to it, and a hard knock breaks them apart. At 0 nothing sticks and every stack falls apart. Above 1× a broken ball leaves big lumps, and some of it stays on walls. |
| `maxStack` | 1 to 12 (step 1) | `3` | How many balls can be stacked. A ball put on top of a full stack rolls off. At 1 nothing can be stacked, so there are no snowmen. |
| `snowmanFace` | true or false | `true` | Stacked balls get eyes, a nose, arms and a scarf. Turn it off to keep stacks as plain balls. |
| `scarfColor` | CSS colour | `"#d9775a"` | Color of the scarf. Seen on snowmen, when the face is on. |
| `noseColor` | CSS colour | `"#d9775a"` | Color of the carrot nose. Seen on snowmen, when the face is on. |

## Pointer

| Setting | Values | Default | What it does |
|---|---|---|---|
| `interactive` | true or false | `true` | Whether visitors can push the snow and make balls. Turn it off for snow that is only decoration. The page then gets no pointer listeners. |
| `ploughSize` | 0 to 4 (step 0.1) × | `1` | How wide and deep the pointer digs. At 0 the pointer no longer digs. You can still pick up snow and balls. |
| `gripStrength` | 0.1 to 4 (step 0.1) × | `1` | How firmly the pointer holds a ball. A weak hand lags behind, more so with heavy balls. A strong one follows at once and throws harder. |
| `spray` | 0 to 6 (step 0.1) × | `1` | How much snow flies up when you dig. At 0 all dug snow stays where it is pushed. A faster swipe throws more; at 6× a quick one throws nearly all of it. |
| `mouseWind` | 0 to 4 (step 0.1) × | `1` | How hard a fast pointer blows the flakes around. A quick swipe leaves a short gust that fades in under a second. At 0 flakes ignore the pointer. |

## World

| Setting | Values | Default | What it does |
|---|---|---|---|
| `gravity` | 0.05 to 3 (step 0.01) × | `1` | How strongly balls and crumbs are pulled down. Low feels like the Moon: slow, high arcs and soft landings. High makes falls hard enough to break balls. |
| `wind` | -300 to 300 (step 10) px/s | `0` | Wind from one side. It moves flakes, balls and lying snow. Negative blows left, positive right. A breeze only tilts flakes. From about 100 balls roll, and a gale strips snow. |
| `gustiness` | 0 to 2 (step 0.1) × | `1` | How uneven the wind is. At 0 the wind is steady. Gusts can be seen crossing the page. In still air it only lets the flakes wander a little. |
| `storm` | 0 to 1 (step 0.05) | `0` | More flakes, faster piling and strong wind, all at once. At 1 there are five times the flakes and the pile grows three times as fast, while wind scours it off. It gets up in about two seconds. |
| `drift` | 0 to 4 (step 0.1) × | `1` | How much the wind moves lying snow. Heaps wander downwind, snow skates along them and streams off edges, and a steady wind brings more from beyond the page. Needs a fair wind. At 0 lying snow ignores it. |
| `airDrag` | 0 to 20 (step 0.5) × | `1` | How strongly air slows balls and wind pushes balls and crumbs. Small balls feel it more than big ones. At 0 balls and crumbs fly as in empty space and ignore the wind. |
| `timeScale` | 0 to 4 (step 0.1) × | `1` | Speed of the whole scene. Below 1× is slow motion, good for watching a ball break. At 0 nothing moves, not even what you drag. |
| `theme` | auto, dark, light | `"auto"` | Snow colors for a dark or a light page. "auto" looks at the background behind the snow. "dark" gives off-white snow, "light" a bluish one. |
| `reducedMotion` | respect, ignore | `"respect"` | What to do for visitors who ask for less motion. "respect" hides falling flakes, gusts and spray for them. Lying snow still shows and responds to touch, and a nudged snowman settles without swaying. |

## Presets

- `claude-style`: Calm snow, after the holiday snow on claude.ai. The defaults.
- `realistic`: A breeze, big flakes and brittle snowballs. Changes: amount 2.2, flakeSize 1.4, fallSpeed 1.8, flutter 2, wind 30, gustiness 1.5, growth 2, startDepth 10, shading 1.2, toughness 0.8, bounce 0.05, stickiness 1.3, maxStack 5, maxBalls 30, compaction 1, cling 1.
- `blizzard`: A driving storm that builds drifts while you watch. Changes: amount 6, flakeSize 1.2, fallSpeed 2, flutter 2, wind 120, storm 0.7, gustiness 1.1, growth 2, startDepth 16, compaction 1.
- `dry-powder`: Fine, loose snow that sprays and hardly sticks. Changes: amount 2.5, flakeSize 0.7, fallSpeed 0.6, flutter 3, wind 30, drift 1.2, steepness 0.7, startDepth 22, pickup 0.4, stickiness 0.2, toughness 0.5, spray 5, ploughSize 1.5, compaction 2.
- `wet-snow`: Fat flakes and heavy snow, made for snowmen. Changes: amount 0.8, flakeSize 2.4, fallSpeed 2.2, flutter 0.5, steepness 2, startDepth 26, shading 1.2, pickup 0.95, stickiness 3, toughness 1.8, rollingDrag 1.5, drift 0.2, spray 0.3, maxStack 5, compaction 0.6, cling 2.
- `moon`: Grey dust, one sixth gravity and no air. Changes: gravity 0.17, airDrag 0, gustiness 0, drift 0, flutter 0, fallSpeed 0.3, flakeSize 1.6, amount 0.5, mouseWind 0, spray 3, startDepth 20, compaction 1.5, snowColor "#c3c3ca", shading 1.4, maxStack 6.
- `bouncy`: Pink snowballs like rubber, and nothing sticks. Changes: bounce 0.8, toughness 5, friction 1.4, rollingDrag 0.3, stickiness 0, maxBalls 30, startDepth 10, snowColor "#ffdbe7", flakeColor "#ffb8d0", flakeSize 1.8.
- `quiet`: Just a background: not touchable, very light. Changes: interactive false, amount 0.5, flakeOpacity 0.7, growth 0.5, startDepth 8, gustiness 0.4, drift 0, mouseWind 0, groundDepth 0.
- `ice`: Slippery: balls glide far, and still grow in snow. Changes: friction 0.1, rollingDrag 0.2, bounce 0.1, toughness 3, growth 0.5, snowColor "#cfe6f5".
- `heavy`: Strong gravity: everything lands hard. Changes: gravity 2.5, fallSpeed 2.5, flutter 0.5, toughness 1.4, startDepth 20, compaction 2.
- `slow-motion`: The same physics at a third of the speed. Changes: timeScale 0.3, amount 2, flakeSize 1.8, startDepth 24, spray 4, toughness 0.6.
- `sand`: Dry desert sand that runs, drifts and never sticks. Changes: amount 3, flakeColor "#e3c48f", snowColor "#d8b47a", wind 70, drift 2, steepness 0.8, startDepth 24, stickiness 0, toughness 0.3, spray 3, compaction 1.
- `blossom`: Cherry blossom that sways down onto pale pink heaps. Changes: emoji "🌸", flakeSize 2, amount 0.2, fallSpeed 1.4, flutter 8, wind 20, startDepth 12, snowColor "#f9dbe4".
- `embers`: Glowing sparks over soft grey ash. Changes: amount 1.5, flakeSize 1.8, flakeOpacity 1.5, fallSpeed 0.6, flutter 6, flakeColor "#ff9447", snowColor "#a39d98", steepness 0.7, startDepth 16, stickiness 0.3, toughness 0.5, spray 4, compaction 2.
