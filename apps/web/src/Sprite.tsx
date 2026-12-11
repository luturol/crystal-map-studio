import type { Character, SpriteArtwork, TimeOfDay } from '@crystal-map-studio/core';
import type { ArtworkLoader, ArtworkOverrides } from '@crystal-map-studio/pokecrystal';
import { useEffect, useRef, useState } from 'react';

const SIZE = 16;

export interface SpriteProps {
  readonly loader: ArtworkLoader;
  readonly character: Pick<Character, 'sprite' | 'movement' | 'palette'>;
  readonly time: TimeOfDay;
  readonly overrides: ArtworkOverrides;
}

/** A character as it looks in the game, or a question mark if that is not known. */
export function Sprite({ loader, character, time, overrides }: SpriteProps) {
  const { sprite, movement, palette } = character;
  const [artwork, setArtwork] = useState<SpriteArtwork>();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let current = true;
    void loader
      .loadSprite({ sprite, movement, palette }, time, overrides)
      .then((loaded) => {
        if (current) setArtwork(loaded);
      });
    return () => {
      current = false;
    };
  }, [loader, sprite, movement, palette, time, overrides]);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!artwork || !context) return;
    const image = new ImageData(SIZE, SIZE);
    artwork.pixels.forEach((color, pixel) => {
      const [red, green, blue] = artwork.palette[color] ?? [0, 0, 0];
      // Color 0 is transparent.
      image.data.set([red, green, blue, color === 0 ? 0 : 255], pixel * 4);
    });
    context.putImageData(image, 0, 0);
  }, [artwork]);

  return artwork ? (
    <canvas ref={canvas} width={SIZE} height={SIZE} aria-hidden />
  ) : (
    <span>?</span>
  );
}
