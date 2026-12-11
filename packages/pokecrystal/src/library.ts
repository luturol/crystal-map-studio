import type { LibraryItem, LibraryKind } from '@crystal-map-studio/core';
import { LIBRARY_KINDS } from '@crystal-map-studio/core';

import type { Asset } from './assets';
import type { ProjectFiles } from './files';

/**
 * Pictures that belong to nothing yet are kept outside `gfx`, so that building does not
 * notice them. The list is in a file, because folders cannot be listed.
 */
export const LIBRARY_PATH = 'library/library.json';

const PLAIN = /^[a-z0-9_]+$/;
const KINDS = Object.keys(LIBRARY_KINDS);

function isItem(value: unknown): value is LibraryItem {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, folder, kind } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    // It becomes part of paths.
    PLAIN.test(id) &&
    typeof name === 'string' &&
    typeof folder === 'string' &&
    typeof kind === 'string' &&
    KINDS.includes(kind)
  );
}

/** Reads the library. `undefined` if its list is not understood. */
export async function loadLibrary(
  files: ProjectFiles,
): Promise<readonly LibraryItem[] | undefined> {
  const bytes = await files.read(LIBRARY_PATH);
  if (!bytes) return [];
  try {
    const { version, items } = JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      unknown
    >;
    if (version !== 1 || !Array.isArray(items) || !items.every(isItem)) return undefined;
    return items.map(({ id, name, folder, kind }) => ({ id, name, folder, kind }));
  } catch {
    return undefined;
  }
}

export const writeLibrary = (items: readonly LibraryItem[]): Uint8Array =>
  new TextEncoder().encode(
    `${JSON.stringify(
      {
        version: 1,
        items: items.map(({ id, name, folder, kind }) => ({ id, name, folder, kind })),
      },
      null,
      2,
    )}\n`,
  );

/** Where an item's files are. Only fronts of Pokémon have animations. */
export const libraryPaths = ({ id, kind }: Pick<LibraryItem, 'id' | 'kind'>) => ({
  image: `library/${id}/image.png`,
  ...(kind === 'pokemon-front' && {
    animations: {
      entrance: `library/${id}/anim.asm`,
      idle: `library/${id}/anim_idle.asm`,
    },
  }),
});

const CATEGORIES: Readonly<Record<LibraryKind, Asset['category']>> = {
  'character-walking': 'characters',
  'character-turning': 'characters',
  'character-still': 'characters',
  'pokemon-front': 'pokemon',
  'pokemon-back': 'pokemon',
  icon: 'icons',
  trainer: 'trainers',
  other: 'trainers',
};

/** An item, as an image to draw on and animate. */
export function libraryAsset(item: LibraryItem, characterPalettes: string): Asset {
  const { image, animations } = libraryPaths(item);
  const { colors } = LIBRARY_KINDS[item.kind];
  return {
    path: image,
    category: CATEGORIES[item.kind],
    name: item.name,
    colors,
    isLibrary: true,
    ...(colors === 'gray' && { palettePath: characterPalettes, palette: 'PAL_OW_RED' }),
    ...(animations && { animationPaths: animations }),
    users: [],
    mapIds: [],
  };
}
