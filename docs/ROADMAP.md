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

| Phase       | Scope                                 | Status            |
| ----------- | ------------------------------------- | ----------------- |
| CMS 2.1     | Asset management infrastructure       | Complete          |
| CMS 2.2     | Pixel art and palette editor          | Complete          |
| CMS 2.3     | Sprite animation engine and timeline  | Complete          |
| CMS 2.4     | Character and overworld sprite studio | Complete          |
| CMS 2.5     | Trainer battle sprite studio          | Complete          |
| CMS 2.6     | Pokémon sprite and animation studio   | Complete          |
| CMS 2.7     | Custom visual variants                | Awaiting approval |
| CMS 2.8     | Integrated content creation workflow  | Next              |
| **CMS 3.0** | Complete content creation suite       | Planned           |

Done when you can also create a custom tileset, map, characters, Pokémon graphics and
animations, place them, validate, export, build and see them in an emulator.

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
