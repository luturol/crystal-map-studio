import { prepareImage } from '@crystal-map-studio/assets';
import {
  classNameProblem,
  shownText,
  TEXT_WIDTH,
  tooWide,
  type Color,
  type Project,
  type TrainerClass,
} from '@crystal-map-studio/core';
import type { Asset, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { useCallback, useRef, useState } from 'react';

import { Frame } from './Animation';
import { Thumbnail } from './Assets';
import { readable } from './format';
import { knownImage, rememberImage } from './imageEdits';
import {
  addTrainerPicture,
  allMaps,
  editTrainerName,
  editTrainerPicture,
  type Edits,
} from './mapEdits';
import { GRAYS, useImages } from './spriteImages';
import { nextStroke } from './stroke';
import type { MapEdits } from './useMapEdits';

const SIZE = 56;
/** Battles with these show the name the player chose: see `PlaceEnemysName`. */
const RIVALS = /^RIVAL[12]$/;

interface StudioProps {
  /** With the edits. */
  readonly project: Project;
  /** As the files have it. */
  readonly source: Project;
  /** With the edits' new images. */
  readonly files: ProjectFiles;
  readonly assets: readonly Asset[];
  readonly edits: MapEdits;
  readonly onSelect: (id: string | undefined) => void;
  readonly onOpenAsset: (path: string) => void;
  readonly onOpenMap: (id: string) => void;
}

const fileName = (path: string) => path.replace(/^.*\/|\.png$/g, '');

const isEdited = ({ id, imagePath }: TrainerClass, edits: MapEdits) =>
  edits.trainerNames.has(id) ||
  edits.trainerPictures.has(id) ||
  edits.unsaved.files.has(imagePath ?? '');

function Gallery({ project, files, assets, edits, onSelect }: StudioProps) {
  return (
    <div className="gallery" role="group" aria-label="Trainers" tabIndex={0}>
      <ul className="gallery-list">
        {project.trainers.map((trainer) => {
          const { id, imagePath } = trainer;
          const asset = assets.find(({ path }) => path === imagePath);
          const open = () => {
            onSelect(id);
          };
          return (
            <li key={id}>
              {asset ? (
                <Thumbnail
                  key={asset.path}
                  name={readable(id)}
                  asset={asset}
                  files={files}
                  replaced={edits.images.get(asset.path)?.current}
                  isEdited={isEdited(trainer, edits)}
                  onOpen={open}
                />
              ) : (
                <button type="button" onClick={open}>
                  {readable(id)}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Picture({
  asset,
  ...props
}: StudioProps & { readonly asset: Asset; readonly id: string }) {
  const { files, assets, edits, id } = props;
  const { image, error, isMissing } = useImages(asset, assets, files, edits.edits);
  const palette: readonly Color[] = image?.palette ?? GRAYS;
  const colorsAt = useCallback(() => palette, [palette]);
  if (error !== undefined || isMissing) {
    return <p>{error ?? `${asset.path} is missing.`}</p>;
  }
  if (!image) return null;
  return (
    <Frame
      image={image}
      frame={0}
      colorsAt={colorsAt}
      isTransparent={false}
      scale={2}
      label={`${readable(id)} in battle`}
    />
  );
}

interface NameFieldProps {
  readonly name: string;
  readonly glyphs: readonly string[];
  readonly onChange: (name: string, stroke: number) => void;
}

function NameField({ name, glyphs, onChange }: NameFieldProps) {
  // What is typed while it cannot be used.
  const [draft, setDraft] = useState<string>();
  const stroke = useRef(0);
  const problem = draft === undefined ? undefined : classNameProblem(draft, glyphs);
  return (
    <label>
      Name in battle
      <input
        className="cms-input"
        value={draft ?? name}
        onFocus={() => {
          stroke.current = nextStroke();
        }}
        onBlur={() => {
          setDraft(undefined);
        }}
        onChange={({ target: { value } }) => {
          if (classNameProblem(value, glyphs) === undefined) {
            setDraft(undefined);
            onChange(value, stroke.current);
          } else setDraft(value);
        }}
      />
      <span aria-live="polite" className="severity-error">
        {problem}
      </span>
    </label>
  );
}

function Details(props: StudioProps & { readonly trainer: TrainerClass }) {
  const { project, source, files, assets, edits, trainer } = props;
  const { id, name, picture, imagePath, paletteLabel, trainers } = trainer;
  const [shownTrainer, setShownTrainer] = useState(trainers[0]);
  const [failure, setFailure] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const asset = assets.find(({ path }) => path === imagePath);

  const dispatch = (change: (before: Edits) => Edits, stroke?: number) => {
    edits.dispatch({
      type: 'change',
      place: { kind: 'trainer', id },
      ...(stroke !== undefined && { stroke }),
      change,
    });
  };

  // Each picture that can be chosen, once.
  const pictures = new Map<string, string>();
  for (const one of [...source.trainers, ...edits.newPictures]) {
    if (one.imagePath !== undefined) pictures.set(one.picture, one.imagePath);
  }
  const choices = [...pictures].toSorted(([, a], [, b]) =>
    fileName(a).localeCompare(fileName(b)),
  );
  const sharing = project.trainers.filter(
    (one) => one.imagePath === imagePath && one.id !== id,
  );
  const maps = allMaps(project).filter(({ script }) =>
    script?.trainerClasses.includes(id),
  );
  const original = source.trainers.find((one) => one.id === id);
  const isOriginalUsed = project.trainers.some(
    (one) => one.picture === original?.picture,
  );
  const wide = RIVALS.test(id) ? [] : tooWide(trainer, project.glyphs);

  /** Adds a picture from a file, or a copy of the one it has. */
  const addPicture = async (file?: File) => {
    try {
      let image: Uint8Array;
      if (file) {
        image = await prepareImage(new Uint8Array(await file.arrayBuffer()), {
          width: SIZE,
          height: SIZE,
          colors: 'color',
        });
      } else {
        const original =
          imagePath === undefined
            ? undefined
            : (edits.images.get(imagePath)?.current ?? (await files.read(imagePath)));
        if (!original) throw new Error('The picture is missing.');
        image = new Uint8Array(original);
        const known = knownImage(original);
        if (known) rememberImage(image, known);
      }
      const base = id.toLowerCase();
      const pathOf = (count: number) => `gfx/trainers/${base}_${count}.png`;
      let number = 2;
      while (
        edits.newPictures.some((one) => one.imagePath === pathOf(number)) ||
        (await files.read(pathOf(number)))
      ) {
        number++;
      }
      const words = base
        .split('_')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
      const label = `${words.join('')}_${number}Pic`;
      dispatch((before) =>
        addTrainerPicture(before, source, id, {
          picture: label,
          imagePath: pathOf(number),
          image,
        }),
      );
      setFailure(undefined);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const caption = RIVALS.test(id)
    ? '(the rival’s name)'
    : `${shownText(name ?? '')} ${shownText(shownTrainer ?? '')}`;
  return (
    <div className="character-details">
      <div className="trainer-preview">
        <div className="battle-screen">
          {asset ? <Picture key={asset.path} {...props} asset={asset} id={id} /> : null}
          <p>{`${caption}\nwants to battle!`}</p>
        </div>
        <p>As a battle begins. The player and the game’s own letters are not shown.</p>
        {trainers.length > 1 && (
          <div className="cms-form">
            <label>
              Trainer
              <select
                className="cms-input"
                value={shownTrainer}
                onChange={({ target }) => {
                  setShownTrainer(target.value);
                }}
              >
                {trainers.map((one) => (
                  <option key={one}>{one}</option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
      <div className="character-facts">
        <div className="cms-form">
          {name === undefined ? (
            <p>Its name cannot be edited, because it was not found.</p>
          ) : (
            <NameField
              name={name}
              glyphs={project.glyphs}
              onChange={(next, stroke) => {
                dispatch((before) => editTrainerName(before, source, id, next), stroke);
              }}
            />
          )}
        </div>
        {RIVALS.test(id) ? (
          <p>Battles show the name that the player gave the rival instead.</p>
        ) : (
          name !== undefined && <p>Write # for POKé, and &lt;PKMN&gt; for PKMN.</p>
        )}
        {wide.length > 0 && (
          <p className="severity-warning">
            With this name, more than {TEXT_WIDTH} letters are needed for{' '}
            {wide.map(shownText).join(', ')}, so the text box would look broken.
          </p>
        )}
        <div className="cms-form">
          <label>
            Picture
            <select
              className="cms-input"
              value={picture}
              onChange={({ target }) => {
                const path = pictures.get(target.value);
                if (path === undefined) return;
                const chosen = { picture: target.value, imagePath: path };
                dispatch((before) => editTrainerPicture(before, source, id, chosen));
              }}
            >
              {imagePath === undefined && <option value={picture}>{picture}</option>}
              {choices.map(([label, path]) => (
                <option key={label} value={label}>
                  {fileName(path)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="trainer-actions">
          <button
            type="button"
            className="cms-button"
            disabled={!asset}
            onClick={() => {
              if (asset) props.onOpenAsset(asset.path);
            }}
          >
            Draw
          </button>
          <button
            type="button"
            className="cms-link"
            disabled={!asset}
            onClick={() => {
              void addPicture();
            }}
          >
            Use a copy
          </button>
          <button
            type="button"
            className="cms-link"
            onClick={() => input.current?.click()}
          >
            Use a new PNG…
          </button>
          <input
            ref={input}
            type="file"
            accept="image/png,.png"
            aria-label="New picture"
            hidden
            onChange={({ target }) => {
              const file = target.files?.[0];
              target.value = '';
              if (file) void addPicture(file);
            }}
          />
        </div>
        <p aria-live="polite" className="severity-error">
          {failure !== undefined && `The picture was not added. ${failure}`}
        </p>
        {sharing.length > 0 && (
          <p>
            Drawing on it also changes {sharing.map((one) => readable(one.id)).join(', ')}
            . Use a copy to change only this one.
          </p>
        )}
        {paletteLabel !== undefined && (
          <p className="severity-warning">
            The game also uses these colors as {paletteLabel}, so another picture changes
            them there too.
          </p>
        )}
        {original && original.picture !== picture && !isOriginalUsed && (
          <p>
            No trainer has {fileName(original.imagePath ?? original.picture)} any more, so
            saving takes it out of the game. The PNG stays in the project’s folder.
          </p>
        )}
        <h3>On maps</h3>
        {maps.length === 0 ? (
          <p>No map’s script battles it. Other parts of the game still can.</p>
        ) : (
          <ul className="asset-maps">
            {maps.map((map) => (
              <li key={map.id}>
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => {
                    props.onOpenMap(map.id);
                  }}
                >
                  {map.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** What each class of trainer is called and looks like in battle. */
export function TrainerStudio({
  selectedId,
  ...props
}: StudioProps & { readonly selectedId: string | undefined }) {
  const { project, onSelect } = props;
  const trainer = project.trainers.find(({ id }) => id === selectedId);
  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{trainer ? readable(trainer.id) : 'Trainers'}</h2>
        {trainer && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onSelect(undefined);
            }}
          >
            All trainers
          </button>
        )}
      </div>
      {trainer ? (
        <Details key={trainer.id} {...props} trainer={trainer} />
      ) : project.trainers.length === 0 ? (
        <p className="map-notice severity-warning">
          No trainers could be read from data/trainers/pic_pointers.asm.
        </p>
      ) : (
        <Gallery {...props} />
      )}
    </div>
  );
}
