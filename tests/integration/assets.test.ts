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
      ['palettes', 'character colors', 'gfx/overworld/npc_sprites.pal', 'palette'],
      ['trainers', 'fan', 'gfx/trainers/fan.png', 'color'],
      ['characters', 'girl', 'gfx/sprites/girl.png', 'gray'],
      ['tilesets', 'grass', 'gfx/tilesets/grass.png', 'gray'],
      ['trainers', 'hiker', 'gfx/trainers/hiker.png', 'color'],
      ['palettes', 'map colors', 'gfx/tilesets/bg_tiles.pal', 'palette'],
      ['icons', 'mouse', 'gfx/icons/mouse.png', 'gray'],
      ['roofs', 'red', 'gfx/tilesets/roofs/red.png', 'gray'],
      ['palettes', 'roof colors', 'gfx/tilesets/roofs.pal', 'palette'],
      ['palettes', 'room', 'gfx/tilesets/room.pal', 'palette'],
      ['tilesets', 'room', 'gfx/tilesets/room.png', 'gray'],
      ['animations', 'spring 1', 'gfx/tilesets/spring/1.png', 'gray'],
      ['animations', 'spring 2', 'gfx/tilesets/spring/2.png', 'gray'],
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

  it('finds where the colors of each image are', async () => {
    const assets = await load();
    const of = (path: string) => {
      const asset = assets.find((candidate) => candidate.path === path);
      return [asset?.palettePath, asset?.palette];
    };
    expect(of('gfx/sprites/girl.png')).toEqual([
      'gfx/overworld/npc_sprites.pal',
      'PAL_OW_RED',
    ]);
    expect(of('gfx/tilesets/grass.png')).toEqual([
      'gfx/tilesets/bg_tiles.pal',
      undefined,
    ]);
    expect(of('gfx/tilesets/room.png')).toEqual(['gfx/tilesets/room.pal', undefined]);
    expect(of('gfx/pokemon/cat/back.png')).toEqual([
      'gfx/pokemon/cat/shiny.pal',
      undefined,
    ]);
  });

  it('finds the rest where some files are missing', async () => {
    const assets = await load({ 'gfx/pics.asm': null, 'gfx/icons.asm': null });
    expect(new Set(assets.map(({ category }) => category))).toEqual(
      new Set(['animations', 'characters', 'palettes', 'roofs', 'tilesets']),
    );
  });
});
