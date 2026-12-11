import type { Brush, EventKind, TimeOfDay } from '@crystal-map-studio/core';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

export const TOOLS = [
  { id: 'paint', label: 'Paint', key: 'p' },
  { id: 'fill', label: 'Fill', key: 'f' },
  { id: 'rectangle', label: 'Rectangle', key: 'r' },
  { id: 'pick', label: 'Pick', key: 'i' },
  { id: 'warps', label: 'Warps', key: 'w' },
  { id: 'events', label: 'Events', key: 'e' },
  { id: 'connections', label: 'Connections', key: 'n' },
] as const;

export type ToolId = (typeof TOOLS)[number]['id'];

/** Block numbers mean nothing in another tileset. */
export interface TilesetBrush extends Brush {
  readonly tilesetId: string;
}

export interface MapViewOptions {
  readonly tool: ToolId;
  readonly brush?: TilesetBrush;
  /** Screen pixels per map pixel. Whole numbers only. */
  readonly zoom: number;
  readonly grid: boolean;
  readonly collision: boolean;
  /** The edges of connected maps. Always shown while editing connections. */
  readonly surroundings: boolean;
  readonly selectedEvent?:
    | { readonly mapId: string; readonly kind: EventKind; readonly index: number }
    | undefined;
  readonly selectedWarp?: { readonly mapId: string; readonly index: number } | undefined;
  /** For maps that follow the clock. */
  readonly time: TimeOfDay;
  /** For maps that are dark until the player uses Flash. */
  readonly flash: boolean;
}

export const DEFAULT_MAP_VIEW: MapViewOptions = {
  tool: 'paint',
  zoom: 2,
  grid: false,
  collision: false,
  surroundings: false,
  time: 'day',
  flash: true,
};
