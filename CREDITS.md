# Credits

## Terrain data
Terrengdata © Kartverket. Source: Nasjonal høydemodell (DTM), fetched 2026-12-27.
Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changes: resampled and packed to height grids (`public/terrain/hoyder.bin`), and drawn as perspective
silhouettes (`src/terrain/skyline.ts`, `public/img/silhuett-nord.svg`). The same data is in the link preview picture
(`public/img/og.jpg`, rendered from the 3D scene) and in the share image the game draws on your device
(`src/styles/delebilde.ts`).

## Font
Archivo Variable, Copyright 2020 The Archivo Project Authors
(https://github.com/Omnibus-Type/Archivo). SIL Open Font License 1.1.
Shipped as a **subset** made for this game (`src/styles/fonter/`): width axis 90-125, weight 400-900, Latin and
the Sami letters. Source package: `@fontsource-variable/archivo`. Licence text: `public/lisenser.txt`.

## Libraries shipped to the player
| Library | Licence |
|---|---|
| three (including its Line2 add-ons) | MIT |

## Development tools (not shipped)
| Tool | Licence |
|---|---|
| vite | MIT |
| typescript | Apache-2.0 |
| vitest | MIT |
| eslint, @eslint/js | MIT |
| typescript-eslint | MIT |
| globals | MIT |
| @playwright/test | Apache-2.0 |
| @axe-core/playwright | MPL-2.0 |
| @types/three, @types/node | MIT |

All other code, text and graphics are made for this game.
