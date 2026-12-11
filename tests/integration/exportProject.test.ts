// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  addFrame,
  encodePng,
  readImages,
  type IndexedImage,
} from '@crystal-map-studio/assets';
import {
  addEvent,
  addWarp,
  changeWarp,
  connectMaps,
  deleteEvent,
  deleteWarp,
  disconnectMaps,
  NO_EVENTS,
  type Character,
  type GameMap,
  type LinkChanges,
  type Project,
} from '@crystal-map-studio/core';
import {
  AsmDocument,
  copyTileset,
  type NewTileset,
  loadProject,
  planExport,
  readColors,
  type FileChange,
  type ProjectChanges,
} from '@crystal-map-studio/pokecrystal';
import { describe, expect, it } from 'vitest';

import { diskFiles, FIXTURE } from './projectFiles';

const source = (path: string) => readFileSync(join(FIXTURE, path), 'utf8');
const all = ({ mapGroups }: Project) => mapGroups.flatMap(({ maps }) => maps);

function withMaps(project: Project, edit: (map: GameMap) => GameMap): Project {
  return {
    ...project,
    mapGroups: project.mapGroups.map((group) => ({
      ...group,
      maps: group.maps.map(edit),
    })),
  };
}
const withLinks = (project: Project, ...steps: ((maps: GameMap[]) => LinkChanges)[]) =>
  steps.reduce((current, step) => {
    const changes = step(all(current));
    return withMaps(current, (map) => ({ ...map, ...changes.get(map.id) }));
  }, project);

async function plan(
  edit: (project: Project) => Project,
  extra: Partial<ProjectChanges> = {},
  replaced?: Parameters<typeof diskFiles>[1],
) {
  const files = diskFiles(FIXTURE, replaced);
  const before = await loadProject('fixture', files);
  return planExport(files, {
    before,
    after: edit(before),
    newMapIds: new Set(),
    newFiles: new Map(),
    binaries: new Map(),
    collisions: new Map(),
    paletteMaps: new Map(),
    palettes: new Map(),
    animations: new Map(),
    ...extra,
  });
}
const text = (changes: FileChange[], path: string) => {
  const change = changes.find((candidate) => candidate.path === path);
  if (!change) throw new Error(`${path} does not change`);
  return new TextDecoder().decode(change.after);
};
const paths = (changes: FileChange[]) => changes.map(({ path }) => path);
const girl: Character = {
  position: { x: 4, y: 12 },
  name: undefined,
  sprite: 'SPRITE_GIRL',
  movement: 'SPRITEMOVEDATA_STILL',
  radiusX: '0',
  radiusY: '0',
  hourStart: '-1',
  hourEnd: '-1',
  palette: '0',
  type: 'OBJECTTYPE_SCRIPT',
  sightRange: '0',
  script: 'TestFieldGirlScript',
  flag: '-1',
};
const FIELD = 'maps/TestField.asm';

