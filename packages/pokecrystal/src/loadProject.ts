import { FIRST_POKEMON_SPRITE } from '@crystal-map-studio/core';
import type {
  CharacterSprite,
  Diagnostic,
  GameMap,
  MapGroup,
  Project,
  Tileset,
  TimeOfDay,
} from '@crystal-map-studio/core';

import { AsmDocument, parseNumber, type AsmStatement } from './asm';
import { findIncludedFiles, readConstants } from './asmData';
import { ProjectFormatError, type ProjectFiles } from './files';
import { readEquates } from './collision';
import { readEvents, readScript } from './events';
import { readConnections, readScriptedWarps, readWarps } from './links';
import { loadLibrary } from './library';
import { loadVariants } from './variants';
import { loadSpecies } from './species';
import { loadGlyphs, loadTrainers } from './trainers';
import { readOutdoorSprites, readSpriteEntries } from './sprites';

/** Maps whose lighting ignores the clock. `PALETTE_AUTO` is absent: it follows it. */
const FIXED_TIMES: Readonly<Record<string, TimeOfDay>> = {
  PALETTE_MORN: 'morning',
  PALETTE_DAY: 'day',
  PALETTE_NITE: 'night',
  PALETTE_DARK: 'dark',
};

const PATHS = {
  mapConstants: 'constants/map_constants.asm',
  maps: 'data/maps/maps.asm',
  attributes: 'data/maps/attributes.asm',
  blocks: 'data/maps/blocks.asm',
  tilesetConstants: 'constants/tileset_constants.asm',
  tilesets: 'data/tilesets.asm',
  tilesetFiles: 'gfx/tilesets.asm',
} as const;

type SourceName = keyof typeof PATHS;
type Sources = Readonly<Record<SourceName, AsmDocument>>;

/** In `ram/wram.asm`, as upstream has it. */
const DEFAULT_BLOCK_BUFFER = 1300;

/** In `constants/map_object_constants.asm`, as upstream has it. */
const DEFAULT_OBJECTS = 16;

const METATILE_BYTES = 16;

class Diagnostics {
  readonly list: Diagnostic[] = [];

  add(
    severity: Diagnostic['severity'],
    path: string,
    message: string,
    statement?: AsmStatement,
  ): void {
    this.list.push({
      severity,
      path,
      message,
      ...(statement && { line: statement.line }),
    });
  }

  error(path: string, message: string, statement?: AsmStatement): void {
    this.add('error', path, message, statement);
  }
}

async function readSources(files: ProjectFiles): Promise<Sources> {
  const names = Object.keys(PATHS) as SourceName[];
  const contents = await Promise.all(names.map((name) => files.read(PATHS[name])));

  const missing = names.filter((_, index) => !contents[index]).map((name) => PATHS[name]);
  if (missing.length > 0) {
    throw new ProjectFormatError(
      `This folder is not a pokecrystal project this editor can read. Missing: ${missing.join(', ')}.`,
    );
  }

  const documents = names.map((name, index) => {
    try {
      return [name, AsmDocument.fromBytes(contents[index] ?? new Uint8Array())];
    } catch {
      throw new ProjectFormatError(
        `${PATHS[name]} is not UTF-8 text. Convert it to UTF-8, then open the project again.`,
      );
    }
  });
  return Object.fromEntries(documents) as Sources;
}

/** Finds uses of one macro that have at least `minArgs` arguments. */
function findMacro(
  sources: Sources,
  source: SourceName,
  macro: string,
  minArgs: number,
  diagnostics: Diagnostics,
): { statement: AsmStatement; args: string[] }[] {
  const path = PATHS[source];
  return sources[source].statements.flatMap((statement) => {
    if (statement.name !== macro) return [];
    if (statement.conditional) {
      diagnostics.add(
        'warning',
        path,
        `This ${macro} is inside IF, REPT or FOR, which the editor does not evaluate. It is read as if it always applies once.`,
        statement,
      );
    }
    if (statement.args.length < minArgs) {
      diagnostics.error(
        path,
        `${macro} needs at least ${minArgs} arguments but has ${statement.args.length}.`,
        statement,
      );
      return [];
    }
    return [{ statement, args: statement.args.map(({ text }) => text) }];
  });
}

