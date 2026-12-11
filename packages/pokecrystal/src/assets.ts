import type { Project } from '@crystal-map-studio/core';

import { AsmDocument } from './asm';
import {
  findIncludedFiles,
  includedPath,
  readConstants,
  statementsAfter,
} from './asmData';
import type { ProjectFiles } from './files';
import { followSpecialPalettes } from './palettes';
import { pngPath } from './pictureSpace';
import { readSpriteEntries, readTable } from './sprites';

export const ASSET_CATEGORIES = [
  'tilesets',
  'roofs',
  'characters',
  'icons',
  'trainers',
  'pokemon',
  'animations',
  'palettes',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** An image, or file of palettes, of a project. */
export interface Asset {
  readonly path: string;
  readonly category: AssetCategory;
  readonly name: string;
  /** See `ImageColors` in packages/assets. */
  readonly colors: 'gray' | 'color' | 'palette';
  /** Images with the same one share a palette when the project is built. */
  readonly paletteGroup?: string;
  /** The file with its colors, or for Pokémon their shiny colors. */
  readonly palettePath?: string;
  /** The files of a Pokémon's animations, which its front picture shows. */
  readonly animationPaths?: { readonly entrance: string; readonly idle: string };
  /** The palette that a character has unless told otherwise, e.g. `PAL_OW_RED`. */
  readonly palette?: string;
  /** In the project's library, apart from the game. */
  readonly isLibrary?: boolean;
  /** What the project calls the things that use it, e.g. `SPRITE_LASS`. */
  readonly users: readonly string[];
  /** The maps that show it, by id. */
  readonly mapIds: readonly string[];
}

const PALETTES = {
  characters: 'gfx/overworld/npc_sprites.pal',
  roofs: 'gfx/tilesets/roofs.pal',
  tilesets: 'gfx/tilesets/bg_tiles.pal',
} as const;

const baseName = (path: string) => path.replace(/^.*\//, '').replace(/\.png$/, '');

/** Finds the images and palettes of a project, as far as its source can be read. */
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
    special,
    tileAnimations,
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
      'engine/tilesets/tileset_palettes.asm',
      'engine/tilesets/tileset_anims.asm',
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
    !trainerConstants ||
    !special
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

  const specialFiles = findIncludedFiles(special);
  const specialPath = (tilesetId: string): string | undefined => {
    const map = maps.find((candidate) => candidate.tilesetId === tilesetId);
    const copies = map && followSpecialPalettes(special, tilesetId, map.environment);
    return specialFiles.get(copies?.[0]?.label ?? '');
  };
  const palettes = [
    [PALETTES.tilesets, 'map colors'],
    [PALETTES.roofs, 'roof colors'],
    [PALETTES.characters, 'character colors'],
    ...Array.from(specialFiles.values(), (path) => [path, undefined] as const),
  ] as const;
  for (const [path, name] of palettes) {
    if (!(await files.read(path))) continue;
    add({
      path,
      category: 'palettes',
      colors: 'palette',
      name: name ?? path.replace(/^.*\/|\.pal$/g, '').replaceAll('_', ' '),
    });
  }

  for (const { id, imagePath } of project.tilesets) {
    add(
      {
        path: imagePath,
        category: 'tilesets',
        colors: 'gray',
        palettePath: specialPath(id) ?? PALETTES.tilesets,
      },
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
        {
          path: pngPath(path),
          category: 'roofs',
          colors: 'gray',
          palettePath: PALETTES.roofs,
        },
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
    const palette = entries.find(({ graphics }) => graphics === label)?.palette;
    const names = spriteNumbers
      .filter(([, number]) => entries[number - 1]?.graphics === label)
      .map(([name]) => name);
    add(
      {
        path: pngPath(path),
        category: 'characters',
        colors: 'gray',
        palettePath: PALETTES.characters,
        ...(palette !== undefined && { palette }),
      },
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
      {
        path: pngPath(path),
        category: 'icons',
        colors: 'gray',
        palettePath: PALETTES.characters,
        // As in _GetSpritePalette.
        palette: 'PAL_OW_RED',
      },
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
      const paletteGroup = pokemon.startsWith('unown_') ? 'unown' : pokemon;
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
          paletteGroup,
          palettePath: `gfx/pokemon/${paletteGroup}/shiny.pal`,
          ...(side === 'front' && {
            animationPaths: {
              entrance: `gfx/pokemon/${pokemon}/anim.asm`,
              idle: `gfx/pokemon/${pokemon}/anim_idle.asm`,
            },
          }),
        },
        users,
      );
    }
  }
  // Parts of tilesets that move, such as water, each frame an image of its own.
  for (const statement of tileAnimations?.statements ?? []) {
    const built = includedPath(statement);
    const match = built && /^gfx\/tilesets\/([\w-]+)\/([\w-]+)\.2bpp$/.exec(built);
    const [, group = '', frame = ''] = match ?? [];
    if (!match || group === 'roofs') continue;
    add(
      {
        path: pngPath(built),
        category: 'animations',
        colors: 'gray',
        name: `${group} ${frame}`,
      },
      [group],
    );
  }
  return [...assets.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}
