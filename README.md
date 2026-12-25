<img src="docs/images/readme/banner.webp" alt="Crystal Map Studio: maps, sprites and palettes, in your browser. Suicune as in battle, in the editor" width="100%">

<div align="center">

# Crystal Map Studio

**A visual editor for Pokémon Crystal ROM hacks. Open your
[pokecrystal](https://github.com/pret/pokecrystal) folder, paint maps, draw sprites, and
save straight back to its source files.**

[![CI](https://github.com/luturol/crystal-map-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/luturol/crystal-map-studio/actions/workflows/ci.yml)
[![Security](https://github.com/luturol/crystal-map-studio/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/luturol/crystal-map-studio/actions/workflows/security.yml)
[![React 19](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)](#stack)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)](#stack)
[![MIT license](https://img.shields.io/badge/license-MIT-1f6f8f)](LICENSE)

[Run it](#run-it) · [User guide](docs/USER_GUIDE.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md)

</div>

<img src="docs/images/readme/maps.webp" alt="New Bark Town in the map editor, with a new row of flowers being painted" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/images/readme/events.webp" alt="New Bark Town with its characters, signs and triggers"></td>
    <td width="50%"><img src="docs/images/readme/collision-night.webp" alt="Violet City at night, with collision shown"></td>
  </tr>
  <tr>
    <td align="center">Characters, signs and triggers</td>
    <td align="center">Collision, at any time of day</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/readme/tilesets.webp" alt="Johto tileset with a block, its tiles and its collision"></td>
    <td width="50%"><img src="docs/images/readme/characters.webp" alt="Gallery of overworld characters"></td>
  </tr>
  <tr>
    <td align="center">Tilesets, blocks and palettes</td>
    <td align="center">Overworld characters</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/readme/pokemon.webp" alt="Cyndaquil as in battle, with its frames and animation timeline"></td>
    <td width="50%"><img src="docs/images/readme/drawing.webp" alt="Cyndaquil in the pixel editor, recolored with blue flames"></td>
  </tr>
  <tr>
    <td align="center">Battle sprites and animations</td>
    <td align="center">Pixel art: Cyndaquil gets blue flames</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/readme/trainers.webp" alt="Falkner as a battle begins, renamed SKY LEADER"></td>
    <td width="50%"><img src="docs/images/readme/review.webp" alt="Save dialog listing four files and the line that changes"></td>
  </tr>
  <tr>
    <td align="center">Trainers, previewed as in battle</td>
    <td align="center">Every change reviewed before saving</td>
  </tr>
</table>

<p align="center"><sub>The editor with a pokecrystal project open. You bring your own: no game files are in this repository.</sub></p>

## What it is

Crystal Map Studio edits the **source files** of a pokecrystal project, never a compiled
ROM. You keep building with `make`, and `git diff` shows exactly what changed.

- **Local-first.** Everything runs in your browser. No backend, account or upload.
- **Non-destructive.** You review every change before saving, and source the editor does not
  understand is preserved.
- **Standard pokecrystal first.** Features needing engine changes are optional and clearly
  marked.
- **Bring your own project.** No ROMs or game files are included.

## Features

| Workspace      | What you can do                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Maps**       | Paint, fill, copy, create and resize maps. Place warps, characters, signs and triggers, and connect maps by the edge. |
| **Tilesets**   | Build blocks from tiles, set collision and palettes, and start new tilesets from a copy.                              |
| **Characters** | Create characters, change their palettes, and choose which ones towns and routes load.                                |
| **Trainers**   | Change the names and pictures of trainer classes, previewed as in battle.                                             |
| **Pokémon**    | Draw fronts and backs, animate them on a timeline, and keep several looks of one species.                             |
| **Library**    | Keep new artwork outside the game until you want to use it.                                                           |
| **Assets**     | Browse every image, see what uses it, then draw on it, replace it or export it.                                       |

Undo covers the whole project, and what would break the game is pointed out before you save.

## Run it

You need Node.js 22.22.2 or later in the 22 line (or 24.15+) and
[pnpm](https://pnpm.io/installation).

```bash
pnpm install
```

```bash
pnpm dev
```

Then:

1. **Commit your pokecrystal project with Git**, so that you can always go back.
2. Choose **File → Open project folder…** and pick it.
3. Edit, then choose **File → Save changes…** and look over the changes.
4. Run `make` in your project, as usual.

| Browser         | Opening and saving                                |
| --------------- | ------------------------------------------------- |
| Chrome, Edge    | Reads and saves the folder directly               |
| Firefox, Safari | Imports the folder and downloads a zip (untested) |

The [user guide](docs/USER_GUIDE.md) covers everything else.

## Status

The map editor is stable since **2.0**, and every phase of the content creation suite up to
**CMS 2.10** is complete. Next is **CMS 3.0**. See the [roadmap](docs/ROADMAP.md) and the
[changelog](CHANGELOG.md).

## Stack

| Layer   | Technology                                                |
| ------- | --------------------------------------------------------- |
| App     | React 19, TypeScript, Vite, plain CSS                     |
| Files   | File System Access API, or import and export without it   |
| Tests   | Vitest, Playwright and axe, against a synthetic project   |
| Tooling | pnpm workspaces, ESLint, Prettier, GitHub Actions, CodeQL |

## Repository

```text
apps/web/             the React application
packages/
  core/               domain models, editing operations, validation
  pokecrystal/        reading and writing pokecrystal source files
  renderer/           drawing maps, tilesets and palettes to pixels
  assets/             image rules and conversion
  animation/          frame-based animation
  ui/                 editor components and design tokens
tests/                synthetic project, integration and end-to-end tests
docs/                 guides and design notes
```

`pnpm check` runs everything CI does. Before changing anything, read
[development](docs/DEVELOPMENT.md) and [architecture](docs/ARCHITECTURE.md). What was learned
about the game's formats is in [technical constraints](docs/TECHNICAL_CONSTRAINTS.md), and
the interface follows the [UI/UX guidelines](docs/UI_UX_GUIDELINES.md).

## Contributing and security

Contributions are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a
vulnerability, see [SECURITY.md](SECURITY.md).

## License

Original code is under the [MIT License](LICENSE). Pokémon and Pokémon Crystal are
trademarks of their respective owners. This is an unofficial fan project, not affiliated
with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Game art seen in
the screenshots belongs to them, and is not under the MIT License.