async function readOptional(
  files: ProjectFiles,
  path: string,
): Promise<AsmDocument | undefined> {
  const bytes = await files.read(path);
  try {
    return bytes && AsmDocument.fromBytes(bytes);
  } catch {
    return undefined; // Not text.
  }
}

function outdoorSpritesOf(document: AsmDocument | undefined, group: number) {
  const list = document && readOutdoorSprites(document, group);
  return list && { outdoorSprites: list.sprites, outdoorLabel: list.label };
}

/** As upstream, in case it is not found. */
const DEFAULT_OUTDOOR_SPRITES = 23;

async function loadMaxOutdoorSprites(files: ProjectFiles): Promise<number> {
  const document = await readOptional(files, 'constants/map_data_constants.asm');
  const found = document && readEquates(document).get('MAX_OUTDOOR_SPRITES');
  return found ?? DEFAULT_OUTDOOR_SPRITES;
}

async function loadSprites(files: ProjectFiles): Promise<CharacterSprite[]> {
  const [constants, entries, graphics] = await Promise.all([
    readOptional(files, 'constants/sprite_constants.asm'),
    readOptional(files, 'data/sprites/sprites.asm'),
    readOptional(files, 'gfx/sprites.asm'),
  ]);
  if (!constants || !entries || !graphics) return [];
  const list = readSpriteEntries(entries);
  const paths = findIncludedFiles(graphics);
  return Array.from(readConstants(constants, 'SPRITE_')).flatMap(([id, number]) => {
    const entry = number < FIRST_POKEMON_SPRITE ? list[number - 1] : undefined;
    const imagePath = entry && paths.get(entry.graphics)?.replace(/\.2bpp$/, '.png');
    return entry ? [{ id, number, imagePath, ...entry }] : [];
  });
}

/** The player is an object too. */
async function loadMaxCharacters(files: ProjectFiles): Promise<number> {
  const document = await readOptional(files, 'constants/map_object_constants.asm');
  const objects = document && readEquates(document).get('NUM_OBJECTS');
  return (objects ?? DEFAULT_OBJECTS) - 1;
}

/** Adds what is in a map's script file, as far as it can be read. */
async function withScript(files: ProjectFiles, map: GameMap): Promise<GameMap> {
  const path = `maps/${map.name}.asm`;
  const document = await readOptional(files, path);
  if (!document) return map;
  return {
    ...map,
    warps: readWarps(document),
    events: readEvents(document),
    script: readScript(document, path),
    scriptedWarps: readScriptedWarps(document, path),
  };
}

