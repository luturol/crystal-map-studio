import {
  EVENT_KINDS,
  findEventProblems,
  NO_EVENTS,
  type Character,
  type EventKind,
  type EventLimits,
  type GameMap,
  type MapEvents,
  type ScriptLabel,
  type Sign,
  type Trigger,
} from '@crystal-map-studio/core';
import type { ArtworkLoader, EventOptions } from '@crystal-map-studio/pokecrystal';
import { Panel } from '@crystal-map-studio/ui';

import { readable } from './format';
import { useEffect, useId, useState } from 'react';

const TITLES: Readonly<Record<EventKind, string>> = {
  characters: 'Characters',
  signs: 'Signs',
  triggers: 'Triggers',
};
const NOUNS: Readonly<Record<EventKind, string>> = {
  characters: 'character',
  signs: 'sign',
  triggers: 'trigger',
};

const TRAINER = 'OBJECTTYPE_TRAINER';

/** Which labels suit a type of event. Others can still be typed. */
const LABELS_FOR: Readonly<Record<string, ScriptLabel['kind']>> = {
  [TRAINER]: 'trainer',
  OBJECTTYPE_ITEMBALL: 'item',
  BGEVENT_ITEM: 'hidden item',
  BGEVENT_IFSET: 'condition',
  BGEVENT_IFNOTSET: 'condition',
};

export function useEventOptions(loader: ArtworkLoader): EventOptions | undefined {
  const [options, setOptions] = useState<EventOptions>();
  useEffect(() => {
    let current = true;
    void loader.loadEventOptions().then((loaded) => {
      if (current) setOptions(loaded);
    });
    return () => {
      current = false;
    };
  }, [loader]);
  return options;
}

interface FieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function Choice({
  label,
  value,
  options,
  onChange,
}: FieldProps & { readonly options: readonly (string | readonly [string, string])[] }) {
  const pairs = options.map((option) =>
    typeof option === 'string' ? ([option, option] as const) : option,
  );
  // Without a list to choose from, or for something unusual, keep what is there.
  const known = pairs.some(([id]) => id === value);
  return (
    <label>
      {label}
      <select
        className="cms-input"
        value={value}
        onChange={({ target }) => {
          onChange(target.value);
        }}
      >
        {!known && <option value={value}>{value === '' ? 'None' : value}</option>}
        {pairs.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Text that is applied when it is complete, so that each change is one step to undo. */
function Suggested({
  label,
  value,
  suggestions,
  onChange,
}: FieldProps & { readonly suggestions: readonly string[] }) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  const apply = () => {
    if (draft !== undefined && draft.trim() !== value) onChange(draft.trim());
    setDraft(undefined);
  };
  return (
    <label>
      {label}
      <input
        className="cms-input"
        list={id}
        spellCheck={false}
        value={draft ?? value}
        onChange={({ target }) => {
          setDraft(target.value);
        }}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === 'Enter') apply();
        }}
      />
      <datalist id={id}>
        {suggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
}: FieldProps & { readonly min?: number; readonly max?: number }) {
  return (
    <label>
      {label}
      <input
        className="cms-input"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={({ target }) => {
          const number = Number(target.value);
          const valid =
            /^-?\d+$/.test(target.value) &&
            number >= (min ?? -Infinity) &&
            number <= (max ?? Infinity);
          if (valid) onChange(target.value);
        }}
      />
    </label>
  );
}

