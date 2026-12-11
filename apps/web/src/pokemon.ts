import type { Asset } from '@crystal-map-studio/pokecrystal';

import type { Edits } from './mapEdits';

/** The pictures of a Pokémon, or of one letter of Unown. */
export interface Pokemon {
  /** E.g. `mr__mime`. */
  readonly folder: string;
  readonly name: string;
  /** Absent for what is not a species, such as an egg. */
  readonly species: string | undefined;
  readonly front: Asset | undefined;
  readonly back: Asset | undefined;
}

const nameOf = (folder: string) =>
  folder
    .split('_')
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/** Every Pokémon there are pictures of. */
export function listPokemon(assets: readonly Asset[]): Pokemon[] {
  const found = new Map<string, Pokemon>();
  for (const asset of assets) {
    const match = /^gfx\/pokemon\/([^/]+)\/(front|back)\.png$/.exec(asset.path);
    const [, folder, side] = match ?? [];
    if (folder === undefined) continue;
    const known = found.get(folder);
    found.set(folder, {
      folder,
      name: nameOf(folder),
      species: known?.species ?? (folder.startsWith('unown_') ? 'UNOWN' : asset.users[0]),
      front: side === 'front' ? asset : known?.front,
      back: side === 'back' ? asset : known?.back,
    });
  }
  return [...found.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}

/** Whether anything of a Pokémon was edited. */
export const isPokemonEdited = ({ species, front, back }: Pokemon, edits: Edits) =>
  [front, back].some((asset) => asset && edits.images.has(asset.path)) ||
  Object.values(front?.animationPaths ?? {}).some((path) => edits.animations.has(path)) ||
  edits.palettes.has(front?.palettePath ?? '') ||
  edits.speciesIcons.has(species ?? '');
