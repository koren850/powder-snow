# Changelog

## 0.1.3 (31 December 2026)

- Snowmen with a scarf keep their face and the band of the scarf in Firefox.
- A finger that is lifted just as its flick reaches a ball no longer leaves the ball held for ever.
- One sweep through deep snow on an element rolls one ball, however low the pointer is. It no longer leaves several
  behind on stumps of snow.
- A box that is dragged level across another pushes the snowmen there aside, and no longer lifts them onto each other's
  heads.
- A snowman that is lifted against the underside of a box stops there whole. Its head no longer sinks into its body.
- A ball held between two elements, or between one and the side of the page, stays round underneath, and one beside the
  snowy end of an element is no longer drawn with a bite missing.
- A snowman under which the pointer has dug the snow away no longer stands on a pale saucer over the hole.
- A finger that stops a gliding page on a ball or on snow leaves both alone and scrolls on.
- Snow that a ball or the pointer pushes over an end of an element falls from the snow there. Some of it no longer
  appears in the empty air beside the element or above it.
- Paused snow follows elements that move, within a second at most.
- Playground: scrolling the settings with a finger that lands on a slider changes nothing.

## 0.1.2 (31 December 2026)

- A ball rolled by hand through deep snow on an element no longer pushes it all up into a wall before it. It presses
  what it cannot take up, rolls over that, and leaves a low track.
- Lying snow no longer blinks brighter when the top of a hill moves: the crease behind it fades out and in.
- The bottom ball of a snowman that falls over stays round, and no longer shows its flat underside as a straight cut.
- Snow that holds together, as in `wet-snow` and `realistic`, rounds over to its ends without a small ledge.
- Grains that leap off a slide no longer leave a narrow bite in the slope.
- Snow heaped up by breaking balls, or by a page that got narrow, sinks to about the height that snow can gather. It no
  longer builds walls, and long snowfall in `realistic` levels off.
- An element of the window, such as a sticky header given in `solids`, passes over snowmen as the page scrolls. It no
  longer destroys them.
- Snow and balls keep up with elements that a CSS or script animation moves.
- An element that moves into a ball pushes it along and no longer breaks it.
- A ball or snowman falls once the element under it no longer reaches it. It no longer stays in the air beside the end.
- A snowman that was squeezed no longer hops, and one that is added stands on level ground and in view where it can.
- An element that is taken out of `surfaces` and put back does not get its starting snow again.
- Whether a ball breaks depends on its fall alone and no longer looks random in `heavy` and `realistic`.
- The settings `compaction` and `bounce` work over their whole range on snow, and quick sweeps roll balls in slow motion.
- Stronger storms strip more snow. After a storm the sky no longer empties from the top.
- Snow that holds together slopes down to balls that stand in it, instead of leaving them in shafts.
- Heaps of loose balls come to rest, and crumbs no longer trickle between two close elements for ever.
- A rolling ball is no longer drawn with a slice missing beside a buried one, resting snow no longer twitches as it
  grows, and no bare line shows under the ground of an element that ends in the middle of a pixel.
- Snowmen that are added while the snow is paused have their faces at once. Loose balls have none where nothing sticks.
- A box that is dragged over another no longer buries the balls that lie there in its snow: it takes them up. One that
  carries balls takes them along behind the other, where they used to hang in it and burst, and a snowman stays whole.
- A box that comes at several balls pushes them side by side, and no longer presses them into one another.
- A box that has balls against the side of the page passes over them, and a snowman keeps its head when a window that
  gets narrow puts a box where it stands. Both used to be pressed together or broken.
- A swipe that is past a ball in one step knocks it aside a little. It used to go right through it.
- A ball beside the end of an element is no longer drawn cut in half.
- Crumbs that strike the side of an element, or slide off a bare one, scatter and no longer fall in a straight line.
- A press on snow leaves a text field that had the focus, as a press on the page does.

## 0.1.1 (29 December 2026)

- Scrolling a page with snow no longer counts as a layout shift.
- The fast flakes of a storm have round ends instead of looking like small rectangles.
- A small ball no longer slips out of a steady sweep of the pointer and stays behind.
- `cover(depth)` also covers elements that are scrolled out of sight at the time, once they come into view.
- The snow of an element that is removed falls as a heap of fine pieces. It no longer turns into a row of dots, or vanishes
  while the page is busy.
- Paused snow lets touches through, so the page scrolls. A finger must rest 350 ms on running snow, not 200, before it
  gathers snow instead of scrolling.
