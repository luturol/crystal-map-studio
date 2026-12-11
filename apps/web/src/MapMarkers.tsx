import type { Cell } from '@crystal-map-studio/core';
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export interface Marker {
  readonly id: string;
  readonly label: string;
  readonly className: string;
  /** In steps. */
  readonly position: Cell;
  readonly content: ReactNode;
}

export interface MapMarkersProps {
  readonly markers: readonly Marker[];
  readonly selectedId: string | undefined;
  /** The width of a step on screen. */
  readonly stepSize: number;
  readonly onSelect: (id: string) => void;
  /** Moves with the same stroke are undone together. */
  readonly onMove: (id: string, position: Cell, stroke: number) => void;
  readonly newStroke: () => number;
}

const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** What is placed on a map. Markers can be dragged or moved with the arrow keys. */
export function MapMarkers({
  markers,
  selectedId,
  stepSize,
  onSelect,
  onMove,
  newStroke,
}: MapMarkersProps) {
  const drag = useRef<{ stroke: number; x: number; y: number; position: Cell }>(
    undefined,
  );

  const onKeyDown = (event: KeyboardEvent, { id, position }: Marker) => {
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(id);
    onMove(id, { x: position.x + arrow[0], y: position.y + arrow[1] }, newStroke());
  };
  const onPointerMove = (event: PointerEvent, { id, position }: Marker) => {
    const start = drag.current;
    if (!start) return;
    const x = start.position.x + Math.round((event.clientX - start.x) / stepSize);
    const y = start.position.y + Math.round((event.clientY - start.y) / stepSize);
    if (x !== position.x || y !== position.y) onMove(id, { x, y }, start.stroke);
  };

  return markers.map((marker) => (
    <button
      key={marker.id}
      type="button"
      className={`marker ${marker.className}`}
      aria-label={marker.label}
      title={marker.label}
      aria-pressed={marker.id === selectedId}
      style={{
        left: marker.position.x * stepSize,
        top: marker.position.y * stepSize,
        width: stepSize,
        height: stepSize,
        fontSize: Math.min(16, stepSize * 0.6),
      }}
      onKeyDown={(event) => {
        onKeyDown(event, marker);
      }}
      onClick={() => {
        onSelect(marker.id);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.button !== 0) return;
        onSelect(marker.id);
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          stroke: newStroke(),
          x: event.clientX,
          y: event.clientY,
          position: marker.position,
        };
      }}
      onPointerMove={(event) => {
        onPointerMove(event, marker);
      }}
      onPointerUp={() => {
        drag.current = undefined;
      }}
      onPointerCancel={() => {
        drag.current = undefined;
      }}
    >
      {marker.content}
    </button>
  ));
}
