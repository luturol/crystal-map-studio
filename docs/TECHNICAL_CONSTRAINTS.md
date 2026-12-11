# Technical constraints

Read from pokecrystal source while planning CMS 1.0. The checkout was a **fork**, so
confirm each value against upstream before code relies on it. Better still, read values
from the user's project: forks change them.

## Established from source

### Maps

| Fact                                                                                                                                                         | Source                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| A `.blk` file is one byte per block, so a map can address 256 blocks                                                                                         | `maps/*.blk`, `data/maps/blocks.asm`              |
| Dimensions are in blocks, declared by `map_const`                                                                                                            | `constants/map_constants.asm`                     |
| A map is identified by a group byte and a map byte                                                                                                           | `map_id`, `macros/scripts/maps.asm`               |
| Several maps can share one block file; 21 Pokémon Centers do                                                                                                 | `data/maps/blocks.asm`                            |
| Map data is spread over several files: constants, header, attributes, blocks, scripts                                                                        | Comments in `constants/map_constants.asm`         |
| Loaded blocks share a 1300-byte buffer, with 3 blocks of padding on each side: (width + 6) × (height + 6) ≤ 1300 (inferred from the offsets in `connection`) | `wOverworldMapBlocks`, `data/maps/attributes.asm` |
| Connections must be ordered north, south, west, east                                                                                                         | `connection`, `data/maps/attributes.asm`          |
| Events are `warp_event`, `coord_event`, `bg_event` and `object_event`, counted by `def_*` macros                                                             | `macros/scripts/maps.asm`                         |
| There are 16 map objects, the player among them, and 13 live object structs                                                                                  | `constants/map_object_constants.asm`              |

### Tilesets

| Fact                                                                                       | Source                                    |
| ------------------------------------------------------------------------------------------ | ----------------------------------------- |
| A tile is 8×8 pixels at 2 bits per pixel: 16 bytes, 4 colors                               | `constants/gfx_constants.asm`             |
| A metatile is 4×4 tiles: 16 bytes, one per tile                                            | `data/tilesets/*_metatiles.bin`           |
| The number of metatiles varies (64, 87 and 128 were seen), so derive it from the file size | `data/tilesets/`                          |
| Each metatile has 4 collision values                                                       | `tilecoll`, `gfx/tilesets.asm`            |
| At most 192 tiles load: $60 in each of two VRAM banks                                      | `LoadTilesetGFX`, `home/map.asm`          |
| Each _tile_ has one of 8 background palettes, wherever it is used                          | `tilepal`, `gfx/tileset_palette_maps.asm` |
| Animations reach only tiles in VRAM bank 0 by default                                      | `engine/tilesets/tileset_anims.asm`       |
| Johto and Battle Tower exterior tilesets replace roof tiles by map group                   | `LoadTilesetGFX`                          |

### Sprites and animation

| Fact                                                                                                      | Source                                            |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Overworld sprites are walking, standing or still                                                          | `constants/sprite_data_constants.asm`             |
| A walking sprite sheet is 16×96 pixels                                                                    | `gfx/sprites/chris.png`                           |
| Sprite identifiers from `$e0` and `$f0` are reserved                                                      | `constants/sprite_constants.asm`                  |
| The used-sprite list holds 32; an outdoor map group lists at most 23                                      | `SPRITE_GFX_LIST_CAPACITY`, `MAX_OUTDOOR_SPRITES` |
| Trainer pictures are 56×56 pixels                                                                         | `gfx/trainers/`                                   |
| Example front sprites are 56 pixels wide with frames stacked vertically; backs are 48×48; icons are 16×32 | `gfx/pokemon/`, `gfx/icons/`                      |
| Entrance animations use `frame`, `setrepeat`, `dorepeat` and `endanim`                                    | `docs/pic_animations.md`                          |

### Build

| Fact                                                                 | Source           |
| -------------------------------------------------------------------- | ---------------- |
| The build needs RGBDS 1.0.0 or later                                 | `rgbdscheck.asm` |
| PNGs are the source; `.2bpp` and `.lz` files are generated from them | `Makefile`       |

So the editor should write PNG, `.bin`, `.blk` and assembly, and leave compression to the
project's build. That avoids implementing the compressor at all.

## Answered in CMS 1.1

- **Upstream and the fork** use the same format for the files read so far. Both open with
  every map and no errors, and all their assembly files are restored byte for byte. Forks
  with other layouts are refused with a message naming the missing files.
