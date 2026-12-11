import { FIRST_POKEMON_SPRITE, type Project, type Size } from '@crystal-map-studio/core';

/** The game keeps this many blocks of the surroundings on every side of a map. */
const PADDING = 3;
/**
 * `object_event` stores a position plus 4 in one byte, and a block has two positions, so
 * a character on the last one of a wider map could not be placed.
 */
const MAX_LENGTH = 126;

/** Why a map cannot have this size, for the user, or `undefined` if it can. */
export function mapSizeProblem(
  { width, height }: Size,
  { blockBufferSize }: Pick<Project, 'blockBufferSize'>,
): string | undefined {
  if (![width, height].every((length) => Number.isInteger(length) && length >= 1)) {
    return 'The width and height must be whole numbers above zero.';
  }
  if (width > MAX_LENGTH || height > MAX_LENGTH) {
    return `The width and height can be at most ${MAX_LENGTH} blocks.`;
  }
  if ((width + PADDING * 2) * (height + PADDING * 2) > blockBufferSize) {
    return `${width} × ${height} blocks is too large for the game's memory. (Width + 6) × (height + 6) can be at most ${blockBufferSize}.`;
  }
  return undefined;
}

/** `Route30BerryHouse` becomes `ROUTE_30_BERRY_HOUSE`. */
export const constantFromName = (name: string): string =>
  name
    .replace(/([a-z])([A-Z\d])/g, '$1_$2')
    .replace(/([A-Z\d])([A-Z][a-z])/g, '$1_$2')
    .toUpperCase();

/** Why a new map cannot have this name, for the user, or `undefined` if it can. */
export function mapNameProblem(
  name: string,
  { mapGroups }: Pick<Project, 'mapGroups'>,
): string | undefined {
  if (!/^[A-Z][A-Za-z\d]*$/.test(name)) {
    return 'The name must start with a capital letter and contain only letters and digits, such as PineGrove.';
  }
  const id = constantFromName(name);
  const clash = mapGroups
    .flatMap(({ maps }) => maps)
    // Some file systems do not tell capitals from small letters.
    .find((map) => map.id === id || map.name.toLowerCase() === name.toLowerCase());
  return clash && `The project already has ${clash.name} (${clash.id}).`;
}

/** `PineKeeper` and `pine keeper` become `SPRITE_PINE_KEEPER`. */
export const spriteFromName = (name: string): string =>
  `SPRITE_${constantFromName(name.trim()).replace(/ +/g, '_')}`;

/** Names that pokecrystal's source has for other things. */
const RESERVED_SPRITES = /^SPRITE_(NONE|POKEMON|VARS|ANIM_.*|GFX_.*)$/;

/** Why a new character cannot have this name, or `undefined` if it can. */
export function spriteNameProblem(
  name: string,
  { sprites }: Pick<Project, 'sprites'>,
  taken: readonly string[],
): string | undefined {
  if (!/^[A-Za-z][A-Za-z\d ]*$/.test(name.trim())) {
    return 'The name must start with a letter and contain only letters, digits and spaces, such as Pine Keeper.';
  }
  const id = spriteFromName(name);
  if (RESERVED_SPRITES.test(id) || taken.includes(id)) {
    return `The project already has ${id}.`;
  }
  if (nextSpriteNumber(sprites) >= FIRST_POKEMON_SPRITE) {
    return 'The game has no room for more characters.';
  }
  return undefined;
}

export const nextSpriteNumber = (sprites: Project['sprites']): number =>
  Math.max(0, ...sprites.map(({ number }) => number)) + 1;
