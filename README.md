![Snow lying on three boxes, with a small snowman and a rolled snowball](docs/images/playground.jpg)

# powder-snow

Snow for any web page: it falls, piles up on your elements, can be pushed around, and rolls into snowballs and
snowmen.

Recreates the holiday snow on claude.ai, designed by Anthropic. Unofficial, not affiliated with or endorsed by
Anthropic.

## Install

```sh
npm install powder-snow
```

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' }); // snow piles up on these
```

Change `.card` to a selector for boxes on your own page. Call it once the page has a `<body>`. It adds one canvas that
lets clicks through. Move the pointer through lying snow to push it; press and hold in it to make a ball.

The default, `claude-style`, is calm and starts bare: the first snow shows on an element after about 17 seconds, and
on the bottom of the page after about 8 minutes. To have snow there at once, use `settings: { startDepth: 20 }` or
`snow.pile(10)` (as if 10 minutes had passed).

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
- `surfaces` and `solids` take a selector, an element, or a list of both. Selectors are looked up inside the target.
- With the default `zIndex` on a page, snow is drawn over your menus and dialogs too. Give a number below theirs to keep
  them clear.
- Elements that appear, move, resize or disappear later are followed.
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

## Change things while it runs

```js
import { createSnow, PRESET_NAMES } from 'powder-snow';

const snow = createSnow();

snow.set({ wind: -120, gravity: 0.5 }); // keeps the snow and the balls
snow.usePreset(PRESET_NAMES[1]); // defaults plus the preset; earlier changes are dropped
console.log(snow.preset, snow.settings.wind);

snow.addBall({ x: 200, radius: 12, velocity: { x: 150, y: 0 } }); // false when there is no room
snow.addSnowman({ x: 400, on: '.card', balls: 3, size: 1.2 }); // `on` works for addBall too: the element to put it on
snow.pile(5); // lying snow as if 5 minutes had passed, up to 120
snow.cover(30); // or about 30 px deep at once, up to 200
snow.pause();
snow.resume();
snow.refresh(); // re-read the page now, if it changed in a way that was not noticed
snow.clear(); // remove lying snow and balls
snow.destroy(); // remove the canvas and every listener
```

Every setting, with its range and default, is listed in [docs/settings.md](docs/settings.md). A number outside its
range is clamped with a warning. A misspelt name throws a `SnowError` that suggests the closest one.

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

`snowman` fires when a stack of three or more balls first forms. `reason` is `'impact'`, `'size'` or `'limit'`
(too many balls). Positions are CSS pixels inside the target (for a page: document coordinates).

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

## Without a build step

```html
<!doctype html>
<html>
  <body style="background: #262624; color: white">
    <div class="card" style="margin: 200px auto; width: 300px; height: 80px; border: 1px solid">Hello</div>
    <script src="https://unpkg.com/powder-snow@0.1.0"></script>
    <script>
      PowderSnow.createSnow({ surfaces: '.card', settings: { startDepth: 20 } });
    </script>
  </body>
</html>
```

The script sets `window.PowderSnow`, with `createSnow` and `PRESET_NAMES`.

## Browser support

Current Chrome, Firefox and Safari. The browser tests run in Chrome and in Playwright's Firefox and WebKit builds; it
has not been tried on a physical phone. The code is built as ES2022, and older browsers are not tested. TypeScript
types are included.

## Accessibility and reduced motion

- The snow is decoration. The canvas is hidden from screen readers and never takes clicks or focus.
- A press on a link, button, form field or anything marked `data-snow-ignore` is left to the page, unless it is on a
  ball. A finger on snow can still scroll the page by swiping up or down.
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
| Download, gzipped      | script tag 57 kB, npm about 60 kB     |
| Run-time dependencies  | none                                  |

It stops drawing when nothing moves, and stops altogether while off screen or in a hidden tab. These times are with a
canvas drawn by the graphics chip. Without one, or on a much slower processor, a storm can take 12 to 23 ms per frame.
The `quiet` preset is the lightest.

## More

- [Recipes](docs/recipes.md): short answers to "how do I ...".
- [How it works](docs/how-it-works.md): for the curious.
- [Compared with claude.ai](docs/claude-comparison.md): what matches and what does not.
- [Settings](docs/settings.md), [architecture](docs/architecture.md) and [contributing](CONTRIBUTING.md).
- A playground with every setting is in `apps/playground`: `npm install`, then
  `npm run dev --workspace powder-snow-playground`. Its "Copy code" button gives you the call for what you see.

## Licence

[MIT](LICENSE). The licence covers this code. The look and behaviour that the `claude-style` preset recreates were
designed by Anthropic.
