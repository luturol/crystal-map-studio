import {
  COMPASS,
  findLinkProblems,
  type Compass,
  type Connection,
  type GameMap,
} from '@crystal-map-studio/core';
import { Panel } from '@crystal-map-studio/ui';

const LABELS: Readonly<Record<Compass, string>> = {
  north: 'North',
  south: 'South',
  west: 'West',
  east: 'East',
};

export interface ConnectionsPanelProps {
  readonly map: GameMap;
  readonly maps: readonly GameMap[];
  readonly onConnect: (connection: Connection) => void;
  readonly onDisconnect: (direction: Compass) => void;
  readonly onOpen: (mapId: string) => void;
}

/** Edits a map's connections. Both maps' sides always change together. */
export function ConnectionsPanel({
  map,
  maps,
  onConnect,
  onDisconnect,
  onOpen,
}: ConnectionsPanelProps) {
  const { connections } = map;
  if (!connections) {
    return (
      <Panel title="Connections" width={280}>
        <p>
          The connections of this map cannot be edited, because data/maps/attributes.asm
          contains something the editor does not understand.
        </p>
      </Panel>
    );
  }
  const problems = findLinkProblems(maps).filter(
    ({ mapId, warp }) => mapId === map.id && warp === undefined,
  );
  const choices = maps.filter(
    (candidate) => candidate.id !== map.id && candidate.connections !== undefined,
  );
  return (
    <Panel title="Connections" width={280}>
      {COMPASS.map((direction) => {
        const connection = connections.find((found) => found.direction === direction);
        const target = maps.find(({ id }) => id === connection?.mapId);
        const across = direction === 'north' || direction === 'south';
        return (
          <fieldset key={direction} className="cms-form connection">
            <legend>{LABELS[direction]}</legend>
            <label>
              Map
              <select
                className="cms-input"
                value={connection?.mapId ?? ''}
                onChange={({ target: { value } }) => {
                  if (value === '') onDisconnect(direction);
                  else onConnect({ direction, mapId: value, offset: 0 });
                }}
              >
                <option value="">None</option>
                {connection && !choices.some(({ id }) => id === connection.mapId) && (
                  <option>{connection.mapId}</option>
                )}
                {choices.map(({ id }) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
            {connection && (
              <>
                <label>
                  {across ? 'Blocks to the right' : 'Blocks down'}
                  <input
                    className="cms-input"
                    type="number"
                    value={connection.offset}
                    onChange={({ target: { value } }) => {
                      if (/^-?\d+$/.test(value)) {
                        onConnect({ ...connection, offset: Number(value) });
                      }
                    }}
                  />
                </label>
                {target && target.tilesetId !== map.tilesetId && (
                  <p className="severity-warning">
                    It uses {target.tilesetId}, but the game draws its edge with{' '}
                    {map.tilesetId}.
                  </p>
                )}
                <button
                  type="button"
                  className="cms-link"
                  disabled={!target}
                  onClick={() => {
                    onOpen(connection.mapId);
                  }}
                >
                  Open {connection.mapId}
                </button>
              </>
            )}
          </fieldset>
        );
      })}
      {problems.map(({ message }) => (
        <p key={message} className="severity-warning">
          {message}
        </p>
      ))}
    </Panel>
  );
}
