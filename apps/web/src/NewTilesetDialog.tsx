import type { Project, Tileset } from '@crystal-map-studio/core';
import { tilesetNameProblem, type ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useId, useState } from 'react';

import type { Edits } from './mapEdits';
import { prepareTileset } from './newTilesets';

export interface NewTilesetDialogProps {
  readonly project: Project;
  readonly base: Tileset;
  readonly files: ProjectFiles;
  readonly onCreate: (id: string, apply: (edits: Edits) => Edits) => void;
  readonly onCancel: () => void;
}

export function NewTilesetDialog({
  project,
  base,
  files,
  onCreate,
  onCancel,
}: NewTilesetDialogProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [failure, setFailure] = useState<string>();
  const problem = tilesetNameProblem(name, project);
  const create = async () => {
    if (problem !== undefined) return;
    try {
      const { added, apply } = await prepareTileset(files, base, name);
      onCreate(added.tileset.id, apply);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <Dialog title="New tileset" onCancel={onCancel}>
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
            onChange={({ target }) => {
              setName(target.value);
              setFailure(undefined);
            }}
          />
        </label>
        <p id={id} className="cms-form-message" aria-live="polite">
          {failure ??
            (name === ''
              ? `It starts as a copy of ${base.name}. Nothing is written until you save.`
              : problem)}
        </p>
        <div className="cms-dialog-actions">
          <button type="submit" className="cms-button" disabled={problem !== undefined}>
            Create tileset
          </button>
          <button type="button" className="cms-link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
