// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { loadVariants, lookFiles, readLook, writeVariants, type Look } from './variants';

const VARIANT = { folder: 'cat', id: 'blue', name: 'Blue cat' };
const from = (entries: Iterable<readonly [string, Uint8Array]>) => {
  const contents = new Map(entries);
  return { read: (path: string) => Promise.resolve(contents.get(path)) };
};
const list = (text: string) =>
  loadVariants(from([['variants/pokemon.json', new TextEncoder().encode(text)]]));

describe('loadVariants', () => {
  it('reads what was written', async () => {
    const files = from([['variants/pokemon.json', writeVariants([VARIANT])]]);
    expect(await loadVariants(files)).toEqual([VARIANT]);
  });

  it('finds none if there is no list', async () => {
    expect(await loadVariants(from([]))).toEqual([]);
  });

  it.each([
    ['not JSON', '{'],
    ['nothing', 'null'],
    ['a later version', '{"version":2,"variants":[]}'],
    ['something else', '{"version":1,"variants":[{"folder":"cat"}]}'],
    [
      'a path outside its folder',
      '{"version":1,"variants":[{"folder":"../..","id":"x","name":"x"}]}',
    ],
  ])('gives up on %s', async (_, text) => {
    expect(await list(text)).toBeUndefined();
  });
});

describe('looks', () => {
  const look: Look = {
    front: new Uint8Array([1]),
    back: new Uint8Array([2]),
    shiny: [
      [255, 0, 16],
      [0, 8, 0],
    ],
    entrance: [
      { type: 'setRepeat', count: 2 },
      { type: 'frame', frame: 1, duration: 9 },
      { type: 'goBack', to: 1 },
    ],
    idle: [],
  };

  it('are read as they were written', async () => {
    expect(await readLook(from(lookFiles(VARIANT, look)), VARIANT)).toEqual(look);
  });

  it('may have only a front', async () => {
    const simple = { front: look.front };
    const written = lookFiles(VARIANT, simple);
    expect(written.map(([path]) => path)).toEqual([
      'variants/pokemon/cat/blue/front.png',
    ]);
    expect(await readLook(from(written), VARIANT)).toEqual(simple);
  });

  it('are nothing without one', async () => {
    const written = lookFiles(VARIANT, look).slice(1);
    expect(await readLook(from(written), VARIANT)).toBeUndefined();
  });
});