interface ScriptFieldProps {
  readonly map: GameMap;
  readonly type: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function ScriptField({ map, type, value, onChange }: ScriptFieldProps) {
  const labels = map.script?.labels ?? [];
  const kind = LABELS_FOR[type] ?? 'script';
  const isElsewhere = value !== '' && !labels.some(({ name }) => name === value);
  return (
    <>
      <Suggested
        label="Script"
        value={value}
        suggestions={labels
          .filter((found) => found.kind === kind)
          .map(({ name }) => name)}
        onChange={onChange}
      />
      {isElsewhere && (
        <p>
          {map.script ? `It is not in ${map.script.path}` : 'This map has no scripts yet'}
          , so check that it exists.
        </p>
      )}
    </>
  );
}

interface DetailsProps<T> {
  readonly map: GameMap;
  readonly event: T;
  readonly options: EventOptions | undefined;
  readonly onChange: (change: Partial<T>) => void;
}

const TIMES = ['MORN', 'DAY', 'NITE'];

function CharacterFields({
  map,
  sprites,
  event,
  options,
  onChange,
}: DetailsProps<Character> & { readonly sprites: readonly string[] | undefined }) {
  const { hourStart, hourEnd } = event;
  const appears = hourStart === '-1' ? hourEnd : 'hours';
  return (
    <>
      <Choice
        label="Looks like"
        value={event.sprite}
        options={sprites ?? options?.sprites ?? []}
        onChange={(sprite) => {
          onChange({ sprite });
        }}
      />
      <Choice
        label="Colors"
        value={event.palette}
        options={[['0', 'Its own'], ...(options?.palettes ?? [])]}
        onChange={(palette) => {
          onChange({ palette });
        }}
      />
      <Choice
        label="Movement"
        value={event.movement}
        options={options?.movements ?? []}
        onChange={(movement) => {
          onChange({ movement });
        }}
      />
      <div className="cms-form-row">
        <NumberField
          label="Steps sideways"
          min={0}
          max={15}
          value={event.radiusX}
          onChange={(radiusX) => {
            onChange({ radiusX });
          }}
        />
        <NumberField
          label="Steps up and down"
          min={0}
          max={15}
          value={event.radiusY}
          onChange={(radiusY) => {
            onChange({ radiusY });
          }}
        />
      </div>
      <Choice
        label="Appears"
        value={appears}
        options={[['-1', 'Always'], ...TIMES, ['hours', 'Between hours']]}
        onChange={(value) => {
          onChange(
            value === 'hours'
              ? { hourStart: '6', hourEnd: '18' }
              : { hourStart: '-1', hourEnd: value },
          );
        }}
      />
      {appears === 'hours' && (
        <div className="cms-form-row">
          <NumberField
            label="From hour"
            min={0}
            max={23}
            value={hourStart}
            onChange={(value) => {
              onChange({ hourStart: value });
            }}
          />
          <NumberField
            label="To hour"
            min={0}
            max={23}
            value={hourEnd}
            onChange={(value) => {
              onChange({ hourEnd: value });
            }}
          />
        </div>
      )}
      <Choice
        label="Type"
        value={event.type}
        options={options?.characterTypes ?? []}
        onChange={(type) => {
          onChange({ type });
        }}
      />
      {event.type === TRAINER && (
        <NumberField
          label="Sees this many steps"
          min={0}
          max={255}
          value={event.sightRange}
          onChange={(sightRange) => {
            onChange({ sightRange });
          }}
        />
      )}
      <ScriptField
        map={map}
        type={event.type}
        value={event.script}
        onChange={(script) => {
          onChange({ script });
        }}
      />
      <Suggested
        label="Hidden once this is set (-1 for never)"
        value={event.flag}
        suggestions={options?.flags ?? []}
        onChange={(flag) => {
          onChange({ flag: flag === '' ? '-1' : flag });
        }}
      />
    </>
  );
}

function SignFields({ map, event, options, onChange }: DetailsProps<Sign>) {
  return (
    <>
      <Choice
        label="Type"
        value={event.type}
        options={options?.signTypes ?? []}
        onChange={(type) => {
          onChange({ type });
        }}
      />
      <ScriptField
        map={map}
        type={event.type}
        value={event.script}
        onChange={(script) => {
          onChange({ script });
        }}
      />
    </>
  );
}

function TriggerFields({ map, event, onChange }: DetailsProps<Trigger>) {
  return (
    <>
      <Suggested
        label="Only during scene"
        value={event.scene}
        suggestions={map.script?.scenes ?? []}
        onChange={(scene) => {
          onChange({ scene });
        }}
      />
      <ScriptField
        map={map}
        type=""
        value={event.script}
        onChange={(script) => {
          onChange({ script });
        }}
      />
    </>
  );
}

/** What deleting a character would break, for the user. */
function describeUses(map: GameMap, { name }: Character): string | undefined {
  const lines = map.script?.mentions.filter((mention) => mention.name === name) ?? [];
  if (!name || lines.length === 0) return undefined;
  return `Scripts use this character as ${name}. Deleting it would break ${map.script?.path}, ${lines.length === 1 ? 'line' : 'lines'} ${lines.map(({ line }) => line).join(', ')}.`;
}

function describe(kind: EventKind, events: MapEvents, index: number): string {
  if (kind === 'characters') return events.characters[index]?.sprite ?? '';
  const script = events[kind][index]?.script;
  return script === undefined || script === '' ? 'no script' : script;
}

export interface SelectedEvent {
  readonly kind: EventKind;
  readonly index: number;
}

export interface EventsPanelProps {
  readonly onOpenCharacter: (sprite: string) => void;
  readonly onOpenTrainer: (id: string) => void;
  /** Makes a new look for a character. Absent if it cannot be done. */
  readonly onNewLook: ((index: number) => void) | undefined;
  /** Whether there is room to load a sprite outdoors. */
  readonly canLoad: (sprite: string) => boolean;
  readonly onLoad: (sprite: string) => void;
  /** Those that are not in the project's files yet. */
  readonly newSprites: readonly string[];
  readonly map: GameMap;
  readonly maps: readonly GameMap[];
  readonly limits: EventLimits;
  readonly loader: ArtworkLoader;
  readonly selected: SelectedEvent | undefined;
  readonly onSelect: (selected: SelectedEvent | undefined) => void;
  readonly onAdd: (kind: EventKind) => void;
  readonly onChange: <K extends EventKind>(
    kind: K,
    index: number,
    change: Partial<MapEvents[K][number]>,
  ) => void;
  readonly onDelete: (kind: EventKind, index: number) => void;
}

function Details({
  map,
  maps,
  limits,
  kind,
  index,
  options,
  onChange,
  onDelete,
  onOpenCharacter,
  onOpenTrainer,
  onNewLook,
  canLoad,
  onLoad,
}: Pick<
  EventsPanelProps,
  | 'map'
  | 'maps'
  | 'limits'
  | 'onChange'
  | 'onDelete'
  | 'onOpenCharacter'
  | 'onOpenTrainer'
  | 'onNewLook'
  | 'canLoad'
  | 'onLoad'
> &
  SelectedEvent & { readonly options: EventOptions | undefined }) {
  const events = map.events ?? NO_EVENTS;
  const event = events[kind][index];
  if (!event) return null;
  const { position } = event;
  const character = kind === 'characters' ? events.characters[index] : undefined;
  const sign = kind === 'signs' ? events.signs[index] : undefined;
  const trigger = kind === 'triggers' ? events.triggers[index] : undefined;
  const problems = findEventProblems(
    maps.filter(({ id }) => id === map.id),
    limits,
  ).filter((problem) => problem.kind === kind && problem.index === index);
  const uses = character && describeUses(map, character);
  const isLoaded =
    !character || (limits.sprites.get(map.id)?.includes(character.sprite) ?? true);
  const trainerClass = map.script?.labels.find(
    ({ name }) => name === character?.script,
  )?.trainerClass;
  const change = (next: Partial<MapEvents[EventKind][number]>) => {
    onChange(kind, index, next);
  };
  return (
    <div className="cms-form">
      <div className="cms-form-row">
        {(['x', 'y'] as const).map((axis) => (
          <NumberField
            key={axis}
            label={axis.toUpperCase()}
            value={String(position[axis])}
            onChange={(value) => {
              change({ position: { ...position, [axis]: Number(value) } });
            }}
          />
        ))}
      </div>
      {character && (
        <>
          <CharacterFields
            map={map}
            sprites={limits.sprites.get(map.id)}
            event={character}
            options={options}
            onChange={change}
          />
          {!isLoaded && canLoad(character.sprite) && (
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                onLoad(character.sprite);
              }}
            >
              Load it outdoors in this group
            </button>
          )}
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onOpenCharacter(character.sprite);
            }}
          >
            Open what it looks like
          </button>
          {onNewLook && (
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                onNewLook(index);
              }}
            >
              New look for it…
            </button>
          )}
          {trainerClass !== undefined && (
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                onOpenTrainer(trainerClass);
              }}
            >
              Open trainer {readable(trainerClass)}
            </button>
          )}
        </>
      )}
      {sign && <SignFields map={map} event={sign} options={options} onChange={change} />}
      {trigger && (
        <TriggerFields map={map} event={trigger} options={options} onChange={change} />
      )}
      {problems.map(({ message }) => (
        <p key={message} className="severity-warning">
          {message}
        </p>
      ))}
      {uses !== undefined && <p className="severity-warning">{uses}</p>}
      <button
        type="button"
        className="cms-link"
        onClick={() => {
          onDelete(kind, index);
        }}
      >
        Delete {NOUNS[kind]}
      </button>
    </div>
  );
}

