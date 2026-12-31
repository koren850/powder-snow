# powder-snow architecture

How the library behaves, why, and where each part of it lives. For a first look, [how it works](how-it-works.md) is
shorter. Names and exact types are in the code and not repeated here. If code and this page disagree, fix one of them in
the same change.

The `claude-style` preset recreates the holiday snow on claude.ai, designed by Anthropic. This project is unofficial,
and not affiliated with or endorsed by Anthropic. What it must look like is in
[claude-style-behaviour.md](claude-style-behaviour.md).

## Where to look

| To                                               | Read                          | Start in                                           |
| ------------------------------------------------ | ----------------------------- | -------------------------------------------------- |
| find your way around                             | 1, 6                          | `world.ts`                                         |
| change the public API or what wrong input does   | 2                             | `index.ts`, `api/types.ts`, `api/live.ts`          |
| follow elements, scrolling or resizing           | 2.4, 3                        | `page/elements.ts`, `physics/surfaces.ts`          |
| add or change a setting or a preset              | 8, 9, then `npm run docs`     | `settings/definitions.ts`, `help.ts`, `presets.ts` |
| change how balls move, hit or break              | 4.2, 4.3                      | `physics/balls.ts`, `collide.ts`, `burst.ts`       |
| change how balls sit in snow and roll            | 4.4, 4.5                      | `physics/footprint.ts`, `snow-contacts.ts`         |
| change snowmen                                   | 4.6, 4.7                      | `physics/bonds.ts`, `joints.ts`, `foot.ts`         |
| change wind, flakes or crumbs                    | 4.8                           | `physics/air/`                                     |
| change how snow lies, slides, drifts and gathers | 3.3, 4.9 to 4.12              | `snow/`                                            |
| change what the pointer and touch do             | 5                             | `interaction/`                                     |
| change the look                                  | 6.7                           | `render/renderer.ts`                               |
| keep a frame and the download small              | 7                             | `npm run bench`, `npm run size`                    |
| test it                                          | 10, and the list in section 1 | `test/helpers.ts`                                  |

## 1. The whole thing in one picture

```
page/          where the canvas lives, which elements take part, the frame loop   (browser)
render/        reads the world and draws it, never changes it                     (browser)
interaction/   listen, mouse, touch: browser events    hand, snow-grab: what they do
world.ts       owns all state and runs one fixed step
physics/       balls, contacts, bonds          physics/air/: wind, flakes, crumbs
snow/          the lying snow
settings/      every setting and preset, described once
model.ts math.ts geometry.ts errors.ts color.ts   shared data shapes and small helpers
```

All paths are inside `packages/powder-snow/src/`.

Five rules:

1. Nothing under `physics/`, `snow/`, `settings/`, `world.ts` or `interaction/hand.ts` touches the DOM.
2. A contact never adds energy.
3. No loose snow is ever inside a ball.
4. Snow is only created or destroyed in the places listed in section 6.6.
5. The same seed and the same number of steps give the same result on every screen.

## 2. Public API

### 2.1 Types

`index.ts` exports `createSnow`, `PRESET_NAMES`, `SnowError` and the types. Options, methods and events are described
where they are declared, in `api/types.ts`; error codes in `errors.ts`.

- Event and option positions are px inside the target (for a page: document coordinates).
- `set` changes some settings and keeps the snow and the balls. `usePreset` starts again from the defaults plus the
  preset, so earlier changes are dropped.
- `addBall` and `addSnowman` return false when there is no room.
- `on` returns the function that stops listening.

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
| `surfaces` or `solids` that can be read once (`map.values()`)    | throws `invalid-value`                                                  |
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
- One `MutationObserver` marks the lists stale; they are queried again at most every 100 ms. A changed attribute on an
  element or around it is looked at in the next frame. Any other change wakes resting snow only if the 100 ms look finds
  that an element did move, so a ticker elsewhere on the page costs next to nothing.
- A new match joins with `startDepth` of snow; while it is still opening to its full width, the snow keeps up with it.
  An element removed from the page drops its snow as it lay, in up to about 350 fine pieces, and balls on it fall. Until
  the next look finds it gone, its snow stays where it was.
- A hidden element (`display: none`, zero size, or scrolled out of a box that clips it) is inactive. Its snow and the
  balls resting on it wait, hidden and frozen, until it returns. A `cover()` it missed is laid when it does. Removed while hidden, it takes them along.
- An ancestor clips only what it holds: not an `absolute` or `fixed` element whose containing block is further out.
- An element in both lists is a surface. The target and its ancestors are ignored.
- If the page empties the target, the canvas is added again.

### 2.5 Several instances

No module holds changing state; each instance has its own canvas, world and listeners. A press goes to the first
instance that takes it (the innermost target). It calls `preventDefault`, and the others skip such events.

## 3. Space and surfaces

### 3.1 Coordinates and units

- World coordinates are CSS px inside the target's content, x right, y down, from its top left corner. A page written
  from right to left starts scrolled to its right end, so there `scrollX` 0 is not x 0. Scrolling never moves anything in the
  world; it only moves the view.
- Time is in seconds, speed in px/s, angles in radians (clockwise is positive).
- Snow amount is an area in px² (a side view). A ball holds its `area`, and `radius = sqrt(area / (3 π))`, never less
  than 3 px. The 3 is how much denser a packed ball is than lying snow; it gives the measured 45 px ball from 200 px of
  25 px snow.
- Ball mass is `radius³` and inertia `0.4 · mass · radius²` (a solid sphere), so big balls resist wind and hits.

### 3.2 The canvas

One canvas, a child of the target (`body` for a page), `position: absolute`, `pointer-events: none`, `aria-hidden`. It
covers the visible part of the target plus 200 px on each side, never past the content, and is moved there each frame.
It therefore scrolls natively with the page. A `static` element target gets `position: relative`, restored on destroy.
Its styles are `!important`, so that page rules for `canvas` cannot move or paint it. In a zoomed or scaled page or
target the scale, read off the canvas in every frame, keeps it in place. So does its corner, which a body that scrolls
or slides aside for a menu takes along. Pixel ratio is capped at 2, and follows a
changing scale at most every 200 ms. Content size is read with the canvas shrunk to zero, and the canvas is placed by
measuring where `left: 0; top: 0` lands. It is moved by a transform in whole device pixels: moved by `left` and `top`, every
scrolled frame would count as a layout shift of the page. A target that ends in the middle of a px and cuts off what
reaches past it counts as going on to the end of that px, or a bare line would show under the ground.

### 3.3 Surfaces

- Every obstacle is a rounded rectangle. The radius is the larger top corner radius, at most half the width or height.
  CSS transforms use the bounding box; rotated elements are not supported.
- A `surface` also carries a snow field. A `solid` does not.
- The ground is a surface too: id 0, top at the content height, as wide as the content. There are always side walls.
  With `ground: false`, whatever leaves the bottom is removed.
- What lies on a rounded corner is drawn on its curve, down to where that is steeper than 1.4. Only snow beside the
  corner that is 1.2 (a little) to 2.1 times (fully) as deep as the corner is long reaches out over it like a cap.
- A field has one column per 3 px, reaching 6 px past each end of an element (the soft lip). The ground ends at the
  sides of the page.
- Snow is stored relative to its surface, so it moves with the element at no cost.
- Column `i` covers `[surface.x + start + i·CELL, +CELL)`; its values are those at the middle.
- Each surface keeps its own snow. Columns hidden under another element, or with less than 4 px of room below one, do
  not grow, and growth never exceeds the room above.

### 3.4 Moving, resizing, removing

Positions are re-read after resize, mutation, scroll, `transitionend`, `refresh()` and every 500 ms; `fixed`, `sticky`
and moving elements, those with a running animation too, are read every frame. All reads happen before any write.

- **Move:** every ball resting on that surface, and every ball resting or bonded on those, moves by the same amount. Its
  speed does not change. Surfaces have no speed in the physics, so a layout jump never flings or breaks anything.
