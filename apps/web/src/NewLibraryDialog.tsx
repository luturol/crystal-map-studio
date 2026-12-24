import {
  FRONT_WIDTHS,
  LIBRARY_KINDS,
  type LibraryItem,
  type LibraryKind,
} from '@crystal-map-studio/core';
import type { Asset, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useId, useState } from 'react';

import { blankImage, importImage, libraryNameProblem, MAX_LIBRARY_NAME } from './library';
import type { Edits } from './mapEdits';

const KINDS = Object.keys(LIBRARY_KINDS) as LibraryKind[];
const MAX_FRAMES = 16;

type Start = 'blank' | 'file' | 'project';

export interface NewLibraryDialogProps {
  /** Images of the project, with those of the library. */
  readonly assets: readonly Asset[];
  readonly files: ProjectFiles;
  readonly edits: Edits;
  readonly folders: readonly string[];
  readonly onCreate: (
    details: Omit<LibraryItem, 'id'>,
    image: Uint8Array,
  ) => Promise<void>;
  readonly onCancel: () => void;
}

/** Adds a picture to the library: blank, from a PNG, or a copy of one of the project. */
export function NewLibraryDialog({
  assets,
  files,
  edits,
  folders,
  onCreate,
  onCancel,
}: NewLibraryDialogProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [kind, setKind] = useState<LibraryKind>('character-walking');
  const [width, setWidth] = useState(56);
  const [frames, setFrames] = useState(2);
  const [start, setStart] = useState<Start>('blank');
  const [file, setFile] = useState<File>();
  const [copied, setCopied] = useState('');
  const [failure, setFailure] = useState<string>();
  const problem = libraryNameProblem(name);
  const images = assets.filter(({ colors }) => colors === LIBRARY_KINDS[kind].colors);

  const create = async () => {
    if (problem !== undefined) return;
    try {
      let image: Uint8Array;
      if (start === 'blank') image = await blankImage(kind, width, frames);
      else if (start === 'file') {
        if (!file) throw new Error('Choose a PNG.');
        image = await importImage(kind, new Uint8Array(await file.arrayBuffer()));
      } else {
        const bytes =
          edits.images.get(copied)?.current ??
          (copied === '' ? undefined : await files.read(copied));
        if (!bytes) throw new Error('Choose an image of the project.');
        image = await importImage(kind, bytes);
      }
      await onCreate({ name, folder, kind }, image);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setFailure(undefined);
    };

  return (
    <Dialog title="New picture" onCancel={onCancel}>
      <form
        className="cms-form"
        aria-describedby={id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <label>
          Name
          <input
            className="cms-input"
            value={name}
            maxLength={MAX_LIBRARY_NAME}
            onChange={({ target }) => {
              changed(setName)(target.value);
            }}
          />
        </label>
        <label>
          Folder (optional)
          <input
            className="cms-input"
            value={folder}
            list={`${id}-folders`}
            onChange={({ target }) => {
              setFolder(target.value);
            }}
          />
          <datalist id={`${id}-folders`}>
            {folders.map((one) => (
              <option key={one} value={one} />
            ))}
          </datalist>
        </label>
        <label>
          Kind
          <select
            className="cms-input"
            value={kind}
            onChange={({ target }) => {
              changed(setKind)(target.value as LibraryKind);
            }}
          >
            {KINDS.map((one) => (
              <option key={one} value={one}>
                {LIBRARY_KINDS[one].label}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="cms-form">
          <legend>Start with</legend>
          {(
            [
              ['blank', 'A blank picture'],
              ['file', 'A PNG'],
              ['project', 'A copy of an image of the project'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="checkbox">
              <input
                type="radio"
                name={`${id}-start`}
                checked={start === value}
                onChange={() => {
                  changed(setStart)(value);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {start === 'blank' && kind === 'pokemon-front' && (
          <div className="cms-form-row">
            <label>
              Size
              <select
                className="cms-input"
                value={width}
                onChange={({ target }) => {
                  setWidth(Number(target.value));
                }}
              >
                {FRONT_WIDTHS.map((one) => (
                  <option key={one} value={one}>
                    {one / 8} × {one / 8} tiles
                  </option>
                ))}
              </select>
            </label>
            <label>
              Frames
              <input
                className="cms-input"
                type="number"
                min={1}
                max={MAX_FRAMES}
                value={frames}
                onChange={({ target }) => {
                  const value = Number(target.value);
                  if (Number.isInteger(value) && value >= 1 && value <= MAX_FRAMES) {
                    setFrames(value);
                  }
                }}
              />
            </label>
          </div>
        )}
        {start === 'file' && (
          <label>
            PNG
            <input
              className="cms-input"
              type="file"
              accept="image/png,.png"
              onChange={({ target }) => {
                changed(setFile)(target.files?.[0]);
              }}
            />
          </label>
        )}
        {start === 'project' && (
          <label>
            Image
            <select
              className="cms-input"
              value={copied}
              onChange={({ target }) => {
                changed(setCopied)(target.value);
              }}
            >
              <option value="">Choose one</option>
              {images.map((one) => (
                <option key={one.path} value={one.path}>
                  {one.name} ({one.path})
                </option>
              ))}
            </select>
          </label>
        )}
        <p id={id} className="cms-form-message" aria-live="polite">
          {failure ??
            (name === ''
              ? 'It goes in the project’s library folder, which building ignores. Nothing else changes.'
              : problem)}
        </p>
        <div className="cms-dialog-actions">
          <button type="submit" className="cms-button" disabled={problem !== undefined}>
            Create picture
          </button>
          <button type="button" className="cms-link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
