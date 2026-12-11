import { readImages, type IndexedImage } from '@crystal-map-studio/assets';
import type { Cell, Color } from '@crystal-map-studio/core';
import type { Asset, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { useEffect, useState } from 'react';

import { Frame } from './Animation';
import { GRAYS } from './spriteImages';
import type { MapEdits } from './useMapEdits';

const FACINGS = [
  { label: 'Down', frame: 0, isMirrored: false },
  { label: 'Up', frame: 1, isMirrored: false },
  { label: 'Left', frame: 2, isMirrored: false },
  // As in `Facings`, in data/sprites/facings.asm.
  { label: 'Right', frame: 2, isMirrored: true },
] as const;

/** A character that turns, as it faces each way. */
export function FacingPreview({
  image,
  colorsAt,
  isTransparent,
}: {
  readonly image: IndexedImage;
  readonly colorsAt: (cell: Cell) => readonly Color[];
  readonly isTransparent: boolean;
}) {
  return (
    <section className="facings" aria-label="Facing each way">
      <h3>Facing each way</h3>
      <ul>
        {FACINGS.map(({ label, frame, isMirrored }) => (
          <li key={label}>
            <Frame
              image={image}
              frame={frame}
              isMirrored={isMirrored}
              colorsAt={colorsAt}
              isTransparent={isTransparent}
              scale={4}
              label={`Facing ${label.toLowerCase()}`}
            />
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const grays = () => GRAYS;

/** Reads several images, as they are now. */
function useDrawn(files: ProjectFiles, edits: MapEdits, paths: readonly string[]) {
  const [images, setImages] = useState<ReadonlyMap<string, IndexedImage>>(new Map());
  const list = paths.join('\n');
  const { images: edited } = edits;
  useEffect(() => {
    let current = true;
    const load = async () => {
      const found = new Map<string, IndexedImage>();
      for (const path of list.split('\n')) {
        const bytes = edited.get(path)?.current ?? (await files.read(path));
        const [image] = bytes ? await readImages([bytes], 'gray').catch(() => []) : [];
        if (image) found.set(path, image);
      }
      return found;
    };
    void load().then((found) => {
      if (current) setImages(found);
    });
    return () => {
      current = false;
    };
  }, [files, edited, list]);
  return images;
}

/**
 * The frames of an animated part of tilesets, one image each. Their timing is code, in
 * `engine/tilesets/tileset_anims.asm`.
 */
export function TileFrames({
  asset,
  assets,
  files,
  edits,
  onOpen,
}: {
  readonly asset: Asset;
  readonly assets: readonly Asset[];
  readonly files: ProjectFiles;
  readonly edits: MapEdits;
  readonly onOpen: (path: string) => void;
}) {
  const [group] = asset.users;
  const siblings = assets.filter(
    (one) => one.category === 'animations' && one.users[0] === group,
  );
  const images = useDrawn(
    files,
    edits,
    siblings.map(({ path }) => path),
  );
  return (
    <section className="tile-frames" aria-label="Frames of this animation">
      <h3>Frames of {group}</h3>
      <ul className="frame-list">
        {siblings.map((one) => {
          const image = images.get(one.path);
          return (
            <li key={one.path}>
              <button
                type="button"
                aria-pressed={one.path === asset.path}
                onClick={() => {
                  onOpen(one.path);
                }}
              >
                {image && (
                  <Frame
                    image={{ ...image, height: image.width }}
                    frame={0}
                    colorsAt={grays}
                    isTransparent={false}
                    scale={4}
                  />
                )}
                <span>{one.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p>
        The game shows these in turn. How fast is decided by code in
        engine/tilesets/tileset_anims.asm, which the editor does not change.
      </p>
    </section>
  );
}
