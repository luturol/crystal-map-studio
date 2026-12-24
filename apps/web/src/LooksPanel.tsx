import type { Color, PokemonVariant } from '@crystal-map-studio/core';
import type { Look, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useEffect, useMemo, useState } from 'react';

import { Frame } from './Animation';
import { knownImage, rememberImage } from './imageEdits';
import {
  freeLookId,
  lookNameProblem,
  MAX_LOOK_NAME,
  prepareLook,
  unusedName,
  useDescription,
  useVariants,
  type LookTargets,
  type ShownVariant,
} from './looks';
import { addVariant, removeVariant, type Edits } from './mapEdits';
import { readImages, type IndexedImage } from '@crystal-map-studio/assets';
import { GRAYS } from './spriteImages';

/** The first frame of a look's picture. */
function Preview({ png, label }: { readonly png: Uint8Array; readonly label: string }) {
  const [image, setImage] = useState<IndexedImage>();
  useEffect(() => {
    let current = true;
    readImages([png], 'color').then(
      ([read]) => {
        if (current) setImage(read);
      },
      () => undefined, // It is shown without a picture.
    );
    return () => {
      current = false;
    };
  }, [png]);
  const colorsAt = useMemo(() => {
    const colors: readonly Color[] = image?.palette ?? GRAYS;
    return () => colors;
  }, [image]);
  if (!image) return null;
  return (
    <Frame
      image={image}
      frame={0}
      colorsAt={colorsAt}
      isTransparent={false}
      scale={1}
      label={label}
    />
  );
}

export interface LooksPanelProps {
  readonly folder: string;
  /** Of this Pokémon alone. `undefined` if the list could not be read. */
  readonly variants: readonly PokemonVariant[] | undefined;
  readonly files: ProjectFiles;
  readonly edits: Edits;
  /** Absent until it is known. */
  readonly look: Look | undefined;
  readonly targets: LookTargets | undefined;
  /** Whether the current look is the one in the project's files. */
  readonly isOriginal: boolean;
  readonly dispatch: (change: (before: Edits) => Edits) => void;
}

const NONE: readonly PokemonVariant[] = [];

/** Other looks of a Pokémon, any of which can take the place of the one in the game. */
export function LooksPanel({
  folder,
  variants: known,
  files,
  edits,
  look,
  targets,
  isOriginal,
  dispatch,
}: LooksPanelProps) {
  const variants = known ?? NONE;
  const shown = useVariants(files, variants, edits.newVariants);
  const current = useDescription(look);
  const [name, setName] = useState('');
  const [asked, setAsked] = useState<ShownVariant>();
  const { removedVariants } = edits;
  // Found while typing, so that saving a look takes effect at once.
  const [free, setFree] = useState<{ name: string; variants: unknown; id: string }>();
  useEffect(() => {
    let isCurrent = true;
    freeLookId(name, folder, [...variants, ...removedVariants], files).then(
      (id) => {
        if (isCurrent) setFree({ name, variants, id });
      },
      (error: unknown) => {
        console.error(error);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [name, folder, variants, removedVariants, files]);
  const freeId = free?.name === name && free.variants === variants ? free.id : undefined;

  if (known === undefined) {
    return (
      <>
        <h3>Looks</h3>
        <p className="severity-warning">
          The list of looks, variants/pokemon.json, contains something the editor does not
          understand. Fix or remove it to save looks.
        </p>
      </>
    );
  }

  const problem = lookNameProblem(name, variants);
  const make = (title: string, id: string, kept: Look) => {
    // Pictures are copied, so that drawing on one does not change the other.
    const copy = (png: Uint8Array) => {
      const bytes = new Uint8Array(png);
      const image = knownImage(png);
      if (image) rememberImage(bytes, image);
      return bytes;
    };
    const { front, back, ...rest } = kept;
    const copied: Look = {
      ...rest,
      front: copy(front),
      ...(back && { back: copy(back) }),
    };
    return (before: Edits) =>
      addVariant(before, { folder, id, name: title.trim(), look: copied });
  };
  const use = async ({ look: chosen, variant }: ShownVariant, keep: boolean) => {
    if (!chosen || !targets || !look) return;
    const apply = await prepareLook(chosen, targets);
    let keepCurrent = (before: Edits) => before;
    if (keep) {
      const title = unusedName(
        isOriginal ? 'Original' : `Before ${variant.name}`,
        variants,
      );
      const known = [...variants, ...removedVariants];
      keepCurrent = make(title, await freeLookId(title, folder, known, files), look);
    }
    dispatch((before) => apply(keepCurrent(before)));
    setAsked(undefined);
  };
  const isKept = shown?.some(({ description }) => description === current) ?? true;

  return (
    <section aria-label="Looks">
      <h3>Looks</h3>
      <p>
        Save this Pokémon as it is now, and then change it. Using a look puts it in the
        game, in the place of the one that is there.
      </p>
      {shown && shown.length > 0 && (
        <ul className="look-list" aria-label="Looks">
          {shown.map((one) => {
            const { variant, look: its, description } = one;
            const isCurrent = description !== undefined && description === current;
            return (
              <li key={variant.id}>
                <span className="look-pictures">
                  {its && <Preview png={its.front} label={`${variant.name}, front`} />}
                  {its?.back && (
                    <Preview png={its.back} label={`${variant.name}, back`} />
                  )}
                </span>
                <strong>{variant.name}</strong>
                {its === undefined ? (
                  <span className="severity-warning">Its files are missing.</span>
                ) : isCurrent ? (
                  <span>In use</span>
                ) : (
                  <button
                    type="button"
                    className="cms-link"
                    aria-label={`Use ${variant.name}`}
                    disabled={!targets || current === undefined}
                    onClick={() => {
                      if (isKept) void use(one, false);
                      else setAsked(one);
                    }}
                  >
                    Use
                  </button>
                )}
                <button
                  type="button"
                  className="cms-link"
                  aria-label={`Delete ${variant.name}`}
                  onClick={() => {
                    dispatch((before) => removeVariant(before, variant));
                  }}
                >
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="cms-form look-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (problem !== undefined || !look || freeId === undefined) return;
          dispatch(make(name, freeId, look));
          setName('');
        }}
      >
        <label>
          Name for a look
          <input
            className="cms-input"
            value={name}
            maxLength={MAX_LOOK_NAME}
            onChange={({ target }) => {
              setName(target.value);
            }}
          />
        </label>
        <button
          type="submit"
          className="cms-button"
          disabled={problem !== undefined || !look || freeId === undefined}
        >
          Save this look
        </button>
      </form>
      <p aria-live="polite" className="severity-error">
        {name !== '' && problem}
      </p>
      {asked && (
        <Dialog
          title={`Use ${asked.variant.name}?`}
          onCancel={() => {
            setAsked(undefined);
          }}
        >
          <p>
            It takes the place of the current look, which is not saved as one. Keep that
            too, so that you can go back to it?
          </p>
          <div className="cms-dialog-actions">
            <button
              type="button"
              className="cms-button"
              onClick={() => {
                void use(asked, true);
              }}
            >
              Keep both
            </button>
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                void use(asked, false);
              }}
            >
              Replace it
            </button>
            <button
              type="button"
              className="cms-link"
              onClick={() => {
                setAsked(undefined);
              }}
            >
              Cancel
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