- **An element that comes at a ball**, or a ball that is carried at one, meet once all of a reading of the page has
  moved, so that nothing meets on a page that scrolls (`physics/shove.ts`). What counts is how the two have moved
  against each other, however far. A side pushes the ball along, a stack in one piece and what is in its way too, and
  leaves it at most 200 px/s. A top takes it up onto its snow. An underside passes over a ball that lies on another
  element: the ball, and all that is frozen to it, is behind it until the whole stack is clear of it. An element of the window, `fixed` or `sticky`, passes over all
  the balls of a page that scrolls in the same way, or a sticky header would knock down every snowman.
- **Where there is no way on:** an element also passes over balls that it would press against the side of the page. When
  the page gets a new size and all is laid out anew, nothing is pushed: elements pass over the balls they land on. What
  an element carries pushes along the loose balls that it comes at; only one that comes from above or below lifts balls
  clear of those that ride on it.
- **Any other overlap after a move:** the ball is eased out at no more than 120 px/s and cannot break from it.
- **Width change:** the snow that balls lie in keeps its place, counted from the left end as the balls are, and only
  what is right of it is resampled by fraction of width. The total area is unchanged: the snow gets deeper or thinner
  everywhere but in the columns with a ball, and by less over the 24 px beside those. Between many balls that would make
  towers. So the snow away from them gets no higher than 1.5 times the average depth, and on average no shallower than
  that depth divided by 1.5, unless an even change would do so. What is then left over goes under the balls, and each
  stack is moved up or down with its snow. Only what the hand carries is not: the hand lifts it out of deeper snow, in
  about a quarter of a second. A window dragged narrower with many balls in the snow can still leave a higher
  bank at its new side. The last column of the new width is always stretched. What then stands higher than snow may
  (4.11) is lost at once.
- **A narrower page** pushes the balls past its new side back in, each stack in one piece, and what is in their way
  along with them (`physics/keep-inside.ts`). That happens in the next step, once elements that moved with the page have
  taken their balls along, and likewise for balls that come back from out of sight. What stood past the new end of an
  element falls.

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
3. Balls, eight substeps (one while all of them sleep): gravity and drag; grip; pointer push; pack snow that gives way;
   find contacts; bonds; contacts (last, so nothing is pushed through them); move; correct overlap; break what was hit.
4. Footprints, at the end of every substep: balls take the loose snow inside them and set the ceiling. In every substep,
   because when it was done once per step a fast ball ran up loose heaps as if they were ramps.
5. After the substeps: the groove behind rolling balls; squeezed balls; support and flattening; joints and feet; ball
   limits; snowmen announced; sleeping.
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

| `c`               | moving | resting | What it gives                                                    |
| ----------------- | ------ | ------- | ---------------------------------------------------------------- |
| on snow           | 0.028  | 0.15    | low, as pickup does most of the braking; a resting ball holds 8° |
| on a bare element | 0.02   | 0.03    | balls run on, and a gale can roll them off ledges                |

| Constant        | Value            | Reason                                                                        |
| --------------- | ---------------- | ----------------------------------------------------------------------------- |
| `GRAVITY`       | 1500 px/s² at 1× | measured 1490                                                                 |
| `AIR` (see 4.8) | 0.003            | a 14 px ball falls at 1200 px/s after 500 px, as measured                     |
| `MAX_SPEED`     | 3000 px/s        | no tunnelling at 480 Hz                                                       |
| `BREAK_SPEED`   | 550 px/s         | a 14 px ball breaks after a fall of about 110 px; a 20 px ball survives 40 px |
| `MAX_LIFT`      | 120 px/s         | overlap is eased out without popping                                          |

Two balls under 40 px/s of each other cling while `stickiness > 0` (rolling arm `0.65 r`), so that one set on another
does not roll off before a joint forms; moving faster, `c` is 0.04. A base has a rolling arm of its whole radius once it
is flattened more than 9 %, or from the moment another ball is joined on top of it while it moves at under 20 px/s; a
base that then stands on its foot (4.6) is held by that instead. A ball resting on the highest ball a stack may have
gets neither friction nor rolling arm from it, and slides off.

**A blow crushes.** Snow that meets hard packs and locks where it met. A contact closing at over 90 px/s, and at over
0.75 of the speed it slides at (1.25 on lying snow, which gives way), is stopped at once, with friction 1 and a rolling
arm of `0.3 r` while the blow lasts. It also knocks a flat onto the ball: a rolling arm of at least `0.1 r` until it has
turned 4 radians. A landing on anything but a ball does this only to a ball that has touched another since it last slept
or was held: what drops off a pile neither skids nor rolls far, and a ball tossed by itself keeps going. Nothing is
crushed under a hand, or while `stickiness` is 0. The numbers are chosen by eye and by where dumped piles come to rest.

A ball breaks when the speed change it takes in one hit exceeds `BREAK_SPEED · toughness · (14 / radius)^0.25`. For two
balls the speed change is shared by mass, so a light ball cannot break a heavy one. Loose snow cushions a landing: use
`sqrt(max(0, v² - 10000 · min(loose, radius / 2)))`. On snow that gives way a ball takes 0.65 of the speed at once,
whatever the snow under it happens to be like, so that it breaks from the same height every time. A broken ball becomes debris that carries exactly its area
(`physics/burst.ts`). Every piece starts where it was in the round ball. In a hit ball it goes on at the ball's speed
until it reaches what was hit (`air/pieces.ts`), so the near side splashes at once and the far side comes down behind
it, 1 to 4 steps later. There it is thrown off: snow has almost no bounce, so the pieces keep 0.7 of the ball's speed
along the surface and fan out along it, 0.3 to 1.25 rad off it, to their own side of the middle: the further from it,
the faster, as in a jet that meets a wall, so that the heap is highest where the ball hit. Off an upright face some of
them just drop down along it. Above 900 px/s only half of the extra speed throws; the rest crushes. Two balls that both
break splash about their shared velocity; one that stands is what the other splashes on. A ball that breaks without a
hit falls apart where it is.

Debris is denser than fallen snow: it takes half the room for the same area (`HANDLED_GIVE`, section 4.12), in the air,
as a lump and as lying snow alike. So a heap is about one and a half times what was seen of the ball, and nothing swells
as it lands.

| Piece | What it does                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------- |
| lumps | up to 6, at 0.7 of the fines' speed; they roll for 3 s at most and lie where they stop                          |
| fines | crumbs of about 10 px², at 0.5 to 0.8 of the impact speed; the finer, the more the air takes them               |
| patch | 0.3 of the ball, on an upright face; holds 1.5 to 3.5 s, slides and drops, all within 10 s; at most 12          |
| dust  | 10 wide motes a burst times `spray`, 20 at most (40 in all), carrying no snow, gone within 1 s; none at spray 0 |

The largest lump's share of the ball is `min(0.7 - 0.1 f, 2 / f²)`, at most 0.6, where `f` is the hit speed over what
the ball could stand: 0.6 at onset, 0.5 at twice it, 0.125 at four times. The next are smaller by rank, `k^-1.25`.
Nobody has measured how snowballs break; these are chosen numbers. Snow clings in proportion to `stickiness` above 1
(fully from 1.3): only then are lumps wider than 10 px and patches left, so `claude-style` breaks into small pieces and
leaves its walls clean.

A lump at rest never rises: snow that lands on it buries it, and it is drawn behind the lying snow. If what it lies on
goes away, it falls on. After 2 to 4.5 s, each in its own time, it slumps: its radius falls to a third in 1.5 s, and its
snow goes about its own width to each side. Pieces turn at 1 to 3 rad/s in the air, a rolling lump at up to 6.

A crumb slides off a solid at the nearer end, over the next ones of a row and back from a taller one beside it; between
two taller ones it is given up. One that slides in from a neighbour misses the snow that hangs past the end between
them, or that would fall back with it for ever. Where the solid goes on past the side of the page there is none, and the
crumb leaves the world.

At a side of the page a crumb loses its sideways speed. One that comes down there beside an element ending at that side
falls through the gap: caught by the snow over that end, it would slide off and be caught again, and build a needle.

A crumb that flies into a ball from outside glances off it, and off a fast one each at its own speed, or they would fly
before it as an arc. One left too slow to glance off, or drifting up from below, passes in front, so none hangs on a
ball. Snow that has hopped once and still finds no room, because balls lie there, goes to their feet.

### 4.4 Balls on soft snow

This is what stops balls sinking into the snow or being pushed uphill. Each column has `depth`, of which `firm` has
already been pressed. The rest is `loose`.

