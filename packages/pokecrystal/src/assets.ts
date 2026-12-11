import type { Project } from '@crystal-map-studio/core';

import { AsmDocument } from './asm';
import {
  findIncludedFiles,
  includedPath,
  readConstants,
  statementsAfter,
} from './asmData';
import type { ProjectFiles } from './files';
import { readSpriteEntries, readTable } from './sprites';

export const ASSET_CATEGORIES = [
  'tilesets',
  'roofs',
  'characters',
  'icons',
  'trainers',
  'pokemon',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** An image of a project. */
export interface Asset {
  readonly path: string;
  readonly category: AssetCategory;
  readonly name: string;
  /** See `ImageColors` in packages/assets. */
  readonly colors: 'gray' | 'color';
  /** Images with the same one share a palette when the project is built. */
  readonly paletteGroup?: string;
  /** What the project calls the things that use it, e.g. `SPRITE_LASS`. */
  readonly users: readonly string[];
  /** The maps that show it, by id. */
  readonly mapIds: readonly string[];
}

/** The PNG that a built file is made from. */
const pngPath = (path: string) =>
  path.replace(/\.lz$/, '').replace(/(\.animated)?\.2bpp$/, '.png');

const baseName = (path: string) => path.replace(/^.*\//, '').replace(/\.png$/, '');

/** Finds the images of a project, as far as its source can be read. */
export async function loadAssets(
  files: ProjectFiles,
  project: Project,
): Promise<Asset[]> {
  const read = async (path: string): Promise<AsmDocument> => {
    const bytes = await files.read(path);
    try {
      if (bytes) return AsmDocument.fromBytes(bytes);
    } catch {
      // Not text.
    }
    return AsmDocument.fromBytes(new Uint8Array());
  };
  const [
    spriteFiles,
    spriteConstants,
    sprites,
    monSprites,
    iconFiles,
    iconPointers,
    iconConstants,
    monIcons,
    pokemonConstants,
    roofs,
    pics,
    picPointers,
    trainerPointers,
    trainerConstants,
  ] = await Promise.all(
    [
      'gfx/sprites.asm',
      'constants/sprite_constants.asm',
      'data/sprites/sprites.asm',
      'data/sprites/sprite_mons.asm',
      'gfx/icons.asm',
      'data/icon_pointers.asm',
      'constants/icon_constants.asm',
      'data/pokemon/menu_icons.asm',
      'constants/pokemon_constants.asm',
      'data/maps/roofs.asm',
      'gfx/pics.asm',
      'data/pokemon/pic_pointers.asm',
      'data/trainers/pic_pointers.asm',
      'constants/trainer_constants.asm',
    ].map(read),
  );
  if (
    !spriteFiles ||
    !spriteConstants ||
    !sprites ||
    !monSprites ||
    !iconFiles ||
    !iconPointers ||
    !iconConstants ||
    !monIcons ||
    !pokemonConstants ||
    !roofs ||
    !pics ||
    !picPointers ||
    !trainerPointers ||
    !trainerConstants
  ) {
    return [];
  }

  const maps = project.mapGroups.flatMap((group) => group.maps);
  const assets = new Map<string, Asset>();
  const add = (
    asset: Omit<Asset, 'name' | 'users' | 'mapIds'> & { readonly name?: string },
    users: readonly string[] = [],
    mapIds: readonly string[] = [],
  ) => {
    const known = assets.get(asset.path);
    assets.set(asset.path, {
      ...asset,
      name: asset.name ?? baseName(asset.path),
      users: [...new Set([...(known?.users ?? []), ...users])],
      mapIds: [...new Set([...(known?.mapIds ?? []), ...mapIds])],
    });
  };

  for (const { id, imagePath } of project.tilesets) {
    add(
      { path: imagePath, category: 'tilesets', colors: 'gray' },
      [id],
      maps.filter(({ tilesetId }) => tilesetId === id).map((map) => map.id),
    );
  }

  const roofNames = readTable(roofs, 'MapGroupRoofs', 'db');
  const roofNumbers = readConstants(roofs, 'ROOF_');
  statementsAfter(roofs, 'Roofs')
    .flatMap((statement) => includedPath(statement) ?? [])
    .forEach((path, number) => {
      const names = [...roofNumbers].filter(([, value]) => value === number);
      const groups = project.mapGroups.filter((_, index) =>
        names.some(([name]) => name === roofNames[index + 1]),
      );
      add(
        { path: pngPath(path), category: 'roofs', colors: 'gray' },
        groups.map(({ id }) => id),
      );
    });

  const spriteNumbers = [...readConstants(spriteConstants, 'SPRITE_')];
  const showing = (sprite: string) =>
    maps
      .filter(({ events }) => events?.characters.some((one) => one.sprite === sprite))
      .map(({ id }) => id);
  const entries = readSpriteEntries(sprites);
  for (const [label, path] of findIncludedFiles(spriteFiles)) {
    const names = spriteNumbers
      .filter(([, number]) => entries[number - 1]?.graphics === label)
      .map(([name]) => name);
    add(
      { path: pngPath(path), category: 'characters', colors: 'gray' },
      names,
      names.flatMap(showing),
    );
  }

  const species = [...readConstants(pokemonConstants, '')];
  const speciesIcons = readTable(monIcons, 'MonMenuIcons', 'db');
  const iconNumbers = [...readConstants(iconConstants, 'ICON_')];
  const iconLabels = readTable(iconPointers, 'IconPointers', 'dw');
  const monNames = readTable(monSprites, 'SpriteMons', 'db');
  for (const [label, path] of findIncludedFiles(iconFiles)) {
    const icons = iconNumbers
      .filter(([, number]) => iconLabels[number] === label)
      .map(([name]) => name);
    const users = species
      .filter(([, number]) => icons.includes(speciesIcons[number - 1] ?? ''))
      .map(([name]) => name);
    // Pokémon on maps look like their icons. Their sprites are numbered from $80.
    const spriteNames = spriteNumbers
      .filter(([, number]) => users.includes(monNames[number - 0x80] ?? ''))
      .map(([name]) => name);
    add(
      { path: pngPath(path), category: 'icons', colors: 'gray' },
      users,
      spriteNames.flatMap(showing),
    );
  }

  // Which species or trainer classes have which picture, in order of their numbers.
  const pictures = (document: AsmDocument, macro: string) =>
    document.statements
      .filter(({ name }) => name === macro)
      .map(({ args }) => args.map(({ text }) => text));
  const speciesPictures = pictures(picPointers, 'dba_pics');
  const trainerPictures = pictures(trainerPointers, 'dba_pic');
  const classes = trainerConstants.statements
    .filter(({ name }) => name === 'trainerclass')
    .map(({ args }) => args[0]?.text ?? '');
  // One statement can have several labels, and a few have none.
  for (const statement of pics.statements) {
    const built = includedPath(statement);
    if (built === undefined) continue;
    const path = pngPath(built);
    const { labels } = statement;
    const trainer = /^gfx\/trainers\//.test(path);
    const folder = /^gfx\/pokemon\/([^/]+)\/(front|back)\.png$/.exec(path);
    if (trainer) {
      const users = trainerPictures.flatMap(([label], index) =>
        labels.includes(label ?? '') ? (classes[index + 1] ?? []) : [],
      );
      add({ path, category: 'trainers', colors: 'color' }, users);
    } else if (folder) {
      const [, pokemon = '', side = ''] = folder;
      const users = speciesPictures.flatMap((pair, index) =>
        pair.some((label) => labels.includes(label))
          ? species.filter(([, number]) => number === index + 1).map(([name]) => name)
          : [],
      );
      add(
        {
          path,
          category: 'pokemon',
          colors: 'color',
          name: `${pokemon} ${side}`,
          // All the letters of Unown share one palette.
          paletteGroup: pokemon.startsWith('unown_') ? 'unown' : pokemon,
        },
        users,
      );
    }
  }
  return [...assets.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}
