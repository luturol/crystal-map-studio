import { stepAt, type PlayedStep } from '@crystal-map-studio/animation';
import type { IndexedImage } from '@crystal-map-studio/assets';
import type { Cell, Color } from '@crystal-map-studio/core';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

/** The Game Boy draws this many pictures in a second. */
const TICKS_PER_SECOND = 59.7275;

export interface FrameProps {
  readonly image: IndexedImage;
  /** Frames are squares, one below the other. */
  readonly frame: number;
  readonly isMirrored?: boolean;
  readonly colorsAt: (cell: Cell) => readonly Color[];
  readonly isTransparent: boolean;
  readonly scale: number;
  readonly label?: string;
}

/** One frame of an image. */
export function Frame({
  image,
  frame,
  isMirrored = false,
  colorsAt,
  isTransparent,
  scale,
  label,
}: FrameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = image.width;
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const data = new ImageData(size, size);
    for (let index = 0; index < size * size; index++) {
      const x = index % size;
      const cell = {
        x: isMirrored ? size - 1 - x : x,
        y: Math.floor(index / size) + frame * size,
      };
      const number = image.pixels[cell.y * size + cell.x] ?? 0;
      const [red, green, blue] = colorsAt(cell)[number] ?? [0, 0, 0];
      const alpha = isTransparent && number === 0 ? 0 : 255;
      data.data.set([red, green, blue, alpha], index * 4);
    }
    context.putImageData(data, 0, 0);
  }, [image, size, frame, isMirrored, colorsAt, isTransparent]);
  return (
    <canvas
      ref={ref}
      className="frame"
      width={size}
      height={size}
      style={{ width: size * scale, height: size * scale }}
      {...(label === undefined
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': label })}
    />
  );
}

export interface PlayerProps extends Omit<FrameProps, 'frame' | 'isMirrored' | 'label'> {
  readonly name: string;
  readonly steps: readonly PlayedStep[];
  /** The steps, by command, that show their frame mirrored. */
  readonly mirrored?: readonly number[];
  /** Tells which command is being played. */
  readonly onStep?: (command: number | undefined) => void;
}

/** Plays an animation over and over, at the speed of the game. */
export function Player({ name, steps, mirrored = [], onStep, ...look }: PlayerProps) {
  const [isPlaying, setPlaying] = useState(false);
  const [tick, setTick] = useState(0);
  const total = steps.reduce((sum, { ticks }) => sum + ticks, 0);
  // Editing can make it shorter.
  const shown = total === 0 ? 0 : tick % total;
  const step = stepAt(steps, shown);

  const advance = useEffectEvent((ticks: number) => {
    if (total > 0) setTick((shown + ticks) % total);
  });
  useEffect(() => {
    if (!isPlaying) return;
    let request = 0;
    let before: number | undefined;
    let left = 0;
    const draw = (now: number) => {
      // No more than a moment, if the page was hidden.
      const passed = Math.min(250, before === undefined ? 0 : now - before);
      before = now;
      left += (passed / 1000) * TICKS_PER_SECOND;
      const ticks = Math.floor(left);
      left -= ticks;
      if (ticks > 0) advance(ticks);
      request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [isPlaying]);

  const command = step?.command;
  const report = useEffectEvent((current: number | undefined) => onStep?.(current));
  useEffect(() => {
    report(command);
  }, [command]);

  /** Goes to where another step begins. */
  const jump = (direction: 1 | -1) => {
    setPlaying(false);
    const current = step ? steps.indexOf(step) : 0;
    const next = (current + direction + steps.length) % steps.length;
    setTick(steps.slice(0, next).reduce((sum, { ticks }) => sum + ticks, 0));
  };

  return (
    <div className="player">
      <Frame
        {...look}
        frame={step?.frame ?? 0}
        isMirrored={step !== undefined && mirrored.includes(step.command)}
        label={`${name}, frame ${step?.frame ?? 0}`}
      />
      <div className="map-tools" role="group" aria-label={`Play ${name}`}>
        <button
          type="button"
          aria-label="Previous step"
          disabled={steps.length < 2}
          onClick={() => {
            jump(-1);
          }}
        >
          ◂
        </button>
        <button
          type="button"
          disabled={total === 0}
          onClick={() => {
            setPlaying(!isPlaying);
          }}
        >
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          aria-label="Next step"
          disabled={steps.length < 2}
          onClick={() => {
            jump(1);
          }}
        >
          ▸
        </button>
      </div>
      <p>
        {shown} of {total} ticks
      </p>
    </div>
  );
}

const STAND_AND_STEP = 8;
const BOUNCE = 16;

const DIRECTIONS = ['Down', 'Up', 'Left', 'Right'] as const;
type Direction = (typeof DIRECTIONS)[number];

/** The frames that characters walk with: see `Facings` in `data/sprites/facings.asm`. */
function walk(direction: Direction): { steps: PlayedStep[]; mirrored: number[] } {
  const standing = { Down: 0, Up: 1, Left: 2, Right: 2 }[direction];
  const steps = [standing, standing + 3, standing, standing + 3].map(
    (frame, command) => ({
      command,
      frame,
      ticks: STAND_AND_STEP,
    }),
  );
  // To the sides both steps look alike. Otherwise the second is the first, mirrored.
  const mirrored = direction === 'Right' ? [0, 1, 2, 3] : direction === 'Left' ? [] : [3];
  return { steps, mirrored };
}

/** A character walking in place. */
export function WalkPlayer(look: Omit<PlayerProps, 'name' | 'steps' | 'mirrored'>) {
  const [direction, setDirection] = useState<Direction>('Down');
  return (
    <>
      <Player {...look} name="walking" {...walk(direction)} />
      <div className="cms-form">
        <label>
          Direction
          <select
            className="cms-input"
            value={direction}
            onChange={({ target }) => {
              setDirection(target.value as Direction);
            }}
          >
            {DIRECTIONS.map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

const BOUNCING: readonly PlayedStep[] = [0, 1].map((frame) => ({
  command: frame,
  frame,
  ticks: BOUNCE,
}));

/** A Pokémon on a map, or in the menu of the party. */
export function BouncePlayer(look: Omit<PlayerProps, 'name' | 'steps' | 'mirrored'>) {
  return <Player {...look} name="bouncing" steps={BOUNCING} />;
}
