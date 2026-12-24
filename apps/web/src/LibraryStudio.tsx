import { readImages } from '@crystal-map-studio/assets';
import { LIBRARY_KINDS, type LibraryItem, type Project } from '@crystal-map-studio/core';
import {
  AsmDocument,
  libraryPaths,
  readAnimation,
  writeAnimation,
  type ArtworkLoader,
  type Asset,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useState } from 'react';

import { Thumbnail } from './Assets';
import { AssetView } from './AssetView';
import { useEventOptions } from './EventsPanel';
import { readable } from './format';
import { makeLibraryItem, libraryNameProblem, MAX_LIBRARY_NAME } from './library';
import { freeLookId, unusedName } from './looks';
import {
  addLibraryItem,
  addTrainerPicture,
  addVariant,
  createCharacter,
  removeLibraryItem,
  renameLibraryItem,
  type Edits,
} from './mapEdits';
import { NewCharacterDialog } from './NewCharacterDialog';
import { NewLibraryDialog } from './NewLibraryDialog';
import { listPokemon } from './pokemon';
import type { MapEdits } from './useMapEdits';

export interface LibraryStudioProps {
  /** With the edits. */
  readonly project: Project;
  /** As the files have it. */
  readonly source: Project;
  readonly loader: ArtworkLoader;
  /** With the edits' new files. */
  readonly files: ProjectFiles;
  /** With those of the library. */
  readonly assets: readonly Asset[];
  readonly edits: MapEdits;
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string | undefined) => void;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenAsset: (path: string) => void;
  readonly onOpenCharacter: (id: string) => void;
  readonly onOpenTrainer: (id: string) => void;
  readonly onOpenPokemon: (folder: string) => void;
}

const folderOf = (item: LibraryItem) => item.folder || 'No folder';

/** The picture of an item as it is now, with what was drawn. */
async function currentImage(item: LibraryItem, files: ProjectFiles, edits: Edits) {
  const { image } = libraryPaths(item);
  const bytes = edits.images.get(image)?.current ?? (await files.read(image));
  if (!bytes) throw new Error(`${image} is missing.`);
  return bytes;
}

async function currentAnimation(path: string, files: ProjectFiles, edits: Edits) {
  const edited = edits.animations.get(path)?.current;
  if (edited) return edited;
  const bytes = await files.read(path);
  return (bytes && readAnimation(AsmDocument.fromBytes(bytes))) ?? undefined;
}

