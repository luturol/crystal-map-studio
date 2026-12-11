import type { IndexedImage } from '@crystal-map-studio/assets';
import {
  lineCells,
  rectangleCells,
  regionCells,
  type Cell,
  type Color,
} from '@crystal-map-studio/core';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

import {
  clearBlock,
  contains,
  copyBlock,
  flipBlock,
  placeBlock,
  rectangleBetween,
  withColor,
  type PixelBlock,
  type Rectangle,
} from './pixels';
import { nextStroke } from './stroke';

const MIN_ZOOM = 1;
const MAX_ZOOM = 32;
const TILE = 8;

const TOOLS = [
  { id: 'pencil', label: 'Pencil', key: 'p' },
  { id: 'fill', label: 'Fill', key: 'f' },
  { id: 'line', label: 'Line', key: 'l' },
  { id: 'rectangle', label: 'Rectangle', key: 'r' },
  { id: 'pick', label: 'Pick', key: 'i' },
  { id: 'select', label: 'Select', key: 's' },
] as const;
type ToolId = (typeof TOOLS)[number]['id'];

/** Pixels that were moved or pasted, and what is below them. */
interface Floating {
  readonly base: Uint8Array;
  readonly block: PixelBlock;
  /** The whole image with them. If it is something else by now, they have landed. */
  readonly result: Uint8Array;
}

interface Drag {
  readonly tool: ToolId;
  readonly start: Cell;
  readonly stroke: number;
  /** For moving a selection. */
  readonly moving?: {
    readonly from: Rectangle;
    readonly lifted: Omit<Floating, 'result'>;
  };
}

/** Survives choosing another image, so that it can be pasted there. */
let clipboard: PixelBlock | undefined;

export interface PixelEditorProps {
  readonly name: string;
  readonly image: IndexedImage;
  /** The four colors at a place in the image. */
  readonly colorsAt: (cell: Cell) => readonly Color[];
  /** Whether color 0 is see-through in the game. */
  readonly isTransparent: boolean;
  /** The row of an earlier frame that a row can be drawn over, if any. */
  readonly rowBefore?: (y: number) => number | undefined;
  readonly color: number;
  readonly onColorChange: (color: number) => void;
  /** Edits with the same stroke are undone together. */
  readonly onEdit: (edit: (pixels: Uint8Array) => Uint8Array, stroke: number) => void;
}

