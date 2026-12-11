import type { Project } from '@crystal-map-studio/core';
import {
  ASSET_CATEGORIES,
  loadAssets,
  type Asset,
  type AssetCategory,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useRef, useState } from 'react';

import { cssColor } from './ColorInput';
import { usePaletteFile } from './PaletteView';
import type { MapEdits } from './useMapEdits';

export const ASSET_LABELS: Readonly<Record<AssetCategory, string>> = {
  tilesets: 'Tilesets',
  roofs: 'Roofs',
  characters: 'Characters',
  icons: 'Icons',
  trainers: 'Trainers',
  pokemon: 'Pokémon',
  animations: 'Tile animations',
  palettes: 'Palettes',
};

const NO_ASSETS: readonly Asset[] = [];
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

/** The first few colors of a palette file. */
function PaletteColors({
  files,
  path,
}: {
  readonly files: ProjectFiles;
  readonly path: string;
}) {
  const file = usePaletteFile(files, path);
  return (
    <span className="palette-colors">
      {file?.colors.slice(0, 16).map((color, index) => (
        <span key={index} style={{ background: cssColor(color) }} />
      ))}
    </span>
  );
}

interface ThumbnailProps {
  /** Instead of the image's. */
  readonly name?: string;
  readonly asset: Asset;
  readonly files: ProjectFiles;
  readonly replaced: Uint8Array | undefined;
  readonly isEdited: boolean;
  readonly onOpen: () => void;
}

export function Thumbnail({
  name,
  asset,
  files,
  replaced,
  isEdited,
  onOpen,
}: ThumbnailProps) {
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
        {asset.colors === 'palette' ? (
          <PaletteColors files={files} path={asset.path} />
        ) : (
          bytes && <Picture bytes={bytes} alt="" space={THUMBNAIL_SIZE} />
        )}
        {bytes === null && 'Missing'}
      </span>
      <span>
        {name ?? asset.name}
        {isEdited && ' (edited)'}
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
  const own = assets.filter((asset) => !asset.isLibrary);
  const categories = ASSET_CATEGORIES.filter((category) =>
    own.some((asset) => asset.category === category),
  );
  const category = categories.includes(chosen) ? chosen : categories[0];
  const shown = own.filter((asset) => asset.category === category);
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
                isEdited={edits.unsaved.files.has(asset.path)}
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
