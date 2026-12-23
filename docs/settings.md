# Settings

Generated from `packages/powder-snow/src/settings/` by `npm run docs`. Do not edit by hand.

A `×` setting is a multiplier: 1 is the normal behaviour.

## Falling snow

| Setting | Values | Default | What it does |
|---|---|---|---|
| `amount` | 0 to 10 (step 0.1) × | `1` | How many flakes are in the air. At 0 there are none. 1× is a calm, sparse snowfall. A storm adds more on top. |
| `flakeSize` | 0.3 to 12 (step 0.1) × | `1` | How big each flake is drawn. Changes the look, not how flakes move. Raise it when you use an emoji, or it is too small to see. |
| `fallSpeed` | 0 to 10 (step 0.1) × | `1` | How fast flakes come down. Big flakes always fall faster than small ones, which gives depth. At 0 only the wind moves them. |
| `flutter` | 0 to 12 (step 0.5) × | `1` | How much flakes sway from side to side. At 0 they fall in straight lines. High values look like big, light flakes on a calm day. |
| `flakeOpacity` | 0.1 to 1.5 (step 0.05) × | `1` | How solid or see-through flakes look. Low values fade the flakes into the background. |
| `flakeColor` | CSS colour | `""` | Color of the falling flakes. Leave empty to follow the theme. Does not change emoji flakes or lying snow. |
| `emoji` | up to 8 characters | `""` | Draw an emoji or a letter instead of flakes. Type or paste one. Leave empty for snow. Try a flake size of about 5×. |

## Lying snow

| Setting | Values | Default | What it does |
|---|---|---|---|
| `growth` | 0 to 200 (step 1) × | `1` | How fast snow piles up. At 1× a thin layer takes about a minute and the big piles many minutes. At 0 dug snow never comes back. |
| `surfaceDepth` | 0 to 3 (step 0.1) × | `1` | How tall the snow on your elements can get. The pile grows toward this height and then stops. At 0 nothing gathers on elements. |
| `groundDepth` | 0 to 2.5 (step 0.1) × | `1` | How tall the hills at the bottom can get. The hills start after a few minutes, grow toward this height and then stop. At 0 the ground stays bare. |
| `startDepth` | 0 to 60 (step 1) px | `0` | Snow already lying there when the page opens. At 0 the page starts bare. It never exceeds the tallest the pile can get. |
| `steepness` | 0.1 to 4 (step 0.1) × | `1` | How steep a heap can be before it slides. Low is like dry powder: heaps spread out flat. High is like wet snow: walls and heaps stay standing. |
| `snowColor` | CSS colour | `""` | Color of lying snow and snowballs. Leave empty to follow the theme. Shading is added on top, so light colors look best. |
| `shading` | 0 to 4 (step 0.1) × | `1` | How strong the shadows and grain on the snow are. At 0 the snow is flat. High values show every slope and make balls rounder. |

## Snowballs

| Setting | Values | Default | What it does |
|---|---|---|---|
| `pickup` | 0 to 1 (step 0.05) | `0.75` | How much of the snow it rolls over a ball keeps. The rest is pushed ahead into a heap. At 0 balls keep their size. |
| `rollingDrag` | 0 to 6 (step 0.1) × | `1` | How soon a rolling ball comes to rest. At 0 a ball rolls on until something stops it. High values stop it almost at once. |
| `friction` | 0 to 3 (step 0.1) × | `1` | How well balls grip what they touch. At 0 balls slide like ice without turning. At 1× they roll. |
| `bounce` | 0 to 0.9 (step 0.05) | `0` | How much speed a ball keeps when it hits something. Snow barely bounces, so the default is 0. Near 0.9 balls act like rubber; raise toughness too. |
| `toughness` | 0.2 to 5 (step 0.1) × | `1` | How hard a hit it takes to break a ball. Low values make balls fall apart at a touch. High values let them survive being thrown. |
| `maxRadius` | 10 to 60 (step 1) px | `32` | A ball bigger than this falls apart. Measured as the radius. A ball that rolls past it collapses into a heap. |
| `maxBalls` | 1 to 100 (step 1) | `12` | How many balls can exist at once. Over the limit, the oldest ball breaks. |

## Snowmen

| Setting | Values | Default | What it does |
|---|---|---|---|
| `stickiness` | 0 to 6 (step 0.1) × | `1` | How strongly stacked balls freeze together. Joints get stronger in the first second and break when pulled or bent too hard. At 0 nothing sticks. |
| `maxStack` | 1 to 12 (step 1) | `3` | How many balls can be stacked. One more than this and the whole stack collapses. |
| `snowmanFace` | true or false | `true` | Stacked balls get eyes, a nose and a scarf. Turn it off to keep stacks as plain balls. |
| `scarfColor` | CSS colour | `"#c8493b"` | Color of the scarf. Seen on snowmen, when the face is on. |
| `noseColor` | CSS colour | `"#dd7a50"` | Color of the carrot nose. Seen on snowmen, when the face is on. |