export function PixelEditor({
  name,
  image,
  colorsAt,
  isTransparent,
  rowBefore,
  color,
  onColorChange,
  onEdit,
}: PixelEditorProps) {
  const { width, height, pixels } = image;
  const [tool, setTool] = useState<ToolId>('pencil');
  const [zoom, setZoom] = useState(() =>
    Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.floor(448 / width))),
  );
  const [grid, setGrid] = useState(true);
  const [ghost, setGhost] = useState(false);
  const ghostRow = ghost ? rowBefore : undefined;
  const [cursor, setCursor] = useState<Cell>();
  const [drag, setDrag] = useState<Drag>();
  const [selection, setSelection] = useState<Rectangle>();
  const [floating, setFloating] = useState<Floating>();
  const lastCell = useRef<Cell>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);

  const isInside = (cell: Cell) => contains({ x: 0, y: 0, width, height }, cell);
  const clamp = ({ x, y }: Cell): Cell => ({
    x: Math.max(0, Math.min(width - 1, x)),
    y: Math.max(0, Math.min(height - 1, y)),
  });

  // Lines and rectangles are drawn once they are finished, and until then only shown.
  const shown = useMemo(() => {
    if (!drag || !cursor) return pixels;
    const cells =
      drag.tool === 'line'
        ? lineCells(drag.start, cursor)
        : drag.tool === 'rectangle'
          ? rectangleCells(drag.start, cursor)
          : undefined;
    return cells ? withColor({ width, height, pixels }, cells, color) : pixels;
  }, [drag, cursor, pixels, width, height, color]);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const data = new ImageData(width, height);
    shown.forEach((number, index) => {
      const cell = { x: index % width, y: Math.floor(index / width) };
      const [red, green, blue] = colorsAt(cell)[number] ?? [0, 0, 0];
      const alpha = isTransparent && number === 0 ? 0 : 255;
      const row = number === 0 ? ghostRow?.(cell.y) : undefined;
      const before = row === undefined ? 0 : (shown[row * width + cell.x] ?? 0);
      if (row !== undefined && before !== 0) {
        // Faint, so that it is not taken for what is drawn.
        const shade = colorsAt({ x: cell.x, y: row })[before] ?? [0, 0, 0];
        const faint = shade.map((channel) => Math.round(channel * 0.3 + 255 * 0.7));
        data.data.set([...faint, 255], index * 4);
      } else data.data.set([red, green, blue, alpha], index * 4);
    });
    context.putImageData(data, 0, 0);
  }, [shown, width, height, colorsAt, isTransparent, ghostRow]);

  const draw = (cells: readonly Cell[], stroke: number) => {
    onEdit(
      (current) => withColor({ width, height, pixels: current }, cells, color),
      stroke,
    );
  };

  /** Takes the selection off the image, unless it is already. */
  const lift = (area: Rectangle): Omit<Floating, 'result'> =>
    floating?.result === pixels
      ? floating
      : {
          base: clearBlock(image, area),
          block: copyBlock(image, area),
        };
  const put = ({ base, block }: Omit<Floating, 'result'>, at: Cell, stroke: number) => {
    const result = placeBlock({ width, height, pixels: base }, block, at);
    onEdit(() => result, stroke);
    setFloating({ base, block, result });
    setSelection({ x: at.x, y: at.y, width: block.width, height: block.height });
  };
  const flip = (direction: 'sideways' | 'over') => {
    if (!selection) return;
    const { base, block } = lift(selection);
    put({ base, block: flipBlock(block, direction) }, selection, nextStroke());
  };
  const copy = () => {
    if (selection) {
      clipboard =
        floating?.result === pixels ? floating.block : copyBlock(image, selection);
    }
  };
  const clear = () => {
    if (!selection) return;
    const area = selection;
    const base = floating?.result === pixels ? floating.base : undefined;
    onEdit(
      (current) => base ?? clearBlock({ width, height, pixels: current }, area),
      nextStroke(),
    );
    setFloating(undefined);
  };
  const paste = () => {
    if (!clipboard) return;
    setTool('select');
    put(
      { base: pixels, block: clipboard },
      selection ? { x: selection.x, y: selection.y } : { x: 0, y: 0 },
      nextStroke(),
    );
  };
  const choose = (next: ToolId) => {
    setTool(next);
    setDrag(undefined);
    if (next !== 'select') {
      setSelection(undefined);
      setFloating(undefined);
    }
  };

  /** Starts using a tool. Returns whether it goes on until it is finished. */
  const begin = (cell: Cell, withTool: ToolId, byKeyboard = false): boolean => {
    const stroke = nextStroke();
    switch (withTool) {
      case 'pick':
        onColorChange(pixels[cell.y * width + cell.x] ?? 0);
        return false;
      case 'fill':
        draw(regionCells(pixels, { width, height }, cell), stroke);
        return false;
      case 'pencil':
        draw([cell], stroke);
        if (byKeyboard) return false;
        break;
      case 'select':
        if (!byKeyboard && selection && contains(selection, cell)) {
          const moving = { from: selection, lifted: lift(selection) };
          setDrag({ tool: withTool, start: cell, stroke, moving });
          return true;
        }
        setFloating(undefined);
        setSelection(rectangleBetween(cell, cell));
        break;
      case 'line':
      case 'rectangle':
        break;
    }
    lastCell.current = cell;
    setDrag({ tool: withTool, start: cell, stroke });
    return true;
  };
  const move = (exact: Cell) => {
    if (drag?.tool === 'pencil') {
      const from = lastCell.current ?? exact;
      if (from.x !== exact.x || from.y !== exact.y) {
        draw(lineCells(from, exact), drag.stroke);
        lastCell.current = exact;
      }
    }
    if (drag?.moving) {
      const { from, lifted } = drag.moving;
      const at = {
        x: from.x + exact.x - drag.start.x,
        y: from.y + exact.y - drag.start.y,
      };
      if (at.x !== selection?.x || at.y !== selection.y) put(lifted, at, drag.stroke);
    } else if (drag?.tool === 'select') {
      setSelection(rectangleBetween(drag.start, clamp(exact)));
    }
  };
  const finish = (cell: Cell) => {
    if (drag?.tool === 'line') draw(lineCells(drag.start, cell), drag.stroke);
    if (drag?.tool === 'rectangle') draw(rectangleCells(drag.start, cell), drag.stroke);
    setDrag(undefined);
  };

  const cellAt = ({ clientX, clientY }: PointerEvent): Cell => {
    const box = canvas.current?.getBoundingClientRect();
    return {
      x: Math.floor((clientX - (box?.left ?? 0)) / zoom),
      y: Math.floor((clientY - (box?.top ?? 0)) / zoom),
    };
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Touch scrolls the image instead.
    if (event.pointerType === 'touch' || drag) return;
    if (event.button !== 0 && event.button !== 2) return;
    const cell = cellAt(event);
    if (!isInside(cell) && !(selection && contains(selection, cell))) return;
    setCursor(clamp(cell));
    if (begin(cell, event.button === 2 ? 'pick' : tool)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const exact = cellAt(event);
    move(exact);
    if (drag || isInside(exact)) setCursor(clamp(exact));
  };

  const onDrawingKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const arrows: Partial<Record<string, Cell>> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const arrow = arrows[event.key];
    if (arrow && tool === 'select' && selection && !drag) {
      const at = { x: selection.x + arrow.x, y: selection.y + arrow.y };
      put(lift(selection), at, nextStroke());
    } else if (arrow) {
      const next = cursor
        ? clamp({ x: cursor.x + arrow.x, y: cursor.y + arrow.y })
        : { x: 0, y: 0 };
      setCursor(next);
      if (drag?.tool === 'select') setSelection(rectangleBetween(drag.start, next));
    } else if (event.key === 'Enter' || event.key === ' ') {
      const cell = cursor ?? { x: 0, y: 0 };
      if (!cursor) setCursor(cell);
      if (drag) finish(cell);
      else begin(cell, tool, true);
    } else return;
    event.preventDefault();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.matches('select, input:not([type="checkbox"])')) return;
    const key = event.key.toLowerCase();
    if (event.altKey) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.shiftKey) return;
      if (key === 'c') copy();
      else if (key === 'v') paste();
      else if (key === 'x') {
        copy();
        clear();
      } else return;
      event.preventDefault();
      return;
    }
    const chosen = TOOLS.find((candidate) => candidate.key === key);
    if (/^[1-4]$/.test(key)) onColorChange(Number(key) - 1);
    else if (key === '+' || key === '=') setZoom(Math.min(MAX_ZOOM, zoom + 1));
    else if (key === '-') setZoom(Math.max(MIN_ZOOM, zoom - 1));
    else if (key === 'delete' || key === 'backspace') clear();
    else if (key === 'escape') {
      setDrag(undefined);
      setSelection(undefined);
      setFloating(undefined);
    } else if (chosen) choose(chosen.id);
  };

  return (
    <div className="map-editor" onKeyDown={onKeyDown}>
      <div className="map-toolbar">
        <div className="map-tools" role="group" aria-label="Drawing tools">
          {TOOLS.map(({ id, label, key }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              title={`${label} (${key.toUpperCase()})`}
              onClick={() => {
                choose(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="map-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => {
              setZoom(zoom - 1);
            }}
          >
            −
          </button>
          <output>{zoom}×</output>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => {
              setZoom(zoom + 1);
            }}
          >
            +
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={grid}
            onChange={({ target }) => {
              setGrid(target.checked);
            }}
          />
          Grid
        </label>
        {rowBefore && (
          <label>
            <input
              type="checkbox"
              checked={ghost}
              onChange={({ target }) => {
                setGhost(target.checked);
              }}
            />
            Show the frame before
          </label>
        )}
        {tool === 'select' && (
          <>
            <button
              type="button"
              className="cms-link"
              disabled={!selection}
              onClick={() => {
                flip('sideways');
              }}
            >
              Flip sideways
            </button>
            <button
              type="button"
              className="cms-link"
              disabled={!selection}
              onClick={() => {
                flip('over');
              }}
            >
              Flip over
            </button>
          </>
        )}
        <span className="map-pointer pixel-pointer" aria-live="polite">
          {cursor && `${cursor.x}, ${cursor.y}`}
        </span>
      </div>
      <div
        className="map-viewport"
        role="group"
        aria-label="Drawing"
        tabIndex={0}
        onKeyDown={onDrawingKeyDown}
      >
        <div
          className="map-image"
          style={{ width: width * zoom, height: height * zoom }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => {
            if (drag) finish(clamp(cellAt(event)));
          }}
          onPointerCancel={() => {
            setDrag(undefined);
          }}
          onPointerLeave={() => {
            if (!drag) setCursor(undefined);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
        >
          <canvas
            ref={canvas}
            width={width}
            height={height}
            role="img"
            aria-label={name}
          />
          {grid && (
            <div
              className="map-grid"
              style={{ backgroundSize: `${TILE * zoom}px ${TILE * zoom}px` }}
            />
          )}
          {selection && (
            <div
              className="pixel-selection"
              style={{
                left: selection.x * zoom,
                top: selection.y * zoom,
                width: selection.width * zoom,
                height: selection.height * zoom,
              }}
            />
          )}
          {cursor && zoom >= 4 && (
            <div
              className="pixel-cursor"
              style={{
                left: cursor.x * zoom,
                top: cursor.y * zoom,
                width: zoom,
                height: zoom,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