- **Syntax understood:** labels, comments, strings, line continuations and macro
  arguments. Numbers must be literals. Everything else is only preserved.

## Answered in CMS 1.2

Read from the fork; every map of both the fork and upstream then drew without gaps.

| Fact                                                                                                                            | Source                                            |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Block 0 is drawn as the map's border block**, so metatile 0 can never be seen. Neither project's maps use block 0             | `LoadMetatiles`, `home/map.asm`                   |
| A tile number's bit 7 is ignored when drawing. The palette map gives the bank; tiles $60–$7f of each bank are not the tileset's | `_LoadOverworldAttrmapPals`, `LoadTilesetGFX`     |
| The image's first 96 tiles load into bank 0, the next 96 into bank 1                                                            | `LoadTilesetGFX`, `home/map.asm`                  |
| A palette map has 4 bits per tile number: 3 for the palette, 1 for the bank                                                     | `tilepal`, `gfx/tileset_palette_maps.asm`         |
| Environment and time of day choose 8 palettes from `bg_tiles.pal`                                                               | `LoadMapPals`, `data/maps/environment_colors.asm` |
| Some tilesets replace those palettes, depending on the environment too                                                          | `engine/tilesets/tileset_palettes.asm`            |
| In `TOWN` and `ROUTE`, the map group sets roof colors 1 and 2, one pair for morning and day and one for night and dark          | `LoadMapPals`, `gfx/tilesets/roofs.pal`           |
| Roof tiles replace tiles $0a–$12 for the tilesets compared in `LoadTilesetGFX`                                                  | `LoadMapGroupRoof`                                |
| A map's `PALETTE_*` fixes its time of day, unless `PALETTE_AUTO`. With `PALETTE_DARK`, Flash switches to night colors           | `ReplaceTimeOfDayPals`                            |

The editor does not show what changes while playing: tile animations, and blocks changed
by map scripts. Colors are scaled from 5 to 8 bits per channel without imitating any
particular screen.

## Answered in CMS 1.4

| Fact                                                                                                                | Source                                    |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| (width + 6) × (height + 6) must fit `wOverworldMapBlocks`, whose size is read from the project                      | `LoadBlockData`, `ram/wram.asm`           |
| Event positions are in steps, two per block, in one byte. `object_event` adds 4, so sides are limited to 126 blocks | `object_event`, `macros/scripts/maps.asm` |
| The largest map in the fork needs 1023 of the 1300 bytes                                                            | `constants/map_constants.asm`             |
| Map scripts and events are in `maps/<Name>.asm` by convention                                                       | `data/maps/scripts.asm`                   |

A new map must be added to the end of its group in two lists, which must match in order:
`map_const` (`constants/map_constants.asm`) and `map` (`data/maps/maps.asm`). It also needs
`map_attributes`, a block file with its label, and a script file with `<Name>_MapScripts`
and `<Name>_MapEvents`. See below for where they go in ROM.

## Answered in CMS 1.5

| Fact                                                                               | Source                                                    |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| A block's 4 collision values are top left, top right, bottom left, bottom right    | `GetCoordTileCollision`, `home/map.asm`                   |
| **Block 0 always collides as a wall** (`$ff`), whatever its tileset says           | `GetCoordTileCollision`                                   |
| The low 4 bits of a value's permission make it land, water or wall                 | `CollisionPermissionTable`, `GetTilePermission`           |
| Values `$a0`–`$a7` are ledges; the low 3 bits give the directions                  | `.TryJump`, `engine/overworld/player_movement.asm`        |
| Values `$b0`–`$b7` on land and `$c0`–`$c7` on water have walls on one or two sides | `GetMovementPermissions`, `home/map.asm`                  |
| Values `$30`–`$3f`, and some of `$40`–`$5f`, move the player                       | `.CheckTile`, `engine/overworld/player_movement.asm`      |
| Values `$70`–`$7f` and pits can warp                                               | `CheckWarpCollision`, `engine/overworld/tile_events.asm`  |
| Wild grass is a list of values. `COLL_TALL_GRASS_10` is not in it                  | `CheckGrassCollision`, `engine/overworld/tile_events.asm` |

The permission table and the constants are read from the project. The rules above are in
code, so the editor assumes them: a project that changed that code may behave differently.
Caves have wild Pokémon on ordinary floor, which the editor does not show.

## Answered in CMS 1.6

