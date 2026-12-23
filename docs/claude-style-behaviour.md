# How the snow on claude.ai behaves

The `claude-style` preset recreates the holiday snow on claude.ai, designed by Anthropic. This page describes what that
snow does **as seen on screen**. Numbers come from reading the pixels of the public page on 23 December 2026, in a
2280 × 1111 px page area with a 656 × 103 px message box. No code from claude.ai is used or quoted here.

Sizes are CSS pixels. "About" means the measurement was rough. Points under *Not measured yet* are impressions, to be
checked side by side before release.

## Falling snow
- About 73 visible flakes in 570,000 px², so roughly 130 per million px². Calm and sparse.
- Flakes cover 1.2 to 3.9 px² each (median 2.1): soft dots of about 1 to 2.2 px across, partly transparent.
- Small flakes fall at 16 to 20 px/s, large ones at 25 to 35 px/s. Bigger looks nearer.
- Sideways drift is gentle, between -4 and +8 px/s.
- Falling snow is drawn over the whole page area, and does not block clicks.

## Snow on the message box
Depth along the box, in px, after the page opened:

| Seconds | Middle (range) | Near the rounded ends |
|---|---|---|
| 20 | 0 to 2 | 0 |
| 27 | 5 to 6 | 0 |
| 34 | 7 to 9 | 0 |
| 48 | 11 to 14 | 0 |
| 64 | 14 to 19 | 0 to 2 |
| 91 | 18 to 26 | 0 to 6 |

- Growth is quick at first, then keeps slowing down.
- With the page clock moved forward: 37 to 57 px after about 5 more minutes, 45 to 75 after 10, 54 to 87 after 20.
  From then on it stays at about 57 to 90 px.
- The top is a smooth line with two or three broad, low swells. No spikes.
- The snow follows the rounded corners and hangs slightly over both ends as a soft lip. The lower edge is a little wavy.

## Snow on the ground
- Nothing gathers in the first minutes. It starts some time between 5 and 10 minutes after opening.
- 7 to 30 px about 5 minutes after it starts, 37 to 141 after 10 more, 67 to 243 after 20 more, 78 to 283 after 30 more.
- It forms broad hills across the page, highest near the edges, lowest around the middle.

## Look
- Dark theme: off-white snow (about `#e8e8e6`) with soft, broad, slightly darker shadows and fine grain. No outlines.
- Balls are the same colour, slightly irregular circles with soft shading towards the lower right.

## Pointer
- Moving over the snow **without pressing** ploughs it. A pass at 6 px above the box cleared the snow down to the box and
  heaped it in front of the pointer (24 px deep snow became a 39 px heap).
- Pressing and holding in snow gathers it into a ball. Moving while pressed makes the ball grow and clears the snow it
  passes, leaving bare box behind it.
- How big a ball gets: 28 px across after 200 px through 14 px of snow; 40 px after 600 px back and forth through about
  22 px; about 45 px after 200 px through 25 px. So a ball keeps roughly 60 to 90 % of what a packed ball can hold, and the
  rest is pushed ahead into a heap at the end of the track.
- The ball follows the hand quickly and **never overshoots**. After the pointer jumps 100 px, a 28 px ball has 59 % of
  the way left after 42 ms, 30 % after 75, 13 % after 108 and 1 % after 176. A 40 px ball is heavier: 71 %, 46 %, 26 % and
  6 %. That is a critically damped spring of about 31 and 24 rad/s.
- The cursor is an open hand over snow and a closed hand while holding.
- Let go and the ball falls. Moving at that moment throws it. A dropped 40 px ball,
  filmed every 33 ms, falls with 1,490 px/s².
- A ball rolled along the box keeps going for a while and comes to rest on it.

## Balls and snowmen
- Balls cannot pass through the message box. One thrown at it hard breaks into crumbs. A 28 px ball
  dropped from about 150 px broke; a 40 px ball let go 40 px above the box did not. It landed without a visible bounce.
- A ball placed on another sticks. A stack of two already gets a face: two dark eyes, an orange carrot nose and
  two thin arms, one of which waves briefly. The stack stands upright, and its base sits a little way into the snow.
  Three make a full snowman. At most 3 balls stack, and at most 12 balls exist.

## Not measured yet
- The exact speed at which a ball breaks and how far crumbs fly.
- What a snowman wears with three balls (a scarf?).
- How long pressing without moving takes to form a ball.
- The light theme.
- The exact moment the ground starts to gather snow.
