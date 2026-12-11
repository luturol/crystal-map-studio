// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  loadProject,
  mapNameProblem,
  ProjectFormatError,
} from '@crystal-map-studio/pokecrystal';
import { describe, expect, it } from 'vitest';

import { diskFiles, FIXTURE } from './projectFiles';

const source = (path: string) => readFileSync(join(FIXTURE, path), 'utf8');
const load = (replaced?: Parameters<typeof diskFiles>[1]) =>
  loadProject('fixture', diskFiles(FIXTURE, replaced));

describe('loadProject', () => {
  it('reads map groups, joining the files that describe each map', async () => {
    const { mapGroups } = await load();
    expect(mapGroups.map(({ id, maps }) => [id, maps.map((map) => map.id)])).toEqual([
      ['MEADOW', ['TEST_FIELD', 'TEST_HOUSE_A']],
      ['COAST', ['TEST_HOUSE_B', 'TEST_BEACH']],
    ]);
    expect(mapGroups[0]?.maps[0]).toMatchObject({
      id: 'TEST_FIELD',
      name: 'TestField',
      width: 4,
      height: 3,
      tilesetId: 'TILESET_GRASS',
      environment: 'TOWN',
      landmark: 'LANDMARK_FIELD',
      music: 'MUSIC_FIELD',
      borderBlock: '$05',
      blocksPath: 'maps/TestField.blk',
      warps: [
        { position: { x: 6, y: 1 }, destination: 'TEST_HOUSE_A', destinationWarp: 1 },
      ],
      connections: [{ direction: 'east', mapId: 'TEST_BEACH', offset: 0 }],
    });
  });

  it('leaves warps unknown where they cannot be read', async () => {
    const { mapGroups } = await load({ 'maps/TestField.asm': new Uint8Array([0xff]) });
    const warps = mapGroups.flatMap(({ maps }) => maps.map((m) => m.warps?.length));
    expect(warps).toEqual([undefined, 1, 0, undefined]);
  });

  it('tells which maps ignore the clock', async () => {
    const { mapGroups } = await load();
    const times = mapGroups.flatMap(({ maps }) => maps.map((m) => m.fixedTime));
    expect(times).toEqual([undefined, 'day', 'day', undefined]);
  });

  it('lets maps share a block file', async () => {
    const { mapGroups } = await load();
    const houses = mapGroups.flatMap(({ maps }) => maps.filter((m) => m.width === 2));
    expect(houses.map(({ blocksPath }) => blocksPath)).toEqual([
      'maps/TestHouse.blk',
      'maps/TestHouse.blk',
    ]);
  });

  it.each([
    ['1300 without ram/wram.asm', null, 1300],
    ['the size in ram/wram.asm', 'wOverworldMapBlocks:: ds 2000\n', 2000],
    ['1300 if the size is not a number', 'wOverworldMapBlocks:: ds SIZE\n', 1300],
  ])('limits maps to %s', async (_, text, expected) => {
    expect((await load({ 'ram/wram.asm': text })).blockBufferSize).toBe(expected);
  });

  it('reads what is placed on a map', async () => {
    const { mapGroups, maxCharacters } = await load();
    const field = mapGroups[0]?.maps[0];
    expect(maxCharacters).toBe(15);
    expect(field?.events?.characters.map(({ name, sprite }) => [name, sprite])).toEqual([
      ['TESTFIELD_GIRL', 'SPRITE_GIRL'],
      ['TESTFIELD_BALL', 'SPRITE_BALL'],
    ]);
    expect(field?.events?.signs).toHaveLength(1);
    expect(field?.events?.triggers).toHaveLength(1);
    expect(mapGroups.map(({ outdoorSprites }) => outdoorSprites)).toEqual([
      ['SPRITE_GIRL', 'SPRITE_BALL'],
      ['SPRITE_BALL'],
    ]);
    const other = await load({
      'constants/map_object_constants.asm': 'DEF NUM_OBJECTS EQU 20\n',
      'data/maps/outdoor_sprites.asm': null,
    });
    expect(other.maxCharacters).toBe(19);
    expect(other.mapGroups[0]?.outdoorSprites).toBeUndefined();
  });

  it('knows which map names are taken', async () => {
    expect(mapNameProblem('TestField', await load())).toContain('already has TestField');
    expect(mapNameProblem('TestLake', await load())).toBeUndefined();
  });

  it('reads tilesets', async () => {
    const { tilesets } = await load();
    expect(
      tilesets.map(({ id, name, metatileCount }) => [id, name, metatileCount]),
    ).toEqual([
      ['TILESET_GRASS', 'TilesetGrass', 4],
      ['TILESET_ROOM', 'TilesetRoom', 2],
    ]);
    expect(tilesets[0]?.imagePath).toBe('gfx/tilesets/grass.png');
  });

  it('reports a block file that is too short, with its location', async () => {
    const { diagnostics } = await load();
    expect(diagnostics).toEqual([
      {
        severity: 'error',
        path: 'constants/map_constants.asm',
        line: 19,
        message:
          'TEST_BEACH is 3×2 blocks, so maps/TestBeach.blk needs 6 bytes but has 5.',
      },
    ]);
  });

  it.each([
    ['a missing block file', { 'maps/TestField.blk': null }, 'TEST_FIELD needs maps/'],
    [
      'a missing tileset image',
      { 'gfx/tilesets/room.png': null },
      'TILESET_ROOM needs gfx/',
    ],
    [
      'a size that is not a number',
      {
        'constants/map_constants.asm': source('constants/map_constants.asm').replace(
          'TEST_FIELD,   4',
          'TEST_FIELD, WIDTH',
        ),
      },
      'The size of TEST_FIELD',
    ],
    [
      'a map without attributes',
      { 'data/maps/attributes.asm': '\tmap_attributes TestField, TEST_FIELD, $05\n' },
      'TEST_HOUSE_A has no map_attributes',
    ],
    [
      'a duplicate map',
      {
        'constants/map_constants.asm':
          source('constants/map_constants.asm') + '\tmap_const TEST_FIELD, 1, 1\n',
      },
      'TEST_FIELD is defined more than once',
    ],
    [
      'an unknown tileset',
      {
        'data/maps/maps.asm': source('data/maps/maps.asm').replace(
          'TILESET_GRASS',
          'TILESET_LAVA',
        ),
      },
      'uses the tileset TILESET_LAVA',
    ],
    [
      'a conditional map',
      {
        'constants/map_constants.asm':
          source('constants/map_constants.asm') +
          'IF DEF(X)\n\tmap_const TEST_EXTRA, 1, 1\nENDC\n',
      },
      'inside IF, REPT or FOR',
    ],
  ])('still opens a project with %s', async (_, replaced, message) => {
    const project = await load(replaced);
    expect(project.diagnostics.map((diagnostic) => diagnostic.message)).toContainEqual(
      expect.stringContaining(message),
    );
    expect(project.mapGroups.flatMap(({ maps }) => maps).length).toBeGreaterThan(0);
  });

  it('refuses a folder that is not a project, naming what is missing', async () => {
    const error = await load({ 'data/maps/attributes.asm': null }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as Error).message).toContain('Missing: data/maps/attributes.asm.');
  });

  it('refuses a project without readable maps', async () => {
    await expect(load({ 'constants/map_constants.asm': '' })).rejects.toThrow(
      'No maps could be read',
    );
  });

  it('refuses text it could not restore', async () => {
    await expect(load({ 'data/maps/maps.asm': new Uint8Array([0xff]) })).rejects.toThrow(
      'not UTF-8',
    );
  });
});
