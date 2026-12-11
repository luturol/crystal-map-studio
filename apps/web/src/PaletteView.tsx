import type { Color } from '@crystal-map-studio/core';
import {
  AsmDocument,
  readColors,
  readPaletteGroups,
  type Asset,
  type PaletteGroup,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useState } from 'react';

import { ColorInput, cssColor } from './ColorInput';
import { editPalette } from './mapEdits';
import type { MapEdits } from './useMapEdits';

export interface PaletteFile {
  readonly colors: readonly Color[];
  readonly groups: readonly PaletteGroup[];
}

/** `null` if the file is missing or cannot be read, and `undefined` until that is known. */
export function usePaletteFile(
  files: ProjectFiles,
  path: string | undefined,
): PaletteFile | null | undefined {
  const [file, setFile] = useState<PaletteFile | null>();
  useEffect(() => {
    if (path === undefined) return;
    let current = true;
    const load = async (): Promise<PaletteFile | null> => {
      const bytes = await files.read(path);
      if (!bytes) return null;
      const document = AsmDocument.fromBytes(bytes);
      return { colors: readColors(document), groups: readPaletteGroups(document) };
    };
    load().then(
      (loaded) => {
        if (current) setFile(loaded);
      },
      () => {
        if (current) setFile(null);
      },
    );
    return () => {
      current = false;
    };
  }, [files, path]);
  return file;
}

export interface PaletteViewProps {
  readonly asset: Asset;
  readonly files: ProjectFiles;
  readonly edits: MapEdits;
  readonly onBack: () => void;
}

/** Edits a file of palettes. */
export function PaletteView({ asset, files, edits, onBack }: PaletteViewProps) {
  const { path, name } = asset;
  const file = usePaletteFile(files, path);
  const [selected, setSelected] = useState<number>();
  const edited = edits.palettes.get(path);
  const colors = edited?.current ?? file?.colors ?? [];
  const color = selected === undefined ? undefined : colors[selected];

  const change = (index: number, next: Color, stroke: number) => {
    if (!file) return;
    edits.dispatch({
      type: 'change',
      place: { kind: 'asset', id: path },
      stroke,
      change: (before) => editPalette(before, path, file.colors, index, next),
    });
  };

  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{name}</h2>
        <button type="button" className="cms-link" onClick={onBack}>
          All images
        </button>
        {selected !== undefined && color && (
          <ColorInput
            label={`Color ${selected + 1}`}
            color={color}
            onChange={(next, stroke) => {
              change(selected, next, stroke);
            }}
          />
        )}
      </div>
      <p className="map-notice">
        These colors are used wherever the game uses this palette, so a change can show in
        many places.
      </p>
      <div className="gallery" role="group" aria-label="Palettes" tabIndex={0}>
        {file === null && <p>{path} is missing or could not be read.</p>}
        <ul className="palette-list">
          {file?.groups.map(({ heading, label, start, count }, index) => (
            <li key={start}>
              {heading !== undefined && <h3>{heading}</h3>}
              <div className="palette-row">
                {Array.from({ length: count }, (_, offset) => {
                  const at = start + offset;
                  const shade = colors[at];
                  if (!shade) return null;
                  return (
                    <button
                      key={at}
                      type="button"
                      className="swatch"
                      aria-label={`Color ${at + 1}${label === undefined ? `, palette ${index + 1}` : `, ${label}`}`}
                      aria-pressed={at === selected}
                      style={{ background: cssColor(shade) }}
                      onClick={() => {
                        setSelected(at);
                      }}
                    />
                  );
                })}
                {label !== undefined && <span>{label}</span>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
