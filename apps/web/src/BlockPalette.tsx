import type { Brush, MapArtwork, TilesetCollision } from '@crystal-map-studio/core';
import { Panel } from '@crystal-map-studio/ui';
import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';

import { ArtworkCanvas } from './ArtworkCanvas';
import { CollisionCanvas } from './CollisionCanvas';
import { formatBlock } from './format';

const COLUMNS = 4;

export interface BlockPaletteProps {
  readonly artwork: MapArtwork;
  /** Shown over the blocks, if given. */
  readonly collision: TilesetCollision | undefined;
  readonly brush: Brush;
  readonly onSelect: (block: number) => void;
  /** Shown below what the brush is. */
  readonly children?: ReactNode;
}

export function BlockPalette({
  artwork,
  collision,
  brush,
  onSelect,
  children,
}: BlockPaletteProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const { tileset, borderBlock } = artwork;
  // A block number is one byte.
  const count = Math.min(256, Math.floor(tileset.metatiles.length / 16));
  const picture = useMemo(
    (): MapArtwork => ({
      width: COLUMNS,
      height: Math.ceil(count / COLUMNS),
      blocks: Uint8Array.from({ length: count }, (_, block) => block),
      borderBlock,
      tileset,
      notices: [],
    }),
    [tileset, borderBlock, count],
  );
  const single = brush.blocks.length === 1 ? brush.blocks[0] : undefined;

  useEffect(() => {
    if (single === undefined) return;
    list.current?.children[single + 1]?.scrollIntoView({ block: 'nearest' });
  }, [single]);

  return (
    <Panel title="Blocks" width={280}>
      <p>
        {single === undefined
          ? `Brush: ${brush.width} × ${brush.height} blocks from the map`
          : `${children === undefined ? 'Brush' : 'Block'}: ${formatBlock(single)}`}
        {single === 0 && '. The game shows the border block in its place.'}
      </p>
      {children}
      <div
        ref={list}
        className="palette"
        role="listbox"
        aria-label="Blocks"
        tabIndex={0}
        aria-activedescendant={
          single !== undefined && single < count ? `${id}-${single}` : undefined
        }
        onKeyDown={(event) => {
          const steps: Partial<Record<string, number>> = {
            ArrowLeft: -1,
            ArrowRight: 1,
            ArrowUp: -COLUMNS,
            ArrowDown: COLUMNS,
          };
          const step = steps[event.key];
          if (step === undefined || event.ctrlKey || event.metaKey || event.altKey)
            return;
          event.preventDefault();
          const next = (single ?? -step) + step;
          if (next >= 0 && next < count) onSelect(next);
        }}
      >
        <ArtworkCanvas artwork={picture} />
        {Array.from({ length: count }, (_, block) => (
          <div
            key={block}
            id={`${id}-${block}`}
            role="option"
            aria-label={`Block ${formatBlock(block)}`}
            title={formatBlock(block)}
            aria-selected={block === single}
            style={{
              left: `${((block % COLUMNS) * 100) / COLUMNS}%`,
              top: `${(Math.floor(block / COLUMNS) * 100) / picture.height}%`,
              width: `${100 / COLUMNS}%`,
              height: `${100 / picture.height}%`,
            }}
            onClick={() => {
              onSelect(block);
            }}
          />
        ))}
        {collision && (
          <CollisionCanvas
            collision={collision}
            blocks={picture.blocks}
            width={picture.width}
            height={picture.height}
          />
        )}
      </div>
    </Panel>
  );
}
