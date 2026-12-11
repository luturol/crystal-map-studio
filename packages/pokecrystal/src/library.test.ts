// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { libraryAsset, libraryPaths, loadLibrary, writeLibrary } from './library';

const ITEM = {
  id: 'ember_cub',
  name: 'Ember cub',
  folder: 'Fakemon',
  kind: 'pokemon-front',
} as const;
const from = (text: string) => ({
  read: (path: string) =>
    Promise.resolve(
      path === 'library/library.json' ? new TextEncoder().encode(text) : undefined,
    ),
});

describe('loadLibrary', () => {
  it('reads what was written', async () => {
    const files = { read: () => Promise.resolve(writeLibrary([ITEM])) };
    expect(await loadLibrary(files)).toEqual([ITEM]);
  });

  it('is empty without a list', async () => {
    expect(await loadLibrary({ read: () => Promise.resolve(undefined) })).toEqual([]);
  });

  it.each([
    ['not JSON', '{'],
    ['a later version', '{"version":2,"items":[]}'],
    [
      'another kind',
      '{"version":1,"items":[{"id":"a","name":"a","folder":"","kind":"tile"}]}',
    ],
    [
      'a path',
      '{"version":1,"items":[{"id":"../a","name":"a","folder":"","kind":"icon"}]}',
    ],
  ])('gives up on %s', async (_, text) => {
    expect(await loadLibrary(from(text))).toBeUndefined();
  });
});

describe('libraryAsset', () => {
  it('animates fronts, and colors gray pictures as characters', () => {
    expect(libraryAsset(ITEM, 'npc.pal')).toMatchObject({
      path: 'library/ember_cub/image.png',
      category: 'pokemon',
      colors: 'color',
      animationPaths: libraryPaths(ITEM).animations,
    });
    expect(libraryAsset({ ...ITEM, kind: 'character-walking' }, 'npc.pal')).toMatchObject(
      {
        category: 'characters',
        colors: 'gray',
        palettePath: 'npc.pal',
      },
    );
  });
});
