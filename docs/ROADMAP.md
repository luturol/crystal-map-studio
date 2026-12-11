# Roadmap

Each phase is approved, implemented and accepted before the next begins.

## Milestone 1: Core map editor

| Phase       | Scope                            | Status   |
| ----------- | -------------------------------- | -------- |
| **CMS 1.0** | Project setup and architecture   | Complete |
| CMS 1.1     | Pokecrystal repository import    | Complete |
| CMS 1.2     | Map rendering engine             | Complete |
| CMS 1.3     | Visual map editing               | Complete |
| CMS 1.4     | Map creation and resizing        | Complete |
| CMS 1.5     | Collision visualization          | Complete |
| CMS 1.6     | Warps and map connections        | Complete |
| CMS 1.7     | NPC and event placement          | Complete |
| CMS 1.8     | Tileset and metatile studio      | Complete |
| CMS 1.9     | Validation and repository export | Complete |
| **CMS 2.0** | First stable map editor          | Complete |

Done when you can import a repository, open a map, edit it, export the changes, build the
ROM and see the result in an emulator.

## Milestone 2: Content creation suite

| Phase       | Scope                                     | Status            |
| ----------- | ----------------------------------------- | ----------------- |
| CMS 2.1     | Asset management infrastructure           | Complete          |
| CMS 2.2     | Pixel art and palette editor              | Complete          |
| CMS 2.3     | Sprite animation engine and timeline      | Complete          |
| CMS 2.4     | Character and overworld sprite studio     | Complete          |
| CMS 2.5     | Trainer battle sprite studio              | Complete          |
| CMS 2.6     | Pokémon sprite and animation studio       | Complete          |
| CMS 2.7     | Custom visual variants                    | Complete          |
| CMS 2.8     | Integrated content creation workflow      | Complete          |
| CMS 2.9     | Sprite library and blank canvas           | Complete          |
| CMS 2.10    | Frames, sprite sheets and tile animations | Awaiting approval |
| **CMS 3.0** | Complete content creation suite           | Next              |

Done when you can also create a custom tileset, map, characters, Pokémon graphics and
animations, place them, validate, export, build and see them in an emulator.

### Complete: CMS 2.9, sprite library

Graphics that belong to nothing yet, kept in the project's own `library` folder with a list
in `library/library.json`, as looks are (2.7). Building ignores them.

- Create one on a blank canvas of a size and kind the game accepts: character (walking,
  turning or still), Pokémon front and back, Pokémon icon, trainer, or free.
- Import a PNG or sprite sheet, or duplicate any image of the project.
- Rename, group into folders, preview, draw and animate with the existing editors.
- Use one where the game needs it: as a new character (2.4), a trainer's picture (2.5), or
  a look of a Pokémon (2.7). Nothing that uses an image is changed until then.
- Artwork for a Pokémon that is not a species yet: front, back, icon and animations, with
  no change to species, the Pokédex or saved games.
- Several looks of one species can exist at once. Choosing which the game has stays a
  separate step, since standard pokecrystal shows one look for each species.

### CMS 2.10, frames, sheets and tile animations

- Reorder and duplicate any frame, for library items and Pokémon fronts.
- Export and import sprite sheets in the game's layout, with each frame's duration.
- Directional previews for library characters, as the game would move them.
- Animated objects of tilesets, such as water and flowers: preview and draw their frames.
  Their timing is code in `engine/tilesets/tileset_anims.asm`, so it is shown, not edited.

## Milestone 3: Engine extensions (future)

Standard pokecrystal cannot do these. Each would be an opt-in change to the engine, shown
as such, kept out of `packages/pokecrystal`, and never applied without asking.

- **Runtime visual variants**: one species with several looks in the same game, chosen by
  a map, an event or a flag. Needs room in the pictures' banks, a table of looks, and a way
  to choose one that does not change saved games.
- **Species Studio**: register a new species in repositories that can take one, with its
  constants, base data, Pokédex entry and pictures.

## Asset policy

- Crystal Map Studio bundles no Pokémon graphics or ROMs. Its tests use original fixtures.
- What users import, create or edit stays in their own repository, apart from the editor's
  source, and is never uploaded anywhere.

## Modules

- **Map Studio** (1.1 to 1.9): browse, draw, create and resize maps; place warps,
  connections, characters and events; overlays and validation.
- **Tileset and Metatile Studio** (1.8): tiles, palettes, metatiles, collision and
  animated tiles; register new tilesets without replacing existing ones.
- **Asset Manager** (2.1): organize, preview and track references; prevent deleting
  assets in use.
- **Sprite Animation Studio** (2.3): timeline, frames, onion skinning, sprite sheets,
  native export.
- **Character Studio** (2.4): directional and walking sprites for new characters.
- **Trainer Battle Sprite Studio** (2.5): trainer portraits and palettes.
- **Pokémon Sprite Studio** (2.6): front, back and icon sprites, normal and shiny
  palettes, entrance animations.
- **Visual variants** (2.7): alternative graphics for existing species, any of which can
  take the place of the one in the game. Having several at run time would need an engine
  extension, which is not planned.

Trainer, character and Pokémon work builds on the pixel editor (2.2) and animation
engine (2.3).

## Out of scope

- Battle attack animation editing.
- Other Pokémon generations.
- Editing compiled ROMs.