| Fact                                                                                                          | Source                                     |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| A warp is known by its place in its map's list, counted from 1. Deleting one renumbers the rest               | `GetDestinationWarpNumber`, `home/map.asm` |
| Warp number -1 leads back where the player came from                                                          | `CopyWarpData`, `home/map.asm`             |
| If two warps are in the same place, only the first works                                                      | `GetDestinationWarpNumber`                 |
| Scripts use warp numbers in `elevfloor` and `warpmod`; `warp` uses positions                                  | `macros/scripts`                           |
| A connection's offset is where the other map begins: to the right for north and south, down for west and east | `connection`, `data/maps/attributes.asm`   |
| Both sides of all 142 connections in the fork agree, with opposite offsets                                    | `data/maps/attributes.asm`                 |
| The 3 nearest rows or columns of a connected map are shown, drawn with the _current_ map's tileset            | `FillMapConnections`, `home/map.asm`       |
| At the corners, later connections cover earlier ones                                                          | `FillMapConnections`                       |

## Answered in CMS 1.7

| Fact                                                                                                     | Source                                                    |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| A map can have 15 characters: `NUM_OBJECTS` less the player. Upstream does not check this; the fork does | `constants/map_object_constants.asm`, `def_object_events` |
| Scripts know characters by constants, declared after `object_const_def` in the same order                | `maps/*.asm`                                              |
| Maps that are `TOWN` or `ROUTE` can show only the sprites listed for their group                         | `AddOutdoorSprites`, `data/maps/outdoor_sprites.asm`      |
| A walking or standing sprite sheet begins with frames facing down, up and left. Right is left, mirrored  | `data/sprites/facings.asm`                                |
| Sprites from `$80` are Pokémon, drawn with their party icon and always in the red palette                | `GetMonSprite`, `_GetSpritePalette`                       |
| Sprites from `$e0` depend on the state of the game, so the editor shows a question mark                  | `GetMonSprite`                                            |
| Palette 0 means the sprite's own; others are `PAL_NPC_*`, 8 more than the palette number                 | `constants/sprite_data_constants.asm`                     |
| The game hides a character outside a map at least once, in Goldenrod's Pokémon Center                    | `maps/GoldenrodPokecenter1F.asm`                          |

Indoors, the game also limits how many different sprites fit in video memory. The editor
does not check that.

## Answered in CMS 1.8

| Fact                                                                                                                                                                                            | Source                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Upstream can draw only blocks 0–127.** `LoadMetatiles` doubles the block number within one byte, so higher ones show others. The fork fixed this. The editor looks for the bug in the project | `LoadMetatiles`, `home/map.asm`                    |
| Tilesets share files: the caves share blocks and collision, and the word rooms share collision, palettes and graphics                                                                           | `gfx/tilesets.asm`, `gfx/tileset_palette_maps.asm` |
| Collision files have only `tilecoll` entries, and some have more than their tileset has blocks                                                                                                  | `data/tilesets/*_collision.asm`                    |

A longer tileset file needs room in its ROM section, which only the build can check.
Registering a new tileset was left out of CMS 1.8.

## Answered in CMS 1.9

Checked by building ROMs of copies of both the fork and upstream, with new and resized maps,
connections, events and tileset edits, and reading some of them back from the ROM.

| Fact                                                                                                   | Source                                     |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| The linker places ROMX sections that `layout.link` does not list wherever there is room                | Built with RGBDS 1.0.4                     |
| A map's attributes, blocks, and scripts with events are each found by bank, so each can be in any bank | `map` and `map_attributes` macros          |
| A map's number is its place in its group, so new maps go last and change no other                      | `map_const`, `constants/map_constants.asm` |
| Deleting a character whose constant is still used breaks the build                                     | `object_const_def`                         |

Maps and tilesets that grow stay in their own sections, which may run out of room. RGBLINK
then reports it when building.

## Answered in CMS 2.1

| Fact                                                                                                        | Source           |
| ----------------------------------------------------------------------------------------------------------- | ---------------- |
| Sprites, icons, tilesets and roofs are built with `--colors dmg`, from four grays                           | `Makefile`       |
| Trainer and Pokémon pictures may use white, black and two other colors, compared at 5 bits for each channel | `tools/gbcpal.c` |
| A Pokémon's front and back share one palette; all the letters of Unown share another                        | `Makefile`       |
| The build sorts those colors by brightness, so their order in the PNG does not matter                       | `tools/gbcpal.c` |

Checked by encoding every image of both the fork and upstream again with the editor's own
encoder: the ROMs built from them are identical to the originals.