- A free ball rests on the line through `base - depth + min(loose, sink)`, where `sink = 1 + 0.04 · radius` px.
- The floor under the ball (a push within 25° of straight up) counts even when a wall on the same side is nearer.
- Contacts are against that line: the nearest point left of the centre and the nearest right of it (at most two, so dips
  are stable). A centre below the line gets a normal straight up. Snow normals never point down.
- The end of a segment counts only where the line bends over there, so flat snow touches a ball once, under its centre.
- Bumps crumble: a ball may move into snow as steeply as 0.1 (about 6°) without being stopped, and is then eased up by
  the overlap correction. Without this a bump of half a pixel throws a fast ball into the air.
- Overlap with snow is corrected **straight up only**. If that lifts a ball by `d`, its speed is scaled by
  `sqrt(max(0, v² - 2 g d) / v²)`: the height is paid for. Of several contacts only the one that asks for most lifts, at
  120 px/s at most, or snow closing in from two sides would raise a ball like a lift.
- **Loose snow carries, or gives way** (`bearingAt`). It carries a ball up the slope the ball is on (read over one and
  over two radii behind it, the lesser) and up 0.1 per px more, about 6°. Snow standing higher than that, in front of a
  ball or behind it, is a bank: the contacts do not see it above that line, so it neither lifts a ball nor pushes it
  back. Pressed snow always carries.
- **Ploughing:** the snow of a bank that is inside the ball is taken, and each px² of it costs speed: the push that sets
  the part not kept moving, and the work of packing it, `v² -= 2 · 100000 · area / ball area`. A ball let go in its own
  bank so goes on for about its own radius at 200 px/s and stays there. What it does not keep slides on ahead of it as a
  heap two radii wide each way.
- **Footprint:** a ball presses only the patch where it stands, down to the line that already holds it, and that snow
  becomes firm. Under a rolling ball pressing never raises the line it rests on. Elsewhere under its outline it takes
  loose snow but leaves a band `sink` deep (so up to about 1.6 px of loose snow can be inside a ball). So a ball cannot
  dig itself down, and grows as it rolls. A held ball scrapes everything inside it out of shallow snow on an element,
  and rolls over what it has no room for in deep snow and on the ground (section 4.5).
- **Snow over balls:** snow fills the room under a ball (`ceiling`, its underside). To get further it has to stand
  higher than the ball (`roof`, its top) and then lies on it: what a column holds beyond its `ceiling` is on the ball,
  and `heightOf` adds the ball under it. Growth never goes beyond the ceiling. Such snow does not push the ball, or a
  heap beside a ball would lift it out through the snow. For the same reason a ball at rest is carried by the snow round
  it and never raised by it (`bearingAt`). Only a ball that a hand drags takes along all in its way. Balls are drawn as
  far as they stick out of the snow in front of them (6.7), a held one whole.
- **Landing snow runs downhill** (`restingX`): on a face steeper than `0.89 · steepness` it goes on down to where it can
  lie, at most 600 px, and over a ball only if it stands higher than that. Without this a ball that bursts at the side
  of the page, or snow caught between a ball and the side, would build a spike there.
- The ball keeps the share `pickup`. A free ball rolling above 45 px/s keeps the share `pickup / 0.75`, at most all, so
  that by default it leaves no bumps in its own way. A held one, or one that ploughs, keeps `0.9 · pickup`, which gives
  the measured ball. The rest becomes a loose, round heap, or falls over the edge: ahead of a ball that is held or
  ploughs, behind one that rolls. No ball drives a bank that stands more than 90 px above its underside: the rest passes
  over it and stays behind. A ball held on an element and moving drives a bank before it that is shorter and steeper
  than the pointer's, and not dense: at most `4 + 0.24 · sqrt(area) + r / 4` px high. From 60 % of the largest ball's
  snow it keeps ever less, and at `maxRadius` nothing: a ball never grows until it bursts.
- Less than 0.1 px² of rest stays with the ball, unless it is full-grown. Pushed off the end of an element speck by
  speck, it would fall as a stream of crumbs.
- A rolling ball also peels a thin layer (up to `4.7 · pickup` px, all of it from 45 px/s on) off the snow it comes to,
  pressed or not, except where it climbs more steeply than 0.15. It takes it in the shape of its own front, so ball and
  groove fit, and it runs on the floor of its track. The ball remembers how far it has peeled, so every column gives the
  same layer once and it cannot dig itself in. The layer comes in over 0.15 s, no faster than the ball can drop.
- When a ball grows, speed and spin drop so momentum is conserved (the new snow was at rest). This, more than rolling
  resistance, is what stops a ball on snow. A ball standing on something grows round its underside, not into it.

A ball on a slope therefore gets the textbook `5/7 · g · sin θ`, and a ball nudged uphill rises at most `0.7 v² / g` and
rolls back.

### 4.5 A held ball never trembles

A held ball ignores snow contacts and takes whatever snow is inside it, so nothing soft fights the hand. Within 6 px of
the surface below, it goes right down to it (the bare track seen in the reference behaviour), and from 24 px it is drawn
there, at most 1.4 px for each px of the hand, so that it never snaps down.

**On the ground it rolls over what it does not take up.** In three dimensions snow that a ball has no use for goes round
it; here it would all pile up in front, and a full-grown ball would bulldoze the page bare. So of the snow in its way a
ball takes `0.9 · pickup · appetite`, where the appetite falls from 1 to 0 over the last 40 % of its growth, and the
rest is pressed under it to half its height. The ball rolls that high above the ground (`rideHeight`, from the mean
depth 0.8 radii to each side of a point half a radius ahead). The snow lifts it there at 60 /s but no steeper than 0.6
px per px of its way, as the hand alone would be too slow and leave a heap. Its underside is never lifted above the
hand: in deeper snow it goes through what it has pressed, or it would float up out of the hand.

**On an element it clears shallow snow and rolls over deep snow.** The measured ball leaves bare box behind it, so with up
to 24 px of snow beside it a ball takes or pushes ahead all that is in its way. From there on it rolls over ever more of
what it has no use for, and from 40 px over all of it, as on the ground. The snow beside it is read from one to two radii
away, on the deeper side, and so counts the bank it pushes: that is rolled over before it can grow into a wall. Without
this a ball stood all the snow of an element up before it, taller than itself. The hand is often lower than the ball can
go there, so the ball is lifted until its underside is level with where its middle would be on the bare element, at most.

A held ball takes in all the snow above its underside as
long as that is no more than lies in its way: 60 px high, or three radii where that is more, times the way it goes, and
400 px²/s besides. In deeper snow the rest stays lying over the ball and falls in behind it, so a press deep in snow
starts a small ball that grows, and opens no shaft. Nothing breaks a ball in the hand, not even its size.

The goal is the pointer minus the grab offset, **first moved out of elements and walls**, so the hand never pulls into
something solid. The ball follows as a critically damped spring with `stiffness = 3600 · gripStrength / (1 + (radius /
8.6)²)` and `damping = 2 · sqrt(stiffness)`, solved implicitly so that no setting can make it oscillate. This matches
the measured 31 rad/s at 14 px and 24 rad/s at 20 px. No ball is slower than the largest one measured: `radius` counts
as 20 px at most, or a full-grown ball would trail 200 px behind a quick hand. A stack counts with its whole weight.
Gravity does not apply. A held ball never breaks from the hand's own pull, though it can break a joint by jerking. On
release it keeps its speed: that is the throw. Until something disturbs it in its sleep, its fresh surface clings to
snow it stops on (slopes up to 45° at stickiness 1, less with less friction or rolling drag), so that it does not come
rolling back down its own track. Until then it also rolls harder on snow (0.12 of its radius), as no heap before it
brings it to a stop.

**A stack in the hand** (`physics/carry.ts`). The held ball goes where the hand goes and the joints pull the rest along,
so it is as true to the pointer as a ball on its own. The pull is that of one ball with the mass of the whole, halved,
and critically damped, so a stack follows slower and never overshoots. The goal is moved so that no other ball of the
stack is pressed into an element, or deeper into snow than it would lie. A ball stops at the side of an element that it
would have to pass through, even where the hand is nearer to the far side. A held ball with the rest standing on it is
held level and slid, not rolled. One from which the rest hangs turns in the grip: a wrist of twice the stiffness of the
stack's own weight, at 0.6 of critical damping, lets it swing and come to hang straight. Let go slower than 120 px/s,
the stack is put down and stops; faster, it is thrown.

