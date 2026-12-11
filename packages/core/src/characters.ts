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

/**
 * Finds a place for a sprite in a group's list: after its end, or that of one that no map
 * shows. `undefined` if there is none, or it is there already.
 */
export function findOutdoorPlace(
  { mapGroups, sprites, maxOutdoorSprites }: Project,
  groupId: string,
  sprite: string,
): number | undefined {
  const group = mapGroups.find(({ id }) => id === groupId);
  const list = group?.outdoorSprites;
  if (!group || !list || list.includes(sprite)) return undefined;
  const shown = new Set(
    group.maps
      .filter(({ environment }) => /^(TOWN|ROUTE)$/.test(environment))
      .flatMap(({ events }) => events?.characters.map((one) => one.sprite) ?? []),
  );
  const kindOf = (id: string) => sprites.find((one) => one.id === id)?.kind ?? 'walking';
  const places = list.flatMap((id, place) => (shown.has(id) ? [] : [place]));
  if (list.length < maxOutdoorSprites) places.push(list.length);
  const before = arrangeSprites(list, sprites);
  const scored = places.flatMap((place) => {
    const changed = list.toSpliced(place, 1, sprite);
    const { stepping, missing } = arrangeSprites(changed, sprites);
    if (missing.size > before.missing.size) return [];
    // Those that are shown should go on stepping.
    const lost = [...before.stepping].filter((id) => shown.has(id) && !stepping.has(id));
    const score =
      (stepping.has(sprite) ? 4 : 0) -
      lost.length * 8 +
      (kindOf(list[place] ?? '') === kindOf(sprite) ? 1 : 0);
    return [{ place, score }];
  });
  return scored.toSorted((a, b) => b.score - a.score)[0]?.place;
}
