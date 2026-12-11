import type {
  Color,
  GameMap,
  MapArtwork,
  Character,
  Project,
  CharacterSprite,
  SpriteArtwork,
  TileArtwork,
  TilesetCollision,
  Tileset,
  TimeOfDay,
} from '@crystal-map-studio/core';

import { AsmDocument, parseNumber } from './asm';
import {
  findIncludedFiles,
  includedPath,
  readConstants,
  statementsAfter,
} from './asmData';
import {
  describeCollision,
  isPlainCollision,
  readCollisionNames,
  readEquates,
  readPermissions,
} from './collision';
import { ProjectFormatError, type ProjectFiles } from './files';
import { environmentColors, followSpecialPalettes, readColors, TIMES } from './palettes';
import { decodeGrayscalePng, splitTiles, type ColorNumbers } from './png';
import { FIRST_POKEMON_SPRITE } from '@crystal-map-studio/core';
import { initialFacing, readSpriteEntries, readTable, standingFrame } from './sprites';

const PATHS = {
  collisionConstants: 'constants/collision_constants.asm',
  eventFlags: 'constants/event_flags.asm',
  icons: 'gfx/icons.asm',
  iconConstants: 'constants/icon_constants.asm',
  iconPointers: 'data/icon_pointers.asm',
  monIcons: 'data/pokemon/menu_icons.asm',
  monSprites: 'data/sprites/sprite_mons.asm',
  movements: 'data/sprites/map_objects.asm',
  movementConstants: 'constants/map_object_constants.asm',
  pokemonConstants: 'constants/pokemon_constants.asm',
  scriptConstants: 'constants/script_constants.asm',
  spriteColors: 'gfx/overworld/npc_sprites.pal',
  spriteConstants: 'constants/sprite_constants.asm',
  spriteDataConstants: 'constants/sprite_data_constants.asm',
  spriteFiles: 'gfx/sprites.asm',
  sprites: 'data/sprites/sprites.asm',
  collisionPermissions: 'data/collision/collision_permissions.asm',
  environmentConstants: 'constants/map_data_constants.asm',
  environmentColors: 'data/maps/environment_colors.asm',
  mapCode: 'home/map.asm',
  paletteMaps: 'gfx/tileset_palette_maps.asm',
  roofColors: 'gfx/tilesets/roofs.pal',
  roofs: 'data/maps/roofs.asm',
  specialPalettes: 'engine/tilesets/tileset_palettes.asm',
  tilesetColors: 'gfx/tilesets/bg_tiles.pal',
  tilesetConstants: 'constants/tileset_constants.asm',
} as const;

const COLORS = 4;
const PALETTES = 8;
/** `LoadTilesetGFX` loads this many tiles into each of two VRAM banks. */
const TILES_PER_BANK = 0x60;
/** Where `LoadMapGroupRoof` replaces tiles. */
const FIRST_ROOF_TILE = 0x0a;
const ROOF_TILES = 9;

/** Names that a project's events can use. Empty where they could not be read. */
export interface EventOptions {
  readonly sprites: readonly string[];
  readonly movements: readonly string[];
  readonly palettes: readonly string[];
  readonly characterTypes: readonly string[];
  readonly signTypes: readonly string[];
  readonly flags: readonly string[];
}

/** From here on sprites are only known while playing. */
const FIRST_SPECIAL_SPRITE = 0xe0;

/** Contents to use in place of a project's files, by path. */
export interface ArtworkOverrides {
  readonly metatiles: ReadonlyMap<string, Uint8Array>;
  readonly collisions: ReadonlyMap<string, readonly string[]>;
  readonly paletteMaps: ReadonlyMap<string, readonly number[]>;
  readonly images: ReadonlyMap<string, Uint8Array>;
  /** Every color of a palette file. */
  readonly palettes: ReadonlyMap<string, readonly Color[]>;
  /** Characters that are new, or look different, by sprite. */
  readonly sprites?: ReadonlyMap<string, CharacterSprite>;
}

/** The palettes that characters can have. */
export interface SpritePalettes {
  /** By palette number, e.g. `PAL_OW_RED`. */
  readonly names: readonly string[];
  readonly palettes: readonly (readonly Color[])[];
}

