import {
  connectMaps,
  deleteWarp,
  type GameMap,
  type Project,
} from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import {
  allMaps,
  createMap,
  addTrainerPicture,
  createCharacter,
  editTrainerName,
  editTrainerPicture,
  editAnimation,
  editCharacterPalette,
  editOutdoorSprites,
  removeCharacter,
  editLinks,
  editPalette,
  eventLimits,
  findUnsaved,
  NEW_HISTORY,
  paintBlocks,
  reduceHistory,
  removeMap,
  replaceImage,
  resizeMaps,
  withEdits,
  type Edits,
  type History,
} from './mapEdits';

const map = (id: string, extra: Partial<GameMap> = {}): GameMap => ({
  id,
  name: id,
  width: 2,
  height: 1,
  tilesetId: 'T',
  environment: 'TOWN',
  landmark: 'L',
  music: 'M',
  borderBlock: '$00',
  blocksPath: `${id}.blk`,
  warps: [{ position: { x: 0, y: 0 }, destination: 'B', destinationWarp: 1 }],
  connections: [],
  events: undefined,
  script: undefined,
  ...extra,
});
const PROJECT: Project = {
  name: 'p',
  blockBufferSize: 1300,
  maxCharacters: 15,
  maxOutdoorSprites: 23,
  sprites: [],
  species: [],
  variants: [],
  library: [],
  icons: [],
  trainers: [],
  glyphs: [],
  tilesets: [],
  diagnostics: [],
  mapGroups: [
    { id: 'G', maps: [map('A'), map('B'), map('B2', { blocksPath: 'B.blk' })] },
  ],
};
const A = {
  path: 'A.blk',
  original: Uint8Array.from([1, 2]),
  size: { width: 2, height: 1 },
};
const paint = (index: number, block: number) => (edits: Edits) =>
  paintBlocks(edits, A, new Map([[index, block]]));
const change = (history: History, edit: (edits: Edits) => Edits, stroke?: number) =>
  reduceHistory(history, {
    type: 'change',
    place: { kind: 'map', id: 'A' },
    change: edit,
    ...(stroke !== undefined && { stroke }),
  });
const undo = (history: History) => reduceHistory(history, { type: 'undo' });
const redo = (history: History) => reduceHistory(history, { type: 'redo' });
const blocks = ({ edits }: History) => [...(edits.documents.get('A.blk')?.blocks ?? [])];
const find = (edits: Edits, id: string) =>
  allMaps(withEdits(PROJECT, edits)).find((m) => m.id === id);

describe('history', () => {
  it('undoes a whole stroke at once, even where it crossed itself', () => {
    let history = change(NEW_HISTORY, paint(0, 9), 1);
    history = change(history, paint(0, 8), 1);
    history = change(history, paint(1, 8), 1);
    history = change(history, paint(1, 7), 2);
    history = undo(history);
    expect(blocks(history)).toEqual([8, 8]);
    expect(blocks(undo(history))).toEqual([]);
    expect(blocks(redo(undo(history)))).toEqual([8, 8]);
    expect(blocks(redo(redo(undo(history))))).toEqual([8, 7]);
  });

  it('keeps changes without a stroke apart', () => {
    const history = change(change(NEW_HISTORY, paint(0, 9)), paint(0, 8));
    expect(blocks(undo(history))).toEqual([9, 2]);
  });

  it('forgets what was undone after a new change', () => {
    const history = change(undo(change(NEW_HISTORY, paint(0, 9))), paint(1, 9));
    expect(redo(history)).toBe(history);
  });

  it('ignores changes that change nothing', () => {
    expect(change(NEW_HISTORY, paint(0, 1))).toBe(NEW_HISTORY);
    expect(undo(NEW_HISTORY)).toBe(NEW_HISTORY);
  });

  it('remembers where each change was made', () => {
    expect(undo(change(NEW_HISTORY, paint(0, 9))).future.at(-1)?.place).toEqual({
      kind: 'map',
      id: 'A',
    });
  });

  it('undoes painting, resizing and links in order', () => {
    let history = change(NEW_HISTORY, paint(0, 9));
    history = change(history, (edits) =>
      resizeMaps(edits, PROJECT, A, { left: 1, top: 0, right: 0, bottom: 0 }, 5),
    );
    expect(find(history.edits, 'A')).toMatchObject({
      width: 3,
      warps: [{ position: { x: 2, y: 0 } }],
    });
    expect(blocks(history)).toEqual([5, 9, 2]);
    history = undo(history);
    expect(find(history.edits, 'A')).toMatchObject({
      width: 2,
      warps: [{ position: { x: 0, y: 0 } }],
    });
    expect(blocks(history)).toEqual([9, 2]);
  });
});

