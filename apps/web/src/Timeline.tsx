import {
  addCommand,
  addRepeat,
  changeCommand,
  findAnimationProblem,
  moveCommand,
  playAnimation,
  removeCommand,
  type PlayedStep,
} from '@crystal-map-studio/animation';
import type { AnimationCommand } from '@crystal-map-studio/core';
import {
  AsmDocument,
  readAnimation,
  writeAnimation,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useRef, useState } from 'react';

import { download } from './platform/download';
import { Frame, Player, type PlayerProps } from './Animation';

const KINDS = [
  { id: 'entrance', label: 'Entrance' },
  { id: 'idle', label: 'Idle' },
] as const;
type Kind = (typeof KINDS)[number]['id'];

/** How long the picture rests before the preview plays it again. */
const REST_TICKS = 30;
const MAX_BYTE = 255;

type Commands = readonly AnimationCommand[];

/** `null` if a file is missing or not understood, and `undefined` until that is known. */
export function useAnimation(
  files: ProjectFiles,
  path: string | undefined,
): Commands | null | undefined {
  const [found, setFound] = useState<{ path: string; commands: Commands | null }>();
  useEffect(() => {
    if (path === undefined) return;
    let current = true;
    const load = async () => {
      const bytes = await files.read(path);
      return (bytes && readAnimation(AsmDocument.fromBytes(bytes))) ?? null;
    };
    load().then(
      (commands) => {
        if (current) setFound({ path, commands });
      },
      () => {
        if (current) setFound({ path, commands: null });
      },
    );
    return () => {
      current = false;
    };
  }, [files, path]);
  return found && found.path === path ? found.commands : undefined;
}

interface NumberFieldProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

function NumberField({ label, value, min, max, onChange }: NumberFieldProps) {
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
          const isValid = /^\d+$/.test(target.value) && number >= min && number <= max;
          if (isValid) onChange(number);
        }}
      />
    </label>
  );
}

function describe(command: AnimationCommand): string {
  switch (command.type) {
    case 'frame':
      return `Frame ${command.frame}, ${command.duration} ticks`;
    case 'setRepeat':
      return `Repeat ${command.count} times`;
    case 'goBack':
      return `Back to step ${command.to + 1}`;
  }
}

interface FieldsProps {
  readonly command: AnimationCommand;
  readonly index: number;
  readonly frameCount: number;
  readonly onChange: (command: AnimationCommand) => void;
}

function Fields({ command, index, frameCount, onChange }: FieldsProps) {
  switch (command.type) {
    case 'frame':
      return (
        <>
          <NumberField
            label="Frame"
            value={command.frame}
            min={0}
            max={frameCount - 1}
            onChange={(frame) => {
              onChange({ ...command, frame });
            }}
          />
          <NumberField
            label="Ticks"
            value={command.duration}
            min={1}
            max={MAX_BYTE}
            onChange={(duration) => {
              onChange({ ...command, duration });
            }}
          />
        </>
      );
    case 'setRepeat':
      return (
        <NumberField
          label="Times"
          value={command.count}
          min={1}
          max={MAX_BYTE}
          onChange={(count) => {
            onChange({ ...command, count });
          }}
        />
      );
    case 'goBack':
      return (
        <NumberField
          label="Step"
          value={command.to + 1}
          min={1}
          max={Math.max(1, index)}
          onChange={(step) => {
            onChange({ ...command, to: step - 1 });
          }}
        />
      );
  }
}

export interface TimelineProps extends Omit<
  PlayerProps,
  'name' | 'steps' | 'mirrored' | 'onStep' | 'scale'
> {
  readonly paths: { readonly entrance: string; readonly idle: string };
  readonly files: ProjectFiles;
  readonly edited: ReadonlyMap<string, { readonly current: Commands }>;
  /** Tells which frame the preview shows. */
  readonly onFrame?: (frame: number) => void;
  readonly onEdit: (
    path: string,
    original: Commands,
    edit: (commands: Commands) => Commands,
  ) => void;
}

