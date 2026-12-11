import type { TimeOfDay } from '@crystal-map-studio/core';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

export interface MapViewOptions {
  /** Screen pixels per map pixel. Whole numbers only. */
  readonly zoom: number;
  readonly grid: boolean;
  /** For maps that follow the clock. */
  readonly time: TimeOfDay;
  /** For maps that are dark until the player uses Flash. */
  readonly flash: boolean;
}

export const DEFAULT_MAP_VIEW: MapViewOptions = {
  zoom: 2,
  grid: false,
  time: 'day',
  flash: true,
};