### 4.6 Bonds

A ball counts as standing on another only within 60° of straight above it; further to the side it leans against it, adds
no height to a stack and wears no face. A face and arms belong to the ball they appeared on: they fade in and out there,
and are never put on a tumbling ball.

Two balls get a bond when they touch, one within 32° of straight above the other, with relative speed under 40 px/s for
0.05 s: wet grains freeze together at once. A pair whose joint has broken under load waits 0.25 s, unless the upper ball
carries nothing and nothing presses from the side. No bond forms on the highest ball a stack may have, nor under a
ball more than 1.25 times as wide as the one below: that one tumbles off, as so narrow a foot would give way. It is one joint
that holds position and angle. Over 0.4 s the upper ball sinks 18 % of its radius into the lower one, so a snowman reads
as one body and not as beads, and is pressed up to 4° closer to upright. Only the joint's hold moves; the balls follow
it, each pushed by the other. The rest of a lean stays, so a ball set down askew stays askew, and one whose weight the
base cannot balance tips over with it. With `stickiness` 0 there are no joints at all.

The angle is held by a turning spring (`18 · S · neck³` per radian, a quarter of critical damping), so a neck flexes and
springs back. Turned further than 0.6 of what would break it (about 4°), it gives, and keeps the bend, unless it is
carried. The weight on a neck holds it straight besides: bending it takes up to `push · neck` before the ball tips on
the edge of the neck, reached within 0.01 rad. Without that a tall stack would buckle.

`load = max(pull, shear) / (neck² S) + max(0, |bending| - push · neck) / (2.2 · neck³ S)`, with
`neck = 0.6 · min(r1, r2)` and `S = 120000 · stickiness · min(1, 0.35 + 0.65 · age)`: weight resting on a neck has to
be overcome before bending can pull it open. Compression never breaks it, and it strengthens over one second, as
freezing does. Above 1 the neck cracks: it goes slack, sheds a few crumbs out of its sides (3 % of the smaller ball's
snow, taken from both balls; with `spray` 0, none) and parts after 0.06 s more of that load, or at once at 2.5; a crack
that is let be freezes again. A ball put on more than 32° off the top gets no bond and rolls off, and a bond on a
standing stack that leans more than 70° for 0.12 s lets go. A pair wedged from the side in a heap waits four times
longer for each joint between them that broke under load, so that a heap can come to rest. With these numbers a hanging
9 px ball uses 40 % of its joint.

**The foot** (`physics/foot.ts`). The lowest ball of a stack, once calm on snow or an element, stands on two points: the
ends of a flat half its radius to each side. Each is a damped spring which only pushes, with a friction of 1 that drags
its grip along when it slides. Their stiffness gives the stack 7 times what its own weight needs to stay up. They are
implicit, and solved in turn with the joints, so that a light ball carries one of 27 times its mass without being
shaken. One that has been pressed down lifts the stack at no more than 60 px/s, or it would throw it into the air. Sway,
rocking about one edge and toppling follow: with three balls it rights itself from 17° and falls from
further. A hand that brushes a stack slower than 60 px/s pushes it in proportion more softly, and on a lighter world as
much as its weight there allows, so that it leans and never creeps over. The contacts under such a ball still say what
it rests on and whether it breaks, but carry nothing. A foot keeps to the line it packed when it was planted, and
follows the snow down only where both ends have lost it, or one end has been dug out from under; that end then bears at
the edge of what is left. It is taken away when the ball is held, carries nothing, leaves the ground or has turned a
radian, and only planted where the weight of the stack lies over the flat: one that has gone over has its weight beside
its base. A stack on its foot sits in the slow wind near the ground and feels 0.7 of its speed, so a gale leans a
snowman about 2°. For a visitor who asks for less motion, what stands on a foot loses its speed at 20 a second and comes
back without swinging past.

**Weight shows.** A calm ball on snow or an element settles 8 % of its radius, 14 % with others on top, and its outline
is flat there. A rolling or held ball is round, and so is one that is held only by its sides, more than 18° from straight
below: between two elements, say, where nothing is under it.

**Broken balls leave soft mounds.** Fresh crumbs slump: no peak sharper than 1 px of height difference between
neighbouring columns 6 px apart may remain a second after landing.

A joint that lets go emits no event.

No joint forms above `maxStack` balls, and one that is there because the setting was lowered lets go. Snowballs are not
quite round, so a ball that cannot freeze to the one under it never balances on it: contacts between such two are at
least 0.06 rad off upright. Above `maxBalls` the oldest loose ball breaks, or the top of the oldest stack if none lies
loose; never the newest ball, nor what the hand carries. A ball stops growing at `maxRadius`; one left above it, because
the setting was lowered, collapses, unless it is held.

### 4.7 Sleeping

Balls joined by contacts or bonds form a group, which rests on whatever any of them rests on. A ball stuck between an
element and the side of the page rests on that element. It sleeps when every member has stayed within 2 px of one place,
and turned less than 2 px at its rim, for 0.5 s; after 4 s in one place it may turn, as in a heap of loose balls some
would turn each other for ever. A foot whose stack still moves at 4 px/s or more at the height of its
weight is not calm. Distance, not speed: a ball leaning on another on soft snow can tremble at several px/s for ever
without going anywhere. It wakes on a moving ball or the pointer touching it, its surface moving or going, the snow
under it dropping by 0.5 px, wind above its resting resistance, or a settings change.

A ball that stays deep inside an element for 0.25 s, because a dialog or a card came down on it, or pressed below the
bottom of the page, is crushed. Its crumbs come out at the nearer end of that element. Where the element stands on the
bottom of the page there is no room for them, and they are gone: nobody could see them there.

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
the page. With no wind and no storm only the weakest curls are left, 5 px/s at most, and only flakes feel them: they
bend a flake's path by a few px, and its neighbours' alike (`fade` rises from 0 to 1 over the first 20 px/s). A new
setting is a wind getting up or dying down (`Wind.average`); a new world starts in its weather. Only balls slower than
60 px/s cast shelter, the strongest lee wins, and an element's lee starts below its corner radius.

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
  came nearer, at most 4 % more in a step; of those too many, half as many as the weather
  wants are replaced as they land or leave, or the sky would empty from the top.
- **Crumbs:** as heavy things, with a 0.6 s time constant (divided by `airDrag`), plus gravity. Snow leaving a field is
  split into up to six crumbs of scattered speed and size, so it sprays instead of drawing a dotted line.
- **Balls:** `acceleration = AIR · airDrag · |w| w / radius`, where `w = 3.5 · air - velocity`. One formula is both wind
  and air resistance. The 3.5 is a screen gain: the scene's wind speeds are small compared with real ones. The sideways
  `3.5 · air` is at most 1100 px/s, so that a storm does not blow a snowman apart.

Wind push on a ball, px/s². A ball asleep on snow wakes above 225 (0.15 of gravity, times `rollingDrag`).

| Wind | r = 5 | r = 12 | r = 25 |
| ---- | ----- | ------ | ------ |
| 40   | 12    | 5      | 2      |
| 220  | 356   | 148    | 71     |
| 300  | 662   | 276    | 132    |

So a breeze moves nothing, a gale rolls small balls, and a snowman stands.

### 4.9 Lying snow in the wind (`snow/drift.ts`)

The standard model for blowing sand and snow. Walk the columns downwind, carrying a flux `q` (px²/s; kept between calls
as an area, `field.flux`, so that snow is conserved exactly for any step):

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

In a wind of more than 40 px/s, the storm's share included, the page is not the whole world. The air arrives at each
surface's upwind end already holding all it can at the wind there, from snow that lies beyond; what arrives is booked as
created, and what of it is still carried at the downwind end goes on as lost. Without this the upwind end of everything
was stripped bare within a minute. Snow this fine sinks at 45 px/s, so what blows off the end of an element comes down
beyond the page; only in a calm does it fall there as crumbs. In a calm, when only a passing pointer stirs the snow,
nothing arrives: an element starts from nothing and the ground takes back upwind what it sent off downwind.

