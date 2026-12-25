# Recipes

All of these use the public API. The options are described in the [README](../README.md), in full by your editor when you
point at one, and every setting in [settings.md](settings.md).

## Snow in one section only

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ target: '#hero', surfaces: '.card' });
```

The target needs a height. Snow, balls and the pointer stay inside it.

## Snow already there when the page opens

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' });
snow.pile(10); // lying snow as if 10 minutes had passed, up to 120
```

Or say how deep: `snow.cover(32)` lays about 32 px on the elements, with soft ends and a first layer on the ground, in
every preset. An even depth everywhere is `settings: { startDepth: 20 }`.

## A background that cannot be touched

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ preset: 'quiet', zIndex: -1 });
```

`zIndex: -1` puts the snow behind your text. Elements with a background of their own cover it, and so does the `<body>`
when both it and `<html>` have a background: give the colour to one of them.

`quiet` adds no pointer listeners and has no ground hills. To keep another preset but make it untouchable, use
`settings: { interactive: false }`.

## Controls for everyone

```html
<button id="pause" type="button">Pause snow</button>
<button id="ball" type="button">Add a snowball</button>
<button id="snowman" type="button">Add a snowman</button>
<button id="clear" type="button">Clear snow</button>
```

```js
import { createSnow } from 'powder-snow';

const snow = createSnow();
const button = (id) => document.getElementById(id); // in TypeScript: (id: string) => document.getElementById(id)!

button('pause').addEventListener('click', () => {
  if (snow.running) snow.pause();
  else snow.resume();
  button('pause').textContent = snow.running ? 'Pause snow' : 'Play snow';
});
button('ball').addEventListener('click', () => snow.addBall());
button('snowman').addEventListener('click', () => snow.addSnowman());
button('clear').addEventListener('click', () => snow.clear());
```

## Keep a part of the page free of the pointer

Mark it `data-snow-ignore`. The pointer then neither ploughs the snow there nor takes a ball: the page gets it all.

```html
<div class="map" data-snow-ignore>Drag me</div>
```

## Put the snow on one element instead of a class

```js
import { createSnow } from 'powder-snow';

const header = document.querySelector('header');
const snow = createSnow({ surfaces: header ? [header] : [] });
```

## Light and dark pages

With the default `theme: 'auto'` the snow looks at the background colour behind it, and follows your theme switch by
itself. To fix it, or to pick colours:

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ settings: { theme: 'light', snowColor: '#e8f0fa', flakeColor: '#8fa6c8' } });
```

## Something other than flakes

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ settings: { emoji: '\u{1F341}', flakeSize: 3, amount: 0.6 } });
```

Only the falling flakes change; lying snow stays snow.

## Count snowmen

```js
import { createSnow } from 'powder-snow';

const snow = createSnow({ surfaces: '.card' });
let snowmen = 0;
snow.on('snowman', () => {
  snowmen += 1;
  console.log(`${snowmen} built so far`);
});
```

## Build your own settings panel

`powder-snow/settings` holds every setting's range and words, so a panel never goes out of date.

```ts
import { createSnow } from 'powder-snow';
import { SETTINGS, SETTING_HELP, type SettingSpec, type Settings } from 'powder-snow/settings';

const snow = createSnow();

for (const name of Object.keys(SETTINGS) as (keyof Settings)[]) {
  const spec: SettingSpec = SETTINGS[name];
  if (spec.type !== 'number' || !spec.basic) continue;
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(spec.min);
  slider.max = String(spec.max);
  slider.step = String(spec.step);
  slider.value = String(snow.settings[name]); // after min, max and step, or the value is rounded
  slider.addEventListener('input', () => snow.set({ [name]: slider.valueAsNumber }));
  const label = document.createElement('label');
  label.append(SETTING_HELP[name].label, slider);
  document.body.append(label);
}
```
