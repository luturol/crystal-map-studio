// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import { readConnections, readScriptedWarps, readWarps } from './links';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));

describe('readWarps', () => {
  it('reads warps in order', () => {
    const text = `
	def_warp_events
	warp_event  6,  3, ELMS_LAB, 1 ; door
	warp_event 13, $5, ROOM, -1
`;
    expect(readWarps(parse(text))).toEqual([
      { position: { x: 6, y: 3 }, destination: 'ELMS_LAB', destinationWarp: 1 },
      { position: { x: 13, y: 5 }, destination: 'ROOM', destinationWarp: -1 },
    ]);
  });

  it.each([
    ['a position that is not a number', '\tdef_warp_events\n\twarp_event X, 3, A, 1\n'],
    [
      'a warp number that is not a number',
      '\tdef_warp_events\n\twarp_event 1, 3, A, N\n',
    ],
    ['a missing argument', '\tdef_warp_events\n\twarp_event 1, 3, A\n'],
    ['a condition', '\tdef_warp_events\nIF X\n\twarp_event 1, 3, A, 1\nENDC\n'],
    ['no list', '\twarp_event 1, 3, A, 1\n'],
    ['two lists', '\tdef_warp_events\n\tdef_warp_events\n'],
  ])('gives up on %s', (_, text) => {
    expect(readWarps(parse(text))).toBeUndefined();
  });
});

describe('readScriptedWarps', () => {
  it('finds elevators and redirected warps', () => {
    const text = '\televfloor FLOOR_1F, 4, SHOP\n\twarpmod 2, SHIP\n\twarp SHIP, 3, 4\n';
    expect(readScriptedWarps(parse(text), 'x.asm')).toEqual([
      { mapId: 'SHOP', warp: 4, path: 'x.asm', line: 1 },
      { mapId: 'SHIP', warp: 2, path: 'x.asm', line: 2 },
    ]);
  });
});

describe('readConnections', () => {
  it('reads both forms', () => {
    const text = `
	map_attributes A, A_ID, $05
	connection north, B, B_ID, -18
	connection east, C, C_ID, 2, 5, 9
	map_attributes D, D_ID, $05
`;
    expect([...readConnections(parse(text))]).toEqual([
      [
        'A_ID',
        [
          { direction: 'north', mapId: 'B_ID', offset: -18 },
          { direction: 'east', mapId: 'C_ID', offset: -3 },
        ],
      ],
      ['D_ID', []],
    ]);
  });

  it.each([
    'connection up, B, B_ID, 0',
    'connection north, B, B_ID, OFFSET',
    'connection north, B, B_ID',
    'connection north, B, B_ID, 1, X, 2',
  ])('gives up on %s', (line) => {
    const text = `\tmap_attributes A, A_ID, 0\n\t${line}\n\tconnection west, B, B_ID, 0\n`;
    expect(readConnections(parse(text)).get('A_ID')).toBeUndefined();
  });
});