async function loadMaps(
  files: ProjectFiles,
  sources: Sources,
  tilesetIds: ReadonlySet<string>,
  diagnostics: Diagnostics,
): Promise<MapGroup[]> {
  const headers = new Map<string, string[]>();
  for (const { args } of findMacro(sources, 'maps', 'map', 5, diagnostics)) {
    headers.set(args[0] ?? '', args);
  }
  const attributes = new Map<string, string[]>();
  for (const { args } of findMacro(
    sources,
    'attributes',
    'map_attributes',
    3,
    diagnostics,
  )) {
    attributes.set(args[1] ?? '', args);
  }
  const connections = readConnections(sources.attributes);
  const blockFiles = findIncludedFiles(sources.blocks);

  const groups: { id: string; line: number; maps: GameMap[] }[] = findMacro(
    sources,
    'mapConstants',
    'newgroup',
    1,
    diagnostics,
  ).map(({ statement, args }) => ({ id: args[0] ?? '', line: statement.line, maps: [] }));

  const path = PATHS.mapConstants;
  const seen = new Set<string>();
  const checks: { map: GameMap; statement: AsmStatement }[] = [];
  for (const { statement, args } of findMacro(
    sources,
    'mapConstants',
    'map_const',
    3,
    diagnostics,
  )) {
    const [id = '', widthText = '', heightText = ''] = args;
    const fail = (message: string) => {
      diagnostics.error(path, message, statement);
    };
    if (seen.has(id)) {
      fail(`${id} is defined more than once. Only the first definition is used.`);
      continue;
    }
    seen.add(id);

    const group = groups.findLast(({ line }) => line < statement.line);
    if (!group) {
      fail(`${id} is not in a map group.`);
      continue;
    }
    const width = parseNumber(widthText);
    const height = parseNumber(heightText);
    if (!width || !height) {
      fail(`The size of ${id} must be two whole numbers above zero.`);
      continue;
    }
    const attribute = attributes.get(id);
    const name = attribute?.[0];
    if (!attribute || !name) {
      fail(`${id} has no map_attributes in ${PATHS.attributes}.`);
      continue;
    }
    const header = headers.get(name);
    if (!header) {
      fail(`${id} has no "map ${name}" in ${PATHS.maps}.`);
      continue;
    }
    const blocksPath = blockFiles.get(`${name}_Blocks`);
    if (!blocksPath) {
      fail(`${id} has no block file for ${name}_Blocks in ${PATHS.blocks}.`);
      continue;
    }
    const tilesetId = header[1] ?? '';
    if (!tilesetIds.has(tilesetId)) {
      fail(`${id} uses the tileset ${tilesetId}, which could not be loaded.`);
    }

    const fixedTime = FIXED_TIMES[header[6] ?? ''];
    const map: GameMap = {
      id,
      name,
      width,
      height,
      tilesetId,
      environment: header[2] ?? '',
      landmark: header[3] ?? '',
      music: header[4] ?? '',
      borderBlock: attribute[2] ?? '',
      blocksPath,
      warps: undefined, // Read below.
      connections: connections.get(id),
      events: undefined,
      script: undefined,
      ...(fixedTime && { fixedTime }),
    };
    group.maps.push(map);
    checks.push({ map, statement });
  }

  await Promise.all(
    checks.map(async ({ map, statement }) => {
      const size = (await files.read(map.blocksPath))?.length;
      const expected = map.width * map.height;
      if (size === undefined) {
        diagnostics.error(
          path,
          `${map.id} needs ${map.blocksPath}, which is missing.`,
          statement,
        );
      } else if (size < expected) {
        diagnostics.error(
          path,
          `${map.id} is ${map.width}×${map.height} blocks, so ${map.blocksPath} needs ${expected} bytes but has ${size}.`,
          statement,
        );
      } else if (size > expected) {
        diagnostics.add(
          'warning',
          path,
          `${map.id} is ${map.width}×${map.height} blocks, so it uses only ${expected} of the ${size} bytes in ${map.blocksPath}.`,
          statement,
        );
      }
    }),
  );
  const outdoorSprites = await readOptional(files, 'data/maps/outdoor_sprites.asm');
  return Promise.all(
    groups.map(async ({ id, maps }, index) => ({
      id,
      ...outdoorSpritesOf(outdoorSprites, index + 1),
      maps: await Promise.all(maps.map((map) => withScript(files, map))),
    })),
  );
}