- Much less work on busy pages: changes elsewhere on the page no longer redraw still or paused snow, and `pile()` and the
  first frame take less time.

## 0.1.0 (28 December 2026)

First version.

- Falling snow, lying snow on any element and on the ground, wind and drifting.
- Six playful presets beside the default: `ice`, `heavy`, `slow-motion`, `sand`, `blossom` and `embers`.
- Gusts that cross the page and curl the flakes, snow that blows round elements, and swirls behind a swipe.
- Calm air: flakes meander together, a passing hand stirs them gently, and the smallest fall behind elements and come
  out below. Storms get up and die down over a couple of seconds.
- In a wind, lying snow skates along in streamers and streams off edges as spindrift, fed by snow from upwind.
- A storm levels the snow on an element at about a third of a snowman's height, and leaves a low tail behind the
  snowman.
- A rolling ball runs on the floor of its own track.
- Lying snow moves as smoothly as balls on fast screens, and its edge on light pages is steady.
- Snow slides with speed: a loaded face hangs until something touches it, then starts from rest, runs down and out, and
  stops.
- Snow that rises above a ball runs over it and buries it. Thin snow hangs over the ends of an element as a soft
  lip, and deep snow stands there with a full round shoulder. What is left on a rounded corner lies on its curve.
- The ground rolls on in one line under elements. `cover(depth)` starts a page with snow that deep, whatever the preset.
- Every hill and heap has a bright side and a shaded one, with a crease between them.
- The pointer pushes a dense wedge of snow that travels with it, and can only carry so much: the rest runs back over it
  into the track. At the side of the page it rides up over a heap that leans there. Faster swipes cast more of it. Deep
  under the snow the pointer leaves a furrow, and a trembling hand digs no hole.
- A ball rolled over the ground takes up what sticks and presses the rest under it, so it leaves a track and no dunes.
  It stays close to the pointer however big it is, and holds on to the snow it stops on.
- A held ball cuts a bare track on an element without climbing its own bank. Let go on the move, it rolls on, packing
  the snow, and comes to rest after a few ball widths unless it is thrown.
- Snow pushed over the end of an element, by the pointer or by a ball, falls as clods and crumbs that spread where they
  land.
- Balls and snowmen sink into deep snow from below, with their arms and scarves, and are gone once it covers them.
- A slow sweep of the pointer rolls snow up into a ball with no button pressed. The ball stays just in front of the
  pointer and stops when it stops, so it is easy to take. A quick sweep only pushes the snow.
- A ball that lands on loose snow leaves a hollow with a rim.
- Snow at the side of the page slides down to a natural slope instead of standing as a spike.
- Pushing snow, rolling and throwing snowballs, and building snowmen, with mouse, pen and touch.
- A broken ball comes apart from where it hit into lumps and crumbs with a puff of powder, and leaves a low heap of
  about its own size; lumps lie a few seconds before they slump. Snow that clings leaves some on walls.
- Balls stay where they are put: one set on another freezes to it at once, and a dumped pile mostly stays together.
- A snowman sways, rocks and topples in one piece; its necks bend, crack and shed crumbs, and each face stays on its own
  ball.
- A ball stands on another it can balance on, if it is at most a quarter wider than that one; a bigger one tumbles off.
  A ball set down askew stays askew, and a stack that cannot stand tips over in one piece.
- A snowman picked up by any of its balls stays at the pointer, swings and hangs straight, stands again when put down,
  and leans away from a pointer that brushes it, however slowly.
- Balls are never lost when the page or a box gets narrower, and one ball too many never costs a snowman its base.
- When an element changes width, the balls and the snow close round them stay as they are, and the rest gets deeper or
  thinner. Where that leaves too little room, as on a turned phone with many balls, the balls rise with the snow.
- Snow that gives way (`compaction`): balls leave craters with rims and grooves, and deep powder saves a falling ball.
  Off in `claude-style`.
- Snow that freezes together (`cling`): cut walls stand crisp, narrow things wear tall loaves, and heavy lips break off
  as lumps. Off in `claude-style`.
- Eight presets, with `claude-style` as the default. It recreates the holiday snow on claude.ai, designed by Anthropic.
  Unofficial, not affiliated with or endorsed by Anthropic.
- ESM package with types, a `powder-snow/settings` entry for settings panels, and a script-tag build.
- Respects the system's reduced-motion setting and is safe to import on a server.
