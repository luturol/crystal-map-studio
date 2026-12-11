import {
  describeImage,
  findPaletteProblem,
  prepareImage,
} from '@crystal-map-studio/assets';
import type { GameMap, Project } from '@crystal-map-studio/core';
import {
  ASSET_CATEGORIES,
  loadAssets,
  type Asset,
  type AssetCategory,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useRef, useState } from 'react';

import { replaceImage } from './mapEdits';
import { download } from './platform/download';
import type { MapEdits } from './useMapEdits';

export const ASSET_LABELS: Readonly<Record<AssetCategory, string>> = {
  tilesets: 'Tilesets',
  roofs: 'Roofs',
  characters: 'Characters',
  icons: 'Icons',
  trainers: 'Trainers',
  pokemon: 'Pokémon',
};

const NO_ASSETS: readonly Asset[] = [];
/** An image is drawn at the largest whole scale that fits this, in pixels. */
const VIEW_SIZE = 448;
const THUMBNAIL_SIZE = 96;
const MAX_SCALE = 8;

const scaleToFit = (length: number, space: number) =>
  Math.max(1, Math.min(MAX_SCALE, Math.floor(space / length)));

/** The images of the open project. */
export function useAssets(
  files: ProjectFiles | undefined,
  project: Project | undefined,
): readonly Asset[] {
  const [found, setFound] = useState<{ for: Project; assets: readonly Asset[] }>();
  useEffect(() => {
    if (!files || !project) return;
    let current = true;
    loadAssets(files, project).then(
      (assets) => {
        if (current) setFound({ for: project, assets });
      },
      (error: unknown) => {
        console.error(error);
      },
    );
    return () => {
      current = false;
    };
  }, [files, project]);
  return found && found.for === project ? found.assets : NO_ASSETS;
}

/** A URL that shows a PNG, for as long as the component does. */
function useImageUrl(bytes: Uint8Array | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) return;
    const created = URL.createObjectURL(
      new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
    );
    // A URL is something outside React that has to be revoked, so it is made here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(created);
    return () => {
      URL.revokeObjectURL(created);
    };
  }, [bytes]);
  return url;
}

/** `null` if the file is missing or cannot be read, and `undefined` until that is known. */
function useFile(files: ProjectFiles, path: string | undefined) {
  const [bytes, setBytes] = useState<Uint8Array | null>();
  useEffect(() => {
    if (path === undefined) return;
    let current = true;
    files.read(path).then(
      (read) => {
        if (current) setBytes(read ?? null);
      },
      () => {
        if (current) setBytes(null);
      },
    );
    return () => {
      current = false;
    };
  }, [files, path]);
  return bytes;
}

interface PictureProps {
  readonly bytes: Uint8Array;
  readonly alt: string;
  readonly space: number;
}

/** A PNG, scaled by a whole number so that its pixels stay square. */
function Picture({ bytes, alt, space }: PictureProps) {
  const url = useImageUrl(bytes);
  const [size, setSize] = useState<{ width: number; height: number }>();
  if (url === undefined) return null;
  const scale = size && scaleToFit(size.width, space);
  return (
    <img
      src={url}
      alt={alt}
      {...(size && scale && { width: size.width * scale, height: size.height * scale })}
      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
        setSize({ width: naturalWidth, height: naturalHeight });
      }}
    />
  );
}

interface ThumbnailProps {
  readonly asset: Asset;
  readonly files: ProjectFiles;
  readonly replaced: Uint8Array | undefined;
  readonly onOpen: () => void;
}

function Thumbnail({ asset, files, replaced, onOpen }: ThumbnailProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // There are hundreds, so each is read only when it is about to be seen.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  const file = useFile(files, seen ? asset.path : undefined);
  const bytes = replaced ?? file;
  return (
    <button ref={ref} type="button" onClick={onOpen}>
      <span className="thumbnail">
        {bytes && <Picture bytes={bytes} alt="" space={THUMBNAIL_SIZE} />}
        {bytes === null && 'Missing'}
      </span>
      <span>
        {asset.name}
        {replaced && ' (edited)'}
      </span>
    </button>
  );
}

export interface AssetGalleryProps {
  readonly assets: readonly Asset[];
  readonly files: ProjectFiles;
  readonly edits: MapEdits;
  readonly category: AssetCategory;
  readonly onCategoryChange: (category: AssetCategory) => void;
  readonly onOpen: (path: string) => void;
}

