import { describeImage, prepareImage } from '@crystal-map-studio/assets';
import type { CharacterSprite, Project } from '@crystal-map-studio/core';
import {
  nextSpriteNumber,
  spriteFromName,
  spriteNameProblem,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useId, useState } from 'react';

import { knownImage, rememberImage } from './imageEdits';
import type { Edits, NewCharacter } from './mapEdits';

const WIDTH = 16;

const KIND_LABELS = {
  walking: 'walks',
  standing: 'turns',
  still: 'stays still',
} as const;

export interface NewCharacterDialogProps {
  readonly project: Project;
  /** With the edits' new images. */
  readonly files: ProjectFiles;
  readonly edits: Edits;
  readonly basedOn: CharacterSprite | undefined;
  /** Every sprite's name, with those that are not characters. */
  readonly taken: readonly string[];
  /** The picture to give it, in place of a copy. */
  readonly image?: () => Promise<Uint8Array>;
  readonly onCreate: (character: NewCharacter) => void;
  readonly onCancel: () => void;
}

/** Creates a character that starts as a copy of another. */
export function NewCharacterDialog({
  project,
  files,
  edits,
  basedOn,
  taken,
  image: given,
  onCreate,
  onCancel,
}: NewCharacterDialogProps) {
  const id = useId();
  const models = project.sprites.filter(({ imagePath }) => imagePath !== undefined);
  const [name, setName] = useState('');
  const [modelId, setModelId] = useState(
    basedOn?.id ?? (models.find(({ kind }) => kind === 'walking') ?? models[0])?.id ?? '',
  );
  const [file, setFile] = useState<File>();
  const [failure, setFailure] = useState<string>();
  const model = models.find((one) => one.id === modelId);
  const nameProblem = spriteNameProblem(name, project, taken);

  const create = async () => {
    const path = model?.imagePath;
    if (nameProblem !== undefined || !model || path === undefined) return;
    try {
      const original = edits.images.get(path)?.current ?? (await files.read(path));
      if (!original) throw new Error(`${path} is missing.`);
      const { width, height } = await describeImage(original);
      if (width !== WIDTH) {
        throw new Error(`${model.id} is drawn in a special way, so it cannot be copied.`);
      }
      const chosen = given && (await given());
      if (chosen) {
        const size = await describeImage(chosen);
        if (size.width !== width || size.height !== height) {
          throw new Error(
            `${model.id} is ${width} × ${height} pixels, and this picture ${size.width} × ${size.height}. Choose one that moves as it should.`,
          );
        }
      }
      const image = chosen
        ? new Uint8Array(chosen)
        : file
          ? await prepareImage(new Uint8Array(await file.arrayBuffer()), {
              width,
              height,
              colors: 'gray',
            })
          : new Uint8Array(original);
      const known = file || chosen ? undefined : knownImage(original);
      if (known) rememberImage(image, known);
      const sprite = spriteFromName(name);
      const words = sprite.replace('SPRITE_', '').toLowerCase().split('_');
      const graphics = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1));
      onCreate({
        image,
        sprite: {
          ...model,
          id: sprite,
          number: nextSpriteNumber(project.sprites),
          graphics: `${graphics.join('')}SpriteGFX`,
          imagePath: `gfx/sprites/${words.join('_')}.png`,
        },
      });
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <Dialog title="New character" onCancel={onCancel}>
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
        <label>
          {given ? 'Moves as' : 'Starts as a copy of'}
          <select
            className="cms-input"
            value={modelId}
            onChange={({ target }) => {
              setModelId(target.value);
              setFailure(undefined);
            }}
          >
            {models.map((one) => (
              <option key={one.id} value={one.id}>
                {one.id} ({KIND_LABELS[one.kind]})
              </option>
            ))}
          </select>
        </label>
        {!given && (
          <label>
            Use a PNG of the same size instead (optional)
            <input
              className="cms-input"
              type="file"
              accept="image/png,.png"
              onChange={({ target }) => {
                setFile(target.files?.[0]);
                setFailure(undefined);
              }}
            />
          </label>
        )}
        <p id={id} className="cms-form-message" aria-live="polite">
          {failure ??
            (name === ''
              ? 'It moves as the character it starts as. Nothing is written until you save.'
              : (nameProblem ??
                `It will be called ${spriteFromName(name)} in the source.`))}
        </p>
        <div className="cms-dialog-actions">
          <button
            type="submit"
            className="cms-button"
            disabled={nameProblem !== undefined || !model}
          >
            Create character
          </button>
          <button type="button" className="cms-link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