In that wind the air also leaves a crest that drops away: under a line falling 0.2 px per px from it (11°, Tabler 2003),
half of the capacity is gone, and after coming down the air gets back its lifting over 150 px. Drifts get a face, and no
trench is dug behind them.

What arrives does not depend on the `growth` setting: it is snow that already lies upwind. It settles only where a drift
still has room, so it cannot pile without end.

- The 36 px lag smooths anything shorter than itself, so no spikes grow. The crest term moves mounds downwind.
- Wind speeds up over a hill by about twice its height over its half-length (Jackson and Hunt 1975). That is what stops
  the drift in the lee of a box: after three minutes of a full storm it stands some 60 px high.
- Less capacity in shelter means snow drops there: drifts.
- A drift stands no higher than 1.4 times the natural depth, so where nothing can grow nothing drifts. Crumbs that fall
  from an element onto a ground drift that is full leave the page.
- The wind goes round a ball or a snowman, so the drift behind one is a low tail: it comes up to a quarter of a line
  that falls 0.2 px per px from the crown. A wall would have a drift nearly up to its top (Tabler 2003).
- The snow on an element is itself a hill: `hill` is at least `2 · depth / half its width` (at least 150 px), coming in
  from the windward end to the middle. So a storm carries off more the deeper the snow lies, and a box of 656 px settles
  at about 30 px, a third of a snowman, instead of filling up.
- Within 24 px of a side that the wind blows against the air is held up, so what falls off the windward end drops down
  that side and is not blown back in.
- It is exactly conserving, with the ledger. In a calm the ground's flux re-enters upwind, carried in `field.flux`; in a
  wind what arrives equals what leaves over flat snow, so flat ground stays flat either way.
- The air holds at most 900 px²/s, and up to 2.5 times that over what sticks out, so that the hardest storm still takes
  more snow off an element than a weaker wind.
- Firm snow moves five times slower.

**Seen** (`physics/air/streaks.ts`): `field.passing` keeps the flux over each column, and grains are emitted by the root
of it, in streamers about 130 px long that travel at 0.7 of the wind. Most hop 1 to 12 px high (real saltation is 1 to
10 cm, and 1 m is about 150 px here) and take up the air's speed in 0.2 s. At the downwind end of an element they stream
off as spindrift, which floats in the same air as the flakes and sinks at 45 px/s. Each is drawn as the 2 or 3 px it
travels in 0.01 s, finer than a flake, and thins out over its last half second. At most 600 live, only near the view.
They hold no snow, so they change nothing: they have their own random numbers, and there are none in still air or for a
visitor who asks for less motion.

### 4.10 Sliding and creep

- **One resting angle** (`snow/repose.ts`): loose snow starts to slide at `0.97 · steepness` px per px (44°) and stops
  at 0.81 (39°); pressed snow at 2.5 and 2.2. Whatever has no time for a slide uses the middle of the two.
- **Slide** (`snow/flow.ts`, `snow/settle.ts`): every edge between two columns has a speed. A face gives way above the
  first angle, or above the second when something has just touched it (`addSnow`, `takeAbove`, `takeNear`) or a slide
  next to it has reached it. It then starts from rest and speeds up with `g · (slope − stop) / (1 + slope²)^0.9`, at
  most 600 px/s. Moving snow brings its speed along into the next column. What runs of a column is all that stands above
  a cone at the stopping slope from every lower point, and `2 · v² / 2g` more that it drags along. So a tall cliff goes
  as one and runs out in a tongue, and a small heap only slumps. 90 % of a cliff of 24, 80 and 150 px is down in about
  0.5, 0.8 and 1.2 s, and it ends at 34° to 37°. Gravity only sets the clock: on the moon a slide takes the same course
  2.4 times as slowly. Four substeps a step.
- **Grains:** on each side, the fastest edge above 60 px/s throws 6 px² of grains every second step (`spray`), at 0.3 of
  the slide's speed so that they hop down the face, and never into the bare track beside a heap.
- **Ends:** snow standing steeper than the resting angle over an element's end falls off as crumbs, with the speed of
  the slide behind it, checked on every second step. Over a rounded corner of up to 24 px radius it stands
  2.2 times that radius deeper, which gives deep snow its full ends, but no deeper than for a radius of 1/28 of the
  element's width; from 40 px it does not. An end so close to the side of the page or to another element that a
  crumb would land where it came from is a wall (`walled`), and nothing falls there.
- **Piling ahead** (`pile()`): no time to watch a slide, so a quarter of the excess over the resting angle moves
  downhill per pass. What would fall off an end is counted as lost: no crumbs are left in the air.
- **Crests:** a loose top bent more sharply than a soft mound crumbles towards its lower sides, at most 20 px/s, or
  heaps came out as pyramids.
- **Creep:** slow diffusion, 2 px²/s, keeps the top smooth once nothing slides. Only what is bumpier than the slope for
  18 px to each side moves: small bumps go in seconds, hills and slopes stay.

