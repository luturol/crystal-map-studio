// @vitest-environment node
import { loadAssets, loadProject } from '@crystal-map-studio/pokecrystal';
import { describe, expect, it } from 'vitest';

import { diskFiles, FIXTURE } from './projectFiles';

async function load(replaced?: Parameters<typeof diskFiles>[1]) {
  const files = diskFiles(FIXTURE, replaced);
  return loadAssets(files, await loadProject('fixture', files));
}

describe('loadAssets', () => {
  it('finds every kind of image', async () => {
    const assets = await load();
    expect(
      assets.map(({ category, name, path, colors }) => [category, name, path, colors]),
    ).toEqual([
      ['characters', 'ball', 'gfx/sprites/ball.png', 'gray'],
      ['pokemon', 'cat back', 'gfx/pokemon/cat/back.png', 'color'],
      ['pokemon', 'cat front', 'gfx/pokemon/cat/front.png', 'color'],
      ['characters', 'girl', 'gfx/sprites/girl.png', 'gray'],
      ['tilesets', 'grass', 'gfx/tilesets/grass.png', 'gray'],
      ['trainers', 'hiker', 'gfx/trainers/hiker.png', 'color'],
      ['icons', 'mouse', 'gfx/icons/mouse.png', 'gray'],
      ['roofs', 'red', 'gfx/tilesets/roofs/red.png', 'gray'],
      ['tilesets', 'room', 'gfx/tilesets/room.png', 'gray'],
    ]);
  });

  it('finds what uses each image', async () => {
    const assets = await load();
    const of = (name: string) => {
      const asset = assets.find((candidate) => candidate.name === name);
      return [asset?.users, asset?.mapIds, asset?.paletteGroup];
    };
    expect(of('girl')).toEqual([['SPRITE_GIRL'], ['TEST_FIELD'], undefined]);
    expect(of('grass')).toEqual([
      ['TILESET_GRASS'],
      ['TEST_FIELD', 'TEST_BEACH'],
      undefined,
    ]);
    expect(of('red')).toEqual([['MEADOW'], [], undefined]);
    // The label of icon 0 is for the same file.
    expect(of('mouse')).toEqual([['CAT', 'MOUSE'], [], undefined]);
    expect(of('hiker')).toEqual([['HIKER'], [], undefined]);
    expect(of('cat front')).toEqual([['CAT'], [], 'cat']);
    expect(of('cat back')).toEqual([['CAT'], [], 'cat']);
  });

  it('finds the rest where some files are missing', async () => {
    const assets = await load({ 'gfx/pics.asm': null, 'gfx/icons.asm': null });
    expect(new Set(assets.map(({ category }) => category))).toEqual(
      new Set(['characters', 'roofs', 'tilesets']),
    );
  });
});
