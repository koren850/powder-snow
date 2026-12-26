![Three balls are rolled out of the snow on a box and stacked into a snowman](docs/images/clip.gif)

# powder-snow

The Claude snow for any website: it falls, piles up on your elements, can be pushed around, and rolls into snowballs and
snowmen.

An unofficial recreation of the holiday snow on claude.ai, which was designed by Anthropic. Not affiliated with or
endorsed by Anthropic.

**[Try it in the playground](https://powder-snow-playground.korenah3.workers.dev)**, with nothing to install.

**Contents:** [Install](#install) · [Your first snow](#your-first-snow) · [Without a build step](#without-a-build-step) ·
[What takes part](#choose-what-takes-part) · [Presets](#presets) · [Settings](#settings) ·
[Change things while it runs](#change-things-while-it-runs) · [Events](#events) · [React](#react) ·
[Accessibility](#accessibility-and-reduced-motion) · [Problems](#when-something-does-not-work) ·
[Playground](#playground)

## Install

powder-snow is not on npm yet. Until it is, build the package from this repository, with Node 24.11 or newer (or 22.18
or newer in the 22 line):

```sh
git clone https://github.com/koren850/powder-snow.git
cd powder-snow
npm install
npm pack --workspace powder-snow
```

That builds the library and writes `powder-snow-0.1.0.tgz` in the folder you are in. Then, in your own project:

```sh
npm install ../powder-snow/powder-snow-0.1.0.tgz
```

Change `../powder-snow` if you cloned it somewhere else. From here on it is a normal package: `import` it as below. For a
page with a plain `<script>` tag, skip this last step and go to [Without a build step](#without-a-build-step).

## Your first snow

A whole page from nothing, with [Vite](https://vite.dev). Next to the `powder-snow` folder:

```sh
mkdir snowy-page
cd snowy-page
npm init -y
npm install ../powder-snow/powder-snow-0.1.0.tgz
npm install --save-dev vite
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Snowy page</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        background: #262624;
        color: white;
        font-family: system-ui, sans-serif;
      }
      .card {
        width: 320px;
        margin: 0 auto;
        padding: 32px;
        border-radius: 16px;
        background: #3a3a37;
        position: relative;
        top: 240px;
      }
    </style>
  </head>
  <body>
    <div class="card">Snow piles up on me</div>
    <script type="module" src="./main.js"></script>
  </body>
</html>
```

`main.js`:

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' }); // snow piles up on every .card
snow.cover(30); // start with about 30 px of snow on the card, and less on the ground
snow.addSnowman({ on: '.card' });
```

Run `npx vite` and open the address it prints. You see flakes falling, snow on the card and a little snowman on it.

- **Push it:** move the pointer through the lying snow.
- **Make a ball:** move slowly through the snow, with no button pressed, and a ball rolls up in front of the pointer. Or
  press and hold in the snow, then drag. The ball grows as it rolls.
- **Build a snowman:** put a ball on another one, and a third on top.

Without `cover`, the default preset is calm and starts bare: the first snow shows on an element after about 17 seconds,
and on the bottom of the page after about 8 minutes.

On your own page, change `.card` to a selector for your own boxes, and call `createSnow` once the page has a `<body>`.
It adds one canvas that lets clicks through. Leave some room above the boxes for the snow.

## Without a build step

The build also makes one file for a plain `<script>` tag. You need Node once, to build it: run the first block of commands
under [Install](#install), and nothing in your own project. Then copy
`packages/powder-snow/dist/powder-snow.global.js` next to your page:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Snowy page</title>
  </head>
  <body style="background: #262624; color: white">
    <div class="card" style="margin: 200px auto; width: 300px; height: 80px; border: 1px solid">Hello</div>
    <script src="./powder-snow.global.js"></script>
    <script>
      const snow = PowderSnow.createSnow({ surfaces: '.card', settings: { startDepth: 20 } });
    </script>
  </body>
</html>
```

Open the page in a browser; it needs no server. The script sets `window.PowderSnow`, with `createSnow` and
`PRESET_NAMES`. The examples below work here too: in place of the `import` line, write
`const { createSnow, PRESET_NAMES } = PowderSnow;`.

On your own page, change `.card` to a selector for your own boxes and leave some room above them. If you have a sticky
header, pass a `zIndex` below the header's, or the snow is drawn over it.

## Choose what takes part

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({
  target: '#hero', // where the snow lives; default: the whole page
  surfaces: ['.card', '#search'], // snow lands on these, and balls hit them
  solids: 'nav', // balls hit these, but no snow gathers
  ground: true, // snow at the bottom of the target (the default)
  zIndex: 50, // of the canvas; default: 9999 for a page, 1 inside an element
  seed: 7, // the same number gives the same swells, gusts and flakes each time; default: random
});
```

- `target` is a selector or an element. It needs a size of its own, and snow never rises above its top edge, so leave
  room over your surfaces.
- `surfaces` and `solids` take a selector, an element, or a list of either. Selectors are looked up inside the target, and
  do not reach into a shadow root: pass the element itself for that.
- With the default `zIndex` on a page, snow is drawn over your sticky headers and menus too. Give a number below theirs
  to keep them clear.
  A `<dialog>` opened with `showModal()` and a popover always cover the snow; for snow inside one, make it the `target`.
- Snow at the bottom grows over whatever is there, such as a footer. `ground: false` leaves it out.
- Elements that appear, move, resize, fade out or disappear later are followed. When one is removed, its snow falls on
  what is below. In a single-page app, create the snow anew for each view if you do not want that. If your app replaces the whole `<body>`,
  call `destroy` and create the snow again.
- The canvas is added to the target as its last child, so `:last-child`, `:nth-child` and sibling rules there may count
  it. A target that is not positioned gets `position: relative` while the snow is there.
- Corners are taken from the two top `border-radius` values. Rotated elements are not supported: their bounding box is
  used.

## Presets

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ preset: 'blizzard', settings: { wind: 80 } }); // your changes go on top
```

| Preset                   | What you get                                   |
| ------------------------ | ---------------------------------------------- |
| `claude-style` (default) | Calm snow, after the holiday snow on claude.ai |
| `realistic`              | A breeze, big flakes and brittle snowballs     |
| `blizzard`               | A driving storm that builds drifts             |
| `dry-powder`             | Fine, loose snow that sprays and hardly sticks |
| `wet-snow`               | Fat flakes and heavy snow, made for snowmen    |
| `moon`                   | Grey dust, one sixth gravity and no air        |
| `bouncy`                 | Pink snowballs like rubber, and nothing sticks |
| `quiet`                  | A background only: not touchable, very light   |

Six more are playful, and have nothing to do with claude.ai. The first three change the physics, the others what falls:

| Preset        | What you get                                                |
| ------------- | ----------------------------------------------------------- |
| `ice`         | Slippery: balls glide far, and still grow in snow           |
| `heavy`       | Strong gravity: everything lands hard                       |
| `slow-motion` | The same physics at a third of the speed                    |
| `sand`        | Dry desert sand that runs, drifts and never sticks          |
| `blossom`     | Cherry blossom (the 🌸 of your system) onto pale pink heaps |
| `embers`      | Glowing sparks over soft grey ash                           |

`ice` starts bare, and balls glide furthest there: throw one with `addBall`, and leave out `cover` and `startDepth`.

## Settings

Settings change a preset. Give them when you create the snow, or later with `snow.set`:

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({
  surfaces: '.card',
  settings: {
    amount: 2, // twice as many flakes
    startDepth: 20, // px of snow that lies there from the start
    wind: 60, // px/s, to the right; negative blows to the left
    stickiness: 2, // snowmen hold together better
    snowColor: '#eef4ff',
  },
});
```

There are over thirty, from `gravity` to `emoji`. All of them, with their range and default, are in
[docs/settings.md](docs/settings.md). A number outside its range is clamped with a warning. A misspelt name throws a
`SnowError` that suggests the closest one. The [playground](#playground) has a slider for each and writes the code for
you.

## Change things while it runs

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' });

snow.set({ wind: -120, gravity: 0.5 }); // keeps the snow and the balls
snow.usePreset('realistic'); // defaults plus the preset; earlier changes are dropped
console.log(snow.preset, snow.settings.wind);

snow.addBall({ x: 200, radius: 12, velocity: { x: 150, y: 0 } }); // false when there is no room
snow.addSnowman({ on: '.card', balls: 3, size: 1.2 }); // `on`: one of your surfaces; works for addBall too
snow.pile(5); // lying snow as if 5 minutes had passed, up to 120
snow.cover(30); // or about 30 px on elements at once, and less on the ground; an element holds some 90 px at most
snow.pause();
snow.resume();
snow.refresh(); // re-read the page now, if it changed in a way that was not noticed
snow.clear(); // remove lying snow and balls
snow.destroy(); // remove the canvas and every listener
```

A selector for `on` means the first element it finds; pass the element itself for another. Both calls return `false`
when there is no room, or when `on` is none of your surfaces. The presets' names are in `PRESET_NAMES`.

## Events

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' });

const off = snow.on('snowman', ({ x, y, balls }) => {
  console.log(`A snowman of ${balls} balls at ${Math.round(x)}, ${Math.round(y)}`);
});
snow.on('break', ({ x, y, radius, reason }) => {
  console.log(`A ball of radius ${Math.round(radius)} broke (${reason}) at ${Math.round(x)}, ${Math.round(y)}`);
});

snow.addSnowman({ x: 300 });
// off() stops listening
```

`snowman` fires when a stack of three or more balls first forms, so a taller one reports three as well. `reason` is `'impact'` (a hard hit, or an element that
comes down on it), `'size'` or `'limit'` (too many balls). Positions are CSS pixels inside the target (for a page: document coordinates).

## React

There is no wrapper to install. Create the snow in an effect and destroy it in the clean-up.

```tsx
'use client'; // for Next.js and other server-rendering setups

import { useEffect, useRef } from 'react';
import { createSnow } from 'powder-snow';

export function SnowyHero() {
  const hero = useRef<HTMLElement>(null);

  useEffect(() => {
    const snow = createSnow({ target: hero.current!, surfaces: '.card', settings: { startDepth: 20 } });
    return () => snow.destroy();
  }, []);

  return (
    <section ref={hero} style={{ height: 400, paddingTop: 200, boxSizing: 'border-box' }}>
      <div className="card" style={{ margin: '0 auto', width: 300, height: 80, borderRadius: 16, border: '1px solid' }}>
        Let it snow
      </div>
    </section>
  );
}
```

Importing the package on a server is safe, and `createSnow` there returns an object that does nothing.

## When something does not work

| What you see                                    | Why, and what to do                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Flakes fall, but nothing lies on my boxes       | The default starts bare and slow. Call `snow.cover(30)`, or check that the `surfaces` selector matches.       |
| Snow on a box at the top of the page is cut off | It never rises above the top of the target. Leave room over the box.                                          |
| No flakes at all, though snow lies there        | Your system asks for less motion. That is respected; see [reduced motion](#accessibility-and-reduced-motion). |
| Snow covers my header, menu or dialog           | Pass a `zIndex` lower than theirs.                                                                            |
| A snowman does not appear                       | `addSnowman` returned `false`: no room, or `on` is none of your `surfaces`.                                   |
| Text under snow cannot be selected              | A press there takes the snow. Mark the text's element `data-snow-ignore`.                                     |
| Nothing shows with `target`                     | The target needs a height of its own.                                                                         |
| `SnowError: the page has no body yet`           | Call `createSnow` later: from a module script, or from a script at the end of the body.                       |

## Browser support

Current Chrome, Firefox and Safari. The browser tests run in Chrome and in Playwright's Firefox and WebKit builds; it
has not been tried on a physical phone. The code is built as ES2022, and older browsers are not tested. TypeScript
types are included. The package is an ES module only: import it, or use the script tag.

## Accessibility and reduced motion

- The snow is decoration. The canvas is hidden from screen readers and never takes clicks or focus.
- A press on a link, button or form field is left to the page, unless it is on a ball. Anything marked
  `data-snow-ignore`, or drawn over the snow, keeps the pointer to itself. A finger on snow can still scroll the page by swiping up or down.
- For visitors who ask their system for less motion, the default (`reducedMotion: 'respect'`) shows no falling flakes,
  gusts or spray. Lying snow still grows and can still be touched.
- Playing with the snow needs a mouse, pen or finger. If that matters on your page, offer buttons that call
  `addBall`, `addSnowman` and `clear`, and one that calls `pause`: see [recipes](docs/recipes.md).

## Speed and size

Measured in Chrome at 1440 × 900 on a Mac, as main-thread processor time:

|                        |                                       |
| ---------------------- | ------------------------------------- |
| Calm snow, one surface | about 1.2 ms per frame                |
| 60 balls in a blizzard | about 3.2 ms per frame (budget: 4 ms) |
| Download, gzipped      | script tag 60 kB, bundled about 65 kB |
| Run-time dependencies  | none                                  |

It stops drawing when nothing moves, and stops altogether while off screen or in a hidden tab. These times are with a
canvas drawn by the graphics chip. Without one, or on a much slower processor, a storm can take 12 to 23 ms per frame.
The `quiet` preset is the lightest.

Many elements cost little in calm snow, but each one in view adds to a storm: 50 cards in a blizzard take about 8 ms per
frame, and 200 about 16 ms. On a page like that, choose fewer elements or a calmer preset.

## Playground

A page with every preset and setting, boxes you can drag about, and a "Copy code" button that gives you the call for
what you see. It is online at <https://powder-snow-playground.korenah3.workers.dev>, or run it yourself:

```sh
git clone https://github.com/koren850/powder-snow.git # unless you have it already
cd powder-snow
npm install
npm run dev --workspace powder-snow-playground
```

Open the address it prints.

The online one is a small Cloudflare Worker ([its code](apps/playground/worker), [its
settings](apps/playground/wrangler.jsonc)). It notes the country, browser and linking site of each visit, and sets no
cookies.

## More

- [Recipes](docs/recipes.md): short answers to "how do I ...".
- [How it works](docs/how-it-works.md): for the curious.
- [Compared with claude.ai](docs/claude-comparison.md): what matches and what does not.
- [Settings](docs/settings.md), [architecture](docs/architecture.md) and [contributing](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). The licence covers this code. The look and behaviour that the `claude-style` preset recreates were
designed by Anthropic.
