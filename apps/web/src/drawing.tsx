import type {
  GameMap,
  MapArtwork,
  TilesetCollision,
  TimeOfDay,
} from '@crystal-map-studio/core';
import {
  ProjectFormatError,
  type ArtworkLoader,
  type ArtworkOverrides,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useState } from 'react';

import type { MapViewOptions } from './mapViewOptions';

export function describeError(error: unknown): string {
  if (error instanceof ProjectFormatError) return error.message;
  console.error(error);
  return 'Its files could not be read. Check that the folder is still available, then choose the map again.';
}

/** Keeps the last drawing while the next one loads. */
export function useDrawing(
  loader: ArtworkLoader,
  map: GameMap,
  group: number,
  time: TimeOfDay,
  newBlocks: Uint8Array | undefined,
  overrides: ArtworkOverrides,
) {
  const [state, setState] = useState<{ artwork?: MapArtwork; error?: string }>({});
  useEffect(() => {
    let current = true;
    loader.loadMap(map, group, time, newBlocks, overrides).then(
      (artwork) => {
        if (current) setState({ artwork });
      },
      (error: unknown) => {
        if (current) setState({ error: describeError(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [loader, map, group, time, newBlocks, overrides]);
  return state;
}

export function useCollision(
  loader: ArtworkLoader,
  tilesetId: string,
  overrides: ArtworkOverrides,
) {
  const [state, setState] = useState<{ collision?: TilesetCollision; error?: string }>(
    {},
  );
  useEffect(() => {
    let current = true;
    loader.loadCollision(tilesetId, overrides).then(
      (collision) => {
        if (current) setState({ collision });
      },
      (error: unknown) => {
        if (current) setState({ error: describeError(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [loader, tilesetId, overrides]);
  return state;
}

/** The time a map is shown at. */
export function shownTime(map: GameMap, view: MapViewOptions): TimeOfDay {
  // Flash shows a dark map in its night colors. See ReplaceTimeOfDayPals.
  if (map.fixedTime === 'dark') return view.flash ? 'night' : 'dark';
  return map.fixedTime ?? view.time;
}

interface TimeControlProps {
  readonly map: GameMap;
  readonly view: MapViewOptions;
  readonly onViewChange: (view: MapViewOptions) => void;
}

export function TimeControl({ map, view, onViewChange }: TimeControlProps) {
  if (map.fixedTime === 'dark') {
    return (
      <label>
        <input
          type="checkbox"
          checked={view.flash}
          onChange={({ target }) => {
            onViewChange({ ...view, flash: target.checked });
          }}
        />
        Lit by Flash
      </label>
    );
  }
  if (map.fixedTime) return <span>Always {map.fixedTime}</span>;
  return (
    <label>
      Time
      <select
        className="cms-input"
        value={view.time}
        onChange={({ target }) => {
          onViewChange({ ...view, time: target.value as TimeOfDay });
        }}
      >
        <option value="morning">Morning</option>
        <option value="day">Day</option>
        <option value="night">Night</option>
      </select>
    </label>
  );
}
