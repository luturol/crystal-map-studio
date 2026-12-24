# Changelog

Follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- CMS 2.10: move and duplicate frames, export and import the steps of animations, see
  characters that turn facing each way, and draw the frames of animated tiles.
- CMS 2.9: a library of pictures that belong to nothing in the game yet, made blank, from
  a PNG or from a copy, and used as characters, trainers or looks of Pokémon later.
- CMS 2.8: create tilesets and give maps others, make looks for characters where they
  stand, review edits before saving, and see how to build the game.
- CMS 2.7: keep several looks of a Pokémon, and choose which one the game has. Edits made
  just after saving are no longer lost.
- CMS 2.6: see each Pokémon in one place, add and remove frames, choose icons, and move
  redrawn pictures to where the game has room for them.
- CMS 2.5: change the names and pictures of trainers, and preview them as in battle.
- CMS 2.4: create characters, change their palettes, and choose which ones towns and routes
  load.
- CMS 2.3: play the animations of characters and Pokémon, and edit those of Pokémon.
- CMS 2.2: draw on the project's images, and edit its palettes.
- CMS 2.1: browse the project's images, see what uses them, and replace or export them.

### Fixed

- A look or library picture named as one that was deleted and saved no longer takes its
  folder. Looks could get pictures of the old one, and library pictures could not be saved.
- A small PNG that unpacks to a huge amount of data no longer fills the memory.

### Security

- Production builds have a Content Security Policy.
- pnpm 12.30.1, which fixes GHSA-jg5c-8mvg-5wph.
- CI looks for vulnerabilities in the dependencies and in the code.

## 2.0.0

The first stable map editor. See the [user guide](docs/USER_GUIDE.md).

### Added

- CMS 1.9: review edits and save them to the project, or download them as a zip.
- CMS 1.8: edit the blocks of tilesets, their collision, and the palettes of their tiles.
- CMS 1.7: place and edit characters, signs and triggers.
- CMS 1.6: edit warps and map connections. Undo now covers the whole project.
- CMS 1.5: show collision over maps and blocks.
- CMS 1.4: create and resize maps within the game's limits, with a list of what resizing
  affects. Kept in memory only.
- CMS 1.3: paint, fill and copy map blocks, with undo. Edits are kept in memory only.
- CMS 1.2: view maps in their game colors at any time of day, with zoom and a block grid.
- CMS 1.1: open a pokecrystal folder, browse its maps and tilesets, and see problems found
  in them.
- CMS 1.0: pnpm monorepo, application shell, UI package, automated tests, CI and
  documentation.
