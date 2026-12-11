import {
  findLinkProblems,
  NO_WARP,
  PREVIOUS_WARP,
  type GameMap,
  type Warp,
} from '@crystal-map-studio/core';
import { Panel } from '@crystal-map-studio/ui';

export interface WarpsPanelProps {
  readonly map: GameMap;
  readonly maps: readonly GameMap[];
  readonly selected: number | undefined;
  /** What is wrong with the floor under the selected warp, if anything. */
  readonly floorProblem: string | undefined;
  readonly onSelect: (index: number) => void;
  readonly onAdd: () => void;
  readonly onChange: (index: number, change: Partial<Warp>) => void;
  readonly onDelete: (index: number) => void;
  readonly onOpen: (mapId: string, warp: number) => void;
}

const describeDestination = ({ destination, destinationWarp }: Warp) =>
  destinationWarp === PREVIOUS_WARP
    ? `${destination}, where the player came from`
    : destinationWarp === NO_WARP
      ? `${destination}, nowhere`
      : `${destination}, warp ${destinationWarp}`;

interface NumberFieldProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

function NumberField({ label, value, onChange }: NumberFieldProps) {
  return (
    <label>
      {label}
      <input
        className="cms-input"
        type="number"
        value={value}
        onChange={({ target }) => {
          if (/^-?\d+$/.test(target.value)) onChange(Number(target.value));
        }}
      />
    </label>
  );
}

function WarpDetails({
  map,
  maps,
  index,
  warp,
  floorProblem,
  onChange,
  onDelete,
  onOpen,
}: Omit<WarpsPanelProps, 'selected' | 'onSelect' | 'onAdd'> & {
  readonly index: number;
  readonly warp: Warp;
}) {
  const { position, destination, destinationWarp } = warp;
  const target = maps.find(({ id }) => id === destination);
  const choices = target?.warps?.length ?? 0;
  const problems = [
    ...findLinkProblems(maps)
      .filter((problem) => problem.mapId === map.id && problem.warp === index)
      .map(({ message }) => message),
    ...(floorProblem === undefined ? [] : [floorProblem]),
  ];
  const leadingHere = maps.filter(
    (candidate) =>
      candidate.warps?.some(
        (other) => other.destination === map.id && other.destinationWarp === index + 1,
      ) ?? false,
  );
  const scripts = maps
    .flatMap(({ scriptedWarps }) => scriptedWarps ?? [])
    .filter((script) => script.mapId === map.id && script.warp > index);
  const unreadable = maps.filter(({ warps }) => warps === undefined).length;
  return (
    <div className="cms-form">
      <div className="cms-form-row">
        <NumberField
          label="X"
          value={position.x}
          onChange={(x) => {
            onChange(index, { position: { ...position, x } });
          }}
        />
        <NumberField
          label="Y"
          value={position.y}
          onChange={(y) => {
            onChange(index, { position: { ...position, y } });
          }}
        />
      </div>
      <label>
        Destination map
        <select
          className="cms-input"
          value={destination}
          onChange={({ target: { value } }) => {
            const warps = maps.find(({ id }) => id === value)?.warps;
            onChange(index, {
              destination: value,
              destinationWarp: warps?.length === 0 ? NO_WARP : 1,
            });
          }}
        >
          {!target && <option value={destination}>{destination} (missing)</option>}
          {maps.map(({ id }) => (
            <option key={id}>{id}</option>
          ))}
        </select>
      </label>
      {target && !target.warps ? (
        <NumberField
          label="Destination warp"
          value={destinationWarp}
          onChange={(value) => {
            onChange(index, { destinationWarp: value });
          }}
        />
      ) : (
        <label>
          Destination warp
          <select
            className="cms-input"
            value={destinationWarp}
            onChange={({ target: { value } }) => {
              onChange(index, { destinationWarp: Number(value) });
            }}
          >
            {destinationWarp !== PREVIOUS_WARP &&
              (destinationWarp < 1 || destinationWarp > choices) && (
                <option value={destinationWarp}>
                  {destinationWarp === NO_WARP ? 'None' : `${destinationWarp} (missing)`}
                </option>
              )}
            {target?.warps?.map((other, at) => (
              <option key={at} value={at + 1}>
                {at + 1}, at {other.position.x}, {other.position.y}
              </option>
            ))}
            <option value={PREVIOUS_WARP}>Where the player came from</option>
          </select>
        </label>
      )}
      {problems.map((problem) => (
        <p key={problem} className="severity-warning">
          {problem}
        </p>
      ))}
      <div className="cms-dialog-actions">
        <button
          type="button"
          className="cms-link"
          disabled={!target}
          onClick={() => {
            onOpen(destination, destinationWarp);
          }}
        >
          Open destination
        </button>
        <button
          type="button"
          className="cms-link"
          onClick={() => {
            onDelete(index);
          }}
        >
          Delete warp
        </button>
      </div>
      <p>
        {leadingHere.length === 0
          ? 'No other warp leads here.'
          : `Deleting it leaves warps of ${leadingHere.map(({ id }) => id).join(', ')} without a destination.`}
      </p>
      {scripts.length > 0 && (
        <p className="severity-warning">
          Deleting it would also break scripts that use warp numbers:{' '}
          {scripts.map(({ path, line }) => `${path}:${line}`).join(', ')}.
        </p>
      )}
      {unreadable > 0 && (
        <p>
          The warps of {unreadable} {unreadable === 1 ? 'map' : 'maps'} could not be read,
          so deleting this one cannot correct them.
        </p>
      )}
    </div>
  );
}

/** Lists and edits a map's warps. */
export function WarpsPanel(props: WarpsPanelProps) {
  const { map, selected, onSelect, onAdd } = props;
  return (
    <Panel title="Warps" width={280}>
      {!map.warps ? (
        <p>
          The warps of this map cannot be edited, because maps/{map.name}.asm is missing
          or contains something the editor does not understand.
        </p>
      ) : (
        <>
          <button type="button" className="cms-button" onClick={onAdd}>
            Add warp
          </button>
          {map.warps.length === 0 && <p>This map has no warps.</p>}
          <ol className="link-list" aria-label="Warps of this map">
            {map.warps.map((warp, index) => (
              <li key={index}>
                <button
                  type="button"
                  aria-expanded={index === selected}
                  onClick={() => {
                    onSelect(index);
                  }}
                >
                  {index + 1}. {describeDestination(warp)}
                </button>
                {index === selected && (
                  <WarpDetails {...props} index={index} warp={warp} />
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  );
}
