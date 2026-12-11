# Roadmap

Each phase is approved, implemented and accepted before the next begins.

## Milestone 1: Core map editor

| Phase       | Scope                            | Status            |
| ----------- | -------------------------------- | ----------------- |
| **CMS 1.0** | Project setup and architecture   | Complete          |
| CMS 1.1     | Pokecrystal repository import    | Complete          |
| CMS 1.2     | Map rendering engine             | Complete          |
| CMS 1.3     | Visual map editing               | Awaiting approval |
| CMS 1.4     | Map creation and resizing        | Next              |
| CMS 1.5     | Collision visualization          | Planned           |
| CMS 1.6     | Warps and map connections        | Planned           |
| CMS 1.7     | NPC and event placement          | Planned           |
| CMS 1.8     | Tileset and metatile studio      | Planned           |
| CMS 1.9     | Validation and repository export | Planned           |
| **CMS 2.0** | First stable map editor          | Planned           |

Done when you can import a repository, open a map, edit it, export the changes, build the
ROM and see the result in an emulator.

## Milestone 2: Content creation suite

| Phase       | Scope                                 | Status  |
| ----------- | ------------------------------------- | ------- |
| CMS 2.1     | Asset management infrastructure       | Planned |
| CMS 2.2     | Pixel art and palette editor          | Planned |
| CMS 2.3     | Sprite animation engine and timeline  | Planned |
| CMS 2.4     | Character and overworld sprite studio | Planned |
| CMS 2.5     | Trainer battle sprite studio          | Planned |
| CMS 2.6     | Pokémon sprite and animation studio   | Planned |
| CMS 2.7     | Custom visual variants                | Planned |
| CMS 2.8     | Integrated content creation workflow  | Planned |
| **CMS 3.0** | Complete content creation suite       | Planned |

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
- **Visual variants** (2.7): alternative graphics for existing species. Choosing them at
  run time may need an engine extension.

Trainer, character and Pokémon work builds on the pixel editor (2.2) and animation
engine (2.3).

## Out of scope

- Battle attack animation editing.
- Other Pokémon generations.
- Editing compiled ROMs.
