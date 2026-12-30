# Contributing

Bug reports, ideas and pull requests are welcome. For a bug, say which browser, what you did and what you saw; a link
from the playground's "Share" button reproduces your settings.

## Set up

Node 22.18 or newer (or 24.11 or newer).

```sh
npm install
npm run dev --workspace powder-snow-playground   # builds the library and starts the playground
```

The playground uses the built library, so restart it after changing the library.

## Check your change

```sh
npm run typecheck
npm run lint
npm test
npm run build --workspace powder-snow-playground
npm test --workspace powder-snow-playground
npm run size
```

`npm run format` puts the layout of the code right, if `npm run lint` complains about it.

`npm test` includes the reference gates, `packages/powder-snow/test/reference.test.ts`: one case for each measurable
line of [how the snow on claude.ai behaves](docs/claude-style-behaviour.md). A line that today's library misses is an
`it.fails` with the number it gives now; when a change meets it, make it a plain `it`.

`npm run bench` times the simulation step and the drawing of a frame in Chrome, for 60 balls in a storm and for a hand
ploughing deep snow, at 1 and 2 device pixels per CSS pixel. It takes about two minutes. To compare before and after,
give it a second checkout with its packages installed: `npm run bench -- --against ../powder-snow-before`. Chrome
draws on the processor there, so the times are higher than on a machine with a GPU. Today some are over the 4 ms
budget, so it ends with `OVER BUDGET` and exit code 1 without your change too: what counts is the comparison.

`npm run size` compares the script-tag file with a budget of 62.5 kB gzipped. It is just under that today; do not make it
larger without a reason. Imported from npm the library is some 3 kB more, as its internal names are not shortened.

Browser tests need Chrome and Playwright's Firefox and WebKit. Leave out `chrome` if you have it already:

```sh
npx playwright install chrome firefox webkit
npm run e2e
```

The script-tag file is built with shorter names for internal properties. After a change to the build, run the same tests
against that file: `E2E_FILE=script-tag npm run e2e`.

The playground has its own browser tests, in Chrome. Build the library first:

```sh
npm run build
npm run e2e --workspace powder-snow-playground
```

`npm run deploy --workspace powder-snow-playground` puts the playground on Cloudflare, in the account that you are signed
in to there.

## Rules of the code

- Read [how it works](docs/how-it-works.md) first: it takes five minutes. Then, in
  [docs/architecture.md](docs/architecture.md), section 1 for the five rules and section 6 for which module does what,
  and the part about what you change: section 4 for physics, 5 for the pointer, 7 for speed, 8 for settings. You need not
  read all of it. If the code and that page disagree, fix one of them in the same change.
- Full words for names, short functions, and comments only to say why. No runtime dependencies.
- The simulation does not touch the DOM; ESLint and a type check without DOM types enforce it.
- A change in behaviour comes with a test. Do not loosen a test to make it pass.
- A setting is described once, in `settings/definitions.ts` and `settings/help.ts`. Then run `npm run docs` to
  regenerate [docs/settings.md](docs/settings.md).
- A change that users notice gets a line in [CHANGELOG.md](CHANGELOG.md). One pull request does one thing, and says what
  you saw before and after.
- Judge changes to the look or feel in a real browser, not only in tests.

## Matching claude.ai

The `claude-style` preset is matched to what can be seen on screen
([docs/claude-style-behaviour.md](docs/claude-style-behaviour.md)). Please do not copy, paste or translate code from
claude.ai or any other site: send measurements instead.
