# powder-snow architecture

This is the contract for the library: what it promises to users, how the code is split, and the exact shapes that
modules share. If code and this page disagree, fix one of them in the same change.

The `claude-style` preset recreates the holiday snow on claude.ai, designed by Anthropic. This project is unofficial,
and not affiliated with or endorsed by Anthropic. What it must look like is in
[claude-style-behaviour.md](claude-style-behaviour.md).

## 1. The whole thing in one picture

```
page/          where the canvas lives, which elements take part, the frame loop   (browser)
render/        reads the world and draws it, never changes it                     (browser)
interaction/   listen, mouse, touch: browser events    hand, snow-grab: what they do
world.ts       owns all state and runs one fixed step
physics/       balls, contacts, bonds          physics/air/: wind, flakes, crumbs
snow/          the lying snow
settings/      every setting and preset, described once
model.ts math.ts geometry.ts errors.ts        shared data shapes and small helpers
```

All paths are inside `packages/powder-snow/src/`.

Five rules:

1. Nothing under `physics/`, `snow/`, `settings/`, `world.ts` or `interaction/hand.ts` touches the DOM.
2. A contact never adds energy.
3. No loose snow is ever inside a ball.
4. Snow is only created or destroyed in the places listed in section 6.6.
5. The same seed and the same number of steps give the same result on every screen.

## 2. Public API

### 2.1 Types (`api/types.ts`, exported by `index.ts`)

```ts
export function createSnow(options?: SnowOptions): Snow;

/** A CSS selector, an element, or a list of both. */
export type ElementList = string | Element | ReadonlyArray<string | Element>;

export interface SnowOptions {
  target?: string | HTMLElement; // where the snow lives. Default: the whole page
  surfaces?: ElementList; // snow lands on these and balls hit them
  solids?: ElementList; // balls hit these, no snow gathers
  ground?: boolean; // snow at the bottom of the target. Default true
  preset?: PresetName; // default 'claude-style'
  settings?: Partial<Settings>; // changes on top of the preset
  zIndex?: number; // default 9999 for a page, 1 inside an element
  seed?: number; // fixes swells, gusts and flakes. Default random
}

export interface Snow {
  readonly settings: Readonly<Settings>;
  readonly preset: PresetName; // the last preset applied
  readonly running: boolean; // false when paused, destroyed or on a server
  set(changes: Partial<Settings>): void; // keeps snow and balls
  usePreset(name: PresetName): void; // defaults plus preset; drops earlier changes
  addBall(options?: BallOptions): boolean; // false: no room for it
  addSnowman(options?: SnowmanOptions): boolean;
  pile(minutes: number): void; // lying snow as if this much time had passed, 0 to 120
  cover(depth: number): void; // snow about this many px deep on the elements, at most what they hold (some 90 at surfaceDepth 1), and a first layer on the ground
  clear(): void; // removes lying snow, balls and crumbs
  refresh(): void; // re-read elements and sizes now
  pause(): void;
  resume(): void;
  destroy(): void; // removes canvas, listeners, observers and style changes
  on<K extends keyof SnowEvents>(name: K, handler: (event: SnowEvents[K]) => void): () => void; // returns "off"
}

export interface BallOptions {
  x?: number; // px from the target's left edge. Default: middle of what is visible
  on?: string | Element; // surface to drop onto. Default: whatever is below the top of the view
  radius?: number; // 3 to maxRadius px. Default 14
  velocity?: { x: number; y: number }; // px/s
}

export interface SnowmanOptions {
  x?: number;
  on?: string | Element;
  balls?: number; // 2 to maxStack. Default 3
  size?: number; // 0.4 to 1.5. Default 1
}

export interface SnowEvents {
  snowman: { x: number; y: number; balls: number }; // a stack of three or more first formed
  break: { x: number; y: number; radius: number; reason: BreakReason };
}
export type BreakReason = 'impact' | 'size' | 'limit' | 'stack' | 'bond';

export type PresetName =
  'claude-style' | 'realistic' | 'blizzard' | 'dry-powder' | 'wet-snow' | 'moon' | 'bouncy' | 'quiet';

export const PRESET_NAMES: readonly PresetName[];

export type SnowErrorCode =
  | 'target-not-found'
  | 'invalid-selector'
  | 'unknown-option'
  | 'unknown-setting'
  | 'unknown-preset'
  | 'invalid-value'
  | 'no-canvas';
export class SnowError extends Error {
  readonly code: SnowErrorCode;
}
export type { Settings };
```

Event and option positions are px inside the target (for a page: document coordinates).

### 2.2 Wrong input

| Input                                                            | Result                                                                  |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `target` selector matches nothing                                | throws `target-not-found`                                               |
| selector with bad syntax                                         | throws `invalid-selector`                                               |
| unknown option, setting or preset                                | throws; the message suggests the closest name                           |
| wrong type, `NaN`, `Infinity`                                    | throws `invalid-value`; the message names the key and what was expected |
| a colour the browser does not know, or one with `var()`          | throws `invalid-value` (a server can only check the form)               |
| `target` that cannot show children (`img`, `input`, `canvas`, …) | throws `invalid-value`                                                  |
| `target` element that is not on the page                         | one `console.warn`                                                      |
| number outside its range                                         | clamped, with one `console.warn` per key                                |
| `surfaces` or `solids` selector matches nothing                  | fine; it may appear later                                               |
| any call after `destroy()`                                       | does nothing (`destroy()` twice is fine)                                |
| an event handler that throws                                     | reported with `queueMicrotask`; the snow keeps running                  |

`createSnow` and `set` check everything before they change anything.

### 2.3 Servers, scripts and frameworks

- Importing touches no `window` or `document`. On a server `createSnow` checks its options and returns a `Snow` that
  does nothing.
- Package entries: `powder-snow` (ESM and types) and `powder-snow/settings` (for settings panels). A script-tag build
  sets `window.PowderSnow = { createSnow, PRESET_NAMES }`. `sideEffects: false`.
- There is no framework wrapper. In React, call `createSnow` in an effect and return `() => snow.destroy()`.

### 2.4 Elements

- Selectors are looked up inside the target. Elements passed directly are used as given.
- One `MutationObserver` marks the lists stale; they are queried again at most every 100 ms.
- A new match joins with `startDepth` of snow; while it is still opening to its full width, the snow keeps up with it.
  An element removed from the page drops its snow as crumbs, and balls on it fall.
- A hidden element (`display: none`, zero size, or scrolled out of a box that clips it) is inactive. Its snow and the
  balls resting on it wait, hidden and frozen, until it returns. Removed while hidden, it takes them along.
- An ancestor clips only what it holds: not an `absolute` or `fixed` element whose containing block is further out.
- An element in both lists is a surface. The target and its ancestors are ignored.
- If the page empties the target, the canvas is added again.

### 2.5 Several instances

No module holds changing state; each instance has its own canvas, world and listeners. A press goes to the first
instance that takes it (the innermost target). It calls `preventDefault`, and the others skip such events.

## 3. Space and surfaces

### 3.1 Coordinates and units

- World coordinates are CSS px inside the target's content, x right, y down. Scrolling never moves anything in the
  world; it only moves the view.
- Time is in seconds, speed in px/s, angles in radians (clockwise is positive).
- Snow amount is an area in px² (a side view). A ball holds its `area`, and `radius = sqrt(area / (3 π))`, never less
  than 3 px. The 3 is how much denser a packed ball is than lying snow; it gives the measured 45 px ball from 200 px
  of 25 px snow.
- Ball mass is `radius³` and inertia `0.4 · mass · radius²` (a solid sphere), so big balls resist wind and hits.

### 3.2 The canvas

One canvas, a child of the target (`body` for a page), `position: absolute`, `pointer-events: none`,
`aria-hidden`. It covers the visible part of the target plus 200 px on each side, never past the content, and is
moved there each frame. It therefore scrolls natively with the page. A `static` element target gets
`position: relative`, restored on destroy. Its styles are `!important`, so that page rules for `canvas` cannot move
or paint it. In a zoomed or scaled page or target the scale, read off the canvas in every frame, keeps it in
place. Pixel ratio is capped at 2, and follows a changing scale at most every 200 ms. Content size is read with the
canvas shrunk to zero, and the canvas is placed by measuring where `left: 0; top: 0` lands.

### 3.3 Surfaces

- Every obstacle is a rounded rectangle. The radius is the larger top corner radius, at most half the width or height.
  CSS transforms use the bounding box; rotated elements are not supported.
- A `surface` also carries a snow field. A `solid` does not.
- The ground is a surface too: id 0, top at the content height, as wide as the content. There are always side walls.
  With `ground: false`, whatever leaves the bottom is removed.
- A field has one column per 3 px, reaching 6 px past each end of an element (the soft lip). The ground ends at the
  sides of the page.
- Snow is stored relative to its surface, so it moves with the element at no cost.
- Column `i` covers `[surface.x + start + i·CELL, +CELL)`; its values are those at the middle.
- Each surface keeps its own snow. Columns hidden under another element, or with less than 4 px of room below one, do
  not grow, and growth never exceeds the room above.

### 3.4 Moving, resizing, removing

Positions are re-read after resize, mutation, scroll, `transitionend`, `refresh()` and every 500 ms; `fixed`, `sticky`
and moving elements are read every frame. All reads happen before any write.

- **Move:** every ball resting on that surface, and every ball resting or bonded on those, moves by the same amount.
  Its speed does not change. Surfaces have no speed in the physics, so a layout jump never flings or breaks anything.
- **Overlap after a move:** the ball is eased out at no more than 120 px/s and cannot break from it.
- **Width change:** the snow that balls lie in keeps its place, counted from the left end as the balls are, and only what
  is right of it is resampled by fraction of width. All of it is then scaled so the total area is unchanged.
- **A narrower page** pushes the balls past its new side back in, each stack in one piece, and what is in their way
  along with them (`physics/keep-inside.ts`). What stood past the new end of an element falls.

## 4. Physics

### 4.1 Time

`STEP = 1/60` s. Balls take 8 substeps of 1/480 s, so at the 3000 px/s speed limit a ball moves 6 px per substep.
`advance` adds the frame time (at most 0.1 s) times `timeScale` to a store, runs whole steps (at most 8, the rest is
dropped), and returns `alpha`, the fraction left over. A frame within 2 ms of a whole number of steps counts as exactly
that many, since Safari tells the time in whole ms and frames at 60 Hz would run no step or two in every third. The
store starts all but full, so that at 60 Hz a frame shows the step it has just run and not the one before. Balls and
crumbs are drawn between their last two positions, lying snow between its last two heights (`field.before`), and flakes
at `position - velocity · STEP · (1 - alpha)`.

