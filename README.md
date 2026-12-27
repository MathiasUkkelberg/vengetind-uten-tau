# VENGETIND UTEN TAU

An original browser game in Norwegian: climb Store Venjetinden by answering open questions.
Each answer becomes a hold. Under construction.

Live: https://mathiasukkelberg.github.io/vengetind-uten-tau/

It is a game, not a guidebook. The line in the game is computed from terrain data and is not a
route description.

## Development

Node 22.18 or newer.

```
npm ci
npx playwright install chromium webkit
npm run dev          # http://localhost:5189/vengetind-uten-tau/
npm run check        # types, lint, unit tests, content, balance, build, budgets, browser tests
npm run check:live   # the same browser tests against the published site
```

`VUT_PORT=<port> npm run dev` gives each dev server its own port and dependency cache.

The current phase and every threshold live in `scripts/thresholds.json`.
The skyline is regenerated with `npm run silhuett -- <terrain folder>`.

## Credits

See [CREDITS.md](CREDITS.md). Terrain data © Kartverket (CC BY 4.0).
