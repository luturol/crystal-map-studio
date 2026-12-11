import type { MapArtwork } from '@crystal-map-studio/core';
import { BLOCK_PIXELS, renderMap } from '@crystal-map-studio/renderer';
import { useEffect, useRef } from 'react';

function draw(context: CanvasRenderingContext2D, artwork: MapArtwork, x = 0, y = 0) {
  const { data, width, height } = renderMap(artwork);
  context.putImageData(new ImageData(data, width, height), x, y);
}

/** Draws a map at one pixel per map pixel. Redraws only blocks that change. */
export function ArtworkCanvas({
  artwork,
  label,
}: {
  readonly artwork: MapArtwork;
  readonly label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<MapArtwork>(undefined);
  const { width, height, blocks, tileset, borderBlock } = artwork;

  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const last = drawn.current;
    drawn.current = artwork;
    const onlyBlocksChanged =
      last?.tileset === tileset &&
      last.width === width &&
      last.height === height &&
      last.borderBlock === borderBlock;
    if (!onlyBlocksChanged) {
      draw(context, artwork);
      return;
    }
    for (let index = 0; index < width * height; index++) {
      if (blocks[index] === last.blocks[index]) continue;
      draw(
        context,
        { ...artwork, width: 1, height: 1, blocks: blocks.slice(index, index + 1) },
        (index % width) * BLOCK_PIXELS,
        Math.floor(index / width) * BLOCK_PIXELS,
      );
    }
  }, [artwork, width, height, blocks, tileset, borderBlock]);

  return (
    <canvas
      ref={ref}
      width={width * BLOCK_PIXELS}
      height={height * BLOCK_PIXELS}
      {...(label === undefined
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': label })}
    />
  );
}