### 4.2 Order of one step

1. Wind: advance the gusts and file which elements and slow balls cast shelter.
2. Hand: plough, gather, move the grip goal.
3. Balls, eight substeps: gravity and drag; grip; pointer push; pack snow that gives way; find contacts; bonds;
   contacts (last, so nothing is pushed through them); move; correct overlap.
4. Footprints, at the end of every substep: balls take the loose snow inside them and set the ceiling. Once per step,
   a fast ball ran up loose heaps as if they were ramps.
5. Breaking, bonding, stack and ball limits, sleeping.
6. Crumbs, then flakes, then blowing snow.
7. Snow: slide every step, drift every 2nd; grow and creep every 30th.

### 4.3 Balls and contacts

Contacts are solved with accumulated impulses.

- **Normal:** if there is a gap, the pair may close it but not cross it. If they overlap, the goal speed is zero.
- **Bounce:** `bounce · closing speed`, only above 60 px/s and above the speed of a 25 ms free fall (37.5 px/s at
  gravity 1), so resting contacts stay quiet even under heavy gravity.
- **Overlap:** beyond 0.25 px it is removed by moving positions (20 % per substep). Speed is never added.
- **Friction:** ball on ball 0.5, on snow 0.6, on an element 0.4, times `friction`.
- **Rolling resistance:** lever arm `c · radius · rollingDrag`. A resting contact (under 8 px/s) holds harder than a
  moving one, as a settled ball does.

| `c`               | moving | resting | What it gives                                                        |
| ----------------- | ------ | ------- | -------------------------------------------------------------------- |
| on snow           | 0.028  | 0.15    | low, as pickup does most of the braking; a resting ball holds 8°     |
| on a bare element | 0.02   | 0.03    | balls run on, and a gale can roll them off ledges                    |

| Constant        | Value            | Reason                                                                        |
| --------------- | ---------------- | ----------------------------------------------------------------------------- |
| `GRAVITY`       | 1500 px/s² at 1× | measured 1490                                                                 |
| `AIR` (see 4.8) | 0.003            | a 14 px ball falls at 1200 px/s after 500 px, as measured                     |
| `MAX_SPEED`     | 3000 px/s        | no tunnelling at 480 Hz                                                       |
| `BREAK_SPEED`   | 550 px/s         | a 14 px ball breaks after a fall of about 110 px; a 20 px ball survives 40 px |
| `MAX_LIFT`      | 120 px/s         | overlap is eased out without popping                                          |

Two balls under 40 px/s of each other cling while `stickiness > 0` (rolling arm `0.65 r`), so that one set on
another does not roll off before a joint forms; moving faster, `c` is 0.04. A base has a rolling arm of its whole
radius once it is flattened more than 9 %, or from the moment another ball is joined on top of it while it moves at
under 20 px/s; a base that then stands on its foot (4.6) is held by that instead. A ball resting on the highest ball a stack
may have gets neither friction nor rolling arm from it, and slides off.

**A blow crushes.** Snow that meets hard packs and locks where it met. A contact closing at over 90 px/s, and at over
0.75 of the speed it slides at (1.25 on lying snow, which gives way), is stopped at once, with friction 1 and a
rolling arm of `0.3 r` while the blow lasts. It also knocks a flat onto the ball: a rolling arm of at least `0.1 r` until it has turned
4 radians. A landing on anything but a ball does this only to a ball that has touched another since it last slept or
was held: what drops off a pile neither skids nor rolls far, and a ball tossed by itself keeps going. Nothing is
crushed under a hand, or while `stickiness` is 0. The numbers are chosen by eye and by where dumped piles come to rest.

A ball breaks when the speed change it takes in one hit exceeds
`BREAK_SPEED · toughness · (14 / radius)^0.25`. For two balls the speed change is shared by mass, so a light ball
cannot break a heavy one. Loose snow cushions a landing: use `sqrt(max(0, v² - 10000 · min(loose, radius / 2)))`.
A broken ball becomes debris that carries exactly its area (`physics/burst.ts`). Every piece starts where it was in the
round ball. In a hit ball it goes on at the ball's speed until it reaches what was hit (`air/pieces.ts`), so the near
side splashes at once and the far side comes down behind it, 1 to 4 steps later. There it is thrown off:
snow has almost no bounce, so the pieces keep 0.7 of the ball's speed along the surface and fan out along it, 0.3 to
1.25 rad off it, to their own side of the middle: the further from it, the faster, as in a jet that meets a wall, so that
the heap is highest where the ball hit. Off an upright face some of them just drop down along it. Above 900 px/s only half of the extra speed throws; the rest crushes.
Two balls that both break splash about their shared velocity; one that stands is what the other splashes on. A ball
that breaks without a hit falls apart where it is.

Debris is denser than fallen snow: it takes half the room for the same area (`HANDLED_GIVE`, section 4.12), in the air, as a lump and as
lying snow alike. So a heap is about one and a half times what was seen of the ball, and nothing swells as it lands.

| Piece | What it does                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------- |
| lumps | up to 6, at 0.7 of the fines' speed; they roll for 3 s at most and lie where they stop                            |
| fines | crumbs of about 10 px², at 0.5 to 0.8 of the impact speed; the finer, the more the air takes them            |
| patch | 0.3 of the ball, on an upright face; holds 1.5 to 3.5 s, slides and drops, all within 10 s; at most 12 |
| dust  | 10 wide motes a burst (40 in all), carrying no snow, gone within 1 s; none at spray 0                             |

The largest lump's share of the ball is `min(0.7 - 0.1 f, 2 / f²)`, at most 0.6, where `f` is the hit speed over what
the ball could stand: 0.6 at onset, 0.5 at twice it, 0.125 at four times. The next are smaller by rank, `k^-1.25`.
Nobody has measured how snowballs break; these are chosen numbers. Snow clings in proportion to `stickiness` above 1
(fully from 1.3): only then are lumps wider than 10 px and patches left, so `claude-style` breaks into small pieces
and leaves its walls clean.

A lump at rest never rises: snow that lands on it buries it, and it is drawn behind the lying snow. If what it lies on
goes away, it falls on. After 2 to 4.5 s, each in its own time, it slumps: its radius falls to a third in 1.5 s, and its
snow goes about its own width to each side. Pieces turn at 1 to 3 rad/s in the air, a rolling lump at up to 6.

At a side of the page a crumb loses its sideways speed. One that comes down there beside an element ending at that side
falls through the gap: caught by the snow over that end, it would slide off and be caught again, and build a needle.

A crumb that flies into a ball from outside glances off it. One left too slow to glance off, or drifting up from
below, passes in front, so none hangs on a ball. Snow that has hopped once and still finds no room, because balls lie
there, goes to their feet.

### 4.4 Balls on soft snow

This is what stops balls sinking into the snow or being pushed uphill. Each column has `depth`, of which `firm` has
already been pressed. The rest is `loose`.

- A free ball rests on the line through `base - depth + min(loose, sink)`, where `sink = 1 + 0.04 · radius` px.
- The floor under the ball (a push within 25° of straight up) counts even when a wall on the same side is nearer.
- Contacts are against that line: the nearest point left of the centre and the nearest right of it (at most two, so
  dips are stable). A centre below the line gets a normal straight up. Snow normals never point down.
- The end of a segment counts only where the line bends over there, so flat snow touches a ball once, under its centre.
- Bumps crumble: a ball may move into snow as steeply as 0.1 (about 6°) without being stopped, and is then eased up by
  the overlap correction. Without this a bump of half a pixel throws a fast ball into the air.
- Overlap with snow is corrected **straight up only**. If that lifts a ball by `d`, its speed is scaled by
  `sqrt(max(0, v² - 2 g d) / v²)`: the height is paid for. Of several contacts only the one that asks for most lifts,
  at 120 px/s at most, or snow closing in from two sides would raise a ball like a lift.
- **Loose snow carries, or gives way** (`bearingAt`). It carries a ball up the slope the ball is on (read over one and
  over two radii behind it, the lesser) and up 0.1 per px more, about 6°. Snow standing higher than that, in front of a
  ball or behind it, is a bank: the contacts do not see it above that line, so it neither lifts a ball nor pushes it
  back. Pressed snow always carries.
- **Ploughing:** the snow of a bank that is inside the ball is taken, and each px² of it costs speed: the push that sets
  the part not kept moving, and the work of packing it, `v² -= 2 · 100000 · area / ball area`. A ball let go in its own
  bank so goes on for about its own radius at 200 px/s and stays there. What it does not keep slides on ahead of it as
  a heap two radii wide each way.
- **Footprint:** a ball presses only the patch where it stands, down to the line that already holds it, and that
  snow becomes firm. Under a rolling ball pressing never raises the line it rests on. Elsewhere under its outline it takes loose snow but leaves a band `sink` deep (so up to about
  1.6 px of loose snow can be inside a ball). So a ball cannot dig itself down, and grows as it rolls. A held ball
  scrapes everything inside it on an element, and rolls over what it has no room for on the ground (section 4.5).
- **Snow over balls:** snow fills the room under a ball (`ceiling`, its underside). To get further it has to stand
  higher than the ball (`roof`, its top) and then lies on it: what a column holds beyond its `ceiling` is on the ball,
  and `heightOf` adds the ball under it. Growth never goes beyond the ceiling. Such snow does not push the ball, or a
  heap beside a ball would lift it out through the snow. For the same reason a ball at rest is carried by the snow round
  it and never raised by it (`bearingAt`). Only a ball that a hand drags takes along all in its way. Balls are drawn as
  far as they stick out of the snow in front of them (6.7), a held one whole.
- **Landing snow runs downhill** (`restingX`): on a face steeper than `0.89 · steepness` it goes on down to where it can
  lie, at most 600 px, and over a ball only if it stands higher than that. Without this a ball that bursts at the side
  of the page, or
  snow caught between a ball and the side, would build a spike there.
- The ball keeps the share `pickup`. A free ball rolling above 45 px/s keeps the share `pickup / 0.75`, at most all,
  so that by default it leaves no bumps in its own way. A held one, or one that ploughs, keeps `0.9 · pickup`, which
  gives the measured ball. The rest becomes a loose, round heap, or falls over the edge:
  ahead of a ball that is held or ploughs, behind one that rolls. No ball drives a bank that stands more than 90 px
  above its underside: the rest passes over it and stays behind. A ball held on an element and moving drives a bank
  before it that is shorter and steeper than the pointer's, and not dense: at most `4 + 0.24 · sqrt(area) + r / 4` px
  high. From 60 % of the largest ball's snow it keeps ever less, and at `maxRadius` nothing: a ball never grows until
  it bursts.
