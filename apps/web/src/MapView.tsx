import {
  addEvent,
  addWarp,
  brushChanges,
  changeEvent,
  changeWarp,
  connectMaps,
  deleteEvent,
  deleteWarp,
  disconnectMaps,
  lineCells,
  EVENT_KINDS,
  pickBrush,
  rectangleCells,
  regionCells,
  stampCells,
  STEPS_PER_BLOCK,
  SURROUNDING_BLOCKS,
  surroundedBlocks,
  findOutdoorPlace,
  type Project,
  type Brush,
  type Cell,
  type EventKind,
  type GameMap,
  type LinkChanges,
  type MapEvents,
} from '@crystal-map-studio/core';
import type { ArtworkLoader, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { BLOCK_PIXELS, countIncompleteBlocks } from '@crystal-map-studio/renderer';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from 'react';
import { flushSync } from 'react-dom';

import { ArtworkCanvas } from './ArtworkCanvas';
import { BlockPalette } from './BlockPalette';
import { blockCollision, CollisionCanvas, CollisionLegend } from './CollisionCanvas';
import { ConnectionsPanel } from './ConnectionsPanel';
import { EventsPanel } from './EventsPanel';
import { shownTime, TimeControl, useCollision, useDrawing } from './drawing';
import { formatBlock } from './format';
import {
  allMaps,
  createCharacter,
  editLinks,
  editMapTileset,
  editOutdoorSprites,
  eventLimits,
  paintBlocks,
  withEdits,
  type Edits,
  type NewCharacter,
} from './mapEdits';
import { NewLookDialog } from './NewLookDialog';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  TOOLS,
  type MapViewOptions,
  type ToolId,
} from './mapViewOptions';
import { nextStroke } from './stroke';
import type { MapEdits } from './useMapEdits';
import { MapMarkers, type Marker } from './MapMarkers';
import { Sprite } from './Sprite';
import { WarpsPanel } from './WarpsPanel';

/** A drag, or a rectangle started from the keyboard. */
interface Stroke {
  readonly id: number;
  readonly tool: ToolId;
  readonly start: Cell;
}

/** The other tools do not change blocks. */
const PAINTING: readonly ToolId[] = ['paint', 'fill', 'rectangle', 'pick'];

/** Pixels of scrolling that change the zoom by one step. */
const WHEEL_STEP = 50;

/** The blocks of connected maps that have not been edited, by file. */
function useFiles(loader: ArtworkLoader, paths: readonly string[]) {
  const [files, setFiles] = useState<ReadonlyMap<string, Uint8Array>>(new Map());
  const list = paths.join('\n');
  useEffect(() => {
    let current = true;
    for (const path of list === '' ? [] : list.split('\n')) {
      loader.loadBlocks(path).then(
        (blocks) => {
          if (current) setFiles((known) => new Map(known).set(path, blocks));
        },
        () => undefined, // Its surroundings are then drawn as the border block.
      );
    }
    return () => {
      current = false;
    };
  }, [loader, list]);
  return files;
}

export interface MapViewProps {
  readonly map: GameMap;
  /** Its group, counted from 1. */
  readonly group: number;
  /** The map before any resizing. Unlike `map`, it stays the same object. */
  readonly source: GameMap;
  /** How many other maps use the same block file. */
  readonly sharedWith: number;
  readonly artwork: ArtworkLoader;
  readonly edits: MapEdits;
  /** With the edits' new files. */
  readonly files: ProjectFiles | undefined;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenTileset: (id: string) => void;
  readonly onOpenCharacter: (id: string) => void;
  readonly onOpenTrainer: (id: string) => void;
  readonly view: MapViewOptions;
  readonly onViewChange: (view: MapViewOptions) => void;
}

const DEFAULT_BRUSH: Brush = { width: 1, height: 1, blocks: [1] };

