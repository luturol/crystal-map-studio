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

/** A project's files, with the images of new characters. */
export function withNewImages(
  files: ProjectFiles,
  newCharacters: Edits['newCharacters'],
): ProjectFiles {
  if (newCharacters.length === 0) return files;
  const images = new Map(
    newCharacters.map(({ sprite, image }) => [sprite.imagePath, image] as const),
  );
  return {
    read: (path) => {
      const image = images.get(path);
      return image ? Promise.resolve(image) : files.read(path);
    },
  };
}