/** A tileset's files, as the project has them. */
export interface TilesetSource {
  readonly metatilesPath: string;
  /** Tile numbers, 16 for each block. */
  readonly metatiles: Uint8Array;
  readonly collisionPath: string;
  /** Constants, 4 for each block. Absent if the file cannot be edited. */
  readonly collision: readonly string[] | undefined;
  readonly paletteMapPath: string;
  /** For each tile number, its palette, plus 8 if it is in the second VRAM bank. */
  readonly paletteMap: readonly number[];
  /** By palette number, e.g. `GREEN`. */
  readonly paletteNames: readonly string[];
  /** Every constant that collision can be. */
  readonly collisionNames: readonly string[];
  /** How many blocks the game can use. */
  readonly maxBlocks: number;
}

export interface ArtworkLoader {
  /** @throws ProjectFormatError if it cannot be read. The message is for the user. */
  loadTilesetSource(tilesetId: string): Promise<TilesetSource>;
  /** `undefined` if what it looks like is not known. */
  loadSprite(
    character: Pick<Character, 'sprite' | 'movement' | 'palette'>,
    time: TimeOfDay,
    overrides?: ArtworkOverrides,
  ): Promise<SpriteArtwork | undefined>;
  loadSpritePalettes(
    time: TimeOfDay,
    overrides?: ArtworkOverrides,
  ): Promise<SpritePalettes>;
  loadEventOptions(): Promise<EventOptions>;
  /**
   * @param group The map's group, counted from 1.
   * @param blocks Used in place of the map's file, which a new map does not have.
   * @throws ProjectFormatError if the map cannot be drawn. The message is for the user.
   */
  loadMap(
    map: GameMap,
    group: number,
    time: TimeOfDay,
    blocks?: Uint8Array,
    overrides?: ArtworkOverrides,
  ): Promise<MapArtwork>;
  /** @throws ProjectFormatError if the file is missing. */
  loadBlocks(path: string): Promise<Uint8Array>;
  /** @throws ProjectFormatError if it cannot be read. The message is for the user. */
  loadCollision(
    tilesetId: string,
    overrides?: ArtworkOverrides,
  ): Promise<TilesetCollision>;
}

/**
 * How many blocks a tileset can have. A block number is one byte, but upstream has a bug
 * that doubles it within one byte, so that blocks from 128 show others. Projects can fix it.
 */
function maxBlocks(mapCode: AsmDocument): number {
  const code = statementsAfter(mapCode, 'LoadMetatiles');
  const doubles = code.some(({ name, args }) => name === 'add' && args[0]?.text === 'a');
  return code.length > 0 && !doubles ? 256 : 128;
}

/** For each tile number, its palette, plus 8 if it is in the second VRAM bank. */
function readPaletteMap(
  document: AsmDocument,
  paletteNumbers: ReadonlyMap<string, number>,
): number[] {
  const values: number[] = [];
  const loops: { start: number; count: number }[] = [];
  for (const { name, args } of document.statements) {
    if (name === 'tilepal') {
      const bank = args[0]?.text === '1' ? 8 : 0;
      for (const { text } of args.slice(1)) {
        values.push((paletteNumbers.get(`PAL_BG_${text}`) ?? 0) | bank);
      }
    } else if (name === 'db') {
      for (const { text } of args) {
        const byte = parseNumber(text) ?? 0;
        values.push(byte & 15, byte >> 4);
      }
    } else if (/^REPT$/i.test(name)) {
      loops.push({ start: values.length, count: parseNumber(args[0]?.text ?? '') ?? 1 });
    } else if (/^ENDR$/i.test(name)) {
      const loop = loops.pop();
      if (!loop) continue;
      const body = values.splice(loop.start);
      // No map has more than 256 tiles, whatever the file says.
      for (let i = 0; i < Math.min(loop.count, 256); i++) values.push(...body);
    }
  }
  return values;
}

/**
 * Loads what is needed to draw maps. Shared files are read once, so make a new loader
 * after the project changes.
 */