Replacements have to be the same size. Other sizes would also need changes to source, such
as a Pokémon's animation.

## Answered in CMS 2.2

| Fact                                                                                                                          | Source                            |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| A Pokémon's shiny colors are two colors in `gfx/pokemon/<name>/shiny.pal`; its normal ones come from its PNGs                 | `data/pokemon/palettes.asm`       |
| **Most banks of Pokémon and trainer pictures have 0–9 bytes free**, so changing a picture can make the build fail             | `pokecrystal.map`, after building |
| Sections "Pics 20" to "Pics 24" are empty, and pictures can be moved there                                                    | `gfx/pics.asm`, `FixPicBank`      |
| If the darker of a picture's two colors becomes the lighter, the build swaps their numbers, which changes its compressed size | `tools/gbcpal.c`                  |

The second and third were met and confirmed by building: a recolored back picture did not fit
"Pics 16" by 2 bytes, and did once moved to "Pics 20".

## Answered in CMS 2.3

Durations and repeats were confirmed by timing them in an emulator.

| Fact                                                                                                                 | Source                                                                 |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Each unit of a frame's duration is one screen refresh, 1/59.73 s. A change of picture sometimes takes one more       | `PokeAnim_DoAnimScript`, `engine/gfx/pic_animation.asm`; timed         |
| `setrepeat` N makes what is before the next `dorepeat` play N times in all                                           | `.DoRepeat`; timed                                                     |
| `dorepeat` gives the place of a command, counted from 0, so it has to change if steps are added or removed before it | `PokeAnim_GetPointer`                                                  |
| `setrepeat` inside what is repeated makes it repeat forever                                                          | `.SetRepeat`                                                           |
| Frames are the squares of `front.png` from top to bottom                                                             | `tools/pokemon_animation_graphics`                                     |
| Trades, battles and menus play the entrance in different ways, and menus add the idle animation                      | `PokeAnims`                                                            |
| Characters step for 4 ticks of the map, each 2 refreshes. The second step up or down is the first, mirrored          | `SetFacingStepAction`, `MaxOverworldDelay`, `data/sprites/facings.asm` |
| Krabby's idle animation upstream has a `dorepeat` that does nothing                                                  | `gfx/pokemon/krabby/anim_idle.asm`                                     |

## Answered in CMS 2.4

| Fact                                                                                                                                                      | Source                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| A character's number is its place in `SPRITE_*` and in `OverworldSprites`, and numbers from `$80` are Pokémon. New ones go last, so that no other changes | `constants/sprite_constants.asm`, `data/sprites/sprites.asm` |
| Both "Sprites" banks are nearly full, but graphics can be in any bank, so each new character has a section of its own                                     | `BANK(\1)` in `overworld_sprite`; built                      |
| Indoor maps load what their characters need. Outdoor maps load exactly `MAX_OUTDOOR_SPRITES` from their group's list, however long it is                  | `AddIndoorSprites`, `AddOutdoorSprites`                      |
| Sprites are loaded by type: walking, standing, then still. Those that stay still take 4 tiles, and all others 12                                          | `SortUsedSprites`, `GetSpriteLength`                         |
| Only the first 128 tiles, with the player's, have their steps loaded too: the player and nine others                                                      | `ArrangeUsedSprites`, `GetUsedSprite`                        |
| The second table has 128 tiles, but a sprite that fills its last one gets garbage instead                                                                 | `jr c, .quit` in `ArrangeUsedSprites`; seen in an emulator   |

## Answered in CMS 2.5

| Fact                                                                                                                                                                                                      | Source                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A class of trainer has its picture in `TrainerPicPointers` and its colors in `TrainerPalettes`, so both have to change together. The first colors are the player's, and Falkner's are also Kris's         | `GetTrainerPic`, `data/trainers/palettes.asm`                    |
| Pictures have to be in a "Pics" section. "Pics 20" has none upstream                                                                                                                                      | `FixPicBank`, `engine/gfx/load_pics.asm`; built                  |
| A trainer's picture whose colors are not used breaks the build: make has no reason to create its `.gbcpal`, and converts it as a gray image instead. The editor takes such pictures out of `gfx/pics.asm` | `gfx/trainers/%.2bpp` in `Makefile`; built                       |
| The names of classes have at most 12 characters                                                                                                                                                           | `list_start` in `data/trainers/class_names.asm`                  |
| Battles show the rival's own name for `RIVAL1` and `RIVAL2`                                                                                                                                               | `PlaceEnemysName`, `home/text.asm`                               |
| The picture is 7×7 tiles, at column 12 of the top row                                                                                                                                                     | `hlcoord 12, 0` in `engine/battle/core.asm`; seen in an emulator |