/** Lists and edits a map's characters, signs and triggers. */
export function EventsPanel(props: EventsPanelProps) {
  const { map, loader, limits, selected, onSelect, onAdd } = props;
  const known = useEventOptions(loader);
  const options = known && {
    ...known,
    sprites: [...known.sprites, ...props.newSprites],
  };
  const { events } = map;
  if (!events) {
    return (
      <Panel title="Events" width={280}>
        <p>
          The events of this map cannot be edited, because maps/{map.name}.asm is missing
          or contains something the editor does not understand.
        </p>
      </Panel>
    );
  }
  return (
    <Panel title="Events" width={280}>
      {EVENT_KINDS.map((kind) => (
        <section key={kind} className="event-list" aria-label={TITLES[kind]}>
          <div className="event-list-title">
            <h3>
              {TITLES[kind]}
              {kind === 'characters' &&
                `, ${events.characters.length} of ${limits.maxCharacters}`}
            </h3>
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                onAdd(kind);
              }}
            >
              Add {NOUNS[kind]}
            </button>
          </div>
          <ol className="link-list">
            {events[kind].map((_, index) => {
              const isSelected = selected?.kind === kind && selected.index === index;
              return (
                <li key={index}>
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() => {
                      onSelect(isSelected ? undefined : { kind, index });
                    }}
                  >
                    {index + 1}. {describe(kind, events, index)}
                  </button>
                  {isSelected && (
                    <Details {...props} kind={kind} index={index} options={options} />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </Panel>
  );
}
