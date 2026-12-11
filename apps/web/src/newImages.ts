import type { Project, TrainerClass } from '@crystal-map-studio/core';
import type { Asset, ProjectFiles } from '@crystal-map-studio/pokecrystal';

import type { Edits } from './mapEdits';

/** A project's images, with those of new characters and the palettes of the others. */
export function withCharacters(
  assets: readonly Asset[],
  newCharacters: Edits['newCharacters'],
  palettes: Edits['characterPalettes'],
): readonly Asset[] {
  if (newCharacters.length === 0 && palettes.size === 0) return assets;
  const palettePath = assets.find(
    ({ category }) => category === 'characters',
  )?.palettePath;
  const added = newCharacters.map(({ sprite: { id, imagePath, palette } }): Asset => ({
    path: imagePath,
    category: 'characters',
    name: imagePath.replace(/^.*\/|\.png$/g, ''),
    colors: 'gray',
    ...(palettePath !== undefined && { palettePath }),
    palette,
    users: [id],
    mapIds: [],
  }));
  return [...assets, ...added]
    .map((asset) => {
      const palette =
        asset.category === 'characters'
          ? palettes.get(asset.users.find((user) => palettes.has(user)) ?? '')
          : undefined;
      return palette === undefined ? asset : { ...asset, palette };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** Images of trainers, with new ones, and the classes that now have them. */
export function withPictures(
  assets: readonly Asset[],
  newPictures: Edits['newPictures'],
  trainers: readonly TrainerClass[],
): readonly Asset[] {
  const added = newPictures.map(({ imagePath }): Asset => ({
    path: imagePath,
    category: 'trainers',
    name: imagePath.replace(/^.*\/|\.png$/g, ''),
    colors: 'color',
    users: [],
    mapIds: [],
  }));
  return [...assets, ...added]
    .map((asset) =>
      asset.category === 'trainers'
        ? {
            ...asset,
            users: trainers
              .filter(({ imagePath }) => imagePath === asset.path)
              .map(({ id }) => id),
          }
        : asset,
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** Images of tilesets, with new ones. */
export function withTilesets(
  assets: readonly Asset[],
  newTilesets: Edits['newTilesets'],
  project: Project,
): readonly Asset[] {
  if (newTilesets.length === 0) return assets;
  const added = newTilesets.flatMap(({ tileset }): Asset[] => {
    const base = project.tilesets.find(({ id }) => id === tileset.basedOn);
    const asset = assets.find(({ path }) => path === base?.imagePath);
    return asset
      ? [
          {
            ...asset,
            path: tileset.imagePath,
            name: tileset.imagePath.replace(/^.*\/|\.png$/g, ''),
            users: [tileset.id],
            mapIds: project.mapGroups
              .flatMap(({ maps }) => maps)
              .filter(({ tilesetId }) => tilesetId === tileset.id)
              .map(({ id }) => id),
          },
        ]
      : [];
  });
  return [...assets, ...added].toSorted((a, b) => a.name.localeCompare(b.name));
}

/** A project's files, with the images of new characters and trainers. */
export function withNewImages(
  files: ProjectFiles,
  newCharacters: Edits['newCharacters'],
  newPictures: Edits['newPictures'],
): ProjectFiles {
  if (newCharacters.length === 0 && newPictures.length === 0) return files;
  const images = new Map([
    ...newCharacters.map(({ sprite, image }) => [sprite.imagePath, image] as const),
    ...newPictures.map(({ imagePath, image }) => [imagePath, image] as const),
  ]);
  return {
    read: (path) => {
      const image = images.get(path);
      return image ? Promise.resolve(image) : files.read(path);
    },
  };
}