- Less than 0.1 px² of rest stays with the ball, unless it is full-grown. Pushed off the end of an element speck by
  speck, it would fall as a stream of crumbs.
- A rolling ball also peels a thin layer (up to `4.7 · pickup` px, all of it from 45 px/s on) off the snow it comes to,
  pressed or not, except where it climbs more steeply than 0.15. It takes it in the shape of its own front, so ball and
  groove fit, and it runs on the floor of its track. The ball remembers how far it has peeled, so every column gives the
  same layer once and it cannot dig itself in. The layer comes in over 0.15 s, no faster than the ball can drop.
- When a ball grows, speed and spin drop so momentum is conserved (the new snow was at rest). This, more than rolling
  resistance, is what stops a ball on snow. A ball standing on something grows round its underside, not into it.

A ball on a slope therefore gets the textbook `5/7 · g · sin θ`, and a ball nudged uphill rises at most `0.7 v² / g`
and rolls back.

### 4.5 A held ball never trembles

A held ball ignores snow contacts and takes whatever snow is inside it, so nothing soft fights the hand. Within 6 px
of the surface below, it goes right down to it (the bare track seen in the reference behaviour), and from 24 px it is
drawn there, at most 1.4 px for each px of the hand, so that it never snaps down.

**On the ground it rolls over what it does not take up.** In three dimensions snow that a ball has no use for goes round
it; here it would all pile up in front, and a full-grown ball would bulldoze the page bare. So of the snow in its way a
ball takes `0.9 · pickup · appetite`, where the appetite falls from 1 to 0 over the last 60 % of its growth, and the rest
is pressed under it to half its height. The ball rolls that high above the ground (`rideHeight`, from the mean depth
0.8 radii to each side of a point half a radius ahead). The snow lifts it there at
60 /s but no steeper than 0.6 px per px of its way, as the hand alone would be too slow and leave a heap.

On an element, where the measured ball leaves bare box behind it, snow never holds it up or down: the ball is at the
height of the hand, in snow of any depth, limited only by what is solid. It takes in all the snow above its underside as long as that is no more than lies in its way: 60 px high, or three
radii where that is more, times the way it goes, and 400 px²/s besides. In deeper snow the rest stays lying over the ball
and falls in behind it, so a press deep in snow starts a small ball that grows, and opens no shaft. Nothing breaks a ball in the hand, not even its size.

The goal is the pointer minus the grab offset, **first moved out of elements and walls**, so the hand never pulls
into something solid. The ball follows as a critically damped spring with
`stiffness = 3600 · gripStrength / (1 + (radius / 8.6)²)` and `damping = 2 · sqrt(stiffness)`, solved implicitly so that no
setting can make it oscillate. This matches the measured 31 rad/s at 14 px and 24 rad/s at 20 px. No ball is slower than the largest one measured:
`radius` counts as 20 px at most, or a full-grown ball would trail 200 px behind a quick hand. A stack counts with its whole weight. Gravity does not apply. A held ball never breaks from the hand's own pull, though it can break a joint by jerking. On release it
keeps its speed: that is the throw. Until it first falls asleep, its fresh surface clings to snow it stops on (slopes up to
45° at stickiness 1), so that it does not come rolling back down its own track. Until
then it also rolls harder on snow (0.12 of its radius), as no heap before it brings it to a stop.

**A stack in the hand** (`physics/carry.ts`). The held ball goes where the hand goes and the joints pull the rest along,
so it is as true to the pointer as a ball on its own. The pull is that of one ball with the mass of the whole, halved,
and critically damped, so a stack follows slower and never overshoots. The goal is moved so that no other ball of the
stack is pressed into an element, or deeper into snow than it would lie. A held ball with the rest standing on it is
held level and slid, not rolled. One from which the rest hangs turns in the grip: a wrist of twice the stiffness of the
stack's own weight, at 0.6 of critical damping, lets it swing and come to hang straight. Let go slower than 120 px/s, the
stack is put down and stops; faster, it is thrown.

### 4.6 Bonds

A ball counts as standing on another only within 60° of straight above it; further to the side it leans against it,
adds no height to a stack and wears no face. A face and arms belong to the ball they appeared on: they fade in and out
there, and are never put on a tumbling ball.

Two balls get a bond when they touch, one within 32° of straight above the other, with relative speed under 40 px/s
for 0.05 s: wet grains freeze together at once. A pair whose joint has broken under load waits 0.25 s, unless the upper
ball carries nothing and nothing presses from the side. No bond forms on the highest ball a stack may have. It is one joint that holds position and angle. Over 0.4 s the upper ball sinks 18 % of its radius into the lower one,
so a snowman reads as one body and not as beads, and is pressed up to 4° closer to upright. Only the joint's hold moves;
the balls follow it, each pushed by the other. The rest of a lean stays, so a ball set down askew stays askew, and one
whose weight the base cannot balance tips over with it. With `stickiness` 0 there are no joints at all.

The angle is held by a turning spring (`18 · S · neck³` per radian, a quarter of critical damping), so a neck flexes and
springs back. Turned further than 0.6 of what would break it (about 4°), it gives, and keeps the bend, unless it is carried. The weight on a neck holds it straight besides: bending it takes up
to `push · neck` before the ball tips on the edge of the neck, reached within 0.01 rad. Without that a tall stack would
buckle.

`load = max(pull, shear) / (neck² S) + max(0, |bending| - push · neck) / (2.2 · neck³ S)`, with
`neck = 0.55 · min(r1, r2)` and `S = 120000 · stickiness · min(1, 0.35 + 0.65 · age)`: weight resting on a neck has to
be overcome before bending can pull it open. Compression never breaks it, and it strengthens over one second, as
freezing does. Above 1 the neck cracks: it goes slack, sheds a few crumbs out of its sides (3 % of the smaller ball's
snow, taken from both balls; with `spray` 0, none) and parts after 0.06 s more of that load, or at once at 2.5; a crack that is let be
freezes again. A ball put on more than 32° off the top gets no bond and rolls off, and a
bond on a standing stack that leans more than 70° for 0.12 s lets go. A pair wedged from the side in a heap waits four
times longer for each joint between them that broke under load, so that a heap can come to rest. With these numbers a
hanging 9 px ball uses 40 % of its joint.

**The foot** (`physics/foot.ts`). The lowest ball of a stack, once calm on snow or an element, stands on two points:
the ends of a flat half its radius to each side. Each is a damped spring which only pushes, with a friction of 1 that
drags its grip along when it slides. Their stiffness gives the stack 7 times what its own weight needs to stay up. They are implicit, and solved in turn
with the joints, so that a light ball carries one of 27 times its mass without being shaken.
Sway, rocking about one edge and toppling follow: with three balls it rights itself from 17° and falls from further.
A hand that brushes a stack slower than 60 px/s pushes it in proportion more softly, and on a lighter world as much as
its weight there allows, so that it leans and never creeps over.
The contacts under such a ball still say what it rests on and whether it breaks, but carry nothing. A foot keeps to the
line it packed when it was planted, and follows the snow down only where both ends have lost it, or one end has been
dug out from under; that end then bears at the edge of what is left. It is taken away when the ball is held, carries
nothing, leaves the ground or has turned a radian, and only planted where the weight of the stack lies over the flat:
one that has gone over has its weight beside its base. A stack on its foot sits in the slow wind near the ground and feels
0.7 of its speed, so a gale leans a snowman about 2°. For a visitor who asks for less motion, what stands on a foot
loses its speed at 20 a second and comes back without swinging past.

**Weight shows.** A calm ball on snow or an element settles 8 % of its radius, 14 % with others on top, and its outline is
flat there. A rolling or held ball is round.

**Broken balls leave soft mounds.** Fresh crumbs slump: no peak sharper than 1 px of height difference between
neighbouring columns 6 px apart may remain a second after landing.

A joint that lets go emits no event; the `'bond'` and `'stack'` break reasons are reserved.

No joint forms above `maxStack` balls, and one that is there because the setting was lowered lets go. Snowballs are not
quite round, so a ball that cannot freeze to the one under it never balances on it: contacts between such two are at
least 0.06 rad off upright. Above `maxBalls` the oldest loose ball breaks, or the top of the oldest stack if none lies
loose; never the newest ball, nor what the hand carries. A ball stops growing at
`maxRadius`; one left above it, because the setting was lowered, collapses, unless it is held.

### 4.7 Sleeping

Balls joined by contacts or bonds form a group, which rests on whatever any of them rests on. It sleeps when every member has stayed within 2 px of one place, and
turned less than 2 px at its rim, for 0.5 s. A foot whose stack still moves at 4 px/s or more at the height of its
weight is not calm. Distance, not speed: a ball leaning on another on soft snow can tremble at
several px/s for ever without going anywhere. It wakes on a moving ball or the pointer touching it, its surface moving or going, the snow under it
dropping by 0.5 px, wind above its resting resistance, or a settings change.

### 4.8 Wind, one field

```
U         → wind + 250 · storm (same direction as wind), at most 500 px/s², in about 2 s
E         = a 64 x 64 tile of turbulent air (air/eddies.ts), sideways speed at most 1
gust      = U · max(0, 1 + 0.55 · gustiness · E((x - U t) / 1800))
heavy     = gust · shelter + pointer puffs                       (balls, crumbs, lying snow)
curls     = gustiness · (5 + 22 · fade(|U|) + 0.12 · |U|) · E((x - U t) / 500, sinking at 3 px/s)
flake     = detour(gust + curls) + swirls                        (two speeds: sideways and down)
```

`E` is the curl of a stream function, so it gathers nothing: gusts that only varied sideways piled the flakes into
curtains and emptied lanes between them. The gusts are fixed in the air and carried at `U`, so you can watch one cross
the page. With no wind and no storm only the weakest curls are left, 5 px/s at most, and only flakes feel them: they bend
a flake's path by a few px, and its neighbours' alike (`fade` rises from 0 to 1 over the first 20 px/s). A new setting
is a wind getting up or dying down (`Wind.average`); a new world starts in its weather. Only balls
slower than 60 px/s cast shelter, the strongest lee wins, and an element's lee starts below its corner radius.

