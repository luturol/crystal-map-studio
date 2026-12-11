import type { Project } from '@crystal-map-studio/core';
import { Dialog } from '@crystal-map-studio/ui';

import type { Place } from './mapEdits';
import { findBlockers } from './saving';
import type { Edits } from './mapEdits';

export interface Change {
  readonly label: string;
  readonly place: Place;
}

export interface ChangesDialogProps {
  /** As the files have it. */
  readonly project: Project;
  readonly edits: Edits;
  readonly changes: readonly Change[];
  readonly onOpen: (place: Place) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/** Everything that is not saved yet, and what has to be fixed first. */
export function ChangesDialog({
  project,
  edits,
  changes,
  onOpen,
  onSave,
  onCancel,
}: ChangesDialogProps) {
  const problems = findBlockers(project, edits);
  return (
    <Dialog title="Edits not saved" onCancel={onCancel}>
      <ul className="change-list" aria-label="Edits">
        {changes.map(({ label, place }) => (
          <li key={`${place.kind}:${place.id}:${label}`}>
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                onOpen(place);
              }}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
      {problems.length > 0 && (
        <>
          <p className="severity-error">These have to be fixed before saving:</p>
          <ul aria-label="Problems">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </>
      )}
      <div className="cms-dialog-actions">
        <button type="button" className="cms-button" onClick={onSave}>
          Save changes…
        </button>
        <button type="button" className="cms-link" onClick={onCancel}>
          Keep editing
        </button>
      </div>
    </Dialog>
  );
}
