import type {
  Color,
  GameMap,
  MapArtwork,
  Project,
  TileArtwork,
  TilesetCollision,
  TimeOfDay,
} from '@crystal-map-studio/core';

import { AsmDocument, parseNumber } from './asm';
import {
  findIncludedFiles,
  includedPath,
  readConstants,
  statementsAfter,
} from './asmData';
import { readCollision, readEquates, readPermissions } from './collision';
import { ProjectFormatError, type ProjectFiles } from './files';
import { environmentColors, followSpecialPalettes, readColors } from './palettes';
import { decodeGrayscalePng, splitTiles } from './png';

const PATHS = {
  collisionConstants: 'constants/collision_constants.asm',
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

export interface ArtworkLoader {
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
  ): Promise<MapArtwork>;
  /** @throws ProjectFormatError if the file is missing. */
  loadBlocks(path: string): Promise<Uint8Array>;
  /** @throws ProjectFormatError if it cannot be read. The message is for the user. */
  loadCollision(tilesetId: string): Promise<TilesetCollision>;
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
  const tiles = (path: string) =>
    once(`tiles:${path}`, async () => {
      const bytes = await read(path);
      try {
        return splitTiles(await decodeGrayscalePng(bytes));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new ProjectFormatError(`${path} cannot be read: ${reason}.`);
      }
    });
  const colors = async (path: string) => readColors(await asm(path));

  async function paletteNumbers() {
    return readConstants(await asm(PATHS.tilesetConstants), 'PAL_BG_');
  }

  async function roofTiles(tilesetId: string, group: number): Promise<Uint8Array[]> {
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
    return (await tiles(path.replace(/\.2bpp$/, '.png'))).slice(0, ROOF_TILES);
  }

  async function loadTiles(map: GameMap, group: number) {
    const tileset = project.tilesets.find(({ id }) => id === map.tilesetId);
    if (!tileset) {
      throw new ProjectFormatError(
        `Its tileset, ${map.tilesetId}, could not be loaded. See the validation panel.`,
      );
    }
    const paletteMapPath = findIncludedFiles(await asm(PATHS.paletteMaps)).get(
      `${tileset.name}PalMap`,
    );
    if (paletteMapPath === undefined) {
      throw new ProjectFormatError(
        `${tileset.name}PalMap is not in ${PATHS.paletteMaps}.`,
      );
    }
    const [images, roofs, paletteMap, metatiles] = await Promise.all([
      tiles(tileset.imagePath),
      roofTiles(map.tilesetId, group),
      Promise.all([asm(paletteMapPath), paletteNumbers()]).then(([document, numbers]) =>
        readPaletteMap(document, numbers),
      ),
      once(`bytes:${tileset.metatilesPath}`, () => read(tileset.metatilesPath)),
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
  ): Promise<Color[][]> {
    const [constants, environments, tilesetColors, numbers, special] = await Promise.all([
      asm(PATHS.environmentConstants),
      asm(PATHS.environmentColors),
      colors(PATHS.tilesetColors),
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

    const copies = followSpecialPalettes(special, map.tilesetId, map.environment);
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
      const source = await colors(path);
      const copied = source.slice(from * COLORS, (from + count) * COLORS);
      list.splice(target * COLORS, copied.length, ...copied);
    }

    // As in LoadMapPals, which does this even after a special palette.
    const roof = numbers.get('PAL_BG_ROOF');
    if (roof !== undefined && /^(TOWN|ROUTE)$/.test(map.environment)) {
      const roofColors = await colors(PATHS.roofColors);
      const start = group * COLORS + (time === 'night' || time === 'dark' ? 2 : 0);
      const pair = roofColors.slice(start, start + 2);
      list.splice(roof * COLORS + 1, pair.length, ...pair);
    }
    return Array.from({ length: PALETTES }, (_, index) =>
      list.slice(index * COLORS, (index + 1) * COLORS),
    );
  }

  return {
    loadBlocks: read,
    async loadCollision(tilesetId) {
      const tileset = project.tilesets.find(({ id }) => id === tilesetId);
      if (!tileset) throw new ProjectFormatError(`${tilesetId} could not be loaded.`);
      const [constants, permissions, document] = await Promise.all([
        asm(PATHS.collisionConstants),
        asm(PATHS.collisionPermissions),
        asm(tileset.collisionPath),
      ]);
      const values = readEquates(constants);
      return readCollision(document, values, readPermissions(permissions, values));
    },
    async loadMap(map, group, time, newBlocks) {
      const notices: string[] = [];
      const [art, palettes, blocks] = await Promise.all([
        loadTiles(map, group),
        loadPalettes(map, group, time, notices),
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
