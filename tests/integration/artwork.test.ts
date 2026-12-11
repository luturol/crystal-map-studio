// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { TimeOfDay } from '@crystal-map-studio/core';
import { createArtworkLoader, loadProject } from '@crystal-map-studio/pokecrystal';
import { countIncompleteBlocks, renderMap } from '@crystal-map-studio/renderer';
import { describe, expect, it } from 'vitest';

import { diskFiles, FIXTURE } from './projectFiles';

const source = (path: string) => readFileSync(join(FIXTURE, path), 'utf8');
const up = (channel: number) => (channel << 3) | (channel >> 2);

async function load(
  id: string,
  time: TimeOfDay = 'day',
  replaced?: Parameters<typeof diskFiles>[1],
) {
  const files = diskFiles(FIXTURE, replaced);
  const project = await loadProject('fixture', files);
  const group = project.mapGroups.findIndex(({ maps }) =>
    maps.some((candidate) => candidate.id === id),
  );
  const map = project.mapGroups.flatMap(({ maps }) => maps).find((m) => m.id === id);
  if (!map) throw new Error(`No ${id}`);
  return createArtworkLoader(files, project).loadMap(map, group + 1, time);
}
const pixel = (artwork: Awaited<ReturnType<typeof load>>, x: number, y: number) => {
  const { data, width } = renderMap(artwork);
  return [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];
};
// The fixture's palette p has color c at RGB p, c * 10, 1.
const color = (palette: number, number: number, blue = 1) => [
  up(palette),
  up(number * 10),
  up(blue),
  255,
];

describe('createArtworkLoader', () => {
  it('draws a map from the project files', async () => {
    const artwork = await load('TEST_FIELD');
    expect(artwork.notices).toEqual([]);
    // Block 1 is tile 1: color 1, in palette 1 (red), by day.
    expect(pixel(artwork, 32, 0)).toEqual(color(0x08 + 1, 1));
    // Block 3 starts with tiles 0 to 3. The right half of tile 3 is color 3.
    expect(pixel(artwork, 96 + 24, 0)).toEqual(color(0x08 + 3, 0));
    expect(pixel(artwork, 96 + 28, 0)).toEqual(color(0x08 + 3, 3));
  });

  it('finds tiles of the second VRAM bank after the first 96', async () => {
    // Block 2 is tile $81: color 1 again, but in palette 2 (green).
    expect(pixel(await load('TEST_FIELD'), 64, 0)).toEqual(color(0x08 + 2, 1));
  });

  it.each([
    ['morning', 0x00],
    ['day', 0x08],
    ['night', 0x10],
    ['dark', 0x18],
  ] as const)('uses the colors of %s', async (time, first) => {
    expect(pixel(await load('TEST_FIELD', time), 32, 0)).toEqual(color(first + 1, 1));
  });

  it('gives a map group its own roof tiles and colors', async () => {
    // Block 3 has roof tile $0a in its third row. The roof is solid color 2.
    const at = [96 + 16, 16] as const;
    expect(pixel(await load('TEST_FIELD', 'day'), ...at)).toEqual([up(20), 0, 0, 255]);
    expect(pixel(await load('TEST_FIELD', 'night'), ...at)).toEqual([0, 0, up(20), 255]);
    // The other group has roof colors, but keeps the tileset's own tiles: tile $0a is
    // also color 2, so compare tile $0b, which is color 3.
    const tiles = async (id: string) => (await load(id)).tileset.tiles[0x0b]?.pixels[0];
    expect(await tiles('TEST_FIELD')).toBe(2);
    expect(await tiles('TEST_BEACH')).toBe(3);
  });

  it('uses the special palette of a tileset', async () => {
    const artwork = await load('TEST_HOUSE_A');
    expect(artwork.tileset.palettes[1]?.[1]).toEqual([up(1), up(10), 255]);
  });

  it('ignores roof colors indoors', async () => {
    const { palettes } = (await load('TEST_HOUSE_A')).tileset;
    expect(palettes[6]?.[1]).toEqual([up(6), up(10), 255]);
  });

  it('warns when it cannot tell the colors, and still draws', async () => {
    const path = 'engine/tilesets/tileset_palettes.asm';
    const artwork = await load('TEST_HOUSE_A', 'day', {
      [path]: source(path).replace('\tscf', '\tcustom_thing'),
    });
    expect(artwork.notices).toEqual([expect.stringContaining('Colors may differ')]);
    expect(pixel(artwork, 0, 0)).toEqual(color(0, 0));
  });

  it('marks what a short block file leaves out', async () => {
    expect(countIncompleteBlocks(await load('TEST_BEACH'))).toBe(1);
  });

  it.each([
    ['gfx/tilesets/grass.png', null, 'gfx/tilesets/grass.png is missing.'],
    ['gfx/tilesets/grass.png', 'x', 'grass.png cannot be read: it is not a PNG.'],
    ['gfx/tilesets/bg_tiles.pal', null, 'bg_tiles.pal is missing.'],
    ['gfx/tilesets/bg_tiles.pal', '', 'The colors for TOWN could not be read'],
    ['gfx/tileset_palette_maps.asm', '', 'TilesetGrassPalMap is not in'],
    ['maps/TestField.blk', null, 'maps/TestField.blk is missing.'],
  ])('explains when %s is %j', async (path, content, message) => {
    await expect(load('TEST_FIELD', 'day', { [path]: content })).rejects.toThrow(message);
  });
});