## Answered in CMS 2.6

| Fact                                                                                                                                                 | Source                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A front picture's frames can have as many different tiles besides those of the first as the first has: 25, 36 or 49. With more, the Pokémon vanishes | `GetAnimatedEnemyFrontpic`, `engine/gfx/load_pics.asm`; seen in an emulator |
| How many different tiles there are                                                                                                                   | `tools/pokemon_animation_graphics.c`                                        |
| Sections "Pics 20" to "Pics 24" are empty upstream, and the rest of their banks leave about 10000, 2400, 2700, 2500 and 100 bytes                    | `layout.link`; linker map                                                   |
| Pictures keep at most 0.87 of their size when compressed, so room is estimated with 0.9                                                              | 620 pictures, built                                                         |
| In battle, front pictures are in a box of 7×7 tiles at column 12, at the bottom, and one tile in if smaller. Back pictures are at column 2, row 6    | `PadFrontpic`, `engine/battle/core.asm`; seen in an emulator                |
| Each species has an icon, shared by many, which maps use too                                                                                         | `data/pokemon/menu_icons.asm`, `LoadOverworldMonIcon`                       |

## Answered in CMS 2.8

| Fact                                                                                                                                                 | Source                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A tileset's number is its place in `TILESET_*` and in `Tilesets`, where the first is for none. New ones go last                                      | `constants/tileset_constants.asm`, `data/tilesets.asm`                                                 |
| Its graphics, blocks and collision can be in any bank, but its palettes have to be in that of `LoadMapPals`, and its animation in that of the others | `tileset` macro; built                                                                                 |
| A tileset's name decides more: special palettes, roofs, and being a Pokémon Center. A copy is added wherever the original is compared with           | `LoadSpecialMapPalette`, `LoadTilesetGFX`, `engine/overworld/warp_connection.asm`; seen in an emulator |

## Answered in CMS 2.9

| Fact                                                                                                                                                 | Source                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Sizes of a kind of picture: characters 16 wide with 6, 3 or 1 frames of 16; icons 16 × 32; trainers 56 × 56; backs 48 × 48; fronts 40, 48 or 56 wide | `data/sprites/sprites.asm`, `gfx/icons`, `gfx/trainers`, `gfx/pokemon`, `PadFrontpic` |
| A species keeps one size of front, in its base data, so a look must have the same                                                                    | `wBasePicSize`, `PokeAnim_GetFrontpicDims`                                            |
| Files outside the folders that the build lists, such as `library`, are not built                                                                     | `Makefile`, `tools/scan_includes`; built                                              |

## Answered in CMS 2.10

| Fact                                                                                                                     | Source                                                        |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Animated parts of tilesets are images of their own, one or more frames, which code copies over tiles at times it decides | `engine/tilesets/tileset_anims.asm`                           |
| Frame 0 of a front is the picture that does not move, so moving frames changes it                                        | `PokeAnim_PlaceGraphic`, `tools/pokemon_animation_graphics.c` |

## To research

| Question                                                | Before       |
| ------------------------------------------------------- | ------------ |
| Which other popular forks should be supported?          | CMS 2.0      |
| What OAM and VRAM limits apply to sprites on screen?    | CMS 2.4      |
| What must change to register a sprite or trainer class? | CMS 2.4, 2.5 |
| Which front sprite sizes and frame counts are valid?    | CMS 2.6      |

## Risks

| Risk                                                         | Effect                   | Response                                                            |
| ------------------------------------------------------------ | ------------------------ | ------------------------------------------------------------------- |
| Assembly with macros and conditionals cannot be fully parsed | Lost or corrupt source   | Edit only recognized ranges and preserve the rest                   |
| Forks change formats and limits                              | Invalid output           | Read limits from the project; refuse what is not recognized         |
| Firefox and Safari cannot open folders                       | Weaker workflow          | Import and export, designed from CMS 1.1 rather than added later    |
| ROM banks overflow                                           | Build fails after export | Validate before export; the build remains the final check           |
| Repositories hold thousands of files                         | Slow import              | Read on demand; parse in a Web Worker if measurements call for it   |
| Continuous testing cannot use real game data                 | Gaps in coverage         | Synthetic fixtures in CI, plus local checks against a real checkout |
