// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  applyChanges,
  createBlockDocument,
  isModified,
  redo,
  resize,
  undo,
} from './blockEditing';
import {
  countRemovedBlocks,
  eventsLeftOutside,
  resizeBlocks,
  resizedSize,
} from './resizing';

const SIZE = { width: 2, height: 2 };
const BLOCKS = Uint8Array.from([1, 2, 3, 4]);
const margins = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});

describe('resizeBlocks', () => {
  it('adds blocks on any side', () => {
    expect([...resizeBlocks(BLOCKS, SIZE, margins(1, 1, 0, 0), 9)]).toEqual([
      9, 9, 9, 9, 1, 2, 9, 3, 4,
    ]);
  });

  it('removes blocks from any side', () => {
    expect([...resizeBlocks(BLOCKS, SIZE, margins(-1, 0, 0, -1), 9)]).toEqual([2]);
    expect(countRemovedBlocks(SIZE, margins(-1, 0, 5, -1))).toBe(3);
  });

  it('keeps bytes after the end of the map', () => {
    const long = Uint8Array.from([1, 2, 3, 4, 77]);
    expect([...resizeBlocks(long, SIZE, margins(0, 0, 0, -1), 9)]).toEqual([1, 2, 77]);
  });
});

describe('eventsLeftOutside', () => {
  const event = (x: number, y: number) =>
    ({ kind: 'warp', position: { x, y }, line: 1 }) as const;

  it('finds only what resizing puts outside', () => {
    const events = [event(0, 0), event(3, 3), event(4, 0)];
    expect(eventsLeftOutside(events, SIZE, margins(0, 0, -1, 0))).toEqual([event(3, 3)]);
    expect(eventsLeftOutside(events, SIZE, margins(-1, 0, 1, 0))).toEqual([event(0, 0)]);
    expect(eventsLeftOutside(events, SIZE, margins(1, 1, 0, 0))).toEqual([]);
  });
});

describe('resizing a document', () => {
  it('undoes and redoes along with painting', () => {
    const grow = margins(1, 0, 0, 0);
    let document = applyChanges(createBlockDocument(BLOCKS, SIZE), new Map([[0, 8]]), 1);
    document = resize(document, grow, 9);
    expect(document.size).toEqual(resizedSize(SIZE, grow));
    expect(document.offset).toEqual({ x: 1, y: 0 });
    document = applyChanges(document, new Map([[0, 7]]), 2);
    expect([...document.blocks]).toEqual([7, 8, 2, 9, 3, 4]);

    const undone = undo(undo(document));
    expect([undone.size, undone.offset]).toEqual([SIZE, { x: 0, y: 0 }]);
    expect([...undone.blocks]).toEqual([8, 2, 3, 4]);
    expect([...redo(redo(undone)).blocks]).toEqual([7, 8, 2, 9, 3, 4]);
    expect(isModified(undo(undone))).toBe(false);
  });

  it('counts as modified even where every block matches', () => {
    const same = createBlockDocument(Uint8Array.from([5, 5]), { width: 2, height: 1 });
    const document = resize(
      resize(same, margins(0, 0, -1, 0), 5),
      margins(1, 0, 0, 0),
      5,
    );
    expect([...document.blocks]).toEqual([5, 5]);
    expect(isModified(document)).toBe(true);
  });
});
