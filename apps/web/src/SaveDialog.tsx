import type { Project } from '@crystal-map-studio/core';
import {
  ProjectFormatError,
  type Asset,
  type FileChange,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useEffect, useState } from 'react';

import { diffLines } from './diff';
import type { Edits } from './mapEdits';
import { download } from './platform/download';
import { createZip } from './platform/zip';
import type { ProjectFolder } from './platform/projectFolder';
import { findBlockers, findConflicts, findImageBlockers, planSave } from './saving';

type Plan =
  | { readonly state: 'planning' }
  | { readonly state: 'failed'; readonly message: string }
  | {
      readonly state: 'ready';
      readonly changes: readonly FileChange[];
      readonly conflicts: readonly string[];
    };

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ProjectFormatError) return error.message;
  console.error(error);
  return fallback;
}

const isText = (path: string) => /\.(asm|json|pal)$/.test(path);

function Change({ change }: { readonly change: FileChange }) {
  const { path, before, after } = change;
  if (!isText(path)) {
    const old = before ?? new Uint8Array();
    const length = Math.max(old.length, after.length);
    let count = 0;
    for (let index = 0; index < length; index++) {
      if (old[index] !== after[index]) count++;
    }
    return (
      <p>
        {count} {count === 1 ? 'byte changes' : 'bytes change'}
        {old.length !== after.length && ` (from ${old.length} to ${after.length} in all)`}
        .
      </p>
    );
  }
  const decode = (bytes: Uint8Array | undefined) =>
    bytes ? new TextDecoder().decode(bytes) : '';
  return (
    <ol className="diff">
      {diffLines(decode(before), decode(after)).map(({ type, number, text }, index) => (
        <li key={index} className={`diff-${type}`}>
          <span className="diff-mark">
            {type === 'added' ? '+' : '−'}
            {number}
          </span>
          <code>{text}</code>
        </li>
      ))}
    </ol>
  );
}

export interface SaveDialogProps {
  readonly project: Project;
  /** As they were when the project was opened. */
  readonly files: ProjectFiles;
  readonly folder: ProjectFolder;
  readonly edits: Edits;
  readonly assets: readonly Asset[];
  /** After everything was written. */
  readonly onSaved: () => void;
  readonly onCancel: () => void;
}

/** Shows what saving would change, and saves only once that is confirmed. */
export function SaveDialog({
  project,
  files,
  folder,
  edits,
  assets,
  onSaved,
  onCancel,
}: SaveDialogProps) {
  // What is shown must be what is saved, and nothing changes while this is open.
  const [input] = useState({ project, files, folder, edits, assets });
  const [blockers, setBlockers] = useState(() => findBlockers(project, edits));
  const [plan, setPlan] = useState<Plan>({ state: 'planning' });
  const [overwrite, setOverwrite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    let current = true;
    const prepare = async (): Promise<Plan> => {
      const imageBlockers = await findImageBlockers(
        input.files,
        input.edits,
        input.assets,
      );
      if (current) {
        setBlockers([...findBlockers(input.project, input.edits), ...imageBlockers]);
      }
      const changes = await planSave(input.files, input.project, input.edits);
      const conflicts = await findConflicts(input.folder.files, changes);
      return { state: 'ready', changes, conflicts };
    };
    prepare()
      .catch((error: unknown): Plan => ({
        state: 'failed',
        message: describeError(
          error,
          'The project’s files could not be read. Check that the folder is still available.',
        ),
      }))
      .then((next) => {
        if (current) setPlan(next);
      })
      .catch(console.error);
    return () => {
      current = false;
    };
  }, [input]);

  const { write } = folder;
  const changes = plan.state === 'ready' ? plan.changes : [];
  const conflicts = plan.state === 'ready' ? plan.conflicts : [];
  const canSave =
    changes.length > 0 &&
    blockers.length === 0 &&
    (conflicts.length === 0 || overwrite) &&
    !saving;

  const save = async () => {
    if (!canSave) return;
    if (!write) {
      const entries = changes.map(({ path, after }) => ({ path, bytes: after }));
      download(`${project.name}-changes.zip`, createZip(entries), 'application/zip');
      return;
    }
    setSaving(true);
    setProblem(undefined);
    let saved = 0;
    try {
      // Again, since the dialog may have been open for a while.
      const late = await findConflicts(folder.files, changes);
      if (late.some((path) => !conflicts.includes(path))) {
        setPlan({ state: 'ready', changes, conflicts: late });
        setOverwrite(false);
        setSaving(false);
        return;
      }
      await write(
        changes.map(({ path, after }) => ({ path, bytes: after })),
        () => saved++,
      );
      onSaved();
    } catch (error) {
      setSaving(false);
      setProblem(
        `${describeError(error, 'A file could not be written.')} ${saved} of ${changes.length} files were saved. Check that the folder is available and that you allowed changes to it, then try again.`,
      );
    }
  };

  return (
    <Dialog
      title="Save changes"
      onCancel={() => {
        // Closing would not stop the writing.
        if (!saving) onCancel();
      }}
      wide
    >
      {plan.state === 'planning' && <p>Finding what changed…</p>}
      {plan.state === 'failed' && <p className="severity-error">{plan.message}</p>}
      {blockers.length > 0 && (
        <div className="save-notice" role="group" aria-label="Problems to fix first">
          <p className="severity-error">
            These would break the game, so fix them before saving:
          </p>
          <ul>
            {blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="save-notice" role="group" aria-label="Files changed elsewhere">
          <p className="severity-warning">
            {conflicts.length === 1 ? 'This file was' : 'These files were'} changed by
            something else since you opened the project:
          </p>
          <ul>
            {conflicts.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={overwrite}
              onChange={({ target }) => {
                setOverwrite(target.checked);
              }}
            />
            Replace {conflicts.length === 1 ? 'it' : 'them'}, and lose those changes
          </label>
        </div>
      )}
      {plan.state === 'ready' && (
        <>
          <p>
            {changes.length === 0
              ? 'Nothing needs to be saved.'
              : `${changes.length === 1 ? '1 file' : `${changes.length} files`} in ${project.name} will change. Nothing else is touched.`}
          </p>
          <div className="save-files">
            {changes.map((change) => (
              <details key={change.path}>
                <summary>
                  {change.path}
                  {change.before ? '' : ' (new)'}
                </summary>
                <Change change={change} />
              </details>
            ))}
          </div>
        </>
      )}
      {!write && changes.length > 0 && (
        <p>
          This browser cannot write to folders. Extract the zip over your project’s folder
          instead. Your edits stay here, unsaved.
        </p>
      )}
      <p aria-live="polite" className="severity-error">
        {problem}
      </p>
      <div className="cms-dialog-actions">
        <button
          type="button"
          className="cms-button"
          disabled={!canSave}
          onClick={() => {
            void save();
          }}
        >
          {saving ? 'Saving…' : write ? 'Save to project' : 'Download zip'}
        </button>
        <button type="button" className="cms-link" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