export function MapView({
  map,
  group,
  source,
  sharedWith,
  artwork: loader,
  edits,
  files: projectFiles,
  onOpenMap,
  onOpenTileset,
  onOpenCharacter,
  onOpenTrainer,
  view,
  onViewChange,
}: MapViewProps) {
  const [newLookFor, setNewLookFor] = useState<number>();
  const time = shownTime(map, view);
  const { artwork: loaded, error } = useDrawing(
    loader,
    source,
    group,
    time,
    edits.newMaps.find((newMap) => newMap.map.id === map.id)?.blocks,
    edits.overrides,
  );
  const { collision: loadedCollision, error: collisionError } = useCollision(
    loader,
    map.tilesetId,
    edits.overrides,
  );
  const collision = view.collision ? loadedCollision : undefined;
  const edited = edits.documents.get(map.blocksPath)?.blocks;
  const artwork = useMemo(
    () =>
      loaded && {
        ...loaded,
        width: map.width,
        height: map.height,
        ...(edited && { blocks: edited }),
      },
    [loaded, edited, map.width, map.height],
  );
  const [lastCursor, setCursor] = useState<Cell>();
  // Resizing can leave it outside.
  const cursor =
    lastCursor && lastCursor.x < map.width && lastCursor.y < map.height
      ? lastCursor
      : undefined;
  // Which quarter of that block. Absent if it was reached from the keyboard.
  const [quarter, setQuarter] = useState<number>();
  const [stroke, setStroke] = useState<Stroke>();
  const lastCell = useRef<Cell>(undefined);
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const wheel = useRef(0);
  const { zoom, grid, tool } = view;
  const maps = edits.project ? allMaps(edits.project) : [];
  const showSurroundings = view.surroundings || tool === 'connections';
  const neighbors = (showSurroundings ? (map.connections ?? []) : []).flatMap(
    ({ direction, mapId, offset }) => {
      const other = maps.find(({ id }) => id === mapId);
      return other ? [{ direction, offset, other }] : [];
    },
  );
  const files = useFiles(
    loader,
    neighbors
      .map(({ other }) => other.blocksPath)
      .filter((path) => !edits.documents.has(path)),
  );
  const selectedWarp =
    view.selectedWarp?.mapId === map.id ? view.selectedWarp.index : undefined;
  const brush = view.brush?.tilesetId === map.tilesetId ? view.brush : DEFAULT_BRUSH;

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
  const drawn = artwork !== undefined;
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

  if (error !== undefined || !artwork) {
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

  const { blocks } = artwork;
  const gridSize = BLOCK_PIXELS * zoom;
  const editable = blocks.length >= map.width * map.height;
  const incompleteBlocks = countIncompleteBlocks(artwork);
  const notices = [
    ...artwork.notices,
    ...(view.collision && collisionError !== undefined
      ? [`Collision cannot be shown. ${collisionError}`]
      : []),
    ...(incompleteBlocks > 0
      ? [
          `${incompleteBlocks === 1 ? '1 block uses' : `${incompleteBlocks} blocks use`} graphics this tileset does not have, shown as checks.`,
        ]
      : []),
    ...(editable
      ? []
      : [`This map cannot be edited, because ${map.blocksPath} is too short for it.`]),
    ...(sharedWith > 0
      ? [
          `Editing this map also changes ${sharedWith === 1 ? '1 other map' : `${sharedWith} other maps`}, because they share ${map.blocksPath}.`,
        ]
      : []),
  ];

  const inMap = ({ x, y }: Cell) => x >= 0 && y >= 0 && x < map.width && y < map.height;
  const clamp = ({ x, y }: Cell): Cell => ({
    x: Math.min(map.width - 1, Math.max(0, x)),
    y: Math.min(map.height - 1, Math.max(0, y)),
  });
  const setBrush = (next: Brush) => {
    onViewChange({ ...view, brush: { ...next, tilesetId: map.tilesetId } });
  };

  const apply = (cells: readonly Cell[], { id, start }: Stroke) => {
    if (!editable || cells.length === 0) return;
    const target = {
      path: map.blocksPath,
      original: blocks,
      size: { width: map.width, height: map.height },
    };
    const changes = brushChanges(brush, map, cells, start);
    edits.dispatch({
      type: 'change',
      place: { kind: 'map', id: map.id },
      stroke: id,
      change: (current) => paintBlocks(current, target, changes),
    });
  };
  const paint = (from: Cell, to: Cell, current: Stroke) => {
    apply(
      lineCells(from, to).flatMap((cell) => stampCells(brush, cell, current.start)),
      current,
    );
  };

  const changeLinks = (
    edit: (all: readonly GameMap[]) => LinkChanges,
    strokeId?: number,
  ) => {
    const { source: project } = edits;
    if (!project) return;
    edits.dispatch({
      type: 'change',
      place: { kind: 'map', id: map.id },
      ...(strokeId !== undefined && { stroke: strokeId }),
      change: (current) => editLinks(current, project, edit),
    });
  };
  const selectWarp = (index: number | undefined, mapId = map.id) => {
    onViewChange({
      ...view,
      selectedWarp: index === undefined ? undefined : { mapId, index },
    });
  };
  /** The step in the middle of what can be seen. */
  const middle = (): Cell => {
    const scroller = viewport.current?.getBoundingClientRect();
    const box = picture.current?.getBoundingClientRect();
    if (!scroller || !box) return { x: 0, y: 0 };
    const step = (center: number, start: number, blocksLong: number) =>
      Math.min(
        blocksLong * STEPS_PER_BLOCK - 1,
        Math.max(0, Math.floor(((center - start) / gridSize) * STEPS_PER_BLOCK)),
      );
    return {
      x: step(scroller.left + scroller.width / 2, box.left, map.width),
      y: step(scroller.top + scroller.height / 2, box.top, map.height),
    };
  };
  const addWarpHere = () => {
    const position = middle();
    changeLinks((all) =>
      addWarp(all, map.id, { position, destination: map.id, destinationWarp: 1 }),
    );
    selectWarp(map.warps?.length ?? 0);
  };
  const selectedEvent =
    view.selectedEvent?.mapId === map.id ? view.selectedEvent : undefined;
  const selectEvent = (event: { kind: EventKind; index: number } | undefined) => {
    onViewChange({ ...view, selectedEvent: event && { mapId: map.id, ...event } });
  };
  const limits = edits.project
    ? eventLimits(edits.project)
    : { maxCharacters: 0, sprites: new Map<string, readonly string[]>() };
  const groupOf = edits.project?.mapGroups[group - 1];
  const outdoorPlace = (project: Project | undefined, sprite: string) =>
    project && groupOf && findOutdoorPlace(project, groupOf.id, sprite);
  const dispatchMap = (change: (before: Edits) => Edits) => {
    edits.dispatch({ type: 'change', place: { kind: 'map', id: map.id }, change });
  };
  /** Lets towns and routes of the group show a sprite, if there is room. */
  const loadOutdoors = (before: Edits, sprite: string): Edits => {
    const { source: files } = edits;
    const label = groupOf?.outdoorLabel;
    if (!files || label === undefined) return before;
    const place = outdoorPlace(withEdits(files, before), sprite);
    return place === undefined
      ? before
      : editOutdoorSprites(before, files, label, place, sprite);
  };
  const createLook = (index: number, character: NewCharacter) => {
    const { source: project } = edits;
    if (!project) return;
    const sprite = character.sprite.id;
    dispatchMap((before) => {
      const added = editLinks(createCharacter(before, character), project, (all) =>
        changeEvent(all, map.id, 'characters', index, { sprite }),
      );
      return limits.sprites.has(map.id) ? loadOutdoors(added, sprite) : added;
    });
    setNewLookFor(undefined);
  };
  const addEventHere = (kind: EventKind) => {
    const position = middle();
    const defaults: { [K in EventKind]: MapEvents[K][number] } = {
      characters: {
        position,
        name: undefined,
        sprite:
          limits.sprites.get(map.id)?.[0] ??
          map.events?.characters[0]?.sprite ??
          'SPRITE_YOUNGSTER',
        movement: 'SPRITEMOVEDATA_STANDING_DOWN',
        radiusX: '0',
        radiusY: '0',
        hourStart: '-1',
        hourEnd: '-1',
        palette: '0',
        type: 'OBJECTTYPE_SCRIPT',
        sightRange: '0',
        script: '',
        flag: '-1',
      },
      signs: { position, type: 'BGEVENT_READ', script: '' },
      triggers: { position, scene: '', script: '' },
    };
    changeLinks((all) => addEvent(all, map.id, kind, defaults[kind]));
    selectEvent({ kind, index: map.events?.[kind].length ?? 0 });
  };
  const eventMarkers = (): Marker[] =>
    EVENT_KINDS.flatMap((kind) =>
      (map.events?.[kind] ?? []).map(({ position }, index): Marker => {
        const character = kind === 'characters' && map.events?.characters[index];
        return {
          id: `${kind}:${index}`,
          position,
          className: kind,
          label: character
            ? `Character ${index + 1}, ${character.sprite}`
            : `${kind === 'signs' ? 'Sign' : 'Trigger'} ${index + 1}`,
          content: character ? (
            <Sprite
              loader={loader}
              character={character}
              time={time}
              overrides={edits.overrides}
            />
          ) : kind === 'signs' ? (
            'S'
          ) : (
            'T'
          ),
        };
      }),
    );
  const parseEvent = (id: string) => {
    const [kind, index] = id.split(':');
    return { kind: kind as EventKind, index: Number(index) };
  };
  const openWarp = (mapId: string, number: number) => {
    const index = number > 0 ? number - 1 : undefined;
    if (index !== undefined) selectWarp(index, mapId);
    onOpenMap(mapId);
  };

  /** Starts using a tool. Returns whether it continues until it is finished. */
  const begin = (cell: Cell, withTool: ToolId, byKeyboard = false): boolean => {
    // Their parts of the map respond on their own.
    if (!PAINTING.includes(withTool)) return false;
    const next: Stroke = { id: nextStroke(), tool: withTool, start: cell };
    if (withTool === 'fill') {
      apply(regionCells(blocks, map, cell), next);
      return false;
    }
    if (withTool === 'paint') paint(cell, cell, next);
    if (withTool === 'paint' && byKeyboard) return false;
    lastCell.current = cell;
    setStroke(next);
    return true;
  };
  const finish = (cell: Cell, current: Stroke) => {
    setStroke(undefined);
    if (current.tool === 'rectangle') apply(rectangleCells(current.start, cell), current);
    if (current.tool === 'pick') setBrush(pickBrush(blocks, map, current.start, cell));
  };

  const cellAt = ({ clientX, clientY }: PointerEvent): Cell => {
    const box = picture.current?.getBoundingClientRect();
    return {
      x: Math.floor((clientX - (box?.left ?? 0)) / gridSize),
      y: Math.floor((clientY - (box?.top ?? 0)) / gridSize),
    };
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Touch scrolls the map instead.
    if (event.pointerType === 'touch' || (event.button !== 0 && event.button !== 2))
      return;
    if (stroke) return;
    const cell = cellAt(event);
    if (!inMap(cell)) return;
    const painting = PAINTING.includes(tool);
    if (begin(cell, event.button === 2 && painting ? 'pick' : tool)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const exact = cellAt(event);
    if (stroke?.tool === 'paint') {
      // Not clamped, so that leaving the map does not paint along its edge.
      const from = lastCell.current ?? exact;
      if (from.x === exact.x && from.y === exact.y) return;
      paint(from, exact, stroke);
      lastCell.current = exact;
    }
    const cell = stroke ? clamp(exact) : exact;
    if (!inMap(cell)) return;
    const box = picture.current?.getBoundingClientRect();
    const half = gridSize / 2;
    const isFar = (distance: number) => Math.floor(distance / half) % 2 === 1;
    setQuarter(
      (isFar(event.clientX - (box?.left ?? 0)) ? 1 : 0) +
        (isFar(event.clientY - (box?.top ?? 0)) ? 2 : 0),
    );
    setCursor((last) => (last?.x === cell.x && last.y === cell.y ? last : cell));
  };

  const onMapKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const moves: Partial<Record<string, Cell>> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const move = moves[event.key];
    if (move) {
      const next = cursor
        ? clamp({ x: cursor.x + move.x, y: cursor.y + move.y })
        : { x: 0, y: 0 };
      flushSync(() => {
        setQuarter(undefined);
        setCursor(next);
      });
      picture.current
        ?.querySelector('.map-cursor')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (event.key === 'Enter' || event.key === ' ') {
      const cell = cursor ?? { x: 0, y: 0 };
      if (!cursor) setCursor(cell);
      if (!stroke) begin(cell, tool, true);
      else if (stroke.tool !== 'paint') finish(cell, stroke);
    } else return;
    event.preventDefault();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Typing in a panel.
    const target = event.target as HTMLElement;
    if (target.matches('select, input:not([type="checkbox"])')) return;
    const key = event.key.toLowerCase();
    const chosen = TOOLS.find((candidate) => candidate.key === key);
    if (key === '+' || key === '=') zoomBy(1);
    else if (key === '-') zoomBy(-1);
    else if (key === 'c') onViewChange({ ...view, collision: !view.collision });
    else if (key === 'escape') setStroke(undefined);
    else if (chosen && !stroke) onViewChange({ ...view, tool: chosen.id });
  };

  const hovered = cursor && blocks[cursor.y * map.width + cursor.x];
  const steps = collision && blockCollision(collision, hovered);
  const pointed = quarter === undefined ? steps : steps?.slice(quarter, quarter + 1);
  const collisionNames = [...new Set(pointed?.map(({ name }) => name))].join(', ');
  // What the next press, or the end of this drag, covers.
  const covered =
    cursor &&
    (stroke && stroke.tool !== 'paint'
      ? rectangleCells(stroke.start, cursor)
      : tool === 'paint'
        ? stampCells(brush, cursor, stroke?.start ?? cursor)
        : [cursor]);
  const around =
    showSurroundings &&
    surroundedBlocks(
      map,
      blocks,
      neighbors.flatMap(({ direction, offset, other }) => {
        const otherBlocks =
          edits.documents.get(other.blocksPath)?.blocks ?? files.get(other.blocksPath);
        return otherBlocks
          ? [
              {
                direction,
                offset,
                width: other.width,
                height: other.height,
                blocks: otherBlocks,
              },
            ]
          : [];
      }),
    );
  const padding = around ? SURROUNDING_BLOCKS * gridSize : 0;

  const shownWarp =
    selectedWarp === undefined ? undefined : map.warps?.[selectedWarp]?.position;
  const floor =
    shownWarp &&
    loadedCollision &&
    blockCollision(
      loadedCollision,
      blocks[
        Math.floor(shownWarp.y / STEPS_PER_BLOCK) * map.width +
          Math.floor(shownWarp.x / STEPS_PER_BLOCK)
      ],
    )?.[
      (shownWarp.y % STEPS_PER_BLOCK) * STEPS_PER_BLOCK + (shownWarp.x % STEPS_PER_BLOCK)
    ];
  const floorProblem =
    floor && floor.kind !== 'warp'
      ? `The player can arrive here but not leave, because the floor is ${floor.name}.`
      : undefined;

  const first = covered?.[0];
  const last = covered?.at(-1);

  const lookIndex = newLookFor;
  const newLook =
    lookIndex !== undefined && edits.project && projectFiles ? (
      <NewLookDialog
        project={edits.project}
        files={projectFiles}
        edits={edits.edits}
        loader={loader}
        sprite={map.events?.characters[lookIndex]?.sprite}
        onCancel={() => {
          setNewLookFor(undefined);
        }}
        onCreate={(character) => {
          createLook(lookIndex, character);
        }}
      />
    ) : null;

  return (
    <div className="map-editor" onKeyDown={onKeyDown}>
      {newLook}
      <div className="map-toolbar">
        <h2>{map.name}</h2>
        <div className="map-tools" role="group" aria-label="Tools">
          {TOOLS.map(({ id, label, key }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              title={`${label} (${key.toUpperCase()})`}
              onClick={() => {
                onViewChange({ ...view, tool: id });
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
        <label title="Collision (C)">
          <input
            type="checkbox"
            checked={view.collision}
            onChange={({ target }) => {
              onViewChange({ ...view, collision: target.checked });
            }}
          />
          Collision
        </label>
        <label>
          <input
            type="checkbox"
            checked={showSurroundings}
            disabled={tool === 'connections'}
            onChange={({ target }) => {
              onViewChange({ ...view, surroundings: target.checked });
            }}
          />
          Surroundings
        </label>
        <TimeControl map={map} view={view} onViewChange={onViewChange} />
        <label>
          Tileset
          <select
            className="cms-input"
            value={map.tilesetId}
            onChange={({ target }) => {
              const { source: files } = edits;
              if (!files) return;
              edits.dispatch({
                type: 'change',
                place: { kind: 'map', id: map.id },
                change: (before) => editMapTileset(before, files, map.id, target.value),
              });
            }}
          >
            {(edits.project?.tilesets ?? []).map(({ id, name }) => (
              <option key={id} value={id}>
                {name.replace(/^Tileset/, '')}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="cms-link"
          onClick={() => {
            onOpenTileset(map.tilesetId);
          }}
        >
          Edit tileset
        </button>
        <span className="map-pointer" aria-live="polite">
          {cursor &&
            `${hovered === undefined ? 'No block' : `Block ${formatBlock(hovered)}`} at ${cursor.x}, ${cursor.y}${collisionNames && `: ${collisionNames}`}`}
        </span>
      </div>
      {collision && <CollisionLegend collision={collision} blocks={blocks} />}
      {notices.map((notice) => (
        <p key={notice} className="map-notice">
          {notice}
        </p>
      ))}
      <div className="map-area">
        <div
          ref={viewport}
          className="map-viewport"
          role="group"
          aria-label="Map view"
          tabIndex={0}
          onKeyDown={onMapKeyDown}
        >
          <div className="map-frame" style={{ padding }}>
            {around && (
              <div className="map-surroundings" aria-hidden>
                <ArtworkCanvas artwork={{ ...artwork, ...around }} />
              </div>
            )}
            <div
              ref={picture}
              className="map-image"
              style={{
                width: map.width * gridSize,
                height: map.height * gridSize,
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(event) => {
                if (stroke) finish(clamp(cellAt(event)), stroke);
              }}
              onPointerCancel={() => {
                setStroke(undefined);
              }}
              onPointerLeave={() => {
                if (!stroke) setCursor(undefined);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
              }}
            >
              <ArtworkCanvas
                artwork={artwork}
                label={`${map.name}, ${map.width} × ${map.height} blocks`}
              />
              {collision && (
                <CollisionCanvas
                  collision={collision}
                  blocks={blocks}
                  width={map.width}
                  height={map.height}
                />
              )}
              {grid && (
                <div
                  className="map-grid"
                  style={{ backgroundSize: `${gridSize}px ${gridSize}px` }}
                />
              )}
              {tool === 'warps' && map.warps && (
                <MapMarkers
                  markers={map.warps.map((warp, index) => ({
                    id: String(index),
                    label: `Warp ${index + 1} to ${warp.destination}`,
                    className: 'warp',
                    position: warp.position,
                    content: index + 1,
                  }))}
                  selectedId={
                    selectedWarp === undefined ? undefined : String(selectedWarp)
                  }
                  stepSize={gridSize / STEPS_PER_BLOCK}
                  onSelect={(id) => {
                    selectWarp(Number(id));
                  }}
                  onMove={(id, position, strokeId) => {
                    changeLinks(
                      (all) => changeWarp(all, map.id, Number(id), { position }),
                      strokeId,
                    );
                  }}
                  newStroke={nextStroke}
                />
              )}
              {tool === 'events' && (
                <MapMarkers
                  markers={eventMarkers()}
                  selectedId={
                    selectedEvent && `${selectedEvent.kind}:${selectedEvent.index}`
                  }
                  stepSize={gridSize / STEPS_PER_BLOCK}
                  onSelect={(id) => {
                    selectEvent(parseEvent(id));
                  }}
                  onMove={(id, position, strokeId) => {
                    const { kind, index } = parseEvent(id);
                    changeLinks(
                      (all) => changeEvent(all, map.id, kind, index, { position }),
                      strokeId,
                    );
                  }}
                  newStroke={nextStroke}
                />
              )}
              {first && last && (
                <div
                  className="map-cursor"
                  style={{
                    left: first.x * gridSize,
                    top: first.y * gridSize,
                    width: (Math.min(last.x, map.width - 1) - first.x + 1) * gridSize,
                    height: (Math.min(last.y, map.height - 1) - first.y + 1) * gridSize,
                  }}
                />
              )}
            </div>
          </div>
        </div>
        {tool === 'warps' ? (
          <WarpsPanel
            map={map}
            maps={maps}
            selected={selectedWarp}
            floorProblem={floorProblem}
            onSelect={(index) => {
              selectWarp(index === selectedWarp ? undefined : index);
            }}
            onAdd={addWarpHere}
            onChange={(index, change) => {
              changeLinks((all) => changeWarp(all, map.id, index, change));
            }}
            onDelete={(index) => {
              changeLinks((all) => deleteWarp(all, map.id, index));
              selectWarp(undefined);
            }}
            onOpen={openWarp}
          />
        ) : tool === 'events' ? (
          <EventsPanel
            map={map}
            maps={maps}
            limits={limits}
            newSprites={edits.newCharacters.map(({ sprite }) => sprite.id)}
            loader={loader}
            selected={selectedEvent}
            onSelect={selectEvent}
            onAdd={addEventHere}
            onChange={(kind, index, change) => {
              changeLinks((all) => changeEvent(all, map.id, kind, index, change));
            }}
            onOpenCharacter={onOpenCharacter}
            onOpenTrainer={onOpenTrainer}
            onNewLook={projectFiles && setNewLookFor}
            canLoad={(sprite) => outdoorPlace(edits.project, sprite) !== undefined}
            onLoad={(sprite) => {
              dispatchMap((before) => loadOutdoors(before, sprite));
            }}
            onDelete={(kind, index) => {
              changeLinks((all) => deleteEvent(all, map.id, kind, index));
              selectEvent(undefined);
            }}
          />
        ) : tool === 'connections' ? (
          <ConnectionsPanel
            map={map}
            maps={maps}
            onConnect={(connection) => {
              changeLinks((all) => connectMaps(all, map.id, connection));
            }}
            onDisconnect={(direction) => {
              changeLinks((all) => disconnectMaps(all, map.id, direction));
            }}
            onOpen={onOpenMap}
          />
        ) : (
          <BlockPalette
            artwork={artwork}
            collision={collision}
            brush={brush}
            onSelect={(block) => {
              setBrush({ width: 1, height: 1, blocks: [block] });
            }}
          />
        )}
      </div>
    </div>
  );
}