describe('resizeMaps', () => {
  it('resizes every map that shares the file', () => {
    const target = { ...A, path: 'B.blk' };
    const margins = { left: 1, top: 0, right: 0, bottom: 0 };
    const { edits } = change(NEW_HISTORY, (e) =>
      resizeMaps(e, PROJECT, target, margins, 0),
    );
    for (const id of ['B', 'B2']) {
      expect(find(edits, id)).toMatchObject({
        width: 3,
        warps: [{ position: { x: 2, y: 0 } }],
      });
    }
    expect(find(edits, 'A')?.width).toBe(2);
  });
});

describe('new maps', () => {
  it('can be connected, and leave nothing behind when removed', () => {
    const created = createMap(NEW_HISTORY.edits, {
      groupId: 'G',
      map: map('N', { warps: [] }),
      blocks: Uint8Array.from([1, 1]),
    });
    const connected = editLinks(created, PROJECT, (maps) =>
      connectMaps(maps, 'A', { direction: 'north', mapId: 'N', offset: 1 }),
    );
    const added = find(connected, 'N');
    if (!added) throw new Error('No map');
    expect(added.connections).toEqual([{ direction: 'south', mapId: 'A', offset: -1 }]);
    expect([...findUnsaved(PROJECT, connected).maps].toSorted()).toEqual(['A', 'N']);

    const removed = removeMap(connected, PROJECT, added);
    expect(find(removed, 'A')?.connections).toEqual([]);
    expect(findUnsaved(PROJECT, removed).files.size).toBe(0);
  });
});

describe('withEdits', () => {
  it('keeps everything else about a project', () => {
    const project = {
      ...PROJECT,
      mapGroups: PROJECT.mapGroups.map((group) => ({ ...group, outdoorSprites: ['S'] })),
    };
    expect(withEdits(project, NEW_HISTORY.edits)).toEqual(project);
  });
});

describe('eventLimits', () => {
  it('limits sprites only outdoors, and only where the list is known', () => {
    const group = (id: string, extra: object) => ({
      id,
      maps: [map(`${id}1`), map(`${id}2`, { environment: 'CAVE' })],
      ...extra,
    });
    const limits = eventLimits({
      ...PROJECT,
      mapGroups: [group('G', { outdoorSprites: ['S'] }), group('H', {})],
    });
    expect(limits.maxCharacters).toBe(15);
    expect([...limits.sprites]).toEqual([['G1', ['S']]]);
  });
});