**Cohesion** (`snow/cohesion.ts`, `snow/cornice.ts`). With `cling` above 0, snow that has lain for a second or two has
frozen together (`field.bonded` is that part of `depth`; snow that moves arrives loose). A vertical face of it stands up
to `40 · cling` px (Rankine's critical height at 40 Pa); a taller one hangs on only as far as friction and that share
allow. Slides, piling, crests, creep and the ends of elements all ask the same question (`holds`), so a cut furrow keeps
crisp walls until a ball or more snow is too much for them. A wall too tall for itself drops the top of its crest as
lumps, once however many columns it leans back over, each clear of the next, and so does a lip that has grown heavy over
the end of an element; the break runs into the top of the pile in a curve, so that it leaves no ledge. In place of the
taper and the flank of 4.11, the cap of an element is a parabolic shoulder, `0.77 · steepness + 4 · cling` px per px
steep at the edge and level where the loaf is full, or at the middle of a thing too narrow for that, so narrow things
wear tall domes. A page does not go idle until what has moved has frozen again. `cling` is 0 in `claude-style`, and then
none of this runs.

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
  `swell = 1 + 0.14 · size · sin(2π (x / 240 + shift))`, where slow noise moves each crest a little off its even place and
  makes some higher than others. What lies in a column follows from it (`lying`), without a corner:
  - Over the last 40 px snow gathers later: `D³ / (D² + late²)`, with `late` rising to 60 px at the very end, where the
    snow slips off until there is a pile beside it to hang on to.
  - It comes up to `room` softly. From an element's end `room` rises `0.77 · steepness` px per px, or growth would slide
    snow off for ever. Under another element it is the free height, and rises by only 0.2 px per px from there to the
    sides, so that no trench with walls forms under a box.
- Ground `cap = 190 · groundDepth · (0.57 + 0.66 · d²) · (1 + 0.3 · noise(x / 260))`, at most 35 % of the content height,
  where `d` is the way from the lowest place to the side of the page. That place lies up to 12 % of the width off the
  middle.
- `startDepth` is the depth on arrival (never above `cap`, and less towards the ends).
- `cover(depth)` lays snow as if it had fallen until it was `depth` px deep on open elements, and 0.4 of that on the
  ground, so that a page can begin the same whatever its `growth` is.

- **No higher than that for long** (`sink.ts`): what is heaped up higher than `10 + 1.45 · cap` px, by breaking balls or a
  page that got narrow, sinks with a time constant of 3 s. For `cap` counts at least 0.35 of the greatest on that surface.
  Snow that balls stand in is left alone.
- Snow that holds together would stand round a ball in a shaft. It grows no higher than 1 px per px away from the ball's
  top.
- An element gets its starting snow once. One that goes and comes back gathers snow like any other.

Falling flakes are decoration: they vanish where they land and add no snow. Depth has this one source.

### 4.12 Snow that gives way (`physics/crush.ts`, `hollow.ts`, `rim.ts`)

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
  packed snow under its middle: the deceleration grows with the square of the depth, up to 40 g, and only ever slows the
  fall. It never throws the ball back.
- A ball lying still settles to `(0.7 + 0.06 r) · 2 · compaction / (1 + compaction)` px, then presses no further, so it cannot dig. A rolling one levels the
  snow just ahead and pays for it in speed; the groove stays.
- A hard landing throws up to 3/4 of what it presses out of the crater (none below 100 px/s of fall): a rim on both
  sides, and crumbs that leap from its lips when fast. Above 450 px/s it also raises a puff of powder. With `spray` 0
  there are neither.
- Impact breaking counts 0.65 of the speed (4.3), so snow that gives way saves a ball that hard snow breaks.
- Slides, creep and flow move light snow first. Dense snow that does move arrives dense, or it would stand taller where
  it landed and slide back; and it arrives loose, as pressed snow that slides has broken up.
- Growth fills by height, so a track closes again as snow falls.

**Without compaction** a landing still leaves its mark. Once the blow has been judged, so that a ball breaks from the
measured height, a ball that survives it knocks a hollow into loose snow: up to 0.35 of its radius at 600 px/s and none
under 100, never more than half the loose snow. Less than 3 px of it, crumbs on a firm floor, do not give way. It goes
on down with 0.4 of its speed, and with all of it at `bounce` 1, which the snow then gives back. One landing leaves one hollow. The snow becomes a rim on both sides, and a landing over
450 px/s raises a puff, which hangs over the snow and does not sink into it.

## 5. Pointer

The canvas receives no events. We listen on the target (the window for a page) and take a press only when it starts on
snow or a ball.

A **page control** is a link, button, form field, `label`, `summary`, or audio or video with controls; anything inside
`[contenteditable]`, `[draggable=true]` or `[data-snow-ignore]`; or an element with the role of a control (button, link,
checkbox, switch, tab, menu item, option, slider, text box and the like), also inside a shadow root. On something marked
`[data-snow-ignore]`, and on a modal dialog or popover that is not around the snow itself, not even a ball is taken; and a
pointer over such a dialog does not plough what lies under it.

| Gesture                                             | Result                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| mouse or pen hovers                                 | ploughs, rolls up balls and rolls them along. Never cancels the event |
| press on a ball                                     | take it (even over a link)                                            |
| press on snow that is not on a page control         | start a ball and gather                                               |
| press anywhere else                                 | not ours: links, selection and dragging work                          |
| move while holding                                  | the ball follows and grows                                            |
| hold still                                          | gathers 900 px²/s from both sides, within `radius + 12` px            |
| release                                             | the ball keeps its speed                                              |
| touch on a ball                                     | take it; cancel `touchstart`                                          |
| touch that stops a page still gliding               | the page scrolls on: such a `touchstart` cannot be cancelled          |
| touch on snow, moving at once, mostly up or down    | the page scrolls                                                      |
| touch on snow, moving at once, mostly sideways      | plough; cancel `touchmove`                                            |
| touch on snow, still for 350 ms                     | gather; later moves are ours                                          |
| second finger, `pointercancel`, Escape, window blur | put the ball down with no speed                                       |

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
  `0.9 · steepness · L / 4.7`: a front at about the angle of loose snow (42° at the toe, 28° on average) rolling over
  into a crown. `L` follows from the snow it holds. Against the disc it leans back at 2 px per px; what stands steeper
  than that comes down (`shearFace`).
- **The pointer can carry only so much:** a bank `(15 r + 1.3 d) / sqrt(steepness)` px long, where `d` is the deepest
  snow it has met. In 24 px of snow that is full after some 280 px. The surplus runs back over the disc in small slides
  and lies down behind it, part of it as crumbs when fast. At the side of the page the room ahead runs out. The nearer
  the pointer comes the less snow gives way to it, so it rides up over a heap that leans on the side. Snow there rises
  at most `0.89 · steepness` px for each px the pointer comes nearer, as the front of a moving bank does; what finds no
  room so soon runs back over the disc. Off the end of an element falls what the bank holds past it, no faster than the
  pointer goes: 0.45 of it as clods of about 160 px², the rest as crumbs. The crumbs leave from the
  snow over the last 30 px before the end, and the clods from the end itself: nothing starts out of the empty air. The
  same goes for what a ball pushes over an end.
- A stab straight down parts the snow to both sides, unless the hand was just moving sideways.
- **Spray:** of the snow met for the first time (never of the bank, which is cut again at every step),
  `0.3 · F / (F + 7) · spray` flies, `F = v² / (g d)` for a pointer moving sideways at `v` through `d` px of snow: about
  1 % at 100 px/s, 15 % at 500 and 28 % at 2000 in 24 px. It leaves from the crest of the bank at 0.4 to 1.5 times the
  speed of the pointer, counted from 60 to 400 px/s, and rises faster the faster the hand is. On rising ground the crest is
  looked for within `6 r` only. All that one step throws up leaves in at most 40 pieces and 12 % of the free places for
  grains, and no piece is larger than a clod.
- A hovering mouse or pen reaches snow `6 + 9 · ploughSize` px below it, since its own plough has just cut there.
- Gathering stops at `maxRadius`. A just-released ball is not pushed until the pointer leaves it. A push outlasts the
  last movement by 0.05 s. A pointer that reappears over 40 px away after 0.25 s ploughs no line to get there.
- **Carrying a stack:** see section 4.5. Joints take ten times more while their stack stands on the held ball and 25
  times more while it hangs from it, so that a brisk hand does not tear it apart. Let go, they are as weak as before.
- **Rolling with no button down:** a sideways sweep slower than 450 px/s (evened out over a few steps, and as fast as it
  is for the snow: slower at a low `timeScale`) that has gone
  45 px through snow scoops up a ball in front of the pointer. The hand then holds it as in section 4.5, 3 px ahead of
  the pointer at the pointer's height, so it grows, clears a track and stops with the pointer. It is let go, with no
  speed, when it lies still after the pointer has rested 0.25 s, and also when the pointer turns back by 6 px, passes it
  or leaves it by more than `2 r` up or down. A pointer low in the deep snow that carries the ball has not left it. A loose ball that the pointer comes against from the side is rolled along
  the same way, and is never struck, however quick the pointer: one that comes from above, or is on the ball already, is
  a hand that wants to take it. So is one that has not come 45 px straight sideways first, as when it draws circles
  round the ball, unless it swipes at over 900 px/s. One that
  is past the ball before it was ever beside it knocks it aside at 55 px/s. A press within `4 + r` px of a ball takes
  it. With `pickup` 0 no ball forms.
- **Leaning on a stack:** at most 600 px/s, no bounce, and only sideways when the ball is resting on something. The
  pointer is followed through the substeps, so that a fast one does not jump over a ball. A stack only leans away from a push, wherever it is touched: the push has, at most, the turning that would lift
  one end of its foot. It falls to a swipe: a pointer that enters one of its balls and leaves the other side within 0.1
  s strikes that ball with a tenth of its speed. So a hand can come near a snowman and pick it up.
- Paused snow does not listen to the pointer at all, so that a touch on it scrolls the page.
- While holding, cancel `selectstart`, `dragstart` and `contextmenu`. After a drag over 4 px, swallow the next `click`,
  so a throw across a link does not follow it.
- A press captures the pointer, and the moves and ends of a press are heard before the page can stop them, so a ball is
  also let go over an iframe or a map. A finger's events are lost when the page removes what it landed on; the ball is
  then put down as the finger lifts.
- The cursor is `grab` over snow or a ball and `grabbing` while holding, set on the target and restored.
- `interactive: false` adds no listeners.
- The snow is decoration for screen readers. The playground offers buttons for "Add ball", "Add snowman" and "Clear".

## 6. Modules

### 6.1 Who may import what

| Module                                            | May import                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `math.ts`, `geometry.ts`, `errors.ts`             | `math.ts`, and types from `model.ts`                              |
| `color.ts`                                        | nothing                                                           |
| `settings/`                                       | `settings/`, `errors.ts`, `math.ts`                               |
| `model.ts`                                        | types from `settings/`                                            |
| `snow/`                                           | `snow/`, model, math, geometry                                    |
| `physics/air/`                                    | model, math, geometry, `snow/`, `physics/air/`                    |
| `physics/`                                        | model, math, geometry, `snow/`, `physics/`                        |
| `interaction/hand.ts`, `interaction/snow-grab.ts` | model, math, geometry, `snow/`, `physics/`, `snow-grab`           |
| `world.ts`                                        | the line above, `settings/`, `errors.ts`, `interaction/hand.ts`   |
| `render/`                                         | model, math, geometry, color, settings, and types from `world.ts` |
| `page/`                                           | model, math, errors, color, `page/`                               |
| `interaction/{listen,mouse,touch,session}.ts`     | model, math, errors, each other, and the type `Hand`              |
| `index.ts`, `api/`                                | everything                                                        |

ESLint enforces this. A second type check with no `DOM` library covers the DOM-free files.

### 6.2 Shared files

| File          | What is in it                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `model.ts`    | the data that modules pass to each other, with the unit and meaning of every field              |
| `geometry.ts` | the size of a ball for its snow, the outline of a rounded rectangle, how high lying snow stands |
| `math.ts`     | small number helpers; `createRandom` and `noise` are the only sources of chance in a simulation |
| `errors.ts`   | `SnowError`, the "did you mean" hint and the clamping of a number out of range                  |
| `settings/`   | `definitions` (type, range, default), `help` (words), `presets`, `resolve` and `check-value`    |

A few words mean the same everywhere:

- **surface**: any obstacle; only those with a **field** carry snow. A field is a row of **columns**.
- **depth** is an amount of snow in px, **height** is how high it stands (4.12). Part of the depth may be **firm**
  (pressed by a ball), **packed** (dense) or **bonded** (frozen together); **loose** is what is not firm.
- **ceiling** and **roof**: how high the underside and the top of a ball are above the base of a column it stands in.
- **area**: an amount of snow in px², whether it lies, flies or is in a ball.
- **grain**: a piece of snow in flight: a crumb, a lump, a patch on a wall, or a piece still on its way.
- **bond** or joint: what holds two stacked balls together. **Grip**: the hand holding a ball. **Pusher**: the hand
  moving without a ball.
- **spill**: the function through which snow leaves a field, to fly on as crumbs.
- **ledger**: the snow created and lost so far (6.6).

### 6.3 `snow/`

| File                     | Job                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `field`                  | makes columns, finds the one at a place, and holds the small changes all others use |
| `resize`                 | fits lying snow to an element that changed its size (3.4)                           |
| `around-balls`           | what a ceiling and a roof mean for the snow in a column (4.4)                       |
| `add-and-take`           | lays snow down as a heap; cuts it level or scoops it out                            |
| `capacity`, `grow`       | how deep snow can get, and how fast it gets there (4.11)                            |
| `repose`, `cohesion`     | how steep loose snow stands, and how tall frozen snow does (4.10)                   |
| `flow`                   | one substep of sliding (4.10)                                                       |
| `settle`                 | a whole step of it: slides, blocks that break off, crests, ends of elements, creep  |
| `cornice`, `tumble`      | frozen snow that breaks off as a block; grains that leap off a slide                |
| `sink`                   | lets heaps that are too high sink (4.11)                                            |
| `drift`                  | what the wind carries (4.9)                                                         |
| `plough`, `heap`         | the pointer sweeping snow aside, and the bank before it (5)                         |
| `stroke`, `side-of-page` | what a sweep remembers, and what changes near the side of the page (5)              |

`flow` moves snow and reports which faces broke; `settle` then drops their blocks, so nothing changes the columns in the
middle of a pass.

### 6.4 `physics/` and `physics/air/`

`balls.ts` holds all balls and joints and runs their substeps in the order of 4.2; the other files each do one part.

| File                           | Job                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `ball`, `shape`                | one ball: its state, how it grows, its outline                                        |
| `forces`, `hand-forces`        | weight and air; the pull of a grip and the push of a passing pointer (4.5, 5)         |
| `collide`, `snow-contacts`     | finds contacts, with things and with lying snow (4.3, 4.4)                            |
| `touching`, `solver`           | all contacts of a substep; solving one of them (4.3)                                  |
| `footprint`, `ceilings`        | balls take the snow inside them, and tell each column where they are (4.4)            |
| `track`, `pushed-snow`, `ride` | the groove behind a ball, the heap before it, and rolling over snow in the hand       |
| `crush`, `hollow`, `rim`       | snow that packs under a ball; the hollow of a landing and what flies out of it (4.12) |
| `breaking`, `burst`            | which hits break a ball, and what it turns into (4.3)                                 |
| `bonds`, `joints`, `stack`     | one joint; when joints form and let go; what hangs together (4.6)                     |
| `foot`, `carry`                | what a stack stands on, and a stack in the hand (4.6, 4.5)                            |
| `rest`, `limits`               | support, flattening and sleep (4.7); how big and how many                             |
| `surfaces`, `keep-inside`      | elements that move, resize or go, and a page that gets narrower (3.4)                 |
| `shove`, `squeezed`            | balls that an element pushes, passes over (3.4) or comes down on (4.7)                |
| `placing`, `under-ball`        | room for a new ball; the surface and columns under one                                |

| File in `air/`               | Job                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `wind`                       | the one wind, made of `eddies`, `shelter`, `puffs`, `detour` and `swirls` (4.8) |
| `bins`                       | things filed by place, so that a point of air asks only those near it           |
| `flakes`                     | falling flakes, which are decoration                                            |
| `grains`, `grain-store`      | snow in flight and where it is kept                                             |
| `lumps`, `patches`, `pieces` | the grains that are not plain crumbs (4.3)                                      |
| `rubble`, `dust`             | clods and powder thrown up by a tool; the powder a burst leaves hanging         |
| `streaks`                    | blowing snow as it is seen (4.9)                                                |

When there is no place left for a new crumb, its area is added to one already in flight, so none is lost.

### 6.5 `world.ts`, `interaction/`

`World` owns all state, runs steps (4.1, 4.2) and is all that `api/` and `render/` see of the simulation. Who uses it
empties its list of events. `World.resting` tells when nothing can change but by growth, so that drawing may stop.

`interaction/hand.ts` decides what a press, a move and a release do, in world coordinates, and `snow-grab.ts` takes snow
up into a ball. `listen`, `mouse`, `touch` and `session` turn browser events into those calls.

### 6.6 Snow is conserved

`total snow = fields + balls (waiting ones too) + crumbs = ledger.created - ledger.lost`.

Created only by growth, `startDepth`, `pile`, `cover`, `addBall`, `addSnowman` and what a steady wind brings from upwind
(4.9). Lost only by leaving the world, `clear`, falling off an end while `pile` runs, removing an element that is out of
sight, crumbs shut in between walls on a bare element or by balls that fill the page, dropping a field that cannot be turned into crumbs, being carried on past the downwind end by a steady wind
(4.9), or blowing onto a ground drift that is full (4.9). Every other change takes from one place exactly what it gives
to another.

### 6.7 `render/`, `page/`, `api/`

`render/renderer.ts` draws one frame of a world and never changes it. Each layer is a painter made once per renderer,
which keeps the pictures it stamps.

| File in `render/`                                 | Job                                                             |
| ------------------------------------------------- | --------------------------------------------------------------- |
| `snow-layer`                                      | lying snow, and when to repaint its picture (7)                 |
| `snow-shape`, `snow-paint`                        | its outline; its colour and grain                               |
| `snow-crests`, `snow-light`                       | the crease and shade behind each hill, the light on slopes      |
| `snow-front`, `out-of-snow`, `footing`            | snow in front of balls, what sticks out of it, snow at the foot |
| `balls-layer`, `ball-shape`, `ball-sprites`       | balls, their outline and their pictures                         |
| `ball-contact`                                    | the soft shadow under a ball                                    |
| `snowman-layout`, `worn`, `snowman-features`      | who is a snowman, who wears a face, and how it is drawn         |
| `particles-layer`: `flakes-layer`, `grains-layer` | falling flakes; crumbs, lumps and patches                       |
| `streaks-layer`, `dust-layer`                     | blowing snow, powder                                            |
| `theme`, `textures`                               | colours; small pictures stamped many times                      |

| File in `page/`                         | Job                                                           |
| --------------------------------------- | ------------------------------------------------------------- |
| `target`                                | the element the snow lives in, checked                        |
| `stage`, `view`, `background`           | the canvas, where it goes, and whether the page is dark (3.2) |
| `elements`, `find`, `specs`, `clipping` | which elements take part and where they are (2.4, 3.4)        |
| `follow`                                | keeps up with a page that changes                             |
| `ancestors`                             | the way up from an element, through shadow roots and slots    |
| `driver`, `loop`, `visibility`          | when frames happen (7)                                        |
| `options`, `events`                     | checks what users pass in; calls their handlers               |

`api/live.ts` connects all of this for a page and `api/inert.ts` is what a server gets.

Drawing also lets the snow end between two columns, where it runs out, in a rounded tip that goes on along its top line.
It leaves out the thin drips that would trail down a corner, and draws a little snow over the foot of a resting ball,
unless the snow falls away beside it.

The simulation is a slice, and says nothing of the snow in front of a ball. `snow-front.ts` makes that up: snow beside a
ball stands as high in front of it, less a hollow a little deeper than the ball, which fills as snow comes to lie on the
ball. Balls, faces, scarves and arms are drawn above that line only, and the snow is drawn up to it. So a snowman sinks
into deep snow from below, and is gone once snow lies over it. The line is worked out for all balls side by side at once,
so `out-of-snow.ts` raises it again before a single one that lies buried among them. It climbs at most 8 px per column,
so that no slit is cut into a ball beside a cliff. And as a column knows only one
underside and one top for all balls above one another, snow on the topmost would be drawn as a pillar through the air
between them: where that air (`gap`) is more than 6 px high, only the snow under the lowest ball is drawn.

Light from the upper left, the side the balls are lit from, lightens the flanks of heaps and furrows that face it and
shades the others, and a ball shades the snow or the ball it is close above. None of this changes the physics.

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
- **Today** the whole frame measures 3.0 to 3.4 ms (`e2e/speed.spec.ts`) on a laptop, and up to 3.9 ms on one very busy
  with other work. The parts above are what it was planned from.
- **Condition:** the times above are with a canvas drawn by the graphics chip. Without it a storm costs far more than
  the budget: the worst frames take 12 to 15 ms at 1 device pixel per CSS pixel and 19 to 23 ms at 2 (`npm run bench`).
- **Many elements:** snow on an element is worked out again only when something close above it moves, and one out of view
  is not drawn. In a wind every field drifts, so a blizzard over 50 elements takes about 8 ms per frame and over 200
  about 16 ms. Time spent in a hidden tab is made up in steps of 30 s, so that such a page does not freeze on return.
- **Cached:** each field is painted to its own offscreen canvas. Painting is the dear part, so while snow slides a
  picture is repainted 15 times a second (10 for calm changes), one sliding field per frame, and only once a column has
  changed by more than 0.25 px: growing snow is repainted every few seconds. Until then every frame draws the field's
  current outline and colours it with the old picture, so edges move at the display rate and only the soft folds and
  grain lag. The light on the slopes is painted into the picture; only while snow moves more than 3 px between repaints
  (a plough, a hit) is it left out and drawn live: a map of one texel per column by 4 px, stretched over the snow, about
  0.2 ms of script for a ground 1440 px wide. Snow that lies still is one copy of a picture that has its
  outline and rim too. The soft edge on a light
  page is in no picture: it is stroked in every frame, or it would blink with each repaint. The grain is laid only over
  the rows that hold snow, as colouring air costs as much as colouring snow. Ball sprites are rebuilt when the radius
  changes by 0.5 px. The grain texture is built once per theme. Element positions are read only when something may have
  moved.
- **Drawing:** flakes are strokes too short to see with caps on their ends, square on small ones and round on larger;
  all of one opacity group and like width are one path. One faster than 100 px/s is a streak with the same ends, as long
  as the way that its speed above that takes it in 0.01 s. No `shadowBlur` or filters, and no per-frame gradients but
  the edge of the snow at a ball's foot on a light page. Surfaces and balls outside the canvas are not drawn, and their
  snow is not painted until they come into it.
- **Idle:** when `world.resting`, stop `requestAnimationFrame`; a 1 s timer grows the snow. A change on the page, a
  scroll or a transition wakes it, and it stays awake while an element moves. Paused, it looks at the page once a
  second in the same way, and lets no time pass. Off screen or in a hidden
  tab, stop everything, and on return apply the missed growth (at most one hour).
- **Size:** the budget is 62.5 kB gzipped for the script-tag file, checked in CI. It is just under that today, and the npm
  package in a bundle some 3 kB more. Comments do not count. The script-tag file has the names of internal properties
  shortened (`internal-names.js`); `E2E_FILE=script-tag npm run e2e` runs the browser tests against it. Help texts
  live only in `powder-snow/settings`, as does what else only a settings panel reads: groups, steps and units.

## 8. Settings

Each setting is described once in `settings/definitions.ts`: its group, type, range, step and default. Its words are in
`settings/help.ts`. The `Settings` type is derived from the definitions.

Types, validation, playground controls, help popups and `docs/settings.md` (generated, checked in CI) all come from
these. A missing help entry is a type error.

Every setting with its range, step and default is listed in [settings.md](settings.md), which is generated from the
definitions. `×` means a multiplier where 1 is the measured behaviour. `basic` marks what a panel shows first.

With `reducedMotion: 'respect'`, a visitor who asks for less motion gets no falling flakes, gusts or spray. Lying snow
still shows and can be touched, and a snowman does not sway back and forth (section 4.6).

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
| `ice`                    | hardly any friction: balls glide far           |
| `heavy`                  | 2.5 times the gravity                          |
| `slow-motion`            | the same steps, fewer of them per second       |
| `sand`                   | wind-blown grains with no bonds                |
| `blossom`                | petals drawn as an emoji, on pink snow         |
| `embers`                 | orange sparks and loose grey ash               |

A mode is only a list of settings. If an idea needs its own code in `physics/` or `render/`, it should first be a
setting, so that it can be combined with the others and shows up in the playground.

## 10. Tests

Vitest in Node, with no DOM shim for the simulation. `test/helpers.ts` makes a small world with one box, runs it for
some seconds, plays a hand in it and adds up its snow. `test/` has the same folders as `src/`. What the tests hold the
library to:

- **Settings:** every default is in range, presets resolve, bad input gives the documented error, the generated page is
  up to date.
- **Balls:** free fall, `5/7 g sin θ` on a slope, momentum, sliding into rolling, the share that bounces; nothing enters
  an element, and energy never rises.
- **Soft snow:** a ball nudged up 5°, 20° and 40° rises at most `0.7 v²/g + 1` px, and rolls back from 20° and 40°. A
  resting ball moves under 0.5 px in 30 s, and no snow stands inside one.
- **Stacks:** snowmen of 2 to 12 balls stand for a minute. A ball put up to 20° off the top ends within 9° of upright,
  one put 45° or 60° off falls. Carried gently a stack holds, jerked it breaks.
- **Held ball:** under 3 px/s when pressed into floor, wall and ball. It gathers, carries, throws and stacks as
  measured.
- **Lying snow:** the measured depths over time. Area is kept by slides, creep, ploughing and resizing.
- **Wind:** the table of 4.8, shelter, drifts behind things and none in a breeze, flakes evenly spread.
- **World:** seeds of random play stay finite, in bounds and conserved. Steps fed at 30, 60 and 144 Hz give the same
  state. A quiet world rests.
- **Page** (Playwright, in Chrome, Firefox and WebKit): links and text selection work, touch scrolls or plays, elements
  come, move and go, two snows share a page, `destroy()` leaves nothing, importing on a server is safe.

### Gates

`test/reference.test.ts` has one case for each measurable line of the behaviour page, run headless in the measured scene
(2280 × 1111 page, 656 × 103 box), and for what every change keeps: the same seed gives the same snow, the ledger
balances to one part in a million, and the world comes to rest. Lines that can only be judged from pixels are `it.todo`.
A line the library misses is an `it.fails` named MISS with today's number, beside a case that keeps it from getting
worse.

`npm run bench` (`scripts/bench.mjs` with `test/bench/page.ts`) times `step` and `draw` apart in Chrome without a GPU,
for 60 balls in a storm and a hand ploughing, at pixel ratio 1 and 2. Every round replays the same frames and each frame
counts with its best time, so a busy machine does not show. `--against <checkout>` alternates two checkouts.

## 11. Readability

One job per file, told in the comment at its top. Full names. Each constant sits at the top of the file that uses it
with a one-line reason. A comment explains why, not what.
