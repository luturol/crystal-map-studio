import type { Project } from '@crystal-map-studio/core';
import type { Asset } from '@crystal-map-studio/pokecrystal';

import type { Change } from './ChangesDialog';
import { readable } from './format';
import { allMaps, findUnsaved, usedPictures, type Edits, type Place } from './mapEdits';
import { isPokemonEdited, listPokemon } from './pokemon';

/**
 * Lists everything that was edited, where to see it.
 *
 * @param source The project as the files have it.
 * @param project The same, with the edits.
 * @param assets With those that are new.
 */
export function listChanges(
  source: Project,
  project: Project,
  edits: Edits,
  assets: readonly Asset[],
): Change[] {
  const changes: Change[] = [];
  const add = (kind: Place['kind'], id: string, label: string) => {
    changes.push({ label, place: { kind, id } });
  };
  const { files, maps } = findUnsaved(source, edits);
  // Images and palettes that belong to something that is listed already.
  const listed = new Set<string>();

  for (const { id, name } of allMaps(project)) {
    const isNew = edits.newMaps.some(({ map }) => map.id === id);
    if (maps.has(id)) add('map', id, `${isNew ? 'New map' : 'Map'} ${name}`);
  }
  for (const tileset of project.tilesets) {
    const { id, name, imagePath, metatilesPath, collisionPath, paletteMapPath } = tileset;
    const isNew = tileset.basedOn !== undefined;
    const isEdited = [imagePath, metatilesPath, collisionPath, paletteMapPath].some(
      (path) => path !== undefined && files.has(path),
    );
    listed.add(imagePath);
    if (isNew || isEdited)
      add('tileset', id, `${isNew ? 'New tileset' : 'Tileset'} ${name}`);
  }
  for (const { id, imagePath } of project.sprites) {
    const isNew = edits.newCharacters.some(({ sprite }) => sprite.id === id);
    const isDrawn = imagePath !== undefined && edits.images.has(imagePath);
    if (!isNew && !isDrawn && !edits.characterPalettes.has(id)) continue;
    if (imagePath !== undefined) listed.add(imagePath);
    const name = readable(id.replace(/^SPRITE_/, ''));
    add('character', id, `${isNew ? 'New character' : 'Character'} ${name}`);
  }
  for (const { id, outdoorLabel } of project.mapGroups) {
    if (edits.outdoorSprites.has(outdoorLabel ?? '')) {
      add('character', id, `Characters outdoors in ${readable(id)}`);
    }
  }
  for (const { id, imagePath } of project.trainers) {
    const isDrawn = imagePath !== undefined && edits.images.has(imagePath);
    if (!isDrawn && !edits.trainerNames.has(id) && !edits.trainerPictures.has(id))
      continue;
    if (imagePath !== undefined) listed.add(imagePath);
    add('trainer', id, `Trainer ${readable(id)}`);
  }
  for (const one of listPokemon(assets)) {
    const looks = [...edits.newVariants, ...edits.removedVariants];
    const isEdited =
      isPokemonEdited(one, edits) || looks.some(({ folder }) => folder === one.folder);
    if (!isEdited) continue;
    for (const asset of [one.front, one.back]) if (asset) listed.add(asset.path);
    if (one.front?.palettePath !== undefined) listed.add(one.front.palettePath);
    add('pokemon', one.folder, `Pokémon ${one.name}`);
  }
  for (const { id, name } of project.library ?? []) {
    const image = `library/${id}/image.png`;
    listed.add(image);
    const isNew = edits.newLibraryItems.some(({ item }) => item.id === id);
    const animations = [`library/${id}/anim.asm`, `library/${id}/anim_idle.asm`];
    const isEdited =
      edits.libraryNames.has(id) ||
      edits.images.has(image) ||
      animations.some((path) => edits.animations.has(path));
    if (isNew || isEdited) {
      add('library', id, `${isNew ? 'New picture' : 'Picture'} ${name} in the library`);
    }
  }
  const unused = new Set(edits.newPictures.map(({ imagePath }) => imagePath));
  for (const { imagePath } of usedPictures(edits)) unused.delete(imagePath);
  for (const path of [...edits.images.keys(), ...edits.palettes.keys()]) {
    if (listed.has(path) || unused.has(path)) continue;
    const asset = assets.find((one) => one.path === path);
    const kind = edits.palettes.has(path) ? 'Colors' : 'Image';
    add('asset', path, `${kind} ${asset?.name ?? path}`);
  }
  return changes;
}
