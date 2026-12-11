import type { Project } from './project';

/** How a character can look around: only `walking` ones have pictures of steps. */
export type CharacterKind = 'walking' | 'standing' | 'still';

/** What a character on a map can look like. */
export interface CharacterSprite {
  /** E.g. `SPRITE_LASS`. */
  readonly id: string;
  readonly number: number;
  /** The label of its graphics, e.g. `LassSpriteGFX`. */
  readonly graphics: string;
  /** Absent if it could not be found. */
  readonly imagePath: string | undefined;
  /** How many tiles the game copies at a time. */
  readonly tiles: string;
  readonly kind: CharacterKind;
  /** What it has unless a map says otherwise, e.g. `PAL_OW_RED`. */
  readonly palette: string;
}

/** From here on, sprites are Pokémon. */
export const FIRST_POKEMON_SPRITE = 0x80;

const TABLE_TILES = 0x80;
const ORDER: readonly CharacterKind[] = ['walking', 'standing', 'still'];
const lengthOf = (kind: CharacterKind) => (kind === 'still' ? 4 : 12);

export interface LoadedSprites {
  /** Those whose steps are loaded too. The others glide. */
  readonly stepping: ReadonlySet<string>;
  /** Those there is no room for. */
  readonly missing: ReadonlySet<string>;
}

/**
 * Finds room for the sprites of outdoor maps as the game does: see `ArrangeUsedSprites`
 * and `GetUsedSprite`, in `engine/overworld/overworld.asm`.
 */
export function arrangeSprites(
  list: readonly string[],
  sprites: readonly CharacterSprite[],
): LoadedSprites {
  const kinds = new Map(sprites.map(({ id, kind }) => [id, kind]));
  // Pokémon, and what is only known while playing, count as walking.
  const kindOf = (id: string) => kinds.get(id) ?? 'walking';
  const sorted = [...new Set(list)]
    .filter((id) => id !== 'SPRITE_NONE')
    .toSorted((a, b) => ORDER.indexOf(kindOf(a)) - ORDER.indexOf(kindOf(b)));
  const stepping = new Set<string>();
  const missing = new Set<string>();
  // The player comes first.
  let used = lengthOf('walking');
  let isFirstTable = true;
  for (const id of sorted) {
    const length = lengthOf(kindOf(id));
    if (isFirstTable && used + length > TABLE_TILES) {
      isFirstTable = false;
      used = 0;
    }
    // In the second table, the last tile would wrap around to the beginning.
    if (!isFirstTable && used + length >= TABLE_TILES) {
      missing.add(id);
      used = TABLE_TILES;
      continue;
    }
    used += length;
    if (isFirstTable && kindOf(id) === 'walking') stepping.add(id);
  }
  return { stepping, missing };
}

/** Lists of outdoor sprites that the game has no room for, described for the user. */
export const findOutdoorProblems = ({ mapGroups, sprites }: Project): string[] =>
  mapGroups.flatMap(({ id, outdoorSprites }) => {
    if (!outdoorSprites) return [];
    const { missing } = arrangeSprites(outdoorSprites, sprites);
    if (missing.size === 0) return [];
    return [
      `${id}: there is no room to load ${[...missing].join(', ')} outdoors. Replace some characters that walk or turn with ones that stay still.`,
    ];
  });
