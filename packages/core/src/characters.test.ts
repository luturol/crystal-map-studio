// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  arrangeSprites,
  findOutdoorPlace,
  type CharacterKind,
  type CharacterSprite,
} from './characters';

const make = (kind: CharacterKind, count: number): CharacterSprite[] =>
  Array.from({ length: count }, (_, number) => ({
    id: `${kind}${number}`,
    number,
    graphics: '',
    imagePath: undefined,
    tiles: '12',
    kind,
    palette: '',
  }));
const arrange = (...sprites: CharacterSprite[]) =>
  arrangeSprites(
    sprites.map(({ id }) => id),
    sprites,
  );

describe('arrangeSprites', () => {
  it('lets nine step beside the player, wherever they are in the list', () => {
    const { stepping, missing } = arrange(
      ...make('still', 6),
      ...make('standing', 8),
      ...make('walking', 9),
    );
    // As in pokecrystal's own lists.
    expect(stepping.size).toBe(9);
    expect(missing.size).toBe(0);
  });

  it('loads those after the ninth without steps', () => {
    const { stepping, missing } = arrange(...make('walking', 11));
    expect([...stepping]).not.toContain('walking9');
    expect(missing.size).toBe(0);
  });

  it('has room for ten in the second table', () => {
    expect([...arrange(...make('walking', 19)).missing]).toEqual([]);
    expect([...arrange(...make('walking', 20)).missing]).toEqual(['walking19']);
  });

  it('counts each once, and takes the unknown to walk', () => {
    const list = Array<string>(30).fill('SPRITE_PIKACHU');
    const { stepping, missing } = arrangeSprites([...list, 'SPRITE_NONE'], []);
    expect([...stepping]).toEqual(['SPRITE_PIKACHU']);
    expect(missing.size).toBe(0);
  });
});

describe('findOutdoorPlace', () => {
  const sprites = [...make('walking', 12), ...make('still', 3)];
  const find = (list: string[], shown: string[], max = list.length) => {
    const characters = shown.map((sprite) => ({ sprite }));
    const maps = [{ environment: 'TOWN', events: { characters } }];
    const mapGroups = [{ id: 'G', outdoorSprites: list, maps }];
    const project = { sprites, mapGroups, maxOutdoorSprites: max };
    return findOutdoorPlace(
      project as unknown as Parameters<typeof findOutdoorPlace>[0],
      'G',
      'walking11',
    );
  };

  it('takes the place of one that no map shows, of the same kind if possible', () => {
    expect(find(['walking0', 'still0', 'walking1'], ['walking0'])).toBe(2);
    expect(find(['walking0', 'still0'], ['walking0'])).toBe(1);
  });

  it('uses the end of a list that is not full', () => {
    expect(find(['walking0'], ['walking0'], 2)).toBe(1);
  });

  it('finds none if all are shown, or it is there', () => {
    expect(find(['walking0'], ['walking0'])).toBeUndefined();
    expect(find(['walking11', 'still0'], [])).toBeUndefined();
  });

  it('does not leave others without room', () => {
    const full = Array.from({ length: 19 }, (_, index) => `other${index}`);
    expect(find([...full, 'still0'], full)).toBeUndefined();
  });
});
