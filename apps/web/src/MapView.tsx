import type { GameMap, MapArtwork, TimeOfDay } from '@crystal-map-studio/core';
import { ProjectFormatError, type ArtworkLoader } from '@crystal-map-studio/pokecrystal';
import { BLOCK_PIXELS, renderMap, type RenderedMap } from '@crystal-map-studio/renderer';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { MAX_ZOOM, MIN_ZOOM, type MapViewOptions } from './mapViewOptions';

interface Drawing {
  readonly artwork: MapArtwork;
  readonly image: RenderedMap;
}

/** Pixels of scrolling that change the zoom by one step. */
const WHEEL_STEP = 50;

function describeError(error: unknown): string {
  if (error instanceof ProjectFormatError) return error.message;
  console.error(error);
  return 'Its files could not be read. Check that the folder is still available, then choose the map again.';
}

/** Keeps the last drawing while the next one loads. */
function useDrawing(loader: ArtworkLoader, map: GameMap, time: TimeOfDay) {
  const [state, setState] = useState<{ drawing?: Drawing; error?: string }>({});
  useEffect(() => {
    let current = true;
    loader.loadMap(map, time).then(
      (artwork) => {
        if (current) setState({ drawing: { artwork, image: renderMap(artwork) } });
      },
      (error: unknown) => {
        if (current) setState({ error: describeError(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [loader, map, time]);
  return state;
}

function MapCanvas({ image, label }: { image: RenderedMap; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current
      ?.getContext('2d')
      ?.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  }, [image]);
  return (
    <canvas
      ref={ref}
      width={image.width}
      height={image.height}
      role="img"
      aria-label={label}
    />
  );
}

const hex = (block: number) => `$${block.toString(16).padStart(2, '0').toUpperCase()}`;

interface TimeControlProps {
  readonly map: GameMap;
  readonly view: MapViewOptions;
  readonly onViewChange: (view: MapViewOptions) => void;
}

function TimeControl({ map, view, onViewChange }: TimeControlProps) {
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

export interface MapViewProps {
  readonly map: GameMap;
  readonly artwork: ArtworkLoader;
  readonly view: MapViewOptions;
  readonly onViewChange: (view: MapViewOptions) => void;
}

export function MapView({ map, artwork: loader, view, onViewChange }: MapViewProps) {
  // Flash shows a dark map in its night colors. See ReplaceTimeOfDayPals.
  const time =
    map.fixedTime === 'dark'
      ? view.flash
        ? 'night'
        : 'dark'
      : (map.fixedTime ?? view.time);
  const { drawing, error } = useDrawing(loader, map, time);
  const [pointer, setPointer] = useState<{ x: number; y: number }>();
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const wheel = useRef(0);
  const { zoom, grid } = view;

  /** Zooms while keeping the same point of the map under the given position. */
  const zoomBy = (steps: number, at?: { x: number; y: number }) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + steps));
    const scroller = viewport.current;
    const before = picture.current?.getBoundingClientRect();
    if (next === zoom || !scroller || !before) return;
    const box = scroller.getBoundingClientRect();
    const { x, y } = at ?? {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    };
    flushSync(() => {
      onViewChange({ ...view, zoom: next });
    });
    const after = picture.current?.getBoundingClientRect();
    if (!after) return;
    const scale = next / zoom;
    scroller.scrollLeft += after.left + (x - before.left) * scale - x;
    scroller.scrollTop += after.top + (y - before.top) * scale - y;
  };

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    // Browsers also report pinching on a trackpad as Ctrl and the wheel.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    wheel.current -= event.deltaY;
    if (Math.abs(wheel.current) < WHEEL_STEP) return;
    const steps = Math.sign(wheel.current);
    wheel.current = 0;
    zoomBy(steps, { x: event.clientX, y: event.clientY });
  });
  const drawn = drawing !== undefined;
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const listener = (event: WheelEvent) => {
      handleWheel(event);
    };
    // React's own wheel listeners cannot prevent the page from zooming.
    element.addEventListener('wheel', listener, { passive: false });
    return () => {
      element.removeEventListener('wheel', listener);
    };
  }, [drawn]);

  if (error !== undefined || !drawing) {
    return (
      <div className="map-viewport">
        <div className="screen">
          <h2>{map.name}</h2>
          {error === undefined ? (
            <p>Drawing map…</p>
          ) : (
            <>
              <p>This map cannot be drawn.</p>
              <p className="screen-error">{error}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const { artwork, image } = drawing;
  const block = pointer && artwork.blocks[pointer.y * map.width + pointer.x];
  const gridSize = BLOCK_PIXELS * zoom;
  const { incompleteBlocks } = image;
  const notices = [
    ...artwork.notices,
    ...(incompleteBlocks > 0
      ? [
          `${incompleteBlocks === 1 ? '1 block uses' : `${incompleteBlocks} blocks use`} graphics this tileset does not have, shown as checks.`,
        ]
      : []),
  ];

  return (
    <>
      <div className="map-toolbar">
        <h2>{map.name}</h2>
        <div className="map-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => {
              zoomBy(-1);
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
              zoomBy(1);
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
              onViewChange({ ...view, grid: target.checked });
            }}
          />
          Grid
        </label>
        <TimeControl map={map} view={view} onViewChange={onViewChange} />
        {pointer && (
          <span className="map-pointer">
            {block === undefined ? 'No block' : `Block ${hex(block)}`} at {pointer.x},{' '}
            {pointer.y}
          </span>
        )}
      </div>
      {notices.map((notice) => (
        <p key={notice} className="map-notice">
          {notice}
        </p>
      ))}
      <div
        ref={viewport}
        className="map-viewport"
        role="group"
        aria-label="Map view"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === '+' || event.key === '=') zoomBy(1);
          else if (event.key === '-') zoomBy(-1);
        }}
      >
        <div
          ref={picture}
          className="map-image"
          style={{ width: image.width * zoom, height: image.height * zoom }}
          onPointerMove={({ clientX, clientY, currentTarget }) => {
            const box = currentTarget.getBoundingClientRect();
            const x = Math.floor((clientX - box.left) / gridSize);
            const y = Math.floor((clientY - box.top) / gridSize);
            if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
            setPointer((last) => (last?.x === x && last.y === y ? last : { x, y }));
          }}
          onPointerLeave={() => {
            setPointer(undefined);
          }}
        >
          <MapCanvas
            image={image}
            label={`${map.name}, ${map.width} × ${map.height} blocks`}
          />
          {grid && (
            <div
              className="map-grid"
              style={{ backgroundSize: `${gridSize}px ${gridSize}px` }}
            />
          )}
        </div>
      </div>
    </>
  );
}