async function loadTilesets(
  files: ProjectFiles,
  sources: Sources,
  diagnostics: Diagnostics,
): Promise<Tileset[]> {
  const path = PATHS.tilesetConstants;
  const entries = findMacro(sources, 'tilesets', 'tileset', 1, diagnostics);
  const included = findIncludedFiles(sources.tilesetFiles);
  const paletteMapList = await readOptional(files, 'gfx/tileset_palette_maps.asm');
  const paletteMaps = paletteMapList
    ? findIncludedFiles(paletteMapList)
    : new Map<string, string>();

  const tilesets = await Promise.all(
    Array.from(
      readConstants(sources.tilesetConstants, 'TILESET_'),
      async ([id, index]) => {
        const name = entries[index]?.args[0];
        if (!name) {
          diagnostics.error(path, `${id} has no entry in ${PATHS.tilesets}.`);
          return undefined;
        }
        // The build generates .2bpp and .lz files from the PNG.
        const imagePath = included
          .get(`${name}GFX`)
          ?.replace(/(\.2bpp)?(\.lz)?$/, '.png');
        const metatilesPath = included.get(`${name}Meta`);
        const collisionPath = included.get(`${name}Coll`);
        if (!imagePath || !metatilesPath || !collisionPath) {
          diagnostics.error(
            path,
            `${id} needs ${name}GFX, ${name}Meta and ${name}Coll in ${PATHS.tilesetFiles}.`,
          );
          return undefined;
        }
        const [image, metatiles, collision] = await Promise.all(
          [imagePath, metatilesPath, collisionPath].map((file) => files.read(file)),
        );
        if (!image)
          diagnostics.error(path, `${id} needs ${imagePath}, which is missing.`);
        if (!collision) {
          diagnostics.error(path, `${id} needs ${collisionPath}, which is missing.`);
        }
        if (!metatiles) {
          diagnostics.error(path, `${id} needs ${metatilesPath}, which is missing.`);
        } else if (metatiles.length % METATILE_BYTES !== 0) {
          diagnostics.error(
            path,
            `The size of ${metatilesPath} must be a multiple of ${METATILE_BYTES} bytes, but it is ${metatiles.length}.`,
          );
        }
        return {
          id,
          name,
          metatileCount: Math.floor((metatiles?.length ?? 0) / METATILE_BYTES),
          imagePath,
          metatilesPath,
          collisionPath,
          paletteMapPath: paletteMaps.get(`${name}PalMap`),
        };
      },
    ),
  );
  return tilesets.filter((tileset) => tileset !== undefined);
}

/** Reads the size of `wOverworldMapBlocks`, which some projects change. */
async function loadBlockBufferSize(files: ProjectFiles): Promise<number> {
  const bytes = await files.read('ram/wram.asm');
  if (!bytes) return DEFAULT_BLOCK_BUFFER;
  // Not AsmDocument, since this file need not be restored.
  const match = /^wOverworldMapBlocks::?\s+ds\s+(\S+)/m.exec(
    new TextDecoder().decode(bytes),
  );
  return parseNumber(match?.[1] ?? '') ?? DEFAULT_BLOCK_BUFFER;
}

/**
 * Reads a project's maps and tilesets. Problems within them are reported as
 * diagnostics, so that one bad map does not prevent opening the rest.
 *
 * @throws ProjectFormatError if the folder cannot be read as a project at all.
 */
export async function loadProject(name: string, files: ProjectFiles): Promise<Project> {
  const sources = await readSources(files);
  const diagnostics = new Diagnostics();
  const tilesets = await loadTilesets(files, sources, diagnostics);
  const mapGroups = await loadMaps(
    files,
    sources,
    new Set(tilesets.map(({ id }) => id)),
    diagnostics,
  );
  if (mapGroups.every(({ maps }) => maps.length === 0)) {
    const first = diagnostics.list.find(({ severity }) => severity === 'error');
    throw new ProjectFormatError(
      `No maps could be read from ${PATHS.mapConstants}. ${first?.message ?? 'It contains no map_const entries.'}`,
    );
  }

  // Files are checked in parallel, so restore a stable order.
  const list = diagnostics.list.toSorted(
    (a, b) =>
      a.severity.localeCompare(b.severity) ||
      a.path.localeCompare(b.path) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.message.localeCompare(b.message),
  );
  return {
    name,
    maxCharacters: await loadMaxCharacters(files),
    blockBufferSize: await loadBlockBufferSize(files),
    maxOutdoorSprites: await loadMaxOutdoorSprites(files),
    mapGroups,
    sprites: await loadSprites(files),
    ...(await loadSpecies(files)),
    variants: await loadVariants(files),
    library: await loadLibrary(files),
    trainers: await loadTrainers(files),
    glyphs: await loadGlyphs(files),
    tilesets,
    diagnostics: list,
  };
}