- **Shelter:** downwind of an element or a ball of height `H`, at distance `d` up to `15 H` and level with it, the air
  is multiplied by `1 - 0.75 · exp(-d / (5 H))`. Behind a ball, where the air also closes in from the sides, it is
  `1.5 H` instead of `5 H`.
- **Puffs:** a pointer faster than 100 px/s adds its sideways speed times `mouseWind` nearby (at most 300 px/s times
  `mouseWind`); it fades in 0.4 s. Puffs do not add up.
- **Detour** (air/detour.ts): within one element height (24 to 120 px) of an element, the air goes over and under it and
  closes behind it; it never blows into it. Flakes only.
- **Swirls** (air/swirls.ts): a pointer faster than 100 px/s, or a ball faster than 250 px/s, leaves pairs of eddies
  that drag air along its way and back round the sides, at most 70 px/s, and die within about half a second. A hand
  stirs the snowfall and moves flakes by some 20 px; it does not blow them away. Flakes only.
- **Flakes:** speed approaches their share of the air (0.75 for the smallest, the furthest off, to 1) plus their own
  drift (1.3 to 2.3 px/s) and flutter, with a 0.12 s time constant (a real flake's: fall speed over g). In still air
  that is -4 to +8 px/s sideways, as measured. Fall speed is `(6 + 11 · size) · fallSpeed` px/s, 17 to 30 through the
  air. In moving air a flake that meets any face of an element has landed, and one leaving a side of the view comes back
  anywhere along the opposite one. The smallest 30 % of the sizes are behind the elements: they are hidden while there
  and come out below, so that the air under a box is not empty.
- **More or fewer flakes:** a new sky is filled at once. After that new flakes grow from nothing over 1.2 s, as if they
  came nearer, at most 4 % more in a step; those too many are not replaced as they land or leave.
- **Crumbs:** as heavy things, with a 0.6 s time constant (divided by `airDrag`), plus gravity. Snow leaving a field is
  split into up to six crumbs of scattered speed and size, so it sprays instead of drawing a dotted line.
- **Balls:** `acceleration = AIR · airDrag · |w| w / radius`, where `w = 3.5 · air - velocity`. One formula is both
  wind and air resistance. The 3.5 is a screen gain: the scene's wind speeds are small compared with real ones. The
  sideways `3.5 · air` is at most 1100 px/s, so that a storm does not blow a snowman apart.

Wind push on a ball, px/s². A ball resting on snow needs more than 240 to start.

| Wind | r = 5 | r = 12 | r = 25 |
| ---- | ----- | ------ | ------ |
| 40   | 12    | 5      | 2      |
| 220  | 356   | 148    | 71     |
| 300  | 662   | 276    | 132    |

So a breeze moves nothing, a gale rolls small balls, and a snowman stands.

### 4.9 Lying snow in the wind (`snow/drift.ts`)

The standard model for blowing sand and snow. Walk the columns downwind, carrying a flux `q` (px²/s; kept between calls as an area,
`field.flux`, so that snow is conserved exactly for any step):

```
exposed  = depth - average depth within 24 px
hill     = 2 · (depth - average depth within 150 px) / 150                   and broad hills too
u        = |air at this column| · (1 + 0.6 · clamp(exposed / 20, -0.5, 1) + clamp(hill, 0, 1))
limit    = 45 · sqrt(steepness)                                              below this, snow stays
capacity = min(900, 240 · (max(0, u - limit) / 200)³) · drift
change   = (capacity - q) · (1 - exp(-3 / 36))
if the column is under a ball: change = 0                                     the ball shelters it
if change > 0: change = min(change, loose · 3 / (2 dt))                      take only what is there
depth -= change · dt / 3 ;  q += change
```

In a wind of more than 40 px/s, the storm's share included, the page is not the whole world. The air arrives at each surface's
upwind end already holding all it can at the wind there, from snow that lies beyond; what arrives is booked as created,
and what of it is still carried at the downwind end goes on as lost. Without this the upwind end of everything was
stripped bare within a minute. Snow this fine sinks at 45 px/s, so what blows off the end of an element comes down
beyond the page; only in a calm does it fall there as crumbs. In a calm,
when only a passing pointer stirs the snow, nothing arrives: an element starts from nothing and the ground takes back
upwind what it sent off downwind.

In that wind the air also leaves a crest that drops away: under a line falling 0.2 px per px from it (11°, Tabler
2003), half of the capacity is gone, and after coming down the air gets back its lifting over 150 px. Drifts get a
face, and no trench is dug behind them.

What arrives does not depend on the `growth` setting: it is snow that already lies upwind. It settles only where a
drift still has room, so it cannot pile without end.

- The 36 px lag smooths anything shorter than itself, so no spikes grow. The crest term moves mounds downwind.
- Wind speeds up over a hill by about twice its height over its half-length (Jackson and Hunt 1975). That is what stops
  the drift in the lee of a box: after three minutes of a full storm it stands some 60 px high.
- Less capacity in shelter means snow drops there: drifts.
- A drift stands no higher than 1.4 times the natural depth, so where nothing can grow nothing drifts. Crumbs that fall from an element onto a
  ground drift that is full leave the page.
- The wind goes round a ball or a snowman, so the drift behind one is a low tail: it comes up to a quarter of a line that
  falls 0.2 px per px from the crown. A wall would have a drift nearly up to its top (Tabler 2003).
- The snow on an element is itself a hill: `hill` is at least `2 · depth / half its width` (at least 150 px), coming in
  from the windward end to the middle. So a storm carries off more the deeper the snow lies, and a box of 656 px settles
  at about 30 px, a third of a snowman, instead of filling up.
- Within 24 px of a side that the wind blows against the air is held up, so what falls off the windward end drops down
  that side and is not blown back in.
- It is exactly conserving, with the ledger. In a calm the ground's flux re-enters upwind, carried in `field.flux`;
  in a wind what arrives equals what leaves over flat snow, so flat ground stays flat either way.
- Firm snow moves five times slower.

**Seen** (`physics/air/streaks.ts`): `field.passing` keeps the flux over each column, and grains are emitted by the
root of it, in streamers about 130 px long that travel at 0.7 of the wind. Most hop 1 to 12 px high (real saltation
is 1 to 10 cm, and 1 m is about 150 px here) and take up the air's speed in 0.2 s. At the downwind end of an element
they stream off as spindrift, which floats in the same air as the flakes and sinks at 45 px/s. Each is drawn as the
2 or 3 px it travels in 0.01 s, finer than a flake, and thins out over its last half second.
At most 600 live, only near the view. They hold no snow, so they change nothing: they have their own random
numbers, and there are none in still air or for a visitor who asks for less motion.

### 4.10 Sliding and creep

- **One resting angle** (`snow/repose.ts`): loose snow starts to slide at `0.97 · steepness` px per px (44°) and stops
  at 0.81 (39°); pressed snow at 2.5 and 2.2. Whatever has no time for a slide uses the middle of the two.
- **Slide** (`snow/flow.ts`): every edge between two columns has a speed. A face gives way above the first angle, or
  above the second when something has just touched it (`addSnow`, `takeAbove`, `takeNear`) or a slide next to it has
  reached it. It then starts from rest and speeds up with `g · (slope − stop) / (1 + slope²)^0.9`, at most 600 px/s.
  Moving snow brings its speed along into the next column. What runs of a column is all that stands above a cone at the
  stopping slope from every lower point, and `2 · v² / 2g` more that it drags along. So a tall cliff goes as one and runs
  out in a tongue, and a small heap only slumps. 90 % of a cliff of 24, 80 and 150 px is down in about 0.5, 0.8 and
  1.2 s, and it ends at 34° to 37°. Gravity only sets the clock: on the moon a slide takes the same course 2.4 times as
  slowly. Four substeps a step.
- **Grains:** on each side, the fastest edge above 60 px/s throws 6 px² of grains every second step (`spray`), at 0.3
  of the slide's speed so that they hop down the face, and never into the bare track beside a heap.
- **Ends:** snow standing steeper than the resting angle over an element's end falls off as crumbs, with the speed of
  the slide behind it, checked on every second step. A rounded corner of up to 24 px radius holds a lip that is thicker
  by 0.62 of the drop; from 40 px it holds none. An end so close to the side of the page or to another element that a
  crumb would land where it came from is a wall (`walled`), and nothing falls there.
- **Piling ahead** (`pile()`): no time to watch a slide, so a quarter of the excess over the resting angle moves downhill per pass. What would
  fall off an end is counted as lost: no crumbs are left in the air.
- **Crests:** a loose top bent more sharply than a soft mound crumbles towards its lower sides, at most 20 px/s, or
  heaps came out as pyramids.
- **Creep:** slow diffusion, 2 px²/s, keeps the top smooth once nothing slides. Only what is bumpier than the slope
  for 18 px to each side moves: small bumps go in seconds, hills and slopes stay.

**Cohesion** (`snow/cohesion.ts`, `snow/cornice.ts`). With `cling` above 0, snow that has lain for a second or two has
frozen together (`field.bonded` is that part of `depth`; snow that moves arrives loose). A vertical face of it stands up
to `40 · cling` px (Rankine's critical height at 40 Pa); a taller one hangs on only as far as friction and that share
allow. Slides, piling, crests, creep and the ends of elements all ask the same question (`holds`), so a cut furrow keeps
crisp walls until a ball or more snow is too much for them. A wall too tall for itself drops the top of its crest as
lumps, once however many columns it leans back over, each clear of the next, and so does a lip that has grown heavy over the end of an element; the break runs into the top of the pile in a
curve, so that it leaves no ledge. In place of the taper and the flank of 4.11, the cap of an element is a parabolic
shoulder, `0.75 · steepness + 4 · cling` px per px steep at the edge and level where the loaf is full, or at the middle
of a thing too narrow for that, so narrow things wear tall domes. A page does not go idle until what has moved has frozen
again. `cling` is 0 in `claude-style`, and then none of this runs.

### 4.11 Growth

Fitted to the measured depths. The rate depends on the depth already there, so dug snow fills in again.

```
surfaces (after 14 s):   d' = 0.443 · (cap / 85)  · (1 - d / cap)^2.5
ground   (after 420 s):  d' = 0.129 · (cap / 190) · min(1, (age - 420) / 300) · (1 - d / cap)^0.25
both times growth · (1 + 2 · storm)
```

| Seconds, surface | 27     | 48       | 91       | 391      | 1291     |
| ---------------- | ------ | -------- | -------- | -------- | -------- |
| this law, px     | 5      | 12       | 23       | 51       | 68       |
| measured, px     | 5 to 6 | 11 to 14 | 18 to 26 | 37 to 57 | 54 to 87 |

The ground gives 19, 90, 150 and 190 px at 5, 15, 25 and 35 minutes after it starts, inside the measured ranges.

- The law runs on the depth that would lie in the open, `cap = 85 · surfaceDepth · swell` on elements, with
  `swell = 1 + 0.18 · noise(x / 170)`, and what lies in a column follows from it (`lying`), without a corner:
  - Over the last 40 px snow gathers later: `D² / (D + late)`, with `late` rising to 150 px at the very end, where the
    snow slips off until there is a pile beside it to hang on to.
  - It comes up to `room` softly. From an element's end `room` rises `0.77 · steepness` px per px, or growth would slide
    snow off for ever. Under another element it is the free height, and rises by only 0.2 px per px from there to the
    sides, so that no trench with walls forms under a box.
- Ground `cap = 190 · groundDepth · (0.6 + 0.6 · d²) · (1 + 0.3 · noise(x / 260))`, at most 35 % of the content height,
  where `d` is the way from the lowest place to the side of the page. That place lies up to 12 % of the width off the
  middle.
- `startDepth` is the depth on arrival (never above `cap`, and less towards the ends).
- `cover(depth)` lays snow as if it had fallen until it was `depth` px deep on open elements, and 0.4 of that on the
  ground, so that a page can begin the same whatever its `growth` is.

Falling flakes are decoration: they vanish where they land and add no snow. Depth has this one source.

### 4.12 Snow that gives way (`physics/crush.ts`)

A column's `depth` is the **amount** of snow, so the ledger never changes; `packed` of it is dense, and the column
**stands** `depth - packed · give` high. Everything that asks how high snow is reads `heightOf`. Two things make snow
dense:

- Handling: what the pointer pushes and the pieces of a broken ball lie in half the room of fresh snow (`HANDLED_GIVE`),
  in every preset. Shovelled snow is 2 to 4 times as dense as it fell. Dense snow is not firm: it slides like any other.
- A ball, where `compaction` is above 0. The snow under it `yields` the share `compaction / (1 + compaction)`: at
  `compaction` 1, it gives way to twice as dense. `give` is the larger of the two, as a column has one density.

At `compaction` 0, the default and `claude-style`, balls rest on top, and the height is the depth, bit for bit, until
snow is handled. Above 0, a ball that is not held densifies and firms the loose snow it presses:

- A falling ball (above 60 px/s) packs what its underside, slightly widened, is about to enter, and is braked by the
  packed snow under its middle: the deceleration grows with the square of the depth, up to 40 g, and only ever slows
  the fall. It never throws the ball back.
- A ball lying still settles to `0.7 + 0.06 r` px, then presses no further, so it cannot dig. A rolling one levels the
  snow just ahead and pays for it in speed; the groove stays.
- A hard landing throws up to 3/4 of what it presses out of the crater (none below 100 px/s of fall): a rim on both
  sides, and crumbs that leap from its lips when fast. Above 450 px/s it also raises a puff of powder. With `spray` 0
  there are neither.
- Impact breaking counts only the speed the gap cannot take, so deep powder saves a ball that hard snow breaks.
- Slides, creep and flow move light snow first. Dense snow that does move arrives dense, or it would stand taller where
  it landed and slide back; and it arrives loose, as pressed snow that slides has broken up.
- Growth fills by height, so a track closes again as snow falls.

**Without compaction** a landing still leaves its mark. Once the blow has been judged, so that a ball breaks from the
measured height, a ball that survives it knocks a hollow into loose snow: up to 0.35 of its radius at 600 px/s and none
under 100, never more than half the loose snow. Less than 3 px of it, crumbs on a firm floor, do not give way. It goes on down with 0.4 of its speed. One landing leaves one hollow. The snow becomes a rim on both
sides, and a landing over 450 px/s raises a puff, which hangs over the snow and does not sink into it.

## 5. Pointer

The canvas receives no events. We listen on the target (the window for a page) and take a press only when it starts
on snow or a ball.

A **page control** is anything inside `a[href], button, input, textarea, select, label, summary, audio[controls],
video[controls], [contenteditable], [draggable=true], [data-snow-ignore]`, or an element with the role of a control
(button, link, checkbox, switch, tab, menu item, option, slider, text box and the like), also inside a shadow root.

| Gesture                                             | Result                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| mouse or pen hovers                                 | ploughs what it passes through; pushes balls gently. Never cancels the event |
| press on a ball                                     | take it (even over a link)                                                   |
| press on snow that is not on a page control         | start a ball and gather                                                      |
| press anywhere else                                 | not ours: links, selection and dragging work                                 |
| move while holding                                  | the ball follows and grows                                                   |
| hold still                                          | gathers 900 px²/s from both sides, within `radius + 12` px                   |
| release                                             | the ball keeps its speed                                                     |
| touch on a ball                                     | take it; cancel `touchstart`                                                 |
| touch on snow, moving at once, mostly up or down    | the page scrolls                                                             |
| touch on snow, moving at once, mostly sideways      | plough; cancel `touchmove`                                                   |
| touch on snow, still for 200 ms                     | gather; later moves are ours                                                 |
| second finger, `pointercancel`, Escape, window blur | put the ball down with no speed                                              |

- **Plough:** a disc of radius `r = 9 · ploughSize` px swept along the path takes the snow above its lower edge: its own
  height and up to `5 r` of cover. Of deeper cover it takes `5 r · sqrt(5 r / cover)`, ever less, as snow closes over a
  buried tool: 60 px down it leaves a furrow 62 px deep, 100 px down one of 50. Deep cover gives way only as the pointer
  gets moving, so a trembling hand does not dig. A stroke is one run in one direction: it ends when the pointer has
  turned back by `2 r`, rests for 0.25 s, presses or leaves, and it remembers the heights it started with.
- **Handled snow is dense.** Ploughed fresh snow is 2 to 4 times as dense as it lay. What the pointer pushes takes half
  its height (`HANDLED_GIVE`, section 4.12) but stays loose, so it slides at the angles of loose snow. Without this the
  measured 39 px heap would need a bank several hundred px long, or stand far too high.
- **The bank** (`snow/heap.ts`) is a bow wave in front of the disc. Above the remembered snow, at `k` px ahead, it
  stands `c · (1 - (1 - u / 3)³)` high, with `u = 0.9 · steepness · (L - k) / c`, at most 3, and a crest `c` of
  `0.9 · steepness · L / 4.7`: a front at about the angle of loose snow (42° at the toe, 28° on average) rolling over into
  a crown. `L` follows from the snow it holds. Against the disc it leans back at 2 px per px; what stands steeper than
  that comes down (`shearFace`).
- **The pointer can carry only so much:** a bank `(15 r + 1.3 d) / sqrt(steepness)` px long, where `d` is the deepest snow
  it has met. In 24 px of snow that is full after some 280 px. The surplus runs back over the disc in small slides and
  lies down behind it, part of it as crumbs when fast. At the side of the page the room ahead
  runs out. The nearer the pointer comes the less snow gives way to it, so it rides up over a heap that leans on the side.
  Snow there rises at most `0.89 · steepness` px for each px the pointer comes nearer, as the front of a moving bank
  does; what finds no room so soon runs back over the disc.
  Off the end of an element falls what the bank holds past it, no faster than the pointer goes: 0.45 of it as clods of
  about 160 px², the rest as crumbs.
- A stab straight down parts the snow to both sides, unless the hand was just moving sideways.
- **Spray:** of the snow met for the first time (never of the bank, which is cut again at every step),
  `0.3 · F / (F + 7) · spray` flies, `F = v² / (g d)` for a pointer moving sideways at `v` through `d` px of snow:
  about 1 % at 100 px/s, 15 % at 500 and 28 % at 2000 in 24 px. It leaves from the crest of the bank at 0.7 to 1.5 times
  the speed of the pointer, counted up to 400 px/s, and rises faster the faster the hand is. On rising ground the crest
  is looked for within `6 r` only. All that one step throws up leaves in at most 40 pieces and 12 % of the free places
  for grains, and no piece is larger than a clod.
- A hovering mouse or pen reaches snow `6 + 9 · ploughSize` px below it, since its own plough has just cut there.
- Gathering stops at `maxRadius`. A just-released ball is not pushed until the pointer leaves it. A push outlasts the
  last movement by 0.05 s. A pointer that reappears over 40 px away after 0.25 s ploughs no line to get there.
- **Carrying a stack:** see section 4.5. Joints take ten times more while their stack stands on the held ball and 25
  times more while it hangs from it, so that a brisk hand does not tear it apart. Let go, they are as weak as before.
- **Push:** only while moving into the ball, at most 600 px/s, no bounce, and only sideways when the ball is resting on
  something. The acceleration is `1.4 · v² / (2 · radius)`, with `v` at least 300 px/s: the ball has the pointer's speed
  once the pointer has come one radius of the ball further, so a harder hit never sends it off more slowly and a heavy
  ball takes longer to get going. The pointer is followed through the substeps, so that a fast one does not jump over a
  ball. A stack only leans away from a push, wherever it is touched: the push has, at most, the turning that would lift
  one end of its foot. It falls to a swipe: a pointer that enters one of its balls and leaves the other side within
  0.1 s strikes that ball with a tenth of its speed. So a hand can come near a snowman and pick it up.
- While holding, cancel `selectstart`, `dragstart` and `contextmenu`. After a drag over 4 px, swallow the next
  `click`, so a throw across a link does not follow it.
- The cursor is `grab` over snow or a ball and `grabbing` while holding, set on the target and restored.
- `interactive: false` adds no listeners.
- The snow is decoration for screen readers. The playground offers buttons for "Add ball", "Add snowman" and "Clear".

## 6. Modules

### 6.1 Who may import what

| Module                                                 | May import                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| `math.ts`, `geometry.ts`, `errors.ts`                  | `math.ts`, and types from `model.ts`                            |
| `settings/`                                            | `settings/`, `errors.ts`, `math.ts`                             |
| `model.ts`                                             | types from `settings/`                                          |
| `snow/`                                                | `snow/`, model, math, geometry                                  |
| `physics/air/`                                         | model, math, geometry, `snow/`, `physics/air/`                  |
| `physics/`                                             | model, math, geometry, `snow/`, `physics/`                      |
| `interaction/hand.ts`, `interaction/snow-grab.ts`      | model, math, geometry, `snow/`, `physics/`, `snow-grab`         |
| `world.ts`                                             | the line above, `settings/`, `errors.ts`, `interaction/hand.ts` |
| `render/`                                              | model, math, geometry, settings, and types from `world.ts`      |
| `page/`, `interaction/{listen,mouse,touch,session}.ts` | model, math, errors                                             |
| `index.ts`, `api/`                                     | everything                                                      |

ESLint enforces this. A second type check with no `DOM` library covers the DOM-free files.

### 6.2 Shared files

```ts
// model.ts
import type { Settings } from './settings/definitions';
export const CELL = 3;                                    // px per snow column
export const STEP = 1 / 60;                               // s
export const GRAVITY = 1500;                              // px/s² at gravity 1
export const SHAKEN = 1e-3;                               // px/s in SnowField.flow: a resting edge just touched
export interface Rect { x: number; y: number; width: number; height: number }
export type SurfaceKind = 'surface' | 'solid' | 'ground';
export interface SurfaceSpec extends Rect { id: number; radius: number; kind: 'surface' | 'solid'; active: boolean }
export interface Surface extends Rect {
  id: number; radius: number; kind: SurfaceKind; active: boolean;
  field: SnowField | null;                                // null for a solid
  openingUntil?: number;                                  // s of world age until which a wider size is its arrival
}
export interface SnowField {
  start: number;              // x of column 0, relative to surface.x (negative: the lip)
  columns: number;
  base: Float64Array;         // how far the rounded top is below surface.y
  depth: Float64Array;        // all snow above the base
  firm: Float64Array;         // the pressed part of depth, never more than depth
  packed: Float64Array;       // the dense part of depth, firm or not (section 4.12)
  give: number;               // share of its height that dense snow has lost
  yields: number;             // the share it loses under a ball; 0 where balls rest on top
  cap: Float64Array;          // natural maximum depth
  room: Float64Array;         // the depth that growth comes up to softly (section 4.11)
  late: Float64Array;         // how much later snow gathers near an end, px (section 4.11)
  walled: [boolean, boolean]; // whether nothing can fall off the left and the right end
  ceiling: Float64Array;      // height of the underside of a ball there; Infinity when free
  roof: Float64Array;         // height of its top
  flow: Float64Array;         // px/s of a slide across the edge after each column, positive to the right
  bonded: Float64Array;       // the part of depth that has frozen together (section 4.10)
  hold: number;               // px of vertical face that frozen snow holds up; 0 without cling
  freezing: boolean;          // something has moved and not yet frozen again
  flux: number;               // snow lifted by the wind and not yet put down, px²
  passing: Float32Array;      // px²/s the wind last carried over each column, for drawing it
  awake: boolean;             // may still slide
  version: number;            // increases when the shape changes
  before: Float64Array;       // how high every column stood before the last step, for drawing between steps
  versionBefore: number;      // and the version that was
}
export interface Scene { surfaces: Surface[]; width: number; height: number }
export interface Ball {
  id: number; x: number; y: number; angle: number; vx: number; vy: number; spin: number;
  previousX: number; previousY: number; previousAngle: number;
  radius: number; area: number; mass: number; inertia: number;
  support: number;            // surface id it rests on, -1 for none
  level: number;              // 1 at the bottom of a stack
  held: boolean; asleep: boolean; calmFor: number;
  seed: number;               // outline irregularity, drawing only
  flat: number;               // share of the radius flattened underneath once settled
  flatTurn: number;           // rad that flat has turned from level, as a stack rocks on it
}
export interface Bond { a: Ball; b: Ball; age: number; load: number; dirA: number; dirB: number; turn: number;
  impulseX: number; impulseY: number; impulseTurn: number }
export interface Grip { ball: Ball; goalX: number; goalY: number; offsetX: number; offsetY: number }
export interface Pusher { x: number; y: number; vx: number; vy: number; radius: number }
export interface Flakes { count: number; x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array;
  size: Float32Array; fullSize: Float32Array;             // one that has just joined is still growing
  drift: Float32Array; phase: Float32Array;
  hidden: Uint8Array;         // 1 while it falls behind an element
  begun: boolean }            // the sky has been filled once
export interface Grains { count: number; x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array;
  previousX: Float32Array; previousY: Float32Array; area: Float64Array; kind: Uint8Array; age: Float32Array;
  splashX: Float32Array; splashY: Float32Array; turn: Float32Array }
export interface Velocity { x: number; y: number }
export interface Air { average: number; travelled: number;                    // without gusts, px/s and px
  speedAt(x: number, y: number): number }                                    // horizontal, px/s
export interface FlakeAir { average: number; velocityAt(x: number, y: number, out: Velocity): void }  // as a falling flake feels it
export type Spill = (x: number, y: number, area: number, vx: number, lump?: boolean) => void; // snow leaving a field
export interface Ledger { created: number; lost: number }
export type BreakReason = 'impact' | 'size' | 'limit' | 'stack' | 'bond';
export type WorldEvent =
  | { type: 'snowman'; x: number; y: number; balls: number }
  | { type: 'break'; x: number; y: number; radius: number; reason: BreakReason };
export type PointerKind = 'mouse' | 'touch' | 'pen';
export interface PointerSample { x: number; y: number; time: number; kind: PointerKind }
export type CursorHint = 'none' | 'grab' | 'grabbing';
export type { Settings };

// math.ts
export function clamp(value: number, low: number, high: number): number;
export function smoothstep(low: number, high: number, value: number): number;
export function createRandom(seed: number): () => number;          // 0..1, the only randomness in the simulation
export function noise(seed: number, x: number): number;            // smooth, -1..1

// geometry.ts
export function radiusForArea(area: number): number;               // section 3.1
export function areaForRadius(radius: number): number;
export function radiusOfPiece(area: number): number;              // of a broken ball, section 4.3
export function areaOfPiece(radius: number): number;
export function roundedTop(width: number, radius: number, localX: number): number;  // px below the top edge
export function heightOf(field: SnowField, column: number): number;              // section 4.12
export function closestOnRounded(rect: Rect, radius: number, x: number, y: number):
  { normalX: number; normalY: number; distance: number };          // normal points out; distance < 0 inside

// errors.ts
export class SnowError extends Error { readonly code: SnowErrorCode; constructor(code: SnowErrorCode, message: string) }
export type SnowErrorCode;                                         // as in section 2.1
```

```ts
// settings/definitions.ts   the facts: group, type, range, default, basic
// settings/presets.ts       export const PRESETS: Record<PresetName, Partial<Settings>>; export const PRESET_NAMES
// settings/resolve.ts
export function resolveSettings(preset: PresetName, changes?: unknown): Settings; // validates and clamps
export function validateChanges(changes: unknown): Partial<Settings>;
export function changesFrom(preset: PresetName, settings: Settings): Partial<Settings>;
// settings/help.ts          export const SETTING_HELP, PRESET_HELP
// settings/index.ts         the 'powder-snow/settings' entry: all of the above
```

### 6.3 `snow/`

```ts
// field.ts
export function createField(width: number, radius: number, lip?: number): SnowField;
export function layoutField(field: SnowField, width: number, radius: number): void; // keeps total area
export function columnAt(surface: Surface, x: number): number; // -1 outside
export function topAt(surface: Surface, x: number): number; // world y of the snow top; Infinity outside
export function firmHeight(field: SnowField, column: number): number; // px that the pressed snow stands
export function supportAt(surface: Surface, column: number, sink: number): number; // world y, section 4.4
export function addSnow(surface: Surface, x: number, area: number, spread: number, dense?: boolean): number; // area that did not fit
export function takeAbove(surface: Surface, column: number, y: number): number; // cuts to y, rest firm; area
export function cutAbove(surface: Surface, column: number, y: number): number; // cuts to y, rest as loose as it was
export function restingX(surface: Surface, x: number, steepness: number): number; // where snow landing at x runs to
export function takeNear(surface: Surface, x: number, halfWidth: number, area: number): number; // area taken
export function totalArea(field: SnowField): number;
export function columnX(surface: Surface, column: number): number; // world x of a column's middle
export function markChanged(field: SnowField): void; // after writing depth or firm directly
export function remember(field: SnowField): void; // before a step, so that it can be drawn between steps
export function heightUnder(field: SnowField, column: number): number; // without what lies on a ball
export function isCovered(field: SnowField, column: number): boolean; // whether snow lies on a ball
export function entryOf(field: SnowField, column: number): number; // height that snow beside it needs to get in
export function roomToEnter(field: SnowField, column: number): number;
export function heightsOf(field: SnowField): Float64Array; // how high each column stands
export function amountBelow(field: SnowField, column: number, height: number): number;
export function trim(field: SnowField, column: number): void; // keeps firm and packed within depth
export function packedIn(field: SnowField, column: number, amount: number): number;
export function shift(field: SnowField, from: number, to: number, amount: number): void; // slides, packed as packed
// capacity.ts
export function setCapacity(
  surface: Surface,
  others: readonly Surface[],
  contentHeight: number,
  seed: number,
  settings: Settings,
): void;
export function applyStartDepth(surface: Surface, settings: Settings): number; // area created
export function lying(field: SnowField, column: number, open: number): number; // depth where it would be `open` deep
export function openDepth(field: SnowField, column: number, depth: number): number; // the inverse
// repose.ts: the resting angles and the lip (section 4.10)
// grow.ts
export function grow(surface: Surface, dt: number, age: number, settings: Settings): number; // area created
export function coverWith(surface: Surface, depth: number, settings: Settings): number; // area created
// flow.ts
export function flow(field: SnowField, settings: Settings, dt: number, broke?: Broke): boolean; // true if snow moved
export function speedAt(field: SnowField, settings: Settings, column: number): number;
export function throwGrains(surface: Surface, settings: Settings, spill: Spill): void;
// cohesion.ts, cornice.ts: what frozen snow holds, and how it breaks (section 4.10)
// settle.ts
export function slide(surface: Surface, settings: Settings, spill: Spill, portion?: number, checkEnds?: boolean): void;
export function relax(surface: Surface, settings: Settings, spill: Spill): void; // the same, at once
export function creep(surface: Surface, dt: number): void;
// drift.ts
export function isBlowing(air: Air, settings: Settings): boolean;
export function drift(surface: Surface, dt: number, air: Air, settings: Settings, spill: Spill, ledger: Ledger): void;
// plough.ts
export function plough(
  surface: Surface,
  x: number,
  y: number,
  radius: number,
  direction: -1 | 0 | 1,
  spray: number,
  spill: Spill,
  motion?: { speed?: number; steepness?: number },
): number; // area moved
export function endStroke(surface: Surface): void;
// heap.ts
export function pourBank(surface: Surface, pour: Pour): number; // area that found no room
export function roomAhead(surface: Surface, pour: Pour, length: number, enough?: number): number; // px² it still takes
export function shearFace(surface: Surface, pour: Pour, share: number): number; // area that came down
export function bankArea(surface: Surface, before: Float64Array, from: number, direction: -1 | 1): number;
```

### 6.4 `physics/` and `physics/air/`

```ts
// crush.ts (section 4.12)
export function crushSnow(balls: readonly Ball[], scene: Scene, settings: Settings, debris: Debris,
  random: () => number, h: number): void;
export function dentSnow(contact: Contact, scene: Scene, settings: Settings, debris: Debris,
  random: () => number, h: number): boolean; // where nothing compacts
// solver.ts
export interface Contact {
  a: Ball;
  b: Ball | null; // null: the immovable world
  normalX: number;
  normalY: number;
  gap: number;
  friction: number;
  rollArm: number;
  bounce: number;
  surfaceId: number;
  soft: boolean; // soft: snow, corrected straight up
  closing: number;
  normalImpulse: number;
  tangentImpulse: number;
  rollImpulse: number;
}
export function solveContact(contact: Contact, h: number): void;
export function correctOverlap(contact: Contact, h: number): void; // of anything but snow
export function liftOf(contact: Contact, h: number): number; // px that snow lifts its ball by
export function liftOutOfSnow(ball: Ball, lift: number, gravity: number): void;
// collide.ts
export function findContacts(balls: readonly Ball[], scene: Scene, settings: Settings, pool: Contact[]): number;
// bonds.ts
export function createBond(a: Ball, b: Ball): Bond;
export function prepareBond(bond: Bond, h: number, stickiness: number): void;
export function solveBond(bond: Bond): void;
export function bondLoad(bond: Bond, h: number, stickiness: number): number; // above 1 it breaks
// hand-forces.ts
export function applyGrip(grip: Grip, scene: Scene, settings: Settings, h: number): void;
export function applyPusher(
  balls: readonly Ball[],
  onStack: (ball: Ball, into: number) => number | null, // px/s², with the pointer this share of the way into it
  pusher: Pusher,
  trail: readonly Point[],
  along: number, // share of the step passed, 0 to 1
  h: number,
): void;
// footprint.ts
export function stampBalls(balls: readonly Ball[], scene: Scene, settings: Settings, spill: Spill, h: number,
  grip?: Grip | null): void;
// balls.ts
export class BallSet {
  readonly list: Ball[];
  readonly bonds: Bond[];
  readonly waiting: Map<number, { balls: Ball[]; bonds: Bond[] }>; // out of sight, by surface
  grip: Grip | null;
  pusher: Pusher | null;
  constructor(random: () => number, debris: Debris); // where broken balls go: the grains and the dust
  add(x: number, y: number, area: number, vx?: number, vy?: number): Ball; // does not touch the ledger
  remove(ball: Ball): void;
  under(x: number, y: number, slack: number): Ball | null;
  grab(ball: Ball, x: number, y: number): void;
  release(): void;
  breakApart(ball: Ball, reason: BreakReason, events: WorldEvent[]): void;
  carry(surfaceId: number, dx: number, dy: number): void;
  hide(surfaceId: number): void; // takes what rests there out of the world, frozen
  show(surfaceId: number): readonly Ball[]; // puts it back
  wakeAll(): void;
  step(
    dt: number,
    scene: Scene,
    air: Air,
    settings: Settings,
    spill: Spill,
    events: WorldEvent[],
    ledger: Ledger,
  ): void; // section 4.2, steps 3 to 5
}
export function setBallArea(ball: Ball, area: number): void; // radius, mass, inertia; keeps momentum

// air/wind.ts
export class Wind implements Air, FlakeAir {
  constructor(seed: number);
  step(dt: number, settings: Settings, surfaces: readonly Surface[], balls: readonly Ball[]): void;
  speedAt(x: number, y: number): number; // as heavy things feel it
  velocityAt(x: number, y: number, out: Velocity): void; // as a flake feels it
  hasSettled(settings: Settings): boolean; // not still getting up or dying down
  stir(x: number, y: number, vx: number, vy?: number): void;
}
// air/eddies.ts, air/swirls.ts, air/detour.ts, air/bins.ts: what the wind is made of
// air/streaks.ts: blowing snow as it is seen (4.9); render/streaks-layer.ts draws it
// air/flakes.ts
export function createFlakes(capacity: number): Flakes; // 3000
export function stepFlakes(
  flakes: Flakes,
  dt: number,
  view: Rect,
  air: FlakeAir,
  scene: Scene,
  settings: Settings,
  random: () => number,
): void; // count: 130 per 10⁶ px² · amount · (1 + 4 storm)
// air/grains.ts
export function createGrains(capacity: number): Grains; // 600
export function emitGrain(grains: Grains, x: number, y: number, vx: number, vy: number, area: number, kind?: number): void;
// air/grain-store.ts holds the places; air/lumps.ts and air/patches.ts move the two kinds that are not crumbs,
// and air/pieces.ts what has still to reach what the ball hit.
// air/dust.ts
export function raiseDust(dust: Mote[], x: number, y: number, radius: number, normalX: number, normalY: number,
  speed: number, spray: number, random: () => number): void;
export function stepDust(dust: Mote[], dt: number, air: Air, scene: Scene): void;
export function stepGrains(
  grains: Grains,
  dt: number,
  air: Air,
  scene: Scene,
  settings: Settings,
  ledger: Ledger,
  balls?: readonly Ball[],
): void; // lands with addSnow; glances off balls
```

Further files in `physics/`: `foot`, `carry`, `stack`, `keep-inside`, `snow-contacts`, `joints`, `forces`, `rest`, `breaking`, `burst`, `limits`, `placing`,
`surfaces`, `shape`.

When the crumb store is full, new area is added to an existing crumb, so none is lost.

### 6.5 `interaction/`, `world.ts`

```ts
// interaction/hand.ts
export interface HandContext {
  readonly balls: BallSet;
  readonly scene: Scene;
  readonly wind: Wind;
  readonly grains: Grains;
  readonly events: WorldEvent[];
  settings: Settings;
}
export class Hand {
  constructor(context: HandContext);
  hit(x: number, y: number): 'ball' | 'snow' | null; // within 6 px of snow counts
  down(sample: PointerSample): boolean; // false: leave the press to the page
  move(sample: PointerSample): void; // hovering or holding
  up(sample: PointerSample): void;
  cancel(): void;
  step(dt: number): void; // plough and gather
  readonly cursor: CursorHint;
}

// interaction/listen.ts
export function listen(
  root: HTMLElement | Window,
  hand: Hand,
  toWorld: (clientX: number, clientY: number) => { x: number; y: number },
  wake: () => void,
): () => void; // returns "remove everything"

// world.ts
export class World implements HandContext {
  settings: Settings;
  readonly scene: Scene; // the ground is scene.surfaces[0] when on
  readonly balls: BallSet;
  readonly wind: Wind;
  readonly flakes: Flakes;
  readonly grains: Grains;
  readonly hand: Hand;
  readonly ledger: Ledger;
  readonly events: WorldEvent[]; // the caller empties it
  view: Rect;
  reducedMotion: boolean; // no falling flakes, gusts or spray
  age: number; // simulated seconds, drives growth
  constructor(settings: Settings, seed: number);
  setSettings(settings: Settings): void;
  resize(width: number, height: number, ground: boolean): void;
  setSurfaces(specs: readonly SurfaceSpec[]): void; // adds, moves, removes by id
  advance(seconds: number): number; // returns alpha
  step(): void; // exactly one STEP, section 4.2
  rest(seconds: number): void; // growth and creep only, while everything rests
  addBall(x: number, surfaceId: number | null, radius: number, vx: number, vy: number): boolean;
  addSnowman(x: number, surfaceId: number | null, balls: number, size: number): boolean;
  pile(minutes: number): void;
  cover(depth: number): void;
  clear(): void;
  readonly resting: boolean; // no flakes, crumbs, blowing snow, awake balls, sliding or drifting, and no press
}
```

### 6.6 Snow is conserved

`total snow = fields + balls (waiting ones too) + crumbs = ledger.created - ledger.lost`.

Created only by growth, `startDepth`, `pile`, `cover`, `addBall`, `addSnowman` and what a steady wind brings from upwind
(4.9). Lost only by leaving the world, `clear`, falling off an end while `pile` runs, removing an element that is out of
sight, dropping a field that cannot be turned into crumbs, being carried on past the downwind end by a steady wind
(4.9), or
blowing onto a ground drift that is full (4.9). Every other change takes from one place exactly what it gives
to another.

### 6.7 `render/`, `page/`

```ts
// render/theme.ts
export interface Theme {
  snow: string;
  shade: string;
  flake: string;
  scarf: string;
  nose: string;
  flakeEdge: string; // a ring around each flake on light pages; '' for none
  rim: number; // opacity of a soft edge on light pages
}
export function themeFor(settings: Settings, darkBackground: boolean): Theme;
// render/renderer.ts
export interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void;
  setTheme(theme: Theme): void;
  draw(world: World, view: Rect, alpha: number): void;
  destroy(): void;
  readonly animating: boolean; // an arm is waving or snow waits for its repaint, so the loop must not sleep
}
export function createRenderer(canvas: HTMLCanvasElement): Renderer | null; // null: no 2D context
// Each layer is a painter made once per renderer, which keeps the pictures it stamps: createSnowPainter (snow-layer),
// createBallPainter (balls-layer), createParticlePainter (particles-layer; its lumps are drawn before the snow) and
// createDustPainter (dust-layer).
// streaks-layer keeps nothing and is a plain function.

// page/stage.ts
export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement | Window; // where to listen
  contentSize(): { width: number; height: number };
  placeCanvas(): Rect; // moves the canvas, returns the view
  toWorld(clientX: number, clientY: number): { x: number; y: number };
  isDark(): boolean; // the background behind the target
  scale(): number; // screen px per CSS px inside the target
  measureScale(): void; // reads it again
  destroy(): void;
}
export function createStage(target: HTMLElement | null, zIndex: number): Stage;
// page/elements.ts
export interface ElementWatcher {
  measure(now: number): void; // calls onChange when something differs
  refresh(): void;
  idOf(element: string | Element): number | null;
  destroy(): void;
}
export function watchElements(
  stage: Stage,
  target: HTMLElement | null,
  surfaces: ElementList,
  solids: ElementList,
  onChange: (specs: SurfaceSpec[]) => void,
): ElementWatcher;
// page/loop.ts
export function createLoop(frame: (seconds: number) => boolean /* false: sleep */): {
  wake(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
};
// page/visibility.ts
export function watchVisibility(element: HTMLElement, onChange: (visible: boolean) => void): () => void;
export function watchReducedMotion(onChange: (reduced: boolean) => void): () => void;
```

Further files: `render/{textures,snow-front,snow-shape,snow-paint,snow-light,ball-shape,ball-sprites,ball-contact,snowman-layout,snowman-features}.ts`
and `page/{background,clipping,driver,events,find,follow,options,specs,view}.ts`.

`ElementList` is declared in `page/elements.ts` and re-exported by `index.ts`. `api/live.ts` connects these pieces,
`api/inert.ts` is what a server gets, `api/types.ts` holds the public types and `index.ts` is the entry point.

Drawing also lets the snow end between two columns, where it runs out, in a rounded tip that goes on along its top
line. It leaves out the thin drips that would trail down a corner, and draws a little snow over the foot of a resting ball.

The simulation is a slice, and says nothing of the snow in front of a ball. `snow-front.ts` makes that up: snow beside a
ball stands as high in front of it, less a hollow a little deeper than the ball, which fills as snow comes to lie on the
ball. Balls, faces, scarves and arms are drawn above that line only, and the snow is drawn up to it. So a snowman sinks
into deep snow from below, and is gone once snow lies over it.
 Light from the upper left, the side the balls
are lit from, lightens the flanks of heaps and furrows that face it and shades the others, and a ball shades the snow
or the ball it is close above. None of this changes the physics.

## 7. Speed and size

Budget: under 4 ms of main-thread time per frame with 60 balls in a full storm, at 1440 × 900.

| Part                          | ms  |
| ----------------------------- | --- |
| balls, 8 substeps             | 0.8 |
| flakes, crumbs, wind          | 0.4 |
| lying snow                    | 0.4 |
| drawing flakes, balls, crumbs | 1.1 |
| drawing lying snow            | 1.0 |

- **Data:** particles and snow columns are typed arrays; balls are plain objects. Particles, snow and contacts are
  reused; a step with balls still allocates a few small lists.
- **Today** the whole frame measures 3.4 to 3.8 ms (`e2e/speed.spec.ts`) on a laptop busy with much other work, which
  makes it slower; the parts above are what it was planned from.
- **Condition:** the times above are with a canvas drawn by the graphics chip. Without it a storm costs far more than the
  budget: 8 to 13 times was measured for the worst frames before repainting was made cheaper, and still 4 to 6 times.
- **Cached:** each field is painted to its own offscreen canvas. Painting is the dear part, so while snow slides a
  picture is repainted 15 times a second (10 for calm changes), one sliding field per frame, and only once a column has
  changed by more than 0.25 px: growing snow is repainted every few seconds. Until then every frame
  draws the field's current outline and colours it with the old picture, so edges move at the display rate and only
  the soft folds and grain lag. The light on the slopes is painted into the picture; only while snow moves more than
  3 px between repaints (a plough, a hit) is it left out and drawn live: a map of one texel per column by 4 px,
  stretched over the snow, about 0.2 ms of script for a ground 1440 px wide. Snow that lies still is one copy of its
  picture. The soft edge on a light page is in no picture: it is stroked in every frame, or it would blink with each
  repaint. The grain is laid only over the rows that hold snow, as colouring air costs as much as colouring snow. Ball sprites are rebuilt when the radius changes by 0.5 px. The grain texture is built once per theme.
  Element positions are read only when something may have moved.
- **Drawing:** flakes are strokes too short to see with caps on their ends, square on small ones and round on larger; all
  of one opacity group and like width are one path. No `shadowBlur` or filters, and no per-frame gradients but the edge
  of the snow at a ball's foot on a light page. Surfaces and balls outside the canvas are not drawn, and their snow is
  not painted until they come into it.
- **Idle:** when `world.resting`, stop `requestAnimationFrame`; a 1 s timer grows the snow. Off screen or in a hidden
  tab, stop everything, and on return apply the missed growth (at most one hour).
- **Size:** the budget is 60 kB gzipped, checked in CI. The library is about 57 kB today. The
  script-tag file has the names of internal properties shortened (`internal-names.js`); `E2E_FILE=script-tag npm run e2e`
  runs the browser tests against it. Help texts
  live only in `powder-snow/settings`.

## 8. Settings

Each setting is described once in `settings/definitions.ts`, and its words once in `settings/help.ts`.

```ts
export type Group = 'Falling snow' | 'Lying snow' | 'Snowballs' | 'Snowmen' | 'Pointer' | 'World';
export type SettingSpec = { group: Group; basic?: true } & (
  | { type: 'number'; min: number; max: number; step: number; default: number; unit?: '×' | 'px' | 'px/s' }
  | { type: 'boolean'; default: boolean }
  | { type: 'color'; default: string }                 // '' follows the theme
  | { type: 'text'; maxLength: number; default: string }
  | { type: 'choice'; choices: readonly string[]; default: string });
export const SETTINGS = { /* ... */ } as const satisfies Record<string, SettingSpec>;
export type Settings = { [K in keyof typeof SETTINGS]: /* value type widened from the spec */ };
// help.ts: Record<keyof Settings, { label: string; short: string; more: string;
//                                   demo?: string; low?: unknown; high?: unknown }>
```

Types, validation, playground controls, help popups and `docs/settings.md` (generated, checked in CI) all come from
these. A missing help entry is a type error.

Every setting with its range, step and default is listed in [settings.md](settings.md), which is generated from the
definitions. `×` means a multiplier where 1 is the measured behaviour. `basic` marks what a panel shows first.

With `reducedMotion: 'respect'`, a visitor who asks for less motion gets no falling flakes, gusts or spray. Lying
snow still shows and can be touched, and a snowman does not sway back and forth (section 4.6).

## 9. Presets

A preset lists only what differs from the defaults; the values are in `settings/presets.ts`.

| Preset                   | What it is for                                 |
| ------------------------ | ---------------------------------------------- |
| `claude-style` (default) | the measured behaviour, no changes             |
| `realistic`              | a gusty breeze, bigger flakes and brittle snow |
| `blizzard`               | a storm that builds drifts while you watch     |
| `dry-powder`             | fine snow that sprays and hardly sticks        |
| `wet-snow`               | heavy snow, made for snowmen                   |
| `moon`                   | one sixth gravity and no air                   |
| `bouncy`                 | snowballs like rubber balls                    |
| `quiet`                  | background only, lowest CPU                    |

## 10. Tests

Vitest in Node, with no DOM shim for the simulation. Helpers in `test/helpers.ts`:

```ts
export function makeWorld(changes?: Partial<Settings>): World; // 1300 × 900, box 656 × 100 at (320, 400), radius 20, seed 1, no flakes
export function run(world: World, seconds: number): void; // whole steps
export function hand(world: World): {
  move(x: number, y: number, seconds: number): void;
  press(): boolean;
  release(): void;
};
export function totalSnow(world: World): number;
```

| Tests for                                  | Check                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| settings                                   | every default in range; presets resolve; bad input gives the documented error; `changesFrom` round trip; docs table current                                                                                                                                        |
| math, geometry                             | same seed, same numbers; noise in range; rounded top and closest point, inside and out                                                                                                                                                                             |
| solver, collide                            | free fall, parabola, momentum, `5/7 g sin θ`, sliding to rolling at 5/7 speed, bounce share, nothing enters an element                                                                                                                                             |
| soft snow                                  | a ball nudged up 5°, 20° and 40° rises at most `0.7 v²/g + 1` px, and rolls back from 20° and 40°; depth never above ceiling + 0.5; resting ball moves under 0.5 px in 30 s; energy never rises                                                                    |
| balls, bonds                               | snowmen of 2 to 12 stand for a minute; a ball put 0, 10 and 20° off the top ends within 9° of upright, one put 45 or 60° off falls; a broken ball leaves a round mound; carried gently holds, jerked breaks; break speed both sides; moved surface carries a stack |
| held ball                                  | under 3 px/s when pressed into floor, wall and ball; keeps up with the pointer                                                                                                                                                                                     |
| growth, capacity                           | the measured depth table; ends stay near zero; dug snow refills                                                                                                                                                                                                    |
| slide, creep, plough, field                | area conserved; slope settles to repose; resize keeps area                                                                                                                                                                                                         |
| drift                                      | 60 s at 300: flat stays flat (neighbour step under 0.5 px); wind 40 moves nothing; a mound moves downwind; drift forms in shelter                                                                                                                                  |
| wind, flakes, crumbs                       | wind table of 4.8; shelter; eddies and swirls spread nothing; flakes stay even and out of elements; flakes stay in view; crumbs return all their area                                                                                                                                                                                      |
| hand                                       | gather, carry, throw, stack; 200 px through 14 px of snow gives a ball 24 to 34 px across, through 25 px 36 to 50 px; the follow times in the behaviour page within 10 %                                                                                           |
| world                                      | 8 seeds of random play: finite, in bounds, conserved; same state after equal steps fed at 30, 60 and 144 Hz; every setting at both ends; a quiet world rests                                                                                                       |
| speed, size                                | `npm run bench` for the times (below); bundle under 60 kB                                                                                                                                                                                                 |
| page (Playwright: Chrome, Firefox, Safari) | links and text selection work; touch scrolls or plays; resize, scroll, sticky header, scrolling target, no extra scroll length; late and removed elements; two instances; `destroy()` leaves nothing; server import; frame time                                    |

### Gates

`test/reference.test.ts` has one case for each measurable line of the behaviour page, run headless in the measured
scene (2280 × 1111 page, 656 × 103 box), and for what every change keeps: the same seed gives the same snow, the ledger
balances to one part in a million, and the world comes to rest. Lines that can only be judged from pixels are
`it.todo`. A line the library misses is an `it.fails` named MISS with today's number, beside a case that keeps it from
getting worse.

`npm run bench` (`scripts/bench.mjs` with `test/bench/page.ts`) times `step` and `draw` apart in Chrome without a GPU,
for 60 balls in a storm and a hand ploughing, at pixel ratio 1 and 2. Every round replays the same frames and each
frame counts with its best time, so a busy machine does not show. `--against <checkout>` alternates two checkouts.

## 11. Readability

One job per file, usually under 200 lines. Full names. Each constant sits at the top of the file that uses it with a
one-line reason. A comment explains why, not what.