/** Plays and edits a Pokémon's animations. */
export function Timeline({
  paths,
  files,
  edited,
  onFrame,
  onEdit,
  ...look
}: TimelineProps) {
  const [kind, setKind] = useState<Kind>('entrance');
  const [selectedIndex, setSelected] = useState<number>();
  const [playing, setPlaying] = useState<number>();
  const [importProblem, setImportProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const path = paths[kind];
  const original = useAnimation(files, path);
  const commands = edited.get(path)?.current ?? original;
  const { image } = look;
  const frameCount = Math.floor(image.height / image.width);

  if (commands === undefined) return null;
  const tabs = (
    <div className="map-tools" role="group" aria-label="Animations">
      {KINDS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === kind}
          onClick={() => {
            setKind(id);
            setSelected(undefined);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
  if (!commands || !original) {
    return (
      <section className="timeline" aria-label="Animation">
        {tabs}
        <p>
          This animation cannot be edited, because {path} is missing or contains something
          the editor does not understand.
        </p>
      </section>
    );
  }

  const edit = (change: (current: Commands) => Commands) => {
    onEdit(path, original, change);
  };
  const problem = findAnimationProblem(commands, frameCount);
  const rest: PlayedStep = { command: -1, frame: 0, ticks: REST_TICKS };
  const steps = [...(playAnimation(commands) ?? []), rest];
  const selected =
    selectedIndex !== undefined && selectedIndex < commands.length
      ? selectedIndex
      : undefined;
  const command = selected === undefined ? undefined : commands[selected];

  return (
    <section className="timeline" aria-label="Animation">
      <div className="timeline-player">
        {tabs}
        <Player
          key={kind}
          {...look}
          name={`${kind} animation`}
          steps={steps}
          scale={2}
          onStep={(current) => {
            setPlaying(current);
            onFrame?.(steps.find((one) => one.command === current)?.frame ?? 0);
          }}
        />
      </div>
      <div className="timeline-steps">
        <ol aria-label="Steps">
          {commands.map((item, index) => (
            <li key={index}>
              <button
                type="button"
                aria-pressed={index === selected}
                aria-current={index === playing ? 'step' : undefined}
                onClick={() => {
                  setSelected(index === selected ? undefined : index);
                }}
              >
                <span>{index + 1}</span>
                {item.type === 'frame' && (
                  <Frame {...look} frame={item.frame} scale={1} />
                )}
                <span>{describe(item)}</span>
              </button>
            </li>
          ))}
        </ol>
        {problem !== undefined && <p className="severity-error">{problem}</p>}
        {importProblem !== undefined && <p className="severity-error">{importProblem}</p>}
        <div className="timeline-fields cms-form-row">
          {command && selected !== undefined && (
            <>
              <Fields
                command={command}
                index={selected}
                frameCount={frameCount}
                onChange={(next) => {
                  edit((current) => changeCommand(current, selected, next));
                }}
              />
              <button
                type="button"
                className="cms-link"
                disabled={selected === 0}
                onClick={() => {
                  edit((current) => moveCommand(current, selected, selected - 1));
                  setSelected(selected - 1);
                }}
              >
                Move earlier
              </button>
              <button
                type="button"
                className="cms-link"
                disabled={selected === commands.length - 1}
                onClick={() => {
                  edit((current) => moveCommand(current, selected, selected + 1));
                  setSelected(selected + 1);
                }}
              >
                Move later
              </button>
              {command.type === 'frame' && (
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => {
                    edit((current) => addRepeat(current, selected, 2));
                    setSelected(selected + 1);
                  }}
                >
                  Repeat
                </button>
              )}
              <button
                type="button"
                className="cms-link"
                onClick={() => {
                  edit((current) => removeCommand(current, selected));
                  setSelected(undefined);
                }}
              >
                Delete step
              </button>
            </>
          )}
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              download(
                `${path.replace(/^.*\/|\.asm$/g, '')}.asm`,
                new TextEncoder().encode(writeAnimation(commands)),
                'text/plain',
              );
            }}
          >
            Export steps
          </button>
          <button
            type="button"
            className="cms-link"
            onClick={() => input.current?.click()}
          >
            Import steps…
          </button>
          <input
            ref={input}
            type="file"
            accept=".asm,text/plain"
            aria-label="Steps to import"
            hidden
            onChange={({ target }) => {
              const chosen = target.files?.[0];
              target.value = '';
              if (!chosen) return;
              void chosen.arrayBuffer().then((buffer) => {
                const read = readAnimation(AsmDocument.fromBytes(new Uint8Array(buffer)));
                if (!read) {
                  setImportProblem(
                    'The file was not imported: it is not an animation, with frame, setrepeat, dorepeat and endanim.',
                  );
                  return;
                }
                setImportProblem(undefined);
                edit(() => read);
              });
            }}
          />
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              const index = selected === undefined ? commands.length : selected + 1;
              edit((current) =>
                addCommand(current, index, { type: 'frame', frame: 0, duration: 10 }),
              );
              setSelected(index);
            }}
          >
            Add step
          </button>
        </div>
      </div>
    </section>
  );
}
