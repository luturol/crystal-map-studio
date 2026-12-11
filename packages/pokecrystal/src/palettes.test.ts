// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import { followSpecialPalettes, readColors, readPaletteGroups } from './palettes';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));

describe('readColors', () => {
  it('scales 5-bit channels to the full range', () => {
    expect(readColors(parse('\tRGB 00,31,16, 01,02,03 ; x\n\tRGB 31,31,31\n'))).toEqual([
      [0, 255, 132],
      [8, 16, 24],
      [255, 255, 255],
    ]);
  });
});

const ROUTINE = `
LoadSpecialMapPalette:
	ld a, [wMapTileset]
	cp TILESET_ICE
	jr z, .ice
	cp TILESET_MANSION
	jr z, .mansion
	jr .do_nothing

.ice
	ld a, [wEnvironment]
	and $7
	cp INDOOR
	jr z, .do_nothing
	call LoadIcePalette
	scf
	ret

.mansion
	call LoadMansionPalette
	scf
	ret

.do_nothing
	and a
	ret

LoadIcePalette:
	ld a, BANK(wBGPals1)
	ld de, wBGPals1
	ld hl, IcePalette
	ld bc, 8 palettes
	call FarCopyWRAM
	ret

LoadMansionPalette:
	ld de, wBGPals1 palette PAL_BG_ROOF
	ld hl, MansionPalette palette 8
	ld bc, 1 palettes
	call FarCopyWRAM
	ret
`;

describe('followSpecialPalettes', () => {
  const follow = (tileset: string, environment: string, routine = ROUTINE) =>
    followSpecialPalettes(parse(routine), tileset, environment);

  it('finds the palettes of a tileset', () => {
    expect(follow('TILESET_ICE', 'CAVE')).toEqual([
      { label: 'IcePalette', from: 0, to: undefined, count: 8 },
    ]);
    expect(follow('TILESET_MANSION', 'INDOOR')).toEqual([
      { label: 'MansionPalette', from: 8, to: 'PAL_BG_ROOF', count: 1 },
    ]);
  });

  it('finds none for other tilesets and environments', () => {
    expect(follow('TILESET_LAB', 'INDOOR')).toEqual([]);
    expect(follow('TILESET_ICE', 'INDOOR')).toEqual([]);
  });

  it.each([
    ['an unknown instruction', ROUTINE.replace('\tand $7', '\tsrl a')],
    ['an unknown condition', ROUTINE.replace('jr z, .ice', 'jr c, .ice')],
    ['an endless loop', 'LoadSpecialMapPalette:\n\tjr LoadSpecialMapPalette\n'],
    ['no such routine', 'Other:\n\tret\n'],
  ])('gives up on %s', (_, routine) => {
    expect(follow('TILESET_ICE', 'CAVE', routine)).toBeUndefined();
  });
});

describe('readPaletteGroups', () => {
  it.each([
    [
      'whole palettes on lines',
      '; morn\n\tRGB 1,2,3, 4,5,6 ; gray\n\tRGB 1,2,3, 4,5,6\n\n; day\n; fixed\n\tRGB 1,2,3, 4,5,6\n',
      [
        { heading: 'morn', label: 'gray', start: 0, count: 2 },
        { start: 2, count: 2 },
        { heading: 'day fixed', start: 4, count: 2 },
      ],
    ],
    [
      'one color to a line',
      '; gray\n\tRGB 1, 2, 3\n\tRGB 4, 5, 6\n\n\tRGB 1, 2, 3\n\tRGB 1, 2, 3\n; red\n\tRGB 4, 5, 6\n',
      [
        { heading: 'gray', start: 0, count: 2 },
        { start: 2, count: 2 },
        { heading: 'red', start: 4, count: 1 },
      ],
    ],
    [
      'palettes one after another',
      '\tRGB 1, 2, 3\n'.repeat(6),
      [
        { start: 0, count: 4 },
        { start: 4, count: 2 },
      ],
    ],
  ])('reads %s', (_, text, expected) => {
    expect(readPaletteGroups(parse(text))).toEqual(expected);
  });
});