/** Every image of one kind. */
export function AssetGallery({
  assets,
  files,
  edits,
  category: chosen,
  onCategoryChange,
  onOpen,
}: AssetGalleryProps) {
  const categories = ASSET_CATEGORIES.filter((category) =>
    assets.some((asset) => asset.category === category),
  );
  const category = categories.includes(chosen) ? chosen : categories[0];
  const shown = assets.filter((asset) => asset.category === category);
  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>Images</h2>
        <div className="map-tools" role="group" aria-label="Kinds of images">
          {categories.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === category}
              onClick={() => {
                onCategoryChange(id);
              }}
            >
              {ASSET_LABELS[id]}
            </button>
          ))}
        </div>
        <span className="map-pointer">{shown.length} images</span>
      </div>
      {/* Focusable so keyboard users can scroll it. */}
      <div className="gallery" role="group" aria-label="Gallery" tabIndex={0}>
        <ul className="gallery-list">
          {shown.map((asset) => (
            <li key={asset.path}>
              <Thumbnail
                asset={asset}
                files={files}
                replaced={edits.images.get(asset.path)?.current}
                onOpen={() => {
                  onOpen(asset.path);
                }}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Finds whether an image still suits those it shares a palette with. */
function usePaletteProblem(
  asset: Asset,
  files: ProjectFiles,
  images: MapEdits['images'],
  assets: readonly Asset[],
) {
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    const { paletteGroup } = asset;
    if (paletteGroup === undefined) return;
    let current = true;
    const check = async () => {
      const found = new Map<string, Uint8Array>();
      for (const { path } of assets.filter((one) => one.paletteGroup === paletteGroup)) {
        const bytes = images.get(path)?.current ?? (await files.read(path));
        if (bytes) found.set(path, bytes);
      }
      return findPaletteProblem(found);
    };
    check().then(
      (result) => {
        if (current) setProblem(result);
      },
      () => undefined, // An image that cannot be read is reported on its own.
    );
    return () => {
      current = false;
    };
  }, [asset, files, images, assets]);
  return problem;
}

export interface AssetViewProps {
  readonly asset: Asset;
  readonly assets: readonly Asset[];
  readonly maps: readonly GameMap[];
  readonly files: ProjectFiles;
  readonly edits: MapEdits;
  readonly onOpenMap: (id: string) => void;
  readonly onBack: () => void;
}

/** One image, which can be replaced or exported. */
export function AssetView({
  asset,
  assets,
  maps,
  files,
  edits,
  onOpenMap,
  onBack,
}: AssetViewProps) {
  const { path, name } = asset;
  const file = useFile(files, path);
  const replaced = edits.images.get(path);
  const original = replaced?.original ?? file;
  const bytes = replaced?.current ?? file;
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const paletteProblem = usePaletteProblem(asset, files, edits.images, assets);

  const apply = (current: Uint8Array) => {
    if (!original) return;
    edits.dispatch({
      type: 'change',
      place: { kind: 'asset', id: path },
      change: (before) => replaceImage(before, path, original, current),
    });
  };
  const replace = async (chosen: File) => {
    if (!original) return;
    try {
      const { width, height } = await describeImage(original);
      const rules = { width, height, colors: asset.colors };
      apply(await prepareImage(new Uint8Array(await chosen.arrayBuffer()), rules));
      setProblem(undefined);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{name}</h2>
        <button type="button" className="cms-link" onClick={onBack}>
          All images
        </button>
        <button
          type="button"
          className="cms-button"
          disabled={!original}
          onClick={() => input.current?.click()}
        >
          Replace…
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!bytes}
          onClick={() => {
            if (bytes) download(`${name.replaceAll(' ', '_')}.png`, bytes, 'image/png');
          }}
        >
          Export PNG
        </button>
        {replaced && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              apply(replaced.original);
              setProblem(undefined);
            }}
          >
            Restore original
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,.png"
          aria-label="Replacement image"
          hidden
          onChange={({ target }) => {
            const chosen = target.files?.[0];
            // So that choosing the same file again counts as a change.
            target.value = '';
            if (chosen) void replace(chosen);
          }}
        />
      </div>
      <div aria-live="polite">
        {problem !== undefined && (
          <p className="map-notice severity-error">
            The image was not replaced. {problem}
          </p>
        )}
        {paletteProblem !== undefined && (
          <p className="map-notice severity-warning">{paletteProblem}</p>
        )}
      </div>
      <div className="gallery" role="group" aria-label="Image" tabIndex={0}>
        {bytes === null && <p>{path} is missing or could not be read.</p>}
        {bytes && (
          <div className="asset-image">
            <Picture bytes={bytes} alt={name} space={VIEW_SIZE} />
          </div>
        )}
        {asset.colors === 'gray' && (
          <p>It is shown as it is stored. The game gives it colors.</p>
        )}
        {asset.mapIds.length > 0 && (
          <>
            <h3>
              {asset.mapIds.length === 1 ? 'On 1 map' : `On ${asset.mapIds.length} maps`}
            </h3>
            <ul className="asset-maps">
              {maps
                .filter(({ id }) => asset.mapIds.includes(id))
                .map((map) => (
                  <li key={map.id}>
                    <button
                      type="button"
                      className="cms-link"
                      onClick={() => {
                        onOpenMap(map.id);
                      }}
                    >
                      {map.name}
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
