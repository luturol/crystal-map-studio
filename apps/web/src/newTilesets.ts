import type { Tileset } from '@crystal-map-studio/core';
import {
  copyTileset,
  type NewTileset,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';

import type { Edits } from './mapEdits';
import { copyTilesetEdits } from './tilesetEdits';

/** Prepares an edit that adds a copy of a tileset, as it is now. */
export async function prepareTileset(
  files: ProjectFiles,
  base: Tileset,
  name: string,
): Promise<{ added: NewTileset; apply: (edits: Edits) => Edits }> {
  const added = await copyTileset(files, base, name);
  const { tileset } = added;
  const apply = (edits: Edits): Edits => {
    const image = edits.images.get(base.imagePath);
    return {
      ...edits,
      newTilesets: [...edits.newTilesets, added],
      tilesets: copyTilesetEdits(edits.tilesets, base, tileset),
      images: image ? new Map(edits.images).set(tileset.imagePath, image) : edits.images,
    };
  };
  return { added, apply };
}

/** A project's files, with those of new tilesets. */
export function withTilesetFiles(
  files: ProjectFiles,
  newTilesets: Edits['newTilesets'],
  newLibraryItems: Edits['newLibraryItems'] = [],
): ProjectFiles {
  if (newTilesets.length + newLibraryItems.length === 0) return files;
  const contents = new Map(
    [...newTilesets, ...newLibraryItems].flatMap((one) => [...one.files]),
  );
  return {
    read: (path) => {
      const bytes = contents.get(path);
      return bytes ? Promise.resolve(bytes) : files.read(path);
    },
  };
}
