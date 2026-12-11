import type { Cell, Warp } from '@crystal-map-studio/core';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

export interface WarpMarkersProps {
  readonly warps: readonly Warp[];
  readonly selected: number | undefined;
  /** The width of a step on screen. */
  readonly stepSize: number;
  readonly onSelect: (index: number) => void;
  /** Moves with the same stroke are undone together. */
  readonly onMove: (index: number, position: Cell, stroke: number) => void;
  readonly newStroke: () => number;
}

const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Warps on the map, which can be dragged or moved with the arrow keys. */
export function WarpMarkers({
  warps,
  selected,
  stepSize,
  onSelect,
  onMove,
  newStroke,
}: WarpMarkersProps) {
  const drag = useRef<{ stroke: number; x: number; y: number; position: Cell }>(
    undefined,
  );

  const onKeyDown = (event: KeyboardEvent, index: number, { position }: Warp) => {
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(index);
    onMove(index, { x: position.x + arrow[0], y: position.y + arrow[1] }, newStroke());
  };
  const onPointerMove = (event: PointerEvent, index: number, { position }: Warp) => {
    const start = drag.current;
    if (!start) return;
    const x = start.position.x + Math.round((event.clientX - start.x) / stepSize);
    const y = start.position.y + Math.round((event.clientY - start.y) / stepSize);
    if (x !== position.x || y !== position.y) onMove(index, { x, y }, start.stroke);
  };

  return warps.map((warp, index) => (
    <button
      key={index}
      type="button"
      className="warp"
      aria-label={`Warp ${index + 1} to ${warp.destination}`}
      aria-pressed={index === selected}
      style={{
        left: warp.position.x * stepSize,
        top: warp.position.y * stepSize,
        width: stepSize,
        height: stepSize,
        fontSize: Math.min(16, stepSize * 0.6),
      }}
      onKeyDown={(event) => {
        onKeyDown(event, index, warp);
      }}
      onClick={() => {
        onSelect(index);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.button !== 0) return;
        onSelect(index);
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          stroke: newStroke(),
          x: event.clientX,
          y: event.clientY,
          position: warp.position,
        };
      }}
      onPointerMove={(event) => {
        onPointerMove(event, index, warp);
      }}
      onPointerUp={() => {
        drag.current = undefined;
      }}
      onPointerCancel={() => {
        drag.current = undefined;
      }}
    >
      {index + 1}
    </button>
  ));
}