export function createArtworkLoader(
  files: ProjectFiles,
  project: Project,
): ArtworkLoader {
  const loaded = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const known = loaded.get(key);
    if (known) return known as Promise<T>;
    const loading = load();
    loaded.set(key, loading);
    return loading;
  };

  const read = async (path: string): Promise<Uint8Array> => {
    const bytes = await files.read(path);
    if (!bytes) throw new ProjectFormatError(`${path} is missing.`);
    return bytes;
  };
  const asm = (path: string) =>
    once(`asm:${path}`, async () => {
      const bytes = await read(path);
      try {
        return AsmDocument.fromBytes(bytes);
      } catch {
        throw new ProjectFormatError(`${path} is not UTF-8 text.`);
      }
    });
  const decoded = new WeakMap<Uint8Array, Promise<ColorNumbers>>();
  const image = async (
    path: string,
    overrides: ArtworkOverrides | undefined,
  ): Promise<ColorNumbers> => {
    const bytes =
      overrides?.images.get(path) ?? (await once(`bytes:${path}`, () => read(path)));
    const known = decoded.get(bytes);
    const decoding = known ?? decodeGrayscalePng(bytes);
    if (!known) decoded.set(bytes, decoding);
    try {
      return await decoding;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ProjectFormatError(`${path} cannot be read: ${reason}.`);
    }
  };
  const tiles = async (path: string, overrides: ArtworkOverrides | undefined) =>
    splitTiles(await image(path, overrides));
  const colors = async (
    path: string,
    overrides: ArtworkOverrides | undefined,
  ): Promise<readonly Color[]> =>
    overrides?.palettes.get(path) ?? readColors(await asm(path));

  const constants = async (path: string, prefix: string) =>
    readConstants(await asm(path), prefix);

  /** The PNG of a sprite, and its own palette. */
  async function findSprite(sprite: string) {
    const number = (await constants(PATHS.spriteConstants, 'SPRITE_')).get(sprite);
    if (!number || number >= FIRST_SPECIAL_SPRITE) return undefined;
    const png = (path: string | undefined) => path?.replace(/\.2bpp$/, '.png');
    if (number < FIRST_POKEMON_SPRITE) {
      const entry = readSpriteEntries(await asm(PATHS.sprites))[number - 1];
      if (!entry) return undefined;
      const path = findIncludedFiles(await asm(PATHS.spriteFiles)).get(entry.graphics);
      return { path: png(path), isStill: entry.kind === 'still', palette: entry.palette };
    }
    // As in GetMonSprite and LoadOverworldMonIcon.
    const species = readTable(await asm(PATHS.monSprites), 'SpriteMons', 'db')[
      number - FIRST_POKEMON_SPRITE
    ];
    const speciesNumber = (await constants(PATHS.pokemonConstants, '')).get(
      species ?? '',
    );
    const icon =
      speciesNumber === undefined
        ? undefined
        : readTable(await asm(PATHS.monIcons), 'MonMenuIcons', 'db')[speciesNumber - 1];
    const iconNumber = (await constants(PATHS.iconConstants, 'ICON_')).get(icon ?? '');
    const label =
      iconNumber === undefined
        ? undefined
        : readTable(await asm(PATHS.iconPointers), 'IconPointers', 'dw')[iconNumber];
    const path = findIncludedFiles(await asm(PATHS.icons)).get(label ?? '');
    return { path: png(path), isStill: true, palette: 'PAL_OW_RED' };
  }

  async function loadSprite(
    { sprite, movement, palette }: Pick<Character, 'sprite' | 'movement' | 'palette'>,
    time: TimeOfDay,
    overrides: ArtworkOverrides | undefined,
  ): Promise<SpriteArtwork | undefined> {
    const changed = overrides?.sprites?.get(sprite);
    const found = changed
      ? {
          path: changed.imagePath,
          isStill: changed.kind === 'still',
          palette: changed.palette,
        }
      : await findSprite(sprite);
    if (!found?.path) return undefined;
    const movementNumber = (
      await constants(PATHS.movementConstants, 'SPRITEMOVEDATA_')
    ).get(movement);
    const facing =
      found.isStill || movementNumber === undefined
        ? 'down'
        : initialFacing(await asm(PATHS.movements), movementNumber);
    const pixels = standingFrame(await image(found.path, overrides), facing);

    const document = await asm(PATHS.spriteDataConstants);
    // PAL_NPC_* are 8 more than the palette, so that 0 can mean the sprite's own.
    const paletteNumber =
      readConstants(document, 'PAL_NPC_').get(palette) ??
      readConstants(document, 'PAL_OW_').get(found.palette) ??
      0;
    const first = (TIMES.indexOf(time) * PALETTES + (paletteNumber & 7)) * COLORS;
    const list = (await colors(PATHS.spriteColors, overrides)).slice(
      first,
      first + COLORS,
    );
    return pixels && list.length === COLORS ? { pixels, palette: list } : undefined;
  }

  async function paletteNumbers() {
    return readConstants(await asm(PATHS.tilesetConstants), 'PAL_BG_');
  }

  async function roofTiles(
    tilesetId: string,
    group: number,
    overrides: ArtworkOverrides | undefined,
  ): Promise<Uint8Array[]> {
    const usesRoofs = statementsAfter(await asm(PATHS.mapCode), 'LoadTilesetGFX').some(
      ({ name, args }) => name === 'cp' && args[0]?.text === tilesetId,
    );
    if (!usesRoofs) return [];
    const document = await asm(PATHS.roofs);
    const roof = statementsAfter(document, 'MapGroupRoofs')
      .filter(({ name }) => name === 'db')
      .flatMap(({ args }) => args.map(({ text }) => text))[group];
    const index =
      readConstants(document, 'ROOF_').get(roof ?? '') ?? parseNumber(roof ?? '');
    if (index === undefined) return []; // -1: the group has no roof of its own.
    const path = statementsAfter(document, 'Roofs').flatMap(
      (statement) => includedPath(statement) ?? [],
    )[index];
    if (path === undefined) return [];
    return (await tiles(path.replace(/\.2bpp$/, '.png'), overrides)).slice(0, ROOF_TILES);
  }

  function findTileset(id: string) {
    const tileset = project.tilesets.find((candidate) => candidate.id === id);
    if (!tileset) {
      throw new ProjectFormatError(
        `The tileset ${id} could not be loaded. See the validation panel.`,
      );
    }
    return tileset;
  }

  async function findPaletteMap({ name, paletteMapPath }: Tileset): Promise<string> {
    if (paletteMapPath === undefined) {
      await asm(PATHS.paletteMaps); // Says so if this is what is missing.
      throw new ProjectFormatError(`${name}PalMap is not in ${PATHS.paletteMaps}.`);
    }
    return paletteMapPath;
  }

  const loadPaletteMap = async (path: string) =>
    readPaletteMap(await asm(path), await paletteNumbers());

  const loadMetatiles = (path: string) => once(`bytes:${path}`, () => read(path));

  async function loadTiles(map: GameMap, group: number, overrides?: ArtworkOverrides) {
    const tileset = findTileset(map.tilesetId);
    const { metatilesPath } = tileset;
    const paletteMapPath = await findPaletteMap(tileset);
    const [images, roofs, paletteMap, metatiles] = await Promise.all([
      tiles(tileset.imagePath, overrides),
      roofTiles(tileset.basedOn ?? map.tilesetId, group, overrides),
      overrides?.paletteMaps.get(paletteMapPath) ?? loadPaletteMap(paletteMapPath),
      overrides?.metatiles.get(metatilesPath) ?? loadMetatiles(metatilesPath),
    ]);
    const list = Array.from({ length: 256 }, (_, tile): TileArtwork | undefined => {
      const attribute = paletteMap[tile];
      // The engine ignores bit 7 of the tile number: the palette map gives the bank.
      const inBank = tile & 0x7f;
      if (attribute === undefined || inBank >= TILES_PER_BANK) return undefined;
      const bank = attribute & 8 ? TILES_PER_BANK : 0;
      const pixels =
        (bank === 0 ? roofs[inBank - FIRST_ROOF_TILE] : undefined) ??
        images[bank + inBank];
      return pixels && { pixels, palette: attribute & 7 };
    });
    return { tiles: list, metatiles };
  }

  async function loadPalettes(
    map: GameMap,
    group: number,
    time: TimeOfDay,
    notices: string[],
    overrides: ArtworkOverrides | undefined,
  ): Promise<Color[][]> {
    const [constants, environments, tilesetColors, numbers, special] = await Promise.all([
      asm(PATHS.environmentConstants),
      asm(PATHS.environmentColors),
      colors(PATHS.tilesetColors, overrides),
      paletteNumbers(),
      asm(PATHS.specialPalettes),
    ]);
    const environment = readConstants(constants, map.environment).get(map.environment);
    const list =
      environment === undefined
        ? undefined
        : environmentColors(environments, environment, time, tilesetColors);
    if (!list) {
      throw new ProjectFormatError(
        `The colors for ${map.environment} could not be read from ${PATHS.environmentColors}.`,
      );
    }

    const copies = followSpecialPalettes(
      special,
      findTileset(map.tilesetId).basedOn ?? map.tilesetId,
      map.environment,
    );
    if (!copies) {
      notices.push(
        `Colors may differ from the game: LoadSpecialMapPalette in ${PATHS.specialPalettes} could not be followed.`,
      );
    }
    const included = findIncludedFiles(special);
    for (const { label, from, to, count } of copies ?? []) {
      const path = included.get(label);
      const target = to === undefined ? 0 : numbers.get(to);
      if (path === undefined || target === undefined) {
        notices.push(`Colors may differ from the game: ${label} could not be read.`);
        continue;
      }
      const source = await colors(path, overrides);
      const copied = source.slice(from * COLORS, (from + count) * COLORS);
      list.splice(target * COLORS, copied.length, ...copied);
    }

    // As in LoadMapPals, which does this even after a special palette.
    const roof = numbers.get('PAL_BG_ROOF');
    if (roof !== undefined && /^(TOWN|ROUTE)$/.test(map.environment)) {
      const roofColors = await colors(PATHS.roofColors, overrides);
      const start = group * COLORS + (time === 'night' || time === 'dark' ? 2 : 0);
      const pair = roofColors.slice(start, start + 2);
      list.splice(roof * COLORS + 1, pair.length, ...pair);
    }
    return Array.from({ length: PALETTES }, (_, index) =>
      list.slice(index * COLORS, (index + 1) * COLORS),
    );
  }

  /** Constants with a prefix, or none if the file cannot be read. */
  const names = (path: string, prefix: string) =>
    constants(path, prefix).then(
      (found) => [...found.keys()],
      () => [],
    );

  return {
    loadSprite: (character, time, overrides) =>
      loadSprite(character, time, overrides).catch(() => undefined),
    async loadSpritePalettes(time, overrides) {
      const [list, numbers] = await Promise.all([
        colors(PATHS.spriteColors, overrides),
        constants(PATHS.spriteDataConstants, 'PAL_OW_'),
      ]);
      const names: string[] = [];
      for (const [name, number] of numbers) names[number] = name;
      const first = TIMES.indexOf(time) * PALETTES * COLORS;
      const palettes = Array.from({ length: PALETTES }, (_, index) =>
        list.slice(first + index * COLORS, first + (index + 1) * COLORS),
      );
      return { names, palettes };
    },
    loadEventOptions: () =>
      once('eventOptions', async () => {
        const [sprites, movements, palettes, characterTypes, signTypes, flags] =
          await Promise.all([
            names(PATHS.spriteConstants, 'SPRITE_'),
            names(PATHS.movementConstants, 'SPRITEMOVEDATA_'),
            names(PATHS.spriteDataConstants, 'PAL_NPC_'),
            names(PATHS.scriptConstants, 'OBJECTTYPE_'),
            names(PATHS.scriptConstants, 'BGEVENT_'),
            names(PATHS.eventFlags, 'EVENT_'),
          ]);
        return { sprites, movements, palettes, characterTypes, signTypes, flags };
      }),
    loadBlocks: read,
    async loadCollision(tilesetId, overrides) {
      const { collisionPath } = findTileset(tilesetId);
      const [constantList, permissions, names] = await Promise.all([
        asm(PATHS.collisionConstants),
        asm(PATHS.collisionPermissions),
        overrides?.collisions.get(collisionPath) ??
          asm(collisionPath).then(readCollisionNames),
      ]);
      const values = readEquates(constantList);
      return describeCollision(names, values, readPermissions(permissions, values));
    },
    async loadTilesetSource(tilesetId) {
      const tileset = findTileset(tilesetId);
      const { metatilesPath, collisionPath } = tileset;
      const paletteMapPath = await findPaletteMap(tileset);
      const [metatiles, collision, paletteMap, paletteList, collisions, mapCode] =
        await Promise.all([
          loadMetatiles(metatilesPath),
          asm(collisionPath),
          loadPaletteMap(paletteMapPath),
          paletteNumbers(),
          asm(PATHS.collisionConstants),
          asm(PATHS.mapCode),
        ]);
      const paletteNames: string[] = [];
      for (const [name, number] of paletteList) {
        paletteNames[number] = name.replace('PAL_BG_', '');
      }
      return {
        metatilesPath,
        metatiles,
        collisionPath,
        collision: isPlainCollision(collision)
          ? readCollisionNames(collision)
          : undefined,
        paletteMapPath,
        paletteMap,
        paletteNames,
        collisionNames: [...readEquates(collisions).keys()].filter((name) =>
          name.startsWith('COLL_'),
        ),
        maxBlocks: maxBlocks(mapCode),
      };
    },
    async loadMap(map, group, time, newBlocks, overrides) {
      const notices: string[] = [];
      const [art, palettes, blocks] = await Promise.all([
        loadTiles(map, group, overrides),
        loadPalettes(map, group, time, notices, overrides),
        newBlocks ?? read(map.blocksPath),
      ]);
      return {
        width: map.width,
        height: map.height,
        blocks,
        borderBlock: parseNumber(map.borderBlock),
        tileset: { ...art, palettes },
        notices,
      };
    },
  };
}