describe('loadCollision', () => {
  async function collision(tileset: string, replaced?: Parameters<typeof diskFiles>[1]) {
    const files = diskFiles(FIXTURE, replaced);
    const project = await loadProject('fixture', files);
    return createArtworkLoader(files, project).loadCollision(tileset);
  }

  it('reads a tileset from the project files', async () => {
    const steps = await collision('TILESET_GRASS');
    expect(steps.map(({ kind }) => kind)).toEqual([
      ...['wall', 'wall', 'wall', 'wall'],
      ...['floor', 'wall', 'water', 'grass'],
      ...['ledge', 'floor', 'warp', 'floor'],
      ...['floor', 'floor', 'floor', 'unknown'],
    ]);
  });

  it.each([
    'constants/collision_constants.asm',
    'data/collision/collision_permissions.asm',
    'data/tilesets/grass_collision.asm',
  ])('explains when %s is missing', async (path) => {
    await expect(collision('TILESET_GRASS', { [path]: null })).rejects.toThrow(
      `${path} is missing`,
    );
  });
});

describe('loadSprite', () => {
  async function loader(replaced?: Parameters<typeof diskFiles>[1]) {
    const files = diskFiles(FIXTURE, replaced);
    return createArtworkLoader(files, await loadProject('fixture', files));
  }
  const look = { sprite: 'SPRITE_GIRL', movement: 'SPRITEMOVEDATA_RIGHT', palette: '0' };
  // The fixture's sprite palette p has color c at RGB p, c * 10, 2.
  const red = (palette: number) => up(palette);

  it('faces the way its movement says, in its own colors', async () => {
    const sprite = await (await loader()).loadSprite(look, 'day');
    // The side frame's left half is color 1; facing right, it is mirrored.
    expect([sprite?.pixels[0], sprite?.pixels[15]]).toEqual([0, 1]);
    expect(sprite?.palette[1]).toEqual([red(8), up(10), up(2)]);
  });

  it('changes colors with the time of day and the palette', async () => {
    const art = await loader();
    const night = await art.loadSprite(look, 'night');
    expect(night?.palette[0]?.[0]).toBe(red(16));
    const blue = await art.loadSprite({ ...look, palette: 'PAL_NPC_BLUE' }, 'day');
    expect(blue?.palette[0]?.[0]).toBe(red(9));
  });

  it('shows still sprites and Pokémon', async () => {
    const art = await loader();
    expect(
      (await art.loadSprite({ ...look, sprite: 'SPRITE_BALL' }, 'day'))?.pixels[0],
    ).toBe(3);
    expect(
      (await art.loadSprite({ ...look, sprite: 'SPRITE_MOUSE' }, 'day'))?.pixels[0],
    ).toBe(1);
  });

  it.each([
    ['one that varies', { ...look, sprite: 'SPRITE_VARIES' }, {}],
    ['none', { ...look, sprite: 'SPRITE_NONE' }, {}],
    ['an unknown one', { ...look, sprite: 'SPRITE_X' }, {}],
    ['a missing image', look, { 'gfx/sprites/girl.png': null }],
  ])('gives nothing for %s', async (_, character, replaced) => {
    expect(await (await loader(replaced)).loadSprite(character, 'day')).toBeUndefined();
  });

  it('lists what events can use', async () => {
    expect(await (await loader()).loadEventOptions()).toEqual({
      sprites: [
        'SPRITE_NONE',
        'SPRITE_GIRL',
        'SPRITE_BALL',
        'SPRITE_MOUSE',
        'SPRITE_VARIES',
      ],
      movements: ['SPRITEMOVEDATA_STILL', 'SPRITEMOVEDATA_RIGHT'],
      palettes: ['PAL_NPC_RED', 'PAL_NPC_BLUE'],
      characterTypes: ['OBJECTTYPE_SCRIPT', 'OBJECTTYPE_ITEMBALL', 'OBJECTTYPE_TRAINER'],
      signTypes: ['BGEVENT_READ', 'BGEVENT_ITEM'],
      flags: ['EVENT_TEST_BALL', 'EVENT_TEST_OTHER'],
    });
    const { flags } = await (
      await loader({ 'constants/event_flags.asm': null })
    ).loadEventOptions();
    expect(flags).toEqual([]);
  });
});
