// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  applyChanges,
  brushChanges,
  createBlockDocument,
  isModified,
  lineCells,
  pickBrush,
  rectangleCells,
  redo,
  regionCells,
  stampCells,
  undo,
} from './blockEditing';

const start = () =>
  createBlockDocument(Uint8Array.from([1, 2, 3, 4]), { width: 2, height: 2 });
const change = (...pairs: [number, number][]) => new Map(pairs);
const text = (cells: { x: number; y: number }[]) =>
  cells.map(({ x, y }) => `${x},${y}`).toSorted();

describe('block documents', () => {
  it('undoes and redoes an edit, leaving the original alone', () => {
    const edited = applyChanges(start(), change([0, 9], [2, 8]), 1);
    expect([...edited.blocks]).toEqual([9, 2, 8, 4]);
    expect([...edited.original]).toEqual([1, 2, 3, 4]);
    expect(isModified(edited)).toBe(true);
    const undone = undo(edited);
    expect([...undone.blocks]).toEqual([1, 2, 3, 4]);
    expect(isModified(undone)).toBe(false);
    expect([...redo(undone).blocks]).toEqual([9, 2, 8, 4]);
  });

  it('undoes a whole stroke at once, even where it crossed itself', () => {
    let document = applyChanges(start(), change([0, 9]), 1);
    document = applyChanges(document, change([0, 8], [1, 8]), 1);
    document = applyChanges(document, change([3, 7]), 2);
    document = undo(document);
    expect([...document.blocks]).toEqual([8, 8, 3, 4]);
    expect([...undo(document).blocks]).toEqual([1, 2, 3, 4]);
    expect([...redo(undo(document)).blocks]).toEqual([8, 8, 3, 4]);
  });

  it('forgets what was undone after a new edit', () => {
    const document = applyChanges(
      undo(applyChanges(start(), change([0, 9]), 1)),
      change([1, 9]),
      2,
    );
    expect(redo(document)).toBe(document);
  });

  it('ignores edits that change nothing or are outside the file', () => {
    const document = start();
    expect(applyChanges(document, change([0, 1], [4, 9], [-1, 9]), 1)).toBe(document);
    expect(undo(document)).toBe(document);
  });

  it('is unmodified when painted back to how it was', () => {
    const document = applyChanges(start(), change([0, 9]), 1);
    expect(isModified(applyChanges(document, change([0, 1]), 2))).toBe(false);
  });
});

describe('shapes', () => {
  it('draws lines without gaps', () => {
    expect(text(lineCells({ x: 3, y: 0 }, { x: 0, y: 1 }))).toEqual([
      '0,1',
      '1,1',
      '2,0',
      '3,0',
    ]);
    expect(text(lineCells({ x: 1, y: 1 }, { x: 1, y: 1 }))).toEqual(['1,1']);
  });

  it('finds rectangles from any corners', () => {
    expect(text(rectangleCells({ x: 1, y: 1 }, { x: 0, y: 0 }))).toEqual([
      '0,0',
      '0,1',
      '1,0',
      '1,1',
    ]);
  });

  it('finds connected regions, without wrapping at the edges', () => {
    // 5 5 1
    // 1 5 5
    // 5 1 1
    const blocks = Uint8Array.from([5, 5, 1, 1, 5, 5, 5, 1, 1]);
    expect(text(regionCells(blocks, { width: 3, height: 3 }, { x: 0, y: 0 }))).toEqual([
      '0,0',
      '1,0',
      '1,1',
      '2,1',
    ]);
  });
});

describe('brushes', () => {
  const map = { width: 3, height: 2 };
  const brush = { width: 2, height: 1, blocks: [7, 8] };

  it('repeats from the origin, in every direction, and stays on the map', () => {
    const cells = rectangleCells({ x: -1, y: 0 }, { x: 3, y: 0 });
    expect([...brushChanges(brush, map, cells, { x: 1, y: 0 })]).toEqual([
      [0, 8],
      [1, 7],
      [2, 8],
    ]);
  });

  it('moves by its own size during a stroke', () => {
    const at = (x: number) => text(stampCells(brush, { x, y: 0 }, { x: 4, y: 0 }));
    expect(at(5)).toEqual(['4,0', '5,0']);
    expect(at(6)).toEqual(['6,0', '7,0']);
    expect(at(3)).toEqual(['2,0', '3,0']);
  });

  it('can be picked from a map', () => {
    const blocks = Uint8Array.from([1, 2, 3, 4, 5, 6]);
    expect(pickBrush(blocks, map, { x: 2, y: 1 }, { x: 1, y: 0 })).toEqual({
      width: 2,
      height: 2,
      blocks: [2, 3, 5, 6],
    });
  });
});