describe('planExport', () => {
  it('writes nothing if nothing changed', async () => {
    expect(await plan((project) => project)).toEqual([]);
  });

  it('writes binary files only if they differ', async () => {
    const same = new Uint8Array(readFileSync(join(FIXTURE, 'maps/TestField.blk')));
    const changes = await plan((project) => project, {
      binaries: new Map([
        ['maps/TestField.blk', same],
        ['maps/TestHouse.blk', Uint8Array.of(9, 9, 9, 9)],
      ]),
    });
    expect(changes).toMatchObject([
      { path: 'maps/TestHouse.blk', after: Uint8Array.of(9, 9, 9, 9) },
    ]);
  });

  it('changes a warp, and nothing else in its file', async () => {
    const changes = await plan((project) =>
      withLinks(project, (maps) =>
        changeWarp(maps, 'TEST_FIELD', 0, { position: { x: 7, y: 1 } }),
      ),
    );
    expect(paths(changes)).toEqual([FIELD]);
    expect(text(changes, FIELD)).toBe(
      source(FIELD).replace('warp_event  6,', 'warp_event  7,'),
    );
  });

  it('corrects the warps of other maps', async () => {
    const changes = await plan((project) =>
      withLinks(
        project,
        (maps) =>
          addWarp(maps, 'TEST_FIELD', {
            position: { x: 0, y: 11 },
            destination: 'TEST_HOUSE_B',
            destinationWarp: -1,
          }),
        (maps) => changeWarp(maps, 'TEST_HOUSE_A', 0, { destinationWarp: 2 }),
        (maps) => deleteWarp(maps, 'TEST_FIELD', 0),
      ),
    );
    expect(text(changes, FIELD)).toContain(
      // In place of the deleted one, whose spacing stays.
      '\tdef_warp_events\n\twarp_event  0, 11, TEST_HOUSE_B, -1\n\n',
    );
    // It led to the second warp, which is now the first: as the file already says.
    expect(paths(changes)).toEqual([FIELD]);
  });

  it('adds and deletes characters, with their constants', async () => {
    const changes = await plan((project) =>
      withLinks(
        project,
        (maps) => addEvent(maps, 'TEST_FIELD', 'characters', girl),
        (maps) => deleteEvent(maps, 'TEST_FIELD', 'characters', 1),
        (maps) => deleteEvent(maps, 'TEST_FIELD', 'signs', 0),
      ),
    );
    const expected = source(FIELD)
      .replace('\tconst TESTFIELD_BALL\n', '\tconst TESTFIELD_CHARACTER1\n')
      .replace('\tbg_event  3,  3, BGEVENT_READ, TestFieldSign\n', '');
    const written = text(changes, FIELD);
    expect(written.split('\tdef_object_events')[0]).toBe(
      expected.split('\tdef_object_events')[0],
    );
    expect(written).toMatch(
      /object_event {2}4, 12, SPRITE_GIRL, SPRITEMOVEDATA_STILL, 0, 0, -1, -1, 0, OBJECTTYPE_SCRIPT, 0, TestFieldGirlScript, -1\n$/,
    );
    expect(written).not.toContain('SPRITE_BALL');
  });

  it('connects and disconnects maps', async () => {
    const path = 'data/maps/attributes.asm';
    const connected = await plan((project) =>
      withLinks(
        project,
        (maps) => disconnectMaps(maps, 'TEST_FIELD', 'east'),
        (maps) =>
          connectMaps(maps, 'TEST_FIELD', {
            direction: 'north',
            mapId: 'TEST_BEACH',
            offset: 2,
          }),
      ),
    );
    expect(text(connected, path)).toBe(
      source(path)
        .replace(
          'connection east, TestBeach, TEST_BEACH, 0',
          'connection north, TestBeach, TEST_BEACH, 2',
        )
        .replace(
          /(\tmap_attributes TestBeach.*\n)/,
          '$1\tconnection south, TestField, TEST_FIELD, -2\n',
        ),
    );
  });

  it('resizes a map', async () => {
    const path = 'constants/map_constants.asm';
    const changes = await plan(
      (project) =>
        withMaps(project, (map) =>
          map.id === 'TEST_FIELD' ? { ...map, width: 5, height: 2 } : map,
        ),
      { binaries: new Map([['maps/TestField.blk', new Uint8Array(10)]]) },
    );
    expect(paths(changes)).toEqual([path, 'maps/TestField.blk']);
    expect(text(changes, path)).toBe(
      source(path).replace('TEST_FIELD,   4, 3 ;', 'TEST_FIELD,   5, 2 ;'),
    );
  });

  it('changes collision and palettes', async () => {
    const collision = 'data/tilesets/grass_collision.asm';
    const palettes = 'gfx/tilesets/grass_palette_map.asm';
    const names = [
      ...['FLOOR', 'FLOOR', 'FLOOR', 'FLOOR', 'FLOOR', 'WATER', 'WATER', 'TALL_GRASS'],
      ...['HOP_DOWN', 'UP_WALL', 'DOOR', 'FLOOR', 'FLOOR', 'FLOOR', 'FLOOR', 'NONSENSE'],
      ...['DOOR', 'DOOR', 'WALL', 'WALL'],
    ].map((name) => `COLL_${name}`);
    // Tile 1 from red to yellow, and tile $81, in the second bank, from green to red.
    const numbers = Array<number>(256).fill(0);
    const original = [0, 1, 2, 3, 4, 5, 0, 7];
    original.forEach((palette, tile) => (numbers[tile] = palette));
    for (let tile = 0x0a; tile <= 0x0f; tile++) numbers[tile] = 6;
    numbers[1] = 4;
    numbers[0x81] = 8 + 1;
    const changes = await plan((project) => project, {
      collisions: new Map([[collision, names]]),
      paletteMaps: new Map([[palettes, numbers]]),
    });
    expect(text(changes, collision)).toBe(
      source(collision).replace('FLOOR, WALL, WATER,', 'FLOOR, WATER, WATER,') +
        '\ttilecoll DOOR, DOOR, WALL, WALL ; 04\n',
    );
    expect(text(changes, palettes)).toBe(
      source(palettes)
        .replace('tilepal 0, GRAY, RED,', 'tilepal 0, GRAY, YELLOW,')
        .replace('tilepal 1, GRAY, GREEN,', 'tilepal 1, GRAY, RED,'),
    );
  });

  it('changes colors, and nothing else in their file', async () => {
    const path = 'gfx/tilesets/roofs.pal';
    const files = diskFiles(FIXTURE);
    const document = AsmDocument.fromBytes((await files.read(path)) ?? new Uint8Array());
    const colors = readColors(document).with(4, [8, 255, 132]);
    const changes = await plan((project) => project, {
      palettes: new Map([[path, colors]]),
    });
    expect(paths(changes)).toEqual([path]);
    expect(text(changes, path)).toBe(
      source(path).replace('RGB 31,00,00, 20', 'RGB 01,31,16, 20'),
    );
  });

  describe('with characters', () => {
    const NEW = {
      id: 'SPRITE_PINE_KEEPER',
      number: 3,
      graphics: 'PineKeeperSpriteGFX',
      imagePath: 'gfx/sprites/pine_keeper.png',
      tiles: '12',
      kind: 'walking',
      palette: 'PAL_OW_BLUE',
    } as const;
    const add = (project: Project): Project => ({
      ...project,
      sprites: [...project.sprites, NEW],
      mapGroups: project.mapGroups.map((group, index) =>
        index === 0
          ? { ...group, outdoorSprites: ['SPRITE_PINE_KEEPER', 'SPRITE_BALL', NEW.id] }
          : group,
      ),
    });

    it('adds one to every list', async () => {
      const changes = await plan(add, {
        binaries: new Map([[NEW.imagePath, new Uint8Array([1])]]),
      });
      expect(paths(changes)).toEqual([
        'constants/sprite_constants.asm',
        'data/maps/outdoor_sprites.asm',
        'data/sprites/sprites.asm',
        'gfx/sprites.asm',
        NEW.imagePath,
      ]);
      expect(text(changes, 'constants/sprite_constants.asm')).toBe(
        source('constants/sprite_constants.asm').replace(
          '\tconst SPRITE_BALL ; 02\n',
          '\tconst SPRITE_BALL ; 02\n\tconst SPRITE_PINE_KEEPER ; 03\n',
        ),
      );
      expect(text(changes, 'data/sprites/sprites.asm')).toBe(
        `${source('data/sprites/sprites.asm')}\toverworld_sprite PineKeeperSpriteGFX, 12, WALKING_SPRITE, PAL_OW_BLUE\n`,
      );
      expect(text(changes, 'gfx/sprites.asm')).toBe(
        `${source('gfx/sprites.asm')}\n\nSECTION "PineKeeperSpriteGFX", ROMX\n\nPineKeeperSpriteGFX:: INCBIN "gfx/sprites/pine_keeper.2bpp"\n`,
      );
      expect(text(changes, 'data/maps/outdoor_sprites.asm')).toBe(
        source('data/maps/outdoor_sprites.asm').replace(
          '\tdb SPRITE_GIRL\n\tdb SPRITE_BALL\n',
          '\tdb SPRITE_PINE_KEEPER\n\tdb SPRITE_BALL\n\tdb SPRITE_PINE_KEEPER\n',
        ),
      );
    });

    it('does not overwrite an image', async () => {
      await expect(
        plan(add, {}, { [NEW.imagePath]: new Uint8Array([1]) }),
      ).rejects.toThrow('already has files or names for SPRITE_PINE_KEEPER');
    });

    it('does not add one to lists that do not match', async () => {
      await expect(
        plan(
          add,
          {},
          {
            'data/sprites/sprites.asm':
              'OverworldSprites:\n\toverworld_sprite GirlSpriteGFX, 12, WALKING_SPRITE, PAL_OW_RED\n',
          },
        ),
      ).rejects.toThrow('do not match');
    });

    it('changes a palette', async () => {
      const changes = await plan((project) => ({
        ...project,
        sprites: project.sprites.map((sprite) =>
          sprite.id === 'SPRITE_BALL' ? { ...sprite, palette: 'PAL_OW_BLUE' } : sprite,
        ),
      }));
      expect(paths(changes)).toEqual(['data/sprites/sprites.asm']);
      expect(text(changes, 'data/sprites/sprites.asm')).toContain(
        'BallSpriteGFX, 4, STILL_SPRITE, PAL_OW_BLUE',
      );
    });
  });

  describe('with a new tileset', () => {
    const copy = async (base: string, name: string) => {
      const files = diskFiles(FIXTURE);
      const { tilesets } = await loadProject('fixture', files);
      const tileset = tilesets.find(({ id }) => id === base);
      if (!tileset) throw new Error('No tileset');
      return copyTileset(files, tileset, name);
    };
    const add =
      (...added: NewTileset[]) =>
      (project: Project): Project => ({
        ...project,
        tilesets: [...project.tilesets, ...added.map(({ tileset }) => tileset)],
      });
    const filesOf = (...added: NewTileset[]) => ({
      newFiles: new Map(added.flatMap(({ files }) => [...files])),
    });

    it('adds it to every list', async () => {
      const added = await copy('TILESET_ROOM', 'PineForest');
      const changes = await plan(add(added), filesOf(added));
      expect(paths(changes)).toEqual([
        'constants/tileset_constants.asm',
        'data/tileset_anims.asm',
        'data/tilesets.asm',
        'data/tilesets/pine_forest_collision.asm',
        'data/tilesets/pine_forest_metatiles.bin',
        'engine/tilesets/tileset_palettes.asm',
        'gfx/tileset_palette_maps.asm',
        'gfx/tilesets.asm',
        'gfx/tilesets/pine_forest_palette_map.asm',
        'gfx/tilesets/pine_forest.png',
      ]);
      expect(text(changes, 'constants/tileset_constants.asm')).toContain(
        '\tconst TILESET_ROOM  ; 02\n\tconst TILESET_PINE_FOREST ; 03\n',
      );
      expect(text(changes, 'data/tilesets.asm')).toContain(
        '\ttileset TilesetRoom\n\ttileset TilesetPineForest\n',
      );
      expect(text(changes, 'data/tileset_anims.asm')).toContain(
        'TilesetRoomAnim:\nTilesetPineForestAnim:\n\ttileframe',
      );
      // It has the colors of the one it is a copy of.
      expect(text(changes, 'engine/tilesets/tileset_palettes.asm')).toContain(
        '\tcp TILESET_ROOM\n\tjr z, .room\n\tcp TILESET_PINE_FOREST\n\tjr z, .room\n',
      );
      expect(text(changes, 'data/tilesets/pine_forest_collision.asm')).toBe(
        source('data/tilesets/room_collision.asm'),
      );
    });

    it('adds several in order, and gives one to a map', async () => {
      const one = await copy('TILESET_ROOM', 'One');
      const two = await copy('TILESET_GRASS', 'Two');
      const changes = await plan(
        (project) =>
          withMaps(add(one, two)(project), (map) =>
            map.name === 'TestField' ? { ...map, tilesetId: 'TILESET_TWO' } : map,
          ),
        filesOf(one, two),
      );
      expect(text(changes, 'constants/tileset_constants.asm')).toContain(
        '\tconst TILESET_ONE ; 03\n\tconst TILESET_TWO ; 04\n',
      );
      expect(text(changes, 'data/tilesets.asm')).toContain(
        '\ttileset TilesetOne\n\ttileset TilesetTwo\n',
      );
      expect(text(changes, 'data/maps/maps.asm')).toBe(
        source('data/maps/maps.asm').replace(
          /(map TestField, )TILESET_\w+/,
          '$1TILESET_TWO',
        ),
      );
    });

    it('can have its collision edited at once', async () => {
      const added = await copy('TILESET_ROOM', 'PineForest');
      const path = 'data/tilesets/pine_forest_collision.asm';
      const before = AsmDocument.fromBytes(added.files.get(path) ?? new Uint8Array())
        .statements.filter(({ name }) => name === 'tilecoll')
        .flatMap(({ args }) => args.map((argument) => `COLL_${argument.text}`));
      const names = before.with(0, 'COLL_WATER');
      const changes = await plan(add(added), {
        ...filesOf(added),
        collisions: new Map([[path, names]]),
      });
      expect(text(changes, path)).toContain('tilecoll WATER');
    });

    it('does not overwrite files', async () => {
      const added = await copy('TILESET_ROOM', 'PineForest');
      await expect(
        plan(add(added), filesOf(added), {
          'gfx/tilesets/pine_forest.png': new Uint8Array([1]),
        }),
      ).rejects.toThrow('already has gfx/tilesets/pine_forest.png');
    });
  });

  describe('with Pokémon', () => {
    const FRONT = 'gfx/pokemon/cat/front.png';
    const front = async (edit: (image: IndexedImage) => IndexedImage) => {
      const [image] = await readImages(
        [new Uint8Array(readFileSync(join(FIXTURE, FRONT)))],
        'color',
      );
      if (!image) throw new Error('No image');
      return new Map([[FRONT, await encodePng(edit(image))]]);
    };

    it('moves a picture that was redrawn to where there is room', async () => {
      const changes = await plan((project) => project, {
        binaries: await front((image) => addFrame(image, 1)),
      });
      expect(paths(changes)).toEqual(['gfx/pics.asm', FRONT]);
      const line = 'CatFrontpic: INCBIN "gfx/pokemon/cat/front.animated.2bpp.lz"\n';
      expect(text(changes, 'gfx/pics.asm')).toBe(
        source('gfx/pics.asm')
          .replace(line, '')
          .replace('"Pics 20", ROMX\n', `"Pics 20", ROMX\n\n${line}`),
      );
    });

    it('leaves it there the next time', async () => {
      const moved = source('gfx/pics.asm').replace(
        /(CatFrontpic.*\n)([^]*"Pics 20", ROMX\n)/,
        '$2\n$1',
      );
      const changes = await plan(
        (project) => project,
        { binaries: await front((image) => addFrame(image, 1)) },
        { 'gfx/pics.asm': moved },
      );
      expect(paths(changes)).toEqual([FRONT]);
    });

    it('leaves a picture whose colors alone changed', async () => {
      const changes = await plan((project) => project, {
        binaries: await front((image) => ({
          ...image,
          palette: [
            [255, 255, 255],
            [248, 200, 0],
            [0, 0, 248],
            [0, 0, 0],
          ],
        })),
      });
      expect(paths(changes)).toEqual([FRONT]);
    });

    it('changes an icon', async () => {
      const changes = await plan((project) => ({
        ...project,
        species: project.species.map((one) => ({ ...one, icon: 'ICON_MOUSE' })),
      }));
      expect(paths(changes)).toEqual(['data/pokemon/menu_icons.asm']);
      expect(text(changes, 'data/pokemon/menu_icons.asm')).toBe(
        source('data/pokemon/menu_icons.asm').replace('ICON_NULL', 'ICON_MOUSE'),
      );
    });
  });

  describe('with trainers', () => {
    const edit =
      (changes: Partial<Project['trainers'][number]>) =>
      (project: Project): Project => ({
        ...project,
        trainers: project.trainers.map((one) =>
          one.id === 'FAN' ? { ...one, ...changes } : one,
        ),
      });
    const NEW = { picture: 'Fan_2Pic', imagePath: 'gfx/trainers/fan_2.png' };

    it('changes a name', async () => {
      const changes = await plan(edit({ name: '<PKMN> FAN' }));
      expect(paths(changes)).toEqual(['data/trainers/class_names.asm']);
      expect(text(changes, 'data/trainers/class_names.asm')).toBe(
        source('data/trainers/class_names.asm').replace('#FAN', '<PKMN> FAN'),
      );
    });

    it('changes a picture, with its colors', async () => {
      const changes = await plan(
        edit({ picture: 'HikerPic', imagePath: 'gfx/trainers/hiker.png' }),
      );
      expect(paths(changes)).toEqual([
        'data/trainers/palettes.asm',
        'data/trainers/pic_pointers.asm',
        'gfx/pics.asm',
      ]);
      // It would not be built any more.
      expect(text(changes, 'gfx/pics.asm')).toBe(
        source('gfx/pics.asm').replace(/^FanPic.*\n/m, ''),
      );
      expect(text(changes, 'data/trainers/pic_pointers.asm')).toBe(
        source('data/trainers/pic_pointers.asm').replace('FanPic', 'HikerPic'),
      );
      expect(text(changes, 'data/trainers/palettes.asm')).toBe(
        source('data/trainers/palettes.asm').replace('fan.gbcpal', 'hiker.gbcpal'),
      );
    });

    it('adds a picture', async () => {
      const changes = await plan(edit(NEW), {
        binaries: new Map([[NEW.imagePath, new Uint8Array([1])]]),
      });
      expect(paths(changes)).toEqual([
        'data/trainers/palettes.asm',
        'data/trainers/pic_pointers.asm',
        'gfx/pics.asm',
        NEW.imagePath,
      ]);
      expect(text(changes, 'gfx/pics.asm')).toBe(
        source('gfx/pics.asm')
          .replace(/^FanPic.*\n/m, '')
          .replace(
            'SECTION "Pics 20", ROMX\n',
            'SECTION "Pics 20", ROMX\n\nFan_2Pic: INCBIN "gfx/trainers/fan_2.2bpp.lz"\n',
          ),
      );
    });

    it('keeps a picture whose colors are still used', async () => {
      const changes = await plan((project) => ({
        ...project,
        trainers: project.trainers.map((one) =>
          one.id === 'HIKER'
            ? { ...one, picture: 'FanPic', imagePath: 'gfx/trainers/fan.png' }
            : one,
        ),
      }));
      // As the player's, in the first place.
      expect(text(changes, 'data/trainers/palettes.asm')).toContain('hiker.gbcpal');
      expect(paths(changes)).not.toContain('gfx/pics.asm');
    });

    it('does not overwrite a picture', async () => {
      await expect(
        plan(edit(NEW), {}, { [NEW.imagePath]: new Uint8Array([1]) }),
      ).rejects.toThrow('already has gfx/trainers/fan_2.png');
    });

    it('does not guess which colors are whose', async () => {
      await expect(
        plan(edit(NEW), {}, { 'data/trainers/palettes.asm': 'TrainerPalettes:\n' }),
      ).rejects.toThrow('does not match the classes of trainers');
    });
  });

  it('changes an animation', async () => {
    const path = 'gfx/pokemon/cat/anim.asm';
    const changes = await plan((project) => project, {
      animations: new Map([[path, [{ type: 'frame', frame: 1, duration: 8 }]]]),
    });
    expect(paths(changes)).toEqual([path]);
    expect(text(changes, path)).toBe('\tframe 1, 08\n\tendanim\n');
  });

  describe('with a new map', () => {
    const lake: GameMap = {
      id: 'TEST_LAKE',
      name: 'TestLake',
      width: 3,
      height: 12,
      tilesetId: 'TILESET_GRASS',
      environment: 'TOWN',
      landmark: 'LANDMARK_FIELD',
      music: 'MUSIC_FIELD',
      borderBlock: '$01',
      blocksPath: 'maps/TestLake.blk',
      warps: [
        { position: { x: 1, y: 2 }, destination: 'TEST_FIELD', destinationWarp: 1 },
      ],
      connections: [],
      events: { ...NO_EVENTS, characters: [girl] },
      script: undefined,
      fixedTime: 'night',
    };
    const add = (project: Project): Project => ({
      ...project,
      mapGroups: project.mapGroups.map((group, index) =>
        index === 0 ? { ...group, maps: [...group.maps, lake] } : group,
      ),
    });
    const extra = {
      newMapIds: new Set(['TEST_LAKE']),
      binaries: new Map([[lake.blocksPath, new Uint8Array(36).fill(1)]]),
    };

    it('adds it wherever it has to be', async () => {
      const changes = await plan(
        (project) =>
          withLinks(add(project), (maps) =>
            connectMaps(maps, 'TEST_LAKE', {
              direction: 'west',
              mapId: 'TEST_BEACH',
              offset: 0,
            }),
          ),
        extra,
      );
      expect(paths(changes)).toEqual([
        'constants/map_constants.asm',
        'data/maps/attributes.asm',
        'data/maps/blocks.asm',
        'data/maps/maps.asm',
        'data/maps/scripts.asm',
        'maps/TestLake.asm',
        'maps/TestLake.blk',
      ]);
      expect(text(changes, 'constants/map_constants.asm')).toContain(
        '\tmap_const TEST_HOUSE_A, 2, 2 ; 2\n\tmap_const TEST_LAKE,    3, 12 ;  3\n\tendgroup\n',
      );
      expect(text(changes, 'data/maps/maps.asm')).toContain(
        'FISHGROUP_NONE\n\tmap TestLake, TILESET_GRASS, TOWN, LANDMARK_FIELD, MUSIC_FIELD, FALSE, PALETTE_NITE, FISHGROUP_NONE\n\nMapGroup_Coast:',
      );
      expect(text(changes, 'data/maps/blocks.asm')).toMatch(
        /\n\nSECTION "TestLake Blocks", ROMX\n\nTestLake_Blocks:\n\tINCBIN "maps\/TestLake.blk"\n$/,
      );
      expect(text(changes, 'data/maps/scripts.asm')).toMatch(
        /ENDSECTION\n\n\nSECTION "TestLake Scripts", ROMX\n\nINCLUDE "maps\/TestLake.asm"\n$/,
      );
      const attributes = text(changes, 'data/maps/attributes.asm');
      expect(attributes).toContain(
        '\tmap_attributes TestLake, TEST_LAKE, $01\n\tconnection west, TestBeach, TEST_BEACH, 0\n',
      );
      expect(attributes).toContain('\tconnection east, TestLake, TEST_LAKE, 0\n');
      const script = text(changes, 'maps/TestLake.asm');
      expect(script).toContain('\tconst TESTLAKE_CHARACTER1\n');
      expect(script).toContain('\twarp_event  1,  2, TEST_FIELD, 1\n');
      expect(
        changes.find(({ path }) => path === 'maps/TestLake.asm')?.before,
      ).toBeUndefined();
    });

    it.each([
      ['maps/TestLake.asm', 'x'],
      ['maps/TestLake.blk', 'x'],
      [
        'data/maps/blocks.asm',
        source('data/maps/blocks.asm') + 'TestLake_Blocks:\n\tds 1\n',
      ],
    ])('refuses if %s is already there', async (path, content) => {
      await expect(plan(add, extra, { [path]: content })).rejects.toThrow(
        'already has files for a map called TestLake',
      );
    });

    it('refuses if the lists of maps do not agree', async () => {
      const path = 'data/maps/maps.asm';
      const lines = source(path).split('\n');
      const [a, b] = [5, 6].map((index) => lines[index] ?? '');
      const swapped = source(path).replace(`${a}\n${b}`, `${b}\n${a}`);
      await expect(plan(add, extra, { [path]: swapped })).rejects.toThrow(
        'different order',
      );
    });
  });

  it('refuses connections in the old form', async () => {
    const path = 'data/maps/attributes.asm';
    const old = source(path).replace('TEST_BEACH, 0', 'TEST_BEACH, 1, 1, 9');
    await expect(
      plan(
        (project) =>
          withLinks(project, (maps) => disconnectMaps(maps, 'TEST_FIELD', 'east')),
        {},
        { [path]: old },
      ),
    ).rejects.toThrow('old form');
  });

  it('refuses what would not be read back the same', async () => {
    await expect(
      plan((project) =>
        withLinks(project, (maps) =>
          addEvent(maps, 'TEST_FIELD', 'signs', {
            position: { x: 1, y: 1 },
            type: 'BGEVENT_READ',
            script: 'A, B',
          }),
        ),
      ),
    ).rejects.toThrow('would not be read back');
  });
});
