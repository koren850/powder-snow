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

`npm run size` compares the script-tag file with a budget of 20 kB gzipped. The library is about 31 kB today, so this
check fails; do not make it larger without a reason.

Browser tests need Chrome and Playwright's Firefox and WebKit:

```sh
npx playwright install chrome firefox webkit
npm run e2e
```

The playground has its own browser tests, in Chrome. Build the library first:

```sh
npm run build
npm run e2e --workspace powder-snow-playground
```

## Rules of the code

- Read [docs/architecture.md](docs/architecture.md) first. If the code and that page disagree, fix one of them in the
  same change.
- Full words for names, short functions, and comments only to say why. No runtime dependencies.
- The simulation does not touch the DOM; ESLint and a type check without DOM types enforce it.
- A change in behaviour comes with a test. Do not loosen a test to make it pass.
- A setting is described once, in `settings/definitions.ts` and `settings/help.ts`. Then run `npm run docs` to
  regenerate [docs/settings.md](docs/settings.md).
- Judge changes to the look or feel in a real browser, not only in tests.

## Matching claude.ai

The `claude-style` preset is matched to what can be seen on screen
([docs/claude-style-behaviour.md](docs/claude-style-behaviour.md)). Please do not copy, paste or translate code from
claude.ai or any other site: send measurements instead.
