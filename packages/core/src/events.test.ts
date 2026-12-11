// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { findEventProblems, NO_EVENTS, type Character, type MapEvents } from './events';
import { addEvent, changeEvent, deleteEvent, shiftLinks } from './links';
import type { GameMap } from './project';

const character = (x: number, y: number, extra: Partial<Character> = {}): Character => ({
  position: { x, y },
  name: undefined,
  sprite: 'SPRITE_LASS',
  movement: 'M',
  radiusX: '0',
  radiusY: '0',
  hourStart: '-1',
  hourEnd: '-1',
  palette: '0',
  type: 'T',
  sightRange: '0',
  script: 'S',
  flag: '-1',
  ...extra,
});
const sign = (x: number, y: number, script = 'S') => ({
  position: { x, y },
  type: 'T',
  script,
});
const map = (events: Partial<MapEvents> | undefined): GameMap => ({
  id: 'A',
  name: 'A',
  width: 5,
  height: 5,
  tilesetId: 'T',
  environment: 'TOWN',
  landmark: 'L',
  music: 'M',
  borderBlock: '$00',
  blocksPath: 'A.blk',
  warps: [],
  connections: [],
  events: events && { ...NO_EVENTS, ...events },
  script: undefined,
});

describe('editing events', () => {
  const maps = [map({ signs: [sign(1, 1), sign(2, 2)] })];

  it('adds, changes and deletes', () => {
    expect(addEvent(maps, 'A', 'signs', sign(3, 3)).get('A')?.events?.signs).toHaveLength(
      3,
    );
    expect(
      changeEvent(maps, 'A', 'signs', 1, { script: 'X' }).get('A')?.events?.signs,
    ).toEqual([sign(1, 1), sign(2, 2, 'X')]);
    expect(deleteEvent(maps, 'A', 'signs', 0).get('A')?.events?.signs).toEqual([
      sign(2, 2),
    ]);
    expect(addEvent(maps, 'A', 'characters', character(0, 0)).get('A')?.events).toEqual({
      characters: [character(0, 0)],
      signs: [sign(1, 1), sign(2, 2)],
      triggers: [],
    });
  });

  it('leaves alone what could not be read', () => {
    expect(addEvent([map(undefined)], 'A', 'signs', sign(0, 0)).size).toBe(0);
  });

  it('keeps events on the same ground when a map is resized', () => {
    const events = {
      characters: [character(2, 3)],
      signs: [sign(0, 0)],
      triggers: [{ position: { x: 4, y: 4 }, scene: 'S', script: 'S' }],
    };
    const margins = { left: 1, top: -1, right: 0, bottom: 0 };
    const after = shiftLinks([map(events)], ['A'], margins).get('A')?.events;
    expect(after?.characters[0]?.position).toEqual({ x: 4, y: 1 });
    expect(after?.signs[0]?.position).toEqual({ x: 2, y: -2 });
    expect(after?.triggers[0]?.position).toEqual({ x: 6, y: 2 });
  });
});

describe('findEventProblems', () => {
  const find = (events: Partial<MapEvents> | undefined) =>
    findEventProblems([map(events)], {
      maxCharacters: 2,
      sprites: new Map([['A', ['SPRITE_LASS']]]),
    }).map(({ message }) => message);

  it('accepts what is right, and what could not be read', () => {
    expect(find({ characters: [character(9, 9)], signs: [sign(0, 0)] })).toEqual([]);
    expect(find(undefined)).toEqual([]);
  });

  it.each([
    [{ signs: [sign(10, 0)] }, 'A: sign 1 is outside the map.'],
    [{ signs: [sign(0, -1)] }, 'A: sign 1 is outside the map.'],
    [{ signs: [sign(0, 0, ' ')] }, 'A: sign 1 has no script.'],
    [
      { triggers: [{ position: { x: 0, y: 0 }, scene: '', script: 'S' }] },
      'A: trigger 1 has no scene.',
    ],
    [
      { characters: [0, 1, 2].map((x) => character(x, 0)) },
      'A: it has 3 characters, but the game allows 2 on a map.',
    ],
    [
      { characters: [character(0, 0, { sprite: 'SPRITE_X' })] },
      'A: character 1 cannot look like SPRITE_X, because the outdoor maps of its group do not load it.',
    ],
  ])('finds %j', (events, message) => {
    expect(find(events)).toEqual([message]);
  });
});
