# How it works

A short tour. The exact rules and numbers are in [architecture.md](architecture.md).

## One canvas over your page

The library adds one canvas that clicks pass through. It reads where your elements are and draws snow around them.
Nothing in your page is moved or restyled, with small exceptions while the snow is there: a `static` target element
gets `position: relative` (and, with a negative `zIndex`, `isolation: isolate`), and the cursor changes while the
pointer is over snow or a ball.

```
your page            |  what the library keeps
                     |
  +--------------+   |   a rounded rectangle, with its own snow
  |    .card     |   |
  +--------------+   |
                     |
  ________________   |   the ground: one more surface
```

## Lying snow is a row of numbers

Each surface is cut into columns 3 px wide, and each column remembers how deep its snow is.

```
                 . - - .
             . -|  |  | - .
          |  |  |  |  |  |  |  .          one column = 3 px
       [==|==|==|==|==|==|==|==|==]
        (              element      )
```

- **Falling** flakes are only for show. Depth grows by its own rule: fast on bare snow, ever slower as the pile gets
  high.
- **Sliding:** if one column stands too far above its neighbour, some snow moves down.
- **Wind** lifts snow from crests and drops it in sheltered places, which makes drifts.
- **Digging** takes snow from the columns under the pointer and stacks it in a bank against the pointer, like a bow
  wave. A faster swipe throws more of it into the air.

## A ball is an amount of snow

A ball stores how much snow it holds; its radius follows from that. Rolling over loose snow moves snow from the columns
into the ball, so it grows and leaves a track. That snow was lying still, so a rolling ball slows as it takes it up. A
ball that breaks turns back into crumbs, which land in columns again. Snow is never made or lost on the way, and a test
checks it.

```
   pointer ->      o          O            ball takes some,
             ____/   \______/   \___       pushes the rest ahead
```

Balls are solved as round bodies with contacts and friction. A ball that comes to rest near the top of another gets a
joint at once, which can break if it is pulled or bent too hard. Two or more joined balls get a face.

## Each frame

```mermaid
flowchart LR
  wind --> hand[pointer] --> balls --> snow[lying snow] --> flakes[flakes and crumbs] --> draw
```

The world moves in fixed steps of 1/60 s, whatever the screen's refresh rate, and drawing is smoothed between steps.
When nothing moves the drawing loop sleeps; off screen or in a hidden tab everything stops, and on return the missed
snowfall is added.

## Where the code is

All in `packages/powder-snow/src/`:

| Folder         | What it does                                                        | Uses the browser         |
| -------------- | ------------------------------------------------------------------- | ------------------------ |
| `snow/`        | lying snow                                                          | no                       |
| `physics/`     | balls, contacts, joints; `physics/air/` has wind, flakes and crumbs | no                       |
| `interaction/` | what the pointer does                                               | only the event listeners |
| `render/`      | drawing                                                             | yes                      |
| `page/`        | canvas, elements, frame loop                                        | yes                      |
| `world.ts`     | owns all of it and runs one step                                    | no                       |
| `settings/`    | every setting and preset, described once                            | no                       |
| `api/`         | `createSnow` and its public types                                   | yes                      |

To read the code, start at `World.step` in `world.ts`: it is one step of everything above, in order. The shapes the parts
pass to each other are in `model.ts`.