function Gallery({ project, files, assets, edits, onSelect }: LibraryStudioProps) {
  const items = project.library ?? [];
  const folders = [...new Set(items.map(folderOf))].toSorted();
  if (items.length === 0) {
    return (
      <p className="map-notice">
        The library is empty. Create a picture to draw on it, without changing anything in
        the game.
      </p>
    );
  }
  return (
    <div className="gallery" role="group" aria-label="Library" tabIndex={0}>
      {folders.map((folder) => (
        <section key={folder} aria-label={folder}>
          <h3>{folder}</h3>
          <ul className="gallery-list">
            {items
              .filter((item) => folderOf(item) === folder)
              .map((item) => {
                const asset = assets.find(
                  ({ path }) => path === libraryPaths(item).image,
                );
                return (
                  <li key={item.id}>
                    {asset && (
                      <Thumbnail
                        asset={asset}
                        files={files}
                        replaced={edits.images.get(asset.path)?.current}
                        isEdited={edits.images.has(asset.path)}
                        onOpen={() => {
                          onSelect(item.id);
                        }}
                      />
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface ItemProps extends LibraryStudioProps {
  readonly item: LibraryItem;
}

function NameFields({ item, source, edits }: ItemProps) {
  const [name, setName] = useState(item.name);
  const [folder, setFolder] = useState(item.folder);
  const problem = libraryNameProblem(name);
  const isSame = name.trim() === item.name && folder.trim() === item.folder;
  return (
    <form
      className="cms-form-row library-names"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (problem !== undefined) return;
        edits.dispatch({
          type: 'change',
          place: { kind: 'library', id: item.id },
          change: (before) =>
            renameLibraryItem(before, source, item.id, {
              name: name.trim(),
              folder: folder.trim(),
            }),
        });
      }}
    >
      <label>
        Name
        <input
          className="cms-input"
          value={name}
          maxLength={MAX_LIBRARY_NAME}
          onChange={({ target }) => {
            setName(target.value);
          }}
        />
      </label>
      <label>
        Folder
        <input
          className="cms-input"
          value={folder}
          onChange={({ target }) => {
            setFolder(target.value);
          }}
        />
      </label>
      <button
        type="submit"
        className="cms-link"
        disabled={problem !== undefined || isSame}
      >
        Rename
      </button>
    </form>
  );
}

/** Puts an item where the game uses it. */
function UseFields(props: ItemProps) {
  const { item, project, source, files, assets, edits, loader } = props;
  const [isCreating, setCreating] = useState(false);
  const [trainer, setTrainer] = useState(project.trainers[0]?.id ?? '');
  const pokemon = listPokemon(assets).filter(({ species }) => species !== undefined);
  const [folder, setFolder] = useState(pokemon[0]?.folder ?? '');
  const backs = (project.library ?? []).filter((one) => one.kind === 'pokemon-back');
  const [back, setBack] = useState(
    backs.find((one) => one.folder === item.folder)?.id ?? '',
  );
  const [failure, setFailure] = useState<string>();
  const [done, setDone] = useState<string>();
  const options = useEventOptions(loader);
  const kind = item.kind;

  const dispatch = (change: (before: Edits) => Edits) => {
    edits.dispatch({ type: 'change', place: { kind: 'library', id: item.id }, change });
  };
  const run = async (action: () => Promise<string>) => {
    try {
      setDone(await action());
      setFailure(undefined);
    } catch (reason) {
      setDone(undefined);
      setFailure(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const giveTrainer = () =>
    run(async () => {
      const image = await currentImage(item, files, edits.edits);
      const base = `${trainer.toLowerCase()}_${item.id}`;
      const taken = new Set([
        ...project.trainers.map(({ imagePath }) => imagePath),
        ...edits.newPictures.map(({ imagePath }) => imagePath),
      ]);
      let path = `gfx/trainers/${base}.png`;
      for (let count = 2; taken.has(path) || (await files.read(path)); count++) {
        path = `gfx/trainers/${base}_${count}.png`;
      }
      const words = path.replace(/^.*\/|\.png$/g, '').split('_');
      const picture = `${words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('')}Pic`;
      dispatch((before) =>
        addTrainerPicture(before, source, trainer, { picture, imagePath: path, image }),
      );
      return `${readable(trainer)} has it now.`;
    });

  const makeLook = () =>
    run(async () => {
      const species = pokemon.find((one) => one.folder === folder);
      if (!species?.front) throw new Error('Choose a Pokémon.');
      const front = await currentImage(item, files, edits.edits);
      const [mine] = await readImages([front], 'color');
      const theirs = await files.read(species.front.path);
      const [current] = theirs ? await readImages([theirs], 'color') : [];
      if (mine && current && mine.width !== current.width) {
        throw new Error(
          `${species.name} is ${current.width / 8} tiles wide in the game, and this front ${mine.width / 8}. The game keeps one size for each species.`,
        );
      }
      const backItem = backs.find((one) => one.id === back);
      const backImage = backItem && (await currentImage(backItem, files, edits.edits));
      const { animations } = libraryPaths(item);
      const entrance =
        animations && (await currentAnimation(animations.entrance, files, edits.edits));
      const idle =
        animations && (await currentAnimation(animations.idle, files, edits.edits));
      const variants = (project.variants ?? []).filter((one) => one.folder === folder);
      const name = unusedName(item.name, variants);
      const id = await freeLookId(
        name,
        folder,
        [...variants, ...edits.removedVariants],
        files,
      );
      dispatch((before) =>
        addVariant(before, {
          folder,
          id,
          name,
          look: {
            front,
            ...(backImage && { back: backImage }),
            ...(entrance && { entrance }),
            ...(idle && { idle }),
          },
        }),
      );
      return `${species.name} has a look called ${name} now. Use it there to put it in the game.`;
    });

  if (project.variants === undefined && kind === 'pokemon-front') return null;
  return (
    <section className="library-use" aria-label="Use it">
      {kind.startsWith('character-') && (
        <>
          <button
            type="button"
            className="cms-link"
            disabled={!options}
            onClick={() => {
              setCreating(true);
            }}
          >
            Use as a new character…
          </button>
          {isCreating && options && (
            <NewCharacterDialog
              project={project}
              files={files}
              edits={edits.edits}
              basedOn={undefined}
              taken={[...options.sprites, ...project.sprites.map(({ id }) => id)]}
              image={() => currentImage(item, files, edits.edits)}
              onCancel={() => {
                setCreating(false);
              }}
              onCreate={(character) => {
                dispatch((before) => createCharacter(before, character));
                setCreating(false);
                props.onOpenCharacter(character.sprite.id);
              }}
            />
          )}
        </>
      )}
      {kind === 'trainer' && project.trainers.length > 0 && (
        <div className="cms-form-row">
          <label>
            Trainer
            <select
              className="cms-input"
              value={trainer}
              onChange={({ target }) => {
                setTrainer(target.value);
              }}
            >
              {project.trainers.map(({ id }) => (
                <option key={id} value={id}>
                  {readable(id)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              void giveTrainer();
            }}
          >
            Give it this picture
          </button>
        </div>
      )}
      {kind === 'pokemon-front' && pokemon.length > 0 && (
        <div className="cms-form-row">
          <label>
            Pokémon
            <select
              className="cms-input"
              value={folder}
              onChange={({ target }) => {
                setFolder(target.value);
              }}
            >
              {pokemon.map((one) => (
                <option key={one.folder} value={one.folder}>
                  {one.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Back
            <select
              className="cms-input"
              value={back}
              onChange={({ target }) => {
                setBack(target.value);
              }}
            >
              <option value="">Its own</option>
              {backs.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              void makeLook();
            }}
          >
            Make it a look of this Pokémon
          </button>
        </div>
      )}
      {(kind === 'pokemon-back' || kind === 'icon' || kind === 'other') && (
        <p>
          {kind === 'pokemon-back'
            ? 'Choose it as the back of a front’s look.'
            : 'Draw and export it. The game has no place to put it yet.'}
        </p>
      )}
      <p aria-live="polite" className={failure === undefined ? '' : 'severity-error'}>
        {failure ?? done}
      </p>
    </section>
  );
}

function ItemView(props: ItemProps) {
  const { item, assets, files, edits, onSelect } = props;
  const asset = assets.find(({ path }) => path === libraryPaths(item).image);
  const duplicate = async () => {
    const image = await currentImage(item, files, edits.edits);
    const copy = await makeLibraryItem(
      edits.edits,
      files,
      (props.project.library ?? []).map(({ id }) => id),
      {
        name: `${item.name} copy`.slice(0, MAX_LIBRARY_NAME),
        folder: item.folder,
        kind: item.kind,
      },
      image,
    );
    const { animations } = libraryPaths(item);
    const copied = libraryPaths(copy.item).animations;
    const added = new Map(copy.files);
    if (animations && copied) {
      for (const key of ['entrance', 'idle'] as const) {
        const commands = await currentAnimation(animations[key], files, edits.edits);
        if (commands) {
          added.set(copied[key], new TextEncoder().encode(writeAnimation(commands)));
        }
      }
    }
    edits.dispatch({
      type: 'change',
      place: { kind: 'library', id: copy.item.id },
      change: (before) => addLibraryItem(before, { ...copy, files: added }),
    });
    onSelect(copy.item.id);
  };
  return (
    <div className="library-item">
      <div className="library-panel">
        <p>{LIBRARY_KINDS[item.kind].label}.</p>
        <NameFields key={`${item.name}/${item.folder}`} {...props} />
        <div className="trainer-actions">
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              void duplicate();
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onSelect(undefined);
              edits.dispatch({
                type: 'change',
                place: { kind: 'library', id: item.id },
                change: (before) => removeLibraryItem(before, item.id),
              });
            }}
          >
            Delete
          </button>
        </div>
        <UseFields {...props} />
      </div>
      {asset && (
        <AssetView
          key={asset.path}
          asset={asset}
          assets={assets}
          project={props.project}
          loader={props.loader}
          files={files}
          edits={edits}
          onOpenMap={props.onOpenMap}
          onOpenAsset={props.onOpenAsset}
          onBack={() => {
            onSelect(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Pictures that belong to nothing in the game yet. */
export function LibraryStudio(props: LibraryStudioProps) {
  const { project, files, assets, edits, selectedId, onSelect } = props;
  const [isCreating, setCreating] = useState(false);
  const items = project.library;
  const item = items?.find(({ id }) => id === selectedId);
  if (items === undefined) {
    return (
      <p className="map-notice severity-warning">
        The library’s list, library/library.json, contains something the editor does not
        understand. Fix or remove it to use the library.
      </p>
    );
  }
  if (item) return <ItemView key={item.id} {...props} item={item} />;
  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>Library</h2>
        <button
          type="button"
          className="cms-button"
          onClick={() => {
            setCreating(true);
          }}
        >
          New picture…
        </button>
      </div>
      <Gallery {...props} />
      {isCreating && (
        <NewLibraryDialog
          assets={assets.filter(({ colors }) => colors !== 'palette')}
          files={files}
          edits={edits.edits}
          folders={[...new Set(items.map(({ folder }) => folder))].filter(Boolean)}
          onCancel={() => {
            setCreating(false);
          }}
          onCreate={async (details, image) => {
            const added = await makeLibraryItem(
              edits.edits,
              files,
              items.map(({ id }) => id),
              details,
              image,
            );
            edits.dispatch({
              type: 'change',
              place: { kind: 'library', id: added.item.id },
              change: (before) => addLibraryItem(before, added),
            });
            setCreating(false);
            onSelect(added.item.id);
          }}
        />
      )}
    </div>
  );
}
