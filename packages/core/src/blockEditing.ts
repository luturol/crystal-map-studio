import { resizeBlocks, resizedSize, type Margins } from './resizing';

/** A position on a map, in blocks. */
export interface Cell {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle of blocks to paint with. */
export interface Brush extends Size {
  /** Row by row. */
  readonly blocks: readonly number[];
}

/** New block numbers, by index into a block file. */
export type BlockChanges = ReadonlyMap<number, number>;

interface BlockEdit {
  /** Edits with the same stroke become one step to undo. */
  readonly stroke: number;
  readonly before: BlockChanges;
  readonly after: BlockChanges;
}

interface Shape {
  readonly blocks: Uint8Array;
  readonly size: Size;
  readonly offset: Cell;
}

interface ResizeEdit {
  readonly before: Shape;
  readonly after: Shape;
}

type Edit = BlockEdit | ResizeEdit;

/** One block file being edited. Never changed in place. */
export interface BlockDocument {
  /** As in the project's file. */
  readonly original: Uint8Array;
  readonly blocks: Uint8Array;
  readonly originalSize: Size;
  /** Identical to `originalSize` unless it was resized. */
  readonly size: Size;
  /** How far resizing has moved the original blocks. */
  readonly offset: Cell;
  readonly undoable: readonly Edit[];
  readonly redoable: readonly Edit[];
}

export const createBlockDocument = (original: Uint8Array, size: Size): BlockDocument => ({
  original,
  blocks: original,
  originalSize: size,
  size,
  offset: { x: 0, y: 0 },
  undoable: [],
  redoable: [],
});

export const isModified = ({
  original,
  blocks,
  originalSize,
  size,
  offset,
}: BlockDocument): boolean =>
  size.width !== originalSize.width ||
  size.height !== originalSize.height ||
  offset.x !== 0 ||
  offset.y !== 0 ||
  blocks.some((block, index) => block !== original[index]);

function withBlocks(blocks: Uint8Array, changes: BlockChanges): Uint8Array {
  const next = blocks.slice();
  for (const [index, block] of changes) next[index] = block;
  return next;
}

export function applyChanges(
  document: BlockDocument,
  changes: BlockChanges,
  stroke: number,
): BlockDocument {
  const { blocks, undoable } = document;
  const real = [...changes].filter(
    ([index, block]) => index in blocks && blocks[index] !== block,
  );
  if (real.length === 0) return document;

  const last = undoable.at(-1);
  const merged = last && 'stroke' in last && last.stroke === stroke ? last : undefined;
  const before = new Map(merged?.before);
  const after = new Map(merged?.after);
  for (const [index, block] of real) {
    if (!before.has(index)) before.set(index, blocks[index] ?? 0);
    after.set(index, block);
  }
  return {
    ...document,
    blocks: withBlocks(blocks, new Map(real)),
    undoable: [...(merged ? undoable.slice(0, -1) : undoable), { stroke, before, after }],
    redoable: [],
  };
}

export function resize(
  document: BlockDocument,
  margins: Margins,
  fill: number,
): BlockDocument {
  const { blocks, size, offset, undoable } = document;
  const before: Shape = { blocks, size, offset };
  const after: Shape = {
    blocks: resizeBlocks(blocks, size, margins, fill),
    size: resizedSize(size, margins),
    offset: { x: offset.x + margins.left, y: offset.y + margins.top },
  };
  return {
    ...document,
    ...after,
    undoable: [...undoable, { before, after }],
    redoable: [],
  };
}

function change(document: BlockDocument, to: BlockChanges | Shape): Partial<Shape> {
  return 'blocks' in to ? to : { blocks: withBlocks(document.blocks, to) };
}

export function undo(document: BlockDocument): BlockDocument {
  const edit = document.undoable.at(-1);
  if (!edit) return document;
  return {
    ...document,
    ...change(document, edit.before),
    undoable: document.undoable.slice(0, -1),
    redoable: [...document.redoable, edit],
  };
}

export function redo(document: BlockDocument): BlockDocument {
  const edit = document.redoable.at(-1);
  if (!edit) return document;
  return {
    ...document,
    ...change(document, edit.after),
    undoable: [...document.undoable, edit],
    redoable: document.redoable.slice(0, -1),
  };
}

/** Every cell on the straight line between two, with both ends. */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const part = steps === 0 ? 0 : step / steps;
    return {
      x: Math.round(from.x + (to.x - from.x) * part),
      y: Math.round(from.y + (to.y - from.y) * part),
    };
  });
}

/** Every cell of the rectangle between two corners, in any order. */
export function rectangleCells(a: Cell, b: Cell): Cell[] {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const width = Math.abs(a.x - b.x) + 1;
  const height = Math.abs(a.y - b.y) + 1;
  return Array.from({ length: width * height }, (_, index) => ({
    x: left + (index % width),
    y: top + Math.floor(index / width),
  }));
}

/** The connected cells, not diagonally, that hold the same block as `start`. */
export function regionCells(blocks: Uint8Array, map: Size, start: Cell): Cell[] {
  const at = ({ x, y }: Cell) => blocks[y * map.width + x];
  const block = at(start);
  const seen = new Set<number>();
  const cells: Cell[] = [];
  const queue = [start];
  for (let cell = queue.pop(); cell; cell = queue.pop()) {
    const { x, y } = cell;
    const index = y * map.width + x;
    const inside = x >= 0 && y >= 0 && x < map.width && y < map.height;
    if (!inside || seen.has(index) || at(cell) !== block) continue;
    seen.add(index);
    cells.push(cell);
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return cells;
}

/** Fills cells with the brush, repeated so that its top left corner is at `origin`. */
export function brushChanges(
  brush: Brush,
  map: Size,
  cells: readonly Cell[],
  origin: Cell,
): Map<number, number> {
  const wrap = (value: number, size: number) => ((value % size) + size) % size;
  const changes = new Map<number, number>();
  for (const { x, y } of cells) {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
    const column = wrap(x - origin.x, brush.width);
    const row = wrap(y - origin.y, brush.height);
    const block = brush.blocks[row * brush.width + column];
    if (block !== undefined) changes.set(y * map.width + x, block);
  }
  return changes;
}

/**
 * The cells the brush covers when its top left corner is at `cell`. During a stroke,
 * it moves by its own size, so that its copies line up.
 */
export function stampCells(brush: Size, cell: Cell, origin: Cell): Cell[] {
  const snap = (value: number, start: number, size: number) =>
    start + Math.floor((value - start) / size) * size;
  const x = snap(cell.x, origin.x, brush.width);
  const y = snap(cell.y, origin.y, brush.height);
  return rectangleCells({ x, y }, { x: x + brush.width - 1, y: y + brush.height - 1 });
}

/** Copies part of a map as a brush. Missing blocks become 0. */
export function pickBrush(blocks: Uint8Array, map: Size, a: Cell, b: Cell): Brush {
  const cells = rectangleCells(a, b);
  return {
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
    blocks: cells.map(({ x, y }) => blocks[y * map.width + x] ?? 0),
  };
}
