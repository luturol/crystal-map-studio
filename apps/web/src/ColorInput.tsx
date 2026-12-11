import type { Color } from '@crystal-map-studio/core';
import { to8Bits } from '@crystal-map-studio/pokecrystal';
import { useRef } from 'react';

import { nextStroke } from './stroke';

const CHANNELS = ['Red', 'Green', 'Blue'] as const;
/** The Game Boy Color has 5 bits for each channel. */
const MAX_LEVEL = 31;

export const cssColor = ([red, green, blue]: Color) => `rgb(${red} ${green} ${blue})`;

export interface ColorInputProps {
  readonly label: string;
  readonly color: Color;
  /** Changes with the same stroke are undone together. */
  readonly onChange: (color: Color, stroke: number) => void;
}

/** Chooses among the colors that a Game Boy Color can show. */
export function ColorInput({ label, color, onChange }: ColorInputProps) {
  const stroke = useRef<number>(undefined);
  const begin = () => {
    stroke.current = nextStroke();
  };
  return (
    <fieldset className="color-input">
      <legend>
        <span className="swatch" style={{ background: cssColor(color) }} />
        {label}
      </legend>
      {CHANNELS.map((channel, index) => {
        const level = (color[index] ?? 0) >> 3;
        return (
          <label key={channel}>
            {channel}
            <input
              type="range"
              min={0}
              max={MAX_LEVEL}
              value={level}
              onPointerDown={begin}
              onKeyDown={begin}
              onChange={({ target }) => {
                const value = to8Bits(Number(target.value));
                const [red, green, blue] = color.with(index, value);
                if (red === undefined || green === undefined || blue === undefined)
                  return;
                onChange([red, green, blue], stroke.current ?? nextStroke());
              }}
            />
            <output>{level}</output>
          </label>
        );
      })}
    </fieldset>
  );
}
