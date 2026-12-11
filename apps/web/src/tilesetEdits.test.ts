import { describe, expect, it } from 'vitest';

import {
  changedTilesetFiles,
  editTilesetFile,
  NO_TILESET_EDITS,
  tilesetOverrides,
  withNewBlock,
  withNewCollision,
  withTile,
  withValue,
} from './tilesetEdits';

const block = (tile: number) => Array<number>(16).fill(tile);
const FILE = {
  kind: 'metatiles',
  path: 'a.bin',
  original: Uint8Array.from([...block(1), ...block(2)]),
} as const;

describe('tileset edits', () => {
  it('change a file, and find that it changed', () => {
    const edits = editTilesetFile(NO_TILESET_EDITS, FILE, (m) => withTile(m, 17, 9));
    expect(tilesetOverrides(edits).metatiles.get('a.bin')?.[17]).toBe(9);
    expect(FILE.original[17]).toBe(2);
    expect(changedTilesetFiles(edits)).toEqual(['a.bin']);
    const back = editTilesetFile(edits, FILE, (m) => withTile(m, 17, 2));
    expect(changedTilesetFiles(back)).toEqual([]);
  });

  it('ignore what changes nothing', () => {
    const same = editTilesetFile(NO_TILESET_EDITS, FILE, (m) => withTile(m, 0, 1));
    expect(same).toBe(NO_TILESET_EDITS);
    const list = ['a', 'b'];
    expect(withValue(list, 1, 'b')).toBe(list);
    expect(withValue(list, 1, 'c')).toEqual(['a', 'c']);
  });

  it('keep kinds of files apart', () => {
    const edits = editTilesetFile(
      editTilesetFile(NO_TILESET_EDITS, FILE, (m) => withTile(m, 0, 9)),
      { kind: 'paletteMaps', path: 'p.asm', original: [0, 1] },
      (list) => withValue(list, 0, 5),
    );
    expect(changedTilesetFiles(edits)).toEqual(['a.bin', 'p.asm']);
    expect(tilesetOverrides(edits).paletteMaps.get('p.asm')).toEqual([5, 1]);
  });
});

describe('new blocks', () => {
  it('copy another block', () => {
    expect([...withNewBlock(FILE.original, 1)]).toEqual([
      ...block(1),
      ...block(2),
      ...block(2),
    ]);
  });

  it('copy its collision, unless there is some already', () => {
    const collision = ['A', 'A', 'A', 'A', 'B', 'C', 'D', 'E'];
    expect(withNewCollision(collision, 2, 1).slice(8)).toEqual(['B', 'C', 'D', 'E']);
    expect(withNewCollision(collision, 1, 0)).toBe(collision);
  });
});