## Pointer

| Setting | Values | Default | What it does |
|---|---|---|---|
| `interactive` | true or false | `true` | Whether visitors can push the snow and make balls. Turn it off for snow that is only decoration. The page then gets no pointer listeners. |
| `ploughSize` | 0 to 4 (step 0.1) × | `1` | How wide and deep the pointer digs. At 0 the pointer passes through snow without moving it. Balls can still be picked up. |
| `gripStrength` | 0.1 to 4 (step 0.1) × | `1` | How firmly the pointer holds a ball. A weak hand lags behind, more so with heavy balls. A strong one follows at once and throws harder. |
| `spray` | 0 to 8 (step 0.1) × | `1` | How much snow flies up when you dig. At 0 all dug snow stays on the ground. Flying crumbs drift with the wind and land again. |
| `mouseWind` | 0 to 4 (step 0.1) × | `1` | How hard a fast pointer blows the flakes around. A quick swipe leaves a short gust that fades in under a second. At 0 flakes ignore the pointer. |

## World

| Setting | Values | Default | What it does |
|---|---|---|---|
| `gravity` | 0.05 to 3 (step 0.05) × | `1` | How strongly balls and crumbs are pulled down. Low feels like the Moon: slow, high arcs and soft landings. High makes falls hard enough to break balls. |
| `wind` | -300 to 300 (step 10) px/s | `0` | Wind from one side. It moves flakes, balls and lying snow. Negative blows left, positive blows right. A breeze moves nothing heavy; a gale rolls small balls. |
| `gustiness` | 0 to 2 (step 0.1) × | `1` | How uneven the wind is. At 0 the wind is perfectly steady. Gusts can be seen crossing the page. |
| `storm` | 0 to 1 (step 0.05) | `0` | More flakes, faster piling and strong wind, all at once. At 0 it is a normal day. The storm wind blows the same way as the wind setting. |
| `drift` | 0 to 4 (step 0.1) × | `1` | How much the wind moves lying snow. Mounds wander downwind and drifts form behind things. At 0 lying snow ignores the wind. |
| `airDrag` | 0 to 20 (step 0.5) × | `1` | How strongly air slows balls and wind pushes balls and crumbs. Small balls feel it more than big ones. At 0 balls and crumbs fly as in a vacuum and ignore the wind. |
| `timeScale` | 0 to 4 (step 0.1) × | `1` | Speed of the whole scene. Below 1× is slow motion, good for watching a ball break. At 0 everything stands still. |
| `theme` | auto, dark, light | `"auto"` | Snow colors for a dark or a light page. "auto" looks at the background behind the snow. "dark" gives off-white snow for dark pages. |
| `reducedMotion` | respect, ignore | `"respect"` | What to do for visitors who ask for less motion. "respect" hides falling flakes, gusts and spray for them. Lying snow still shows and can be touched. |

## Presets

- `claude-style`: Calm snow, after the holiday snow on claude.ai. The defaults.
- `realistic`: A light gusty breeze and brittle snow. Changes: amount 1.6, wind 60, gustiness 1.3, growth 2, startDepth 6, toughness 0.8, bounce 0.05, stickiness 1.3, maxStack 5, maxBalls 30.
- `blizzard`: A storm that builds drifts while you watch. Changes: amount 6, fallSpeed 1.6, flutter 1.5, wind 120, storm 0.8, gustiness 1.5, growth 4, drift 1.5, startDepth 14.
- `dry-powder`: Light snow that sprays and hardly sticks. Changes: steepness 0.4, pickup 0.5, stickiness 0.2, toughness 0.5, drift 2.5, wind 50, spray 3, ploughSize 1.3, flakeSize 0.8, fallSpeed 0.7, startDepth 12.
- `wet-snow`: Heavy snow, made for snowmen. Changes: steepness 2.2, stickiness 3, toughness 1.8, rollingDrag 1.5, drift 0.2, spray 0.4, fallSpeed 1.5, flakeSize 1.4, maxStack 5, startDepth 18.
- `moon`: One sixth gravity and no air. Changes: gravity 0.17, airDrag 0, gustiness 0, drift 0, flutter 0, fallSpeed 0.35, mouseWind 0, spray 2, startDepth 14.
- `bouncy`: Snowballs like rubber balls. Changes: bounce 0.8, toughness 5, friction 1.4, rollingDrag 0.3, stickiness 0, maxBalls 30, startDepth 10.
- `quiet`: Background only, lowest CPU. Changes: interactive false, amount 0.6, growth 0.5, gustiness 0.4, drift 0, mouseWind 0, groundDepth 0.