describe('findUnsaved', () => {
  it('names the files and maps that would change', () => {
    const edits = editLinks(NEW_HISTORY.edits, PROJECT, (maps) =>
      deleteWarp(maps, 'B', 0),
    );
    const { files, maps } = findUnsaved(PROJECT, edits);
    expect([...files].toSorted()).toEqual(['maps/A.asm', 'maps/B.asm', 'maps/B2.asm']);
    expect([...maps].toSorted()).toEqual(['A', 'B', 'B2']);
  });

  it('includes characters, until they are as they were', () => {
    const sprite = (number: number) => ({
      id: `SPRITE_${number}`,
      number,
      graphics: '',
      imagePath: `${number}.png`,
      tiles: '12',
      kind: 'walking' as const,
      palette: 'PAL_OW_RED',
    });
    const project = {
      ...PROJECT,
      sprites: [sprite(1)],
      mapGroups: PROJECT.mapGroups.map((group) => ({
        ...group,
        outdoorLabel: 'List',
        outdoorSprites: ['SPRITE_1'],
      })),
    };
    const files = (edits: Edits) => [...findUnsaved(project, edits).files];
    const start = NEW_HISTORY.edits;

    const blue = editCharacterPalette(start, project, 'SPRITE_1', 'PAL_OW_BLUE');
    expect(files(blue)).toEqual(['data/sprites/sprites.asm']);
    expect(withEdits(project, blue).sprites[0]?.palette).toBe('PAL_OW_BLUE');
    expect(files(editCharacterPalette(blue, project, 'SPRITE_1', 'PAL_OW_RED'))).toEqual(
      [],
    );

    const list = editOutdoorSprites(start, project, 'List', 1, 'SPRITE_2');
    expect(withEdits(project, list).mapGroups[0]?.outdoorSprites).toEqual([
      'SPRITE_1',
      'SPRITE_2',
    ]);
    expect(files(list)).toEqual(['data/maps/outdoor_sprites.asm']);
    expect(editOutdoorSprites(start, project, 'List', 5, 'SPRITE_2')).toBe(start);
    const other = editOutdoorSprites(start, project, 'List', 0, 'SPRITE_2');
    expect(files(editOutdoorSprites(other, project, 'List', 0, 'SPRITE_1'))).toEqual([]);

    const image = new Uint8Array();
    const two = [2, 3].reduce(
      (edits, number) => createCharacter(edits, { sprite: sprite(number), image }),
      start,
    );
    expect(files(two)).toContain('gfx/sprites.asm');
    const one = removeCharacter(two, 'SPRITE_2');
    expect(withEdits(project, one).sprites.map(({ id, number }) => [id, number])).toEqual(
      [
        ['SPRITE_1', 1],
        ['SPRITE_3', 2],
      ],
    );
    expect(files(removeCharacter(one, 'SPRITE_3'))).toEqual([]);
  });

  it('includes trainers, and only the new pictures that they have', () => {
    const project = {
      ...PROJECT,
      trainers: [
        {
          id: 'FAN',
          number: 1,
          name: 'FAN',
          picture: 'FanPic',
          imagePath: 'fan.png',
          paletteLabel: undefined,
          trainers: [],
        },
      ],
    };
    const files = (edits: Edits) => [...findUnsaved(project, edits).files];
    const start = NEW_HISTORY.edits;

    const named = editTrainerName(start, project, 'FAN', 'CLUB');
    expect(files(named)).toEqual(['data/trainers/class_names.asm']);
    expect(withEdits(project, named).trainers[0]?.name).toBe('CLUB');
    expect(files(editTrainerName(named, project, 'FAN', 'FAN'))).toEqual([]);

    const image = new Uint8Array();
    const added = addTrainerPicture(start, project, 'FAN', {
      picture: 'NewPic',
      imagePath: 'new.png',
      image,
    });
    expect(files(added)).toEqual([
      'new.png',
      'gfx/pics.asm',
      'data/trainers/pic_pointers.asm',
      'data/trainers/palettes.asm',
    ]);
    expect(withEdits(project, added).trainers[0]?.imagePath).toBe('new.png');
    const drawn = replaceImage(added, 'new.png', image, new Uint8Array([1]));
    const back = editTrainerPicture(drawn, project, 'FAN', {
      picture: 'FanPic',
      imagePath: 'fan.png',
    });
    expect(files(back)).toEqual([]);
  });

  it('includes animations, until they are as they were', () => {
    const frame = (duration: number) => ({ type: 'frame', frame: 0, duration }) as const;
    const edit = (edits: Edits, duration: number) =>
      editAnimation(edits, 'a.asm', [frame(1)], () => [frame(duration)]);
    const changed = edit(NEW_HISTORY.edits, 5);
    expect([...findUnsaved(PROJECT, changed).files]).toEqual(['a.asm']);
    expect(edit(changed, 5)).toBe(changed);
    expect(findUnsaved(PROJECT, edit(changed, 1)).files.size).toBe(0);
  });

  it('includes palettes, until they are as they were', () => {
    const original = [
      [0, 0, 0],
      [8, 8, 8],
    ] as const;
    const edit = (edits: Edits, red: number) =>
      editPalette(edits, 'a.pal', original, 1, [red, 8, 8]);
    const changed = edit(NEW_HISTORY.edits, 16);
    expect(changed.palettes.get('a.pal')?.current).toEqual([
      [0, 0, 0],
      [16, 8, 8],
    ]);
    expect([...findUnsaved(PROJECT, changed).files]).toEqual(['a.pal']);
    expect(edit(changed, 16)).toBe(changed);
    expect(findUnsaved(PROJECT, edit(changed, 8)).files.size).toBe(0);
  });

  it('includes images, until they are restored', () => {
    const original = Uint8Array.of(1);
    const replaced = replaceImage(NEW_HISTORY.edits, 'a.png', original, Uint8Array.of(2));
    expect([...findUnsaved(PROJECT, replaced).files]).toEqual(['a.png']);
    const restored = replaceImage(replaced, 'a.png', original, original);
    expect(findUnsaved(PROJECT, restored).files.size).toBe(0);
  });

  it('finds nothing once all is as it was', () => {
    const { edits } = change(change(NEW_HISTORY, paint(0, 9)), paint(0, 1));
    expect(findUnsaved(PROJECT, edits).files.size).toBe(0);
  });
});
